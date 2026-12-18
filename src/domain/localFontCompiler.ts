import * as opentypeNamespace from 'opentype.js';
import { parseSubpaths, prepareNormalizedPathsForFontExport } from './pathGeometry';
import {
  convertEvenOddPathsToNonZero,
  unionNormalizedPaths,
} from './vector/vectorBooleanOps';
import {
  buildAdvancedGsubTable,
  buildGdefTable,
  buildGposTable,
  buildKernTable,
  convertCffSfntToTrueTypeSfnt,
  convertPathDataToTrueTypeContours,
  packageWoff1,
  parseSfntContainer,
  rebuildSfntWithTables,
  type CompiledKernPair,
  type GdefGlyphClassification,
  type GsubContextualRuleInput,
  type GsubLigatureRuleInput,
  type GsubSingleRuleInput,
  type TrueTypeGlyphInput,
} from './sfntTableWriters';
import { encodeWoff2FromSfnt } from './sfnt/woff2Codec';
import { patchOs2AndHeadTables } from './sfnt/os2AndHeadPatcher';
import { getExportableGlyphPathData } from './glyphLayers';
import {
  buildGlyphLookupMap,
  glyphHasComponents,
  glyphHasResolvedArtwork,
  resolveCompositeFontUnitPathsNonZero,
} from './componentResolver';
import type { FontProject, GlyphDefinition, KerningPair } from './types';

// Support both ESM namespace default and direct named exports across Vite and tsx/Node
const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

export type LocalFontFormat = 'otf' | 'ttf' | 'woff' | 'woff2';

export interface LocalFontCompileOptions {
  format?: LocalFontFormat;
  /** Underlying outline flavor when format is 'woff' or 'woff2' (default: 'ttf'). */
  woffFlavor?: 'ttf' | 'otf';
  /** Include GDEF glyph class definitions (default: true). */
  includeGdef?: boolean;
  /** Include binary GPOS table (kern, mark, mkmk, curs) (default: true). */
  includeGpos?: boolean;
  /** Include legacy Windows Format 0 kern table alongside GPOS (default: true). */
  includeLegacyKern?: boolean;
  /** Include empty Unicode slots (default false: exports outlined glyphs + GSUB-required nominals + space/.notdef). */
  includeEmptySlots?: boolean;
  /** Run non-destructive evenodd->nonzero & Boolean Union overlap removal on transient export paths (default: project.exportConfig?.removeOverlapsOnExport ?? true). */
  removeOverlapsOnExport?: boolean;
  /** Internal optimization for Variable Font compilation: build cmap/GSUB/name/OS2/kern skeleton without CFF outline serialization (since VF replaces outlines with synchronized TrueType glyf/gvar). */
  skipOutlinePaths?: boolean;
}

export interface LocalFontGposSummary {
  features: string[];
  lookupCount: number;
  kernPairCount: number;
  kernClassPairCount: number;
  markBaseCount: number;
  markMarkCount: number;
  mkmkCount: number;
  cursCount: number;
}

export interface LocalFontCompileResult {
  format: LocalFontFormat;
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
  hasLegacyKern: boolean;
  limitations: string[];
}

export function parseUnicodeCodePoint(unicodeTag: string | null | undefined): number | undefined {
  if (!unicodeTag) return undefined;
  const match = /^U\+([0-9A-Fa-f]{4,6})$/i.exec(unicodeTag.trim());
  if (!match) return undefined;
  const cp = parseInt(match[1], 16);
  return Number.isFinite(cp) && cp > 0 ? cp : undefined;
}

function sanitizePostScriptToken(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 48) : fallback;
}

export function buildNotdefNormalizedPaths(upm: number, ascender: number, descender: number): string[] {
  const w = Math.round(upm * 0.48);
  const pad = Math.round(upm * 0.06);
  const top = Math.round(ascender * 0.85);
  const bottom = Math.round(descender * 0.25);
  const stroke = Math.max(24, Math.round(upm * 0.035));

  // Outer CCW rectangle + Inner CW cutout rectangle (CFF Y-up convention)
  const outer = `M ${pad} ${bottom} L ${w - pad} ${bottom} L ${w - pad} ${top} L ${pad} ${top} Z`;
  const inner = `M ${pad + stroke} ${bottom + stroke} L ${pad + stroke} ${top - stroke} L ${w - pad - stroke} ${top - stroke} L ${w - pad - stroke} ${bottom + stroke} Z`;
  return [outer, inner];
}

function buildOpenTypePathFromPreparedPaths(
  preparedPathData: string[],
  metrics: { scaleX: number; scaleY: number; offsetX: number; offsetY: number },
): opentypeNamespace.Path {
  const path = new opentype.Path();
  if (preparedPathData.length === 0) return path;

  const { scaleX, scaleY, offsetX, offsetY } = metrics;
  const tx = (rx: number) => Math.round(rx * scaleX + offsetX);
  const ty = (ry: number) => Math.round(ry * scaleY + offsetY);

  for (const d of preparedPathData) {
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      let curX = tx(sp.startX);
      let curY = ty(sp.startY);
      path.moveTo(curX, curY);

      for (const seg of sp.segments) {
        const ex = tx(seg.x);
        const ey = ty(seg.y);

        if (seg.type === 'L') {
          path.lineTo(ex, ey);
        } else if (seg.type === 'C') {
          path.curveTo(
            tx(seg.x1),
            ty(seg.y1),
            tx(seg.x2),
            ty(seg.y2),
            ex,
            ey,
          );
        } else if (seg.type === 'Q') {
          const qx = tx(seg.cx);
          const qy = ty(seg.cy);
          const cp1x = Math.round(curX + (2 / 3) * (qx - curX));
          const cp1y = Math.round(curY + (2 / 3) * (qy - curY));
          const cp2x = Math.round(ex + (2 / 3) * (qx - ex));
          const cp2y = Math.round(ey + (2 / 3) * (qy - ey));
          path.curveTo(cp1x, cp1y, cp2x, cp2y, ex, ey);
        }

        curX = ex;
        curY = ey;
      }

      if (sp.closed) {
        path.close();
      }
    }
  }

  return path;
}

function buildOpenTypePathFromNormalizedPaths(
  normalizedPathData: string[],
  metrics: { scaleX: number; scaleY: number; offsetX: number; offsetY: number },
): opentypeNamespace.Path {
  if (normalizedPathData.length === 0) return new opentype.Path();
  const prepared = prepareNormalizedPathsForFontExport(normalizedPathData);
  return buildOpenTypePathFromPreparedPaths(prepared.normalizedPathData, metrics);
}

/**
 * Resolves export-ready `nonzero` normalized path strings from a glyph's asset and/or
 * linked components without mutating `glyph.asset`.
 *
 * NOTE: When `glyphsById` is supplied and the glyph has linked components, the returned paths
 * are already transformed into Y-up font units (`slot.metrics` already baked into own contours).
 */
export function resolveExportNormalizedPathsForGlyph(
  slot: GlyphDefinition,
  removeOverlapsOnExport: boolean,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): string[] {
  let paths: string[] = [];

  if (glyphsById && glyphHasComponents(slot)) {
    paths = resolveCompositeFontUnitPathsNonZero(slot, glyphsById);
  } else {
    paths = getExportableGlyphPathData(slot);
    if (paths.length === 0) {
      return [];
    }
    if (slot.asset?.fillRule === 'evenodd') {
      const converted = convertEvenOddPathsToNonZero(paths);
      if (converted.normalizedPathData.length > 0) {
        paths = converted.normalizedPathData;
      }
    }
  }

  if (removeOverlapsOnExport && paths.length > 0) {
    const unioned = unionNormalizedPaths(paths);
    if (unioned.normalizedPathData.length > 0) {
      paths = unioned.normalizedPathData;
    }
  }

  return paths;
}

/**
 * Converts a GlyphDefinition's Y-up normalized SVG paths + glyph transform metrics
 * into an opentype.js Path using sanitized CFF cubic Bezier segments and aligned winding.
 */
export function buildOpenTypePathFromGlyph(glyph: GlyphDefinition): opentypeNamespace.Path {
  const exportablePaths = getExportableGlyphPathData(glyph);
  if (exportablePaths.length === 0) {
    return new opentype.Path();
  }
  return buildOpenTypePathFromNormalizedPaths(exportablePaths, glyph.metrics);
}

export function buildLocalFontFilename(
  project: FontProject,
  format: LocalFontFormat = 'otf',
): string {
  const slug = `${project.metadata.familyName}-${project.metadata.styleName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'maharif-font'}-local.${format}`;
}

const LIGATURE_BASE_PAIRS: Array<{
  ligatureBase: string;
  ligatureFinal: string;
  firstUnicode: string;
  secondUnicode: string;
}> = [
  { ligatureBase: 'lam_alef', ligatureFinal: 'lam_alef.fina', firstUnicode: 'U+0644', secondUnicode: 'U+0627' },
  { ligatureBase: 'lam_alefMadda', ligatureFinal: 'lam_alefMadda.fina', firstUnicode: 'U+0644', secondUnicode: 'U+0622' },
  { ligatureBase: 'lam_alefHamzaAbove', ligatureFinal: 'lam_alefHamzaAbove.fina', firstUnicode: 'U+0644', secondUnicode: 'U+0623' },
  { ligatureBase: 'lam_alefHamzaBelow', ligatureFinal: 'lam_alefHamzaBelow.fina', firstUnicode: 'U+0644', secondUnicode: 'U+0625' },
];

function expandLegacyKernPairs(
  project: FontProject,
  glyphIdByName: Map<string, number>,
): CompiledKernPair[] {
  const classMap = new Map<string, string[]>();
  for (const cls of project.kerningClasses ?? []) {
    const tag = cls.name.startsWith('@') ? cls.name : `@${cls.name}`;
    classMap.set(tag, cls.members);
  }

  const resolvedMap = new Map<string, CompiledKernPair>();
  const setOrClearPair = (rightName: string, leftName: string, value: number) => {
    const rId = glyphIdByName.get(rightName);
    const lId = glyphIdByName.get(leftName);
    if (!rId || !lId) return;
    const key = `${rId}:${lId}`;
    if (value === 0) {
      resolvedMap.delete(key);
      return;
    }
    if (!resolvedMap.has(key) && resolvedMap.size >= 8000) return;
    resolvedMap.set(key, { rightGlyphId: rId, leftGlyphId: lId, value });
  };

  const pairs = project.kerningPairs ?? [];
  const tier1: KerningPair[] = [];
  const tier2: KerningPair[] = [];
  const tier3: KerningPair[] = [];
  const tier4: KerningPair[] = [];

  for (const pair of pairs) {
    const rCls = pair.rightGlyph.startsWith('@');
    const lCls = pair.leftGlyph.startsWith('@');
    if (!rCls && !lCls) tier1.push(pair);
    else if (!rCls && lCls) tier2.push(pair);
    else if (rCls && !lCls) tier3.push(pair);
    else tier4.push(pair);
  }

  const expandTier = (tierPairs: KerningPair[], reverseForFirstMatch: boolean) => {
    const list = reverseForFirstMatch ? [...tierPairs].reverse() : tierPairs;
    for (const pair of list) {
      const rights = pair.rightGlyph.startsWith('@')
        ? (classMap.get(pair.rightGlyph) ?? [])
        : [pair.rightGlyph];
      const lefts = pair.leftGlyph.startsWith('@')
        ? (classMap.get(pair.leftGlyph) ?? [])
        : [pair.leftGlyph];
      for (const r of rights) {
        for (const l of lefts) {
          setOrClearPair(r, l, pair.value);
        }
      }
    }
  };

  // Apply ascending precedence: Tier 4 (@class+@class) < Tier 3 (@class+exact) < Tier 2 (exact+@class) < Tier 1 (exact+exact)
  expandTier(tier4, true);
  expandTier(tier3, true);
  expandTier(tier2, true);
  expandTier(tier1, false);

  return Array.from(resolvedMap.values());
}

/**
 * Compiles a FontProject directly in the browser to a production-grade OpenType/Webfont binary
 * (`.otf` CFF, `.ttf` TrueType quadratic, or `.woff` 1.0 compressed Webfont), including:
 * - `GDEF` glyph classification (Base / Ligature / Mark)
 * - `GSUB` Arabic shaping (`init`, `medi`, `fina`, `rlig` incl. medial/final Lam-Alef, `salt`)
 * - `GPOS` binary positioning (`kern`, `mark`, `mkmk`, `curs`)
 * - Optional legacy Windows Format 0 `kern` table
 */
export function compileLocalFont(
  project: FontProject,
  options: LocalFontCompileOptions = {},
): LocalFontCompileResult {
  const format: LocalFontFormat = options.format ?? 'otf';
  if (format === 'woff2') {
    throw new Error(
      'compileLocalFont() is synchronous and does not support WOFF2 Brotli compression; use compileLocalFontAsync() instead.',
    );
  }
  const woffFlavor: 'ttf' | 'otf' = options.woffFlavor ?? 'ttf';
  const includeGdef = options.includeGdef ?? true;
  const includeGpos = options.includeGpos ?? true;
  const includeLegacyKern = options.includeLegacyKern ?? true;
  const includeEmptySlots = options.includeEmptySlots ?? false;
  const removeOverlapsOnExport =
    options.removeOverlapsOnExport ?? project.exportConfig?.removeOverlapsOnExport ?? true;

  const m = project.metrics;
  const upm = m.unitsPerEm;
  const ascender = Math.max(1, Math.round(m.ascender));
  const descender = Math.min(-1, Math.round(m.descender));

  const nominalByBaseChar = new Map<string, GlyphDefinition>();
  const nominalByUnicode = new Map<string, GlyphDefinition>();
  for (const g of project.glyphs) {
    if (g.unicode !== null) {
      nominalByUnicode.set(g.unicode, g);
      if (g.baseChar) nominalByBaseChar.set(g.baseChar, g);
    }
  }

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const slotByProductionName = new Map<string, GlyphDefinition>();
  for (const g of project.glyphs) {
    slotByProductionName.set(g.productionName, g);
  }

  // Always include outlined/composite glyphs, `space`, and GSUB source/context glyphs
  const includedIds = new Set<string>();
  for (const g of project.glyphs) {
    const hasArtwork = glyphHasResolvedArtwork(g, glyphsById);
    if (includeEmptySlots || hasArtwork || g.productionName === 'space') {
      includedIds.add(g.id);
    }
    if (hasArtwork) {
      if (g.baseUnicode && nominalByUnicode.has(g.baseUnicode)) {
        includedIds.add(nominalByUnicode.get(g.baseUnicode)!.id);
      }
      if (g.ligatureComponents) {
        for (const comp of g.ligatureComponents) {
          const compGlyph = nominalByUnicode.get(comp);
          if (compGlyph) includedIds.add(compGlyph.id);
        }
      }
    }
  }

  // Ensure glyphs referenced by active custom ligatures & contextual rules (plus their nominal
  // base Unicode glyphs so `cmap` can reach positional forms) are included when artwork exists
  const includeSlotWithNominalBase = (slot: GlyphDefinition | undefined) => {
    if (!slot) return;
    includedIds.add(slot.id);
    if (slot.baseUnicode && nominalByUnicode.has(slot.baseUnicode)) {
      includedIds.add(nominalByUnicode.get(slot.baseUnicode)!.id);
    } else if (slot.baseChar && nominalByBaseChar.has(slot.baseChar)) {
      includedIds.add(nominalByBaseChar.get(slot.baseChar)!.id);
    }
  };
  for (const lig of project.shapingConfig.customLigatures ?? []) {
    if (!lig.enabled) continue;
    const repl = slotByProductionName.get(lig.replacementGlyphName);
    if (repl && (includeEmptySlots || glyphHasResolvedArtwork(repl, glyphsById))) {
      includedIds.add(repl.id);
      for (const compName of lig.components) {
        includeSlotWithNominalBase(slotByProductionName.get(compName));
      }
    }
  }
  for (const ctx of project.shapingConfig.contextualRules ?? []) {
    if (!ctx.enabled) continue;
    const repl = slotByProductionName.get(ctx.replacementGlyphName);
    if (repl && (includeEmptySlots || glyphHasResolvedArtwork(repl, glyphsById))) {
      includedIds.add(repl.id);
      for (const name of [...ctx.backtrack, ctx.targetGlyphName, ...ctx.lookahead]) {
        includeSlotWithNominalBase(slotByProductionName.get(name));
      }
    }
  }

  const exportedSlots = project.glyphs.filter((g) => includedIds.has(g.id));
  const otGlyphs: opentypeNamespace.Glyph[] = [];
  const ttfGlyphInputs: TrueTypeGlyphInput[] = [];
  const glyphIndexByName = new Map<string, number>();
  const exportedEntries: Array<{ glyphId: number; glyph: GlyphDefinition }> = [];

  // Index 0: .notdef
  const notdefAdvance = Math.max(250, Math.round(m.defaultAdvanceWidth * 0.6));
  const notdefPaths = buildNotdefNormalizedPaths(upm, ascender, descender);
  const notdefPath = buildOpenTypePathFromNormalizedPaths(notdefPaths, {
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
  });
  const notdefBbox = notdefPath.commands.length > 0 ? notdefPath.getBoundingBox() : null;
  const notdefLsb =
    notdefBbox && Number.isFinite(notdefBbox.x1) ? Math.round(notdefBbox.x1) : 0;
  otGlyphs.push(
    new opentype.Glyph({
      name: '.notdef',
      advanceWidth: notdefAdvance,
      leftSideBearing: notdefLsb,
      path: notdefPath,
    }),
  );
  ttfGlyphInputs.push({
    name: '.notdef',
    advanceWidth: notdefAdvance,
    contours: convertPathDataToTrueTypeContours(notdefPaths, {
      scaleX: 1,
      scaleY: 1,
      offsetX: 0,
      offsetY: 0,
    }),
  });
  glyphIndexByName.set('.notdef', 0);

  // Ensure space (U+0020) exists
  const hasSpace = exportedSlots.some(
    (g) => g.productionName === 'space' || g.unicode === 'U+0020',
  );
  if (!hasSpace) {
    const spaceAdv = Math.max(200, Math.round(m.defaultAdvanceWidth * 0.45));
    otGlyphs.push(
      new opentype.Glyph({
        name: 'space',
        unicode: 0x0020,
        advanceWidth: spaceAdv,
        path: new opentype.Path(),
      }),
    );
    ttfGlyphInputs.push({ name: 'space', advanceWidth: spaceAdv, contours: [] });
    glyphIndexByName.set('space', otGlyphs.length - 1);
  }

  const skipOutlinePaths = options.skipOutlinePaths ?? false;
  const needsTrueTypeContours =
    !skipOutlinePaths &&
    (format === 'ttf' || (format === 'woff' && (options.woffFlavor ?? 'ttf') === 'ttf'));

  const seenCodePoints = new Set<number>(hasSpace ? [] : [0x0020]);
  let outlinedCount = 0;
  let cmapCount = hasSpace ? 0 : 1;

  for (const slot of exportedSlots) {
    const rawCp = parseUnicodeCodePoint(slot.unicode);
    let unicode: number | undefined;
    if (rawCp !== undefined && !seenCodePoints.has(rawCp)) {
      seenCodePoints.add(rawCp);
      unicode = rawCp;
      cmapCount += 1;
    }

    const hasArtwork = glyphHasResolvedArtwork(slot, glyphsById);
    if (hasArtwork) {
      outlinedCount += 1;
    }

    let path: opentypeNamespace.Path;
    let ttfContours: ReturnType<typeof convertPathDataToTrueTypeContours> = [];
    let hasOverlap = false;

    if (skipOutlinePaths) {
      path = new opentype.Path();
    } else {
      const hasComps = glyphHasComponents(slot);
      const resolvedExportPaths = resolveExportNormalizedPathsForGlyph(
        slot,
        removeOverlapsOnExport,
        glyphsById,
      );
      const exportPathTransform = hasComps
        ? { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 }
        : slot.metrics;
      const prepared =
        resolvedExportPaths.length > 0
          ? prepareNormalizedPathsForFontExport(resolvedExportPaths)
          : null;
      path = prepared
        ? buildOpenTypePathFromPreparedPaths(prepared.normalizedPathData, exportPathTransform)
        : new opentype.Path();
      if (needsTrueTypeContours && prepared && prepared.normalizedPathData.length > 0) {
        ttfContours = convertPathDataToTrueTypeContours(
          prepared.normalizedPathData,
          exportPathTransform,
        );
      }
      hasOverlap = prepared?.report.hasOverlapOrSelfIntersection ?? false;
    }

    const advanceWidth = Math.max(0, Math.round(slot.metrics.advanceWidth));
    const pathBbox = path.commands.length > 0 ? path.getBoundingBox() : null;
    const leftSideBearing =
      pathBbox && Number.isFinite(pathBbox.x1) ? Math.round(pathBbox.x1) : 0;
    const gid = otGlyphs.length;
    otGlyphs.push(
      new opentype.Glyph({
        name: slot.productionName,
        unicode,
        advanceWidth,
        leftSideBearing,
        path,
      }),
    );
    if (needsTrueTypeContours) {
      ttfGlyphInputs.push({
        name: slot.productionName,
        advanceWidth,
        contours: ttfContours,
        hasOverlap,
      });
    }
    glyphIndexByName.set(slot.productionName, gid);
    exportedEntries.push({ glyphId: gid, glyph: slot });
  }

  const familyAscii = sanitizePostScriptToken(project.metadata.familyName, 'MaharifFont');
  const styleAscii = sanitizePostScriptToken(project.metadata.styleName, 'Regular');
  const postScriptName = `${familyAscii}-${styleAscii}`.slice(0, 63);

  const font = new opentype.Font({
    familyName: project.metadata.familyName.trim() || 'MAHARIF Font',
    styleName: project.metadata.styleName.trim() || 'Regular',
    postScriptName,
    designer: project.metadata.designer || undefined,
    manufacturer: project.metadata.foundry || 'MAHARIF Studio',
    version: project.metadata.version || '1.000',
    copyright: project.metadata.copyright || undefined,
    license: project.metadata.license || undefined,
    description: project.metadata.description || undefined,
    unitsPerEm: upm,
    ascender,
    descender,
    glyphs: otGlyphs,
  });

  // Collect GSUB rules (`isol`, `init`, `medi`, `fina`, `rlig`, `calt`, `liga`, `dlig`, `ss01`..`ss05`, `salt`)
  let gsubRulesCount = 0;
  const sc = project.shapingConfig;
  const seenSingles = new Set<string>();
  const seenLigatures = new Set<string>();
  const seenContextual = new Set<string>();
  const gsubSingles: GsubSingleRuleInput[] = [];
  const gsubLigatures: GsubLigatureRuleInput[] = [];
  const gsubContextual: GsubContextualRuleInput[] = [];

  const addSingleRule = (feature: string, sub: number | undefined, by: number | undefined) => {
    if (!sub || !by || sub <= 0 || by <= 0) return;
    const key = `${feature}:${sub}:${by}`;
    if (seenSingles.has(key)) return;
    seenSingles.add(key);
    gsubSingles.push({ feature, sub, by });
    gsubRulesCount += 1;
  };

  const addLigatureRule = (feature: string, sub: number[], by: number | undefined) => {
    if (!by || by <= 0 || sub.length < 2 || sub.some((id) => !id || id <= 0)) return;
    const key = `${feature}:${sub.join(',')}:${by}`;
    if (seenLigatures.has(key)) return;
    seenLigatures.add(key);
    gsubLigatures.push({ feature, sub, by });
    gsubRulesCount += 1;
  };

  const addContextualRule = (
    feature: string,
    backtrack: number[],
    target: number | undefined,
    lookahead: number[],
    replacement: number | undefined,
  ) => {
    if (
      !target ||
      !replacement ||
      target <= 0 ||
      replacement <= 0 ||
      backtrack.some((id) => !id || id <= 0) ||
      lookahead.some((id) => !id || id <= 0)
    ) {
      return;
    }
    const key = `${feature}:${backtrack.join(',')}|${target}|${lookahead.join(',')}:${replacement}`;
    if (seenContextual.has(key)) return;
    seenContextual.add(key);
    gsubContextual.push({ feature, backtrack, target, lookahead, replacement });
    gsubRulesCount += 1;
  };

  if (sc.enablePositionalForms) {
    for (const slot of exportedSlots) {
      if (slot.category === 'alternates' || slot.category === 'ligatures') {
        continue;
      }
      if (
        slot.form === 'isolated' &&
        (slot.category === 'arabic_letters' || slot.category === 'hamza_forms') &&
        glyphHasResolvedArtwork(slot, glyphsById)
      ) {
        const gid = glyphIndexByName.get(slot.productionName);
        addSingleRule('isol', gid, gid);
        continue;
      }
      if (slot.form !== 'initial' && slot.form !== 'medial' && slot.form !== 'final') {
        continue;
      }
      const featureTag =
        slot.form === 'initial' ? 'init' : slot.form === 'medial' ? 'medi' : 'fina';
      const baseGlyph =
        (slot.baseUnicode ? nominalByUnicode.get(slot.baseUnicode) : undefined) ??
        (slot.baseChar ? nominalByBaseChar.get(slot.baseChar) : undefined);
      if (!baseGlyph) continue;
      addSingleRule(
        featureTag,
        glyphIndexByName.get(baseGlyph.productionName),
        glyphIndexByName.get(slot.productionName),
      );
    }

    // Also link `lam_alef` -> `lam_alef.fina` when final ligature is present
    for (const pair of LIGATURE_BASE_PAIRS) {
      addSingleRule(
        'fina',
        glyphIndexByName.get(pair.ligatureBase),
        glyphIndexByName.get(pair.ligatureFinal),
      );
    }
  }

  if (sc.enableMandatoryLamAlef) {
    const lamInitIdx = glyphIndexByName.get('lam.init');
    const lamMediIdx = glyphIndexByName.get('lam.medi');

    for (const pair of LIGATURE_BASE_PAIRS) {
      const ligIsoIdx = glyphIndexByName.get(pair.ligatureBase);
      const ligFinaIdx = glyphIndexByName.get(pair.ligatureFinal);
      const firstGlyph = nominalByUnicode.get(pair.firstUnicode);
      const secondGlyph = nominalByUnicode.get(pair.secondUnicode);
      if (!firstGlyph || !secondGlyph) continue;

      const lamIdx = glyphIndexByName.get(firstGlyph.productionName);
      const alefIdx = glyphIndexByName.get(secondGlyph.productionName);
      const alefFinaIdx = glyphIndexByName.get(`${secondGlyph.productionName}.fina`);

      if (ligIsoIdx && lamIdx && alefIdx) {
        addLigatureRule('rlig', [lamIdx, alefIdx], ligIsoIdx);
      }
      if (ligIsoIdx && lamInitIdx && alefFinaIdx) {
        addLigatureRule('rlig', [lamInitIdx, alefFinaIdx], ligIsoIdx);
      }
      if (ligIsoIdx && lamInitIdx && alefIdx) {
        addLigatureRule('rlig', [lamInitIdx, alefIdx], ligIsoIdx);
      }
      if (ligFinaIdx && lamMediIdx && alefFinaIdx) {
        addLigatureRule('rlig', [lamMediIdx, alefFinaIdx], ligFinaIdx);
      }
      if (ligFinaIdx && lamMediIdx && alefIdx) {
        addLigatureRule('rlig', [lamMediIdx, alefIdx], ligFinaIdx);
      }
    }
  }

  // Custom 2–4 glyph ligatures (rlig, liga, dlig)
  const allowDlig = sc.enableDiscretionaryLigatures ?? true;
  for (const lig of sc.customLigatures ?? []) {
    if (!lig.enabled) continue;
    if (lig.featureTag === 'dlig' && !allowDlig) continue;
    const compIds = lig.components
      .map((name) => glyphIndexByName.get(name))
      .filter((gid): gid is number => gid !== undefined && gid > 0);
    if (compIds.length !== lig.components.length || compIds.length < 2) continue;
    const byId = glyphIndexByName.get(lig.replacementGlyphName);
    addLigatureRule(lig.featureTag, compIds, byId);
  }

  // Contextual alternates & stylistic sets (`calt`, `ss01`..`ss05`) via LookupType 6 Format 3
  const allowCalt = sc.enableContextualAlternates ?? true;
  for (const ctx of sc.contextualRules ?? []) {
    if (!ctx.enabled) continue;
    if (ctx.featureTag === 'calt' && !allowCalt) continue;
    const backtrackIds = ctx.backtrack
      .map((name) => glyphIndexByName.get(name))
      .filter((gid): gid is number => gid !== undefined && gid > 0);
    const lookaheadIds = ctx.lookahead
      .map((name) => glyphIndexByName.get(name))
      .filter((gid): gid is number => gid !== undefined && gid > 0);
    if (
      backtrackIds.length !== ctx.backtrack.length ||
      lookaheadIds.length !== ctx.lookahead.length
    ) {
      continue;
    }
    const targetId = glyphIndexByName.get(ctx.targetGlyphName);
    const replId = glyphIndexByName.get(ctx.replacementGlyphName);
    addContextualRule(ctx.featureTag, backtrackIds, targetId, lookaheadIds, replId);
  }

  // Alternate slots (`salt` and standalone `ss01`..`ss05` alternate slots)
  // Exclude `calt` alternates and `ss01..ss05` alternates that are driven by contextual rules
  const contextualSsReplacements = new Set<string>();
  for (const ctx of sc.contextualRules ?? []) {
    if (ctx.enabled && ctx.featureTag.startsWith('ss')) {
      contextualSsReplacements.add(`${ctx.featureTag}|${ctx.replacementGlyphName}`);
    }
  }
  for (const slot of exportedSlots) {
    if (slot.category !== 'alternates' || slot.unicode !== null) continue;
    const isStylisticSet =
      slot.openTypeFeature === 'ss01' ||
      slot.openTypeFeature === 'ss02' ||
      slot.openTypeFeature === 'ss03' ||
      slot.openTypeFeature === 'ss04' ||
      slot.openTypeFeature === 'ss05';
    const isSaltAlternate = !slot.openTypeFeature || slot.openTypeFeature === 'salt';
    if (!isStylisticSet && !isSaltAlternate) continue;
    if (isSaltAlternate && !sc.enableStylisticAlternates) continue;
    if (
      isStylisticSet &&
      slot.openTypeFeature &&
      contextualSsReplacements.has(`${slot.openTypeFeature}|${slot.productionName}`)
    ) {
      continue;
    }

    const altIdx = glyphIndexByName.get(slot.productionName);
    const targetSlot = project.glyphs.find(
      (g) =>
        g.category !== 'alternates' &&
        g.baseChar === slot.baseChar &&
        g.form === slot.form,
    );
    if (!targetSlot) continue;
    const targetIdx = glyphIndexByName.get(targetSlot.productionName);
    const featureTag = isStylisticSet && slot.openTypeFeature ? slot.openTypeFeature : 'salt';
    addSingleRule(featureTag, targetIdx, altIdx);
  }

  // Generate base CFF SFNT via opentype.js (without opentype.js GSUB; we write GSUB v1.0 directly)
  let sfntBytes = new Uint8Array(font.toArrayBuffer());

  // Build binary GSUB v1.0, GDEF, GPOS, and legacy kern
  const upsertTables: Record<string, Uint8Array> = {};
  const advancedGsub = buildAdvancedGsubTable({
    singles: gsubSingles,
    ligatures: gsubLigatures,
    contextual: gsubContextual,
  });
  if (advancedGsub) {
    upsertTables.GSUB = advancedGsub;
  }
  let hasGdef = false;
  if (includeGdef) {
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
    if (gdefClassifications.length > 0) {
      upsertTables.GDEF = buildGdefTable(gdefClassifications);
      hasGdef = true;
    }
  }

  let gposSummary: LocalFontGposSummary = {
    features: [],
    lookupCount: 0,
    kernPairCount: 0,
    kernClassPairCount: 0,
    markBaseCount: 0,
    markMarkCount: 0,
    mkmkCount: 0,
    cursCount: 0,
  };
  let hasGpos = false;
  if (includeGpos) {
    const gposStats = buildGposTable({
      glyphEntries: exportedEntries,
      glyphIdByName: glyphIndexByName,
      kerningPairs: project.kerningPairs ?? [],
      kerningClasses: project.kerningClasses ?? [],
      enableMarkToBase: sc.enableMarkToBase,
      enableMarkToMark: sc.enableMarkToMark,
      enableCursiveAttachment: sc.enableCursiveAttachment,
    });
    if (gposStats.tableBytes) {
      upsertTables.GPOS = gposStats.tableBytes;
      hasGpos = true;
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

  let hasLegacyKern = false;
  if (includeLegacyKern && (project.kerningPairs?.length ?? 0) > 0) {
    const expandedPairs = expandLegacyKernPairs(project, glyphIndexByName);
    const kernBytes = buildKernTable(expandedPairs);
    if (kernBytes) {
      upsertTables.kern = kernBytes;
      hasLegacyKern = true;
    }
  }

  if (Object.keys(upsertTables).length > 0) {
    sfntBytes = new Uint8Array(rebuildSfntWithTables(sfntBytes, { upsert: upsertTables }));
  }

  // Harden OS/2 (usWeightClass, fsSelection + USE_TYPO_METRICS, ulUnicodeRange/CodePageRange, sxHeight/sCapHeight, Win mark bounds), hhea & head
  sfntBytes = patchOs2AndHeadTables(sfntBytes, {
    styleName: project.metadata.styleName,
    version: project.metadata.version,
    ascender,
    descender,
    topMarkMaxY: project.metrics.topMarkZoneTop,
    bottomMarkMinY: project.metrics.bottomMarkZoneBottom,
    xHeight: project.metrics.xHeight,
    capHeight: project.metrics.capHeight,
    codePoints: seenCodePoints,
  });

  // Convert CFF SFNT to TrueType SFNT when compiling `.ttf` or `.woff` (with TTF flavor)
  const targetSfntMode: 'otf' | 'ttf' =
    format === 'ttf' || (format === 'woff' && woffFlavor === 'ttf') ? 'ttf' : 'otf';
  if (targetSfntMode === 'ttf') {
    sfntBytes = new Uint8Array(convertCffSfntToTrueTypeSfnt(sfntBytes, ttfGlyphInputs));
  }

  const parsedFinalSfnt = parseSfntContainer(sfntBytes);
  const tables = Array.from(parsedFinalSfnt.tables.keys());

  const finalBytes = format === 'woff' ? packageWoff1(sfntBytes) : sfntBytes;
  const arrayBuffer = finalBytes.buffer.slice(
    finalBytes.byteOffset,
    finalBytes.byteOffset + finalBytes.byteLength,
  ) as ArrayBuffer;

  const limitations: string[] = [];
  if (!hasGpos && (project.kerningPairs.length > 0 || sc.enableMarkToBase)) {
    limitations.push(
      'No GPOS lookups were emitted because matching kerning pairs or mark/base anchors have not been placed yet.',
    );
  }

  return {
    format,
    bytes: finalBytes,
    arrayBuffer,
    filename: buildLocalFontFilename(project, format),
    postScriptName,
    tables,
    glyphCount: otGlyphs.length,
    outlinedCount,
    cmapCount,
    gsubRulesCount,
    gpos: gposSummary,
    hasGdef,
    hasGpos,
    hasLegacyKern,
    limitations,
  };
}

/**
 * Asynchronous counterpart to `compileLocalFont` that also supports WOFF 2.0 (`.woff2`)
 * via lazy-loaded Brotli WASM encoding from an SFNT binary (`ttf` flavor by default).
 */
export async function compileLocalFontAsync(
  project: FontProject,
  options: LocalFontCompileOptions = {},
): Promise<LocalFontCompileResult> {
  const format: LocalFontFormat = options.format ?? 'otf';
  if (format !== 'woff2') {
    return compileLocalFont(project, options);
  }

  const baseFlavor: 'ttf' | 'otf' = options.woffFlavor === 'otf' ? 'otf' : 'ttf';
  const baseResult = compileLocalFont(project, {
    ...options,
    format: baseFlavor,
  });
  const woff2Bytes = await encodeWoff2FromSfnt(baseResult.bytes);
  const arrayBuffer = woff2Bytes.buffer.slice(
    woff2Bytes.byteOffset,
    woff2Bytes.byteOffset + woff2Bytes.byteLength,
  ) as ArrayBuffer;

  return {
    ...baseResult,
    format: 'woff2',
    bytes: woff2Bytes,
    arrayBuffer,
    filename: buildLocalFontFilename(project, 'woff2'),
  };
}
