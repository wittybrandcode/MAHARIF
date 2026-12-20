import type * as opentypeNamespace from 'opentype.js';
import { shapeArabicTextForPreview } from './arabicShapingEngine';
import { buildGlyphLookupMap, resolveGlyphComposite } from './componentResolver';
import { parseSubpaths, prepareNormalizedPathsForFontExport } from './pathGeometry';
import { resolvePreviewDisplayPaths, resolvePreviewDisplayPathsForGlyph } from './previewPathResolver';
import { rasterizeOpenTypeCommands, type RasterBitmap } from './rasterOverlapProof';
import type { FontProject, GlyphDefinition } from './types';

export const MICRO_PROOF_SIZES = [10, 11, 12, 13, 14, 16, 20, 28] as const;
export type MicroProofSizePx = (typeof MICRO_PROOF_SIZES)[number];

export interface MicroProofPreset {
  id: string;
  labelEn: string;
  labelAr: string;
  text: string;
}

export const MICRO_PROOF_PRESETS: readonly MicroProofPreset[] = [
  {
    id: 'ui_arabic',
    labelEn: 'UI Prose',
    labelAr: 'نصوص الواجهات',
    text: 'الإعدادات العامة، حفظ التغييرات في الملف رقم ١٤٤٧.',
  },
  {
    id: 'vocalized',
    labelEn: 'Diacritics Stress',
    labelAr: 'اختبار التشكيل',
    text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — كِتَابٌ مُبِينٌ',
  },
  {
    id: 'counters',
    labelEn: 'Counter Clarity',
    labelAr: 'وضوح العيون والفتحات',
    text: 'مهم هو موضوع صعود قوس عين فوق صحن نون',
  },
  {
    id: 'mixed_small',
    labelEn: 'Mixed BiDi',
    labelAr: 'عربي + أرقام',
    text: 'خط محارف 2026 — الحجم 12px · ١٢٣٤٥ «وضوح»',
  },
];

export type MicroLegibilityRisk = 'clear' | 'watch' | 'crowded';

export interface GlyphMicroSizeAnalysis {
  glyphId: string;
  productionName: string;
  arabicName: string;
  referenceDisplay: string;
  hasArtwork: boolean;
  pxSize: number;
  bitmapWidth: number;
  bitmapHeight: number;
  inkCoveragePct: number;
  subpathCount: number;
  closedHoleCandidates: number;
  risk: MicroLegibilityRisk;
  noteEn: string;
  noteAr: string;
  bitmap: RasterBitmap | null;
}

export interface MicroSizeProofReport {
  pxSize: number;
  totalAnalyzed: number;
  clearCount: number;
  watchCount: number;
  crowdedCount: number;
  items: GlyphMicroSizeAnalysis[];
}

export function pathStringsToOpenTypeCommands(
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
        } else {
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

function estimateClosedCounterCandidates(paths: readonly string[]): number {
  // Count inner subpaths with opposite signed area or simply total closed subpaths >= 2
  let closedCount = 0;
  for (const d of paths) {
    for (const sp of parseSubpaths(d)) {
      if (sp.closed) closedCount += 1;
    }
  }
  return Math.max(0, closedCount - 1);
}

/**
 * Counts fully enclosed white (low-opacity) pixel pockets inside the rasterized glyph
 * to detect whether small-size inner counters (like meem, waw, heh) have collapsed.
 */
function countVisibleInteriorCounterPockets(bitmap: RasterBitmap): number {
  const { width, height, pixels } = bitmap;
  if (width < 3 || height < 3) return 0;

  const visited = new Uint8Array(width * height);
  const threshold = 96; // pixels below this opacity count as open/white background
  const queue: number[] = [];

  const pushIfOpen = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = y * width + x;
    if (visited[idx] || pixels[idx] >= threshold) return;
    visited[idx] = 1;
    queue.push(idx);
  };

  // Flood-fill all exterior white space touching bitmap borders
  for (let x = 0; x < width; x += 1) {
    pushIfOpen(x, 0);
    pushIfOpen(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    pushIfOpen(0, y);
    pushIfOpen(width - 1, y);
  }

  let qHead = 0;
  while (qHead < queue.length) {
    const idx = queue[qHead++];
    const x = idx % width;
    const y = (idx - x) / width;
    pushIfOpen(x - 1, y);
    pushIfOpen(x + 1, y);
    pushIfOpen(x, y - 1);
    pushIfOpen(x, y + 1);
  }

  // Remaining unvisited low-opacity regions are enclosed counters!
  let pockets = 0;
  for (let i = 0; i < width * height; i += 1) {
    if (visited[i] || pixels[i] >= threshold) continue;
    pockets += 1;
    visited[i] = 1;
    const innerQueue = [i];
    let head = 0;
    while (head < innerQueue.length) {
      const idx = innerQueue[head++];
      const x = idx % width;
      const y = (idx - x) / width;
      const neighbors = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (const [nx, ny] of neighbors) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (!visited[nIdx] && pixels[nIdx] < threshold) {
          visited[nIdx] = 1;
          innerQueue.push(nIdx);
        }
      }
    }
  }

  return pockets;
}

/**
 * Rasterizes a single glyph at a low-DPI pixel size (`pxSize`) via `rasterOverlapProof.ts`
 * and scores legibility / counter-collapse risk at screen sizes (10px–28px).
 */
export function inspectGlyphAtMicroSize(
  project: FontProject,
  glyph: GlyphDefinition,
  pxSize: number,
  glyphsById?: ReadonlyMap<string, GlyphDefinition>,
): GlyphMicroSizeAnalysis {
  const safePx = Math.max(8, Math.min(48, Math.round(pxSize)));
  const map = glyphsById ?? buildGlyphLookupMap(project.glyphs);
  const paths: string[] = [];

  const own = resolvePreviewDisplayPathsForGlyph(glyph);
  if (own.paths.length > 0) {
    if (own.fillRule === 'evenodd') {
      const prepared = prepareNormalizedPathsForFontExport(own.paths);
      paths.push(...(prepared.normalizedPathData.length > 0 ? prepared.normalizedPathData : own.paths));
    } else {
      paths.push(...own.paths);
    }
  }

  const composite = resolveGlyphComposite(glyph, map);
  for (const layer of composite.layers) {
    if (layer.cycleBlocked || layer.pathData.length === 0) continue;
    const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
    if (resolved.paths.length > 0) {
      if (resolved.fillRule === 'evenodd') {
        const prepared = prepareNormalizedPathsForFontExport(resolved.paths);
        paths.push(...(prepared.normalizedPathData.length > 0 ? prepared.normalizedPathData : resolved.paths));
      } else {
        paths.push(...resolved.paths);
      }
    }
  }

  const filteredPaths = paths.filter((p) => p && p.trim().length > 0);
  if (filteredPaths.length === 0) {
    return {
      glyphId: glyph.id,
      productionName: glyph.productionName,
      arabicName: glyph.arabicName,
      referenceDisplay: glyph.referenceDisplay,
      hasArtwork: false,
      pxSize: safePx,
      bitmapWidth: safePx,
      bitmapHeight: safePx,
      inkCoveragePct: 0,
      subpathCount: 0,
      closedHoleCandidates: 0,
      risk: 'clear',
      noteEn: 'No vector outline drawn yet.',
      noteAr: 'لا يوجد مسار مرسوم لهذا المحرف بعد.',
      bitmap: null,
    };
  }

  const commands = pathStringsToOpenTypeCommands(filteredPaths);
  let subpathCount = 0;
  for (const cmd of commands) {
    if (cmd.type === 'M') subpathCount += 1;
  }
  const closedHoleCandidates = estimateClosedCounterCandidates(filteredPaths);
  // Add small margin around the glyph raster so border flood-fill sees true outside space
  const rasterDim = Math.max(10, safePx + 2);
  const bitmap = rasterizeOpenTypeCommands(commands, {
    width: rasterDim,
    height: rasterDim,
    padding: Math.max(24, Math.round(project.metrics.unitsPerEm * 0.05)),
    supersample: 2,
  });

  let inkSum = 0;
  for (let i = 0; i < bitmap.pixels.length; i += 1) {
    inkSum += bitmap.pixels[i] / 255;
  }
  const inkCoveragePct = Math.round((inkSum / bitmap.pixels.length) * 100);
  const visibleCounters = countVisibleInteriorCounterPockets(bitmap);

  let risk: MicroLegibilityRisk = 'clear';
  let noteEn = `Crisp at ${safePx}px (${inkCoveragePct}% ink density).`;
  let noteAr = `واضح عند ${safePx}px (كثافة حبر ${inkCoveragePct}%).`;

  if (closedHoleCandidates > 0 && visibleCounters === 0 && safePx <= 14) {
    risk = 'crowded';
    noteEn = `Inner counter may close up at ${safePx}px (${inkCoveragePct}% ink).`;
    noteAr = `الفتحة الداخلية قد تنغلق عند ${safePx}px (كثافة ${inkCoveragePct}%).`;
  } else if (inkCoveragePct >= 52 || (closedHoleCandidates > 1 && visibleCounters < closedHoleCandidates - 1 && safePx <= 13)) {
    risk = 'crowded';
    noteEn = `Heavy ink density (${inkCoveragePct}%) risks plugging details at ${safePx}px.`;
    noteAr = `كثافة حبر مرتفعة (${inkCoveragePct}%) قد تدمج التفاصيل عند ${safePx}px.`;
  } else if (inkCoveragePct >= 38 || (subpathCount >= 4 && safePx <= 12)) {
    risk = 'watch';
    noteEn = `Dense shape (${inkCoveragePct}% ink, ${subpathCount} contours) — review dots/gaps at ${safePx}px.`;
    noteAr = `شكل كثيف (${inkCoveragePct}% حبر، ${subpathCount} مسارات) — راجع النقاط والفراغات.`;
  }

  return {
    glyphId: glyph.id,
    productionName: glyph.productionName,
    arabicName: glyph.arabicName,
    referenceDisplay: glyph.referenceDisplay,
    hasArtwork: true,
    pxSize: safePx,
    bitmapWidth: bitmap.width,
    bitmapHeight: bitmap.height,
    inkCoveragePct,
    subpathCount,
    closedHoleCandidates,
    risk,
    noteEn,
    noteAr,
    bitmap,
  };
}

/**
 * Analyzes every unique outlined glyph appearing in the sample text at `pxSize`
 * and summarizes legibility risks.
 */
export function buildSmallSizeProofReport(
  project: FontProject,
  sampleText: string,
  pxSize: number,
): MicroSizeProofReport {
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const shaped = shapeArabicTextForPreview(sampleText, project);
  const seenIds = new Set<string>();
  const targetGlyphs: GlyphDefinition[] = [];

  for (const tok of shaped.tokens) {
    if (!tok.glyph || seenIds.has(tok.glyph.id)) continue;
    seenIds.add(tok.glyph.id);
    targetGlyphs.push(tok.glyph);
  }

  // Fallback to common counter-heavy glyphs if sample text has no matched project glyphs
  if (targetGlyphs.length === 0) {
    const preferred = ['meem', 'waw', 'heh', 'qaf', 'sad', 'ain', 'beh', 'alef'];
    for (const name of preferred) {
      const found = project.glyphs.find((g) => g.productionName === name);
      if (found) targetGlyphs.push(found);
    }
  }

  const items = targetGlyphs
    .slice(0, 24)
    .map((g) => inspectGlyphAtMicroSize(project, g, pxSize, glyphsById));

  let clearCount = 0;
  let watchCount = 0;
  let crowdedCount = 0;
  for (const item of items) {
    if (!item.hasArtwork) continue;
    if (item.risk === 'crowded') crowdedCount += 1;
    else if (item.risk === 'watch') watchCount += 1;
    else clearCount += 1;
  }

  // Sort crowded/watch items to the top for instant designer triage
  const rank: Record<MicroLegibilityRisk, number> = { crowded: 0, watch: 1, clear: 2 };
  items.sort((a, b) => {
    if (a.hasArtwork !== b.hasArtwork) return a.hasArtwork ? -1 : 1;
    return rank[a.risk] - rank[b.risk];
  });

  return {
    pxSize: Math.max(8, Math.min(48, Math.round(pxSize))),
    totalAnalyzed: items.filter((i) => i.hasArtwork).length,
    clearCount,
    watchCount,
    crowdedCount,
    items,
  };
}
