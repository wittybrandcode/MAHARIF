import { BinaryWriter } from './sfntContainer';
import { fixed16_16ToFloat, floatToFixed16_16 } from './fvarWriter';

// ---------------------------------------------------------------------------
// OpenType 1.9 `STAT` Table Writer & Binary Inspector (v1.2)
// ---------------------------------------------------------------------------

export const STAT_FLAG_OLDER_SIBLING_FONT_ATTRIBUTE = 0x0001;
export const STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME = 0x0002;

export interface StatDesignAxisInput {
  tag: string;
  axisNameID: number;
  axisOrdering: number;
}

export interface StatAxisValueFormat1Input {
  axisIndex: number;
  flags: number;
  valueNameID: number;
  value: number;
}

export interface BuildStatInput {
  designAxes: StatDesignAxisInput[];
  axisValues: StatAxisValueFormat1Input[];
  elidedFallbackNameID: number;
}

export function buildStatTable(input: BuildStatInput): Uint8Array {
  const designAxisCount = input.designAxes.length;
  const axisValueCount = input.axisValues.length;
  if (designAxisCount === 0) {
    throw new Error('STAT table requires at least one design axis.');
  }

  const headerSize = 20;
  const designAxisSize = 8;
  const designAxesOffset = headerSize;
  const offsetToAxisValueOffsets = designAxesOffset + designAxisCount * designAxisSize;
  const axisValueOffsetsBytes = axisValueCount * 2;
  const format1Size = 12;

  const w = new BinaryWriter(
    offsetToAxisValueOffsets + axisValueOffsetsBytes + axisValueCount * format1Size,
  );

  // Header v1.2 (20 bytes)
  w.writeUint16(1); // majorVersion
  w.writeUint16(2); // minorVersion
  w.writeUint16(designAxisSize);
  w.writeUint16(designAxisCount);
  w.writeUint32(designAxesOffset);
  w.writeUint16(axisValueCount);
  w.writeUint32(axisValueCount > 0 ? offsetToAxisValueOffsets : 0);
  w.writeUint16(input.elidedFallbackNameID);

  // DesignAxisRecord[]
  for (const axis of input.designAxes) {
    w.writeTag(axis.tag);
    w.writeUint16(axis.axisNameID);
    w.writeUint16(axis.axisOrdering);
  }

  if (axisValueCount > 0) {
    // AxisValueOffsets[] (relative to offsetToAxisValueOffsets)
    for (let i = 0; i < axisValueCount; i += 1) {
      w.writeUint16(axisValueOffsetsBytes + i * format1Size);
    }

    // AxisValue Format 1 subtables (12 bytes each)
    for (const av of input.axisValues) {
      w.writeUint16(1); // format 1
      w.writeUint16(av.axisIndex);
      w.writeUint16(av.flags);
      w.writeUint16(av.valueNameID);
      w.writeUint32(floatToFixed16_16(av.value) >>> 0);
    }
  }

  return w.toUint8Array();
}

export interface InspectedStatTable {
  majorVersion: number;
  minorVersion: number;
  designAxisSize: number;
  designAxisCount: number;
  designAxesOffset: number;
  axisValueCount: number;
  offsetToAxisValueOffsets: number;
  elidedFallbackNameID: number;
  designAxes: Array<{
    tag: string;
    axisNameID: number;
    axisOrdering: number;
  }>;
  axisValues: Array<{
    format: number;
    axisIndex: number;
    flags: number;
    valueNameID: number;
    value: number;
  }>;
}

export function inspectStatTableBinary(bytes: Uint8Array): InspectedStatTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const majorVersion = view.getUint16(0, false);
  const minorVersion = view.getUint16(2, false);
  const designAxisSize = view.getUint16(4, false);
  const designAxisCount = view.getUint16(6, false);
  const designAxesOffset = view.getUint32(8, false);
  const axisValueCount = view.getUint16(12, false);
  const offsetToAxisValueOffsets = view.getUint32(14, false);
  const elidedFallbackNameID = view.getUint16(18, false);

  const designAxes: InspectedStatTable['designAxes'] = [];
  for (let i = 0; i < designAxisCount; i += 1) {
    const off = designAxesOffset + i * designAxisSize;
    designAxes.push({
      tag: String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]),
      axisNameID: view.getUint16(off + 4, false),
      axisOrdering: view.getUint16(off + 6, false),
    });
  }

  const axisValues: InspectedStatTable['axisValues'] = [];
  if (axisValueCount > 0 && offsetToAxisValueOffsets > 0) {
    for (let i = 0; i < axisValueCount; i += 1) {
      const relOff = view.getUint16(offsetToAxisValueOffsets + i * 2, false);
      const absOff = offsetToAxisValueOffsets + relOff;
      const format = view.getUint16(absOff, false);
      const axisIndex = view.getUint16(absOff + 2, false);
      const flags = view.getUint16(absOff + 4, false);
      const valueNameID = view.getUint16(absOff + 6, false);
      const value = fixed16_16ToFloat(view.getInt32(absOff + 8, false));
      axisValues.push({ format, axisIndex, flags, valueNameID, value });
    }
  }

  return {
    majorVersion,
    minorVersion,
    designAxisSize,
    designAxisCount,
    designAxesOffset,
    axisValueCount,
    offsetToAxisValueOffsets,
    elidedFallbackNameID,
    designAxes,
    axisValues,
  };
}
