import type { EditableContour, EditableNode, Point2D } from '../../nodeToolEngine';
import type { ParsedSubpath, PathSegment } from '../../pathGeometry';
import { HANDLE_EPSILON, dist, inferNodeType, round2 } from '../vectorShapesAndPen';
import {
  AREA_EPSILON,
  type DirectedBoundaryEdge,
  type OrigSegmentSpec,
} from './booleanTypes';
import {
  computePolygonSignedArea,
  sampleContourPolyline,
  splitCubicAtRange,
} from './polygonPredicates';

function normalizeCwTurn(inAngle: number, outAngle: number): number {
  let diff = inAngle - outAngle;
  while (diff <= 1e-9) diff += 2 * Math.PI;
  while (diff > 2 * Math.PI + 1e-9) diff -= 2 * Math.PI;
  return diff;
}

export function extractSimpleClosedCycles(
  boundaryEdges: DirectedBoundaryEdge[],
  vertices: Point2D[],
): DirectedBoundaryEdge[][] {
  const outMap = new Map<number, DirectedBoundaryEdge[]>();
  for (const edge of boundaryEdges) {
    const list = outMap.get(edge.fromV) ?? [];
    list.push(edge);
    outMap.set(edge.fromV, list);
  }

  const sortedStarts = [...boundaryEdges].sort((a, b) => {
    const va = vertices[a.fromV];
    const vb = vertices[b.fromV];
    if (Math.abs(va.y - vb.y) > 1e-6) return va.y - vb.y;
    return va.x - vb.x;
  });

  const cycles: DirectedBoundaryEdge[][] = [];
  const maxStepBudget = Math.max(128, boundaryEdges.length * 4);

  for (const startEdge of sortedStarts) {
    if (startEdge.used) continue;

    startEdge.used = true;
    const walkEdges: DirectedBoundaryEdge[] = [startEdge];
    const vertexFirstIdx = new Map<number, number>([[startEdge.fromV, 0]]);
    let currV = startEdge.toV;
    let steps = 0;

    while (walkEdges.length > 0 && steps < maxStepBudget) {
      steps += 1;

      if (vertexFirstIdx.has(currV)) {
        const loopStart = vertexFirstIdx.get(currV)!;
        const loop = walkEdges.slice(loopStart);
        cycles.push(loop);

        for (let k = loopStart; k < walkEdges.length; k += 1) {
          vertexFirstIdx.delete(walkEdges[k].fromV);
        }
        walkEdges.length = loopStart;
        if (walkEdges.length === 0) break;

        vertexFirstIdx.set(walkEdges[walkEdges.length - 1].fromV, walkEdges.length - 1);
      }

      const prevEdge = walkEdges[walkEdges.length - 1];
      const prevFrom = vertices[prevEdge.fromV];
      const currPt = vertices[currV];
      const inAngle = Math.atan2(prevFrom.y - currPt.y, prevFrom.x - currPt.x);

      const candidates = outMap.get(currV);
      if (!candidates || candidates.length === 0) break;

      let bestEdge: DirectedBoundaryEdge | null = null;
      let bestTurn = Infinity;
      for (const cand of candidates) {
        if (cand.used) continue;
        const toPt = vertices[cand.toV];
        const outAngle = Math.atan2(toPt.y - currPt.y, toPt.x - currPt.x);
        const turn = normalizeCwTurn(inAngle, outAngle);
        if (turn < bestTurn) {
          bestTurn = turn;
          bestEdge = cand;
        }
      }

      if (!bestEdge) {
        const popped = walkEdges.pop();
        if (popped) {
          vertexFirstIdx.delete(popped.fromV);
        }
        if (walkEdges.length === 0) break;
        currV = walkEdges[walkEdges.length - 1].toV;
        continue;
      }

      bestEdge.used = true;
      vertexFirstIdx.set(bestEdge.fromV, walkEdges.length);
      walkEdges.push(bestEdge);
      currV = bestEdge.toV;
    }
  }

  return cycles;
}

export function reconstructContourFromCycle(
  cycleEdges: DirectedBoundaryEdge[],
  vertices: Point2D[],
  origSpecs: OrigSegmentSpec[],
  contourId: string,
  pathIndex: number,
  subpathIndex: number,
): EditableContour | null {
  if (cycleEdges.length < 3) return null;

  const isContiguousCurveLink = (
    prev: DirectedBoundaryEdge,
    curr: DirectedBoundaryEdge,
  ): boolean => {
    if (prev.origSegId !== curr.origSegId) return false;
    const spec = origSpecs[curr.origSegId];
    if (!spec?.isCurve || prev.reversed !== curr.reversed) return false;
    return prev.reversed
      ? Math.abs(prev.t0 - curr.t1) <= 1e-4
      : Math.abs(prev.t1 - curr.t0) <= 1e-4;
  };

  let rotateIdx = 0;
  for (let i = 0; i < cycleEdges.length; i += 1) {
    const prev = cycleEdges[(i - 1 + cycleEdges.length) % cycleEdges.length];
    const curr = cycleEdges[i];
    if (!isContiguousCurveLink(prev, curr)) {
      rotateIdx = i;
      break;
    }
  }

  const ordered =
    rotateIdx === 0
      ? cycleEdges
      : [...cycleEdges.slice(rotateIdx), ...cycleEdges.slice(0, rotateIdx)];

  interface ReconstructedSeg {
    startPt: Point2D;
    endPt: Point2D;
    handleOut: Point2D | null;
    handleIn: Point2D | null;
  }

  const segs: ReconstructedSeg[] = [];
  let i = 0;
  while (i < ordered.length) {
    const first = ordered[i];
    const spec = origSpecs[first.origSegId];
    if (spec?.isCurve) {
      let endIdx = i;
      let minT = Math.min(first.t0, first.t1);
      let maxT = Math.max(first.t0, first.t1);

      while (
        endIdx + 1 < ordered.length &&
        isContiguousCurveLink(ordered[endIdx], ordered[endIdx + 1])
      ) {
        endIdx += 1;
        const nxt = ordered[endIdx];
        minT = Math.min(minT, nxt.t0, nxt.t1);
        maxT = Math.max(maxT, nxt.t0, nxt.t1);
      }

      const last = ordered[endIdx];
      const startPt = vertices[first.fromV];
      const endPt = vertices[last.toV];

      if (maxT - minT > 1e-4 && dist(startPt, endPt) > 1e-4) {
        let [c0, c1, c2, c3] = splitCubicAtRange(
          spec.p0,
          spec.p1,
          spec.p2,
          spec.p3,
          minT,
          maxT,
        );
        if (first.reversed) {
          [c0, c1, c2, c3] = [c3, c2, c1, c0];
        }
        const dStartX = startPt.x - c0.x;
        const dStartY = startPt.y - c0.y;
        const dEndX = endPt.x - c3.x;
        const dEndY = endPt.y - c3.y;
        segs.push({
          startPt,
          endPt,
          handleOut: { x: round2(c1.x + dStartX), y: round2(c1.y + dStartY) },
          handleIn: { x: round2(c2.x + dEndX), y: round2(c2.y + dEndY) },
        });
      }
      i = endIdx + 1;
      continue;
    }

    const startPt = vertices[first.fromV];
    const endPt = vertices[first.toV];
    if (dist(startPt, endPt) > 1e-4) {
      segs.push({
        startPt,
        endPt,
        handleOut: null,
        handleIn: null,
      });
    }
    i += 1;
  }

  if (segs.length < 2) return null;

  const nodes: EditableNode[] = segs.map((seg, idx) => {
    const prevSeg = segs[(idx - 1 + segs.length) % segs.length];
    return {
      id: `${contourId}_n${idx}`,
      x: round2(seg.startPt.x),
      y: round2(seg.startPt.y),
      handleIn: prevSeg.handleIn,
      handleOut: seg.handleOut,
      nodeType: 'corner',
    };
  });

  const simplified = [...nodes];
  const minNodesAllowed = simplified.some((n) => n.handleIn || n.handleOut) ? 2 : 3;
  let changed = true;
  while (changed && simplified.length > minNodesAllowed) {
    changed = false;
    for (let idx = 0; idx < simplified.length; idx += 1) {
      if (simplified.length <= minNodesAllowed) break;
      const cur = simplified[idx];
      if (cur.handleIn || cur.handleOut) continue;
      const prev = simplified[(idx - 1 + simplified.length) % simplified.length];
      const next = simplified[(idx + 1) % simplified.length];
      if (prev.handleOut || next.handleIn) continue;

      const v1x = cur.x - prev.x;
      const v1y = cur.y - prev.y;
      const v2x = next.x - cur.x;
      const v2y = next.y - cur.y;
      const len1 = Math.hypot(v1x, v1y);
      const len2 = Math.hypot(v2x, v2y);
      if (len1 < 1e-4 || len2 < 1e-4) {
        simplified.splice(idx, 1);
        changed = true;
        break;
      }
      const dot = v1x * v2x + v1y * v2y;
      if (dot <= 0) continue;
      const cross = Math.abs(v1x * v2y - v1y * v2x);
      const span = Math.hypot(next.x - prev.x, next.y - prev.y);
      const perpDist = span > 1e-6 ? cross / span : 0;
      const sinAngle = cross / (len1 * len2);
      if (perpDist < 0.02 && sinAngle < 1e-3) {
        simplified.splice(idx, 1);
        changed = true;
        break;
      }
    }
  }

  const hasCurve = simplified.some((n) => n.handleIn || n.handleOut);
  if (simplified.length < (hasCurve ? 2 : 3)) return null;

  for (let idx = 0; idx < simplified.length; idx += 1) {
    const nd = simplified[idx];
    if (!Number.isFinite(nd.x) || !Number.isFinite(nd.y)) return null;
    if (nd.handleIn && (!Number.isFinite(nd.handleIn.x) || !Number.isFinite(nd.handleIn.y))) {
      nd.handleIn = null;
    }
    if (nd.handleOut && (!Number.isFinite(nd.handleOut.x) || !Number.isFinite(nd.handleOut.y))) {
      nd.handleOut = null;
    }
    nd.id = `${contourId}_n${idx}`;
    nd.nodeType = inferNodeType(nd);
  }

  const contour: EditableContour = {
    id: contourId,
    pathIndex,
    subpathIndex,
    closed: true,
    nodes: simplified,
  };

  const area = computePolygonSignedArea(sampleContourPolyline(contour, 0.25));
  return !Number.isFinite(area) || Math.abs(area) <= AREA_EPSILON ? null : contour;
}

export function editableContourToSubpath(contour: EditableContour): ParsedSubpath {
  const nodes = contour.nodes;
  if (nodes.length === 0) {
    return { startX: 0, startY: 0, segments: [], closed: false };
  }
  const segCount = contour.closed ? nodes.length : nodes.length - 1;
  const segments: PathSegment[] = [];
  for (let i = 0; i < segCount; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const isClosing = contour.closed && i === nodes.length - 1;
    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

    if (!hasOut && !hasIn) {
      if (!isClosing) {
        segments.push({ type: 'L', x: round2(b.x), y: round2(b.y) });
      }
    } else {
      const cp1 = a.handleOut ?? { x: a.x, y: a.y };
      const cp2 = b.handleIn ?? { x: b.x, y: b.y };
      segments.push({
        type: 'C',
        x1: round2(cp1.x),
        y1: round2(cp1.y),
        x2: round2(cp2.x),
        y2: round2(cp2.y),
        x: round2(b.x),
        y: round2(b.y),
      });
    }
  }
  return {
    startX: round2(nodes[0].x),
    startY: round2(nodes[0].y),
    segments,
    closed: contour.closed,
  };
}
