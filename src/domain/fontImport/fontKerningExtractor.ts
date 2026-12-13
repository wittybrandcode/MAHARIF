import type * as opentypeNamespace from 'opentype.js';
import { makeKerningPairId } from '../kerningEngine';
import type { KerningPair } from '../types';
import type { GsubScriptRecord, MatchedFontGlyph } from './fontImportTypes';

/**
 * Extracts kerning pairs between mapped glyphs from both OpenType GPOS PairPos
 * tables (across `arab`/`DFLT` script pairs) and legacy `kern` tables.
 */
export function extractFontKerningPairs(
  font: opentypeNamespace.Font,
  matchedGlyphs: MatchedFontGlyph[],
  coordScale: number,
  detectedFeaturesSet: Set<string>,
): KerningPair[] {
  const kerningPairs: KerningPair[] = [];
  const positionApi = (
    font as unknown as {
      position?: {
        defaultKerningTables?: unknown[];
        getKerningTables?: (script?: string, language?: string) => unknown[] | undefined;
        getKerningValue?: (lookups: unknown[], leftIndex: number, rightIndex: number) => number;
      };
    }
  ).position;

  const gposTablesSet = new Set<unknown>();
  if (positionApi?.defaultKerningTables) {
    for (const tbl of positionApi.defaultKerningTables) {
      gposTablesSet.add(tbl);
    }
  }
  const gposScripts = ((
    font.tables as unknown as { gpos?: { scripts?: GsubScriptRecord[] } }
  )?.gpos?.scripts ?? []) as GsubScriptRecord[];
  if (positionApi?.getKerningTables) {
    const gposPairs: Array<{ script: string; language: string }> = [
      { script: 'arab', language: 'dflt' },
      { script: 'arab', language: 'ARA ' },
      { script: 'DFLT', language: 'dflt' },
    ];
    for (const rec of gposScripts) {
      if (rec.script?.defaultLangSys) gposPairs.push({ script: rec.tag, language: 'dflt' });
      for (const l of rec.script?.langSysRecords ?? []) {
        gposPairs.push({ script: rec.tag, language: l.tag });
      }
    }
    for (const { script, language } of gposPairs) {
      try {
        const tbls = positionApi.getKerningTables(script, language);
        if (tbls) {
          for (const tbl of tbls) gposTablesSet.add(tbl);
        }
      } catch {
        // Ignore unsupported GPOS script lookup edge cases
      }
    }
  }

  const gposKerningTables = Array.from(gposTablesSet);
  const legacyKernPairs = font.kerningPairs ?? {};
  const hasLegacyKern = Object.keys(legacyKernPairs).length > 0;

  if (gposKerningTables.length > 0 || hasLegacyKern) {
    detectedFeaturesSet.add('kern');
    const seenPairKeys = new Set<string>();
    const prodBySourceIndex = new Map<number, string>();
    for (const item of matchedGlyphs) {
      if (!item.isSpace) {
        prodBySourceIndex.set(item.sourceGlyphIndex, item.productionName);
      }
    }

    if (gposKerningTables.length > 0 && positionApi?.getKerningValue) {
      for (const rightItem of matchedGlyphs) {
        if (rightItem.isSpace) continue;
        for (const leftItem of matchedGlyphs) {
          if (leftItem.isSpace) continue;
          let rawKern = 0;
          try {
            rawKern = positionApi.getKerningValue(
              gposKerningTables,
              rightItem.sourceGlyphIndex,
              leftItem.sourceGlyphIndex,
            );
          } catch {
            rawKern = 0;
          }
          if (!Number.isFinite(rawKern) || rawKern === 0) continue;
          const scaledKern = Math.max(-2000, Math.min(2000, Math.round(rawKern * coordScale)));
          if (scaledKern === 0) continue;
          const key = `${rightItem.productionName}|${leftItem.productionName}`;
          if (seenPairKeys.has(key)) continue;
          seenPairKeys.add(key);
          kerningPairs.push({
            id: makeKerningPairId(rightItem.productionName, leftItem.productionName),
            rightGlyph: rightItem.productionName,
            leftGlyph: leftItem.productionName,
            value: scaledKern,
          });
          if (kerningPairs.length >= 1500) break;
        }
        if (kerningPairs.length >= 1500) break;
      }
    }

    if (hasLegacyKern && kerningPairs.length < 1500) {
      for (const [pairKey, rawKern] of Object.entries(legacyKernPairs)) {
        const [idx1Str, idx2Str] = pairKey.split(',');
        const idx1 = Number(idx1Str);
        const idx2 = Number(idx2Str);
        const rightProd = prodBySourceIndex.get(idx1);
        const leftProd = prodBySourceIndex.get(idx2);
        if (!rightProd || !leftProd) continue;
        if (!Number.isFinite(rawKern) || rawKern === 0) continue;
        const scaledKern = Math.max(-2000, Math.min(2000, Math.round(rawKern * coordScale)));
        if (scaledKern === 0) continue;
        const key = `${rightProd}|${leftProd}`;
        if (seenPairKeys.has(key)) continue;
        seenPairKeys.add(key);
        kerningPairs.push({
          id: makeKerningPairId(rightProd, leftProd),
          rightGlyph: rightProd,
          leftGlyph: leftProd,
          value: scaledKern,
        });
        if (kerningPairs.length >= 1500) break;
      }
    }
  }

  return kerningPairs;
}
