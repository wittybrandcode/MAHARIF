import {
  HANDLE_EPSILON,
  dist,
  evalCubic,
  roundCoord,
  type EditableGlyphGraph,
  type EditableSegmentHit,
  type Point2D,
} from './nodeGraphCodec';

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
      if (
        (!isSelf || span >= 1) &&
        (!bestX ||
          dx < bestX.delta - 1e-3 ||
          (Math.abs(dx - bestX.delta) <= 1e-3 && span < bestX.span))
      ) {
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
      if (
        (!isSelf || span >= 1) &&
        (!bestY ||
          dy < bestY.delta - 1e-3 ||
          (Math.abs(dy - bestY.delta) <= 1e-3 && span < bestY.span))
      ) {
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
