// ---------------------------------------------------------------------------
// GSUB Binary LookupFlag Patcher & Introspection Helper
// ---------------------------------------------------------------------------

export function patchGsubLookupFlags(
  gsubBytes: Uint8Array,
  targetFeatures: string[],
  flagMask = 0x0008,
): Uint8Array {
  if (gsubBytes.byteLength < 10) return gsubBytes;
  const out = gsubBytes.slice();
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

  const featureListOff = view.getUint16(6, false);
  const lookupListOff = view.getUint16(8, false);
  if (featureListOff + 2 > out.byteLength || lookupListOff + 2 > out.byteLength) {
    return out;
  }

  const targetSet = new Set(targetFeatures);
  const targetLookupIndices = new Set<number>();

  const featureCount = view.getUint16(featureListOff, false);
  for (let i = 0; i < featureCount; i += 1) {
    const recOff = featureListOff + 2 + i * 6;
    if (recOff + 6 > out.byteLength) break;
    const tag = String.fromCharCode(
      out[recOff],
      out[recOff + 1],
      out[recOff + 2],
      out[recOff + 3],
    );
    if (!targetSet.has(tag)) continue;

    const featRel = view.getUint16(recOff + 4, false);
    const featOff = featureListOff + featRel;
    if (featOff + 4 > out.byteLength) continue;
    const lookupIndexCount = view.getUint16(featOff + 2, false);
    for (let j = 0; j < lookupIndexCount; j += 1) {
      const idxOff = featOff + 4 + j * 2;
      if (idxOff + 2 > out.byteLength) break;
      targetLookupIndices.add(view.getUint16(idxOff, false));
    }
  }

  const lookupCount = view.getUint16(lookupListOff, false);
  for (const lookupIdx of targetLookupIndices) {
    if (lookupIdx < 0 || lookupIdx >= lookupCount) continue;
    const ptrOff = lookupListOff + 2 + lookupIdx * 2;
    if (ptrOff + 2 > out.byteLength) continue;
    const lookupOff = lookupListOff + view.getUint16(ptrOff, false);
    if (lookupOff + 6 > out.byteLength) continue;
    const prevFlag = view.getUint16(lookupOff + 2, false);
    view.setUint16(lookupOff + 2, (prevFlag | flagMask) & 0xffff, false);
  }

  return out;
}

export interface GsubBinaryInspection {
  versionMajor: number;
  versionMinor: number;
  features: Array<{
    tag: string;
    lookupIndices: number[];
  }>;
  lookups: Array<{
    lookupType: number;
    lookupFlag: number;
    subtableCount: number;
  }>;
}

export function inspectGsubTableBinary(gsubBytes: Uint8Array): GsubBinaryInspection {
  const view = new DataView(gsubBytes.buffer, gsubBytes.byteOffset, gsubBytes.byteLength);
  const versionMajor = view.getUint16(0, false);
  const versionMinor = view.getUint16(2, false);
  const featureListOff = view.getUint16(6, false);
  const lookupListOff = view.getUint16(8, false);

  const readTag = (off: number) =>
    String.fromCharCode(
      gsubBytes[off],
      gsubBytes[off + 1],
      gsubBytes[off + 2],
      gsubBytes[off + 3],
    );

  const featureCount = view.getUint16(featureListOff, false);
  const features: GsubBinaryInspection['features'] = [];
  for (let i = 0; i < featureCount; i += 1) {
    const recOff = featureListOff + 2 + i * 6;
    const tag = readTag(recOff);
    const featOff = featureListOff + view.getUint16(recOff + 4, false);
    const lkIdxCount = view.getUint16(featOff + 2, false);
    const lookupIndices: number[] = [];
    for (let j = 0; j < lkIdxCount; j += 1) {
      lookupIndices.push(view.getUint16(featOff + 4 + j * 2, false));
    }
    features.push({ tag, lookupIndices });
  }

  const lookupCount = view.getUint16(lookupListOff, false);
  const lookups: GsubBinaryInspection['lookups'] = [];
  for (let i = 0; i < lookupCount; i += 1) {
    const lkOff = lookupListOff + view.getUint16(lookupListOff + 2 + i * 2, false);
    lookups.push({
      lookupType: view.getUint16(lkOff, false),
      lookupFlag: view.getUint16(lkOff + 2, false),
      subtableCount: view.getUint16(lkOff + 4, false),
    });
  }

  return {
    versionMajor,
    versionMinor,
    features,
    lookups,
  };
}
