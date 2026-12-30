import * as opentypeNamespace from 'opentype.js';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import {
  buildNotdefNormalizedPaths,
  compileLocalFont,
  type LocalFontGposSummary,
} from '../localFontCompiler';
import { buildAvarTable, buildFvarTable } from '../sfnt/fvarWriter';
import { buildGdefTable, type GdefGlyphClassification } from '../sfnt/gdefWriter';
import { GposVariationStoreCollector } from '../sfnt/gposVariationTables';
import { buildGposTable, type GposGlyphEntry } from '../sfnt/gposWriter';
import { buildGvarTable, type GvarGlyphVariationInput } from '../sfnt/gvarWriter';
import { buildHvarTable, buildMvarTable, type MvarMetricRecordInput } from '../sfnt/hvarMvarWriter';
import { patchNameTableForVariations } from '../sfnt/namePatcher';
import { parseSfntContainer, rebuildSfntWithTables } from '../sfnt/sfntContainer';
import {
  buildStatTable,
  STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME,
  type StatAxisValueFormat1Input,
} from '../sfnt/statWriter';
import {
  convertCffSfntToTrueTypeSfnt,
  convertPathDataToTrueTypeContours,
  type TrueTypeGlyphInput,
} from '../sfnt/ttfOutlineWriter';
import { encodeWoff2FromSfnt } from '../sfnt/woff2Codec';
import { applyFoundryProfileToProject, type FoundryProfile } from '../foundryProfiles';
import type { Anchor, FontProject, GlyphDefinition } from '../types';
import {
  generateVariableMastersFromSpines,
  resolveMasterGlyphOutline,
} from './spineMasterGenerator';
import { getDefaultMaster, validateVariableFontConfig } from './variableDesignSpace';
import type { VariableFontConfig } from './variableTypes';
import {
  buildMasterVariationRegions,
  resolveGlyphMasterVariations,
  solveMasterDeltas,
} from './variationMath';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

export type VariableFontFormat = 'vf-ttf' | 'vf-woff2';

export interface VariableFontCompileOptions {
  format?: VariableFontFormat;
  /** Include GDEF glyph class definitions (default: true). */
  includeGdef?: boolean;
  /** Include binary GPOS table (kern, mark, mkmk, curs) (default: true). */
  includeGpos?: boolean;
  /** Include legacy Windows Format 0 kern table alongside GPOS (default: true). */
  includeLegacyKern?: boolean;
  /** Include empty Unicode slots (default: false). */
  includeEmptySlots?: boolean;
  /** Auto-generate Live Spine masters on a transient copy if `project.variableFont` is missing or empty (default: true). */
  autoGenerateMastersIfMissing?: boolean;
  /** Cubic-to-quadratic curve tolerance in font units (default: 1.0). */
  quadTolerance?: number;
  /** Non-destructively stamp a Studio Foundry Profile's metadata onto the exported Variable Font. */
  foundryProfile?: FoundryProfile | null;
  /** Optional cancellation signal honored by `compileLocalVariableFontAsync`. */
  signal?: AbortSignal;
}

export interface VariableFontCompileResult {
  format: VariableFontFormat;
  bytes: Uint8Array;
  arrayBuffer: ArrayBuffer;
  filename: string;
  postScriptName: string;
  tables: string[];
  glyphCount: number;
  outlinedCount: number;
  cmapCount: number;
  gsubRulesCount: number;
  gpos: LocalFontGposSummary;
  hasGdef: boolean;
  hasGpos: boolean;
  hasVariableGpos: boolean;
  gposVariationItemCount: number;
  variableAnchorCount: number;
  variableKernCount: number;
  hasLegacyKern: boolean;
  axisCount: number;
  masterCount: number;
  instanceCount: number;
  variableGlyphCount: number;
  staticFallbackGlyphCount: number;
  fallbackGlyphNames: string[];
  limitations: string[];
}

function sanitizePostScriptToken(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 48) : fallback;
}

export function buildVariableFontFilename(
  project: FontProject,
  format: VariableFontFormat = 'vf-ttf',
): string {
  const slug = (project.metadata.familyName || 'maharif-font')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const ext = format === 'vf-woff2' ? 'woff2' : 'ttf';
  return `${slug || 'maharif-font'}-vf.${ext}`;
}

function ensureCompiledVariableProject(
  project: FontProject,
  autoGenerateIfMissing: boolean,
): { workingProject: FontProject; variableFont: VariableFontConfig } {
  const existing = project.variableFont;
  const hasPopulatedLayers = Boolean(
    existing &&
      existing.masters.some((m) => !m.isDefault && Object.keys(m.glyphLayers).length > 0),
  );

  if (existing && existing.enabled && hasPopulatedLayers) {
    const check = validateVariableFontConfig(existing);
    if (!check.ok) {
      throw new Error(`Invalid Variable Font DesignSpace: ${check.errors.join(' | ')}`);
    }
    return { workingProject: project, variableFont: existing };
  }

  if (!autoGenerateIfMissing) {
    throw new Error(
      'Project does not have populated Variable Font masters. Generate masters from Live Spines first.',
    );
  }

  const generated = generateVariableMastersFromSpines(project);
  return {
    workingProject: generated.project,
    variableFont: generated.variableFont,
  };
}

function computeContoursBounds(
  contours: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>,
): { xMin: number; yMin: number; xMax: number; yMax: number } | null {
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  let hasAny = false;
  for (const c of contours) {
    for (const p of c) {
      hasAny = true;
      if (p.x < xMin) xMin = p.x;
      if (p.y < yMin) yMin = p.y;
      if (p.x > xMax) xMax = p.x;
      if (p.y > yMax) yMax = p.y;
    }
  }
  return hasAny ? { xMin, yMin, xMax, yMax } : null;
}

/**
 * Compiles a TrueType OpenType 1.9 Variable Font (`vf-ttf`) synchronously, emitting
 * `glyf` (with `OVERLAP_SIMPLE`), `loca`, `cmap`, `GSUB`, `GDEF`, `GPOS`, `name`,
 * `fvar`, `avar`, `STAT`, `gvar` (with 4 phantom points + intermediate regions),
 * `HVAR`, and `MVAR`.
 */
export function compileLocalVariableFont(
  rawProject: FontProject,
  options: VariableFontCompileOptions = {},
): VariableFontCompileResult {
  const project = options.foundryProfile
    ? applyFoundryProfileToProject(rawProject, options.foundryProfile)
    : rawProject;
  const format: VariableFontFormat = options.format ?? 'vf-ttf';
  if (format === 'vf-woff2') {
    throw new Error(
      'compileLocalVariableFont() is synchronous and does not support vf-woff2 Brotli compression; use compileLocalVariableFontAsync() instead.',
    );
  }

  const autoGenerateMastersIfMissing = options.autoGenerateMastersIfMissing ?? true;
  const quadTolerance = options.quadTolerance ?? 1.0;

  const { workingProject, variableFont } = ensureCompiledVariableProject(
    project,
    autoGenerateMastersIfMissing,
  );
  const defaultMaster = getDefaultMaster(variableFont);
  if (!defaultMaster) {
    throw new Error('Variable Font configuration must contain a default master.');
  }

  // 1. Build base SFNT skeleton (cmap, GSUB, kern, OS/2, head, hhea, post, name) using
  //    existing battle-tested compiler in fast skeleton mode (skipping CFF path serialization
  //    & static GDEF/GPOS since we immediately replace outlines with synchronized TrueType
  //    contours and emit Variable GDEF v1.3 + Variable GPOS).
  const baseOtf = compileLocalFont(workingProject, {
    format: 'otf',
    includeGdef: false,
    includeGpos: false,
    includeLegacyKern: options.includeLegacyKern ?? true,
    includeEmptySlots: options.includeEmptySlots ?? false,
    removeOverlapsOnExport: false,
    skipOutlinePaths: true,
  });

  // Extract the exact GID -> glyphName order produced by the base compiler
  const parsedBaseFont = opentype.parse(baseOtf.arrayBuffer);
  const glyphCount = parsedBaseFont.glyphs.length;
  const glyphNamesByGid: string[] = [];
  for (let gid = 0; gid < glyphCount; gid += 1) {
    glyphNamesByGid.push(parsedBaseFont.glyphs.get(gid)?.name || `.gid${gid}`);
  }

  const slotByProductionName = new Map<string, GlyphDefinition>();
  for (const g of workingProject.glyphs) {
    slotByProductionName.set(g.productionName, g);
  }
  const glyphsById = buildGlyphLookupMap(workingProject.glyphs);

  const { axes, masters, instances } = variableFont;
  const regions = buildMasterVariationRegions(axes, masters);

  const m = workingProject.metrics;
  const upm = m.unitsPerEm;
  const ascender = Math.max(1, Math.round(m.ascender));
  const descender = Math.min(-1, Math.round(m.descender));
  const notdefAdvance = Math.max(250, Math.round(m.defaultAdvanceWidth * 0.6));
  const notdefContours = convertPathDataToTrueTypeContours(
    buildNotdefNormalizedPaths(upm, ascender, descender),
    { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 },
  );

  // 2. Resolve synchronized TrueType contours + gvar/HVAR deltas & per-master anchors for every GID
  const ttfGlyphInputs: TrueTypeGlyphInput[] = [];
  const gvarGlyphInputs: GvarGlyphVariationInput[] = [];
  const hvarAdvDeltasByGlyph: number[][] = [];
  const hvarLsbDeltasByGlyph: number[][] = [];
  const exportedEntries: GposGlyphEntry[] = [];
  const glyphIdByName = new Map<string, number>();
  const resolvedAnchorsByMaster = new Map<string, Map<string, Anchor[]>>();
  for (const master of masters) {
    resolvedAnchorsByMaster.set(master.id, new Map<string, Anchor[]>());
  }

  let variableGlyphCount = 0;
  let staticFallbackGlyphCount = 0;
  const fallbackGlyphNames: string[] = [];

  let globalXMin = Infinity;
  let globalYMin = Infinity;
  let globalXMax = -Infinity;
  let globalYMax = -Infinity;

  const accumulateBounds = (b: { xMin: number; yMin: number; xMax: number; yMax: number } | null) => {
    if (!b) return;
    if (b.xMin < globalXMin) globalXMin = b.xMin;
    if (b.yMin < globalYMin) globalYMin = b.yMin;
    if (b.xMax > globalXMax) globalXMax = b.xMax;
    if (b.yMax > globalYMax) globalYMax = b.yMax;
  };

  for (let gid = 0; gid < glyphCount; gid += 1) {
    const glyphName = glyphNamesByGid[gid];
    const baseOtGlyph = parsedBaseFont.glyphs.get(gid);
    const defaultFallbackAdv = Math.max(0, Math.round(baseOtGlyph?.advanceWidth ?? 0));

    if (glyphName === '.notdef') {
      const pointCount = notdefContours.reduce((acc, c) => acc + c.length, 0);
      accumulateBounds(computeContoursBounds(notdefContours));
      ttfGlyphInputs.push({
        name: '.notdef',
        advanceWidth: notdefAdvance,
        contours: notdefContours,
        hasOverlap: false,
      });
      gvarGlyphInputs.push({
        outlinePointCount: pointCount,
        deltaXByRegion: regions.map(() => new Array<number>(pointCount).fill(0)),
        deltaYByRegion: regions.map(() => new Array<number>(pointCount).fill(0)),
        advanceWidthDeltaByRegion: regions.map(() => 0),
      });
      hvarAdvDeltasByGlyph.push(regions.map(() => 0));
      hvarLsbDeltasByGlyph.push(regions.map(() => 0));
      continue;
    }

    const slot = slotByProductionName.get(glyphName);
    glyphIdByName.set(glyphName, gid);
    if (!slot || glyphName === 'space' || !glyphHasResolvedArtwork(slot, glyphsById)) {
      // Empty / whitespace glyph: preserve advanceWidth (and optional master advanceWidth deltas if slot exists)
      let advDeltas = regions.map(() => 0);
      let defAdv = defaultFallbackAdv;
      if (slot) {
        const defRes = resolveMasterGlyphOutline(workingProject, defaultMaster, slot, glyphsById);
        defAdv = defRes.advanceWidth;
        exportedEntries.push({
          glyphId: gid,
          glyph: defRes.anchors.length > 0 ? { ...slot, anchors: defRes.anchors } : slot,
        });
        const advByMaster: Record<string, number[]> = {};
        const locsByMaster: Record<string, Record<string, number>> = {};
        for (const master of masters) {
          const res = resolveMasterGlyphOutline(workingProject, master, slot, glyphsById);
          advByMaster[master.id] = [res.advanceWidth];
          locsByMaster[master.id] = master.location;
          if (res.anchors.length > 0) {
            resolvedAnchorsByMaster.get(master.id)?.set(slot.id, res.anchors);
          }
        }
        advDeltas = solveMasterDeltas([defAdv], advByMaster, regions, axes, locsByMaster).map(
          (arr) => Math.round(arr[0] ?? 0),
        );
      }

      ttfGlyphInputs.push({
        name: glyphName,
        advanceWidth: defAdv,
        contours: [],
        hasOverlap: false,
      });
      gvarGlyphInputs.push({
        outlinePointCount: 0,
        deltaXByRegion: regions.map(() => []),
        deltaYByRegion: regions.map(() => []),
        advanceWidthDeltaByRegion: advDeltas,
      });
      hvarAdvDeltasByGlyph.push(advDeltas);
      hvarLsbDeltasByGlyph.push(regions.map(() => 0));
      continue;
    }

    let defaultResolvedAnchors: Anchor[] = slot.anchors;
    const masterInputs = masters.map((master) => {
      const resolved = resolveMasterGlyphOutline(workingProject, master, slot, glyphsById);
      if (resolved.anchors.length > 0) {
        resolvedAnchorsByMaster.get(master.id)?.set(slot.id, resolved.anchors);
      }
      if (master.isDefault) {
        defaultResolvedAnchors = resolved.anchors.length > 0 ? resolved.anchors : slot.anchors;
      }
      return {
        masterId: master.id,
        normalizedPathData: resolved.normalizedPathData,
        location: master.location,
        isDefault: master.isDefault,
        advanceWidth: resolved.advanceWidth,
        leftSideBearing: resolved.leftSideBearing,
      };
    });

    exportedEntries.push({
      glyphId: gid,
      glyph:
        defaultResolvedAnchors !== slot.anchors
          ? { ...slot, anchors: defaultResolvedAnchors }
          : slot,
    });

    const variations = resolveGlyphMasterVariations(axes, masterInputs, {
      quad: { tolerance: quadTolerance },
    });

    const defMasterInput = masterInputs.find((mi) => mi.isDefault)!;
    const defPointCount = variations.defaultContours.reduce((acc, c) => acc + c.length, 0);
    accumulateBounds(computeContoursBounds(variations.defaultContours));

    // Also include extreme master bounds in global `head` bbox so heavy Black weights never clip
    for (let rIdx = 0; rIdx < regions.length; rIdx += 1) {
      const dxArr = variations.deltaXByRegion[rIdx] ?? [];
      const dyArr = variations.deltaYByRegion[rIdx] ?? [];
      let pIdx = 0;
      for (const c of variations.defaultContours) {
        for (const pt of c) {
          const mx = pt.x + (dxArr[pIdx] ?? 0);
          const my = pt.y + (dyArr[pIdx] ?? 0);
          if (mx < globalXMin) globalXMin = mx;
          if (my < globalYMin) globalYMin = my;
          if (mx > globalXMax) globalXMax = mx;
          if (my > globalYMax) globalYMax = my;
          pIdx += 1;
        }
      }
    }

    if (variations.fallbackToStatic) {
      staticFallbackGlyphCount += 1;
      fallbackGlyphNames.push(glyphName);
    } else {
      variableGlyphCount += 1;
    }

    ttfGlyphInputs.push({
      name: glyphName,
      advanceWidth: defMasterInput.advanceWidth,
      contours: variations.defaultContours,
      hasOverlap: variations.hasOverlap,
    });

    gvarGlyphInputs.push({
      outlinePointCount: defPointCount,
      deltaXByRegion: variations.deltaXByRegion,
      deltaYByRegion: variations.deltaYByRegion,
      phantomOriginXDeltaByRegion: regions.map(() => 0),
      advanceWidthDeltaByRegion: variations.advanceWidthDeltaByRegion,
    });

    hvarAdvDeltasByGlyph.push(variations.advanceWidthDeltaByRegion);
    hvarLsbDeltasByGlyph.push(variations.lsbDeltaByRegion);
  }

  // 3. Convert CFF SFNT -> TrueType SFNT using our exact synchronized quadratic contours
  let ttfBytes = new Uint8Array(convertCffSfntToTrueTypeSfnt(baseOtf.bytes, ttfGlyphInputs));

  // Expand `head` bbox to encompass all master extremes if valid
  const parsedTtf = parseSfntContainer(ttfBytes);
  const headBytes = parsedTtf.tables.get('head')?.slice();
  if (
    headBytes &&
    headBytes.length >= 54 &&
    Number.isFinite(globalXMin) &&
    Number.isFinite(globalYMin) &&
    Number.isFinite(globalXMax) &&
    Number.isFinite(globalYMax)
  ) {
    const hv = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
    hv.setInt16(36, Math.max(-32768, Math.min(32767, Math.round(globalXMin))), false);
    hv.setInt16(38, Math.max(-32768, Math.min(32767, Math.round(globalYMin))), false);
    hv.setInt16(40, Math.max(-32768, Math.min(32767, Math.round(globalXMax))), false);
    hv.setInt16(42, Math.max(-32768, Math.min(32767, Math.round(globalYMax))), false);
  }

  // 4. Patch `name` table with Variations PostScript prefix (ID 25) + axis & instance Name IDs >= 256
  const familyPrefix = sanitizePostScriptToken(workingProject.metadata.familyName, 'MaharifFont');
  const baseNameBytes = parsedTtf.tables.get('name');
  if (!baseNameBytes) {
    throw new Error('Base SFNT is missing required "name" table.');
  }

  // Precompute clean per-axis STAT Format 1 entries so multi-axis fonts (e.g. wght + CNTR)
  // never collide or mislabel an axis's default/extreme values with another axis's instance name.
  const statExtraNames: Array<{ key: string; nameEn: string; nameAr?: string }> = [];
  const plannedStatValues: Array<{
    axisIndex: number;
    flags: number;
    value: number;
    instanceId?: string;
    extraKey?: string;
  }> = [];

  for (let axisIndex = 0; axisIndex < axes.length; axisIndex += 1) {
    const axis = axes[axisIndex];
    const seenVal = new Set<number>();

    const isDefaultOnOtherAxes = (coords: Record<string, number>) =>
      axes.every(
        (other) =>
          other.tag === axis.tag ||
          Math.abs((coords[other.tag] ?? other.defaultValue) - other.defaultValue) < 1e-4,
      );

    // Prefer instances sitting at default on all other axes first
    const orderedInstances = [
      ...instances.filter((inst) => isDefaultOnOtherAxes(inst.coordinates)),
      ...instances.filter((inst) => !isDefaultOnOtherAxes(inst.coordinates)),
    ];

    for (const inst of orderedInstances) {
      const val = inst.coordinates[axis.tag] ?? axis.defaultValue;
      const key = Math.round(val * 100);
      if (seenVal.has(key)) continue;
      seenVal.add(key);
      const isDefaultVal = Math.abs(val - axis.defaultValue) < 1e-4;
      const flags = isDefaultVal ? STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME : 0;

      if (axis.tag === 'CNTR') {
        const extraKey = `stat_${axis.tag}_${key}`;
        let labelEn = `Contrast ${Math.round(val)}`;
        let labelAr = `تباين ${Math.round(val)}`;
        if (Math.abs(val - axis.minValue) < 1e-4) {
          labelEn = 'Monoline';
          labelAr = 'أحادي السماكة';
        } else if (isDefaultVal) {
          labelEn = 'Normal';
          labelAr = 'قياسي';
        } else if (Math.abs(val - axis.maxValue) < 1e-4) {
          labelEn = 'High Contrast';
          labelAr = 'تباين عالٍ';
        }
        statExtraNames.push({ key: extraKey, nameEn: labelEn, nameAr: labelAr });
        plannedStatValues.push({ axisIndex, flags, value: val, extraKey });
      } else if (axis.tag === 'wdth') {
        const extraKey = `stat_${axis.tag}_${key}`;
        let labelEn = `Width ${Math.round(val)}`;
        let labelAr = `عرض ${Math.round(val)}`;
        if (Math.abs(val - axis.minValue) < 1e-4) {
          labelEn = 'Condensed';
          labelAr = 'مضغوط';
        } else if (isDefaultVal) {
          labelEn = 'Normal';
          labelAr = 'قياسي';
        } else if (Math.abs(val - axis.maxValue) < 1e-4) {
          labelEn = 'Expanded';
          labelAr = 'ممتد';
        }
        statExtraNames.push({ key: extraKey, nameEn: labelEn, nameAr: labelAr });
        plannedStatValues.push({ axisIndex, flags, value: val, extraKey });
      } else if (axis.tag === 'KASH') {
        const extraKey = `stat_${axis.tag}_${key}`;
        let labelEn = `Kashida ${Math.round(val)}`;
        let labelAr = `كشيدة ${Math.round(val)}`;
        if (isDefaultVal) {
          labelEn = 'Normal';
          labelAr = 'قياسي';
        } else if (Math.abs(val - axis.maxValue) < 1e-4) {
          labelEn = 'Elongated';
          labelAr = 'ممتدة';
        }
        statExtraNames.push({ key: extraKey, nameEn: labelEn, nameAr: labelAr });
        plannedStatValues.push({ axisIndex, flags, value: val, extraKey });
      } else if (isDefaultOnOtherAxes(inst.coordinates)) {
        plannedStatValues.push({ axisIndex, flags, value: val, instanceId: inst.id });
      } else {
        const extraKey = `stat_${axis.tag}_${key}`;
        statExtraNames.push({
          key: extraKey,
          nameEn: isDefaultVal ? 'Normal' : `${axis.nameEn} ${Math.round(val)}`,
          nameAr: isDefaultVal ? 'قياسي' : `${axis.nameAr} ${Math.round(val)}`,
        });
        plannedStatValues.push({ axisIndex, flags, value: val, extraKey });
      }
    }
  }

  const patchedName = patchNameTableForVariations(baseNameBytes, {
    variationsPostScriptPrefix: familyPrefix,
    axes: axes.map((a) => ({
      tag: a.tag,
      nameEn: a.nameEn,
      nameAr: a.nameAr,
    })),
    instances: instances.map((inst) => ({
      id: inst.id,
      nameEn: inst.nameEn,
      nameAr: inst.nameAr,
      postScriptName: `${familyPrefix}-${sanitizePostScriptToken(inst.postScriptSuffix || inst.nameEn, 'Regular')}`,
    })),
    extraNames: statExtraNames,
  });

  // 5. Build `fvar`, `avar`, `STAT`, `gvar`, `HVAR`, `MVAR`
  const fvarBytes = buildFvarTable({
    axes: axes.map((axis) => ({
      tag: axis.tag,
      minValue: axis.minValue,
      defaultValue: axis.defaultValue,
      maxValue: axis.maxValue,
      flags: axis.hidden ? 0x0001 : 0,
      axisNameID: patchedName.axisNameIds[axis.tag],
    })),
    instances: instances.map((inst) => ({
      subfamilyNameID: patchedName.instanceSubfamilyNameIds[inst.id],
      flags: 0,
      coordinates: axes.map((axis) => inst.coordinates[axis.tag] ?? axis.defaultValue),
      postScriptNameID: patchedName.instancePostScriptNameIds[inst.id],
    })),
  });

  const avarBytes = buildAvarTable(axes);

  const statAxisValues: StatAxisValueFormat1Input[] = plannedStatValues.map((entry) => ({
    axisIndex: entry.axisIndex,
    flags: entry.flags,
    valueNameID: entry.extraKey
      ? patchedName.extraNameIds[entry.extraKey]
      : patchedName.instanceSubfamilyNameIds[entry.instanceId!],
    value: entry.value,
  }));

  const statBytes = buildStatTable({
    designAxes: axes.map((axis, idx) => ({
      tag: axis.tag,
      axisNameID: patchedName.axisNameIds[axis.tag],
      axisOrdering: idx,
    })),
    axisValues: statAxisValues,
    elidedFallbackNameID: patchedName.elidedFallbackNameId,
  });

  const gvarBytes = buildGvarTable({
    axisCount: axes.length,
    regions,
    glyphs: gvarGlyphInputs,
  });

  const hvarBytes = buildHvarTable({
    axisCount: axes.length,
    regions,
    advanceWidthDeltasByGlyph: hvarAdvDeltasByGlyph,
    lsbDeltasByGlyph: hvarLsbDeltasByGlyph,
  });

  // Solve MVAR vertical metric deltas across masters (`hasc`, `hdsc`, `xhgt`, `cpht`)
  const locsByMaster: Record<string, Record<string, number>> = {};
  const metricVectorsByMaster: Record<string, number[]> = {};
  for (const master of masters) {
    locsByMaster[master.id] = master.location;
    metricVectorsByMaster[master.id] = [
      Math.round(master.metrics.ascender),
      Math.round(master.metrics.descender),
      Math.round(master.metrics.xHeight),
      Math.round(master.metrics.capHeight),
    ];
  }
  const defaultMetricVec = [
    Math.round(defaultMaster.metrics.ascender),
    Math.round(defaultMaster.metrics.descender),
    Math.round(defaultMaster.metrics.xHeight),
    Math.round(defaultMaster.metrics.capHeight),
  ];
  const solvedMetrics = solveMasterDeltas(
    defaultMetricVec,
    metricVectorsByMaster,
    regions,
    axes,
    locsByMaster,
  );

  const mvarTags = ['hasc', 'hdsc', 'xhgt', 'cpht'] as const;
  const mvarRecords: MvarMetricRecordInput[] = mvarTags.map((tag, idx) => ({
    tag,
    deltasByRegion: regions.map((_, rIdx) => Math.round(solvedMetrics[rIdx]?.[idx] ?? 0)),
  }));
  const mvarBytes = buildMvarTable({
    axisCount: axes.length,
    regions,
    records: mvarRecords,
  });

  // 6. Build Variable GPOS (Anchor Format 3 + PairPos XAdvDevice) & GDEF v1.3 (ItemVariationStore)
  const includeGpos = options.includeGpos ?? true;
  const includeGdef = options.includeGdef ?? true;
  const sc = workingProject.shapingConfig;
  const gposCollector = new GposVariationStoreCollector(axes.length, regions);

  let gposSummary: LocalFontGposSummary = baseOtf.gpos;
  let hasGpos = baseOtf.hasGpos;
  let hasGdef = baseOtf.hasGdef;
  let variableAnchorCount = 0;
  let variableKernCount = 0;
  let variableGposBytes: Uint8Array | null = null;

  if (includeGpos) {
    const gposStats = buildGposTable({
      glyphEntries: exportedEntries,
      glyphIdByName,
      kerningPairs: workingProject.kerningPairs ?? [],
      kerningClasses: workingProject.kerningClasses ?? [],
      enableMarkToBase: sc.enableMarkToBase,
      enableMarkToMark: sc.enableMarkToMark,
      enableCursiveAttachment: sc.enableCursiveAttachment,
      variableMasters: {
        axes,
        masters,
        regions,
        collector: gposCollector,
        resolvedAnchorsByMaster,
      },
    });
    if (gposStats.tableBytes) {
      variableGposBytes = gposStats.tableBytes;
      hasGpos = true;
      variableAnchorCount = gposStats.variableAnchorCount ?? 0;
      variableKernCount = gposStats.variableKernCount ?? 0;
      gposSummary = {
        features: gposStats.features,
        lookupCount: gposStats.lookupCount,
        kernPairCount: gposStats.kernPairCount,
        kernClassPairCount: gposStats.kernClassPairCount,
        markBaseCount: gposStats.markBaseCount,
        markMarkCount: gposStats.markMarkCount,
        mkmkCount: gposStats.mkmkCount,
        cursCount: gposStats.cursCount,
      };
    }
  }

  const gdefIvsBytes = gposCollector.buildItemVariationStoreBytes();
  const gposVariationItemCount = gposCollector.itemCount;
  const hasVariableGpos = Boolean(gdefIvsBytes && hasGpos);

  let gdefV13Bytes: Uint8Array | null = null;
  if (includeGdef || gdefIvsBytes) {
    const gdefClassifications: GdefGlyphClassification[] = exportedEntries
      .filter((e) => e.glyph.productionName !== 'space')
      .map((e) => ({
        glyphId: e.glyphId,
        glyphClass:
          e.glyph.category === 'diacritics' || e.glyph.form === 'mark'
            ? 3
            : e.glyph.category === 'ligatures'
              ? 2
              : 1,
      }));
    if (gdefClassifications.length > 0 || gdefIvsBytes) {
      gdefV13Bytes = buildGdefTable(gdefClassifications, {
        itemVariationStoreBytes: gdefIvsBytes,
      });
      hasGdef = true;
    }
  }

  // 7. Upsert all Variable Font tables + updated head/name/GDEF/GPOS into the TrueType SFNT container
  const upsert: Record<string, Uint8Array> = {
    name: patchedName.tableBytes,
    fvar: fvarBytes,
    avar: avarBytes,
    STAT: statBytes,
    gvar: gvarBytes,
    HVAR: hvarBytes,
    MVAR: mvarBytes,
  };
  if (headBytes) {
    upsert.head = headBytes;
  }
  if (variableGposBytes) {
    upsert.GPOS = variableGposBytes;
  }
  if (gdefV13Bytes) {
    upsert.GDEF = gdefV13Bytes;
  }

  ttfBytes = new Uint8Array(rebuildSfntWithTables(ttfBytes, { upsert }));
  const finalParsed = parseSfntContainer(ttfBytes);
  const tables = Array.from(finalParsed.tables.keys());

  const arrayBuffer = ttfBytes.buffer.slice(
    ttfBytes.byteOffset,
    ttfBytes.byteOffset + ttfBytes.byteLength,
  ) as ArrayBuffer;

  const limitations = [...baseOtf.limitations];
  if (staticFallbackGlyphCount > 0) {
    limitations.push(
      `${staticFallbackGlyphCount} glyph(s) exported with static zero deltas because secondary masters were missing or topologically incompatible.`,
    );
  }

  return {
    format: 'vf-ttf',
    bytes: ttfBytes,
    arrayBuffer,
    filename: buildVariableFontFilename(workingProject, 'vf-ttf'),
    postScriptName: `${familyPrefix}-VF`.slice(0, 63),
    tables,
    glyphCount,
    outlinedCount: baseOtf.outlinedCount,
    cmapCount: baseOtf.cmapCount,
    gsubRulesCount: baseOtf.gsubRulesCount,
    gpos: gposSummary,
    hasGdef,
    hasGpos,
    hasVariableGpos,
    gposVariationItemCount,
    variableAnchorCount,
    variableKernCount,
    hasLegacyKern: baseOtf.hasLegacyKern,
    axisCount: axes.length,
    masterCount: masters.length,
    instanceCount: instances.length,
    variableGlyphCount,
    staticFallbackGlyphCount,
    fallbackGlyphNames,
    limitations,
  };
}

function createVariableCompileAbortError(): Error {
  const err = new Error('Variable font compilation cancelled');
  err.name = 'AbortError';
  return err;
}

/**
 * Asynchronous Variable Font compiler supporting both `vf-ttf` and Brotli-compressed `vf-woff2`.
 */
export async function compileLocalVariableFontAsync(
  project: FontProject,
  options: VariableFontCompileOptions = {},
): Promise<VariableFontCompileResult> {
  if (options.signal?.aborted) {
    throw createVariableCompileAbortError();
  }
  const format: VariableFontFormat = options.format ?? 'vf-ttf';
  const baseTtf = compileLocalVariableFont(project, {
    ...options,
    format: 'vf-ttf',
  });
  if (options.signal?.aborted) {
    throw createVariableCompileAbortError();
  }
  if (format === 'vf-ttf') {
    return baseTtf;
  }

  const woff2Bytes = await encodeWoff2FromSfnt(baseTtf.bytes);
  if (options.signal?.aborted) {
    throw createVariableCompileAbortError();
  }
  const arrayBuffer = woff2Bytes.buffer.slice(
    woff2Bytes.byteOffset,
    woff2Bytes.byteOffset + woff2Bytes.byteLength,
  ) as ArrayBuffer;

  return {
    ...baseTtf,
    format: 'vf-woff2',
    bytes: woff2Bytes,
    arrayBuffer,
    filename: buildVariableFontFilename(project, 'vf-woff2'),
  };
}
