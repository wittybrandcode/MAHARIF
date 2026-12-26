import { parseSfntContainer } from '../sfnt/sfntContainer';
import type { AnchorClass } from '../types';

export interface ImportedGlyphAnchor {
  name: string;
  anchorClass: AnchorClass;
  x: number;
  y: number;
  sourceFeature: 'mark' | 'mkmk' | 'curs';
  ligatureComponent?: number;
}

export interface ImportedGposSummary {
  hasGposTable: boolean;
  detectedFeatures: string[];
  hasCursiveAttachment: boolean;
  markBaseGlyphsCount: number;
  markGlyphsCount: number;
  mkmkCarrierCount: number;
  cursiveGlyphsCount: number;
  totalImportedAnchors: number;
}

export interface ExtractedGposAnchorsResult {
  anchorsByGlyphIndex: Map<number, ImportedGlyphAnchor[]>;
  summary: ImportedGposSummary;
}

export interface GposGlyphHint {
  unicode?: number | null;
  productionName?: string;
}

const LOWER_ARABIC_MARK_CODEPOINTS = new Set<number>([
  0x064d, // Kasratan
  0x0650, // Kasra
  0x0655, // Hamza below
  0x0656, // Subscript Alef
  0x065c, // Vowel sign dot below
  0x06ed, // Small low meem
]);

const UPPER_ARABIC_MARK_CODEPOINTS = new Set<number>([
  0x064b, // Fathatan
  0x064c, // Dammatan
  0x064e, // Fatha
  0x064f, // Damma
  0x0651, // Shadda
  0x0652, // Sukun
  0x0653, // Maddah above
  0x0654, // Hamza above
  0x0657, // Inverted damma
  0x0670, // Superscript Alef
]);

function readTag(bytes: Uint8Array, offset: number): string {
  if (offset < 0 || offset + 4 > bytes.length) return '';
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

function readUint16Safe(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 2 > view.byteLength) return null;
  return view.getUint16(offset, false);
}

function readInt16Safe(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 2 > view.byteLength) return null;
  return view.getInt16(offset, false);
}

function readUint32Safe(view: DataView, offset: number): number | null {
  if (offset < 0 || offset + 4 > view.byteLength) return null;
  return view.getUint32(offset, false);
}

function parseCoverageTable(view: DataView, covOffset: number): number[] {
  const format = readUint16Safe(view, covOffset);
  if (format === 1) {
    const count = readUint16Safe(view, covOffset + 2);
    if (count === null || count > 65535) return [];
    const glyphs: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const gid = readUint16Safe(view, covOffset + 4 + i * 2);
      if (gid === null) break;
      glyphs.push(gid);
    }
    return glyphs;
  }
  if (format === 2) {
    const rangeCount = readUint16Safe(view, covOffset + 2);
    if (rangeCount === null || rangeCount > 65535) return [];
    const glyphs: number[] = [];
    for (let i = 0; i < rangeCount; i += 1) {
      const recOff = covOffset + 4 + i * 6;
      const startGid = readUint16Safe(view, recOff);
      const endGid = readUint16Safe(view, recOff + 2);
      if (startGid === null || endGid === null || endGid < startGid) continue;
      if (endGid - startGid > 65535) continue;
      for (let g = startGid; g <= endGid; g += 1) {
        glyphs.push(g);
      }
    }
    return glyphs;
  }
  return [];
}

function parseAnchorTable(
  view: DataView,
  anchorOffset: number,
  coordScale: number,
): { x: number; y: number } | null {
  const format = readUint16Safe(view, anchorOffset);
  if (format !== 1 && format !== 2 && format !== 3) return null;
  const rawX = readInt16Safe(view, anchorOffset + 2);
  const rawY = readInt16Safe(view, anchorOffset + 4);
  if (rawX === null || rawY === null) return null;
  return {
    x: Math.round(rawX * coordScale),
    y: Math.round(rawY * coordScale),
  };
}

interface ParsedMarkRecord {
  glyphId: number;
  classIdx: number;
  x: number;
  y: number;
}

function parseMarkArray(
  view: DataView,
  markArrayOffset: number,
  markGlyphs: number[],
  coordScale: number,
): ParsedMarkRecord[] {
  const markCount = readUint16Safe(view, markArrayOffset);
  if (markCount === null) return [];
  const len = Math.min(markCount, markGlyphs.length);
  const records: ParsedMarkRecord[] = [];
  for (let i = 0; i < len; i += 1) {
    const recOff = markArrayOffset + 2 + i * 4;
    const classIdx = readUint16Safe(view, recOff);
    const ancRel = readUint16Safe(view, recOff + 2);
    if (classIdx === null || ancRel === null || ancRel === 0) continue;
    const coords = parseAnchorTable(view, markArrayOffset + ancRel, coordScale);
    if (!coords) continue;
    records.push({
      glyphId: markGlyphs[i],
      classIdx,
      x: coords.x,
      y: coords.y,
    });
  }
  return records;
}

function classifyMarkClassVerticalSide(
  classIdx: number,
  markRecords: ParsedMarkRecord[],
  baseCoordsForClass: Array<{ x: number; y: number }>,
  glyphHintsByIndex: ReadonlyMap<number, GposGlyphHint> | undefined,
  baselineSplitY: number,
): 'top' | 'bottom' {
  let upperVotes = 0;
  let lowerVotes = 0;

  if (glyphHintsByIndex) {
    for (const rec of markRecords) {
      if (rec.classIdx !== classIdx) continue;
      const hint = glyphHintsByIndex.get(rec.glyphId);
      if (!hint) continue;
      if (typeof hint.unicode === 'number') {
        if (LOWER_ARABIC_MARK_CODEPOINTS.has(hint.unicode)) {
          lowerVotes += 3;
          continue;
        }
        if (UPPER_ARABIC_MARK_CODEPOINTS.has(hint.unicode)) {
          upperVotes += 3;
          continue;
        }
      }
      const lowerName = (hint.productionName ?? '').toLowerCase();
      if (lowerName.includes('kasra') || lowerName.includes('below') || lowerName.includes('low')) {
        lowerVotes += 2;
      } else if (
        lowerName.includes('fatha') ||
        lowerName.includes('damma') ||
        lowerName.includes('shadda') ||
        lowerName.includes('sukun') ||
        lowerName.includes('maddah') ||
        lowerName.includes('above') ||
        lowerName.includes('high')
      ) {
        upperVotes += 2;
      }
    }
  }

  if (lowerVotes > upperVotes) return 'bottom';
  if (upperVotes > lowerVotes) return 'top';

  if (baseCoordsForClass.length > 0) {
    const avgY =
      baseCoordsForClass.reduce((sum, pt) => sum + pt.y, 0) / baseCoordsForClass.length;
    return avgY < baselineSplitY ? 'bottom' : 'top';
  }

  const marksInClass = markRecords.filter((r) => r.classIdx === classIdx);
  if (marksInClass.length > 0) {
    const avgMarkY = marksInClass.reduce((sum, pt) => sum + pt.y, 0) / marksInClass.length;
    return avgMarkY < baselineSplitY ? 'bottom' : 'top';
  }

  return classIdx === 1 ? 'bottom' : 'top';
}

function defaultNameForAnchorClass(anchorClass: AnchorClass): string {
  switch (anchorClass) {
    case 'top':
      return 'top';
    case 'bottom':
      return 'bottom';
    case 'mark_top':
      return '_top';
    case 'mark_bottom':
      return '_bottom';
    case 'entry':
      return 'entry';
    case 'exit':
      return 'exit';
    default:
      return 'custom';
  }
}

/**
 * Extracts real binary GPOS anchor coordinates (`mark` LookupType 4, `mark` on ligatures
 * LookupType 5, `mkmk` LookupType 6, `curs` LookupType 3, plus `ExtensionPos` LookupType 9)
 * directly from the raw SFNT `GPOS` table so imported fonts preserve authentic mark and
 * cursive attachment coordinates instead of discarding them.
 */
export function extractGposAnchorsFromSfnt(
  sfntBytes: Uint8Array,
  options: {
    coordScale?: number;
    baselineSplitY?: number;
    glyphHintsByIndex?: ReadonlyMap<number, GposGlyphHint>;
  } = {},
): ExtractedGposAnchorsResult {
  const coordScale = options.coordScale ?? 1;
  const baselineSplitY = options.baselineSplitY ?? 120;
  const glyphHintsByIndex = options.glyphHintsByIndex;

  const emptyResult: ExtractedGposAnchorsResult = {
    anchorsByGlyphIndex: new Map(),
    summary: {
      hasGposTable: false,
      detectedFeatures: [],
      hasCursiveAttachment: false,
      markBaseGlyphsCount: 0,
      markGlyphsCount: 0,
      mkmkCarrierCount: 0,
      cursiveGlyphsCount: 0,
      totalImportedAnchors: 0,
    },
  };

  let gposBytes: Uint8Array | undefined;
  try {
    const parsed = parseSfntContainer(sfntBytes);
    gposBytes = parsed.tables.get('GPOS');
  } catch {
    return emptyResult;
  }

  if (!gposBytes || gposBytes.length < 10) {
    return emptyResult;
  }

  const view = new DataView(gposBytes.buffer, gposBytes.byteOffset, gposBytes.byteLength);
  const featureListOffset = readUint16Safe(view, 6);
  const lookupListOffset = readUint16Safe(view, 8);
  if (featureListOffset === null || lookupListOffset === null) {
    return emptyResult;
  }

  const detectedFeaturesSet = new Set<string>();
  const lookupTagsByIndex = new Map<number, Set<string>>();

  const featureCount = readUint16Safe(view, featureListOffset) ?? 0;
  for (let i = 0; i < featureCount; i += 1) {
    const recOff = featureListOffset + 2 + i * 6;
    const tag = readTag(gposBytes, recOff);
    const featRel = readUint16Safe(view, recOff + 4);
    if (!tag || featRel === null) continue;
    detectedFeaturesSet.add(tag);

    const featOff = featureListOffset + featRel;
    const lkIndexCount = readUint16Safe(view, featOff + 2) ?? 0;
    for (let j = 0; j < lkIndexCount; j += 1) {
      const lkIdx = readUint16Safe(view, featOff + 4 + j * 2);
      if (lkIdx === null) continue;
      let tagSet = lookupTagsByIndex.get(lkIdx);
      if (!tagSet) {
        tagSet = new Set();
        lookupTagsByIndex.set(lkIdx, tagSet);
      }
      tagSet.add(tag);
    }
  }

  const anchorsByGlyphIndex = new Map<number, ImportedGlyphAnchor[]>();
  const markBaseGids = new Set<number>();
  const markGids = new Set<number>();
  const mkmkCarrierGids = new Set<number>();
  const cursiveGids = new Set<number>();

  const registerAnchor = (
    glyphId: number,
    anchorClass: AnchorClass,
    x: number,
    y: number,
    sourceFeature: 'mark' | 'mkmk' | 'curs',
    ligatureComponent?: number,
  ) => {
    if (glyphId <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return;
    let list = anchorsByGlyphIndex.get(glyphId);
    if (!list) {
      list = [];
      anchorsByGlyphIndex.set(glyphId, list);
    }
    if (
      list.some(
        (existing) =>
          existing.anchorClass === anchorClass &&
          existing.ligatureComponent === ligatureComponent,
      )
    ) {
      return;
    }
    const baseName = defaultNameForAnchorClass(anchorClass);
    list.push({
      name: ligatureComponent !== undefined ? `${baseName}_${ligatureComponent}` : baseName,
      anchorClass,
      x,
      y,
      sourceFeature,
      ...(ligatureComponent !== undefined ? { ligatureComponent } : {}),
    });
  };

  const processSubtable = (
    lookupType: number,
    subOff: number,
    featureTags: Set<string> | undefined,
    depth = 0,
  ) => {
    if (depth > 4 || subOff <= 0 || subOff >= gposBytes!.length) return;

    // LookupType 9: Extension Positioning (wraps real lookupType & 32-bit offset)
    if (lookupType === 9) {
      const posFormat = readUint16Safe(view, subOff);
      const extType = readUint16Safe(view, subOff + 2);
      const extOffset = readUint32Safe(view, subOff + 4);
      if (posFormat === 1 && extType !== null && extOffset !== null && extType !== 9) {
        processSubtable(extType, subOff + extOffset, featureTags, depth + 1);
      }
      return;
    }

    // LookupType 3: Cursive Attachment (`curs`)
    if (lookupType === 3) {
      const posFormat = readUint16Safe(view, subOff);
      if (posFormat !== 1) return;
      const covRel = readUint16Safe(view, subOff + 2);
      const entryExitCount = readUint16Safe(view, subOff + 4);
      if (covRel === null || entryExitCount === null) return;
      const glyphs = parseCoverageTable(view, subOff + covRel);
      const len = Math.min(entryExitCount, glyphs.length);
      for (let i = 0; i < len; i += 1) {
        const gid = glyphs[i];
        const entryRel = readUint16Safe(view, subOff + 6 + i * 4) ?? 0;
        const exitRel = readUint16Safe(view, subOff + 6 + i * 4 + 2) ?? 0;
        let foundAny = false;
        if (entryRel > 0) {
          const entryPt = parseAnchorTable(view, subOff + entryRel, coordScale);
          if (entryPt) {
            registerAnchor(gid, 'entry', entryPt.x, entryPt.y, 'curs');
            foundAny = true;
          }
        }
        if (exitRel > 0) {
          const exitPt = parseAnchorTable(view, subOff + exitRel, coordScale);
          if (exitPt) {
            registerAnchor(gid, 'exit', exitPt.x, exitPt.y, 'curs');
            foundAny = true;
          }
        }
        if (foundAny) {
          cursiveGids.add(gid);
        }
      }
      return;
    }

    // LookupType 4 (MarkToBase `mark`) & LookupType 6 (MarkToMark `mkmk`) share identical binary layout
    if (lookupType === 4 || lookupType === 6) {
      const posFormat = readUint16Safe(view, subOff);
      if (posFormat !== 1) return;
      const markCovRel = readUint16Safe(view, subOff + 2);
      const baseCovRel = readUint16Safe(view, subOff + 4);
      const markClassCount = readUint16Safe(view, subOff + 6);
      const markArrRel = readUint16Safe(view, subOff + 8);
      const baseArrRel = readUint16Safe(view, subOff + 10);
      if (
        markCovRel === null ||
        baseCovRel === null ||
        markClassCount === null ||
        markClassCount === 0 ||
        markArrRel === null ||
        baseArrRel === null
      ) {
        return;
      }

      const markGlyphs = parseCoverageTable(view, subOff + markCovRel);
      const baseGlyphs = parseCoverageTable(view, subOff + baseCovRel);
      const markRecords = parseMarkArray(view, subOff + markArrRel, markGlyphs, coordScale);

      const baseArrOff = subOff + baseArrRel;
      const baseCount = readUint16Safe(view, baseArrOff) ?? 0;
      const baseLen = Math.min(baseCount, baseGlyphs.length);

      const baseAnchorsByClass = new Map<number, Array<{ glyphId: number; x: number; y: number }>>();
      for (let b = 0; b < baseLen; b += 1) {
        const baseGid = baseGlyphs[b];
        for (let cls = 0; cls < markClassCount; cls += 1) {
          const ancRel =
            readUint16Safe(view, baseArrOff + 2 + (b * markClassCount + cls) * 2) ?? 0;
          if (ancRel === 0) continue;
          const pt = parseAnchorTable(view, baseArrOff + ancRel, coordScale);
          if (!pt) continue;
          let list = baseAnchorsByClass.get(cls);
          if (!list) {
            list = [];
            baseAnchorsByClass.set(cls, list);
          }
          list.push({ glyphId: baseGid, x: pt.x, y: pt.y });
        }
      }

      const sourceFeature: 'mark' | 'mkmk' =
        lookupType === 6 || (featureTags?.has('mkmk') && !featureTags?.has('mark'))
          ? 'mkmk'
          : 'mark';

      // Determine vertical side ('top' vs 'bottom') for each markClass in this subtable
      const sideByClass = new Map<number, 'top' | 'bottom'>();
      for (let cls = 0; cls < markClassCount; cls += 1) {
        const basePts = baseAnchorsByClass.get(cls) ?? [];
        sideByClass.set(
          cls,
          classifyMarkClassVerticalSide(
            cls,
            markRecords,
            basePts,
            glyphHintsByIndex,
            baselineSplitY,
          ),
        );
      }

      for (const mRec of markRecords) {
        const side = sideByClass.get(mRec.classIdx) ?? 'top';
        const markAnchorClass: AnchorClass = side === 'bottom' ? 'mark_bottom' : 'mark_top';
        registerAnchor(mRec.glyphId, markAnchorClass, mRec.x, mRec.y, sourceFeature);
        markGids.add(mRec.glyphId);
      }

      for (const [cls, basePts] of baseAnchorsByClass.entries()) {
        const side = sideByClass.get(cls) ?? 'top';
        const baseAnchorClass: AnchorClass = side === 'bottom' ? 'bottom' : 'top';
        for (const bp of basePts) {
          registerAnchor(bp.glyphId, baseAnchorClass, bp.x, bp.y, sourceFeature);
          if (sourceFeature === 'mkmk') {
            mkmkCarrierGids.add(bp.glyphId);
          } else {
            markBaseGids.add(bp.glyphId);
          }
        }
      }
      return;
    }

    // LookupType 5: MarkToLigature Attachment (`mark` on ligatures like `lam_alef`)
    if (lookupType === 5) {
      const posFormat = readUint16Safe(view, subOff);
      if (posFormat !== 1) return;
      const markCovRel = readUint16Safe(view, subOff + 2);
      const ligCovRel = readUint16Safe(view, subOff + 4);
      const markClassCount = readUint16Safe(view, subOff + 6);
      const markArrRel = readUint16Safe(view, subOff + 8);
      const ligArrRel = readUint16Safe(view, subOff + 10);
      if (
        markCovRel === null ||
        ligCovRel === null ||
        markClassCount === null ||
        markClassCount === 0 ||
        markArrRel === null ||
        ligArrRel === null
      ) {
        return;
      }

      const markGlyphs = parseCoverageTable(view, subOff + markCovRel);
      const ligGlyphs = parseCoverageTable(view, subOff + ligCovRel);
      const markRecords = parseMarkArray(view, subOff + markArrRel, markGlyphs, coordScale);

      const ligArrOff = subOff + ligArrRel;
      const ligCount = readUint16Safe(view, ligArrOff) ?? 0;
      const ligLen = Math.min(ligCount, ligGlyphs.length);

      const ligAnchorsByClass = new Map<
        number,
        Array<{ glyphId: number; x: number; y: number; ligatureComponent: number }>
      >();
      for (let i = 0; i < ligLen; i += 1) {
        const ligGid = ligGlyphs[i];
        const ligAttachRel = readUint16Safe(view, ligArrOff + 2 + i * 2) ?? 0;
        if (ligAttachRel === 0) continue;
        const ligAttachOff = ligArrOff + ligAttachRel;
        const compCount = readUint16Safe(view, ligAttachOff) ?? 0;
        for (let cls = 0; cls < markClassCount; cls += 1) {
          for (let comp = 0; comp < compCount; comp += 1) {
            const ancRel =
              readUint16Safe(view, ligAttachOff + 2 + (comp * markClassCount + cls) * 2) ?? 0;
            if (ancRel === 0) continue;
            const pt = parseAnchorTable(view, ligAttachOff + ancRel, coordScale);
            if (!pt) continue;
            let list = ligAnchorsByClass.get(cls);
            if (!list) {
              list = [];
              ligAnchorsByClass.set(cls, list);
            }
            list.push({ glyphId: ligGid, x: pt.x, y: pt.y, ligatureComponent: comp + 1 });
          }
        }
      }

      const sideByClass = new Map<number, 'top' | 'bottom'>();
      for (let cls = 0; cls < markClassCount; cls += 1) {
        sideByClass.set(
          cls,
          classifyMarkClassVerticalSide(
            cls,
            markRecords,
            ligAnchorsByClass.get(cls) ?? [],
            glyphHintsByIndex,
            baselineSplitY,
          ),
        );
      }

      for (const mRec of markRecords) {
        const side = sideByClass.get(mRec.classIdx) ?? 'top';
        registerAnchor(
          mRec.glyphId,
          side === 'bottom' ? 'mark_bottom' : 'mark_top',
          mRec.x,
          mRec.y,
          'mark',
        );
        markGids.add(mRec.glyphId);
      }

      for (const [cls, pts] of ligAnchorsByClass.entries()) {
        const side = sideByClass.get(cls) ?? 'top';
        const baseCls: AnchorClass = side === 'bottom' ? 'bottom' : 'top';
        for (const pt of pts) {
          registerAnchor(pt.glyphId, baseCls, pt.x, pt.y, 'mark', pt.ligatureComponent);
          markBaseGids.add(pt.glyphId);
        }
      }
    }
  };

  const lookupCount = readUint16Safe(view, lookupListOffset) ?? 0;
  for (let i = 0; i < lookupCount; i += 1) {
    const lkRel = readUint16Safe(view, lookupListOffset + 2 + i * 2);
    if (lkRel === null) continue;
    const lkOff = lookupListOffset + lkRel;
    const lookupType = readUint16Safe(view, lkOff);
    const subtableCount = readUint16Safe(view, lkOff + 4);
    if (lookupType === null || subtableCount === null) continue;
    const featureTags = lookupTagsByIndex.get(i);

    for (let s = 0; s < subtableCount; s += 1) {
      const subRel = readUint16Safe(view, lkOff + 6 + s * 2);
      if (subRel === null) continue;
      processSubtable(lookupType, lkOff + subRel, featureTags);
    }
  }

  let totalImportedAnchors = 0;
  for (const list of anchorsByGlyphIndex.values()) {
    totalImportedAnchors += list.length;
  }

  return {
    anchorsByGlyphIndex,
    summary: {
      hasGposTable: true,
      detectedFeatures: Array.from(detectedFeaturesSet),
      hasCursiveAttachment: cursiveGids.size > 0,
      markBaseGlyphsCount: markBaseGids.size,
      markGlyphsCount: markGids.size,
      mkmkCarrierCount: mkmkCarrierGids.size,
      cursiveGlyphsCount: cursiveGids.size,
      totalImportedAnchors,
    },
  };
}
