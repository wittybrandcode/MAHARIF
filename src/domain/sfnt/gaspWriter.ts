import type { FontProject } from '../types';
import { BinaryWriter } from './sfntContainer';

/** OpenType `gasp` behavior bit flags (OpenType 1.9 spec). */
export const GASP_GRIDFIT = 0x0001;
export const GASP_DOGRAY = 0x0002;
export const GASP_SYMMETRIC_GRIDFIT = 0x0004;
export const GASP_SYMMETRIC_SMOOTHING = 0x0008;

export interface GaspRangeRecord {
  /** Upper PPEM threshold (inclusive). Final range MUST be 0xFFFF. */
  rangeMaxPPEM: number;
  /** Bitmask combining GASP_GRIDFIT, GASP_DOGRAY, GASP_SYMMETRIC_GRIDFIT, GASP_SYMMETRIC_SMOOTHING. */
  rangeGaspBehavior: number;
}

export interface InspectedGaspTable {
  version: number;
  numRanges: number;
  ranges: GaspRangeRecord[];
  hasSymmetricSmoothing: boolean;
}

export interface CffHintMetrics {
  /** Monotonically ascending pairs of alignment zones [bottom, top, ...] per Adobe CFF spec. */
  blueValues: number[];
  /** Optional descender alignment zone pair [bottom, top]. */
  otherBlues: number[];
  blueScale: number;
  blueShift: number;
  blueFuzz: number;
  /** Dominant horizontal stem width in font units. */
  stdHW: number;
  /** Dominant vertical stem width in font units. */
  stdVW: number;
  /** Whether stem widths were sampled from live calligraphy spines or derived from UPM defaults. */
  source: 'spines' | 'metrics_default';
}

/**
 * Default ClearType / DirectWrite symmetric smoothing profile recommended for modern Arabic
 * web & desktop fonts:
 * - <= 8 ppem: Grayscale + Symmetric Smoothing (prevents distorted small curves)
 * - > 8 ppem (0xFFFF): Full Gridfit + Grayscale + Symmetric Gridfit + Symmetric Smoothing
 */
export const DEFAULT_GASP_RANGES: readonly GaspRangeRecord[] = [
  {
    rangeMaxPPEM: 8,
    rangeGaspBehavior: GASP_DOGRAY | GASP_SYMMETRIC_SMOOTHING,
  },
  {
    rangeMaxPPEM: 0xffff,
    rangeGaspBehavior:
      GASP_GRIDFIT | GASP_DOGRAY | GASP_SYMMETRIC_GRIDFIT | GASP_SYMMETRIC_SMOOTHING,
  },
];

/**
 * Builds an OpenType `gasp` (Grid-fitting and Scan-conversion Procedure) Version 1 binary table.
 */
export function buildGaspTable(
  ranges: readonly GaspRangeRecord[] = DEFAULT_GASP_RANGES,
): Uint8Array {
  const normalized = ranges
    .filter((r) => Number.isFinite(r.rangeMaxPPEM) && r.rangeMaxPPEM >= 0)
    .map((r) => ({
      rangeMaxPPEM: Math.min(0xffff, Math.max(0, Math.round(r.rangeMaxPPEM))),
      rangeGaspBehavior: r.rangeGaspBehavior & 0x000f,
    }))
    .sort((a, b) => a.rangeMaxPPEM - b.rangeMaxPPEM);

  // Deduplicate identical rangeMaxPPEM keeping the last specified behavior
  const deduped: GaspRangeRecord[] = [];
  for (const rec of normalized) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.rangeMaxPPEM === rec.rangeMaxPPEM) {
      prev.rangeGaspBehavior = rec.rangeGaspBehavior;
    } else {
      deduped.push(rec);
    }
  }

  if (deduped.length === 0 || deduped[deduped.length - 1].rangeMaxPPEM !== 0xffff) {
    deduped.push({
      rangeMaxPPEM: 0xffff,
      rangeGaspBehavior:
        GASP_GRIDFIT | GASP_DOGRAY | GASP_SYMMETRIC_GRIDFIT | GASP_SYMMETRIC_SMOOTHING,
    });
  }

  const w = new BinaryWriter(4 + deduped.length * 4);
  w.writeUint16(1); // version 1 (supports symmetric ClearType flags)
  w.writeUint16(deduped.length);
  for (const rec of deduped) {
    w.writeUint16(rec.rangeMaxPPEM);
    w.writeUint16(rec.rangeGaspBehavior);
  }
  return w.toUint8Array();
}

/**
 * Parses and inspects a binary OpenType `gasp` table.
 */
export function inspectGaspTableBinary(bytes: Uint8Array): InspectedGaspTable {
  if (bytes.byteLength < 4) {
    throw new Error('Invalid gasp table: shorter than 4-byte header.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint16(0, false);
  const numRanges = view.getUint16(2, false);
  const ranges: GaspRangeRecord[] = [];
  for (let i = 0; i < numRanges; i += 1) {
    const offset = 4 + i * 4;
    if (offset + 4 > bytes.byteLength) break;
    ranges.push({
      rangeMaxPPEM: view.getUint16(offset, false),
      rangeGaspBehavior: view.getUint16(offset + 2, false),
    });
  }
  const hasSymmetricSmoothing = ranges.some(
    (r) => (r.rangeGaspBehavior & GASP_SYMMETRIC_SMOOTHING) !== 0,
  );
  return {
    version,
    numRanges: ranges.length,
    ranges,
    hasSymmetricSmoothing,
  };
}

/**
 * Computes CFF PostScript Private DICT hinting metrics (`BlueValues`, `OtherBlues`,
 * `StdHW`, `StdVW`) from a FontProject's vertical alignment zones and live calligraphy spines.
 */
export function computeCffHintMetrics(project: FontProject): CffHintMetrics {
  const upm = Math.max(256, Math.round(project.metrics.unitsPerEm || 1000));
  const overshoot = Math.max(8, Math.round(upm * 0.014));
  const minZoneGap = Math.max(4, Math.round(upm * 0.008));

  const baseline = Math.round(project.metrics.baseline ?? 0);
  const bodyTop = Math.round(
    project.metrics.arabicBodyHeight || project.metrics.xHeight || Math.round(upm * 0.45),
  );
  const ascTop = Math.round(
    project.metrics.capHeight || project.metrics.ascender || Math.round(upm * 0.72),
  );
  const descBottom = Math.round(project.metrics.descender || -Math.round(upm * 0.25));

  // Build candidate positive/baseline alignment zones (bottom zone at baseline, top zones above)
  const rawZones: Array<[number, number]> = [[baseline - overshoot, baseline]];
  if (bodyTop > baseline + overshoot * 2) {
    rawZones.push([bodyTop, bodyTop + overshoot]);
  }
  if (ascTop > bodyTop + overshoot * 2) {
    rawZones.push([ascTop, ascTop + overshoot]);
  }

  // Enforce Adobe CFF non-overlapping monotonically ascending BlueValues pairs
  rawZones.sort((a, b) => a[0] - b[0]);
  const blueValues: number[] = [];
  let prevTop = -Infinity;
  for (const [lo, hi] of rawZones) {
    if (lo >= prevTop + minZoneGap && hi > lo) {
      blueValues.push(lo, hi);
      prevTop = hi;
    }
  }

  const otherBlues: number[] =
    descBottom < baseline - overshoot * 3 ? [descBottom - overshoot, descBottom] : [];

  // Derive StdVW and StdHW from live calligraphy spines if available
  const verticalSamples: number[] = [];
  const horizontalSamples: number[] = [];

  for (const glyph of project.glyphs) {
    for (const stroke of glyph.asset?.liveSpines ?? []) {
      const nibWidth = Number(stroke.baseWidth);
      const contrast = Number(stroke.baseContrast);
      if (Number.isFinite(nibWidth) && nibWidth > 4) {
        const clampedContrast =
          Number.isFinite(contrast) && contrast >= 0.05 && contrast <= 1 ? contrast : 0.45;
        verticalSamples.push(nibWidth);
        horizontalSamples.push(Math.max(4, nibWidth * clampedContrast));
      }
    }
  }

  const median = (values: number[]): number => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  if (verticalSamples.length > 0 && horizontalSamples.length > 0) {
    return {
      blueValues,
      otherBlues,
      blueScale: 0.039625,
      blueShift: 7,
      blueFuzz: 1,
      stdHW: Math.max(8, Math.round(median(horizontalSamples))),
      stdVW: Math.max(10, Math.round(median(verticalSamples))),
      source: 'spines',
    };
  }

  return {
    blueValues,
    otherBlues,
    blueScale: 0.039625,
    blueShift: 7,
    blueFuzz: 1,
    stdHW: Math.max(12, Math.round(upm * 0.065)),
    stdVW: Math.max(16, Math.round(upm * 0.085)),
    source: 'metrics_default',
  };
}
