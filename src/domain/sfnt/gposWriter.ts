import type { Anchor, AnchorClass, GlyphDefinition, KerningClass, KerningPair } from '../types';
import type { CompiledKernPair } from './gdefWriter';
import {
  buildCursivePosSubtable,
  buildMarkToAnchorSubtable,
  buildPairPosFormat1Subtable,
  buildPairPosFormat2Subtable,
  findAnchor,
} from './gposSubtables';
import { BinaryWriter } from './sfntContainer';

// ---------------------------------------------------------------------------
// GPOS Binary Table Writer (`kern`, `mark`, `mkmk`, `curs`) & Inspector
// ---------------------------------------------------------------------------

export interface GposGlyphEntry {
  glyphId: number;
  glyph: GlyphDefinition;
}

export interface BuildGposContext {
  glyphEntries: GposGlyphEntry[];
  glyphIdByName: Map<string, number>;
  kerningPairs: KerningPair[];
  kerningClasses: KerningClass[];
  enableMarkToBase: boolean;
  enableMarkToMark: boolean;
  enableCursiveAttachment: boolean;
}

export interface GposBuildStats {
  tableBytes: Uint8Array | null;
  features: string[];
  kernPairCount: number;
  kernClassPairCount: number;
  markBaseCount: number;
  markMarkCount: number;
  mkmkCount: number;
  cursCount: number;
  lookupCount: number;
}

interface BuiltGposLookup {
  featureTag: 'kern' | 'mark' | 'mkmk' | 'curs';
  lookupType: number;
  lookupFlag: number;
  subtables: Uint8Array[];
}

export function buildGposTable(ctx: BuildGposContext): GposBuildStats {
  const lookups: BuiltGposLookup[] = [];

  // 1. Kerning (`kern` LookupType 2): individual pairs first, then class pairs
  const exactPairs: CompiledKernPair[] = [];
  const classPairs: KerningPair[] = [];
  for (const pair of ctx.kerningPairs) {
    if (pair.value === 0) continue;
    if (!pair.rightGlyph.startsWith('@') && !pair.leftGlyph.startsWith('@')) {
      const rId = ctx.glyphIdByName.get(pair.rightGlyph);
      const lId = ctx.glyphIdByName.get(pair.leftGlyph);
      if (rId !== undefined && rId > 0 && lId !== undefined && lId > 0) {
        exactPairs.push({ rightGlyphId: rId, leftGlyphId: lId, value: pair.value });
      }
    } else {
      classPairs.push(pair);
    }
  }

  const kernSubtables: Uint8Array[] = [];
  const format1Sub = buildPairPosFormat1Subtable(exactPairs);
  if (format1Sub) kernSubtables.push(format1Sub);

  const format2Result = buildPairPosFormat2Subtable(
    classPairs,
    ctx.kerningClasses,
    ctx.glyphIdByName,
  );
  if (format2Result) kernSubtables.push(format2Result.subtable);

  if (kernSubtables.length > 0) {
    lookups.push({
      featureTag: 'kern',
      lookupType: 2,
      lookupFlag: 0x0008, // IgnoreMarks
      subtables: kernSubtables,
    });
  }

  // 2. Mark-to-Base (`mark` LookupType 4)
  let markBaseCount = 0;
  let markMarkCount = 0;
  if (ctx.enableMarkToBase) {
    const markGlyphs = ctx.glyphEntries.filter(
      (e) => e.glyph.category === 'diacritics' || e.glyph.form === 'mark',
    );
    const baseGlyphs = ctx.glyphEntries.filter(
      (e) =>
        e.glyphId > 0 &&
        e.glyph.category !== 'diacritics' &&
        e.glyph.form !== 'mark' &&
        e.glyph.productionName !== 'space',
    );

    const hasTopPair =
      markGlyphs.some((m) => findAnchor(m.glyph.anchors, 'mark_top')) &&
      baseGlyphs.some((b) => findAnchor(b.glyph.anchors, 'top'));
    const hasBottomPair =
      markGlyphs.some((m) => findAnchor(m.glyph.anchors, 'mark_bottom')) &&
      baseGlyphs.some((b) => findAnchor(b.glyph.anchors, 'bottom'));

    const classMapping: Array<{
      classIdx: number;
      baseClass: AnchorClass;
      markClass: AnchorClass;
    }> = [];
    if (hasTopPair) {
      classMapping.push({
        classIdx: classMapping.length,
        baseClass: 'top',
        markClass: 'mark_top',
      });
    }
    if (hasBottomPair) {
      classMapping.push({
        classIdx: classMapping.length,
        baseClass: 'bottom',
        markClass: 'mark_bottom',
      });
    }

    if (classMapping.length > 0) {
      const mEntries: Array<{ glyphId: number; anchorClass: number; anchor: Anchor }> = [];
      for (const m of markGlyphs) {
        for (const cm of classMapping) {
          const anc = findAnchor(m.glyph.anchors, cm.markClass);
          if (anc) {
            mEntries.push({ glyphId: m.glyphId, anchorClass: cm.classIdx, anchor: anc });
            break;
          }
        }
      }

      const bEntries: Array<{ glyphId: number; anchorsByClass: Map<number, Anchor> }> = [];
      for (const b of baseGlyphs) {
        const anchorsByClass = new Map<number, Anchor>();
        for (const cm of classMapping) {
          const anc = findAnchor(b.glyph.anchors, cm.baseClass);
          if (anc) anchorsByClass.set(cm.classIdx, anc);
        }
        if (anchorsByClass.size > 0) {
          bEntries.push({ glyphId: b.glyphId, anchorsByClass });
        }
      }

      const markRes = buildMarkToAnchorSubtable(mEntries, bEntries, classMapping.length);
      if (markRes) {
        markBaseCount = markRes.baseCount;
        markMarkCount = markRes.markCount;
        lookups.push({
          featureTag: 'mark',
          lookupType: 4,
          lookupFlag: 0x0000,
          subtables: [markRes.subtable],
        });
      }
    }
  }

  // 3. Mark-to-Mark (`mkmk` LookupType 6)
  let mkmkCount = 0;
  if (ctx.enableMarkToMark) {
    const marks = ctx.glyphEntries.filter(
      (e) => e.glyph.category === 'diacritics' || e.glyph.form === 'mark',
    );
    const hasTopStack =
      marks.some((m) => findAnchor(m.glyph.anchors, 'mark_top')) &&
      marks.some((m) => findAnchor(m.glyph.anchors, 'top'));
    const hasBottomStack =
      marks.some((m) => findAnchor(m.glyph.anchors, 'mark_bottom')) &&
      marks.some((m) => findAnchor(m.glyph.anchors, 'bottom'));

    const stackClasses: Array<{
      classIdx: number;
      baseClass: AnchorClass;
      markClass: AnchorClass;
    }> = [];
    if (hasTopStack) {
      stackClasses.push({
        classIdx: stackClasses.length,
        baseClass: 'top',
        markClass: 'mark_top',
      });
    }
    if (hasBottomStack) {
      stackClasses.push({
        classIdx: stackClasses.length,
        baseClass: 'bottom',
        markClass: 'mark_bottom',
      });
    }

    if (stackClasses.length > 0) {
      const m1Entries: Array<{ glyphId: number; anchorClass: number; anchor: Anchor }> = [];
      const m2Entries: Array<{ glyphId: number; anchorsByClass: Map<number, Anchor> }> = [];

      for (const m of marks) {
        for (const sc of stackClasses) {
          const anc = findAnchor(m.glyph.anchors, sc.markClass);
          if (anc) {
            m1Entries.push({ glyphId: m.glyphId, anchorClass: sc.classIdx, anchor: anc });
            break;
          }
        }
        const m2Map = new Map<number, Anchor>();
        for (const sc of stackClasses) {
          const anc = findAnchor(m.glyph.anchors, sc.baseClass);
          if (anc) m2Map.set(sc.classIdx, anc);
        }
        if (m2Map.size > 0) {
          m2Entries.push({ glyphId: m.glyphId, anchorsByClass: m2Map });
        }
      }

      const mkmkRes = buildMarkToAnchorSubtable(m1Entries, m2Entries, stackClasses.length);
      if (mkmkRes) {
        mkmkCount = mkmkRes.baseCount;
        lookups.push({
          featureTag: 'mkmk',
          lookupType: 6,
          lookupFlag: 0x0000,
          subtables: [mkmkRes.subtable],
        });
      }
    }
  }

  // 4. Cursive Attachment (`curs` LookupType 3)
  let cursCount = 0;
  if (ctx.enableCursiveAttachment) {
    const cursEntries = ctx.glyphEntries.map((e) => ({
      glyphId: e.glyphId,
      entry: findAnchor(e.glyph.anchors, 'entry'),
      exit: findAnchor(e.glyph.anchors, 'exit'),
    }));
    const cursRes = buildCursivePosSubtable(cursEntries);
    if (cursRes) {
      cursCount = cursRes.count;
      lookups.push({
        featureTag: 'curs',
        lookupType: 3,
        lookupFlag: 0x0008, // IgnoreMarks
        subtables: [cursRes.subtable],
      });
    }
  }

  if (lookups.length === 0) {
    return {
      tableBytes: null,
      features: [],
      kernPairCount: 0,
      kernClassPairCount: 0,
      markBaseCount: 0,
      markMarkCount: 0,
      mkmkCount: 0,
      cursCount: 0,
      lookupCount: 0,
    };
  }

  // Feature ordering in OpenType FeatureList must be sorted ascending by ASCII tag
  const featureOrder: Array<'curs' | 'kern' | 'mark' | 'mkmk'> = ['curs', 'kern', 'mark', 'mkmk'];
  const activeFeatureTags = featureOrder.filter((tag) =>
    lookups.some((l) => l.featureTag === tag),
  );

  // LookupList binary
  const lookupBuffers: Uint8Array[] = lookups.map((lk) => {
    const headerLen = 6 + lk.subtables.length * 2;
    let pos = headerLen;
    const subOffsets: number[] = [];
    for (const sub of lk.subtables) {
      subOffsets.push(pos);
      pos += sub.length;
    }
    const lw = new BinaryWriter(pos);
    lw.writeUint16(lk.lookupType);
    lw.writeUint16(lk.lookupFlag);
    lw.writeUint16(lk.subtables.length);
    for (const off of subOffsets) lw.writeUint16(off);
    for (const sub of lk.subtables) lw.writeBytes(sub);
    return lw.toUint8Array();
  });

  const lookupListHeaderLen = 2 + lookupBuffers.length * 2;
  let lookupPos = lookupListHeaderLen;
  const lookupOffsets: number[] = [];
  for (const buf of lookupBuffers) {
    lookupOffsets.push(lookupPos);
    lookupPos += buf.length;
  }
  const lookupListW = new BinaryWriter(lookupPos);
  lookupListW.writeUint16(lookupBuffers.length);
  for (const off of lookupOffsets) lookupListW.writeUint16(off);
  for (const buf of lookupBuffers) lookupListW.writeBytes(buf);
  const lookupListBytes = lookupListW.toUint8Array();

  // FeatureList binary (sorted strictly ascending by tag)
  const featureTables: Array<{ tag: string; bytes: Uint8Array }> = activeFeatureTags.map((tag) => {
    const indices: number[] = [];
    lookups.forEach((lk, idx) => {
      if (lk.featureTag === tag) indices.push(idx);
    });
    const fw = new BinaryWriter(4 + indices.length * 2);
    fw.writeUint16(0); // featureParamsOffset = NULL
    fw.writeUint16(indices.length);
    for (const idx of indices) fw.writeUint16(idx);
    return { tag, bytes: fw.toUint8Array() };
  });

  const featureListHeaderLen = 2 + featureTables.length * 6;
  let featPos = featureListHeaderLen;
  const featOffsets: number[] = [];
  for (const ft of featureTables) {
    featOffsets.push(featPos);
    featPos += ft.bytes.length;
  }
  const featureListW = new BinaryWriter(featPos);
  featureListW.writeUint16(featureTables.length);
  for (let i = 0; i < featureTables.length; i += 1) {
    featureListW.writeTag(featureTables[i].tag);
    featureListW.writeUint16(featOffsets[i]);
  }
  for (const ft of featureTables) featureListW.writeBytes(ft.bytes);
  const featureListBytes = featureListW.toUint8Array();

  // ScriptList binary: 'DFLT' then 'arab'
  const scriptTags = ['DFLT', 'arab'];
  const langSysW = new BinaryWriter(6 + featureTables.length * 2);
  langSysW.writeUint16(0); // lookupOrderOffset = NULL
  langSysW.writeUint16(0xffff); // requiredFeatureIndex = none
  langSysW.writeUint16(featureTables.length);
  for (let i = 0; i < featureTables.length; i += 1) {
    langSysW.writeUint16(i);
  }
  const langSysBytes = langSysW.toUint8Array();
  const scriptW = new BinaryWriter(4 + langSysBytes.length);
  scriptW.writeUint16(4); // defaultLangSysOffset from Script start
  scriptW.writeUint16(0); // langSysCount = 0
  scriptW.writeBytes(langSysBytes);
  const scriptBytes = scriptW.toUint8Array();

  const scriptListHeaderLen = 2 + scriptTags.length * 6;
  const scriptListW = new BinaryWriter(scriptListHeaderLen + scriptBytes.length * scriptTags.length);
  scriptListW.writeUint16(scriptTags.length);
  for (let i = 0; i < scriptTags.length; i += 1) {
    scriptListW.writeTag(scriptTags[i]);
    scriptListW.writeUint16(scriptListHeaderLen + i * scriptBytes.length);
  }
  for (let i = 0; i < scriptTags.length; i += 1) {
    scriptListW.writeBytes(scriptBytes);
  }
  const scriptListBytes = scriptListW.toUint8Array();

  // Assemble GPOS v1.0
  const gposHeaderLen = 10;
  const scriptListOffset = gposHeaderLen;
  const featureListOffset = scriptListOffset + scriptListBytes.length;
  const lookupListOffset = featureListOffset + featureListBytes.length;

  const gposW = new BinaryWriter(lookupListOffset + lookupListBytes.length);
  gposW.writeUint16(1); // majorVersion
  gposW.writeUint16(0); // minorVersion
  gposW.writeUint16(scriptListOffset);
  gposW.writeUint16(featureListOffset);
  gposW.writeUint16(lookupListOffset);
  gposW.writeBytes(scriptListBytes);
  gposW.writeBytes(featureListBytes);
  gposW.writeBytes(lookupListBytes);

  return {
    tableBytes: gposW.toUint8Array(),
    features: activeFeatureTags,
    kernPairCount: exactPairs.length,
    kernClassPairCount: format2Result?.effectivePairs ?? 0,
    markBaseCount,
    markMarkCount,
    mkmkCount,
    cursCount,
    lookupCount: lookups.length,
  };
}

export interface GposBinaryInspection {
  versionMajor: number;
  versionMinor: number;
  scripts: string[];
  features: string[];
  lookups: Array<{
    lookupType: number;
    lookupFlag: number;
    subtableCount: number;
  }>;
  markSubtableSummary?: {
    markCount: number;
    baseCount: number;
    classCount: number;
  };
  mkmkSubtableSummary?: {
    mark1Count: number;
    mark2Count: number;
    classCount: number;
  };
  cursSubtableSummary?: {
    entryExitCount: number;
  };
}

export function inspectGposTableBinary(gposBytes: Uint8Array): GposBinaryInspection {
  const view = new DataView(gposBytes.buffer, gposBytes.byteOffset, gposBytes.byteLength);
  const versionMajor = view.getUint16(0, false);
  const versionMinor = view.getUint16(2, false);
  const scriptListOff = view.getUint16(4, false);
  const featureListOff = view.getUint16(6, false);
  const lookupListOff = view.getUint16(8, false);

  const readTag = (off: number) =>
    String.fromCharCode(gposBytes[off], gposBytes[off + 1], gposBytes[off + 2], gposBytes[off + 3]);

  const scriptCount = view.getUint16(scriptListOff, false);
  const scripts: string[] = [];
  for (let i = 0; i < scriptCount; i += 1) {
    scripts.push(readTag(scriptListOff + 2 + i * 6));
  }

  const featureCount = view.getUint16(featureListOff, false);
  const features: string[] = [];
  for (let i = 0; i < featureCount; i += 1) {
    features.push(readTag(featureListOff + 2 + i * 6));
  }

  const lookupCount = view.getUint16(lookupListOff, false);
  const lookups: Array<{ lookupType: number; lookupFlag: number; subtableCount: number }> = [];
  let markSubtableSummary: GposBinaryInspection['markSubtableSummary'];
  let mkmkSubtableSummary: GposBinaryInspection['mkmkSubtableSummary'];
  let cursSubtableSummary: GposBinaryInspection['cursSubtableSummary'];

  for (let i = 0; i < lookupCount; i += 1) {
    const lkRel = view.getUint16(lookupListOff + 2 + i * 2, false);
    const lkOff = lookupListOff + lkRel;
    const lookupType = view.getUint16(lkOff, false);
    const lookupFlag = view.getUint16(lkOff + 2, false);
    const subtableCount = view.getUint16(lkOff + 4, false);
    lookups.push({ lookupType, lookupFlag, subtableCount });

    if (subtableCount > 0) {
      const subRel = view.getUint16(lkOff + 6, false);
      const subOff = lkOff + subRel;
      if (lookupType === 4) {
        const markCovOff = subOff + view.getUint16(subOff + 2, false);
        const baseCovOff = subOff + view.getUint16(subOff + 4, false);
        const classCount = view.getUint16(subOff + 6, false);
        markSubtableSummary = {
          markCount: view.getUint16(markCovOff + 2, false),
          baseCount: view.getUint16(baseCovOff + 2, false),
          classCount,
        };
      } else if (lookupType === 6) {
        const m1CovOff = subOff + view.getUint16(subOff + 2, false);
        const m2CovOff = subOff + view.getUint16(subOff + 4, false);
        const classCount = view.getUint16(subOff + 6, false);
        mkmkSubtableSummary = {
          mark1Count: view.getUint16(m1CovOff + 2, false),
          mark2Count: view.getUint16(m2CovOff + 2, false),
          classCount,
        };
      } else if (lookupType === 3) {
        cursSubtableSummary = {
          entryExitCount: view.getUint16(subOff + 4, false),
        };
      }
    }
  }

  return {
    versionMajor,
    versionMinor,
    scripts,
    features,
    lookups,
    markSubtableSummary,
    mkmkSubtableSummary,
    cursSubtableSummary,
  };
}
