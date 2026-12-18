import { BinaryWriter } from './sfntContainer';
import type { VariationAxis } from '../variable/variableTypes';

// ---------------------------------------------------------------------------
// OpenType 1.9 Fixed-Point Helpers (`Fixed 16.16` & `F2DOT14`)
// ---------------------------------------------------------------------------

export function floatToFixed16_16(value: number): number {
  const clamped = Math.max(-32768, Math.min(32767.99998474121, value));
  return Math.round(clamped * 65536) | 0;
}

export function fixed16_16ToFloat(rawInt32: number): number {
  return rawInt32 / 65536;
}

export function floatToF2Dot14(value: number): number {
  const clamped = Math.max(-2.0, Math.min(1.99993896484375, value));
  return Math.max(-32768, Math.min(32767, Math.round(clamped * 16384)));
}

export function f2Dot14ToFloat(rawInt16: number): number {
  return rawInt16 / 16384;
}

// ---------------------------------------------------------------------------
// OpenType `fvar` Table Writer & Binary Inspector (v1.0)
// ---------------------------------------------------------------------------

export interface FvarAxisRecordInput {
  tag: string;
  minValue: number;
  defaultValue: number;
  maxValue: number;
  flags?: number;
  axisNameID: number;
}

export interface FvarInstanceRecordInput {
  subfamilyNameID: number;
  flags?: number;
  /** Axis values in the exact same order as `axes`. */
  coordinates: number[];
  postScriptNameID: number;
}

export interface BuildFvarInput {
  axes: FvarAxisRecordInput[];
  instances: FvarInstanceRecordInput[];
}

export function buildFvarTable(input: BuildFvarInput): Uint8Array {
  const axisCount = input.axes.length;
  const instanceCount = input.instances.length;
  if (axisCount === 0) {
    throw new Error('fvar table requires at least one variation axis.');
  }

  const axesArrayOffset = 16;
  const axisSize = 20;
  // Always include optional postScriptNameID (+2 bytes)
  const instanceSize = 4 + axisCount * 4 + 2;

  const w = new BinaryWriter(axesArrayOffset + axisCount * axisSize + instanceCount * instanceSize);
  w.writeUint16(1); // majorVersion
  w.writeUint16(0); // minorVersion
  w.writeUint16(axesArrayOffset);
  w.writeUint16(2); // reserved (OpenType spec mandates 2)
  w.writeUint16(axisCount);
  w.writeUint16(axisSize);
  w.writeUint16(instanceCount);
  w.writeUint16(instanceSize);

  for (const axis of input.axes) {
    w.writeTag(axis.tag);
    w.writeUint32(floatToFixed16_16(axis.minValue) >>> 0);
    w.writeUint32(floatToFixed16_16(axis.defaultValue) >>> 0);
    w.writeUint32(floatToFixed16_16(axis.maxValue) >>> 0);
    w.writeUint16(axis.flags ?? 0);
    w.writeUint16(axis.axisNameID);
  }

  for (const inst of input.instances) {
    if (inst.coordinates.length !== axisCount) {
      throw new Error(
        `fvar instance coordinate count (${inst.coordinates.length}) does not match axisCount (${axisCount}).`,
      );
    }
    w.writeUint16(inst.subfamilyNameID);
    w.writeUint16(inst.flags ?? 0);
    for (let i = 0; i < axisCount; i += 1) {
      w.writeUint32(floatToFixed16_16(inst.coordinates[i]) >>> 0);
    }
    w.writeUint16(inst.postScriptNameID);
  }

  return w.toUint8Array();
}

export interface InspectedFvarTable {
  majorVersion: number;
  minorVersion: number;
  axesArrayOffset: number;
  reserved: number;
  axisCount: number;
  axisSize: number;
  instanceCount: number;
  instanceSize: number;
  axes: Array<{
    tag: string;
    minValue: number;
    defaultValue: number;
    maxValue: number;
    flags: number;
    axisNameID: number;
  }>;
  instances: Array<{
    subfamilyNameID: number;
    flags: number;
    coordinates: number[];
    postScriptNameID: number | null;
  }>;
}

export function inspectFvarTableBinary(bytes: Uint8Array): InspectedFvarTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const majorVersion = view.getUint16(0, false);
  const minorVersion = view.getUint16(2, false);
  const axesArrayOffset = view.getUint16(4, false);
  const reserved = view.getUint16(6, false);
  const axisCount = view.getUint16(8, false);
  const axisSize = view.getUint16(10, false);
  const instanceCount = view.getUint16(12, false);
  const instanceSize = view.getUint16(14, false);

  const axes: InspectedFvarTable['axes'] = [];
  for (let i = 0; i < axisCount; i += 1) {
    const off = axesArrayOffset + i * axisSize;
    const tag = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
    axes.push({
      tag,
      minValue: fixed16_16ToFloat(view.getInt32(off + 4, false)),
      defaultValue: fixed16_16ToFloat(view.getInt32(off + 8, false)),
      maxValue: fixed16_16ToFloat(view.getInt32(off + 12, false)),
      flags: view.getUint16(off + 16, false),
      axisNameID: view.getUint16(off + 18, false),
    });
  }

  const hasPsId = instanceSize >= 4 + axisCount * 4 + 2;
  const instancesStart = axesArrayOffset + axisCount * axisSize;
  const instances: InspectedFvarTable['instances'] = [];
  for (let i = 0; i < instanceCount; i += 1) {
    const off = instancesStart + i * instanceSize;
    const subfamilyNameID = view.getUint16(off, false);
    const flags = view.getUint16(off + 2, false);
    const coordinates: number[] = [];
    for (let a = 0; a < axisCount; a += 1) {
      coordinates.push(fixed16_16ToFloat(view.getInt32(off + 4 + a * 4, false)));
    }
    const postScriptNameID = hasPsId ? view.getUint16(off + 4 + axisCount * 4, false) : null;
    instances.push({ subfamilyNameID, flags, coordinates, postScriptNameID });
  }

  return {
    majorVersion,
    minorVersion,
    axesArrayOffset,
    reserved,
    axisCount,
    axisSize,
    instanceCount,
    instanceSize,
    axes,
    instances,
  };
}

// ---------------------------------------------------------------------------
// OpenType `avar` Table Writer & Binary Inspector (v1.0)
// ---------------------------------------------------------------------------

function normalizeAxisRawForAvar(val: number, axis: VariationAxis): number {
  const clamped = Math.max(axis.minValue, Math.min(axis.maxValue, val));
  if (clamped < axis.defaultValue) {
    const span = axis.defaultValue - axis.minValue;
    return span > 1e-6 ? (clamped - axis.defaultValue) / span : 0;
  }
  if (clamped > axis.defaultValue) {
    const span = axis.maxValue - axis.defaultValue;
    return span > 1e-6 ? (clamped - axis.defaultValue) / span : 0;
  }
  return 0;
}

export function buildAvarTable(axes: readonly VariationAxis[]): Uint8Array {
  if (axes.length === 0) {
    throw new Error('avar table requires at least one variation axis.');
  }

  const w = new BinaryWriter(8 + axes.length * 16);
  w.writeUint16(1); // majorVersion
  w.writeUint16(0); // minorVersion
  w.writeUint16(0); // reserved
  w.writeUint16(axes.length); // axisCount

  for (const axis of axes) {
    // OpenType spec requires mandatory (-1,-1), (0,0), (1,1) anchor mappings whenever count > 0
    const byFromQ = new Map<number, number>();
    byFromQ.set(floatToF2Dot14(-1), floatToF2Dot14(-1));
    byFromQ.set(0, 0);
    byFromQ.set(floatToF2Dot14(1), floatToF2Dot14(1));

    if (axis.axisMap && axis.axisMap.length >= 2) {
      for (const pt of axis.axisMap) {
        const fromNorm = normalizeAxisRawForAvar(pt.userValue, axis);
        const toNorm = normalizeAxisRawForAvar(pt.designValue, axis);
        const fq = floatToF2Dot14(fromNorm);
        const tq = floatToF2Dot14(toNorm);
        // Never overwrite the 3 mandatory OpenType anchor points
        if (fq === -16384 || fq === 0 || fq === 16384) continue;
        byFromQ.set(fq, tq);
      }
    }

    const pairs = Array.from(byFromQ.entries()).sort((a, b) => a[0] - b[0]);
    // Enforce non-decreasing `toCoordinate` (required by OpenType avar spec)
    let runningTo = -16384;
    const monotonicPairs: Array<[number, number]> = [];
    for (const [fromQ, rawToQ] of pairs) {
      const clampedTo = Math.max(runningTo, Math.min(16384, rawToQ));
      runningTo = clampedTo;
      monotonicPairs.push([fromQ, clampedTo]);
    }

    w.writeUint16(monotonicPairs.length);
    for (const [fromQ, toQ] of monotonicPairs) {
      w.writeInt16(fromQ);
      w.writeInt16(toQ);
    }
  }

  return w.toUint8Array();
}

export interface InspectedAvarTable {
  majorVersion: number;
  minorVersion: number;
  reserved: number;
  axisCount: number;
  segmentMaps: Array<Array<{ fromCoordinate: number; toCoordinate: number }>>;
}

export function inspectAvarTableBinary(bytes: Uint8Array): InspectedAvarTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const majorVersion = view.getUint16(0, false);
  const minorVersion = view.getUint16(2, false);
  const reserved = view.getUint16(4, false);
  const axisCount = view.getUint16(6, false);

  let pos = 8;
  const segmentMaps: InspectedAvarTable['segmentMaps'] = [];
  for (let a = 0; a < axisCount; a += 1) {
    const count = view.getUint16(pos, false);
    pos += 2;
    const pairs: Array<{ fromCoordinate: number; toCoordinate: number }> = [];
    for (let i = 0; i < count; i += 1) {
      const fromCoordinate = f2Dot14ToFloat(view.getInt16(pos, false));
      const toCoordinate = f2Dot14ToFloat(view.getInt16(pos + 2, false));
      pos += 4;
      pairs.push({ fromCoordinate, toCoordinate });
    }
    segmentMaps.push(pairs);
  }

  return {
    majorVersion,
    minorVersion,
    reserved,
    axisCount,
    segmentMaps,
  };
}
