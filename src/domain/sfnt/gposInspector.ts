export interface GposBinaryInspection {
  versionMajor: number;
  versionMinor: number;
  scripts: string[];
  features: string[];
  usedExtensionPos?: boolean;
  lookups: Array<{
    lookupType: number;
    effectiveLookupType?: number;
    lookupFlag: number;
    subtableCount: number;
  }>;
  markSubtableSummary?: {
    markCount: number;
    baseCount: number;
    classCount: number;
  };
  markLigSubtableSummary?: {
    markCount: number;
    ligatureCount: number;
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
  const lookups: GposBinaryInspection['lookups'] = [];
  let usedExtensionPos = false;
  let markSubtableSummary: GposBinaryInspection['markSubtableSummary'];
  let markLigSubtableSummary: GposBinaryInspection['markLigSubtableSummary'];
  let mkmkSubtableSummary: GposBinaryInspection['mkmkSubtableSummary'];
  let cursSubtableSummary: GposBinaryInspection['cursSubtableSummary'];

  for (let i = 0; i < lookupCount; i += 1) {
    const lkRel = view.getUint16(lookupListOff + 2 + i * 2, false);
    const lkOff = lookupListOff + lkRel;
    const lookupType = view.getUint16(lkOff, false);
    const lookupFlag = view.getUint16(lkOff + 2, false);
    const subtableCount = view.getUint16(lkOff + 4, false);

    let effectiveLookupType = lookupType;
    let firstSubOff = -1;
    if (subtableCount > 0) {
      const subRel = view.getUint16(lkOff + 6, false);
      firstSubOff = lkOff + subRel;
      if (lookupType === 9) {
        usedExtensionPos = true;
        const extType = view.getUint16(firstSubOff + 2, false);
        const extRel32 = view.getUint32(firstSubOff + 4, false);
        effectiveLookupType = extType;
        firstSubOff = firstSubOff + extRel32;
      }
    }

    lookups.push({ lookupType, effectiveLookupType, lookupFlag, subtableCount });

    if (firstSubOff >= 0) {
      if (effectiveLookupType === 4) {
        const markCovOff = firstSubOff + view.getUint16(firstSubOff + 2, false);
        const baseCovOff = firstSubOff + view.getUint16(firstSubOff + 4, false);
        const classCount = view.getUint16(firstSubOff + 6, false);
        markSubtableSummary = {
          markCount: view.getUint16(markCovOff + 2, false),
          baseCount: view.getUint16(baseCovOff + 2, false),
          classCount,
        };
      } else if (effectiveLookupType === 5) {
        const markCovOff = firstSubOff + view.getUint16(firstSubOff + 2, false);
        const ligCovOff = firstSubOff + view.getUint16(firstSubOff + 4, false);
        const classCount = view.getUint16(firstSubOff + 6, false);
        markLigSubtableSummary = {
          markCount: view.getUint16(markCovOff + 2, false),
          ligatureCount: view.getUint16(ligCovOff + 2, false),
          classCount,
        };
      } else if (effectiveLookupType === 6) {
        const m1CovOff = firstSubOff + view.getUint16(firstSubOff + 2, false);
        const m2CovOff = firstSubOff + view.getUint16(firstSubOff + 4, false);
        const classCount = view.getUint16(firstSubOff + 6, false);
        mkmkSubtableSummary = {
          mark1Count: view.getUint16(m1CovOff + 2, false),
          mark2Count: view.getUint16(m2CovOff + 2, false),
          classCount,
        };
      } else if (effectiveLookupType === 3) {
        cursSubtableSummary = {
          entryExitCount: view.getUint16(firstSubOff + 4, false),
        };
      }
    }
  }

  return {
    versionMajor,
    versionMinor,
    scripts,
    features,
    usedExtensionPos,
    lookups,
    markSubtableSummary,
    markLigSubtableSummary,
    mkmkSubtableSummary,
    cursSubtableSummary,
  };
}
