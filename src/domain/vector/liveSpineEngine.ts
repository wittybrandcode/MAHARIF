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
} from './liveSpine/liveSpineSampling';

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
): Point2D[] {
  if (radius < 0.75) return [];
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
}): Point2D[] {
  return buildParametricTerminalPoints({
    ...params,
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
        undefined,
        fastPreview,
      ),
  });
}

/**
 * Expands a `LiveSpineStroke` into closed boundary polygon ring(s):
 * - Open spine -> 1 CCW outer ring
 * - Closed spine -> CCW outer ring + CW inner counter ring (when non-degenerate)
 */
export function expandLiveSpineToRings(
  spine: LiveSpineStroke,
  options?: { fastPreview?: boolean },
): Point2D[][] {
  if (spine.nodes.length < 2) return [];
  const fastPreview = Boolean(options?.fastPreview);
  const maxHalfWidth = computeSpineMaxHalfWidth(spine);
  const samples = sampleLiveSpine(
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
                    undefined,
                    fastPreview,
                  )
                : samplePerpArc(
                    midCenter,
                    prevNL,
                    curNL,
                    midProf.widthLeft,
                    false,
                    undefined,
                    fastPreview,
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
                    undefined,
                    fastPreview,
                  )
                : samplePerpArc(
                    midCenter,
                    prevNR,
                    curNR,
                    midProf.widthRight,
                    true,
                    undefined,
                    fastPreview,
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
                undefined,
                fastPreview,
              )
            : samplePerpArc(center, nInL, nOutL, prof.widthLeft, false, undefined, fastPreview);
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
                undefined,
                fastPreview,
              )
            : samplePerpArc(center, nInR, nOutR, prof.widthRight, true, undefined, fastPreview);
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
                undefined,
                fastPreview,
              )
            : samplePerpArc(
                center,
                nInR,
                nOutR,
                Math.max(prof.widthLeft, prof.widthRight),
                true,
                undefined,
                fastPreview,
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
  });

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
): EditableContour[] {
  const rings = expandLiveSpineToRings(spine, { fastPreview: false });
  if (rings.length === 0) return [];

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


