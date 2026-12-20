import {
  HANDLE_EPSILON,
  cloneGraph,
  dist,
  lerpPt,
  roundCoord,
  type EditableContour,
  type EditableGlyphGraph,
  type EditableNode,
  type NodeType,
  type Point2D,
} from './nodeGraphCodec';
import { fitCubicAcrossSubchain } from './nodeSubchainFitter';

export function inferHandleTypePreserveZero(node: EditableNode): NodeType {
  if (!node.handleIn || !node.handleOut) return 'corner';
  const vxIn = node.x - node.handleIn.x;
  const vyIn = node.y - node.handleIn.y;
  const vxOut = node.handleOut.x - node.x;
  const vyOut = node.handleOut.y - node.y;
  const lenIn = Math.hypot(vxIn, vyIn);
  const lenOut = Math.hypot(vxOut, vyOut);
  if (lenIn < HANDLE_EPSILON || lenOut < HANDLE_EPSILON) return 'corner';
  const dot = (vxIn * vxOut + vyIn * vyOut) / (lenIn * lenOut);
  return dot >= 0.995 ? 'smooth' : 'corner';
}

/**
 * Deletes selected nodes cleanly. Any contour reduced below valid node count
 * (3 for closed, 2 for open) is removed if another valid contour remains;
 * single remaining closed contours retain at least 3 nodes to avoid zero-area collapse.
 */
export function deleteSelectedNodes(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
): { graph: EditableGlyphGraph; deletedCount: number } {
  if (selectedNodeIds.size === 0) return { graph, deletedCount: 0 };
  const next = cloneGraph(graph);
  let deletedCount = 0;

  const updatedContours: EditableContour[] = [];
  for (const contour of next.contours) {
    const remaining = contour.nodes.filter((n) => !selectedNodeIds.has(n.id));
    const removedHere = contour.nodes.length - remaining.length;
    if (removedHere === 0) {
      updatedContours.push(contour);
      continue;
    }

    const minRequired = contour.closed ? 3 : 2;
    if (remaining.length >= minRequired) {
      deletedCount += removedHere;
      updatedContours.push({ ...contour, nodes: remaining });
    } else if (next.contours.length > 1) {
      deletedCount += removedHere;
    } else {
      updatedContours.push(contour);
    }
  }

  return {
    graph: {
      ...next,
      contours: updatedContours,
    },
    deletedCount,
  };
}

/**
 * Inserts a new node along `(contourId, segmentIndex)` at parameter `t in (0, 1)`.
 * Uses exact De Casteljau subdivision on cubic curves so outline geometry stays unchanged.
 */
export function insertNodeOnSegment(
  graph: EditableGlyphGraph,
  contourId: string,
  segmentIndex: number,
  t = 0.5,
): { graph: EditableGlyphGraph; insertedNodeId: string | null } {
  const clampedT = Math.max(0.02, Math.min(0.98, t));
  const next = cloneGraph(graph);

  const contour = next.contours.find((c) => c.id === contourId);
  if (!contour || contour.nodes.length < 2) {
    return { graph, insertedNodeId: null };
  }

  const n = contour.nodes.length;
  const maxSeg = contour.closed ? n - 1 : n - 2;
  if (segmentIndex < 0 || segmentIndex > maxSeg) {
    return { graph, insertedNodeId: null };
  }

  const nextIdx = (segmentIndex + 1) % n;
  const a = contour.nodes[segmentIndex];
  const b = contour.nodes[nextIdx];

  const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
  const insertedNodeId = `c${contour.pathIndex}_${contour.subpathIndex}_n${segmentIndex + 1}`;

  if (!hasOut && !hasIn) {
    const mid = lerpPt(a, b, clampedT);
    const inserted: EditableNode = {
      id: insertedNodeId,
      x: roundCoord(mid.x),
      y: roundCoord(mid.y),
      handleIn: null,
      handleOut: null,
      nodeType: 'corner',
    };
    contour.nodes.splice(segmentIndex + 1, 0, inserted);
    contour.nodes.forEach((node, idx) => {
      node.id = `c${contour.pathIndex}_${contour.subpathIndex}_n${idx}`;
    });
    return { graph: next, insertedNodeId };
  }

  const p0: Point2D = { x: a.x, y: a.y };
  const p1: Point2D = a.handleOut ?? { x: a.x, y: a.y };
  const p2: Point2D = b.handleIn ?? { x: b.x, y: b.y };
  const p3: Point2D = { x: b.x, y: b.y };

  const q0 = lerpPt(p0, p1, clampedT);
  const q1 = lerpPt(p1, p2, clampedT);
  const q2 = lerpPt(p2, p3, clampedT);
  const r0 = lerpPt(q0, q1, clampedT);
  const r1 = lerpPt(q1, q2, clampedT);
  const s = lerpPt(r0, r1, clampedT);

  a.handleOut = { x: roundCoord(q0.x), y: roundCoord(q0.y) };
  b.handleIn = { x: roundCoord(q2.x), y: roundCoord(q2.y) };

  const inserted: EditableNode = {
    id: insertedNodeId,
    x: roundCoord(s.x),
    y: roundCoord(s.y),
    handleIn: { x: roundCoord(r0.x), y: roundCoord(r0.y) },
    handleOut: { x: roundCoord(r1.x), y: roundCoord(r1.y) },
    nodeType: 'smooth',
  };
  contour.nodes.splice(segmentIndex + 1, 0, inserted);
  contour.nodes.forEach((node, idx) => {
    node.id = `c${contour.pathIndex}_${contour.subpathIndex}_n${idx}`;
  });

  return { graph: next, insertedNodeId };
}


/**
 * Curve-preserving Smart Delete: removes selected nodes while refitting adjacent cubic
 * handles across each removed run so curved arches/bowls keep their approximate shape
 * instead of collapsing into flat polygonal chords.
 */
export function deleteSelectedNodesSmart(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
): { graph: EditableGlyphGraph; deletedCount: number } {
  if (selectedNodeIds.size === 0) return { graph, deletedCount: 0 };
  const next = cloneGraph(graph);
  let deletedCount = 0;

  const updatedContours: EditableContour[] = [];
  for (const contour of next.contours) {
    const nodes = contour.nodes;
    const count = nodes.length;
    const keepFlags = nodes.map((n) => !selectedNodeIds.has(n.id));
    const remainingCount = keepFlags.filter(Boolean).length;
    const removedHere = count - remainingCount;

    if (removedHere === 0) {
      updatedContours.push(contour);
      continue;
    }

    const minRequired = contour.closed ? 3 : 2;
    if (remainingCount < minRequired) {
      if (next.contours.length > 1) {
        deletedCount += removedHere;
        continue;
      }
      updatedContours.push(contour);
      continue;
    }

    if (contour.closed) {
      const firstKeptIdx = keepFlags.findIndex(Boolean);
      const orderedKeptIndices: number[] = [];
      for (let step = 0; step < count; step += 1) {
        const idx = (firstKeptIdx + step) % count;
        if (keepFlags[idx]) orderedKeptIndices.push(idx);
      }

      for (let k = 0; k < orderedKeptIndices.length; k += 1) {
        const startIdx = orderedKeptIndices[k];
        const endIdx = orderedKeptIndices[(k + 1) % orderedKeptIndices.length];
        const spanRemoved: EditableNode[] = [];
        let walk = (startIdx + 1) % count;
        while (walk !== endIdx) {
          spanRemoved.push(nodes[walk]);
          walk = (walk + 1) % count;
        }
        if (spanRemoved.length > 0) {
          const fitted = fitCubicAcrossSubchain(nodes[startIdx], spanRemoved, nodes[endIdx]);
          nodes[startIdx].handleOut = fitted.handleOut;
          nodes[endIdx].handleIn = fitted.handleIn;
          nodes[startIdx].nodeType = inferHandleTypePreserveZero(nodes[startIdx]);
          nodes[endIdx].nodeType = inferHandleTypePreserveZero(nodes[endIdx]);
        }
      }
    } else {
      const keptIndices = keepFlags
        .map((kept, idx) => (kept ? idx : -1))
        .filter((idx) => idx >= 0);

      for (let k = 0; k < keptIndices.length - 1; k += 1) {
        const startIdx = keptIndices[k];
        const endIdx = keptIndices[k + 1];
        if (endIdx - startIdx > 1) {
          const spanRemoved = nodes.slice(startIdx + 1, endIdx);
          const fitted = fitCubicAcrossSubchain(nodes[startIdx], spanRemoved, nodes[endIdx]);
          nodes[startIdx].handleOut = fitted.handleOut;
          nodes[endIdx].handleIn = fitted.handleIn;
          nodes[startIdx].nodeType = inferHandleTypePreserveZero(nodes[startIdx]);
          nodes[endIdx].nodeType = inferHandleTypePreserveZero(nodes[endIdx]);
        }
      }
      if (!keepFlags[0]) {
        const newStart = nodes[keptIndices[0]];
        newStart.handleIn = null;
        newStart.nodeType = inferHandleTypePreserveZero(newStart);
      }
      if (!keepFlags[count - 1]) {
        const newEnd = nodes[keptIndices[keptIndices.length - 1]];
        newEnd.handleOut = null;
        newEnd.nodeType = inferHandleTypePreserveZero(newEnd);
      }
    }

    const remaining = nodes.filter((_, idx) => keepFlags[idx]);
    deletedCount += removedHere;
    updatedContours.push({ ...contour, nodes: remaining });
  }

  return {
    graph: {
      ...next,
      contours: updatedContours,
    },
    deletedCount,
  };
}
