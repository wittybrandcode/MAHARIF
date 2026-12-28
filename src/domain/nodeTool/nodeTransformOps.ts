import {
  HANDLE_EPSILON,
  cloneGraph,
  dist,
  roundCoord,
  type EditableGlyphGraph,
  type EditableNode,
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
 * Moves an off-curve Bézier handle (`in` or `out`).
 * - Default (`breakSymmetry = false, mirrorLength = false`): when `nodeType === 'smooth'`,
 *   keeps the opposite handle collinear while preserving the opposite handle's length.
 * - Symmetric (`breakSymmetry = false, mirrorLength = true`, Ctrl/Cmd): promotes node to
 *   `'smooth'` and mirrors both the exact opposite angle AND exact length onto the opposite handle.
 * - Break (`breakSymmetry = true`, Alt): converts the node to `'corner'` and moves only the dragged handle.
 */
export function moveNodeHandle(
  graph: EditableGlyphGraph,
  nodeId: string,
  which: 'in' | 'out',
  targetPos: Point2D,
  breakSymmetry = false,
  mirrorLength = false,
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

    const vx = nx - node.x;
    const vy = ny - node.y;
    const len = Math.hypot(vx, vy);

    if (mirrorLength) {
      node.nodeType = 'smooth';
      if (len > 1e-3) {
        const oppPt = {
          x: roundCoord(node.x - vx),
          y: roundCoord(node.y - vy),
        };
        if (which === 'in') {
          node.handleOut = oppPt;
        } else {
          node.handleIn = oppPt;
        }
      }
      return next;
    }

    if (node.nodeType === 'smooth') {
      const opp = which === 'in' ? node.handleOut : node.handleIn;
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
 * Harmonizes incoming and outgoing Bézier handles on smooth on-curve nodes (`selectedNodeIds`,
 * or all smooth nodes across the graph when empty) so both handles are collinear along the
 * unified tangent and their lengths are balanced proportionally to adjacent segment spans
 * without displacing the on-curve node itself.
 */
export function harmonizeSmoothNodeHandles(
  graph: EditableGlyphGraph,
  selectedNodeIds: Set<string>,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  const applyAll = selectedNodeIds.size === 0;
  let changed = false;

  for (const contour of next.contours) {
    const n = contour.nodes.length;
    if (n < 3) continue;
    for (let i = 0; i < n; i += 1) {
      const node = contour.nodes[i];
      if (!applyAll && !selectedNodeIds.has(node.id)) continue;
      if (node.nodeType !== 'smooth') continue;
      if (!node.handleIn || !node.handleOut) continue;

      const lenIn = dist(node, node.handleIn);
      const lenOut = dist(node, node.handleOut);
      if (lenIn <= HANDLE_EPSILON || lenOut <= HANDLE_EPSILON) continue;

      const prevIdx = i > 0 ? i - 1 : contour.closed ? n - 1 : -1;
      const nextIdx = i < n - 1 ? i + 1 : contour.closed ? 0 : -1;
      if (prevIdx < 0 || nextIdx < 0) continue;

      const prev = contour.nodes[prevIdx];
      const nextNode = contour.nodes[nextIdx];
      const spanIn = dist(prev, node);
      const spanOut = dist(node, nextNode);
      if (spanIn <= HANDLE_EPSILON || spanOut <= HANDLE_EPSILON) continue;

      const tx = node.handleOut.x - node.handleIn.x;
      const ty = node.handleOut.y - node.handleIn.y;
      const tLen = Math.hypot(tx, ty);
      if (tLen <= HANDLE_EPSILON) continue;
      const ux = tx / tLen;
      const uy = ty / tLen;

      // Preserve total handle energy (lenIn + lenOut) redistributed by adjacent segment spans
      const totalHandleLen = lenIn + lenOut;
      const totalSpan = spanIn + spanOut;
      const targetIn = Math.max(HANDLE_EPSILON * 2, totalHandleLen * (spanIn / totalSpan));
      const targetOut = Math.max(HANDLE_EPSILON * 2, totalHandleLen * (spanOut / totalSpan));

      const nextIn = {
        x: roundCoord(node.x - ux * targetIn),
        y: roundCoord(node.y - uy * targetIn),
      };
      const nextOut = {
        x: roundCoord(node.x + ux * targetOut),
        y: roundCoord(node.y + uy * targetOut),
      };

      if (
        Math.abs(nextIn.x - node.handleIn.x) > 0.05 ||
        Math.abs(nextIn.y - node.handleIn.y) > 0.05 ||
        Math.abs(nextOut.x - node.handleOut.x) > 0.05 ||
        Math.abs(nextOut.y - node.handleOut.y) > 0.05
      ) {
        node.handleIn = nextIn;
        node.handleOut = nextOut;
        changed = true;
      }
    }
  }

  return changed ? next : graph;
}
