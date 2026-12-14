import { isContourEditable } from '../glyphLayers';
import type {
  EditableContour,
  EditableGlyphGraph,
  EditableNode,
  Point2D,
} from '../nodeToolEngine';
import { applyBooleanOpToGraph } from './vectorBooleanOps';
import {
  HANDLE_EPSILON,
  cloneGraph,
  computeContourSignedArea,
  dist,
  evalCubic,
  inferNodeType,
  reverseEditableContour,
  round2,
} from './vectorShapesAndPen';
import type { PenDraftPoint } from './vectorShapesAndPen';
import { simplifyContour } from './vectorSimplify';

import type { SpineCapStyle, SpineTerminalConfig } from '../types';

export interface CalligraphicNibSettings {
  /** Broad nib width in font units (major axis, 6–400u). */
  width: number;
  /** Nib angle in degrees relative to +X axis in Y-up font coordinates (0–180°). */
  angleDeg: number;
  /** Thickness contrast ratio (minor / major axis, 0.05 = razor Qalam, 1.0 = monoline). */
  contrast: number;
  /** Optional curve fitting tolerance in font units (default 1.5u). */
  fitTolerance?: number;
  /** Freehand stroke smoothing in [0..1] (default 0.55). */
  smoothness?: number;
  /** Start terminal cap for unified freehand Qalam Live Spine strokes. */
  startCap?: SpineCapStyle;
  /** End terminal cap for unified freehand Qalam Live Spine strokes. */
  endCap?: SpineCapStyle;
  /** Optional parametric start terminal configuration. */
  startCapConfig?: SpineTerminalConfig;
  /** Optional parametric end terminal configuration. */
  endCapConfig?: SpineTerminalConfig;
  /** Subtle speed-driven taper on fast exit flicks (default true). */
  velocityTaper?: boolean;
}

export type CalligraphicPresetId = 'naskh' | 'thuluth' | 'ruqah' | 'kufi' | 'monoline';

export interface CalligraphicNibPreset {
  id: CalligraphicPresetId;
  labelEn: string;
  labelAr: string;
  settings: CalligraphicNibSettings;
}

export const DEFAULT_CALLIGRAPHIC_NIB: CalligraphicNibSettings = {
  width: 72,
  angleDeg: 40,
  contrast: 0.18,
  fitTolerance: 1.5,
  smoothness: 0.55,
  startCap: 'chisel',
  endCap: 'taper',
  startCapConfig: { angleDeg: 40, angleMode: 'absolute', cornerSoftness: 0.08 },
  endCapConfig: { length: 1.45, tipWidth: 0.08, curve: -0.15, bias: 0.3 },
  velocityTaper: true,
};

export const CALLIGRAPHIC_NIB_PRESETS: CalligraphicNibPreset[] = [
  {
    id: 'naskh',
    labelEn: 'Naskh',
    labelAr: 'نسخ',
    settings: {
      width: 68,
      angleDeg: 38,
      contrast: 0.16,
      fitTolerance: 1.5,
      smoothness: 0.58,
      startCap: 'tarwis',
      endCap: 'taper',
      startCapConfig: { angleDeg: 38, angleMode: 'absolute', length: 0.9, bias: -0.75, cornerSoftness: 0.1 },
      endCapConfig: { length: 1.45, tipWidth: 0.08, curve: -0.18, bias: 0.35 },
      velocityTaper: true,
    },
  },
  {
    id: 'thuluth',
    labelEn: 'Thuluth',
    labelAr: 'ثلث',
    settings: {
      width: 92,
      angleDeg: 42,
      contrast: 0.14,
      fitTolerance: 1.5,
      smoothness: 0.65,
      startCap: 'chisel',
      endCap: 'taper',
      startCapConfig: { angleDeg: 50, angleMode: 'absolute', cornerSoftness: 0.08 },
      endCapConfig: { length: 2.0, tipWidth: 0.05, curve: -0.35, bias: 0.5 },
      velocityTaper: true,
    },
  },
  {
    id: 'ruqah',
    labelEn: 'Ruq‘ah',
    labelAr: 'رقعة',
    settings: {
      width: 76,
      angleDeg: 32,
      contrast: 0.22,
      fitTolerance: 1.5,
      smoothness: 0.5,
      startCap: 'chisel',
      endCap: 'chisel',
      startCapConfig: { angleDeg: 42, angleMode: 'absolute', cornerSoftness: 0.06 },
      endCapConfig: { angleDeg: 42, angleMode: 'absolute', cornerSoftness: 0.06 },
      velocityTaper: false,
    },
  },
  {
    id: 'kufi',
    labelEn: 'Kufi',
    labelAr: 'كوفي',
    settings: {
      width: 80,
      angleDeg: 0,
      contrast: 0.65,
      fitTolerance: 1.5,
      smoothness: 0.72,
      startCap: 'chisel',
      endCap: 'chisel',
      startCapConfig: { angleDeg: 0, angleMode: 'absolute', cornerSoftness: 0 },
      endCapConfig: { angleDeg: 90, angleMode: 'absolute', cornerSoftness: 0 },
      velocityTaper: false,
    },
  },
  {
    id: 'monoline',
    labelEn: 'Mono',
    labelAr: 'أحادي',
    settings: {
      width: 56,
      angleDeg: 0,
      contrast: 1.0,
      fitTolerance: 1.5,
      smoothness: 0.6,
      startCap: 'round',
      endCap: 'round',
      startCapConfig: { length: 1.0 },
      endCapConfig: { length: 1.0 },
      velocityTaper: false,
    },
  },
];

export interface ExpandGraphStrokesResult {
  graph: EditableGlyphGraph;
  changed: boolean;
  expandedCount: number;
  createdContours: number;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export interface NormalizedNibSettings {
  width: number;
  angleDeg: number;
  contrast: number;
  fitTolerance: number;
  smoothness: number;
  startCap: SpineCapStyle;
  endCap: SpineCapStyle;
  startCapConfig?: SpineTerminalConfig;
  endCapConfig?: SpineTerminalConfig;
  velocityTaper: boolean;
}

export function normalizeNibSettings(settings: CalligraphicNibSettings): NormalizedNibSettings {
  const width = clamp(settings.width, 6, 400);
  const angleDeg = ((settings.angleDeg % 180) + 180) % 180;
  const contrast = clamp(settings.contrast, 0.05, 1.0);
  const fitTolerance = clamp(settings.fitTolerance ?? 1.5, 0.5, 12);
  const smoothness = clamp(settings.smoothness ?? 0.55, 0, 1);
  const startCap: SpineCapStyle = settings.startCap ?? 'chisel';
  const endCap: SpineCapStyle = settings.endCap ?? 'taper';
  const velocityTaper = settings.velocityTaper ?? true;
  return {
    width,
    angleDeg,
    contrast,
    fitTolerance,
    smoothness,
    startCap,
    endCap,
    startCapConfig: settings.startCapConfig ? { ...settings.startCapConfig } : undefined,
    endCapConfig: settings.endCapConfig ? { ...settings.endCapConfig } : undefined,
    velocityTaper,
  };
}

/**
 * Computes the exact Minkowski support vector of an elliptical broad nib
 * oriented at `angleDeg` in the outward direction `dir` (does not need to be unit length).
 */
export function computeNibSupportVector(
  dir: Point2D,
  settings: CalligraphicNibSettings,
): Point2D {
  const norm = normalizeNibSettings(settings);
  const lenDir = Math.hypot(dir.x, dir.y);
  const nx = lenDir > 1e-8 ? dir.x / lenDir : 0;
  const ny = lenDir > 1e-8 ? dir.y / lenDir : 1;

  const rad = (norm.angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const vx = -uy;
  const vy = ux;

  const a = norm.width * 0.5;
  const b = Math.max(1.2, a * norm.contrast);

  const nu = nx * ux + ny * uy;
  const nv = nx * vx + ny * vy;
  const denom = Math.hypot(a * nu, b * nv);
  if (denom <= 1e-8) {
    return { x: a * ux, y: a * uy };
  }

  const coeffU = (a * a * nu) / denom;
  const coeffV = (b * b * nv) / denom;
  return {
    x: coeffU * ux + coeffV * vx,
    y: coeffU * uy + coeffV * vy,
  };
}

/**
 * Generates points along the elliptical nib boundary sweeping from outward normal
 * `fromDir` to `toDir` in CCW (`delta > 0`) or CW (`delta < 0`) direction.
 */
function sampleNibArc(
  center: Point2D,
  fromDir: Point2D,
  toDir: Point2D,
  ccw: boolean,
  settings: CalligraphicNibSettings,
  steps = 7,
): Point2D[] {
  const a0 = Math.atan2(fromDir.y, fromDir.x);
  const a1 = Math.atan2(toDir.y, toDir.x);
  let delta = a1 - a0;
  if (ccw) {
    while (delta <= 1e-6) delta += Math.PI * 2;
    if (delta > Math.PI * 2 - 1e-4) delta = Math.PI;
  } else {
    while (delta >= -1e-6) delta -= Math.PI * 2;
    if (delta < -Math.PI * 2 + 1e-4) delta = -Math.PI;
  }

  const norm = normalizeNibSettings(settings);
  // For crisp sharp reed nibs, fewer cap vertices preserve authentic flat Qalam cut
  const effectiveSteps = norm.contrast <= 0.25 ? Math.max(3, Math.min(5, steps)) : Math.max(5, steps);
  const pts: Point2D[] = [];
  for (let i = 1; i < effectiveSteps; i += 1) {
    const theta = a0 + (delta * i) / effectiveSteps;
    const off = computeNibSupportVector({ x: Math.cos(theta), y: Math.sin(theta) }, norm);
    pts.push({ x: center.x + off.x, y: center.y + off.y });
  }
  return pts;
}

interface SpineSample {
  pt: Point2D;
  tangent: Point2D;
  /** True if this sample is an explicit corner join where incoming/outgoing tangents differ sharply. */
  isCorner?: boolean;
  tangentIn?: Point2D;
  tangentOut?: Point2D;
}

function evalCubicDeriv(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x:
      3 * mt * mt * (p1.x - p0.x) +
      6 * mt * t * (p2.x - p1.x) +
      3 * t * t * (p3.x - p2.x),
    y:
      3 * mt * mt * (p1.y - p0.y) +
      6 * mt * t * (p2.y - p1.y) +
      3 * t * t * (p3.y - p2.y),
  };
}

function normalizeVec(v: Point2D): Point2D | null {
  const l = Math.hypot(v.x, v.y);
  if (l <= 1e-6) return null;
  return { x: v.x / l, y: v.y / l };
}

function sampleSegmentTangent(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number,
  fallback: Point2D,
): Point2D {
  const d = normalizeVec(evalCubicDeriv(p0, p1, p2, p3, t));
  if (d) return d;
  // Degenerate endpoint derivative (e.g. p1 == p0): nudge slightly inward
  const eps = t < 0.5 ? Math.min(1, t + 0.02) : Math.max(0, t - 0.02);
  const d2 = normalizeVec(evalCubicDeriv(p0, p1, p2, p3, eps));
  if (d2) return d2;
  const chord = normalizeVec({ x: p3.x - p0.x, y: p3.y - p0.y });
  return chord ?? fallback;
}

interface SpineAnchorNode {
  x: number;
  y: number;
  handleIn: Point2D | null;
  handleOut: Point2D | null;
}

function sampleSpineFromNodes(
  nodes: readonly SpineAnchorNode[],
  closed: boolean,
): SpineSample[] {
  if (nodes.length < 2) return [];
  const segCount = closed ? nodes.length : nodes.length - 1;
  const samples: SpineSample[] = [];

  for (let s = 0; s < segCount; s += 1) {
    const a = nodes[s];
    const b = nodes[(s + 1) % nodes.length];
    const p0: Point2D = { x: a.x, y: a.y };
    const p3: Point2D = { x: b.x, y: b.y };
    const chordLen = dist(p0, p3);
    const hasOut = Boolean(a.handleOut && dist(p0, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(p3, b.handleIn) > HANDLE_EPSILON);
    const isCurve = hasOut || hasIn;

    if (!isCurve && chordLen < 0.5) continue;

    const p1 = hasOut ? a.handleOut! : p0;
    const p2 = hasIn ? b.handleIn! : p3;
    const approxLen = isCurve
      ? dist(p0, p1) + dist(p1, p2) + dist(p2, p3)
      : chordLen;
    const steps = isCurve
      ? Math.max(10, Math.min(48, Math.ceil(approxLen / 12)))
      : Math.max(2, Math.min(20, Math.ceil(chordLen / 40)));
    const fallback = normalizeVec({ x: p3.x - p0.x, y: p3.y - p0.y }) ?? { x: 1, y: 0 };

    const startTangent = isCurve
      ? sampleSegmentTangent(p0, p1, p2, p3, 0, fallback)
      : fallback;

    if (samples.length === 0) {
      samples.push({ pt: p0, tangent: startTangent });
    } else {
      const prev = samples[samples.length - 1];
      const dot = prev.tangent.x * startTangent.x + prev.tangent.y * startTangent.y;
      if (dot < 0.97) {
        prev.isCorner = true;
        prev.tangentIn = prev.tangent;
        prev.tangentOut = startTangent;
      }
    }

    for (let k = 1; k <= steps; k += 1) {
      const t = k / steps;
      const pt = isCurve ? evalCubic(p0, p1, p2, p3, t) : {
        x: p0.x + (p3.x - p0.x) * t,
        y: p0.y + (p3.y - p0.y) * t,
      };
      const tan = isCurve ? sampleSegmentTangent(p0, p1, p2, p3, t, fallback) : fallback;
      samples.push({ pt, tangent: tan });
    }
  }

  if (closed && samples.length >= 2) {
    // Check seam corner between last and first sample
    const last = samples[samples.length - 1];
    const first = samples[0];
    if (dist(last.pt, first.pt) < 0.5) {
      const dot = last.tangent.x * first.tangent.x + last.tangent.y * first.tangent.y;
      if (dot < 0.97) {
        first.isCorner = true;
        first.tangentIn = last.tangent;
        first.tangentOut = first.tangent;
      }
      samples.pop();
    }
  }

  return samples;
}

function dedupeRingPoints(pts: Point2D[], minSpacing = 0.75): Point2D[] {
  const out: Point2D[] = [];
  for (const p of pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const prev = out[out.length - 1];
    if (!prev || dist(prev, p) >= minSpacing) {
      out.push({ x: round2(p.x), y: round2(p.y) });
    }
  }
  while (out.length > 2 && dist(out[0], out[out.length - 1]) < minSpacing) {
    out.pop();
  }
  return out;
}

function polygonSignedArea(pts: readonly Point2D[]): number {
  if (pts.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s * 0.5;
}

function segmentsIntersectProper(
  a: Point2D,
  b: Point2D,
  c: Point2D,
  d: Point2D,
): boolean {
  const cross = (o: Point2D, p: Point2D, q: Point2D) =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return ((d1 > 1e-4 && d2 < -1e-4) || (d1 < -1e-4 && d2 > 1e-4)) &&
    ((d3 > 1e-4 && d4 < -1e-4) || (d3 < -1e-4 && d4 > 1e-4));
}

function ringHasSelfIntersection(pts: readonly Point2D[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsIntersectProper(a, b, pts[j], pts[(j + 1) % n])) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Expands a sampled spine (open or closed) into one (open) or two (closed) raw boundary rings.
 */
function expandSpineSamplesToRings(
  samples: SpineSample[],
  closed: boolean,
  settings: CalligraphicNibSettings,
): Point2D[][] {
  if (samples.length < 2) return [];
  const norm = normalizeNibSettings(settings);

  const leftRail: Point2D[] = [];
  const rightRail: Point2D[] = [];

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (s.isCorner && s.tangentIn && s.tangentOut) {
      const nInLeft: Point2D = { x: -s.tangentIn.y, y: s.tangentIn.x };
      const nOutLeft: Point2D = { x: -s.tangentOut.y, y: s.tangentOut.x };
      const nInRight: Point2D = { x: -nInLeft.x, y: -nInLeft.y };
      const nOutRight: Point2D = { x: -nOutLeft.x, y: -nOutLeft.y };

      const cross = s.tangentIn.x * s.tangentOut.y - s.tangentIn.y * s.tangentOut.x;
      const offInL = computeNibSupportVector(nInLeft, norm);
      const offOutL = computeNibSupportVector(nOutLeft, norm);
      const offInR = computeNibSupportVector(nInRight, norm);
      const offOutR = computeNibSupportVector(nOutRight, norm);

      leftRail.push({ x: s.pt.x + offInL.x, y: s.pt.y + offInL.y });
      rightRail.push({ x: s.pt.x + offInR.x, y: s.pt.y + offInR.y });

      if (cross < 0) {
        // Right turn: left side is outer -> sweep CW around nib on left rail
        const joinArc = sampleNibArc(s.pt, nInLeft, nOutLeft, false, norm, 5);
        leftRail.push(...joinArc);
      } else if (cross > 0) {
        // Left turn: right side is outer -> sweep CCW around nib on right rail
        const joinArc = sampleNibArc(s.pt, nInRight, nOutRight, true, norm, 5);
        rightRail.push(...joinArc);
      }

      leftRail.push({ x: s.pt.x + offOutL.x, y: s.pt.y + offOutL.y });
      rightRail.push({ x: s.pt.x + offOutR.x, y: s.pt.y + offOutR.y });
    } else {
      const nLeft: Point2D = { x: -s.tangent.y, y: s.tangent.x };
      const off = computeNibSupportVector(nLeft, norm);
      leftRail.push({ x: s.pt.x + off.x, y: s.pt.y + off.y });
      rightRail.push({ x: s.pt.x - off.x, y: s.pt.y - off.y });
    }
  }

  if (closed) {
    const cleanLeft = dedupeRingPoints(leftRail);
    const cleanRight = dedupeRingPoints(rightRail);
    const areaLeft = polygonSignedArea(cleanLeft);
    const areaRight = polygonSignedArea(cleanRight);
    const rings: Point2D[][] = [];
    if (Math.abs(areaLeft) >= Math.abs(areaRight)) {
      if (cleanLeft.length >= 3) {
        rings.push(areaLeft >= 0 ? cleanLeft : [...cleanLeft].reverse());
      }
      if (cleanRight.length >= 3 && Math.abs(areaRight) > 4) {
        rings.push(areaRight <= 0 ? cleanRight : [...cleanRight].reverse());
      }
    } else {
      if (cleanRight.length >= 3) {
        rings.push(areaRight >= 0 ? cleanRight : [...cleanRight].reverse());
      }
      if (cleanLeft.length >= 3 && Math.abs(areaLeft) > 4) {
        rings.push(areaLeft <= 0 ? cleanLeft : [...cleanLeft].reverse());
      }
    }
    return rings;
  }

  // Open spine: assemble single CCW closed loop:
  // rightRail (start -> end) -> endCap (CCW from -N_end through +T_end to +N_end) ->
  // reversed(leftRail) (end -> start) -> startCap (CCW from +N_start through -T_start to -N_start)
  const first = samples[0];
  const last = samples[samples.length - 1];
  const nStartLeft: Point2D = { x: -first.tangent.y, y: first.tangent.x };
  const nStartRight: Point2D = { x: -nStartLeft.x, y: -nStartLeft.y };
  const nEndLeft: Point2D = { x: -last.tangent.y, y: last.tangent.x };
  const nEndRight: Point2D = { x: -nEndLeft.x, y: -nEndLeft.y };

  const endCap = sampleNibArc(last.pt, nEndRight, nEndLeft, true, norm, 5);
  const startCap = sampleNibArc(first.pt, nStartLeft, nStartRight, true, norm, 5);

  const combined = dedupeRingPoints([
    ...rightRail,
    ...endCap,
    ...[...leftRail].reverse(),
    ...startCap,
  ]);
  if (combined.length < 3) return [];
  const area = polygonSignedArea(combined);
  return [area >= 0 ? combined : [...combined].reverse()];
}

/**
 * Expands a plain polyline into closed calligraphic boundary ring(s).
 */
export function expandPolylineWithNib(
  points: readonly Point2D[],
  settings: CalligraphicNibSettings,
  closed = false,
): Point2D[][] {
  if (points.length < 2) return [];
  const nodes: SpineAnchorNode[] = points.map((p) => ({
    x: p.x,
    y: p.y,
    handleIn: null,
    handleOut: null,
  }));
  const samples = sampleSpineFromNodes(nodes, closed);
  return expandSpineSamplesToRings(samples, closed, settings);
}

function ringToRawContour(
  ring: readonly Point2D[],
  pathIndex: number,
  stamp: string,
  subIdx: number,
): EditableContour {
  const nodes: EditableNode[] = ring.map((pt, i) => ({
    id: `c${stamp}_${subIdx}_n${i}`,
    x: round2(pt.x),
    y: round2(pt.y),
    handleIn: null,
    handleOut: null,
    nodeType: 'corner',
  }));
  return {
    id: `contour_${stamp}_${subIdx}`,
    pathIndex,
    subpathIndex: subIdx,
    closed: true,
    nodes,
  };
}

function finalizeRingsToEditableContours(
  rings: Point2D[][],
  settings: CalligraphicNibSettings,
  basePathIndex: number,
  namePrefix?: string,
): EditableContour[] {
  const norm = normalizeNibSettings(settings);
  const stamp = `cal_${basePathIndex}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  const fitted: EditableContour[] = [];
  for (let i = 0; i < rings.length; i += 1) {
    const ring = rings[i];
    if (ring.length < 3) continue;
    const isHole = i > 0;
    const raw = ringToRawContour(ring, basePathIndex + i, stamp, i);

    // If an open stroke curled tightly over itself, resolve self-intersection with planar union
    let cleanedContours: EditableContour[] = [raw];
    if (!isHole && ring.length <= 220 && ringHasSelfIntersection(ring)) {
      const unionRes = applyBooleanOpToGraph(
        { contours: [raw], pathEntryCount: 1 },
        'union',
      );
      if (unionRes.changed && unionRes.graph.contours.length > 0) {
        cleanedContours = unionRes.graph.contours;
      }
    }

    for (let j = 0; j < cleanedContours.length; j += 1) {
      const candidate = cleanedContours[j];
      const simp = simplifyContour(candidate, norm.fitTolerance, 34, { preserveLongStems: false });
      let contour = simp.contour;
      const area = computeContourSignedArea(contour);
      if (isHole && area > 0) {
        contour = reverseEditableContour(contour);
      } else if (!isHole && cleanedContours.length === 1 && area < 0) {
        contour = reverseEditableContour(contour);
      }
      const nextIdx = basePathIndex + fitted.length;
      const contourId = `contour_${stamp}_${fitted.length}`;
      const normalizedNodes = contour.nodes.map((n, nIdx) => {
        const node: EditableNode = {
          ...n,
          id: `c${stamp}_${fitted.length}_n${nIdx}`,
          x: round2(n.x),
          y: round2(n.y),
          handleIn: n.handleIn ? { x: round2(n.handleIn.x), y: round2(n.handleIn.y) } : null,
          handleOut: n.handleOut ? { x: round2(n.handleOut.x), y: round2(n.handleOut.y) } : null,
        };
        node.nodeType = inferNodeType(node);
        return node;
      });
      fitted.push({
        ...contour,
        id: contourId,
        pathIndex: nextIdx,
        subpathIndex: 0,
        closed: true,
        nodes: normalizedNodes,
        layerMeta: {
          id: `layer_${stamp}_${fitted.length}`,
          name: namePrefix
            ? fitted.length === 0
              ? namePrefix
              : `${namePrefix} ${fitted.length + 1}`
            : `Qalam ${nextIdx + 1}`,
          visible: true,
          locked: false,
          exportable: true,
        },
      });
    }
  }

  return fitted;
}

/**
 * Expands a live Pen/Calligraphic Nib draft (`PenDraftPoint[]`) into clean closed
 * cubic Bézier contour(s) ready to append into an `EditableGlyphGraph`.
 */
export function expandPenDraftToContours(
  draftPoints: readonly PenDraftPoint[],
  settings: CalligraphicNibSettings,
  graph: EditableGlyphGraph,
  closed = false,
): EditableContour[] {
  if (draftPoints.length < 2) return [];
  const samples = sampleSpineFromNodes(draftPoints, closed);
  const rings = expandSpineSamplesToRings(samples, closed, settings);
  if (rings.length === 0) return [];
  const maxPathIdx = graph.contours.reduce((m, c) => Math.max(m, c.pathIndex), -1);
  const basePathIndex = Math.max(graph.pathEntryCount, maxPathIdx + 1);
  return finalizeRingsToEditableContours(rings, settings, basePathIndex);
}

/**
 * Expands an existing `EditableContour` (open skeleton or closed path) into closed
 * calligraphic outline contour(s).
 */
export function expandContourStroke(
  contour: EditableContour,
  settings: CalligraphicNibSettings,
  basePathIndex: number,
): EditableContour[] {
  if (contour.nodes.length < 2) return [];
  const samples = sampleSpineFromNodes(contour.nodes, contour.closed);
  const rings = expandSpineSamplesToRings(samples, contour.closed, settings);
  if (rings.length === 0) return [];
  return finalizeRingsToEditableContours(
    rings,
    settings,
    basePathIndex,
    contour.layerMeta?.name ? `${contour.layerMeta.name} Stroke` : undefined,
  );
}

/**
 * Expands target contours (or all editable contours if `targetNodeIds` is empty)
 * inside an `EditableGlyphGraph`, preserving locked/hidden contours untouched.
 */
export function expandGraphStrokes(
  graph: EditableGlyphGraph,
  settings: CalligraphicNibSettings,
  targetNodeIds?: readonly string[],
): ExpandGraphStrokesResult {
  const targetSet =
    targetNodeIds && targetNodeIds.length > 0 ? new Set(targetNodeIds) : null;
  const next = cloneGraph(graph);
  const outContours: EditableContour[] = [];
  let expandedCount = 0;
  let createdContours = 0;

  for (const contour of next.contours) {
    const isTargeted = targetSet
      ? contour.nodes.some((n) => targetSet.has(n.id))
      : true;
    if (!isTargeted || !isContourEditable(contour) || contour.nodes.length < 2) {
      outContours.push(contour);
      continue;
    }

    const expanded = expandContourStroke(contour, settings, outContours.length);
    if (expanded.length === 0) {
      outContours.push(contour);
      continue;
    }

    expandedCount += 1;
    createdContours += expanded.length;
    outContours.push(...expanded);
  }

  const reindexed = outContours.map((c, idx) => ({
    ...c,
    pathIndex: idx,
    subpathIndex: 0,
  }));

  return {
    graph: {
      contours: reindexed,
      pathEntryCount: reindexed.length,
    },
    changed: expandedCount > 0,
    expandedCount,
    createdContours,
  };
}

/**
 * Builds a fast font-unit SVG path string (`M ... L ... Z`) for real-time canvas
 * preview while drafting a Calligraphic Nib stroke.
 */
export function buildCalligraphicPreviewSvgPath(
  draftPoints: readonly PenDraftPoint[],
  pointerPos: Point2D | null,
  settings: CalligraphicNibSettings,
): string {
  const pts: PenDraftPoint[] = [...draftPoints];
  if (pointerPos && pts.length >= 1) {
    const last = pts[pts.length - 1];
    if (dist(last, pointerPos) > 2) {
      pts.push({
        x: pointerPos.x,
        y: pointerPos.y,
        handleIn: null,
        handleOut: null,
        nodeType: 'corner',
      });
    }
  }
  if (pts.length < 2) return '';
  const samples = sampleSpineFromNodes(pts, false);
  const rings = expandSpineSamplesToRings(samples, false, settings);
  if (rings.length === 0) return '';
  return rings
    .map((ring) => {
      if (ring.length < 3) return '';
      const head = `M ${round2(ring[0].x)} ${round2(ring[0].y)}`;
      const rest = ring
        .slice(1)
        .map((p) => `L ${round2(p.x)} ${round2(p.y)}`)
        .join(' ');
      return `${head} ${rest} Z`;
    })
    .filter(Boolean)
    .join(' ');
}
