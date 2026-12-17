import {
  HANDLE_EPSILON,
  cloneGraph,
  dist,
  evalCubic,
  lerpPt,
  roundCoord,
  type EditableContour,
  type EditableGlyphGraph,
  type EditableNode,
  type EditableSegmentHit,
  type NodeType,
  type Point2D,
} from './nodeGraphCodec';

/**
 * Translates all selected on-curve nodes and their attached Bézier handles by `(dx, dy)`.
 */
export function moveSelectedNodes(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
  dx: number,
  dy: number,
): EditableGlyphGraph {
  if (
    selectedNodeIds.size === 0 ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    (dx === 0 && dy === 0)
  ) {
    return graph;
  }
  const next = cloneGraph(graph);
  for (const contour of next.contours) {
    for (const node of contour.nodes) {
      if (!selectedNodeIds.has(node.id)) continue;
      node.x = roundCoord(node.x + dx);
      node.y = roundCoord(node.y + dy);
      if (node.handleIn) {
        node.handleIn.x = roundCoord(node.handleIn.x + dx);
        node.handleIn.y = roundCoord(node.handleIn.y + dy);
      }
      if (node.handleOut) {
        node.handleOut.x = roundCoord(node.handleOut.x + dx);
        node.handleOut.y = roundCoord(node.handleOut.y + dy);
      }
    }
  }
  return next;
}

/**
 * Moves an off-curve Bézier handle (`in` or `out`). When `nodeType === 'smooth'` and
 * `breakSymmetry` is false, automatically keeps the opposite handle collinear while
 * preserving the opposite handle's length. Holding `Alt` (`breakSymmetry = true`)
 * converts the node to `'corner'` and moves only the dragged handle.
 */
export function moveNodeHandle(
  graph: EditableGlyphGraph,
  nodeId: string,
  which: 'in' | 'out',
  targetPos: Point2D,
  breakSymmetry = false,
): EditableGlyphGraph {
  if (!Number.isFinite(targetPos.x) || !Number.isFinite(targetPos.y)) return graph;
  const next = cloneGraph(graph);
  for (const contour of next.contours) {
    const node = contour.nodes.find((n) => n.id === nodeId);
    if (!node) continue;

    const nx = roundCoord(targetPos.x);
    const ny = roundCoord(targetPos.y);

    if (which === 'in') {
      node.handleIn = { x: nx, y: ny };
    } else {
      node.handleOut = { x: nx, y: ny };
    }

    if (breakSymmetry) {
      node.nodeType = 'corner';
      return next;
    }

    if (node.nodeType === 'smooth') {
      const opp = which === 'in' ? node.handleOut : node.handleIn;
      const vx = nx - node.x;
      const vy = ny - node.y;
      const len = Math.hypot(vx, vy);
      if (opp && len > 1e-3) {
        const oppLen = Math.hypot(opp.x - node.x, opp.y - node.y);
        if (oppLen > 1e-3) {
          const ux = -vx / len;
          const uy = -vy / len;
          const oppPt = {
            x: roundCoord(node.x + ux * oppLen),
            y: roundCoord(node.y + uy * oppLen),
          };
          if (which === 'in') {
            node.handleOut = oppPt;
          } else {
            node.handleIn = oppPt;
          }
        }
      }
    }

    return next;
  }
  return next;
}

/**
 * Converts selected nodes to `'smooth'` or `'corner'` (or toggles based on selection).
 * Converting sharp corners to `'smooth'` synthesizes or aligns collinear Bézier handles.
 */
export function convertSelectedNodesType(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
  targetType?: NodeType,
): EditableGlyphGraph {
  if (selectedNodeIds.size === 0) return graph;
  const next = cloneGraph(graph);

  const selectedNodes: EditableNode[] = [];
  for (const contour of next.contours) {
    for (const n of contour.nodes) {
      if (selectedNodeIds.has(n.id)) selectedNodes.push(n);
    }
  }
  if (selectedNodes.length === 0) return graph;

  const resolvedType: NodeType =
    targetType ?? (selectedNodes.every((n) => n.nodeType === 'smooth') ? 'corner' : 'smooth');

  for (const contour of next.contours) {
    const count = contour.nodes.length;
    for (let i = 0; i < count; i += 1) {
      const node = contour.nodes[i];
      if (!selectedNodeIds.has(node.id)) continue;

      if (resolvedType === 'corner') {
        node.nodeType = 'corner';
        continue;
      }

      node.nodeType = 'smooth';
      const prev =
        i > 0
          ? contour.nodes[i - 1]
          : contour.closed
            ? contour.nodes[count - 1]
            : null;
      const nextNode =
        i < count - 1
          ? contour.nodes[i + 1]
          : contour.closed
            ? contour.nodes[0]
            : null;

      const hasIn = Boolean(node.handleIn && dist(node, node.handleIn) > HANDLE_EPSILON);
      const hasOut = Boolean(node.handleOut && dist(node, node.handleOut) > HANDLE_EPSILON);

      if (hasIn && hasOut && node.handleIn && node.handleOut) {
        const lenIn = dist(node, node.handleIn);
        const lenOut = dist(node, node.handleOut);
        const dx = node.handleOut.x - node.handleIn.x;
        const dy = node.handleOut.y - node.handleIn.y;
        const span = Math.hypot(dx, dy);
        if (span > 1e-3) {
          const ux = dx / span;
          const uy = dy / span;
          node.handleOut = {
            x: roundCoord(node.x + ux * lenOut),
            y: roundCoord(node.y + uy * lenOut),
          };
          node.handleIn = {
            x: roundCoord(node.x - ux * lenIn),
            y: roundCoord(node.y - uy * lenIn),
          };
          continue;
        }
      }

      if (hasOut && node.handleOut && !hasIn) {
        const vx = node.handleOut.x - node.x;
        const vy = node.handleOut.y - node.y;
        node.handleIn = {
          x: roundCoord(node.x - vx),
          y: roundCoord(node.y - vy),
        };
        continue;
      }

      if (hasIn && node.handleIn && !hasOut) {
        const vx = node.handleIn.x - node.x;
        const vy = node.handleIn.y - node.y;
        node.handleOut = {
          x: roundCoord(node.x - vx),
          y: roundCoord(node.y - vy),
        };
        continue;
      }

      // Neither handle exists: synthesize tangent along chord (next - prev)
      if (prev && nextNode) {
        const dx = nextNode.x - prev.x;
        const dy = nextNode.y - prev.y;
        const chord = Math.hypot(dx, dy);
        if (chord > 1e-3) {
          const ux = dx / chord;
          const uy = dy / chord;
          const lenIn = Math.max(12, dist(prev, node) / 3);
          const lenOut = Math.max(12, dist(node, nextNode) / 3);
          node.handleIn = {
            x: roundCoord(node.x - ux * lenIn),
            y: roundCoord(node.y - uy * lenIn),
          };
          node.handleOut = {
            x: roundCoord(node.x + ux * lenOut),
            y: roundCoord(node.y + uy * lenOut),
          };
        }
      }
    }
  }

  return next;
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
      // Drop degenerate contour when other contours remain
    } else {
      // Keep original contour intact to prevent wiping the sole outline completely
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

  // De Casteljau cubic split at clampedT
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
 * Aligns selected nodes (`>= 2`) horizontally (`axis = 'y'`, same Y)
 * or vertically (`axis = 'x'`, same X), shifting attached handles consistently.
 */
export function alignSelectedNodes(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
  axis: 'x' | 'y',
): EditableGlyphGraph {
  if (selectedNodeIds.size < 2) return graph;
  const next = cloneGraph(graph);
  const targets: EditableNode[] = [];
  for (const contour of next.contours) {
    for (const node of contour.nodes) {
      if (selectedNodeIds.has(node.id)) targets.push(node);
    }
  }
  if (targets.length < 2) return graph;

  const avg = roundCoord(
    targets.reduce((acc, n) => acc + (axis === 'x' ? n.x : n.y), 0) / targets.length,
  );

  for (const node of targets) {
    if (axis === 'x') {
      const dx = avg - node.x;
      node.x = avg;
      if (node.handleIn) node.handleIn.x = roundCoord(node.handleIn.x + dx);
      if (node.handleOut) node.handleOut.x = roundCoord(node.handleOut.x + dx);
    } else {
      const dy = avg - node.y;
      node.y = avg;
      if (node.handleIn) node.handleIn.y = roundCoord(node.handleIn.y + dy);
      if (node.handleOut) node.handleOut.y = roundCoord(node.handleOut.y + dy);
    }
  }

  return next;
}

/**
 * Evenly distributes `>= 3` selected nodes along `'x'`, `'y'`, or the dominant bounding span
 * (`'auto'`), keeping endpoints fixed and shifting attached Bézier handles cleanly.
 */
export function distributeSelectedNodes(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
  axis: 'auto' | 'x' | 'y' = 'auto',
): EditableGlyphGraph {
  if (selectedNodeIds.size < 3) return graph;
  const next = cloneGraph(graph);
  const targets: EditableNode[] = [];
  for (const contour of next.contours) {
    for (const node of contour.nodes) {
      if (selectedNodeIds.has(node.id)) targets.push(node);
    }
  }
  if (targets.length < 3) return graph;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const node of targets) {
    if (node.x < minX) minX = node.x;
    if (node.x > maxX) maxX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.y > maxY) maxY = node.y;
  }

  const resolvedAxis: 'x' | 'y' =
    axis === 'auto' ? (maxX - minX >= maxY - minY ? 'x' : 'y') : axis;

  targets.sort((a, b) => (resolvedAxis === 'x' ? a.x - b.x : a.y - b.y));
  const startVal = resolvedAxis === 'x' ? targets[0].x : targets[0].y;
  const endVal =
    resolvedAxis === 'x' ? targets[targets.length - 1].x : targets[targets.length - 1].y;
  const span = endVal - startVal;
  if (Math.abs(span) < 1e-6) return graph;

  const step = span / (targets.length - 1);
  for (let i = 1; i < targets.length - 1; i += 1) {
    const node = targets[i];
    const desired = roundCoord(startVal + i * step);
    if (resolvedAxis === 'x') {
      const dx = desired - node.x;
      node.x = desired;
      if (node.handleIn) node.handleIn.x = roundCoord(node.handleIn.x + dx);
      if (node.handleOut) node.handleOut.x = roundCoord(node.handleOut.x + dx);
    } else {
      const dy = desired - node.y;
      node.y = desired;
      if (node.handleIn) node.handleIn.y = roundCoord(node.handleIn.y + dy);
      if (node.handleOut) node.handleOut.y = roundCoord(node.handleOut.y + dy);
    }
  }

  return next;
}

/**
 * Finds the nearest contour segment to `point` within `maxDistFontUnits`.
 */
export function findClosestSegmentHit(
  graph: EditableGlyphGraph,
  point: Point2D,
  maxDistFontUnits: number,
): EditableSegmentHit | null {
  let best: EditableSegmentHit | null = null;
  let bestDist = maxDistFontUnits;

  for (const contour of graph.contours) {
    if (contour.layerMeta && (!contour.layerMeta.visible || contour.layerMeta.locked)) {
      continue;
    }
    const n = contour.nodes.length;
    if (n < 2) continue;
    const segCount = contour.closed ? n : n - 1;

    for (let i = 0; i < segCount; i += 1) {
      const a = contour.nodes[i];
      const b = contour.nodes[(i + 1) % n];
      const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
      const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

      if (!hasOut && !hasIn) {
        const vx = b.x - a.x;
        const vy = b.y - a.y;
        const len2 = vx * vx + vy * vy;
        const t =
          len2 > 1e-6
            ? Math.max(0.02, Math.min(0.98, ((point.x - a.x) * vx + (point.y - a.y) * vy) / len2))
            : 0.5;
        const proj = { x: a.x + vx * t, y: a.y + vy * t };
        const d = dist(point, proj);
        if (d <= bestDist) {
          bestDist = d;
          best = { contourId: contour.id, segmentIndex: i, t, point: proj, distance: d };
        }
      } else {
        const p0 = { x: a.x, y: a.y };
        const p1 = a.handleOut ?? p0;
        const p3 = { x: b.x, y: b.y };
        const p2 = b.handleIn ?? p3;

        const SAMPLES = 24;
        let localBestT = 0.5;
        let localBestD = Infinity;
        let localBestPt = p0;

        for (let s = 1; s < SAMPLES; s += 1) {
          const t = s / SAMPLES;
          const pt = evalCubic(p0, p1, p2, p3, t);
          const d = dist(point, pt);
          if (d < localBestD) {
            localBestD = d;
            localBestT = t;
            localBestPt = pt;
          }
        }

        // Refine around localBestT
        const span = 1 / SAMPLES;
        for (let r = -4; r <= 4; r += 1) {
          const t = Math.max(0.02, Math.min(0.98, localBestT + (r / 4) * span));
          const pt = evalCubic(p0, p1, p2, p3, t);
          const d = dist(point, pt);
          if (d < localBestD) {
            localBestD = d;
            localBestT = t;
            localBestPt = pt;
          }
        }

        if (localBestD <= bestDist) {
          bestDist = localBestD;
          best = {
            contourId: contour.id,
            segmentIndex: i,
            t: localBestT,
            point: localBestPt,
            distance: localBestD,
          };
        }
      }
    }
  }

  return best;
}

/**
 * Returns all node IDs contained within `[minX..maxX, minY..maxY]`.
 */
export function selectNodesInMarquee(
  graph: EditableGlyphGraph,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const ids: string[] = [];

  for (const contour of graph.contours) {
    if (contour.layerMeta && (!contour.layerMeta.visible || contour.layerMeta.locked)) {
      continue;
    }
    for (const node of contour.nodes) {
      if (node.x >= minX && node.x <= maxX && node.y >= minY && node.y <= maxY) {
        ids.push(node.id);
      }
    }
  }
  return ids;
}

/**
 * Constrains `target` relative to `origin` to multiples of `stepDeg` (default 45°),
 * preserving vector length.
 */
export function constrainAngleStep(
  origin: Point2D,
  target: Point2D,
  stepDeg = 45,
): Point2D {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6 || !Number.isFinite(stepDeg) || stepDeg <= 0) {
    return { x: roundCoord(origin.x), y: roundCoord(origin.y) };
  }
  const stepRad = (stepDeg * Math.PI) / 180;
  const snappedAngle = Math.round(Math.atan2(dy, dx) / stepRad) * stepRad;
  return {
    x: roundCoord(origin.x + Math.cos(snappedAngle) * len),
    y: roundCoord(origin.y + Math.sin(snappedAngle) * len),
  };
}

/**
 * Projects `target` along a tangent vector through `origin` (preserving sign or clamping
 * onto forward direction when `allowReverse = false`).
 */
export function constrainPointToTangent(
  origin: Point2D,
  target: Point2D,
  tangentVec: Point2D,
  allowReverse = false,
): Point2D {
  const tLen = Math.hypot(tangentVec.x, tangentVec.y);
  if (tLen < 1e-6) return { x: roundCoord(target.x), y: roundCoord(target.y) };
  const ux = tangentVec.x / tLen;
  const uy = tangentVec.y / tLen;
  const rawProj = (target.x - origin.x) * ux + (target.y - origin.y) * uy;
  const proj = allowReverse ? rawProj : Math.max(0, rawProj);
  return {
    x: roundCoord(origin.x + ux * proj),
    y: roundCoord(origin.y + uy * proj),
  };
}

/**
 * Finds the unit outgoing tangent direction of an adjacent straight segment for `nodeId`
 * (when dragging handle `'out'` or `'in'`), enabling Tangent Lock onto neighboring straight lines.
 */
export function findAdjacentStraightTangent(
  contour: EditableContour,
  nodeId: string,
  which: 'in' | 'out',
): Point2D | null {
  const n = contour.nodes.length;
  if (n < 2) return null;
  const idx = contour.nodes.findIndex((node) => node.id === nodeId);
  if (idx < 0) return null;
  const node = contour.nodes[idx];

  // Dragging handleOut checks incoming segment (prev -> node) if it's straight;
  // Dragging handleIn checks outgoing segment (node -> next) if it's straight.
  if (which === 'out') {
    const prevIdx = idx > 0 ? idx - 1 : contour.closed ? n - 1 : -1;
    if (prevIdx < 0) return null;
    const prev = contour.nodes[prevIdx];
    const hasOut = Boolean(prev.handleOut && dist(prev, prev.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(node.handleIn && dist(node, node.handleIn) > HANDLE_EPSILON);
    if (hasOut || hasIn) return null;
    const dx = node.x - prev.x;
    const dy = node.y - prev.y;
    const len = Math.hypot(dx, dy);
    return len > 1e-3 ? { x: dx / len, y: dy / len } : null;
  }

  const nextIdx = idx < n - 1 ? idx + 1 : contour.closed ? 0 : -1;
  if (nextIdx < 0) return null;
  const next = contour.nodes[nextIdx];
  const hasOut = Boolean(node.handleOut && dist(node, node.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(next.handleIn && dist(next, next.handleIn) > HANDLE_EPSILON);
  if (hasOut || hasIn) return null;
  const dx = node.x - next.x;
  const dy = node.y - next.y;
  const len = Math.hypot(dx, dy);
  return len > 1e-3 ? { x: dx / len, y: dy / len } : null;
}

/**
 * Resolves handle target with `Shift` 45° angle lock OR automatic Tangent Lock onto an adjacent
 * straight segment when within ~8° of its extension.
 */
export function constrainHandleDragTarget(
  graph: EditableGlyphGraph,
  nodeId: string,
  which: 'in' | 'out',
  targetPos: Point2D,
): Point2D {
  for (const contour of graph.contours) {
    const node = contour.nodes.find((n) => n.id === nodeId);
    if (!node) continue;
    const adjTangent = findAdjacentStraightTangent(contour, nodeId, which);
    if (adjTangent) {
      const dx = targetPos.x - node.x;
      const dy = targetPos.y - node.y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-3) {
        const dot = (dx * adjTangent.x + dy * adjTangent.y) / len;
        if (dot >= 0.99) {
          return constrainPointToTangent(node, targetPos, adjTangent, false);
        }
      }
    }
    return constrainAngleStep(node, targetPos, 45);
  }
  return targetPos;
}

function inferHandleTypePreserveZero(node: EditableNode): NodeType {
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
 * Directly pulls cubic segment `(contourId, segmentIndex)` at curve parameter `t in [0.05..0.95]`
 * by `(deltaX, deltaY)` using Bernstein basis weighting. Straight line segments automatically
 * promote to balanced cubic handles when pulled. Setting `lockDirections = true` (`Shift`)
 * preserves current handle tangent angles and scales lengths along their tangents only.
 */
export function adjustCubicSegmentCurve(
  graph: EditableGlyphGraph,
  contourId: string,
  segmentIndex: number,
  t: number,
  deltaX: number,
  deltaY: number,
  lockDirections = false,
): EditableGlyphGraph {
  if (
    !Number.isFinite(t) ||
    !Number.isFinite(deltaX) ||
    !Number.isFinite(deltaY) ||
    (deltaX === 0 && deltaY === 0)
  ) {
    return graph;
  }
  const next = cloneGraph(graph);
  const contour = next.contours.find((c) => c.id === contourId);
  if (!contour || contour.nodes.length < 2) return graph;

  const n = contour.nodes.length;
  const maxSeg = contour.closed ? n - 1 : n - 2;
  if (segmentIndex < 0 || segmentIndex > maxSeg) return graph;

  const a = contour.nodes[segmentIndex];
  const b = contour.nodes[(segmentIndex + 1) % n];
  const clampedT = Math.max(0.05, Math.min(0.95, t));
  const mt = 1 - clampedT;

  const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

  let p1: Point2D = hasOut && a.handleOut ? { ...a.handleOut } : lerpPt(a, b, 1 / 3);
  let p2: Point2D = hasIn && b.handleIn ? { ...b.handleIn } : lerpPt(a, b, 2 / 3);

  const b1 = 3 * mt * mt * clampedT;
  const b2 = 3 * mt * clampedT * clampedT;

  if (lockDirections && (hasOut || hasIn)) {
    const v1x = p1.x - a.x;
    const v1y = p1.y - a.y;
    const l1 = Math.hypot(v1x, v1y);
    const v2x = p2.x - b.x;
    const v2y = p2.y - b.y;
    const l2 = Math.hypot(v2x, v2y);

    if (l1 > HANDLE_EPSILON && l2 > HANDLE_EPSILON) {
      const u1x = v1x / l1;
      const u1y = v1y / l1;
      const u2x = v2x / l2;
      const u2y = v2y / l2;

      const cross = u1x * u2y - u1y * u2x;
      let s1 = 0;
      let s2 = 0;

      if (Math.abs(cross) > 0.05) {
        s1 = (deltaX * u2y - deltaY * u2x) / (b1 * cross);
        s2 = (u1x * deltaY - u1y * deltaX) / (b2 * cross);
      } else {
        const denom = b1 * mt + b2 * clampedT;
        const proj1 = deltaX * u1x + deltaY * u1y;
        const proj2 = deltaX * u2x + deltaY * u2y;
        s1 = (proj1 * mt) / denom;
        s2 = (proj2 * clampedT) / denom;
      }

      const maxHandleLen = Math.max(l1, l2, dist(a, b) * 4, 2000);
      const safeS1 = Number.isFinite(s1) ? s1 : 0;
      const safeS2 = Number.isFinite(s2) ? s2 : 0;
      const nextLen1 = Math.max(HANDLE_EPSILON * 2, Math.min(maxHandleLen, l1 + safeS1));
      const nextLen2 = Math.max(HANDLE_EPSILON * 2, Math.min(maxHandleLen, l2 + safeS2));
      p1 = { x: a.x + u1x * nextLen1, y: a.y + u1y * nextLen1 };
      p2 = { x: b.x + u2x * nextLen2, y: b.y + u2y * nextLen2 };

      a.handleOut = { x: roundCoord(p1.x), y: roundCoord(p1.y) };
      b.handleIn = { x: roundCoord(p2.x), y: roundCoord(p2.y) };
      a.nodeType = inferHandleTypePreserveZero(a);
      b.nodeType = inferHandleTypePreserveZero(b);
      return next;
    }
  }

  // Standard Bernstein direct drag: shift P1 proportional to (1 - t) and P2 proportional to t
  const denom = Math.max(1e-6, b1 * mt + b2 * clampedT);
  const k1 = mt / denom;
  const k2 = clampedT / denom;

  a.handleOut = {
    x: roundCoord(p1.x + k1 * deltaX),
    y: roundCoord(p1.y + k1 * deltaY),
  };
  b.handleIn = {
    x: roundCoord(p2.x + k2 * deltaX),
    y: roundCoord(p2.y + k2 * deltaY),
  };
  a.nodeType = inferHandleTypePreserveZero(a);
  b.nodeType = inferHandleTypePreserveZero(b);

  return next;
}

function sampleSubchainPoints(chain: EditableNode[], samplesPerSeg = 12): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < chain.length - 1; i += 1) {
    const a = chain[i];
    const b = chain[i + 1];
    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
    const p0: Point2D = { x: a.x, y: a.y };
    const p1: Point2D = hasOut && a.handleOut ? a.handleOut : lerpPt(a, b, 1 / 3);
    const p2: Point2D = hasIn && b.handleIn ? b.handleIn : lerpPt(a, b, 2 / 3);
    const p3: Point2D = { x: b.x, y: b.y };

    const startStep = i === 0 ? 0 : 1;
    for (let s = startStep; s <= samplesPerSeg; s += 1) {
      pts.push(evalCubic(p0, p1, p2, p3, s / samplesPerSeg));
    }
  }
  return pts;
}

function fitCubicAcrossSubchain(startNode: EditableNode, removedNodes: EditableNode[], endNode: EditableNode): {
  handleOut: Point2D | null;
  handleIn: Point2D | null;
} {
  const chain = [startNode, ...removedNodes, endNode];
  let anyCurve = false;
  for (let i = 0; i < chain.length - 1; i += 1) {
    const a = chain[i];
    const b = chain[i + 1];
    if (
      (a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON) ||
      (b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON)
    ) {
      anyCurve = true;
      break;
    }
  }
  if (!anyCurve) {
    return { handleOut: null, handleIn: null };
  }

  const samples = sampleSubchainPoints(chain, 12);
  if (samples.length < 3) {
    return { handleOut: startNode.handleOut, handleIn: endNode.handleIn };
  }

  const arcLen: number[] = [0];
  for (let i = 1; i < samples.length; i += 1) {
    arcLen.push(arcLen[i - 1] + dist(samples[i - 1], samples[i]));
  }
  const totalLen = arcLen[arcLen.length - 1];
  if (totalLen < 1e-3) {
    return { handleOut: startNode.handleOut, handleIn: endNode.handleIn };
  }
  const u = arcLen.map((l) => l / totalLen);

  const p0: Point2D = { x: startNode.x, y: startNode.y };
  const p3: Point2D = { x: endNode.x, y: endNode.y };

  // Resolve unit tangents from surviving handles or first/last sample chords
  const resolveStartTangent = (): Point2D => {
    if (startNode.handleOut && dist(startNode, startNode.handleOut) > HANDLE_EPSILON) {
      const l = dist(startNode, startNode.handleOut);
      return { x: (startNode.handleOut.x - startNode.x) / l, y: (startNode.handleOut.y - startNode.y) / l };
    }
    if (startNode.nodeType === 'smooth' && startNode.handleIn && dist(startNode, startNode.handleIn) > HANDLE_EPSILON) {
      const l = dist(startNode, startNode.handleIn);
      return { x: (startNode.x - startNode.handleIn.x) / l, y: (startNode.y - startNode.handleIn.y) / l };
    }
    const q = samples[1];
    const l = Math.max(1e-6, dist(p0, q));
    return { x: (q.x - p0.x) / l, y: (q.y - p0.y) / l };
  };

  const resolveEndTangent = (): Point2D => {
    if (endNode.handleIn && dist(endNode, endNode.handleIn) > HANDLE_EPSILON) {
      const l = dist(endNode, endNode.handleIn);
      return { x: (endNode.handleIn.x - endNode.x) / l, y: (endNode.handleIn.y - endNode.y) / l };
    }
    if (endNode.nodeType === 'smooth' && endNode.handleOut && dist(endNode, endNode.handleOut) > HANDLE_EPSILON) {
      const l = dist(endNode, endNode.handleOut);
      return { x: (endNode.x - endNode.handleOut.x) / l, y: (endNode.y - endNode.handleOut.y) / l };
    }
    const q = samples[samples.length - 2];
    const l = Math.max(1e-6, dist(p3, q));
    return { x: (q.x - p3.x) / l, y: (q.y - p3.y) / l };
  };

  const t1 = resolveStartTangent();
  const t2 = resolveEndTangent();

  const solveAlphas = (paramsU: number[]): { alpha1: number; alpha2: number } => {
    let c00 = 0;
    let c01 = 0;
    let c11 = 0;
    let x0 = 0;
    let x1 = 0;

    for (let i = 1; i < samples.length - 1; i += 1) {
      const ui = paramsU[i];
      const mt = 1 - ui;
      const b0 = mt * mt * mt;
      const b1 = 3 * mt * mt * ui;
      const b2 = 3 * mt * ui * ui;
      const b3 = ui * ui * ui;

      const a1x = b1 * t1.x;
      const a1y = b1 * t1.y;
      const a2x = b2 * t2.x;
      const a2y = b2 * t2.y;

      const baseX = (b0 + b1) * p0.x + (b2 + b3) * p3.x;
      const baseY = (b0 + b1) * p0.y + (b2 + b3) * p3.y;
      const rx = samples[i].x - baseX;
      const ry = samples[i].y - baseY;

      c00 += a1x * a1x + a1y * a1y;
      c01 += a1x * a2x + a1y * a2y;
      c11 += a2x * a2x + a2y * a2y;
      x0 += rx * a1x + ry * a1y;
      x1 += rx * a2x + ry * a2y;
    }

    const det = c00 * c11 - c01 * c01;
    const fallbackLen = Math.max(HANDLE_EPSILON * 2, dist(p0, p3) / 3);
    let a1 = fallbackLen;
    let a2 = fallbackLen;

    if (Math.abs(det) > 1e-6) {
      a1 = (x0 * c11 - x1 * c01) / det;
      a2 = (c00 * x1 - c01 * x0) / det;
    }

    const maxReasonable = Math.max(totalLen * 1.5, dist(p0, p3) * 2.5, 50);
    if (!Number.isFinite(a1) || a1 <= HANDLE_EPSILON || a1 > maxReasonable) {
      a1 = fallbackLen;
    }
    if (!Number.isFinite(a2) || a2 <= HANDLE_EPSILON || a2 > maxReasonable) {
      a2 = fallbackLen;
    }
    return { alpha1: a1, alpha2: a2 };
  };

  let { alpha1, alpha2 } = solveAlphas(u);

  // Two Newton-Raphson parameter refinements (Schneider) for asymmetric cubic segments
  for (let pass = 0; pass < 2; pass += 1) {
    const p1 = { x: p0.x + t1.x * alpha1, y: p0.y + t1.y * alpha1 };
    const p2 = { x: p3.x + t2.x * alpha2, y: p3.y + t2.y * alpha2 };
    for (let i = 1; i < samples.length - 1; i += 1) {
      const ui = u[i];
      const mt = 1 - ui;
      const q = evalCubic(p0, p1, p2, p3, ui);
      const dx = q.x - samples[i].x;
      const dy = q.y - samples[i].y;
      // B'(u)
      const q1x =
        3 * mt * mt * (p1.x - p0.x) +
        6 * mt * ui * (p2.x - p1.x) +
        3 * ui * ui * (p3.x - p2.x);
      const q1y =
        3 * mt * mt * (p1.y - p0.y) +
        6 * mt * ui * (p2.y - p1.y) +
        3 * ui * ui * (p3.y - p2.y);
      // B''(u)
      const q2x = 6 * mt * (p2.x - 2 * p1.x + p0.x) + 6 * ui * (p3.x - 2 * p2.x + p1.x);
      const q2y = 6 * mt * (p2.y - 2 * p1.y + p0.y) + 6 * ui * (p3.y - 2 * p2.y + p1.y);
      const numerator = dx * q1x + dy * q1y;
      const denominator = q1x * q1x + q1y * q1y + dx * q2x + dy * q2y;
      if (Math.abs(denominator) > 1e-6) {
        const nextU = ui - numerator / denominator;
        u[i] = Math.max(u[i - 1] + 1e-4, Math.min(u[i + 1] - 1e-4, nextU));
      }
    }
    ({ alpha1, alpha2 } = solveAlphas(u));
  }

  return {
    handleOut: {
      x: roundCoord(p0.x + t1.x * alpha1),
      y: roundCoord(p0.y + t1.y * alpha1),
    },
    handleIn: {
      x: roundCoord(p3.x + t2.x * alpha2),
      y: roundCoord(p3.y + t2.y * alpha2),
    },
  };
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

    // Refit handles between consecutive surviving anchor pairs that bridged deleted nodes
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
      // Clear outer handles if open endpoints were trimmed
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

function applyTunniBalanceOnSegment(a: EditableNode, b: EditableNode): boolean {
  const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
  const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
  if (!hasOut || !hasIn || !a.handleOut || !b.handleIn) return false;

  const dx1 = a.handleOut.x - a.x;
  const dy1 = a.handleOut.y - a.y;
  const len1 = Math.hypot(dx1, dy1);
  const dx2 = b.handleIn.x - b.x;
  const dy2 = b.handleIn.y - b.y;
  const len2 = Math.hypot(dx2, dy2);
  if (len1 < HANDLE_EPSILON || len2 < HANDLE_EPSILON) return false;

  const u1x = dx1 / len1;
  const u1y = dy1 / len1;
  const u2x = dx2 / len2;
  const u2y = dy2 / len2;

  // Ray intersection: a + s * u1 = b + r * u2
  const denom = u1x * u2y - u1y * u2x;
  if (Math.abs(denom) > 0.08) {
    const dbx = b.x - a.x;
    const dby = b.y - a.y;
    const s = (dbx * u2y - dby * u2x) / denom;
    const r = (dbx * u1y - dby * u1x) / denom;
    if (s > HANDLE_EPSILON && r > HANDLE_EPSILON && s < len1 * 20 && r < len2 * 20) {
      const ratio1 = Math.max(0.1, Math.min(0.95, len1 / s));
      const ratio2 = Math.max(0.1, Math.min(0.95, len2 / r));
      const avgRatio = (ratio1 + ratio2) / 2;
      a.handleOut = {
        x: roundCoord(a.x + u1x * s * avgRatio),
        y: roundCoord(a.y + u1y * s * avgRatio),
      };
      b.handleIn = {
        x: roundCoord(b.x + u2x * r * avgRatio),
        y: roundCoord(b.y + u2y * r * avgRatio),
      };
      return true;
    }
  }

  // Fallback for nearly parallel handles (S-curves or collinear tangents): balance lengths evenly
  const avgLen = (len1 + len2) / 2;
  a.handleOut = {
    x: roundCoord(a.x + u1x * avgLen),
    y: roundCoord(a.y + u1y * avgLen),
  };
  b.handleIn = {
    x: roundCoord(b.x + u2x * avgLen),
    y: roundCoord(b.y + u2y * avgLen),
  };
  return true;
}

/**
 * Balances both cubic handles on segment `(contourId, segmentIndex)` using Tunni intersection
 * proportions (or symmetric handle length averaging when tangents are nearly parallel),
 * preserving all handle tangent angles.
 */
export function balanceSegmentHandles(
  graph: EditableGlyphGraph,
  contourId: string,
  segmentIndex: number,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  const contour = next.contours.find((c) => c.id === contourId);
  if (!contour || contour.nodes.length < 2) return graph;
  const n = contour.nodes.length;
  const maxSeg = contour.closed ? n - 1 : n - 2;
  if (segmentIndex < 0 || segmentIndex > maxSeg) return graph;

  const a = contour.nodes[segmentIndex];
  const b = contour.nodes[(segmentIndex + 1) % n];
  const changed = applyTunniBalanceOnSegment(a, b);
  return changed ? next : graph;
}

/**
 * Balances handles on all curved segments touching `selectedNodeIds` (or all curved segments
 * across the graph when `selectedNodeIds` is empty).
 */
export function balanceSelectedNodesHandles(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  let changed = false;
  const applyAll = selectedNodeIds.size === 0;

  for (const contour of next.contours) {
    const n = contour.nodes.length;
    if (n < 2) continue;
    const segCount = contour.closed ? n : n - 1;
    for (let i = 0; i < segCount; i += 1) {
      const a = contour.nodes[i];
      const b = contour.nodes[(i + 1) % n];
      if (!applyAll && !selectedNodeIds.has(a.id) && !selectedNodeIds.has(b.id)) continue;
      if (applyTunniBalanceOnSegment(a, b)) {
        changed = true;
      }
    }
  }

  return changed ? next : graph;
}

export interface NodeHandleAnomaly {
  contourId: string;
  nodeId: string;
  kind: 'micro_handle' | 'near_smooth_kink';
  which?: 'in' | 'out';
  lengthUnits?: number;
  deviationDeg?: number;
}

/**
 * Inspects a glyph graph for geometric defects:
 * - `micro_handle`: unintended tiny handles (`0.05u < len < 3u`)
 * - `near_smooth_kink`: slight unintentional collinearity breaks (`0.1° < angle < 4°`)
 */
export function findNodeHandleAnomalies(graph: EditableGlyphGraph): NodeHandleAnomaly[] {
  const anomalies: NodeHandleAnomaly[] = [];

  for (const contour of graph.contours) {
    for (const node of contour.nodes) {
      const lenIn = node.handleIn ? dist(node, node.handleIn) : 0;
      const lenOut = node.handleOut ? dist(node, node.handleOut) : 0;

      if (lenIn > 0.05 && lenIn < 3) {
        anomalies.push({
          contourId: contour.id,
          nodeId: node.id,
          kind: 'micro_handle',
          which: 'in',
          lengthUnits: roundCoord(lenIn),
        });
      }
      if (lenOut > 0.05 && lenOut < 3) {
        anomalies.push({
          contourId: contour.id,
          nodeId: node.id,
          kind: 'micro_handle',
          which: 'out',
          lengthUnits: roundCoord(lenOut),
        });
      }

      if (node.handleIn && node.handleOut && lenIn >= 3 && lenOut >= 3) {
        const vxIn = (node.x - node.handleIn.x) / lenIn;
        const vyIn = (node.y - node.handleIn.y) / lenIn;
        const vxOut = (node.handleOut.x - node.x) / lenOut;
        const vyOut = (node.handleOut.y - node.y) / lenOut;
        const dot = Math.max(-1, Math.min(1, vxIn * vxOut + vyIn * vyOut));
        const deviationDeg = (Math.acos(dot) * 180) / Math.PI;
        if (deviationDeg > 0.1 && deviationDeg < 4) {
          anomalies.push({
            contourId: contour.id,
            nodeId: node.id,
            kind: 'near_smooth_kink',
            deviationDeg: roundCoord(deviationDeg),
          });
        }
      }
    }
  }

  return anomalies;
}

export interface HandleVectorMetrics {
  lengthUnits: number;
  angleDeg: number;
  isAxisAligned: boolean;
  isDiagonal45: boolean;
}

/**
 * Computes rounded handle length (font units) and angle in `[0..359]` degrees
 * along with axis-alignment (`0/90/180/270`) and `45°` diagonal flags for HUD badges.
 */
export function computeHandleVectorMetrics(
  origin: Point2D,
  handle: Point2D,
): HandleVectorMetrics {
  const dx = handle.x - origin.x;
  const dy = handle.y - origin.y;
  const lengthUnits = Math.round(Math.hypot(dx, dy));
  if (lengthUnits === 0 && Math.hypot(dx, dy) < 1e-6) {
    return {
      lengthUnits: 0,
      angleDeg: 0,
      isAxisAligned: true,
      isDiagonal45: false,
    };
  }
  const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const angleDeg = ((Math.round(rawDeg) % 360) + 360) % 360;
  const isAxisAligned = angleDeg % 90 === 0;
  const isDiagonal45 = !isAxisAligned && angleDeg % 45 === 0;
  return {
    lengthUnits,
    angleDeg,
    isAxisAligned,
    isDiagonal45,
  };
}

export interface SmartAlignGuideSegment {
  axis: 'x' | 'y';
  coord: number;
  from: Point2D;
  to: Point2D;
  targetNodeId: string;
}

/**
 * Finds same-contour sibling nodes aligned on X or Y within `tolerance` font units
 * of `activePt`, returning the closest vertical and horizontal smart align guide segments.
 */
export function findIntraContourSmartAlignGuides(
  graph: EditableGlyphGraph,
  activePt: Point2D,
  activeNodeId: string,
  excludeNodeIds: Set<string>,
  tolerance = 1.5,
  includeSelfNode = false,
): SmartAlignGuideSegment[] {
  const targetContour = graph.contours.find((c) =>
    c.nodes.some((n) => n.id === activeNodeId),
  );
  if (!targetContour) return [];

  let bestX: { delta: number; span: number; guide: SmartAlignGuideSegment } | null = null;
  let bestY: { delta: number; span: number; guide: SmartAlignGuideSegment } | null = null;

  for (const node of targetContour.nodes) {
    const isSelf = node.id === activeNodeId;
    if (isSelf ? !includeSelfNode : excludeNodeIds.has(node.id)) continue;

    const dx = Math.abs(activePt.x - node.x);
    if (dx <= tolerance) {
      const span = Math.abs(activePt.y - node.y);
      if ((!isSelf || span >= 1) && (!bestX || dx < bestX.delta - 1e-3 || (Math.abs(dx - bestX.delta) <= 1e-3 && span < bestX.span))) {
        bestX = {
          delta: dx,
          span,
          guide: {
            axis: 'x',
            coord: node.x,
            from: { x: node.x, y: activePt.y },
            to: { x: node.x, y: node.y },
            targetNodeId: node.id,
          },
        };
      }
    }

    const dy = Math.abs(activePt.y - node.y);
    if (dy <= tolerance) {
      const span = Math.abs(activePt.x - node.x);
      if ((!isSelf || span >= 1) && (!bestY || dy < bestY.delta - 1e-3 || (Math.abs(dy - bestY.delta) <= 1e-3 && span < bestY.span))) {
        bestY = {
          delta: dy,
          span,
          guide: {
            axis: 'y',
            coord: node.y,
            from: { x: activePt.x, y: node.y },
            to: { x: node.x, y: node.y },
            targetNodeId: node.id,
          },
        };
      }
    }
  }

  const out: SmartAlignGuideSegment[] = [];
  if (bestX) out.push(bestX.guide);
  if (bestY) out.push(bestY.guide);
  return out;
}

/**
 * Computes optional intra-contour X/Y snap coordinates against non-selected nodes
 * in the same contour within `thresholdFontUnits`. When `includeSelfNode` is true
 * (used while dragging a Bézier handle), the handle also snaps cleanly to its own
 * parent node's horizontal and vertical axes (`0° / 90° / 180° / 270°`).
 */
export function snapPointToSiblingNodes(
  graph: EditableGlyphGraph,
  targetPt: Point2D,
  activeNodeId: string,
  excludeNodeIds: Set<string>,
  thresholdFontUnits: number,
  includeSelfNode = false,
): { snappedX: number | null; snappedY: number | null } {
  const targetContour = graph.contours.find((c) =>
    c.nodes.some((n) => n.id === activeNodeId),
  );
  if (!targetContour || thresholdFontUnits <= 0) {
    return { snappedX: null, snappedY: null };
  }

  let bestX: { delta: number; value: number; isSelf: boolean } | null = null;
  let bestY: { delta: number; value: number; isSelf: boolean } | null = null;

  for (const node of targetContour.nodes) {
    const isSelf = node.id === activeNodeId;
    if (isSelf ? !includeSelfNode : excludeNodeIds.has(node.id)) continue;

    const dx = Math.abs(targetPt.x - node.x);
    if (
      dx <= thresholdFontUnits &&
      (!bestX ||
        dx < bestX.delta - 1e-3 ||
        (Math.abs(dx - bestX.delta) <= 1e-3 && isSelf && !bestX.isSelf))
    ) {
      bestX = { delta: dx, value: node.x, isSelf };
    }
    const dy = Math.abs(targetPt.y - node.y);
    if (
      dy <= thresholdFontUnits &&
      (!bestY ||
        dy < bestY.delta - 1e-3 ||
        (Math.abs(dy - bestY.delta) <= 1e-3 && isSelf && !bestY.isSelf))
    ) {
      bestY = { delta: dy, value: node.y, isSelf };
    }
  }

  return {
    snappedX: bestX ? bestX.value : null,
    snappedY: bestY ? bestY.value : null,
  };
}

/**
 * Retracts a single Bézier handle (`'in'` or `'out'`) on `nodeId` back into the anchor node,
 * converting the node to `'corner'` so the adjacent side becomes a crisp straight transition.
 */
export function retractSingleHandle(
  graph: EditableGlyphGraph,
  nodeId: string,
  which: 'in' | 'out',
): EditableGlyphGraph {
  const targetContour = graph.contours.find((c) => c.nodes.some((n) => n.id === nodeId));
  const existing = targetContour?.nodes.find((n) => n.id === nodeId);
  if (!existing) return graph;
  const currentHandle = which === 'in' ? existing.handleIn : existing.handleOut;
  if (!currentHandle) return graph;

  const next = cloneGraph(graph);
  for (const contour of next.contours) {
    const node = contour.nodes.find((n) => n.id === nodeId);
    if (!node) continue;
    if (which === 'in') {
      node.handleIn = null;
    } else {
      node.handleOut = null;
    }
    node.nodeType = 'corner';
    return next;
  }
  return next;
}

/**
 * Resolves which Bézier handle side (`'in'` or `'out'`) should be pulled out when the
 * designer Alt-drags directly from an on-curve node. Prefers a missing handle side;
 * if both are missing (or both exist), picks the side whose neighbor direction aligns
 * best with the drag vector.
 */
export function resolvePulledHandleSide(
  graph: EditableGlyphGraph,
  nodeId: string,
  dragTarget: Point2D,
): 'in' | 'out' {
  for (const contour of graph.contours) {
    const idx = contour.nodes.findIndex((n) => n.id === nodeId);
    if (idx < 0) continue;
    const node = contour.nodes[idx];
    const hasIn = Boolean(node.handleIn && dist(node, node.handleIn) > HANDLE_EPSILON);
    const hasOut = Boolean(node.handleOut && dist(node, node.handleOut) > HANDLE_EPSILON);
    if (!hasOut && hasIn) return 'out';
    if (!hasIn && hasOut) return 'in';

    const n = contour.nodes.length;
    const prev = idx > 0 ? contour.nodes[idx - 1] : contour.closed ? contour.nodes[n - 1] : null;
    const nextNode =
      idx < n - 1 ? contour.nodes[idx + 1] : contour.closed ? contour.nodes[0] : null;

    const dvx = dragTarget.x - node.x;
    const dvy = dragTarget.y - node.y;
    const dLen = Math.hypot(dvx, dvy);
    if (dLen > 1e-3 && prev && nextNode) {
      const pvx = prev.x - node.x;
      const pvy = prev.y - node.y;
      const pLen = Math.hypot(pvx, pvy) || 1;
      const nvx = nextNode.x - node.x;
      const nvy = nextNode.y - node.y;
      const nLen = Math.hypot(nvx, nvy) || 1;
      const dotIn = (dvx * pvx + dvy * pvy) / (dLen * pLen);
      const dotOut = (dvx * nvx + dvy * nvy) / (dLen * nLen);
      return dotIn > dotOut ? 'in' : 'out';
    }
    return 'out';
  }
  return 'out';
}

/**
 * Returns the two endpoint node IDs `[startNodeId, endNodeId]` for a contour segment.
 */
export function getSegmentEndpointNodeIds(
  graph: EditableGlyphGraph,
  contourId: string,
  segmentIndex: number,
): [string, string] | null {
  const contour = graph.contours.find((c) => c.id === contourId);
  if (!contour || contour.nodes.length < 2) return null;
  const n = contour.nodes.length;
  const segCount = contour.closed ? n : n - 1;
  if (segmentIndex < 0 || segmentIndex >= segCount) return null;
  const a = contour.nodes[segmentIndex];
  const b = contour.nodes[(segmentIndex + 1) % n];
  return [a.id, b.id];
}

/**
 * Cycles node selection forward (`direction = 1`) or backward (`direction = -1`) along
 * the active contour (wrapping across contours) for keyboard `Tab` / `Shift+Tab` inspection.
 */
export function cycleNodeSelection(
  graph: EditableGlyphGraph,
  currentSelectedNodeIds: readonly string[],
  direction: 1 | -1 = 1,
): string | null {
  const flatIds: string[] = [];
  for (const contour of graph.contours) {
    if (contour.layerMeta && (!contour.layerMeta.visible || contour.layerMeta.locked)) {
      continue;
    }
    for (const node of contour.nodes) {
      flatIds.push(node.id);
    }
  }
  if (flatIds.length === 0) return null;
  const anchorId =
    currentSelectedNodeIds.length > 0
      ? currentSelectedNodeIds[currentSelectedNodeIds.length - 1]
      : null;
  const idx = anchorId ? flatIds.indexOf(anchorId) : -1;
  if (idx < 0) {
    return direction === 1 ? flatIds[0] : flatIds[flatIds.length - 1];
  }
  const nextIdx = (idx + direction + flatIds.length) % flatIds.length;
  return flatIds[nextIdx];
}



