import type { GlyphDefinition } from '../types';
import { LIGATURE_SPEC_PAIRS, parseHexUnicode } from './fontMappingTables';

type HarfBuzzModuleApi = typeof import('harfbuzzjs');
type HarfBuzzFontInstance = InstanceType<HarfBuzzModuleApi['Font']>;

export interface HarfBuzzCompositeGlyphPart {
  glyphId: number;
  dx: number;
  dy: number;
}

export interface HarfBuzzCompositeLigature {
  parts: HarfBuzzCompositeGlyphPart[];
  advanceWidth: number;
  /** Pre-extracted contours in source font units (already translated by each part's dx/dy). */
  sourcePaths: string[];
  partNames: string[];
}

export interface HarfBuzzImportOracleResult {
  singleMatches: Map<string, number>;
  compositeLigatures: Map<string, HarfBuzzCompositeLigature>;
  /**
   * Direct vector contours extracted via HarfBuzz C++ `glyphToJson(gid)` in source font units
   * for glyphs whose outlines `opentype.js` returned empty (e.g. CFF `seac`, deep subroutines,
   * CFF2, or special operators).
   */
  directPathsByGid: Map<number, string[]>;
}

let cachedHarfBuzzPromise: Promise<HarfBuzzModuleApi> | null = null;

async function loadHarfBuzzForImport(): Promise<HarfBuzzModuleApi | null> {
  try {
    if (!cachedHarfBuzzPromise) {
      cachedHarfBuzzPromise = import('harfbuzzjs').catch((err) => {
        cachedHarfBuzzPromise = null;
        throw err;
      });
    }
    return await cachedHarfBuzzPromise;
  } catch {
    return null;
  }
}

const JOINER_CANDIDATE_CODEPOINTS = [
  0x0633, // seen (dotless)
  0x0645, // meem (dotless)
  0x0640, // tatweel (dotless)
  0x0628, // beh
  0x0646, // noon
  0x0641, // feh
];

interface ShapedProbeRun {
  codepoint: number;
  cluster: number;
  xAdvance: number;
  yAdvance: number;
  xOffset: number;
  yOffset: number;
}

interface HbDrawCommand {
  type: 'M' | 'L' | 'Q' | 'C' | 'Z';
  values: number[];
}

function fmtNum(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Extracts SVG contour strings (one per contour, in source font units) directly from
 * HarfBuzz's native C++ outline engine (`hbFont.glyphToJson`), optionally translated
 * by `(offsetX, offsetY)` in source font units.
 */
export function extractHarfBuzzGlyphContours(
  hbFont: HarfBuzzFontInstance,
  glyphId: number,
  offsetX = 0,
  offsetY = 0,
): string[] {
  let commands: HbDrawCommand[];
  try {
    commands = (hbFont.glyphToJson(glyphId) as HbDrawCommand[]) ?? [];
  } catch {
    return [];
  }
  if (!Array.isArray(commands) || commands.length === 0) {
    return [];
  }

  const sx = (n: number) => fmtNum(n + offsetX);
  const sy = (n: number) => fmtNum(n + offsetY);

  const contours: string[] = [];
  let parts: string[] = [];
  let hasSegments = false;

  const flushContour = () => {
    if (parts.length > 0 && hasSegments) {
      contours.push(parts.join(' '));
    }
    parts = [];
    hasSegments = false;
  };

  for (const cmd of commands) {
    const v = cmd.values ?? [];
    if (cmd.type === 'M' && v.length >= 2) {
      flushContour();
      parts.push(`M ${sx(v[0])} ${sy(v[1])}`);
    } else if (cmd.type === 'L' && v.length >= 2) {
      if (parts.length === 0) {
        parts.push(`M ${sx(v[0])} ${sy(v[1])}`);
      } else {
        parts.push(`L ${sx(v[0])} ${sy(v[1])}`);
        hasSegments = true;
      }
    } else if (cmd.type === 'Q' && v.length >= 4) {
      if (parts.length === 0) {
        parts.push(`M ${sx(v[2])} ${sy(v[3])}`);
      } else {
        parts.push(`Q ${sx(v[0])} ${sy(v[1])} ${sx(v[2])} ${sy(v[3])}`);
        hasSegments = true;
      }
    } else if (cmd.type === 'C' && v.length >= 6) {
      if (parts.length === 0) {
        parts.push(`M ${sx(v[4])} ${sy(v[5])}`);
      } else {
        parts.push(
          `C ${sx(v[0])} ${sy(v[1])} ${sx(v[2])} ${sy(v[3])} ${sx(v[4])} ${sy(v[5])}`,
        );
        hasSegments = true;
      }
    } else if (cmd.type === 'Z') {
      if (parts.length > 0) {
        parts.push('Z');
      }
      flushContour();
    }
  }

  flushContour();
  return contours;
}

/**
 * Scales SVG path strings (in source font units) by `coordScale` (when UPM normalization
 * is needed, e.g., 2000 -> 2048). Returns input unchanged when `coordScale === 1`.
 */
export function scalePathDataStrings(paths: readonly string[], coordScale: number): string[] {
  if (coordScale === 1 || paths.length === 0) {
    return paths.slice();
  }
  return paths.map((d) =>
    d.replace(/-?\d+(?:\.\d+)?/g, (token) => {
      const val = Number(token);
      return Number.isFinite(val) ? fmtNum(val * coordScale) : token;
    }),
  );
}

function buildCompositeFromRuns(
  hbFont: HarfBuzzFontInstance,
  runs: ShapedProbeRun[],
  totalSourceGlyphs: number,
): HarfBuzzCompositeLigature | null {
  if (runs.length < 2) return null;
  const parts: HarfBuzzCompositeGlyphPart[] = [];
  const sourcePaths: string[] = [];
  const partNames: string[] = [];
  let cursorX = 0;
  let cursorY = 0;

  for (const run of runs) {
    if (run.codepoint <= 0 || run.codepoint >= totalSourceGlyphs) {
      return null;
    }
    const dx = cursorX + run.xOffset;
    const dy = cursorY + run.yOffset;
    parts.push({ glyphId: run.codepoint, dx, dy });
    const partContours = extractHarfBuzzGlyphContours(hbFont, run.codepoint, dx, dy);
    if (partContours.length > 0) {
      sourcePaths.push(...partContours);
      const name = hbFont.glyphName(run.codepoint);
      partNames.push(name || `#${run.codepoint}`);
    }
    cursorX += run.xAdvance;
    cursorY += run.yAdvance;
  }

  if (sourcePaths.length === 0) {
    return null;
  }

  return {
    parts,
    advanceWidth: Math.max(0, Math.round(cursorX)),
    sourcePaths,
    partNames,
  };
}

/**
 * Uses HarfBuzz WASM to:
 * 1. Recover vector contours via `hbFont.glyphToJson(gid)` for any matched non-space glyphs
 *    whose outlines `opentype.js` returned empty (e.g. CFF `seac`, deep subroutines, CFF2).
 * 2. Probe exact shaped glyph IDs (single-glyph ligatures AND multi-glyph contextual /
 *    decomposed `ccmp` + `mark` + `curs` + `rlig` Lam-Alef ligatures) and missing Arabic
 *    positional forms (`init`/`medi`/`fina`) for any slots that are unmatched or still empty.
 */
export async function resolveMissingArabicGlyphsViaHarfBuzz(
  sfntBytes: Uint8Array,
  missingSlots: readonly GlyphDefinition[],
  unicodeToGlyphIndex: ReadonlyMap<number, number>,
  totalSourceGlyphs: number,
  resolvedKnownIndices?: ReadonlyMap<string, number>,
  emptyMatchedGids?: ReadonlyMap<string, number>,
): Promise<HarfBuzzImportOracleResult> {
  const singleMatches = new Map<string, number>();
  const compositeLigatures = new Map<string, HarfBuzzCompositeLigature>();
  const directPathsByGid = new Map<number, string[]>();

  if (
    sfntBytes.byteLength === 0 ||
    (missingSlots.length === 0 && (!emptyMatchedGids || emptyMatchedGids.size === 0))
  ) {
    return { singleMatches, compositeLigatures, directPathsByGid };
  }

  const ligatureByName = new Map<
    string,
    { isFinal: boolean; firstCp: number; secondCp: number; secondFinaName: string }
  >();
  const secondFinaNameByCp: Record<number, string> = {
    0x0627: 'alef.fina',
    0x0622: 'alefMadda.fina',
    0x0623: 'alefHamzaAbove.fina',
    0x0625: 'alefHamzaBelow.fina',
  };
  for (const spec of LIGATURE_SPEC_PAIRS) {
    const secondFinaName = secondFinaNameByCp[spec.secondCp] ?? '';
    ligatureByName.set(spec.isolatedName, {
      isFinal: false,
      firstCp: spec.firstCp,
      secondCp: spec.secondCp,
      secondFinaName,
    });
    ligatureByName.set(spec.finalName, {
      isFinal: true,
      firstCp: spec.firstCp,
      secondCp: spec.secondCp,
      secondFinaName,
    });
  }

  const probeableMissing = missingSlots.filter((slot) => {
    if (ligatureByName.has(slot.productionName)) return true;
    return (
      slot.category === 'arabic_letters' &&
      (slot.form === 'initial' || slot.form === 'medial' || slot.form === 'final') &&
      Boolean(slot.baseUnicode)
    );
  });

  const hasEmptyMatched = Boolean(emptyMatchedGids && emptyMatchedGids.size > 0);
  if (probeableMissing.length === 0 && !hasEmptyMatched) {
    return { singleMatches, compositeLigatures, directPathsByGid };
  }

  const hb = await loadHarfBuzzForImport();
  if (!hb) {
    return { singleMatches, compositeLigatures, directPathsByGid };
  }

  const blob = new hb.Blob(sfntBytes);
  const face = new hb.Face(blob, 0);
  const upem = face.upem > 0 ? face.upem : 1000;
  const hbFont = new hb.Font(face);
  hbFont.setScale(upem, upem);

  const shapeProbe = (text: string): ShapedProbeRun[] => {
    const buffer = new hb.Buffer();
    try {
      buffer.addText(text);
      buffer.setDirection(hb.Direction.RTL);
      buffer.setScript('Arab');
      buffer.setLanguage('ar');
      hb.shape(hbFont, buffer, []);
      return buffer.getGlyphInfosAndPositions().map((item) => ({
        codepoint: item.codepoint,
        cluster: item.cluster,
        xAdvance: item.xAdvance ?? 0,
        yAdvance: item.yAdvance ?? 0,
        xOffset: item.xOffset ?? 0,
        yOffset: item.yOffset ?? 0,
      }));
    } catch {
      return [];
    } finally {
      (buffer as unknown as { destroy?: () => void }).destroy?.();
    }
  };

  try {
    // 0. Recover outlines directly via HarfBuzz C++ draw engine for any matched glyph whose
    //    `opentype.js` outline extraction returned empty (e.g. CFF seac / deep subroutines).
    const recoveredEmptySlotNames = new Set<string>();
    if (emptyMatchedGids) {
      for (const [prodName, gid] of emptyMatchedGids.entries()) {
        if (gid <= 0 || gid >= totalSourceGlyphs) continue;
        let paths = directPathsByGid.get(gid);
        if (!paths) {
          paths = extractHarfBuzzGlyphContours(hbFont, gid);
          if (paths.length > 0) {
            directPathsByGid.set(gid, paths);
          }
        }
        if (paths && paths.length > 0) {
          recoveredEmptySlotNames.add(prodName);
        }
      }
    }

    const stillMissingSlots = probeableMissing.filter(
      (slot) => !recoveredEmptySlotNames.has(slot.productionName),
    );
    if (stillMissingSlots.length === 0) {
      return { singleMatches, compositeLigatures, directPathsByGid };
    }

    const stillMissingNames = new Set(stillMissingSlots.map((s) => s.productionName));
    const joinerCp = JOINER_CANDIDATE_CODEPOINTS.find((cp) => unicodeToGlyphIndex.has(cp));
    if (joinerCp === undefined) {
      return { singleMatches, compositeLigatures, directPathsByGid };
    }
    const joinerChar = String.fromCodePoint(joinerCp);
    const joinerGid = unicodeToGlyphIndex.get(joinerCp) ?? -1;

    const ensureGidHasHarfBuzzContours = (gid: number): boolean => {
      if (gid <= 0 || gid >= totalSourceGlyphs) return false;
      const cached = directPathsByGid.get(gid);
      if (cached) return cached.length > 0;
      const paths = extractHarfBuzzGlyphContours(hbFont, gid);
      if (paths.length > 0) {
        directPathsByGid.set(gid, paths);
        return true;
      }
      return false;
    };

    // 1. Missing positional Arabic letter forms (`init`, `medi`, `fina`)
    for (const slot of stillMissingSlots) {
      if (ligatureByName.has(slot.productionName)) continue;
      const baseCp = parseHexUnicode(slot.baseUnicode);
      if (baseCp === null) continue;
      const baseGid = unicodeToGlyphIndex.get(baseCp);
      if (baseGid === undefined) continue;

      const ch = String.fromCodePoint(baseCp);

      if (slot.form === 'initial') {
        const runs = shapeProbe(`${ch}${joinerChar}`);
        const firstRuns = runs.filter((r) => r.cluster === 0);
        if (firstRuns.length === 1 && runs.some((r) => r.cluster > 0)) {
          const gid = firstRuns[0].codepoint;
          if (gid > 0 && gid < totalSourceGlyphs && gid !== baseGid && ensureGidHasHarfBuzzContours(gid)) {
            singleMatches.set(slot.productionName, gid);
          }
        }
      } else if (slot.form === 'medial') {
        const runs = shapeProbe(`${joinerChar}${ch}${joinerChar}`);
        if (
          runs.length === 3 &&
          runs[0].cluster > runs[1].cluster &&
          runs[1].cluster > runs[2].cluster
        ) {
          const gid = runs[1].codepoint;
          if (gid > 0 && gid < totalSourceGlyphs && gid !== baseGid && ensureGidHasHarfBuzzContours(gid)) {
            singleMatches.set(slot.productionName, gid);
          }
        }
      } else if (slot.form === 'final') {
        const runs = shapeProbe(`${joinerChar}${ch}`);
        const secondRuns = runs.filter((r) => r.cluster > 0);
        if (secondRuns.length === 1 && runs.some((r) => r.cluster === 0)) {
          const gid = secondRuns[0].codepoint;
          if (gid > 0 && gid < totalSourceGlyphs && gid !== baseGid && ensureGidHasHarfBuzzContours(gid)) {
            singleMatches.set(slot.productionName, gid);
          }
        }
      }
    }

    const getKnownGid = (name: string): number | undefined =>
      resolvedKnownIndices?.get(name) ?? singleMatches.get(name);

    const lamInitGid = getKnownGid('lam.init');
    const lamMediGid = getKnownGid('lam.medi');

    const hasLamAlefShapingSignal = (
      runs: ShapedProbeRun[],
      firstGid: number,
      secondGid: number,
      secondFinaGid: number | undefined,
    ): boolean => {
      if (runs.length >= 3) {
        // e.g. decomposed `lam_init.la + alef_fina.la + hamzaAbove` via `ccmp` + `mark`
        return true;
      }
      let unshapedAdvanceSum = 0;
      let shapedAdvanceSum = 0;
      for (const r of runs) {
        shapedAdvanceSum += r.xAdvance;
        unshapedAdvanceSum += hbFont.glyphHAdvance(r.codepoint);
        if (r.xOffset !== 0 || r.yOffset !== 0 || r.yAdvance !== 0) {
          return true;
        }
        if (
          r.codepoint !== firstGid &&
          r.codepoint !== lamInitGid &&
          r.codepoint !== lamMediGid &&
          r.codepoint !== secondGid &&
          r.codepoint !== secondFinaGid
        ) {
          return true;
        }
      }
      return shapedAdvanceSum !== unshapedAdvanceSum;
    };

    // 2. Mandatory Lam-Alef ligatures (isolated & connected/final)
    for (const [prodName, spec] of ligatureByName.entries()) {
      if (!stillMissingNames.has(prodName)) continue;
      const firstGid = unicodeToGlyphIndex.get(spec.firstCp);
      const secondGid = unicodeToGlyphIndex.get(spec.secondCp);
      if (firstGid === undefined || secondGid === undefined) continue;
      const secondFinaGid = getKnownGid(spec.secondFinaName);

      const lamChar = String.fromCodePoint(spec.firstCp);
      const alefChar = String.fromCodePoint(spec.secondCp);

      if (!spec.isFinal) {
        const runs = shapeProbe(`${lamChar}${alefChar}`);
        if (runs.length === 1) {
          const gid = runs[0].codepoint;
          if (
            gid > 0 &&
            gid < totalSourceGlyphs &&
            gid !== firstGid &&
            gid !== secondGid &&
            ensureGidHasHarfBuzzContours(gid)
          ) {
            singleMatches.set(prodName, gid);
          }
        } else if (runs.length >= 2) {
          const hadEmptyPlaceholder = Boolean(emptyMatchedGids?.has(prodName));
          if (
            hadEmptyPlaceholder ||
            hasLamAlefShapingSignal(runs, firstGid, secondGid, secondFinaGid)
          ) {
            const comp = buildCompositeFromRuns(hbFont, runs, totalSourceGlyphs);
            if (comp) {
              compositeLigatures.set(prodName, comp);
            }
          }
        }
      } else {
        const runs = shapeProbe(`${joinerChar}${lamChar}${alefChar}`);
        const hasJoinerRun = runs.some((r) => r.cluster === 0);
        const lamAlefRuns = runs.filter((r) => r.cluster > 0);
        if (hasJoinerRun && lamAlefRuns.length === 1) {
          const gid = lamAlefRuns[0].codepoint;
          if (
            gid > 0 &&
            gid < totalSourceGlyphs &&
            gid !== firstGid &&
            gid !== secondGid &&
            gid !== joinerGid &&
            ensureGidHasHarfBuzzContours(gid)
          ) {
            singleMatches.set(prodName, gid);
          }
        } else if (hasJoinerRun && lamAlefRuns.length >= 2) {
          const hadEmptyPlaceholder = Boolean(emptyMatchedGids?.has(prodName));
          if (
            hadEmptyPlaceholder ||
            hasLamAlefShapingSignal(lamAlefRuns, firstGid, secondGid, secondFinaGid)
          ) {
            const comp = buildCompositeFromRuns(hbFont, lamAlefRuns, totalSourceGlyphs);
            if (comp) {
              compositeLigatures.set(prodName, comp);
            }
          }
        }
      }
    }
  } finally {
    (hbFont as unknown as { destroy?: () => void }).destroy?.();
    (face as unknown as { destroy?: () => void }).destroy?.();
    (blob as unknown as { destroy?: () => void }).destroy?.();
  }

  return { singleMatches, compositeLigatures, directPathsByGid };
}
