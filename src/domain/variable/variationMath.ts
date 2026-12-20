import {
  convertPathDataToTrueTypeContours,
  type TtfContourPoint,
} from '../sfnt/ttfOutlineWriter';
import {
  checkGlyphMasterCompatibility,
  IDENTITY_OUTLINE_TRANSFORM,
  type MasterCompatibilityOptions,
  type MasterCompatibilityReport,
  type MasterOutlineInput,
} from './masterCompatibility';
import {
  convertMasterContoursSynchronized,
  type SynchronizedQuadOptions,
} from './synchronizedQuadConverter';
import type { FontMaster, VariationAxis } from './variableTypes';

export interface RegionAxisCoordinates {
  startCoord: number;
  peakCoord: number;
  endCoord: number;
}

export interface VariationRegion {
  masterId: string;
  /** Per-axis tent coordinates in `[-1.0 .. 1.0]`, ordered identically to `axes`. */
  axes: RegionAxisCoordinates[];
}

const EPS = 1e-6;

function normalizeRawAxisValue(value: number, axis: VariationAxis): number {
  const clamped = Math.max(axis.minValue, Math.min(axis.maxValue, value));
  if (clamped < axis.defaultValue) {
    const span = axis.defaultValue - axis.minValue;
    return span > EPS ? (clamped - axis.defaultValue) / span : 0;
  }
  if (clamped > axis.defaultValue) {
    const span = axis.maxValue - axis.defaultValue;
    return span > EPS ? (clamped - axis.defaultValue) / span : 0;
  }
  return 0;
}

/**
 * Applies piecewise-linear `avar` axisMap (`userValue -> designValue`) when configured.
 */
export function mapUserValueToDesignValue(userValue: number, axis: VariationAxis): number {
  const clamped = Math.max(axis.minValue, Math.min(axis.maxValue, userValue));
  const map = axis.axisMap;
  if (!map || map.length < 2) {
    return clamped;
  }

  if (clamped <= map[0].userValue) return map[0].designValue;
  if (clamped >= map[map.length - 1].userValue) return map[map.length - 1].designValue;

  for (let i = 1; i < map.length; i += 1) {
    const prev = map[i - 1];
    const next = map[i];
    if (clamped <= next.userValue) {
      const span = next.userValue - prev.userValue;
      const t = span > EPS ? (clamped - prev.userValue) / span : 0;
      return prev.designValue + t * (next.designValue - prev.designValue);
    }
  }
  return clamped;
}

/**
 * Normalizes a user-space axis value into OpenType normalized DesignSpace `[-1.0 .. 0.0 .. +1.0]`,
 * respecting optional `avar` `axisMap` piecewise-linear segments.
 */
export function normalizeAxisValue(userValue: number, axis: VariationAxis): number {
  const designValue = mapUserValueToDesignValue(userValue, axis);
  const raw = normalizeRawAxisValue(designValue, axis);
  return Math.max(-1, Math.min(1, raw));
}

/**
 * Normalizes a full DesignSpace coordinate map into an array aligned with `axes`.
 */
export function normalizeLocation(
  location: Record<string, number>,
  axes: readonly VariationAxis[],
): number[] {
  return axes.map((axis) => {
    const raw = location[axis.tag];
    const safe = typeof raw === 'number' && Number.isFinite(raw) ? raw : axis.defaultValue;
    return normalizeAxisValue(safe, axis);
  });
}

/**
 * Evaluates a single-axis OpenType tent region scalar per OpenType 1.9
 * Variation Tables Common Formats (`VariationRegion` / `TupleVariation`).
 */
export function computeAxisRegionScalar(
  coord: number,
  startCoord: number,
  peakCoord: number,
  endCoord: number,
): number {
  // Axis does not participate in this region
  if (Math.abs(peakCoord) <= EPS) {
    return 1;
  }
  // Invalid region geometry
  if (startCoord > peakCoord + EPS || peakCoord > endCoord + EPS) {
    return 0;
  }
  if (startCoord < -EPS && endCoord > EPS) {
    return 0;
  }
  if (Math.abs(coord - peakCoord) <= EPS) {
    return 1;
  }
  if (coord <= startCoord + EPS || coord >= endCoord - EPS) {
    return 0;
  }
  if (coord < peakCoord) {
    const denom = peakCoord - startCoord;
    return denom > EPS ? (coord - startCoord) / denom : 0;
  }
  const denom = endCoord - peakCoord;
  return denom > EPS ? (endCoord - coord) / denom : 0;
}

/**
 * Computes the multi-axis OpenType region scalar (product of per-axis tent scalars).
 */
export function computeRegionScalar(
  normalizedCoords: readonly number[],
  region: VariationRegion,
): number {
  let scalar = 1;
  for (let i = 0; i < region.axes.length; i += 1) {
    const axisRegion = region.axes[i];
    const coord = normalizedCoords[i] ?? 0;
    const s = computeAxisRegionScalar(
      coord,
      axisRegion.startCoord,
      axisRegion.peakCoord,
      axisRegion.endCoord,
    );
    if (s <= 0) return 0;
    scalar *= s;
  }
  return scalar;
}

function quantizeCoord(v: number): number {
  return Math.round(v * 16384) / 16384; // F2DOT14 precision
}

/**
 * Constructs OpenType `VariationRegion` tent supports for all non-default masters.
 * Supports arbitrary 1-axis master configurations (2, 3, 4+ masters with intermediate
 * regions such as Light 300 / Regular 400 / Bold 700 / Black 900) as well as multi-axis
 * on-axis + corner master spaces (e.g. `wght` + `CNTR`).
 */
export function buildMasterVariationRegions(
  axes: readonly VariationAxis[],
  masters: readonly Pick<FontMaster, 'id' | 'location' | 'isDefault'>[],
): VariationRegion[] {
  const nonDefault = masters.filter((m) => !m.isDefault);
  if (axes.length === 0 || nonDefault.length === 0) {
    return [];
  }

  const coordsByMasterId = new Map<string, number[]>();
  const activeAxisCountByMaster = new Map<string, number>();

  for (const m of nonDefault) {
    const coords = normalizeLocation(m.location, axes).map(quantizeCoord);
    coordsByMasterId.set(m.id, coords);
    activeAxisCountByMaster.set(
      m.id,
      coords.reduce((acc, c) => acc + (Math.abs(c) > EPS ? 1 : 0), 0),
    );
  }

  // Sort masters by increasing number of active axes (on-axis first, then 2D corners, etc.)
  // matching OpenType VarLib region ordering so the delta matrix is cleanly lower-triangular.
  const ordered = [...nonDefault].sort((a, b) => {
    const countDiff =
      (activeAxisCountByMaster.get(a.id) ?? 0) - (activeAxisCountByMaster.get(b.id) ?? 0);
    if (countDiff !== 0) return countDiff;
    const ca = coordsByMasterId.get(a.id)!;
    const cb = coordsByMasterId.get(b.id)!;
    for (let i = 0; i < axes.length; i += 1) {
      if (Math.abs(ca[i] - cb[i]) > EPS) return ca[i] - cb[i];
    }
    return a.id.localeCompare(b.id);
  });

  return ordered.map((m): VariationRegion => {
    const coords = coordsByMasterId.get(m.id)!;
    const regionAxes: RegionAxisCoordinates[] = axes.map((_, a) => {
      const peak = coords[a];
      if (Math.abs(peak) <= EPS) {
        return { startCoord: 0, peakCoord: 0, endCoord: 0 };
      }

      // Slice-aware OpenType varLib support: collect intermediate peaks on axis `a`
      // strictly from masters sitting on the SAME coordinates across all other axes.
      // This keeps 1-axis intermediates identical while letting 2D corner masters
      // (e.g. Black Monoline at (1, -1)) blend smoothly from origin across missing intermediate corners.
      const posSet = new Set<number>();
      const negSet = new Set<number>();
      for (const other of ordered) {
        const otherCoords = coordsByMasterId.get(other.id)!;
        let sameSlice = true;
        for (let b = 0; b < axes.length; b += 1) {
          if (b === a) continue;
          if (Math.abs(otherCoords[b] - coords[b]) > EPS) {
            sameSlice = false;
            break;
          }
        }
        if (!sameSlice) continue;
        const oc = otherCoords[a];
        if (oc > EPS) posSet.add(oc);
        else if (oc < -EPS) negSet.add(oc);
      }

      if (peak > 0) {
        const peaks = Array.from(posSet).sort((x, y) => x - y);
        const idx = peaks.findIndex((p) => Math.abs(p - peak) <= EPS);
        const startCoord = idx > 0 ? peaks[idx - 1] : 0;
        const endCoord = idx >= 0 && idx < peaks.length - 1 ? peaks[idx + 1] : 1;
        return { startCoord, peakCoord: peak, endCoord };
      }

      // peak < 0
      const peaks = Array.from(negSet).sort((x, y) => y - x);
      const idx = peaks.findIndex((p) => Math.abs(p - peak) <= EPS);
      const endCoord = idx > 0 ? peaks[idx - 1] : 0;
      const startCoord = idx >= 0 && idx < peaks.length - 1 ? peaks[idx + 1] : -1;
      return { startCoord, peakCoord: peak, endCoord };
    });

    return {
      masterId: m.id,
      axes: regionAxes,
    };
  });
}

/**
 * Inverts a small dense `K x K` matrix via Gauss-Jordan elimination with partial pivoting
 * so `solveMasterDeltas` can multiply `invS * rhs` in O(K^2) across thousands of glyph points.
 */
function invertMatrix(matrix: number[][]): number[][] {
  const n = matrix.length;
  const aug = matrix.map((row, r) => {
    const ext = new Array<number>(n * 2).fill(0);
    for (let c = 0; c < n; c += 1) ext[c] = row[c];
    ext[n + r] = 1;
    return ext;
  });

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let row = col + 1; row < n; row += 1) {
      const v = Math.abs(aug[row][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = row;
      }
    }
    if (maxAbs <= 1e-12) {
      throw new Error('Singular master variation matrix: duplicate or linearly dependent master locations.');
    }
    if (pivotRow !== col) {
      [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    }

    const pivot = aug[col][col];
    for (let k = 0; k < n * 2; k += 1) {
      aug[col][k] /= pivot;
    }

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = aug[row][col];
      if (Math.abs(factor) <= 1e-15) continue;
      for (let k = col; k < n * 2; k += 1) {
        aug[row][k] -= factor * aug[col][k];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

/**
 * Solves exact OpenType variation deltas for every region such that evaluating the
 * variation model at any master's DesignSpace location reproduces that master's values.
 *
 * Returns `deltasByRegion[regionIndex][valueIndex]`.
 */
export function solveMasterDeltas(
  defaultValues: readonly number[],
  masterValuesById: Record<string, readonly number[]>,
  regions: readonly VariationRegion[],
  axes: readonly VariationAxis[],
  masterLocationsById: Record<string, Record<string, number>>,
): number[][] {
  const regionCount = regions.length;
  const valueCount = defaultValues.length;
  if (regionCount === 0 || valueCount === 0) {
    return regions.map(() => new Array<number>(valueCount).fill(0));
  }

  // Build K x K scalar evaluation matrix S[masterRow][regionCol] and invert once
  const scalarMatrix: number[][] = [];
  for (let i = 0; i < regionCount; i += 1) {
    const masterId = regions[i].masterId;
    const loc = masterLocationsById[masterId] ?? {};
    const normCoords = normalizeLocation(loc, axes);
    const row: number[] = [];
    for (let j = 0; j < regionCount; j += 1) {
      row.push(computeRegionScalar(normCoords, regions[j]));
    }
    scalarMatrix.push(row);
  }
  const invScalarMatrix = invertMatrix(scalarMatrix);

  const deltasByRegion: number[][] = Array.from({ length: regionCount }, () =>
    new Array<number>(valueCount).fill(0),
  );
  const rhs = new Float64Array(regionCount);

  for (let vIdx = 0; vIdx < valueCount; vIdx += 1) {
    const defVal = defaultValues[vIdx];
    let allZero = true;
    for (let i = 0; i < regionCount; i += 1) {
      const mVals = masterValuesById[regions[i].masterId];
      const diff = mVals ? mVals[vIdx] - defVal : 0;
      rhs[i] = diff;
      if (Math.abs(diff) > 1e-9) allZero = false;
    }

    if (allZero) continue;

    for (let r = 0; r < regionCount; r += 1) {
      const invRow = invScalarMatrix[r];
      let acc = 0;
      for (let c = 0; c < regionCount; c += 1) {
        acc += invRow[c] * rhs[c];
      }
      deltasByRegion[r][vIdx] = Math.abs(acc) < 1e-9 ? 0 : acc;
    }
  }

  return deltasByRegion;
}

/**
 * Evaluates a vector of default values + region deltas at any user-space DesignSpace location.
 */
export function interpolateValuesAtLocation(
  defaultValues: readonly number[],
  deltasByRegion: readonly (readonly number[])[],
  regions: readonly VariationRegion[],
  axes: readonly VariationAxis[],
  location: Record<string, number>,
): number[] {
  const normCoords = normalizeLocation(location, axes);
  const scalars = regions.map((r) => computeRegionScalar(normCoords, r));
  const out = new Array<number>(defaultValues.length);

  for (let i = 0; i < defaultValues.length; i += 1) {
    let val = defaultValues[i];
    for (let r = 0; r < regions.length; r += 1) {
      const s = scalars[r];
      if (s !== 0) {
        val += s * (deltasByRegion[r]?.[i] ?? 0);
      }
    }
    out[i] = val;
  }
  return out;
}

/**
 * Evaluates interpolated TrueType contours at any DesignSpace location given default contours
 * and flattened per-region X/Y point deltas.
 */
export function interpolateTtfContoursAtLocation(
  defaultContours: readonly (readonly TtfContourPoint[])[],
  deltaXByRegion: readonly (readonly number[])[],
  deltaYByRegion: readonly (readonly number[])[],
  regions: readonly VariationRegion[],
  axes: readonly VariationAxis[],
  location: Record<string, number>,
  roundCoordinates = true,
): TtfContourPoint[][] {
  const flatX: number[] = [];
  const flatY: number[] = [];
  for (const contour of defaultContours) {
    for (const pt of contour) {
      flatX.push(pt.x);
      flatY.push(pt.y);
    }
  }

  const interpX = interpolateValuesAtLocation(flatX, deltaXByRegion, regions, axes, location);
  const interpY = interpolateValuesAtLocation(flatY, deltaYByRegion, regions, axes, location);

  let idx = 0;
  return defaultContours.map((contour) =>
    contour.map((pt) => {
      const x = roundCoordinates ? Math.round(interpX[idx]) : interpX[idx];
      const y = roundCoordinates ? Math.round(interpY[idx]) : interpY[idx];
      idx += 1;
      return { x, y, onCurve: pt.onCurve };
    }),
  );
}

export interface ResolvedGlyphVariationMasterInput extends MasterOutlineInput {
  location: Record<string, number>;
  isDefault: boolean;
  advanceWidth: number;
  leftSideBearing: number;
}

export interface ResolvedGlyphVariations {
  defaultContours: TtfContourPoint[][];
  hasOverlap: boolean;
  regions: VariationRegion[];
  /** Per-region integer point X deltas (length === totalPoints). */
  deltaXByRegion: number[][];
  /** Per-region integer point Y deltas (length === totalPoints). */
  deltaYByRegion: number[][];
  /** Per-region advanceWidth deltas (single scalar per region, for HVAR + phantom point N+1). */
  advanceWidthDeltaByRegion: number[];
  /** Per-region LSB deltas (single scalar per region, for HVAR + phantom point N). */
  lsbDeltaByRegion: number[];
  /** True when the glyph fell back to zero deltas (missing layers or incompatible topology). */
  fallbackToStatic: boolean;
  fallbackReason: string | null;
  compatibilityReport: MasterCompatibilityReport | null;
}

/**
 * End-to-end Phase V1 glyph variation resolver (V1.1 + V1.2 + V1.3 + V1.4):
 * checks & repairs master topology, converts cubics to synchronized TrueType quadratics,
 * solves exact `gvar`/`HVAR` deltas, and falls back gracefully to static zero-deltas if
 * secondary masters are missing or topologically incompatible.
 */
export function resolveGlyphMasterVariations(
  axes: readonly VariationAxis[],
  masterInputs: readonly ResolvedGlyphVariationMasterInput[],
  options?: {
    compatibility?: MasterCompatibilityOptions;
    quad?: SynchronizedQuadOptions;
  },
): ResolvedGlyphVariations {
  const defaultMaster = masterInputs.find((m) => m.isDefault);
  if (!defaultMaster) {
    throw new Error('resolveGlyphMasterVariations requires exactly one default master.');
  }

  const regions = buildMasterVariationRegions(
    axes,
    masterInputs.map((m) => ({
      id: m.masterId,
      location: m.location,
      isDefault: m.isDefault,
    })),
  );

  const locationsById: Record<string, Record<string, number>> = {};
  const advById: Record<string, number[]> = {};
  const lsbById: Record<string, number[]> = {};
  for (const m of masterInputs) {
    locationsById[m.masterId] = m.location;
    advById[m.masterId] = [m.advanceWidth];
    lsbById[m.masterId] = [m.leftSideBearing];
  }

  const buildFallback = (
    reason: string,
    report: MasterCompatibilityReport | null,
  ): ResolvedGlyphVariations => {
    const t = defaultMaster.transform ?? IDENTITY_OUTLINE_TRANSFORM;
    const defaultContours = convertPathDataToTrueTypeContours(
      defaultMaster.normalizedPathData,
      t,
      options?.quad?.tolerance ?? 1.0,
    );
    const totalPoints = defaultContours.reduce((acc, c) => acc + c.length, 0);
    return {
      defaultContours,
      hasOverlap: defaultContours.length > 1,
      regions,
      deltaXByRegion: regions.map(() => new Array<number>(totalPoints).fill(0)),
      deltaYByRegion: regions.map(() => new Array<number>(totalPoints).fill(0)),
      advanceWidthDeltaByRegion: regions.map(() => 0),
      lsbDeltaByRegion: regions.map(() => 0),
      fallbackToStatic: true,
      fallbackReason: reason,
      compatibilityReport: report,
    };
  };

  if (defaultMaster.normalizedPathData.length === 0) {
    return buildFallback('Default master glyph has empty outline.', null);
  }

  // If any non-default master has no outline data, gracefully fall back to static zero deltas
  const missingMaster = masterInputs.find(
    (m) => !m.isDefault && m.normalizedPathData.length === 0,
  );
  if (missingMaster) {
    return buildFallback(
      `Master "${missingMaster.masterId}" has no outline data; exported with zero variation deltas.`,
      null,
    );
  }

  const compat = checkGlyphMasterCompatibility(
    masterInputs.map((m) => ({
      masterId: m.masterId,
      normalizedPathData: m.normalizedPathData,
      transform: m.transform,
    })),
    defaultMaster.masterId,
    {
      canonicalizeDefaultWinding: true,
      ...options?.compatibility,
    },
  );

  if (!compat.compatible) {
    return buildFallback(
      compat.issues.map((i) => i.message).join(' | ') || 'Incompatible master topology.',
      compat,
    );
  }

  const synced = convertMasterContoursSynchronized(compat.alignedContoursByMaster, options?.quad);
  const defaultContours = synced.contoursByMaster[defaultMaster.masterId];

  const flattenXY = (contours: TtfContourPoint[][]): { xs: number[]; ys: number[] } => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const c of contours) {
      for (const p of c) {
        xs.push(p.x);
        ys.push(p.y);
      }
    }
    return { xs, ys };
  };

  const defXY = flattenXY(defaultContours);
  const xByMaster: Record<string, number[]> = {};
  const yByMaster: Record<string, number[]> = {};
  for (const m of masterInputs) {
    const xy = flattenXY(synced.contoursByMaster[m.masterId]);
    xByMaster[m.masterId] = xy.xs;
    yByMaster[m.masterId] = xy.ys;
  }

  const rawDeltaX = solveMasterDeltas(defXY.xs, xByMaster, regions, axes, locationsById);
  const rawDeltaY = solveMasterDeltas(defXY.ys, yByMaster, regions, axes, locationsById);
  const rawAdvDeltas = solveMasterDeltas(
    [defaultMaster.advanceWidth],
    advById,
    regions,
    axes,
    locationsById,
  );
  const rawLsbDeltas = solveMasterDeltas(
    [defaultMaster.leftSideBearing],
    lsbById,
    regions,
    axes,
    locationsById,
  );

  const roundDelta = (d: number) => {
    const r = Math.round(d);
    return Object.is(r, -0) ? 0 : r;
  };

  return {
    defaultContours,
    hasOverlap: synced.hasOverlap,
    regions,
    deltaXByRegion: rawDeltaX.map((arr) => arr.map(roundDelta)),
    deltaYByRegion: rawDeltaY.map((arr) => arr.map(roundDelta)),
    advanceWidthDeltaByRegion: rawAdvDeltas.map((arr) => roundDelta(arr[0] ?? 0)),
    lsbDeltaByRegion: rawLsbDeltas.map((arr) => roundDelta(arr[0] ?? 0)),
    fallbackToStatic: false,
    fallbackReason: null,
    compatibilityReport: compat,
  };
}
