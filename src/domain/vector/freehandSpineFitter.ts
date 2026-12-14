import type { Point2D } from '../nodeToolEngine';
import type {
  LiveSpineNode,
  LiveSpineStroke,
  SpineCapStyle,
  SpineTerminalConfig,
  SpineWidthStop,
} from '../types';
import {
  buildLiveSpineFastPreviewPath,
  normalizeWidthStops,
} from './liveSpineEngine';
import { dist, round2 } from './vectorShapesAndPen';

export interface FreehandRawSample {
  x: number;
  y: number;
  /** Timestamp in ms (used for optional natural speed-based taper). */
  t: number;
}

export interface FreehandQalamOptions {
  width: number;
  angleDeg: number;
  contrast: number;
  /** Smoothness in [0..1] (0 = faithful raw hand, 0.55 = balanced Arabic calligraphy, 1.0 = ultra-clean minimal Bezier nodes). */
  smoothness: number;
  startCap: SpineCapStyle;
  endCap: SpineCapStyle;
  startCapConfig?: SpineTerminalConfig;
  endCapConfig?: SpineTerminalConfig;
  /** When true, fast lift at the end of a stroke subtly tapers the exit width stop. */
  velocityTaper?: boolean;
  name?: string;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function add(a: Point2D, b: Point2D): Point2D {
  return { x: a.x + b.x, y: a.y + b.y };
}

function sub(a: Point2D, b: Point2D): Point2D {
  return { x: a.x - b.x, y: a.y - b.y };
}

function scale(a: Point2D, s: number): Point2D {
  return { x: a.x * s, y: a.y * s };
}

function dot(a: Point2D, b: Point2D): number {
  return a.x * b.x + a.y * b.y;
}

function normalize(v: Point2D): Point2D {
  const len = Math.hypot(v.x, v.y);
  if (len <= 1e-7) return { x: 1, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

function evalCubicPt(c: [Point2D, Point2D, Point2D, Point2D], t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * c[0].x + 3 * mt2 * t * c[1].x + 3 * mt * t2 * c[2].x + t2 * t * c[3].x,
    y: mt2 * mt * c[0].y + 3 * mt2 * t * c[1].y + 3 * mt * t2 * c[2].y + t2 * t * c[3].y,
  };
}

/**
 * Resamples raw pointer trail with minimum spacing and applies endpoint-preserving Gaussian smoothing.
 */
export function smoothFreehandSamples(
  samples: readonly FreehandRawSample[],
  smoothness: number,
): Point2D[] {
  if (samples.length === 0) return [];
  if (samples.length === 1) return [{ x: samples[0].x, y: samples[0].y }];

  const s = clamp(smoothness, 0, 1);
  const minSpacing = 2.5 + s * 7.5;
  const deduped: Point2D[] = [{ x: samples[0].x, y: samples[0].y }];

  for (let i = 1; i < samples.length - 1; i += 1) {
    const prev = deduped[deduped.length - 1];
    if (dist(prev, samples[i]) >= minSpacing) {
      deduped.push({ x: samples[i].x, y: samples[i].y });
    }
  }
  const lastSample = samples[samples.length - 1];
  if (dist(deduped[deduped.length - 1], lastSample) > 0.5) {
    deduped.push({ x: lastSample.x, y: lastSample.y });
  }
  if (deduped.length <= 2) return deduped;

  const passes = Math.round(1 + s * 4);
  let pts = deduped;
  for (let p = 0; p < passes; p += 1) {
    const next: Point2D[] = [pts[0]];
    for (let i = 1; i < pts.length - 1; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      next.push({
        x: a.x * 0.22 + b.x * 0.56 + c.x * 0.22,
        y: a.y * 0.22 + b.y * 0.56 + c.y * 0.22,
      });
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }

  return pts;
}

/**
 * Detects intentional sharp calligraphic direction reversals (corners) along a smoothed polyline.
 */
function detectCornerIndices(pts: readonly Point2D[], cornerAngleDeg = 62): number[] {
  if (pts.length < 5) return [];
  const cosThreshold = Math.cos(((180 - cornerAngleDeg) * Math.PI) / 180);
  const corners: number[] = [];
  const stride = 2;

  for (let i = stride; i < pts.length - stride; i += 1) {
    const vIn = normalize(sub(pts[i], pts[i - stride]));
    const vOut = normalize(sub(pts[i + stride], pts[i]));
    const cosAngle = dot(vIn, vOut);
    // Sharp turn: dot(vIn, vOut) < cos(cornerAngleDeg)
    if (cosAngle < Math.cos((cornerAngleDeg * Math.PI) / 180) && cosAngle <= -cosThreshold + 1.0) {
      if (corners.length === 0 || i - corners[corners.length - 1] >= 4) {
        corners.push(i);
      }
    }
  }
  return corners;
}

function chordLengthParameterize(pts: readonly Point2D[]): number[] {
  const u: number[] = [0];
  for (let i = 1; i < pts.length; i += 1) {
    u.push(u[i - 1] + dist(pts[i], pts[i - 1]));
  }
  const total = u[u.length - 1];
  if (total <= 1e-6) {
    return pts.map((_, idx) => idx / Math.max(1, pts.length - 1));
  }
  return u.map((v) => v / total);
}

/**
 * Least-squares Philip Schneider cubic Bezier fit for a single smooth chain given unit end tangents.
 */
function generateSingleCubic(
  pts: readonly Point2D[],
  u: readonly number[],
  tHat1: Point2D,
  tHat2: Point2D,
): [Point2D, Point2D, Point2D, Point2D] {
  const p0 = pts[0];
  const p3 = pts[pts.length - 1];
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;

  for (let i = 0; i < pts.length; i += 1) {
    const t = u[i];
    const mt = 1 - t;
    const b0 = mt * mt * mt;
    const b1 = 3 * mt * mt * t;
    const b2 = 3 * mt * t * t;
    const b3 = t * t * t;

    const a1 = scale(tHat1, b1);
    const a2 = scale(tHat2, b2);

    c00 += dot(a1, a1);
    c01 += dot(a1, a2);
    c11 += dot(a2, a2);

    const tmp = sub(
      pts[i],
      add(scale(p0, b0 + b1), scale(p3, b2 + b3)),
    );
    x0 += dot(a1, tmp);
    x1 += dot(a2, tmp);
  }

  const detC0C1 = c00 * c11 - c01 * c01;
  let alphaL = 0;
  let alphaR = 0;
  if (Math.abs(detC0C1) > 1e-6) {
    alphaL = (c11 * x0 - c01 * x1) / detC0C1;
    alphaR = (c00 * x1 - c01 * x0) / detC0C1;
  }

  const segLen = dist(p0, p3);
  const eps = 1e-6 * segLen;
  if (alphaL < eps || alphaR < eps || alphaL > segLen * 1.35 || alphaR > segLen * 1.35) {
    const fallback = segLen / 3;
    return [p0, add(p0, scale(tHat1, fallback)), add(p3, scale(tHat2, fallback)), p3];
  }

  return [p0, add(p0, scale(tHat1, alphaL)), add(p3, scale(tHat2, alphaR)), p3];
}

function computeMaxCubicError(
  pts: readonly Point2D[],
  cubic: [Point2D, Point2D, Point2D, Point2D],
  u: readonly number[],
): { maxErr: number; splitIndex: number } {
  let maxErr = 0;
  let splitIndex = Math.floor(pts.length / 2);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = evalCubicPt(cubic, u[i]);
    const e = dist(p, pts[i]);
    if (e > maxErr) {
      maxErr = e;
      splitIndex = i;
    }
  }
  return { maxErr, splitIndex };
}

function fitChainRecursive(
  pts: readonly Point2D[],
  tHat1: Point2D,
  tHat2: Point2D,
  maxError: number,
  depth = 0,
): Array<[Point2D, Point2D, Point2D, Point2D]> {
  if (pts.length <= 2) {
    const p0 = pts[0];
    const p3 = pts[pts.length - 1];
    const d = dist(p0, p3) / 3;
    return [[p0, add(p0, scale(tHat1, d)), add(p3, scale(tHat2, d)), p3]];
  }

  const u = chordLengthParameterize(pts);
  const cubic = generateSingleCubic(pts, u, tHat1, tHat2);
  const { maxErr, splitIndex } = computeMaxCubicError(pts, cubic, u);

  if (maxErr <= maxError || depth >= 5 || pts.length <= 4) {
    return [cubic];
  }

  const safeSplit = clamp(splitIndex, 1, pts.length - 2);
  const tCenter = normalize(sub(pts[safeSplit + 1], pts[safeSplit - 1]));
  const leftCubics = fitChainRecursive(
    pts.slice(0, safeSplit + 1),
    tHat1,
    { x: -tCenter.x, y: -tCenter.y },
    maxError,
    depth + 1,
  );
  const rightCubics = fitChainRecursive(
    pts.slice(safeSplit),
    tCenter,
    tHat2,
    maxError,
    depth + 1,
  );
  return [...leftCubics, ...rightCubics];
}

/**
 * Fits a raw freehand polyline into clean, corner-preserving cubic Bezier `LiveSpineNode[]`.
 */
export function fitFreehandStrokeToSpineNodes(
  samples: readonly FreehandRawSample[],
  smoothness = 0.55,
  idPrefix = 'qnode',
): LiveSpineNode[] {
  const pts = smoothFreehandSamples(samples, smoothness);
  if (pts.length < 2) return [];

  // Short flick / Arabic dot (نقطة): keep as a super-clean 2-node straight/gentle stroke
  const totalChord = dist(pts[0], pts[pts.length - 1]);
  let pathLen = 0;
  for (let i = 1; i < pts.length; i += 1) pathLen += dist(pts[i], pts[i - 1]);
  if (pts.length <= 3 || (pathLen < 28 && totalChord < 24)) {
    const p0 = pts[0];
    const p1 = pts[pts.length - 1];
    return [
      {
        id: `${idPrefix}_0`,
        x: round2(p0.x),
        y: round2(p0.y),
        handleIn: null,
        handleOut: null,
        nodeType: 'corner',
      },
      {
        id: `${idPrefix}_1`,
        x: round2(p1.x),
        y: round2(p1.y),
        handleIn: null,
        handleOut: null,
        nodeType: 'corner',
      },
    ];
  }

  const s = clamp(smoothness, 0, 1);
  // Fit error tolerance in font units: higher smoothness => cleaner, fewer Bezier anchors
  const fitError = 3.5 + s * 16;
  const cornerIndices = detectCornerIndices(pts, 64);
  const splitBoundaries = [0, ...cornerIndices, pts.length - 1];

  const nodes: LiveSpineNode[] = [];

  for (let segIdx = 0; segIdx < splitBoundaries.length - 1; segIdx += 1) {
    const startIdx = splitBoundaries[segIdx];
    const endIdx = splitBoundaries[segIdx + 1];
    const subPts = pts.slice(startIdx, endIdx + 1);
    if (subPts.length < 2) continue;

    const lookA = Math.min(2, subPts.length - 1);
    const lookB = Math.max(0, subPts.length - 1 - Math.min(2, subPts.length - 1));
    const tHat1 = normalize(sub(subPts[lookA], subPts[0]));
    const tHat2 = normalize(sub(subPts[lookB], subPts[subPts.length - 1]));
    const cubics = fitChainRecursive(subPts, tHat1, tHat2, fitError);

    for (let cIdx = 0; cIdx < cubics.length; cIdx += 1) {
      const [p0, c1, c2, p3] = cubics[cIdx];
      if (nodes.length === 0) {
        nodes.push({
          id: `${idPrefix}_0`,
          x: round2(p0.x),
          y: round2(p0.y),
          handleIn: null,
          handleOut: { x: round2(c1.x), y: round2(c1.y) },
          nodeType: 'corner',
        });
      } else {
        const prev = nodes[nodes.length - 1];
        prev.handleOut = { x: round2(c1.x), y: round2(c1.y) };
        // Preserve sharp corner where sub-chains met at a detected corner
        if (cIdx === 0 && segIdx > 0) {
          prev.nodeType = 'corner';
        }
      }

      const isLastOverall =
        segIdx === splitBoundaries.length - 2 && cIdx === cubics.length - 1;
      nodes.push({
        id: `${idPrefix}_${nodes.length}`,
        x: round2(p3.x),
        y: round2(p3.y),
        handleIn: { x: round2(c2.x), y: round2(c2.y) },
        handleOut: null,
        nodeType: isLastOverall ? 'corner' : 'smooth',
      });
    }
  }

  return nodes;
}

/**
 * Builds a complete, non-destructive `LiveSpineStroke` in `calligraphic` (Qalam) mode from a freehand stroke.
 */
export function createLiveSpineFromFreehandSamples(
  samples: readonly FreehandRawSample[],
  options: FreehandQalamOptions,
): LiveSpineStroke | null {
  if (samples.length < 2) return null;

  const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const nodes = fitFreehandStrokeToSpineNodes(samples, options.smoothness, `qn_${stamp}`);
  if (nodes.length < 2) return null;

  const baseWidth = clamp(options.width, 4, 420);
  const half = round2(baseWidth * 0.5);
  const baseAngleDeg = ((options.angleDeg % 180) + 180) % 180;
  const baseContrast = clamp(options.contrast, 0.05, 1);

  // Optional subtle natural velocity-driven taper at the end of fast flicks
  let endRatio = 1.0;
  if (options.velocityTaper && samples.length >= 6) {
    const midIdx = Math.floor(samples.length * 0.5);
    const tailStart = Math.max(midIdx, samples.length - 4);
    const midDt = Math.max(1, samples[midIdx].t - samples[Math.max(0, midIdx - 3)].t);
    const tailDt = Math.max(1, samples[samples.length - 1].t - samples[tailStart].t);
    const midSpeed = dist(samples[midIdx], samples[Math.max(0, midIdx - 3)]) / midDt;
    const tailSpeed = dist(samples[samples.length - 1], samples[tailStart]) / tailDt;
    if (tailSpeed > midSpeed * 1.15) {
      endRatio = clamp(1 - (tailSpeed / Math.max(0.01, midSpeed) - 1.1) * 0.35, 0.45, 0.92);
    }
  }

  const rawStops: SpineWidthStop[] =
    endRatio < 0.96
      ? [
          {
            id: `ws_${stamp}_0`,
            position: 0,
            widthLeft: half,
            widthRight: half,
            angleDeg: baseAngleDeg,
            contrast: baseContrast,
          },
          {
            id: `ws_${stamp}_1`,
            position: 0.65,
            widthLeft: half,
            widthRight: half,
            angleDeg: baseAngleDeg,
            contrast: baseContrast,
          },
          {
            id: `ws_${stamp}_2`,
            position: 1,
            widthLeft: round2(half * endRatio),
            widthRight: round2(half * endRatio),
            angleDeg: baseAngleDeg,
            contrast: baseContrast,
          },
        ]
      : [
          {
            id: `ws_${stamp}_0`,
            position: 0,
            widthLeft: half,
            widthRight: half,
            angleDeg: baseAngleDeg,
            contrast: baseContrast,
          },
          {
            id: `ws_${stamp}_1`,
            position: 1,
            widthLeft: half,
            widthRight: half,
            angleDeg: baseAngleDeg,
            contrast: baseContrast,
          },
        ];

  return {
    id: `spine_${stamp}`,
    name: options.name ?? 'Qalam Spine',
    closed: false,
    mode: 'calligraphic',
    nodes,
    baseWidth,
    baseAngleDeg,
    baseContrast,
    startCap: options.startCap,
    endCap: options.endCap,
    startCapConfig: options.startCapConfig ? { ...options.startCapConfig } : undefined,
    endCapConfig: options.endCapConfig ? { ...options.endCapConfig } : undefined,
    widthStops: normalizeWidthStops(rawStops),
    fitTolerance: 1.5,
    visible: true,
    locked: false,
    exportable: true,
  };
}

/**
 * Generates an ultra-fast 60fps SVG path preview in Y-up font coordinates while the user drags
 * the freehand Qalam brush across the canvas (uses the exact unified Live Spine terminal engine!).
 */
export function buildFreehandQalamFastPreviewPath(
  samples: readonly FreehandRawSample[],
  options: FreehandQalamOptions,
): string {
  if (samples.length < 2) return '';
  // Decimate lightly for 60fps preview responsiveness
  const pts = smoothFreehandSamples(samples, Math.min(0.4, options.smoothness));
  if (pts.length < 2) return '';

  const nodes: LiveSpineNode[] = pts.map((p, i) => ({
    id: `fp_${i}`,
    x: p.x,
    y: p.y,
    handleIn: null,
    handleOut: null,
    nodeType: 'corner',
  }));
  const half = Math.max(2, options.width * 0.5);
  const previewSpine: LiveSpineStroke = {
    id: 'preview_freehand',
    name: 'Preview',
    closed: false,
    mode: 'calligraphic',
    nodes,
    baseWidth: options.width,
    baseAngleDeg: options.angleDeg,
    baseContrast: options.contrast,
    startCap: options.startCap,
    endCap: options.endCap,
    startCapConfig: options.startCapConfig,
    endCapConfig: options.endCapConfig,
    widthStops: [
      { id: 'p0', position: 0, widthLeft: half, widthRight: half },
      { id: 'p1', position: 1, widthLeft: half, widthRight: half },
    ],
    fitTolerance: 2,
    visible: true,
    locked: false,
    exportable: true,
  };
  return buildLiveSpineFastPreviewPath(previewSpine);
}
