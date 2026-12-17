import type {
  EditableContour,
  EditableGlyphGraph,
  EditableNode,
  NodeType,
  Point2D,
} from '../nodeToolEngine';

export type ShapePrimitiveKind = 'rect' | 'ellipse' | 'diamond';

export interface PenDraftPoint {
  x: number;
  y: number;
  handleIn: Point2D | null;
  handleOut: Point2D | null;
  nodeType: NodeType;
}

export const HANDLE_EPSILON = 0.25;
const KAPPA = 0.5522847498;

export function round2(v: number): number {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

export function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function lerp(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function evalCubic(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

export function splitCubicAt(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number,
): {
  left: [Point2D, Point2D, Point2D, Point2D];
  right: [Point2D, Point2D, Point2D, Point2D];
} {
  const q0 = lerp(p0, p1, t);
  const q1 = lerp(p1, p2, t);
  const q2 = lerp(p2, p3, t);
  const r0 = lerp(q0, q1, t);
  const r1 = lerp(q1, q2, t);
  const s = lerp(r0, r1, t);
  return {
    left: [p0, q0, r0, s],
    right: [s, r1, q2, p3],
  };
}

export function inferNodeType(node: {
  x: number;
  y: number;
  handleIn: Point2D | null;
  handleOut: Point2D | null;
}): NodeType {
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

export function cloneNode(n: EditableNode, idOverride?: string): EditableNode {
  return {
    id: idOverride ?? n.id,
    x: n.x,
    y: n.y,
    handleIn: n.handleIn ? { ...n.handleIn } : null,
    handleOut: n.handleOut ? { ...n.handleOut } : null,
    nodeType: n.nodeType,
  };
}

export function cloneGraph(graph: EditableGlyphGraph): EditableGlyphGraph {
  return {
    pathEntryCount: graph.pathEntryCount,
    contours: graph.contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => cloneNode(n)),
    })),
  };
}

function nextUniqueContourIndices(graph: EditableGlyphGraph): {
  pathIndex: number;
  subpathIndex: number;
  stamp: string;
} {
  const maxPathIdx = graph.contours.reduce((m, c) => Math.max(m, c.pathIndex), -1);
  const pathIndex = Math.max(graph.pathEntryCount, maxPathIdx + 1);
  const stamp = `${pathIndex}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return { pathIndex, subpathIndex: 0, stamp };
}

/**
 * Computes signed area of a contour in font coordinates (+Y up).
 * Positive area => CCW (outer contour convention in OpenType CFF).
 * Negative area => CW (counter hole convention).
 */
export function computeContourSignedArea(contour: EditableContour): number {
  const nodes = contour.nodes;
  if (nodes.length < 2) return 0;
  if (nodes.length === 2 && !nodes.some((n) => Boolean(n.handleIn || n.handleOut))) {
    return 0;
  }
  const pts: Point2D[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
    pts.push({ x: a.x, y: a.y });
    if (hasOut || hasIn) {
      const p0 = { x: a.x, y: a.y };
      const p1 = a.handleOut ?? p0;
      const p3 = { x: b.x, y: b.y };
      const p2 = b.handleIn ?? p3;
      for (let s = 1; s < 8; s += 1) {
        pts.push(evalCubic(p0, p1, p2, p3, s / 8));
      }
    }
  }
  let area = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    area += p1.x * p2.y - p2.x * p1.y;
  }
  return area * 0.5;
}

export function reverseEditableContour(contour: EditableContour): EditableContour {
  const revNodes = [...contour.nodes].reverse().map((n) => ({
    ...n,
    handleIn: n.handleOut ? { ...n.handleOut } : null,
    handleOut: n.handleIn ? { ...n.handleIn } : null,
  }));
  return {
    ...contour,
    nodes: revNodes,
  };
}

/**
 * Appends a contour cleanly as a new path entry in an EditableGlyphGraph.
 */
export function appendContourToGraph(
  graph: EditableGlyphGraph,
  contour: EditableContour,
): EditableGlyphGraph {
  const next = cloneGraph(graph);
  const pathIndex = Math.max(next.pathEntryCount, contour.pathIndex);
  next.contours.push({
    ...contour,
    pathIndex,
    nodes: contour.nodes.map((n) => cloneNode(n)),
  });
  next.pathEntryCount = Math.max(next.pathEntryCount, pathIndex + 1);
  return next;
}

/**
 * Builds a closed CCW shape primitive (`rect`, `ellipse`, `diamond` / Nuqta)
 * in font coordinates (+Y up).
 */
export function buildShapeContour(params: {
  kind: ShapePrimitiveKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  constrainSquare?: boolean;
  graph: EditableGlyphGraph;
}): EditableContour {
  const { kind, x1, y1, constrainSquare = false, graph } = params;
  let endX = params.x2;
  let endY = params.y2;

  if (constrainSquare) {
    const dx = endX - x1;
    const dy = endY - y1;
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    endX = x1 + (dx >= 0 ? side : -side);
    endY = y1 + (dy >= 0 ? side : -dy);
  }

  const minX = round2(Math.min(x1, endX));
  const maxX = round2(Math.max(x1, endX));
  const minY = round2(Math.min(y1, endY));
  const maxY = round2(Math.max(y1, endY));
  const cx = round2((minX + maxX) / 2);
  const cy = round2((minY + maxY) / 2);
  const rx = Math.max(0.5, (maxX - minX) / 2);
  const ry = Math.max(0.5, (maxY - minY) / 2);

  const { pathIndex, subpathIndex, stamp } = nextUniqueContourIndices(graph);
  const mkId = (idx: number) => `c${stamp}_n${idx}`;

  let nodes: EditableNode[];
  if (kind === 'rect') {
    nodes = [
      { id: mkId(0), x: minX, y: minY, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: mkId(1), x: maxX, y: minY, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: mkId(2), x: maxX, y: maxY, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: mkId(3), x: minX, y: maxY, handleIn: null, handleOut: null, nodeType: 'corner' },
    ];
  } else if (kind === 'diamond') {
    nodes = [
      { id: mkId(0), x: cx, y: minY, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: mkId(1), x: maxX, y: cy, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: mkId(2), x: cx, y: maxY, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: mkId(3), x: minX, y: cy, handleIn: null, handleOut: null, nodeType: 'corner' },
    ];
  } else {
    // CCW cubic ellipse starting at bottom cardinal point
    const kx = round2(rx * KAPPA);
    const ky = round2(ry * KAPPA);
    nodes = [
      {
        id: mkId(0),
        x: cx,
        y: minY,
        handleIn: { x: round2(cx - kx), y: minY },
        handleOut: { x: round2(cx + kx), y: minY },
        nodeType: 'smooth',
      },
      {
        id: mkId(1),
        x: maxX,
        y: cy,
        handleIn: { x: maxX, y: round2(cy - ky) },
        handleOut: { x: maxX, y: round2(cy + ky) },
        nodeType: 'smooth',
      },
      {
        id: mkId(2),
        x: cx,
        y: maxY,
        handleIn: { x: round2(cx + kx), y: maxY },
        handleOut: { x: round2(cx - kx), y: maxY },
        nodeType: 'smooth',
      },
      {
        id: mkId(3),
        x: minX,
        y: cy,
        handleIn: { x: minX, y: round2(cy + ky) },
        handleOut: { x: minX, y: round2(cy - ky) },
        nodeType: 'smooth',
      },
    ];
  }

  return {
    id: `contour_${stamp}`,
    pathIndex,
    subpathIndex,
    closed: true,
    nodes,
  };
}

/**
 * Converts Pen Tool draft points into a clean `EditableContour`.
 */
export function createContourFromPenPoints(
  points: PenDraftPoint[],
  closed: boolean,
  graph: EditableGlyphGraph,
): EditableContour | null {
  if (closed && points.length < 3) return null;
  if (!closed && points.length < 2) return null;

  const { pathIndex, subpathIndex, stamp } = nextUniqueContourIndices(graph);
  const nodes: EditableNode[] = points.map((pt, idx) => {
    const node: EditableNode = {
      id: `c${stamp}_n${idx}`,
      x: round2(pt.x),
      y: round2(pt.y),
      handleIn: pt.handleIn ? { x: round2(pt.handleIn.x), y: round2(pt.handleIn.y) } : null,
      handleOut: pt.handleOut ? { x: round2(pt.handleOut.x), y: round2(pt.handleOut.y) } : null,
      nodeType: pt.nodeType,
    };
    node.nodeType = inferNodeType(node);
    return node;
  });

  if (!closed && nodes.length >= 2) {
    nodes[0].handleIn = null;
    nodes[nodes.length - 1].handleOut = null;
  }

  return {
    id: `contour_${stamp}`,
    pathIndex,
    subpathIndex,
    closed,
    nodes,
  };
}
