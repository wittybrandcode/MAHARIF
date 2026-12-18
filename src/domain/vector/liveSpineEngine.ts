import type {
  EditableContour,
  EditableNode,
  Point2D,
} from '../nodeToolEngine';
import type {
  LiveSpineNode,
  LiveSpineStroke,
  SpineCapStyle,
  SpineWidthMode,
  SpineWidthStop,
} from '../types';
import { applyBooleanOpToGraph } from './vectorBooleanOps';
import { computeNibSupportVector } from './vectorCalligraphy';
import {
  HANDLE_EPSILON,
  computeContourSignedArea,
  dist,
  inferNodeType,
  reverseEditableContour,
  round2,
} from './vectorShapesAndPen';
import {
  buildParametricTerminalPoints,
  computeTerminalHandleForEnd,
  type SpineTerminalHandleGeometry,
} from './spineTerminals';
import { simplifyContour } from './vectorSimplify';
import {
  angleBetweenUnitVecs,
  clampSpineNumber as clamp,
  computeSpineMaxHalfWidth,
  evalPreparedProfile,
  prepareProfileTables,
  sampleLiveSpine,
  type EvaluatedSpineProfile,
  type SampledSpinePoint,
} from './liveSpine/liveSpineSampling';

export const LOCKED_CORNER_ARC_STEPS = 8;
export const LOCKED_CAP_ARC_STEPS = 12;

export type { SpineTerminalHandleGeometry };

export type {
  LiveSpineNode,
  LiveSpineStroke,
  SpineCapStyle,
  SpineWidthMode,
  SpineWidthStop,
};

export {
  computeSpineWidthHandles,
  evaluateMonotoneCubic1D,
  evaluateSampledSpineAtU,
  evaluateSpineProfileAt,
  normalizeWidthStops,
  projectPointOntoSpine,
  sampleLiveSpine,
  type EvaluatedSpineProfile,
  type SampledSpinePoint,
  type SpineProjectionResult,
  type SpineWidthHandleGeometry,
} from './liveSpine/liveSpineSampling';

export {
  SPINE_WIDTH_PROFILE_PRESETS,
  applyPresetToLiveSpine,
  cloneLiveSpineStroke,
  createLiveSpineFromDraftPoints,
  deleteNodeFromLiveSpine,
  flipLiveSpineWidthProfile,
  insertNodeOnLiveSpine,
  scaleLiveSpineWidth,
  toggleLiveSpineNodeType,
  updateLiveSpineGeometryFromDraftPoints,
  type SpinePresetId,
  type SpineWidthProfilePreset,
} from './liveSpine/liveSpinePresets';

function dedupeRingPoints(pts: Point2D[], minSpacing = 0.6): Point2D[] {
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

function segmentsIntersectProper(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const cross = (o: Point2D, p: Point2D, q: Point2D) =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return (
    ((d1 > 1e-4 && d2 < -1e-4) || (d1 < -1e-4 && d2 > 1e-4)) &&
    ((d3 > 1e-4 && d4 < -1e-4) || (d3 < -1e-4 && d4 > 1e-4))
  );
}

function ringHasSelfIntersection(pts: readonly Point2D[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  const minX = new Float64Array(n);
  const maxX = new Float64Array(n);
  const minY = new Float64Array(n);
  const maxY = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    minX[i] = a.x < b.x ? a.x : b.x;
    maxX[i] = a.x > b.x ? a.x : b.x;
    minY[i] = a.y < b.y ? a.y : b.y;
    maxY[i] = a.y > b.y ? a.y : b.y;
  }
  for (let i = 0; i < n; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const aMinX = minX[i];
    const aMaxX = maxX[i];
    const aMinY = minY[i];
    const aMaxY = maxY[i];
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      if (aMaxX < minX[j] || maxX[j] < aMinX || aMaxY < minY[j] || maxY[j] < aMinY) {
        continue;
      }
      if (segmentsIntersectProper(a, b, pts[j], pts[(j + 1) % n])) {
        return true;
      }
    }
  }
  return false;
}

function computeAdaptiveArcSteps(
  absDeltaRad: number,
  radius: number,
  fastPreview = false,
): number {
  const safeAngle = Math.max(0.01, Math.abs(absDeltaRad));
  const safeR = Math.max(1, radius);
  const maxSagitta = fastPreview ? 0.65 : 0.16;
  const maxStepAngle = fastPreview ? 0.18 : 0.11;
  const cosArg = clamp(1 - maxSagitta / safeR, -1, 1);
  const angleBySagitta = cosArg < 0.999999 ? 2 * Math.acos(cosArg) : maxStepAngle;
  const stepAngle = Math.min(maxStepAngle, Math.max(0.03, angleBySagitta));
  const minSteps = safeAngle > 0.35 ? (fastPreview ? 6 : 8) : 2;
  const maxSteps = fastPreview ? 28 : 56;
  return clamp(Math.ceil(safeAngle / stepAngle), minSteps, maxSteps);
}

function samplePerpArc(
  center: Point2D,
  fromDir: Point2D,
  toDir: Point2D,
  radius: number,
  ccw: boolean,
  steps?: number,
  fastPreview = false,
  topologyLock = false,
): Point2D[] {
  if (radius < (topologyLock ? 1e-4 : 0.75)) return [];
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
  const resolvedSteps =
    steps ?? computeAdaptiveArcSteps(Math.abs(delta), radius, fastPreview);
  const pts: Point2D[] = [];
  for (let i = 1; i < resolvedSteps; i += 1) {
    const theta = a0 + (delta * i) / resolvedSteps;
    pts.push({
      x: center.x + Math.cos(theta) * radius,
      y: center.y + Math.sin(theta) * radius,
    });
  }
  return pts;
}

function sampleEllipticalArc(
  center: Point2D,
  fromDir: Point2D,
  toDir: Point2D,
  ccw: boolean,
  width: number,
  angleDeg: number,
  contrast: number,
  steps?: number,
  fastPreview = false,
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
  const safeW = Math.max(6, width);
  const widthScale = width < 6 ? Math.max(0.5, width) / 6 : 1;
  const resolvedSteps =
    steps ?? computeAdaptiveArcSteps(Math.abs(delta), Math.max(1, width * 0.5), fastPreview);
  const pts: Point2D[] = [];
  for (let i = 1; i < resolvedSteps; i += 1) {
    const theta = a0 + (delta * i) / resolvedSteps;
    const off = computeNibSupportVector(
      { x: Math.cos(theta), y: Math.sin(theta) },
      { width: safeW, angleDeg, contrast },
    );
    pts.push({ x: center.x + off.x * widthScale, y: center.y + off.y * widthScale });
  }
  return pts;
}

function computeOffsetPoint(
  center: Point2D,
  dir: Point2D,
  halfWidth: number,
  mode: SpineWidthMode,
  angleDeg: number,
  contrast: number,
): Point2D {
  if (mode === 'calligraphic') {
    const off = computeNibSupportVector(dir, {
      width: Math.max(6, halfWidth * 2),
      angleDeg,
      contrast,
    });
    // Scale proportionally when halfWidth < 3 so razor tapers still converge smoothly
    const scale = halfWidth < 3 ? halfWidth / 3 : 1;
    return {
      x: center.x + off.x * scale,
      y: center.y + off.y * scale,
    };
  }
  return {
    x: center.x + dir.x * halfWidth,
    y: center.y + dir.y * halfWidth,
  };
}

function buildCapPoints(params: {
  style: SpineCapStyle;
  config?: LiveSpineStroke['startCapConfig'];
  center: Point2D;
  outwardTangent: Point2D;
  fromPt: Point2D;
  toPt: Point2D;
  fromNormal: Point2D;
  toNormal: Point2D;
  profile: EvaluatedSpineProfile;
  mode: SpineWidthMode;
  fastPreview?: boolean;
  topologyLock?: boolean;
}): Point2D[] {
  const locked = Boolean(params.topologyLock);
  return buildParametricTerminalPoints({
    ...params,
    topologyLock: locked,
    sampleCalligraphicArc: (
      center,
      startNormal,
      endNormal,
      ccw,
      totalWidth,
      angleDeg,
      contrast,
      fastPreview,
    ) =>
      sampleEllipticalArc(
        center,
        startNormal,
        endNormal,
        ccw,
        totalWidth,
        angleDeg,
        contrast,
        locked ? LOCKED_CAP_ARC_STEPS : undefined,
        fastPreview,
      ),
  });
}

export interface ExpandLiveSpineRingsOptions {
  fastPreview?: boolean;
  /** Locks arc step counts, terminal points, and skips distance-based deduplication for Variable Font master compatibility. */
  topologyLock?: boolean;
  /** Optional shared centerline samples so all weight/contrast masters evaluate the exact same spine sample layout. */
  precomputedSamples?: readonly SampledSpinePoint[];
  /** Optional deterministic outer-rail selection for closed spines across masters. */
  outerRailPreference?: 'left' | 'right';
  /** Optional per-ring reversal booleans locked from the default master so non-default masters never flip index order. */
  ringReverseFlags?: readonly boolean[];
}

/**
 * Expands a `LiveSpineStroke` into closed boundary polygon ring(s):
 * - Open spine -> 1 CCW outer ring
 * - Closed spine -> CCW outer ring + CW inner counter ring (when non-degenerate)
 */
export function expandLiveSpineToRings(
  spine: LiveSpineStroke,
  options?: ExpandLiveSpineRingsOptions,
): Point2D[][] {
  if (spine.nodes.length < 2) return [];
  const fastPreview = Boolean(options?.fastPreview);
  const topologyLock = Boolean(options?.topologyLock);
  const lockedArcSteps = topologyLock ? LOCKED_CORNER_ARC_STEPS : undefined;
  const maxHalfWidth = topologyLock ? 48 : computeSpineMaxHalfWidth(spine);
  const samples =
    options?.precomputedSamples ??
    sampleLiveSpine(
      spine,
      fastPreview
        ? {
            maxFlatness: 0.9,
            maxSegmentLen: 26,
            maxTurnRad: 0.15,
            maxOffsetSagitta: 0.7,
            maxOuterChord: 24,
            maxHalfWidth,
            maxDepth: 7,
          }
        : {
            maxFlatness: 0.3,
            maxSegmentLen: 16,
            maxTurnRad: 0.08,
            maxOffsetSagitta: 0.18,
            maxOuterChord: 12,
            maxHalfWidth,
            maxDepth: 9,
          },
    );
  if (samples.length < 2) return [];

  const tables = prepareProfileTables(spine);
  const leftRail: Point2D[] = [];
  const rightRail: Point2D[] = [];
  const nearCuspTurnThreshold = fastPreview ? 0.18 : 0.11;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const prof = evalPreparedProfile(tables, s.u);
    const center: Point2D = { x: s.x, y: s.y };

    // Safety net: if an extreme cubic near-cusp still turns rapidly between adjacent smooth samples,
    // smoothly wrap the outer rail with an intermediate arc instead of bridging with a flat chord.
    if (i > 0) {
      const prev = samples[i - 1];
      if (!prev.isCorner) {
        const prevTan: Point2D = { x: prev.tx, y: prev.ty };
        const curTan: Point2D = s.isCorner && s.tangentIn ? s.tangentIn : { x: s.tx, y: s.ty };
        const turnRad = angleBetweenUnitVecs(prevTan, curTan);
        if (turnRad > nearCuspTurnThreshold) {
          const cross = prevTan.x * curTan.y - prevTan.y * curTan.x;
          const midCenter: Point2D = { x: (prev.x + s.x) * 0.5, y: (prev.y + s.y) * 0.5 };
          const midProf = evalPreparedProfile(tables, (prev.u + s.u) * 0.5);
          const prevNL: Point2D = { x: -prevTan.y, y: prevTan.x };
          const curNL: Point2D = { x: -curTan.y, y: curTan.x };
          if (cross < -1e-4) {
            const arc =
              spine.mode === 'calligraphic'
                ? sampleEllipticalArc(
                    midCenter,
                    prevNL,
                    curNL,
                    false,
                    midProf.widthLeft * 2,
                    midProf.angleDeg,
                    midProf.contrast,
                    lockedArcSteps,
                    fastPreview,
                  )
                : samplePerpArc(
                    midCenter,
                    prevNL,
                    curNL,
                    midProf.widthLeft,
                    false,
                    lockedArcSteps,
                    fastPreview,
                    topologyLock,
                  );
            leftRail.push(...arc);
          } else if (cross > 1e-4) {
            const prevNR: Point2D = { x: -prevNL.x, y: -prevNL.y };
            const curNR: Point2D = { x: -curNL.x, y: -curNL.y };
            const arc =
              spine.mode === 'calligraphic'
                ? sampleEllipticalArc(
                    midCenter,
                    prevNR,
                    curNR,
                    true,
                    midProf.widthRight * 2,
                    midProf.angleDeg,
                    midProf.contrast,
                    lockedArcSteps,
                    fastPreview,
                  )
                : samplePerpArc(
                    midCenter,
                    prevNR,
                    curNR,
                    midProf.widthRight,
                    true,
                    lockedArcSteps,
                    fastPreview,
                    topologyLock,
                  );
            rightRail.push(...arc);
          }
        }
      }
    }

    if (s.isCorner && s.tangentIn && s.tangentOut) {
      const nInL: Point2D = { x: -s.tangentIn.y, y: s.tangentIn.x };
      const nOutL: Point2D = { x: -s.tangentOut.y, y: s.tangentOut.x };
      const nInR: Point2D = { x: -nInL.x, y: -nInL.y };
      const nOutR: Point2D = { x: -nOutL.x, y: -nOutL.y };

      const pInL = computeOffsetPoint(center, nInL, prof.widthLeft, spine.mode, prof.angleDeg, prof.contrast);
      const pOutL = computeOffsetPoint(center, nOutL, prof.widthLeft, spine.mode, prof.angleDeg, prof.contrast);
      const pInR = computeOffsetPoint(center, nInR, prof.widthRight, spine.mode, prof.angleDeg, prof.contrast);
      const pOutR = computeOffsetPoint(center, nOutR, prof.widthRight, spine.mode, prof.angleDeg, prof.contrast);

      const cross = s.tangentIn.x * s.tangentOut.y - s.tangentIn.y * s.tangentOut.x;
      const dotTurn = s.tangentIn.x * s.tangentOut.x + s.tangentIn.y * s.tangentOut.y;
      leftRail.push(pInL);
      rightRail.push(pInR);

      if (cross < -1e-4) {
        // Right turn -> left rail is outer
        const arc =
          spine.mode === 'calligraphic'
            ? sampleEllipticalArc(
                center,
                nInL,
                nOutL,
                false,
                prof.widthLeft * 2,
                prof.angleDeg,
                prof.contrast,
                lockedArcSteps,
                fastPreview,
              )
            : samplePerpArc(
                center,
                nInL,
                nOutL,
                prof.widthLeft,
                false,
                lockedArcSteps,
                fastPreview,
                topologyLock,
              );
        leftRail.push(...arc);
      } else if (cross > 1e-4) {
        // Left turn -> right rail is outer
        const arc =
          spine.mode === 'calligraphic'
            ? sampleEllipticalArc(
                center,
                nInR,
                nOutR,
                true,
                prof.widthRight * 2,
                prof.angleDeg,
                prof.contrast,
                lockedArcSteps,
                fastPreview,
              )
            : samplePerpArc(
                center,
                nInR,
                nOutR,
                prof.widthRight,
                true,
                lockedArcSteps,
                fastPreview,
                topologyLock,
              );
        rightRail.push(...arc);
      } else if (dotTurn < -0.5) {
        // Exact or near-180° hairpin reversal: wrap outer cap cleanly around center to avoid bowtie jump
        const arc =
          spine.mode === 'calligraphic'
            ? sampleEllipticalArc(
                center,
                nInR,
                nOutR,
                true,
                Math.max(prof.widthLeft, prof.widthRight) * 2,
                prof.angleDeg,
                prof.contrast,
                lockedArcSteps,
                fastPreview,
              )
            : samplePerpArc(
                center,
                nInR,
                nOutR,
                Math.max(prof.widthLeft, prof.widthRight),
                true,
                lockedArcSteps,
                fastPreview,
                topologyLock,
              );
        rightRail.push(...arc);
      }

      leftRail.push(pOutL);
      rightRail.push(pOutR);
    } else {
      const nL: Point2D = { x: s.nx, y: s.ny };
      const nR: Point2D = { x: -s.nx, y: -s.ny };
      leftRail.push(
        computeOffsetPoint(center, nL, prof.widthLeft, spine.mode, prof.angleDeg, prof.contrast),
      );
      rightRail.push(
        computeOffsetPoint(center, nR, prof.widthRight, spine.mode, prof.angleDeg, prof.contrast),
      );
    }
  }

  if (spine.closed) {
    if (topologyLock) {
      const lockedLeft = leftRail.map((p) => ({ x: round2(p.x), y: round2(p.y) }));
      const lockedRight = rightRail.map((p) => ({ x: round2(p.x), y: round2(p.y) }));
      const areaLeft = polygonSignedArea(lockedLeft);
      const areaRight = polygonSignedArea(lockedRight);
      const leftIsOuter =
        options?.outerRailPreference === 'left'
          ? true
          : options?.outerRailPreference === 'right'
            ? false
            : Math.abs(areaLeft) >= Math.abs(areaRight);
      const outer = leftIsOuter ? lockedLeft : lockedRight;
      const inner = leftIsOuter ? lockedRight : lockedLeft;
      const outerArea = leftIsOuter ? areaLeft : areaRight;
      const innerArea = leftIsOuter ? areaRight : areaLeft;
      const rings: Point2D[][] = [];
      if (outer.length >= 3) {
        const revOuter =
          options?.ringReverseFlags?.[0] !== undefined
            ? options.ringReverseFlags[0]
            : outerArea < 0;
        rings.push(revOuter ? [...outer].reverse() : outer);
      }
      if (inner.length >= 3) {
        const revInner =
          options?.ringReverseFlags?.[1] !== undefined
            ? options.ringReverseFlags[1]
            : innerArea > 0;
        rings.push(revInner ? [...inner].reverse() : inner);
      }
      return rings;
    }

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

  const first = samples[0];
  const last = samples[samples.length - 1];
  const firstProf = evalPreparedProfile(tables, first.u);
  const lastProf = evalPreparedProfile(tables, last.u);

  const endCap = buildCapPoints({
    style: spine.endCap,
    config: spine.endCapConfig,
    center: { x: last.x, y: last.y },
    outwardTangent: { x: last.tx, y: last.ty },
    fromPt: rightRail[rightRail.length - 1],
    toPt: leftRail[leftRail.length - 1],
    fromNormal: { x: -last.nx, y: -last.ny },
    toNormal: { x: last.nx, y: last.ny },
    profile: lastProf,
    mode: spine.mode,
    fastPreview,
    topologyLock,
  });

  const startCap = buildCapPoints({
    style: spine.startCap,
    config: spine.startCapConfig,
    center: { x: first.x, y: first.y },
    outwardTangent: { x: -first.tx, y: -first.ty },
    fromPt: leftRail[0],
    toPt: rightRail[0],
    fromNormal: { x: first.nx, y: first.ny },
    toNormal: { x: -first.nx, y: -first.ny },
    profile: firstProf,
    mode: spine.mode,
    fastPreview,
    topologyLock,
  });

  const rawCombined = [
    ...rightRail,
    ...endCap,
    ...[...leftRail].reverse(),
    ...startCap,
  ];
  const combined = topologyLock
    ? rawCombined.map((p) => ({ x: round2(p.x), y: round2(p.y) }))
    : dedupeRingPoints(rawCombined);
  if (combined.length < 3) return [];
  const area = polygonSignedArea(combined);
  const rev =
    topologyLock && options?.ringReverseFlags?.[0] !== undefined
      ? options.ringReverseFlags[0]
      : area < 0;
  return [rev ? [...combined].reverse() : combined];
}

/**
 * Generates an ultra-fast font-unit SVG path string (`M ... L ... Z`) for 60fps
 * interactive dragging previews (skips Boolean Union and cubic Bezier fitting).
 */
export function buildLiveSpineFastPreviewPath(spine: LiveSpineStroke): string {
  const rings = expandLiveSpineToRings(spine, { fastPreview: true });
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

/**
 * Builds an SVG centerline path string for the spine itself (in font coordinates)
 * for canvas overlay visualization.
 */
export function buildLiveSpineCenterlinePath(
  spine: Pick<LiveSpineStroke, 'nodes' | 'closed'>,
): string {
  const nodes = spine.nodes;
  if (nodes.length < 2) return '';
  const parts: string[] = [`M ${round2(nodes[0].x)} ${round2(nodes[0].y)}`];
  const segCount = spine.closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
    if (!hasOut && !hasIn) {
      if (!(spine.closed && i === nodes.length - 1)) {
        parts.push(`L ${round2(b.x)} ${round2(b.y)}`);
      }
    } else {
      const p1 = a.handleOut ?? { x: a.x, y: a.y };
      const p2 = b.handleIn ?? { x: b.x, y: b.y };
      parts.push(
        `C ${round2(p1.x)} ${round2(p1.y)} ${round2(p2.x)} ${round2(p2.y)} ${round2(b.x)} ${round2(b.y)}`,
      );
    }
  }
  if (spine.closed) parts.push('Z');
  return parts.join(' ');
}

function ringToRawContour(
  ring: readonly Point2D[],
  pathIndex: number,
  spineId: string,
  subIdx: number,
): EditableContour {
  const nodes: EditableNode[] = ring.map((pt, i) => ({
    id: `ls_${spineId}_${subIdx}_n${i}`,
    x: round2(pt.x),
    y: round2(pt.y),
    handleIn: null,
    handleOut: null,
    nodeType: 'corner',
  }));
  return {
    id: `contour_ls_${spineId}_${subIdx}`,
    pathIndex,
    subpathIndex: subIdx,
    closed: true,
    nodes,
  };
}

/**
 * Full commit-grade expansion of a `LiveSpineStroke` into clean, self-intersection-free,
 * cubic-Bézier-fitted `EditableContour[]` tagged with `layerMeta.sourceSpineId`.
 */
export function buildLiveSpineContours(
  spine: LiveSpineStroke,
  basePathIndex = 0,
  options?: { topologyLock?: boolean },
): EditableContour[] {
  const topologyLock = Boolean(options?.topologyLock);
  const rings = expandLiveSpineToRings(spine, { fastPreview: false, topologyLock });
  if (rings.length === 0) return [];

  if (topologyLock) {
    // Emit synchronized deterministic contours with uniform point count regardless of widthMultiplier
    const synced = fitSynchronizedRingsToPathStrings({ single: rings }, 'single', {
      fitTolerance: Math.min(clamp(spine.fitTolerance ?? 0.85, 0.35, 12), 1.1),
      closedSpine: spine.closed,
    });
    const contours = synced.contoursByMaster.single ?? [];
    return contours.map((c, idx) => ({
      ...c,
      id: `contour_ls_${spine.id}_${idx}`,
      pathIndex: basePathIndex + idx,
      subpathIndex: 0,
      nodes: c.nodes.map((n, nIdx) => ({
        ...n,
        id: `ls_${spine.id}_${idx}_n${nIdx}`,
      })),
      layerMeta: {
        id: `layer_ls_${spine.id}_${idx}`,
        name: idx === 0 ? spine.name : `${spine.name} ${idx + 1}`,
        visible: spine.visible,
        locked: spine.locked,
        exportable: spine.exportable,
        sourceSpineId: spine.id,
      },
    }));
  }

  const safeTol = clamp(spine.fitTolerance ?? 0.85, 0.35, 12);
  const fitTol = Math.min(safeTol, 0.9);
  const fitted: EditableContour[] = [];

  for (let i = 0; i < rings.length; i += 1) {
    const ring = rings[i];
    if (ring.length < 3) continue;
    const isHole = spine.closed && i > 0;
    const raw = ringToRawContour(ring, basePathIndex + i, spine.id, i);

    let cleanedContours: EditableContour[] = [raw];
    if (ring.length <= 1600 && ringHasSelfIntersection(ring)) {
      const unionRes = applyBooleanOpToGraph(
        { contours: [raw], pathEntryCount: 1 },
        'union',
      );
      if (unionRes.changed && unionRes.graph.contours.length > 0) {
        cleanedContours = unionRes.graph.contours;
      } else if (isHole) {
        // If a tight inner counter collapsed completely upon self-intersection cleanup, skip it
        cleanedContours = [];
      }
    }

    for (let j = 0; j < cleanedContours.length; j += 1) {
      const candidate = cleanedContours[j];
      const simp = simplifyContour(candidate, fitTol, 36, { preserveLongStems: false });
      let contour = simp.contour;
      const area = computeContourSignedArea(contour);
      if (!Number.isFinite(area) || Math.abs(area) < (isHole ? 4 : 0.5)) {
        continue;
      }
      if (isHole && area > 0) {
        contour = reverseEditableContour(contour);
      } else if (!isHole && cleanedContours.length === 1 && area < 0) {
        contour = reverseEditableContour(contour);
      }

      const nextIdx = basePathIndex + fitted.length;
      const contourId = `contour_ls_${spine.id}_${fitted.length}`;
      const normalizedNodes = contour.nodes
        .filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y))
        .map((n, nIdx) => {
          const node: EditableNode = {
            ...n,
            id: `ls_${spine.id}_${fitted.length}_n${nIdx}`,
            x: round2(n.x),
            y: round2(n.y),
            handleIn:
              n.handleIn && Number.isFinite(n.handleIn.x) && Number.isFinite(n.handleIn.y)
                ? { x: round2(n.handleIn.x), y: round2(n.handleIn.y) }
                : null,
            handleOut:
              n.handleOut && Number.isFinite(n.handleOut.x) && Number.isFinite(n.handleOut.y)
                ? { x: round2(n.handleOut.x), y: round2(n.handleOut.y) }
                : null,
          };
          node.nodeType = inferNodeType(node);
          return node;
        });
      const hasCurve = normalizedNodes.some((n) => Boolean(n.handleIn || n.handleOut));
      if (normalizedNodes.length < (hasCurve ? 2 : 3)) {
        continue;
      }

      fitted.push({
        ...contour,
        id: contourId,
        pathIndex: nextIdx,
        subpathIndex: 0,
        closed: true,
        nodes: normalizedNodes,
        layerMeta: {
          id: `layer_ls_${spine.id}_${fitted.length}`,
          name:
            fitted.length === 0
              ? spine.name
              : `${spine.name} ${fitted.length + 1}`,
          visible: spine.visible,
          locked: spine.locked,
          exportable: spine.exportable,
          sourceSpineId: spine.id,
        },
      });
    }
  }

  return fitted;
}

/**
 * Computes on-canvas interactive start/end terminal handle geometry for an open `LiveSpineStroke`.
 */
export function computeSpineTerminalHandles(
  spine: LiveSpineStroke,
): SpineTerminalHandleGeometry[] {
  if (spine.closed || spine.nodes.length < 2) return [];
  const samples = sampleLiveSpine(spine, {
    maxFlatness: 1.0,
    maxSegmentLen: 26,
    maxTurnRad: 0.16,
    maxDepth: 6,
  });
  if (samples.length < 2) return [];
  const tables = prepareProfileTables(spine);
  const first = samples[0];
  const last = samples[samples.length - 1];
  const firstProf = evalPreparedProfile(tables, first.u);
  const lastProf = evalPreparedProfile(tables, last.u);

  const firstCenter: Point2D = { x: first.x, y: first.y };
  const firstLeft = computeOffsetPoint(
    firstCenter,
    { x: first.nx, y: first.ny },
    firstProf.widthLeft,
    spine.mode,
    firstProf.angleDeg,
    firstProf.contrast,
  );
  const firstRight = computeOffsetPoint(
    firstCenter,
    { x: -first.nx, y: -first.ny },
    firstProf.widthRight,
    spine.mode,
    firstProf.angleDeg,
    firstProf.contrast,
  );

  const lastCenter: Point2D = { x: last.x, y: last.y };
  const lastLeft = computeOffsetPoint(
    lastCenter,
    { x: last.nx, y: last.ny },
    lastProf.widthLeft,
    spine.mode,
    lastProf.angleDeg,
    lastProf.contrast,
  );
  const lastRight = computeOffsetPoint(
    lastCenter,
    { x: -last.nx, y: -last.ny },
    lastProf.widthRight,
    spine.mode,
    lastProf.angleDeg,
    lastProf.contrast,
  );

  return [
    computeTerminalHandleForEnd({
      end: 'start',
      style: spine.startCap,
      config: spine.startCapConfig,
      center: firstCenter,
      outwardTangent: { x: -first.tx, y: -first.ty },
      leftPt: firstLeft,
      rightPt: firstRight,
      fallbackAngleDeg: firstProf.angleDeg,
    }),
    computeTerminalHandleForEnd({
      end: 'end',
      style: spine.endCap,
      config: spine.endCapConfig,
      center: lastCenter,
      outwardTangent: { x: last.tx, y: last.ty },
      leftPt: lastLeft,
      rightPt: lastRight,
      fallbackAngleDeg: lastProf.angleDeg,
    }),
  ];
}

// ---------------------------------------------------------------------------
// Synchronized Multi-Master Topology-Locked Cubic Fitter (Variable Fonts V2.1)
// ---------------------------------------------------------------------------

interface SyncFittedSegment {
  type: 'L' | 'C';
  p0: Point2D;
  p1?: Point2D;
  p2?: Point2D;
  p3: Point2D;
}

function unitVec2(dx: number, dy: number): Point2D | null {
  const len = Math.hypot(dx, dy);
  if (len <= 1e-7) return null;
  return { x: dx / len, y: dy / len };
}

function evalCubicPt(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function findPrevDistinctPoint(ring: readonly Point2D[], idx: number): Point2D {
  const n = ring.length;
  const cur = ring[idx];
  for (let step = 1; step < n; step += 1) {
    const p = ring[(idx - step + n) % n];
    if (dist(p, cur) > 0.25) return p;
  }
  return ring[(idx - 1 + n) % n];
}

function findNextDistinctPoint(ring: readonly Point2D[], idx: number): Point2D {
  const n = ring.length;
  const cur = ring[idx];
  for (let step = 1; step < n; step += 1) {
    const p = ring[(idx + step) % n];
    if (dist(p, cur) > 0.25) return p;
  }
  return ring[(idx + 1) % n];
}

function detectRingCornerIndices(ring: readonly Point2D[], cornerAngleDeg = 36): number[] {
  const n = ring.length;
  if (n < 4) return [0];
  const cosThresh = Math.cos((cornerAngleDeg * Math.PI) / 180);
  const corners: number[] = [];

  for (let i = 0; i < n; i += 1) {
    const prev = findPrevDistinctPoint(ring, i);
    const cur = ring[i];
    const next = findNextDistinctPoint(ring, i);
    const vIn = unitVec2(cur.x - prev.x, cur.y - prev.y);
    const vOut = unitVec2(next.x - cur.x, next.y - cur.y);
    if (!vIn || !vOut) continue;
    const dot = vIn.x * vOut.x + vIn.y * vOut.y;
    if (dot < cosThresh) {
      if (corners.length === 0 || i - corners[corners.length - 1] >= 2) {
        corners.push(i);
      }
    }
  }

  if (corners.length === 0) {
    // Smooth closed loop: anchor at opposite indices so cubic fitting closes cleanly
    return [0, Math.floor(n / 2)];
  }
  if (corners.length === 1) {
    const opp = (corners[0] + Math.floor(n / 2)) % n;
    return [corners[0], opp].sort((a, b) => a - b);
  }
  return corners;
}

function chordParameterize(pts: readonly Point2D[]): number[] {
  const n = pts.length;
  if (n <= 1) return [0];
  const u = new Array<number>(n).fill(0);
  let total = 0;
  for (let i = 1; i < n; i += 1) {
    total += dist(pts[i - 1], pts[i]);
    u[i] = total;
  }
  if (total <= 1e-6) {
    for (let i = 0; i < n; i += 1) u[i] = i / (n - 1);
    return u;
  }
  for (let i = 0; i < n; i += 1) u[i] /= total;
  u[n - 1] = 1;
  return u;
}

function computeSpanEndpointTangents(pts: readonly Point2D[]): { tHat1: Point2D; tHat2: Point2D } {
  const n = pts.length;
  const p0 = pts[0];
  const pEnd = pts[n - 1];
  const chordDir = unitVec2(pEnd.x - p0.x, pEnd.y - p0.y) ?? { x: 1, y: 0 };

  let tHat1: Point2D | null = null;
  for (let i = 1; i < n; i += 1) {
    if (dist(p0, pts[i]) > 0.25) {
      tHat1 = unitVec2(pts[i].x - p0.x, pts[i].y - p0.y);
      break;
    }
  }
  let tHat2: Point2D | null = null;
  for (let i = n - 2; i >= 0; i -= 1) {
    if (dist(pEnd, pts[i]) > 0.25) {
      tHat2 = unitVec2(pts[i].x - pEnd.x, pts[i].y - pEnd.y);
      break;
    }
  }

  return {
    tHat1: tHat1 ?? chordDir,
    tHat2: tHat2 ?? { x: -chordDir.x, y: -chordDir.y },
  };
}

function fitSingleCubicLeastSquares(
  pts: readonly Point2D[],
  us: readonly number[],
): { p0: Point2D; p1: Point2D; p2: Point2D; p3: Point2D; maxErr: number; worstIdx: number } {
  const n = pts.length;
  const p0 = pts[0];
  const p3 = pts[n - 1];
  const chord = dist(p0, p3);
  const { tHat1, tHat2 } = computeSpanEndpointTangents(pts);

  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;

  for (let i = 0; i < n; i += 1) {
    const t = us[i];
    const mt = 1 - t;
    const b0 = mt * mt * mt;
    const b1 = 3 * mt * mt * t;
    const b2 = 3 * mt * t * t;
    const b3 = t * t * t;

    const a1x = tHat1.x * b1;
    const a1y = tHat1.y * b1;
    const a2x = tHat2.x * b2;
    const a2y = tHat2.y * b2;

    c00 += a1x * a1x + a1y * a1y;
    c01 += a1x * a2x + a1y * a2y;
    c11 += a2x * a2x + a2y * a2y;

    const baseX = p0.x * (b0 + b1) + p3.x * (b2 + b3);
    const baseY = p0.y * (b0 + b1) + p3.y * (b2 + b3);
    const rx = pts[i].x - baseX;
    const ry = pts[i].y - baseY;

    x0 += a1x * rx + a1y * ry;
    x1 += a2x * rx + a2y * ry;
  }

  const det = c00 * c11 - c01 * c01;
  let alpha1 = Math.abs(det) > 1e-8 ? (c11 * x0 - c01 * x1) / det : -1;
  let alpha2 = Math.abs(det) > 1e-8 ? (c00 * x1 - c01 * x0) / det : -1;

  const minAlpha = 1e-4 * chord;
  const maxAlpha = Math.max(4, chord * 1.45);
  if (
    !Number.isFinite(alpha1) ||
    !Number.isFinite(alpha2) ||
    alpha1 < minAlpha ||
    alpha2 < minAlpha ||
    alpha1 > maxAlpha ||
    alpha2 > maxAlpha
  ) {
    const safeAlpha = chord / 3;
    alpha1 = safeAlpha;
    alpha2 = safeAlpha;
  }

  const p1: Point2D = { x: p0.x + tHat1.x * alpha1, y: p0.y + tHat1.y * alpha1 };
  const p2: Point2D = { x: p3.x + tHat2.x * alpha2, y: p3.y + tHat2.y * alpha2 };

  let maxErr = 0;
  let worstIdx = Math.floor(n / 2);
  for (let i = 1; i < n - 1; i += 1) {
    const q = evalCubicPt(p0, p1, p2, p3, us[i]);
    const err = dist(pts[i], q);
    if (err > maxErr) {
      maxErr = err;
      worstIdx = i;
    }
  }

  return { p0, p1, p2, p3, maxErr, worstIdx };
}

function maxLineDeviation(pts: readonly Point2D[]): number {
  const n = pts.length;
  if (n <= 2) return 0;
  const a = pts[0];
  const b = pts[n - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  let worst = 0;
  for (let i = 1; i < n - 1; i += 1) {
    const p = pts[i];
    const t = lenSq > 1e-9 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1) : 0;
    const d = Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
    if (d > worst) worst = d;
  }
  return worst;
}

function fitSpanSynchronizedRecursive(
  slicesByMaster: Record<string, readonly Point2D[]>,
  masterIds: readonly string[],
  refMasterId: string,
  fitTolerance: number,
  depth: number,
  outByMaster: Record<string, SyncFittedSegment[]>,
): void {
  const refPts = slicesByMaster[refMasterId];
  const n = refPts.length;
  if (n < 2) return;

  // If ALL masters are straight within 0.15u, emit a compact `L` segment uniformly across all masters
  if (masterIds.every((id) => maxLineDeviation(slicesByMaster[id]) <= 0.15)) {
    for (const id of masterIds) {
      const s = slicesByMaster[id];
      outByMaster[id].push({ type: 'L', p0: s[0], p3: s[s.length - 1] });
    }
    return;
  }

  const us = chordParameterize(refPts);
  let worstErr = 0;
  let worstIdx = Math.floor(n / 2);
  const fitsByMaster: Record<string, ReturnType<typeof fitSingleCubicLeastSquares>> = {};

  for (const id of masterIds) {
    const fit = fitSingleCubicLeastSquares(slicesByMaster[id], us);
    fitsByMaster[id] = fit;
    if (fit.maxErr > worstErr) {
      worstErr = fit.maxErr;
      worstIdx = fit.worstIdx;
    }
  }

  if (worstErr <= fitTolerance || n <= 3 || depth >= 8) {
    for (const id of masterIds) {
      const f = fitsByMaster[id];
      outByMaster[id].push({
        type: 'C',
        p0: f.p0,
        p1: f.p1,
        p2: f.p2,
        p3: f.p3,
      });
    }
    return;
  }

  const split = clamp(worstIdx, 1, n - 2);
  const leftSlices: Record<string, readonly Point2D[]> = {};
  const rightSlices: Record<string, readonly Point2D[]> = {};
  for (const id of masterIds) {
    const s = slicesByMaster[id];
    leftSlices[id] = s.slice(0, split + 1);
    rightSlices[id] = s.slice(split);
  }

  fitSpanSynchronizedRecursive(leftSlices, masterIds, refMasterId, fitTolerance, depth + 1, outByMaster);
  fitSpanSynchronizedRecursive(rightSlices, masterIds, refMasterId, fitTolerance, depth + 1, outByMaster);
}

function syncSegmentsToEditableContour(
  segs: readonly SyncFittedSegment[],
  contourId: string,
  pathIndex: number,
): EditableContour {
  const nodes: EditableNode[] = segs.map((seg, i) => {
    const prevSeg = segs[(i - 1 + segs.length) % segs.length];
    const node: EditableNode = {
      id: `${contourId}_n${i}`,
      x: round2(seg.p0.x),
      y: round2(seg.p0.y),
      handleIn:
        prevSeg.type === 'C' && prevSeg.p2
          ? { x: round2(prevSeg.p2.x), y: round2(prevSeg.p2.y) }
          : null,
      handleOut:
        seg.type === 'C' && seg.p1
          ? { x: round2(seg.p1.x), y: round2(seg.p1.y) }
          : null,
      nodeType: 'corner',
    };
    node.nodeType = inferNodeType(node);
    return node;
  });

  return {
    id: contourId,
    pathIndex,
    subpathIndex: 0,
    closed: true,
    nodes,
  };
}

function syncSegmentsToSvgPath(segs: readonly SyncFittedSegment[]): string {
  if (segs.length === 0) return '';
  const parts: string[] = [`M ${round2(segs[0].p0.x)} ${round2(segs[0].p0.y)}`];
  for (const seg of segs) {
    if (seg.type === 'L') {
      parts.push(`L ${round2(seg.p3.x)} ${round2(seg.p3.y)}`);
    } else {
      const p1 = seg.p1 ?? seg.p0;
      const p2 = seg.p2 ?? seg.p3;
      parts.push(
        `C ${round2(p1.x)} ${round2(p1.y)} ${round2(p2.x)} ${round2(p2.y)} ${round2(seg.p3.x)} ${round2(seg.p3.y)}`,
      );
    }
  }
  parts.push('Z');
  return parts.join(' ');
}

export interface SynchronizedFittedRingsResult {
  pathStringsByMaster: Record<string, string[]>;
  contoursByMaster: Record<string, EditableContour[]>;
}

/**
 * Fits synchronized cubic Bézier contours across multiple masters whose rings have
 * identical 1-to-1 point correspondence (`ringsByMaster[m][r].length === ref[r].length`).
 * Guarantees 100% identical contour count, segment count, and `L`/`C` types across all masters.
 */
export function fitSynchronizedRingsToPathStrings(
  ringsByMaster: Record<string, Point2D[][]>,
  refMasterId: string,
  options?: { fitTolerance?: number; cornerAngleDeg?: number; closedSpine?: boolean },
): SynchronizedFittedRingsResult {
  const masterIds = Object.keys(ringsByMaster);
  const refRings = ringsByMaster[refMasterId] ?? [];
  const fitTol = clamp(options?.fitTolerance ?? 1.1, 0.35, 12);
  const cornerAngleDeg = options?.cornerAngleDeg ?? 36;

  const pathStringsByMaster: Record<string, string[]> = {};
  const contoursByMaster: Record<string, EditableContour[]> = {};
  for (const id of masterIds) {
    pathStringsByMaster[id] = [];
    contoursByMaster[id] = [];
  }

  for (let rIdx = 0; rIdx < refRings.length; rIdx += 1) {
    const refRing = refRings[rIdx];
    const n = refRing.length;
    if (n < 3) continue;

    // Verify exact ring length parity across all masters
    if (masterIds.some((id) => (ringsByMaster[id]?.[rIdx]?.length ?? 0) !== n)) {
      throw new Error(
        `Ring #${rIdx} point count mismatch across masters during synchronized spine fitting.`,
      );
    }

    const corners = detectRingCornerIndices(refRing, cornerAngleDeg);
    const outSegsByMaster: Record<string, SyncFittedSegment[]> = {};
    for (const id of masterIds) {
      outSegsByMaster[id] = [];
    }

    for (let c = 0; c < corners.length; c += 1) {
      const startIdx = corners[c];
      const endIdx = corners[(c + 1) % corners.length];
      const spanLen = endIdx > startIdx ? endIdx - startIdx : n - startIdx + endIdx;
      const slicesByMaster: Record<string, Point2D[]> = {};

      for (const id of masterIds) {
        const ring = ringsByMaster[id][rIdx];
        const slice: Point2D[] = [];
        for (let k = 0; k <= spanLen; k += 1) {
          slice.push(ring[(startIdx + k) % n]);
        }
        slicesByMaster[id] = slice;
      }

      fitSpanSynchronizedRecursive(
        slicesByMaster,
        masterIds,
        refMasterId,
        fitTol,
        0,
        outSegsByMaster,
      );
    }

    for (const id of masterIds) {
      const segs = outSegsByMaster[id];
      if (segs.length === 0) continue;
      pathStringsByMaster[id].push(syncSegmentsToSvgPath(segs));
      contoursByMaster[id].push(
        syncSegmentsToEditableContour(segs, `contour_sync_${id}_${rIdx}`, rIdx),
      );
    }
  }

  return { pathStringsByMaster, contoursByMaster };
}

/**
 * Expands a family of per-master `LiveSpineStroke` variants (sharing centerline structure
 * across weights/contrasts) into 100% topologically compatible normalized cubic SVG paths.
 */
export function expandLiveSpineMastersLocked(
  masterSpinesById: Record<string, LiveSpineStroke>,
  defaultMasterId: string,
  options?: { fitTolerance?: number; cornerAngleDeg?: number },
): SynchronizedFittedRingsResult {
  const masterIds = Object.keys(masterSpinesById);
  const defaultSpine = masterSpinesById[defaultMasterId];
  if (!defaultSpine || defaultSpine.nodes.length < 2) {
    const emptyPaths: Record<string, string[]> = {};
    const emptyContours: Record<string, EditableContour[]> = {};
    for (const id of masterIds) {
      emptyPaths[id] = [];
      emptyContours[id] = [];
    }
    return { pathStringsByMaster: emptyPaths, contoursByMaster: emptyContours };
  }

  // Use maximum half-width across all masters for shared centerline curvature sampling
  // so even the heaviest Black 900 master has silky-smooth outer curves.
  let maxHalfWidth = 24;
  for (const id of masterIds) {
    const hw = computeSpineMaxHalfWidth(masterSpinesById[id]);
    if (hw > maxHalfWidth) maxHalfWidth = hw;
  }

  const sharedSamples = sampleLiveSpine(defaultSpine, {
    maxFlatness: 0.35,
    maxSegmentLen: 16,
    maxTurnRad: 0.085,
    maxOffsetSagitta: 0.22,
    maxOuterChord: 14,
    maxHalfWidth,
    maxDepth: 8,
  });

  // Expand default master first to lock outer-rail choice & ring winding reversal booleans
  const defaultRingsRaw = expandLiveSpineToRings(defaultSpine, {
    topologyLock: true,
    precomputedSamples: sharedSamples,
  });

  let outerRailPreference: 'left' | 'right' | undefined;
  let ringReverseFlags: boolean[] = [];

  if (defaultSpine.closed && sharedSamples.length >= 2) {
    const tables = prepareProfileTables(defaultSpine);
    const leftTest: Point2D[] = [];
    const rightTest: Point2D[] = [];
    for (const s of sharedSamples) {
      const prof = evalPreparedProfile(tables, s.u);
      leftTest.push(
        computeOffsetPoint({ x: s.x, y: s.y }, { x: s.nx, y: s.ny }, prof.widthLeft, defaultSpine.mode, prof.angleDeg, prof.contrast),
      );
      rightTest.push(
        computeOffsetPoint({ x: s.x, y: s.y }, { x: -s.nx, y: -s.ny }, prof.widthRight, defaultSpine.mode, prof.angleDeg, prof.contrast),
      );
    }
    const areaL = polygonSignedArea(leftTest);
    const areaR = polygonSignedArea(rightTest);
    const leftIsOuter = Math.abs(areaL) >= Math.abs(areaR);
    outerRailPreference = leftIsOuter ? 'left' : 'right';
    const outerArea = leftIsOuter ? areaL : areaR;
    const innerArea = leftIsOuter ? areaR : areaL;
    ringReverseFlags = [outerArea < 0, innerArea > 0];
  } else if (defaultRingsRaw.length > 0) {
    // Open spine: defaultRingsRaw[0] is already CCW; lock reversal decision uniformly
    const unreversed = expandLiveSpineToRings(defaultSpine, {
      topologyLock: true,
      precomputedSamples: sharedSamples,
      ringReverseFlags: [false],
    });
    const rawArea = unreversed[0] ? polygonSignedArea(unreversed[0]) : 1;
    ringReverseFlags = [rawArea < 0];
  }

  const ringsByMaster: Record<string, Point2D[][]> = {};
  for (const id of masterIds) {
    ringsByMaster[id] = expandLiveSpineToRings(masterSpinesById[id], {
      topologyLock: true,
      precomputedSamples: sharedSamples,
      outerRailPreference,
      ringReverseFlags,
    });
  }

  return fitSynchronizedRingsToPathStrings(ringsByMaster, defaultMasterId, {
    fitTolerance: options?.fitTolerance ?? Math.min(clamp(defaultSpine.fitTolerance ?? 0.9, 0.45, 12), 1.15),
    cornerAngleDeg: options?.cornerAngleDeg ?? 36,
    closedSpine: defaultSpine.closed,
  });
}



