import type * as opentypeNamespace from 'opentype.js';
import { computeCompoundMarkAttachments } from '../anchorEngine';
import {
  buildGlyphLookupMap,
  computePathDataBounds,
  glyphHasResolvedArtwork,
  resolveGlyphComposite,
  transformPathDataAffine,
} from '../componentResolver';
import { parseSubpaths } from '../pathGeometry';
import {
  resolvePreviewDisplayLayersForComposite,
  type ResolvedGlyphRenderLayer,
} from '../previewPathResolver';
import { rasterizeOpenTypeCommands } from '../rasterOverlapProof';
import type { BoundingBox, FontProject, GlyphDefinition } from '../types';

export type BaseLetterGroupId =
  | 'short'
  | 'tall'
  | 'dotted_top'
  | 'dotted_bottom'
  | 'descender';

export interface MarkAuditBaseSpec {
  char: string;
  labelEn: string;
  labelAr: string;
  groups: readonly BaseLetterGroupId[];
}

export interface MarkAuditComboSpec {
  id: string;
  chars: readonly string[];
  labelEn: string;
  labelAr: string;
  isMkmk: boolean;
}

export const MARK_AUDIT_BASE_GROUPS: readonly {
  id: BaseLetterGroupId;
  labelEn: string;
  labelAr: string;
}[] = [
  { id: 'short', labelEn: 'Short', labelAr: 'قصيرة' },
  { id: 'tall', labelEn: 'Tall', labelAr: 'مرتفعة' },
  { id: 'dotted_top', labelEn: 'Dotted Top', labelAr: 'منقوطة أعلى' },
  { id: 'dotted_bottom', labelEn: 'Dotted Bottom', labelAr: 'منقوطة أسفل' },
  { id: 'descender', labelEn: 'Descender', labelAr: 'هابطة' },
] as const;

export const MARK_AUDIT_BASES: readonly MarkAuditBaseSpec[] = [
  { char: 'ب', labelEn: 'Beh', labelAr: 'باء', groups: ['short', 'dotted_bottom'] },
  { char: 'د', labelEn: 'Dal', labelAr: 'دال', groups: ['short'] },
  { char: 'ر', labelEn: 'Reh', labelAr: 'راء', groups: ['short', 'descender'] },
  { char: 'س', labelEn: 'Seen', labelAr: 'سين', groups: ['short'] },
  { char: 'أ', labelEn: 'Alef Hamza', labelAr: 'ألف مهموزة', groups: ['tall'] },
  { char: 'ك', labelEn: 'Kaf', labelAr: 'كاف', groups: ['tall'] },
  { char: 'ل', labelEn: 'Lam', labelAr: 'لام', groups: ['tall'] },
  { char: 'ط', labelEn: 'Tah', labelAr: 'طاء', groups: ['tall'] },
  { char: 'ت', labelEn: 'Teh', labelAr: 'تاء', groups: ['dotted_top'] },
  { char: 'ث', labelEn: 'Theh', labelAr: 'ثاء', groups: ['dotted_top'] },
  { char: 'ن', labelEn: 'Noon', labelAr: 'نون', groups: ['dotted_top', 'descender'] },
  { char: 'ف', labelEn: 'Feh', labelAr: 'فاء', groups: ['dotted_top'] },
  { char: 'ق', labelEn: 'Qaf', labelAr: 'قاف', groups: ['dotted_top'] },
  { char: 'ج', labelEn: 'Jeem', labelAr: 'جيم', groups: ['dotted_bottom', 'descender'] },
  { char: 'ي', labelEn: 'Yeh', labelAr: 'ياء', groups: ['dotted_bottom', 'descender'] },
  { char: 'ح', labelEn: 'Hah', labelAr: 'حاء', groups: ['descender'] },
  { char: 'ع', labelEn: 'Ain', labelAr: 'عين', groups: ['descender'] },
  { char: 'م', labelEn: 'Meem', labelAr: 'ميم', groups: ['descender'] },
  { char: 'و', labelEn: 'Waw', labelAr: 'واو', groups: ['descender'] },
] as const;

export const MARK_AUDIT_COMBOS: readonly MarkAuditComboSpec[] = [
  { id: 'fatha', chars: ['\u064E'], labelEn: 'Fatha', labelAr: 'فتحة', isMkmk: false },
  { id: 'kasra', chars: ['\u0650'], labelEn: 'Kasra', labelAr: 'كسرة', isMkmk: false },
  { id: 'damma', chars: ['\u064F'], labelEn: 'Damma', labelAr: 'ضمة', isMkmk: false },
  { id: 'sukun', chars: ['\u0652'], labelEn: 'Sukun', labelAr: 'سكون', isMkmk: false },
  { id: 'fathatan', chars: ['\u064B'], labelEn: 'Fathatan', labelAr: 'تنوين فتح', isMkmk: false },
  { id: 'kasratan', chars: ['\u064D'], labelEn: 'Kasratan', labelAr: 'تنوين كسر', isMkmk: false },
  { id: 'dammatan', chars: ['\u064C'], labelEn: 'Dammatan', labelAr: 'تنوين ضم', isMkmk: false },
  { id: 'madda', chars: ['\u0653'], labelEn: 'Madda', labelAr: 'مدّة', isMkmk: false },
  { id: 'dagger_alef', chars: ['\u0670'], labelEn: 'Dagger Alef', labelAr: 'ألف خنجرية', isMkmk: false },
  {
    id: 'shadda_fatha',
    chars: ['\u0651', '\u064E'],
    labelEn: 'Shadda + Fatha',
    labelAr: 'شدّة + فتحة',
    isMkmk: true,
  },
  {
    id: 'shadda_kasra',
    chars: ['\u0651', '\u0650'],
    labelEn: 'Shadda + Kasra',
    labelAr: 'شدّة + كسرة',
    isMkmk: true,
  },
  {
    id: 'shadda_damma',
    chars: ['\u0651', '\u064F'],
    labelEn: 'Shadda + Damma',
    labelAr: 'شدّة + ضمة',
    isMkmk: true,
  },
  {
    id: 'shadda_fathatan',
    chars: ['\u0651', '\u064B'],
    labelEn: 'Shadda + Tanwin',
    labelAr: 'شدّة + تنوين',
    isMkmk: true,
  },
  {
    id: 'shadda_dagger',
    chars: ['\u0651', '\u0670'],
    labelEn: 'Shadda + Dagger Alef',
    labelAr: 'شدّة + ألف خنجرية',
    isMkmk: true,
  },
] as const;

export type MarkStackingCellStatus = 'pass' | 'collision' | 'unanchored' | 'missing';

export interface MarkStackingCell {
  id: string;
  baseChar: string;
  baseLabelEn: string;
  baseLabelAr: string;
  baseGroups: readonly BaseLetterGroupId[];
  comboId: string;
  comboLabelEn: string;
  comboLabelAr: string;
  isMkmk: boolean;
  sampleText: string;
  status: MarkStackingCellStatus;
  /** Colliding pixels between base outline (including dots) and attached diacritic(s). */
  baseMarkOverlapPx: number;
  /** Colliding pixels between mark 1 (e.g. Shadda) and mark 2 (e.g. Fatha). */
  markMarkOverlapPx: number;
  /** Total colliding pixels on the 48×48 raster proof grid. */
  totalOverlapPx: number;
  /** True when every mark in the combo resolved a valid GPOS anchor attachment. */
  allAnchored: boolean;
  baseGlyphId: string | null;
  markGlyphIds: string[];
  /** Positioned SVG path layers in Y-up font coordinates for crisp preview rendering. */
  basePaths: string[];
  /** Compound per-layer SVG paths for base glyph with normalized winding so counters punch out cleanly. */
  baseLayers: ResolvedGlyphRenderLayer[];
  markLayers: Array<{
    glyphId: string;
    paths: string[];
    renderLayers: ResolvedGlyphRenderLayer[];
    colliding: boolean;
    anchored: boolean;
  }>;
  viewBounds: BoundingBox | null;
}

export interface MarkStackingAuditReport {
  cells: MarkStackingCell[];
  counts: {
    total: number;
    pass: number;
    collision: number;
    unanchored: number;
    missing: number;
  };
}

/**
 * Converts normalized SVG path strings into `opentype.js` `PathCommand[]` for
 * exact non-zero winding rasterization via `rasterOverlapProof.ts`.
 */
export function svgPathsToOpenTypeCommands(
  paths: readonly string[],
): opentypeNamespace.PathCommand[] {
  const cmds: opentypeNamespace.PathCommand[] = [];
  for (const d of paths) {
    for (const sp of parseSubpaths(d)) {
      cmds.push({ type: 'M', x: sp.startX, y: sp.startY });
      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          cmds.push({ type: 'L', x: seg.x, y: seg.y });
        } else if (seg.type === 'Q') {
          cmds.push({ type: 'Q', x1: seg.cx, y1: seg.cy, x: seg.x, y: seg.y });
        } else if (seg.type === 'C') {
          cmds.push({
            type: 'C',
            x1: seg.x1,
            y1: seg.y1,
            x2: seg.x2,
            y2: seg.y2,
            x: seg.x,
            y: seg.y,
          });
        }
      }
      if (sp.closed) {
        cmds.push({ type: 'Z' });
      }
    }
  }
  return cmds;
}

function boxesOverlap(a: BoundingBox, b: BoundingBox): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

function unionBoxes(boxes: readonly (BoundingBox | null)[]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    if (!b) continue;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  if (!Number.isFinite(minX)) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function countRasterOverlapPixels(a: Uint8Array, b: Uint8Array, threshold = 64): number {
  let overlap = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    if (a[i] >= threshold && b[i] >= threshold) {
      overlap += 1;
    }
  }
  return overlap;
}

/**
 * Runs a full base × diacritic & `mkmk` stacking collision audit using
 * `rasterizeOpenTypeCommands` (`rasterOverlapProof.ts`) on a shared pixel grid.
 */
export function runMarkStackingAudit(
  project: FontProject,
  options: {
    bases?: readonly MarkAuditBaseSpec[];
    combos?: readonly MarkAuditComboSpec[];
    rasterSize?: number;
    supersample?: number;
  } = {},
): MarkStackingAuditReport {
  const bases = options.bases ?? MARK_AUDIT_BASES;
  const combos = options.combos ?? MARK_AUDIT_COMBOS;
  const rasterSize = options.rasterSize ?? 48;
  const supersample = options.supersample ?? 2;

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const nominalByChar = new Map<string, GlyphDefinition>();
  for (const g of project.glyphs) {
    if (g.unicode !== null && g.baseChar) {
      nominalByChar.set(g.baseChar, g);
    }
  }

  const resolvedCache = new Map<
    string,
    { paths: string[]; layers: ResolvedGlyphRenderLayer[]; bounds: BoundingBox | null }
  >();
  const getGlyphPaths = (g: GlyphDefinition) => {
    let cached = resolvedCache.get(g.id);
    if (!cached) {
      const res = resolveGlyphComposite(g, glyphsById);
      const layers = resolvePreviewDisplayLayersForComposite(g, glyphsById);
      cached = {
        paths: res.allFontUnitPaths,
        layers,
        bounds: res.allFontUnitPaths.length > 0 ? computePathDataBounds(res.allFontUnitPaths) : null,
      };
      resolvedCache.set(g.id, cached);
    }
    return cached;
  };

  const cells: MarkStackingCell[] = [];

  for (const baseSpec of bases) {
    const baseGlyph = nominalByChar.get(baseSpec.char) ?? null;
    const baseHasArtwork = Boolean(baseGlyph && glyphHasResolvedArtwork(baseGlyph, glyphsById));
    const baseResolved = baseGlyph && baseHasArtwork ? getGlyphPaths(baseGlyph) : null;

    for (const combo of combos) {
      const sampleText = `${baseSpec.char}${combo.chars.join('')}`;
      const markGlyphs = combo.chars.map((ch) => nominalByChar.get(ch) ?? null);
      const markGlyphIds = markGlyphs
        .filter((g): g is GlyphDefinition => Boolean(g))
        .map((g) => g.id);

      const allMarksHaveArtwork = markGlyphs.every(
        (mg) => mg !== null && glyphHasResolvedArtwork(mg, glyphsById),
      );

      if (!baseGlyph || !baseResolved || !baseResolved.bounds || !allMarksHaveArtwork) {
        cells.push({
          id: `${baseSpec.char}_${combo.id}`,
          baseChar: baseSpec.char,
          baseLabelEn: baseSpec.labelEn,
          baseLabelAr: baseSpec.labelAr,
          baseGroups: baseSpec.groups,
          comboId: combo.id,
          comboLabelEn: combo.labelEn,
          comboLabelAr: combo.labelAr,
          isMkmk: combo.isMkmk,
          sampleText,
          status: 'missing',
          baseMarkOverlapPx: 0,
          markMarkOverlapPx: 0,
          totalOverlapPx: 0,
          allAnchored: false,
          baseGlyphId: baseGlyph?.id ?? null,
          markGlyphIds,
          basePaths: baseResolved?.paths ?? [],
          baseLayers: baseResolved?.layers ?? [],
          markLayers: [],
          viewBounds: baseResolved?.bounds ?? null,
        });
        continue;
      }

      const attachments = computeCompoundMarkAttachments(baseGlyph, markGlyphs, {
        enableMarkToBase: true,
        enableMarkToMark: true,
      });

      const positionedMarks: Array<{
        glyph: GlyphDefinition;
        paths: string[];
        renderLayers: ResolvedGlyphRenderLayer[];
        bounds: BoundingBox | null;
        anchored: boolean;
        colliding: boolean;
      }> = [];

      let allAnchored = true;
      for (let i = 0; i < markGlyphs.length; i += 1) {
        const mg = markGlyphs[i]!;
        const att = attachments[i] ?? null;
        const rawMark = getGlyphPaths(mg);
        if (!att) allAnchored = false;
        const shiftedPaths =
          att && (att.deltaX !== 0 || att.deltaY !== 0)
            ? transformPathDataAffine(rawMark.paths, {
                offsetX: att.deltaX,
                offsetY: att.deltaY,
                scaleX: 1,
                scaleY: 1,
              })
            : rawMark.paths;
        const shiftedLayers =
          att && (att.deltaX !== 0 || att.deltaY !== 0)
            ? resolvePreviewDisplayLayersForComposite(mg, glyphsById, {
                x: att.deltaX,
                y: att.deltaY,
              })
            : rawMark.layers;
        const shiftedBounds =
          shiftedPaths.length > 0 ? computePathDataBounds(shiftedPaths) : null;
        positionedMarks.push({
          glyph: mg,
          paths: shiftedPaths,
          renderLayers: shiftedLayers,
          bounds: shiftedBounds,
          anchored: att !== null,
          colliding: false,
        });
      }

      const combinedBounds = unionBoxes([
        baseResolved.bounds,
        ...positionedMarks.map((pm) => pm.bounds),
      ]);

      let baseMarkOverlapPx = 0;
      let markMarkOverlapPx = 0;

      // Bounding-box pre-filter: only rasterize pairs whose ink bounding boxes actually intersect
      const needsBaseCheck = positionedMarks.some(
        (pm) => pm.bounds && boxesOverlap(baseResolved.bounds!, pm.bounds),
      );
      const needsMarkMarkCheck =
        positionedMarks.length >= 2 &&
        positionedMarks[0].bounds !== null &&
        positionedMarks[1].bounds !== null &&
        boxesOverlap(positionedMarks[0].bounds, positionedMarks[1].bounds);

      if (combinedBounds && (needsBaseCheck || needsMarkMarkCheck)) {
        const pad = 24;
        const fixedBounds = {
          minX: combinedBounds.minX - pad,
          minY: combinedBounds.minY - pad,
          maxX: combinedBounds.maxX + pad,
          maxY: combinedBounds.maxY + pad,
        };
        const rasterOpts = {
          width: rasterSize,
          height: rasterSize,
          supersample,
          fixedBounds,
        };

        const baseRaster = needsBaseCheck
          ? rasterizeOpenTypeCommands(svgPathsToOpenTypeCommands(baseResolved.paths), rasterOpts)
          : null;

        const markRasters = positionedMarks.map((pm, idx) => {
          const overlapsBase =
            baseRaster !== null &&
            pm.bounds !== null &&
            boxesOverlap(baseResolved.bounds!, pm.bounds);
          const overlapsOtherMark = needsMarkMarkCheck && (idx === 0 || idx === 1);
          if (!overlapsBase && !overlapsOtherMark) return null;
          return rasterizeOpenTypeCommands(svgPathsToOpenTypeCommands(pm.paths), rasterOpts);
        });

        if (baseRaster) {
          for (let i = 0; i < positionedMarks.length; i += 1) {
            const mr = markRasters[i];
            if (!mr) continue;
            const px = countRasterOverlapPixels(baseRaster.pixels, mr.pixels);
            if (px > 0) {
              baseMarkOverlapPx += px;
              positionedMarks[i].colliding = true;
            }
          }
        }

        if (needsMarkMarkCheck && markRasters[0] && markRasters[1]) {
          const mmPx = countRasterOverlapPixels(markRasters[0].pixels, markRasters[1].pixels);
          if (mmPx > 0) {
            markMarkOverlapPx += mmPx;
            positionedMarks[0].colliding = true;
            positionedMarks[1].colliding = true;
          }
        }
      }

      const totalOverlapPx = baseMarkOverlapPx + markMarkOverlapPx;
      const status: MarkStackingCellStatus =
        totalOverlapPx > 0 ? 'collision' : !allAnchored ? 'unanchored' : 'pass';

      cells.push({
        id: `${baseSpec.char}_${combo.id}`,
        baseChar: baseSpec.char,
        baseLabelEn: baseSpec.labelEn,
        baseLabelAr: baseSpec.labelAr,
        baseGroups: baseSpec.groups,
        comboId: combo.id,
        comboLabelEn: combo.labelEn,
        comboLabelAr: combo.labelAr,
        isMkmk: combo.isMkmk,
        sampleText,
        status,
        baseMarkOverlapPx,
        markMarkOverlapPx,
        totalOverlapPx,
        allAnchored,
        baseGlyphId: baseGlyph.id,
        markGlyphIds,
        basePaths: baseResolved.paths,
        baseLayers: baseResolved.layers,
        markLayers: positionedMarks.map((pm) => ({
          glyphId: pm.glyph.id,
          paths: pm.paths,
          renderLayers: pm.renderLayers,
          colliding: pm.colliding,
          anchored: pm.anchored,
        })),
        viewBounds: combinedBounds,
      });
    }
  }

  return {
    cells,
    counts: {
      total: cells.length,
      pass: cells.filter((c) => c.status === 'pass').length,
      collision: cells.filter((c) => c.status === 'collision').length,
      unanchored: cells.filter((c) => c.status === 'unanchored').length,
      missing: cells.filter((c) => c.status === 'missing').length,
    },
  };
}
