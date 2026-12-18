import type { Anchor, AnchorClass } from '../types';
import type { FontMaster, VariationAxis } from '../variable/variableTypes';
import { solveMasterDeltas, type VariationRegion } from '../variable/variationMath';
import { buildItemVariationStore } from './hvarMvarWriter';
import { BinaryWriter } from './sfntContainer';

// ---------------------------------------------------------------------------
// OpenType 1.9 GPOS VariationIndex (`0x8000`), Anchor Format 3 & VarStore Collector
// ---------------------------------------------------------------------------

export const VARIATION_INDEX_DELTA_FORMAT = 0x8000;
export const VALUE_FORMAT_X_ADVANCE = 0x0004;
export const VALUE_FORMAT_X_ADV_DEVICE = 0x0040;
export const VALUE_FORMAT_X_ADVANCE_WITH_DEVICE =
  VALUE_FORMAT_X_ADVANCE | VALUE_FORMAT_X_ADV_DEVICE;

export interface GposVariationIndex {
  outerIndex: number;
  innerIndex: number;
}

export interface VariableAnchorVariations {
  xVarIndex: GposVariationIndex | null;
  yVarIndex: GposVariationIndex | null;
}

/**
 * Serializes an OpenType 1.9 `VariationIndex` table (6 bytes, `deltaFormat = 0x8000`)
 * referencing `(deltaSetOuterIndex, deltaSetInnerIndex)` inside `GDEF.ItemVariationStore`.
 */
export function buildVariationIndexTable(outerIndex: number, innerIndex: number): Uint8Array {
  const w = new BinaryWriter(6);
  w.writeUint16(outerIndex);
  w.writeUint16(innerIndex);
  w.writeUint16(VARIATION_INDEX_DELTA_FORMAT);
  return w.toUint8Array();
}

/**
 * Serializes an OpenType `Anchor Table`:
 * - Emits compact Format 1 (6 bytes) when neither X nor Y varies.
 * - Emits Format 3 (16 or 22 bytes) with self-contained relative `VariationIndex` subtables
 *   when X and/or Y varies across masters.
 */
export function buildAnchorTableWithVariation(
  x: number,
  y: number,
  variation?: VariableAnchorVariations | null,
): Uint8Array {
  const xVar = variation?.xVarIndex ?? null;
  const yVar = variation?.yVarIndex ?? null;

  if (!xVar && !yVar) {
    const w = new BinaryWriter(6);
    w.writeUint16(1); // AnchorFormat 1
    w.writeInt16(Math.round(x));
    w.writeInt16(Math.round(y));
    return w.toUint8Array();
  }

  // AnchorFormat 3 header is 10 bytes: format(2) + x(2) + y(2) + xDeviceOff(2) + yDeviceOff(2)
  const xDeviceOffset = xVar ? 10 : 0;
  const yDeviceOffset = yVar ? (xVar ? 16 : 10) : 0;
  const totalBytes = 10 + (xVar ? 6 : 0) + (yVar ? 6 : 0);

  const w = new BinaryWriter(totalBytes);
  w.writeUint16(3); // AnchorFormat 3
  w.writeInt16(Math.round(x));
  w.writeInt16(Math.round(y));
  w.writeUint16(xDeviceOffset);
  w.writeUint16(yDeviceOffset);

  if (xVar) {
    w.writeBytes(buildVariationIndexTable(xVar.outerIndex, xVar.innerIndex));
  }
  if (yVar) {
    w.writeBytes(buildVariationIndexTable(yVar.outerIndex, yVar.innerIndex));
  }

  return w.toUint8Array();
}

export interface InspectedAnchorTable {
  format: number;
  x: number;
  y: number;
  xVarIndex: GposVariationIndex | null;
  yVarIndex: GposVariationIndex | null;
}

export function inspectAnchorTableBinary(bytes: Uint8Array, offset: number): InspectedAnchorTable {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const format = view.getUint16(offset, false);
  const x = view.getInt16(offset + 2, false);
  const y = view.getInt16(offset + 4, false);

  let xVarIndex: GposVariationIndex | null = null;
  let yVarIndex: GposVariationIndex | null = null;

  if (format === 3) {
    const xOff = view.getUint16(offset + 6, false);
    const yOff = view.getUint16(offset + 8, false);
    if (xOff > 0) {
      const abs = offset + xOff;
      if (view.getUint16(abs + 4, false) === VARIATION_INDEX_DELTA_FORMAT) {
        xVarIndex = {
          outerIndex: view.getUint16(abs, false),
          innerIndex: view.getUint16(abs + 2, false),
        };
      }
    }
    if (yOff > 0) {
      const abs = offset + yOff;
      if (view.getUint16(abs + 4, false) === VARIATION_INDEX_DELTA_FORMAT) {
        yVarIndex = {
          outerIndex: view.getUint16(abs, false),
          innerIndex: view.getUint16(abs + 2, false),
        };
      }
    }
  }

  return { format, x, y, xVarIndex, yVarIndex };
}

/**
 * Deduplicates non-zero per-region delta vectors used across GPOS `mark`, `mkmk`, `curs`,
 * and `kern` subtables and serializes them into a single `GDEF v1.3 ItemVariationStore`.
 */
export class GposVariationStoreCollector {
  private readonly axisCount: number;
  private readonly regions: readonly VariationRegion[];
  private readonly deltaRows: number[][] = [];
  private readonly innerIndexByKey = new Map<string, number>();

  constructor(axisCount: number, regions: readonly VariationRegion[]) {
    this.axisCount = axisCount;
    this.regions = regions;
  }

  get regionCount(): number {
    return this.regions.length;
  }

  get itemCount(): number {
    return this.deltaRows.length;
  }

  hasVariations(): boolean {
    return this.deltaRows.length > 0;
  }

  registerDeltaVector(deltasByRegion: readonly number[]): GposVariationIndex | null {
    if (this.regions.length === 0) return null;
    const rounded = new Array<number>(this.regions.length);
    let anyNonZero = false;
    for (let i = 0; i < this.regions.length; i += 1) {
      const raw = Math.round(deltasByRegion[i] ?? 0);
      const safe = Math.max(-32768, Math.min(32767, Object.is(raw, -0) ? 0 : raw));
      rounded[i] = safe;
      if (safe !== 0) anyNonZero = true;
    }
    if (!anyNonZero) return null;

    const key = rounded.join(',');
    let innerIndex = this.innerIndexByKey.get(key);
    if (innerIndex === undefined) {
      innerIndex = this.deltaRows.length;
      this.deltaRows.push(rounded);
      this.innerIndexByKey.set(key, innerIndex);
    }
    return { outerIndex: 0, innerIndex };
  }

  buildItemVariationStoreBytes(): Uint8Array | null {
    if (this.deltaRows.length === 0 || this.regions.length === 0) {
      return null;
    }
    return buildItemVariationStore({
      axisCount: this.axisCount,
      regions: this.regions,
      dataSubtables: [
        {
          regionIndexes: this.regions.map((_, i) => i),
          deltaSets: this.deltaRows,
        },
      ],
    });
  }
}

export interface GposVariableMasterData {
  axes: readonly VariationAxis[];
  masters: readonly FontMaster[];
  regions: readonly VariationRegion[];
  collector: GposVariationStoreCollector;
  /** Optional resolved anchors per `(masterId -> glyphId -> Anchor[])` (falls back to `master.glyphLayers[glyphId].anchors`). */
  resolvedAnchorsByMaster?: ReadonlyMap<string, ReadonlyMap<string, Anchor[]>>;
}

function findMasterAnchorForClass(
  master: FontMaster,
  glyphId: string,
  anchorClass: AnchorClass,
  fallbackAnchor: Anchor,
  resolvedAnchorsByMaster?: ReadonlyMap<string, ReadonlyMap<string, Anchor[]>>,
): Anchor {
  const preResolved = resolvedAnchorsByMaster?.get(master.id)?.get(glyphId);
  const candidates = preResolved ?? master.glyphLayers[glyphId]?.anchors;
  if (!candidates || candidates.length === 0) {
    return fallbackAnchor;
  }
  return (
    candidates.find((a) => a.id === fallbackAnchor.id) ??
    candidates.find((a) => a.anchorClass === anchorClass) ??
    fallbackAnchor
  );
}

/**
 * Solves `(dx, dy)` per-region variation deltas for a single glyph anchor across all masters
 * and registers any non-zero delta vectors into `varData.collector`.
 */
export function resolveAnchorVariationIndices(
  varData: GposVariableMasterData | undefined,
  glyphId: string,
  anchorClass: AnchorClass,
  defaultAnchor: Anchor,
): VariableAnchorVariations | null {
  if (!varData || varData.regions.length === 0) return null;

  const xByMaster: Record<string, number[]> = {};
  const yByMaster: Record<string, number[]> = {};
  const locsByMaster: Record<string, Record<string, number>> = {};

  for (const master of varData.masters) {
    locsByMaster[master.id] = master.location;
    if (master.isDefault) {
      xByMaster[master.id] = [Math.round(defaultAnchor.x)];
      yByMaster[master.id] = [Math.round(defaultAnchor.y)];
    } else {
      const mAnc = findMasterAnchorForClass(
        master,
        glyphId,
        anchorClass,
        defaultAnchor,
        varData.resolvedAnchorsByMaster,
      );
      xByMaster[master.id] = [Math.round(mAnc.x)];
      yByMaster[master.id] = [Math.round(mAnc.y)];
    }
  }

  const dxByRegion = solveMasterDeltas(
    [Math.round(defaultAnchor.x)],
    xByMaster,
    varData.regions,
    varData.axes,
    locsByMaster,
  ).map((arr) => Math.round(arr[0] ?? 0));

  const dyByRegion = solveMasterDeltas(
    [Math.round(defaultAnchor.y)],
    yByMaster,
    varData.regions,
    varData.axes,
    locsByMaster,
  ).map((arr) => Math.round(arr[0] ?? 0));

  const xVarIndex = varData.collector.registerDeltaVector(dxByRegion);
  const yVarIndex = varData.collector.registerDeltaVector(dyByRegion);
  if (!xVarIndex && !yVarIndex) return null;
  return { xVarIndex, yVarIndex };
}

function lookupMasterKerningDelta(
  master: FontMaster,
  rightToken: string,
  leftToken: string,
): number {
  const map = master.kerningDeltas;
  if (!map) return 0;
  const pipeKey = `${rightToken}|${leftToken}`;
  if (typeof map[pipeKey] === 'number' && Number.isFinite(map[pipeKey])) {
    return Math.round(map[pipeKey]);
  }
  const colonKey = `${rightToken}:${leftToken}`;
  if (typeof map[colonKey] === 'number' && Number.isFinite(map[colonKey])) {
    return Math.round(map[colonKey]);
  }
  return 0;
}

/**
 * Solves per-region kerning XAdvance deltas for a kerning pair `(rightToken, leftToken)`
 * from `master.kerningDeltas` across all masters and registers them into `varData.collector`.
 */
export function resolveKerningVariationIndex(
  varData: GposVariableMasterData | undefined,
  rightToken: string,
  leftToken: string,
  defaultValue: number,
): GposVariationIndex | null {
  if (!varData || varData.regions.length === 0) return null;

  const baseVal = Math.round(defaultValue);
  const valuesByMaster: Record<string, number[]> = {};
  const locsByMaster: Record<string, Record<string, number>> = {};
  let anyDelta = false;

  for (const master of varData.masters) {
    locsByMaster[master.id] = master.location;
    if (master.isDefault) {
      valuesByMaster[master.id] = [baseVal];
    } else {
      const delta = lookupMasterKerningDelta(master, rightToken, leftToken);
      if (delta !== 0) anyDelta = true;
      valuesByMaster[master.id] = [baseVal + delta];
    }
  }

  if (!anyDelta) return null;

  const deltasByRegion = solveMasterDeltas(
    [baseVal],
    valuesByMaster,
    varData.regions,
    varData.axes,
    locsByMaster,
  ).map((arr) => Math.round(arr[0] ?? 0));

  return varData.collector.registerDeltaVector(deltasByRegion);
}
