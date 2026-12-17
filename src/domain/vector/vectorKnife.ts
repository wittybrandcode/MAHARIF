import type { EditableContour, EditableGlyphGraph, EditableNode, Point2D } from '../nodeToolEngine';
import {
  HANDLE_EPSILON,
  cloneNode,
  computeContourSignedArea,
  dist,
  evalCubic,
  lerp,
  reverseEditableContour,
  round2,
  splitCubicAt,
} from './vectorShapesAndPen';

function lineSegmentIntersection(
  a: Point2D,
  b: Point2D,
  p1: Point2D,
  p2: Point2D,
): { tSeg: number; tLine: number; point: Point2D } | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = p2.x - p1.x;
  const sy = p2.y - p1.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-8) return null;

  const qpx = p1.x - a.x;
  const qpy = p1.y - a.y;
  const tSeg = (qpx * sy - qpy * sx) / denom;
  const tLine = (qpx * ry - qpy * rx) / denom;

  if (tSeg < -1e-4 || tSeg > 1 + 1e-4 || tLine < -1e-4 || tLine > 1 + 1e-4) {
    return null;
  }
  const clampedSeg = Math.max(0, Math.min(1, tSeg));
  const clampedLine = Math.max(0, Math.min(1, tLine));
  return {
    tSeg: clampedSeg,
    tLine: clampedLine,
    point: {
      x: a.x + rx * clampedSeg,
      y: a.y + ry * clampedSeg,
    },
  };
}

function signedSideToLine(pt: Point2D, p1: Point2D, p2: Point2D): number {
  return (p2.x - p1.x) * (pt.y - p1.y) - (p2.y - p1.y) * (pt.x - p1.x);
}

function lineParamForPoint(pt: Point2D, p1: Point2D, p2: Point2D): number | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-8) return null;
  const t = ((pt.x - p1.x) * dx + (pt.y - p1.y) * dy) / len2;
  if (t < -1e-4 || t > 1 + 1e-4) return null;
  return Math.max(0, Math.min(1, t));
}

function findSegmentIntersectionsWithLine(
  a: EditableNode,
  b: EditableNode,
  p1: Point2D,
  p2: Point2D,
): Array<{ tSeg: number; tLine: number; point: Point2D }> {
  const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

  if (!hasOut && !hasIn) {
    const hit = lineSegmentIntersection(a, b, p1, p2);
    return hit ? [hit] : [];
  }

  const p0 = { x: a.x, y: a.y };
  const c1 = a.handleOut ?? p0;
  const p3 = { x: b.x, y: b.y };
  const c2 = b.handleIn ?? p3;

  const STEPS = 32;
  const hits: Array<{ tSeg: number; tLine: number; point: Point2D }> = [];

  for (let i = 0; i < STEPS; i += 1) {
    const t0 = i / STEPS;
    const t1 = (i + 1) / STEPS;
    const q0 = evalCubic(p0, c1, c2, p3, t0);
    const q1 = evalCubic(p0, c1, c2, p3, t1);
    const rough = lineSegmentIntersection(q0, q1, p1, p2);
    if (!rough) continue;

    // Refine root with bisection on signed distance to infinite line (p1, p2)
    let lo = t0;
    let hi = t1;
    let fLo = signedSideToLine(q0, p1, p2);
    for (let iter = 0; iter < 14; iter += 1) {
      const mid = (lo + hi) * 0.5;
      const fMid = signedSideToLine(evalCubic(p0, c1, c2, p3, mid), p1, p2);
      if (fLo * fMid <= 0) {
        hi = mid;
      } else {
        lo = mid;
        fLo = fMid;
      }
    }
    const tRefined = (lo + hi) * 0.5;
    const ptRefined = evalCubic(p0, c1, c2, p3, tRefined);
    const uLine = lineParamForPoint(ptRefined, p1, p2);
    if (uLine === null) continue;

    if (!hits.some((h) => Math.abs(h.tSeg - tRefined) < 0.004 || dist(h.point, ptRefined) < 0.35)) {
      hits.push({ tSeg: tRefined, tLine: uLine, point: ptRefined });
    }
  }

  return hits.sort((u, v) => u.tSeg - v.tSeg);
}

function sampleContourPolygon(contour: EditableContour): Point2D[] {
  const pts: Point2D[] = [];
  const n = contour.nodes.length;
  if (n === 0) return pts;
  const segCount = contour.closed ? n : n - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = contour.nodes[i];
    const b = contour.nodes[(i + 1) % n];
    pts.push({ x: a.x, y: a.y });
    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
    if (hasOut || hasIn) {
      const p0 = { x: a.x, y: a.y };
      const c1 = a.handleOut ?? p0;
      const p3 = { x: b.x, y: b.y };
      const c2 = b.handleIn ?? p3;
      for (let s = 1; s < 10; s += 1) {
        pts.push(evalCubic(p0, c1, c2, p3, s / 10));
      }
    }
  }
  return pts;
}

function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Returns exact intersection points between a cut line `(p1, p2)` and all contours
 * for live Knife tool UI feedback.
 */
export function findLineGraphIntersections(
  graph: EditableGlyphGraph,
  p1: Point2D,
  p2: Point2D,
): Point2D[] {
  if (dist(p1, p2) < 1) return [];
  const out: Point2D[] = [];
  for (const contour of graph.contours) {
    if (contour.layerMeta && (!contour.layerMeta.visible || contour.layerMeta.locked)) {
      continue;
    }
    const n = contour.nodes.length;
    if (n < 2) continue;
    const segCount = contour.closed ? n : n - 1;
    for (let i = 0; i < segCount; i += 1) {
      const hits = findSegmentIntersectionsWithLine(contour.nodes[i], contour.nodes[(i + 1) % n], p1, p2);
      for (const h of hits) {
        if (!out.some((prev) => dist(prev, h.point) < 0.75)) {
          out.push({ x: round2(h.point.x), y: round2(h.point.y) });
        }
      }
    }
  }
  return out;
}

interface IndexedCutPoint {
  nodeId: string;
  tLine: number;
  point: Point2D;
}

/**
 * Slices intersecting closed contours along cut segment `(p1, p2)` into valid
 * closed sub-contours (preserving cubic curves on un-cut edges and original winding role).
 * Also splits open contours cleanly into separate open segments.
 */
export function sliceGraphWithLine(
  graph: EditableGlyphGraph,
  p1: Point2D,
  p2: Point2D,
): {
  graph: EditableGlyphGraph;
  intersectionCount: number;
  splitContourCount: number;
} {
  if (
    !Number.isFinite(p1.x) ||
    !Number.isFinite(p1.y) ||
    !Number.isFinite(p2.x) ||
    !Number.isFinite(p2.y) ||
    dist(p1, p2) < 2
  ) {
    return { graph, intersectionCount: 0, splitContourCount: 0 };
  }

  let totalIntersections = 0;
  let splitContourCount = 0;
  let nextPathIdx = graph.contours.reduce((m, c) => Math.max(m, c.pathIndex), -1) + 1;
  const outContours: EditableContour[] = [];

  for (const contour of graph.contours) {
    if (contour.layerMeta && (!contour.layerMeta.visible || contour.layerMeta.locked)) {
      outContours.push(contour);
      continue;
    }
    const n = contour.nodes.length;
    if (n < 2) {
      outContours.push(contour);
      continue;
    }

    const segCount = contour.closed ? n : n - 1;
    const segHits: Array<Array<{ tSeg: number; tLine: number; point: Point2D }>> = [];
    let rawHitCount = 0;

    for (let i = 0; i < segCount; i += 1) {
      const hits = findSegmentIntersectionsWithLine(
        contour.nodes[i],
        contour.nodes[(i + 1) % n],
        p1,
        p2,
      );
      segHits.push(hits);
      rawHitCount += hits.length;
    }

    if (rawHitCount === 0 || (contour.closed && rawHitCount < 2)) {
      outContours.push(contour);
      continue;
    }

    // Build augmented node list with exact De Casteljau split points inserted
    const augNodes: EditableNode[] = [];
    const cutPoints: IndexedCutPoint[] = [];
    const origToAugIndex = new Map<number, number>();
    let splitCounter = 0;

    const recordCutPoint = (nodeId: string, tLine: number, pt: Point2D) => {
      const existing = cutPoints.find((cp) => cp.nodeId === nodeId || dist(cp.point, pt) < 0.75);
      if (!existing) {
        cutPoints.push({ nodeId, tLine, point: pt });
      }
    };

    for (let i = 0; i < n; i += 1) {
      const cloned = cloneNode(contour.nodes[i]);
      origToAugIndex.set(i, augNodes.length);
      augNodes.push(cloned);
    }

    // Build ordered expanded nodes by walking each original segment i -> (i+1)%n
    const expandedNodes: EditableNode[] = [];
    const nodeCache = augNodes.map((nd) => cloneNode(nd));

    for (let i = 0; i < segCount; i += 1) {
      const nextIdx = (i + 1) % n;
      const startNode = nodeCache[i];
      const endNode = nodeCache[nextIdx];
      const hits = segHits[i];

      if (i === 0) {
        expandedNodes.push(startNode);
      }

      if (hits.length > 0) {
        let curStart = expandedNodes[expandedNodes.length - 1];
        let segA: EditableNode = cloneNode(curStart);
        let segB: EditableNode = cloneNode(endNode);
        let prevT = 0;

        for (const hit of hits) {
          if (hit.tSeg <= 0.008) {
            recordCutPoint(curStart.id, hit.tLine, { x: curStart.x, y: curStart.y });
            continue;
          }
          if (hit.tSeg >= 0.992) {
            recordCutPoint(endNode.id, hit.tLine, { x: endNode.x, y: endNode.y });
            continue;
          }

          const remT = (hit.tSeg - prevT) / Math.max(1e-6, 1 - prevT);
          const hasOut = Boolean(segA.handleOut && dist(segA, segA.handleOut) > HANDLE_EPSILON);
          const hasIn = Boolean(segB.handleIn && dist(segB, segB.handleIn) > HANDLE_EPSILON);

          let inserted: EditableNode;
          if (!hasOut && !hasIn) {
            const pt = lerp(segA, segB, remT);
            inserted = {
              id: `${contour.id}_cut_${splitCounter++}`,
              x: round2(pt.x),
              y: round2(pt.y),
              handleIn: null,
              handleOut: null,
              nodeType: 'corner',
            };
          } else {
            const p0 = { x: segA.x, y: segA.y };
            const c1 = segA.handleOut ?? p0;
            const p3 = { x: segB.x, y: segB.y };
            const c2 = segB.handleIn ?? p3;
            const { left, right } = splitCubicAt(p0, c1, c2, p3, remT);

            curStart.handleOut = { x: round2(left[1].x), y: round2(left[1].y) };
            inserted = {
              id: `${contour.id}_cut_${splitCounter++}`,
              x: round2(left[3].x),
              y: round2(left[3].y),
              handleIn: { x: round2(left[2].x), y: round2(left[2].y) },
              handleOut: { x: round2(right[1].x), y: round2(right[1].y) },
              nodeType: 'corner',
            };
            endNode.handleIn = { x: round2(right[2].x), y: round2(right[2].y) };
            segA = {
              ...inserted,
              handleOut: { x: round2(right[1].x), y: round2(right[1].y) },
            };
            segB = {
              ...endNode,
              handleIn: { x: round2(right[2].x), y: round2(right[2].y) },
            };
          }

          expandedNodes.push(inserted);
          recordCutPoint(inserted.id, hit.tLine, { x: inserted.x, y: inserted.y });
          curStart = inserted;
          prevT = hit.tSeg;
        }
      }

      if (i < segCount - 1) {
        expandedNodes.push(endNode);
      } else if (!contour.closed) {
        expandedNodes.push(endNode);
      }
    }

    if (!contour.closed) {
      if (cutPoints.length === 0) {
        outContours.push(contour);
        continue;
      }
      const cutIdSet = new Set(cutPoints.map((c) => c.nodeId));
      const splitParts: EditableNode[][] = [];
      let currentPart: EditableNode[] = [];
      for (const nd of expandedNodes) {
        currentPart.push(cloneNode(nd));
        if (cutIdSet.has(nd.id) && currentPart.length >= 2) {
          splitParts.push(currentPart);
          currentPart = [cloneNode(nd, `${nd.id}_r`)];
        }
      }
      if (currentPart.length >= 2) {
        splitParts.push(currentPart);
      }
      if (splitParts.length <= 1) {
        outContours.push(contour);
        continue;
      }
      totalIntersections += cutPoints.length;
      splitContourCount += 1;
      splitParts.forEach((nodesPart, idx) => {
        nodesPart[0].handleIn = null;
        nodesPart[nodesPart.length - 1].handleOut = null;
        outContours.push({
          id: idx === 0 ? contour.id : `${contour.id}_k${idx}`,
          pathIndex: idx === 0 ? contour.pathIndex : nextPathIdx++,
          subpathIndex: 0,
          closed: false,
          nodes: nodesPart,
        });
      });
      continue;
    }

    // Closed contour splitting via interior chords sorted along cut line
    if (cutPoints.length < 2) {
      outContours.push(contour);
      continue;
    }

    cutPoints.sort((a, b) => a.tLine - b.tLine);
    const poly = sampleContourPolygon(contour);
    const origArea = computeContourSignedArea(contour);
    const activeLoops: EditableNode[][] = [expandedNodes];
    let cutsAppliedOnContour = 0;

    for (let k = 0; k < cutPoints.length - 1; k += 1) {
      const cpA = cutPoints[k];
      const cpB = cutPoints[k + 1];
      const mid = {
        x: (cpA.point.x + cpB.point.x) * 0.5,
        y: (cpA.point.y + cpB.point.y) * 0.5,
      };
      if (!pointInPolygon(mid, poly)) continue;

      const loopIdx = activeLoops.findIndex(
        (lp) => lp.some((nd) => nd.id === cpA.nodeId) && lp.some((nd) => nd.id === cpB.nodeId),
      );
      if (loopIdx === -1) continue;

      const loop = activeLoops[loopIdx];
      const idxA = loop.findIndex((nd) => nd.id === cpA.nodeId);
      const idxB = loop.findIndex((nd) => nd.id === cpB.nodeId);
      if (idxA === -1 || idxB === -1 || idxA === idxB) continue;

      // Walk forward around loop from idxA -> idxB
      const loop1: EditableNode[] = [];
      let p = idxA;
      while (true) {
        const src = loop[p];
        const copy = cloneNode(src);
        if (p === idxA) {
          copy.id = `${src.id}_a1_${cutsAppliedOnContour}`;
          copy.handleIn = null;
          copy.nodeType = 'corner';
        } else if (p === idxB) {
          copy.id = `${src.id}_b1_${cutsAppliedOnContour}`;
          copy.handleOut = null;
          copy.nodeType = 'corner';
        }
        loop1.push(copy);
        if (p === idxB) break;
        p = (p + 1) % loop.length;
      }

      // Walk forward around loop from idxB -> idxA
      const loop2: EditableNode[] = [];
      p = idxB;
      while (true) {
        const src = loop[p];
        const copy = cloneNode(src);
        if (p === idxB) {
          copy.id = `${src.id}_b2_${cutsAppliedOnContour}`;
          copy.handleIn = null;
          copy.nodeType = 'corner';
        } else if (p === idxA) {
          copy.id = `${src.id}_a2_${cutsAppliedOnContour}`;
          copy.handleOut = null;
          copy.nodeType = 'corner';
        }
        loop2.push(copy);
        if (p === idxA) break;
        p = (p + 1) % loop.length;
      }

      const hasCurve = (lp: EditableNode[]) =>
        lp.some((nd) => Boolean(nd.handleIn || nd.handleOut));
      const minLoop1 = hasCurve(loop1) ? 2 : 3;
      const minLoop2 = hasCurve(loop2) ? 2 : 3;
      if (loop1.length >= minLoop1 && loop2.length >= minLoop2) {
        activeLoops.splice(loopIdx, 1, loop1, loop2);
        cutsAppliedOnContour += 1;
      }
    }

    if (cutsAppliedOnContour === 0) {
      outContours.push(contour);
      continue;
    }

    totalIntersections += cutPoints.length;
    splitContourCount += 1;

    activeLoops.forEach((loopNodes, idx) => {
      let piece: EditableContour = {
        id: idx === 0 ? contour.id : `${contour.id}_slice_${idx}`,
        pathIndex: idx === 0 ? contour.pathIndex : nextPathIdx++,
        subpathIndex: 0,
        closed: true,
        nodes: loopNodes,
      };
      // Keep original contour winding sign (CCW vs CW)
      const area = computeContourSignedArea(piece);
      if (origArea > 0 && area < 0) piece = reverseEditableContour(piece);
      if (origArea < 0 && area > 0) piece = reverseEditableContour(piece);
      outContours.push(piece);
    });
  }

  if (splitContourCount === 0) {
    return { graph, intersectionCount: totalIntersections, splitContourCount: 0 };
  }

  return {
    graph: {
      contours: outContours,
      pathEntryCount: Math.max(graph.pathEntryCount, nextPathIdx),
    },
    intersectionCount: totalIntersections,
    splitContourCount,
  };
}
