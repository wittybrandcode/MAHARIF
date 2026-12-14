import type { Point2D } from '../../nodeToolEngine';
import type {
  LiveSpineNode,
  LiveSpineStroke,
  SpineCapStyle,
  SpineWidthMode,
  SpineWidthStop,
} from '../../types';
import { dist, round2 } from '../vectorShapesAndPen';
import type { PenDraftPoint } from '../vectorShapesAndPen';
import {
  clampSpineNumber,
  normalizeSpineAngle180,
  normalizeSpineVec,
  normalizeWidthStops,
  sampleLiveSpine,
} from './liveSpineSampling';

export type SpinePresetId =
  | 'uniform'
  | 'tapered_tail'
  | 'double_taper'
  | 'naskh_qalam'
  | 'thuluth_twist'
  | 'kufi_bold';

export interface SpineWidthProfilePreset {
  id: SpinePresetId;
  labelEn: string;
  labelAr: string;
  mode: SpineWidthMode;
  baseWidth: number;
  baseAngleDeg: number;
  baseContrast: number;
  startCap: SpineCapStyle;
  endCap: SpineCapStyle;
  stops: Array<{
    position: number;
    leftRatio: number;
    rightRatio: number;
    angleDeg?: number;
    contrast?: number;
  }>;
}

export const SPINE_WIDTH_PROFILE_PRESETS: SpineWidthProfilePreset[] = [
  {
    id: 'uniform',
    labelEn: 'Uniform',
    labelAr: 'متجانس',
    mode: 'perpendicular',
    baseWidth: 72,
    baseAngleDeg: 38,
    baseContrast: 0.25,
    startCap: 'round',
    endCap: 'round',
    stops: [
      { position: 0, leftRatio: 0.5, rightRatio: 0.5 },
      { position: 1, leftRatio: 0.5, rightRatio: 0.5 },
    ],
  },
  {
    id: 'tapered_tail',
    labelEn: 'Tapered Tail',
    labelAr: 'ذيل مستدق',
    mode: 'perpendicular',
    baseWidth: 80,
    baseAngleDeg: 38,
    baseContrast: 0.2,
    startCap: 'round',
    endCap: 'taper',
    stops: [
      { position: 0, leftRatio: 0.52, rightRatio: 0.52 },
      { position: 0.45, leftRatio: 0.48, rightRatio: 0.48 },
      { position: 0.85, leftRatio: 0.24, rightRatio: 0.24 },
      { position: 1, leftRatio: 0.06, rightRatio: 0.06 },
    ],
  },
  {
    id: 'double_taper',
    labelEn: 'Double Taper',
    labelAr: 'استدقاق مزدوج',
    mode: 'perpendicular',
    baseWidth: 84,
    baseAngleDeg: 38,
    baseContrast: 0.22,
    startCap: 'taper',
    endCap: 'taper',
    stops: [
      { position: 0, leftRatio: 0.08, rightRatio: 0.08 },
      { position: 0.5, leftRatio: 0.54, rightRatio: 0.54 },
      { position: 1, leftRatio: 0.08, rightRatio: 0.08 },
    ],
  },
  {
    id: 'naskh_qalam',
    labelEn: 'Naskh Qalam',
    labelAr: 'قلم نسخ',
    mode: 'calligraphic',
    baseWidth: 74,
    baseAngleDeg: 38,
    baseContrast: 0.18,
    startCap: 'chisel',
    endCap: 'taper',
    stops: [
      { position: 0, leftRatio: 0.48, rightRatio: 0.48, angleDeg: 38, contrast: 0.18 },
      { position: 0.55, leftRatio: 0.54, rightRatio: 0.54, angleDeg: 36, contrast: 0.16 },
      { position: 1, leftRatio: 0.28, rightRatio: 0.28, angleDeg: 42, contrast: 0.16 },
    ],
  },
  {
    id: 'thuluth_twist',
    labelEn: 'Thuluth Twist',
    labelAr: 'فرك الثلث',
    mode: 'calligraphic',
    baseWidth: 92,
    baseAngleDeg: 44,
    baseContrast: 0.15,
    startCap: 'chisel',
    endCap: 'taper',
    stops: [
      { position: 0, leftRatio: 0.44, rightRatio: 0.44, angleDeg: 44, contrast: 0.15 },
      { position: 0.42, leftRatio: 0.58, rightRatio: 0.58, angleDeg: 30, contrast: 0.14 },
      { position: 0.78, leftRatio: 0.46, rightRatio: 0.46, angleDeg: 48, contrast: 0.15 },
      { position: 1, leftRatio: 0.14, rightRatio: 0.14, angleDeg: 52, contrast: 0.16 },
    ],
  },
  {
    id: 'kufi_bold',
    labelEn: 'Kufi Bold',
    labelAr: 'كوفي هندسي',
    mode: 'perpendicular',
    baseWidth: 88,
    baseAngleDeg: 0,
    baseContrast: 0.65,
    startCap: 'flat',
    endCap: 'flat',
    stops: [
      { position: 0, leftRatio: 0.5, rightRatio: 0.5 },
      { position: 1, leftRatio: 0.5, rightRatio: 0.5 },
    ],
  },
];

/**
 * Clones a LiveSpineStroke deeply so UI/history mutations remain pure.
 */
export function cloneLiveSpineStroke(spine: LiveSpineStroke): LiveSpineStroke {
  return {
    ...spine,
    startCapConfig: spine.startCapConfig ? { ...spine.startCapConfig } : undefined,
    endCapConfig: spine.endCapConfig ? { ...spine.endCapConfig } : undefined,
    nodes: spine.nodes.map((n) => ({
      ...n,
      handleIn: n.handleIn ? { ...n.handleIn } : null,
      handleOut: n.handleOut ? { ...n.handleOut } : null,
    })),
    widthStops: spine.widthStops.map((s) => ({ ...s })),
  };
}

/**
 * Creates a new `LiveSpineStroke` from Pen draft points or node anchors.
 */
export function createLiveSpineFromDraftPoints(
  draftPoints: readonly PenDraftPoint[],
  options?: {
    id?: string;
    name?: string;
    closed?: boolean;
    mode?: SpineWidthMode;
    baseWidth?: number;
    baseAngleDeg?: number;
    baseContrast?: number;
    startCap?: SpineCapStyle;
    endCap?: SpineCapStyle;
    fitTolerance?: number;
    presetId?: SpinePresetId;
  },
): LiveSpineStroke {
  const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const id = options?.id ?? `spine_${stamp}`;
  const preset = options?.presetId
    ? SPINE_WIDTH_PROFILE_PRESETS.find((p) => p.id === options.presetId)
    : undefined;

  const baseWidth = clampSpineNumber(options?.baseWidth ?? preset?.baseWidth ?? 72, 4, 500);
  const baseAngleDeg = normalizeSpineAngle180(options?.baseAngleDeg ?? preset?.baseAngleDeg ?? 38);
  const baseContrast = clampSpineNumber(
    options?.baseContrast ?? preset?.baseContrast ?? 0.2,
    0.05,
    1,
  );
  const mode: SpineWidthMode = options?.mode ?? preset?.mode ?? 'perpendicular';
  const startCap: SpineCapStyle = options?.startCap ?? preset?.startCap ?? 'round';
  const endCap: SpineCapStyle = options?.endCap ?? preset?.endCap ?? 'round';

  const nodes: LiveSpineNode[] = draftPoints.map((pt, idx) => ({
    id: `${id}_n${idx}`,
    x: round2(pt.x),
    y: round2(pt.y),
    handleIn: pt.handleIn ? { x: round2(pt.handleIn.x), y: round2(pt.handleIn.y) } : null,
    handleOut: pt.handleOut ? { x: round2(pt.handleOut.x), y: round2(pt.handleOut.y) } : null,
    nodeType: pt.nodeType === 'smooth' ? 'smooth' : 'corner',
  }));

  const widthStops: SpineWidthStop[] = preset
    ? preset.stops.map((st, idx) => ({
        id: `${id}_ws${idx}`,
        position: st.position,
        widthLeft: round2(Math.max(1, baseWidth * st.leftRatio)),
        widthRight: round2(Math.max(1, baseWidth * st.rightRatio)),
        angleDeg: st.angleDeg,
        contrast: st.contrast,
      }))
    : [
        {
          id: `${id}_ws0`,
          position: 0,
          widthLeft: round2(baseWidth * 0.5),
          widthRight: round2(baseWidth * 0.5),
        },
        {
          id: `${id}_ws1`,
          position: 1,
          widthLeft: round2(baseWidth * 0.5),
          widthRight: round2(baseWidth * 0.5),
        },
      ];

  return {
    id,
    name: options?.name ?? 'Live Spine',
    closed: Boolean(options?.closed),
    mode,
    nodes,
    baseWidth,
    baseAngleDeg,
    baseContrast,
    startCap,
    endCap,
    widthStops,
    fitTolerance: clampSpineNumber(options?.fitTolerance ?? 0.85, 0.35, 12),
    visible: true,
    locked: false,
    exportable: true,
  };
}

/**
 * Applies a built-in width/calligraphy profile preset to an existing `LiveSpineStroke`,
 * preserving its geometry (`nodes`, `closed`, `id`, `name`) and scaling proportionally if requested.
 */
export function applyPresetToLiveSpine(
  spine: LiveSpineStroke,
  presetId: SpinePresetId,
  preserveCurrentBaseWidth = false,
): LiveSpineStroke {
  const preset = SPINE_WIDTH_PROFILE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return cloneLiveSpineStroke(spine);

  const baseWidth = preserveCurrentBaseWidth ? spine.baseWidth : preset.baseWidth;
  const stamp = Date.now().toString(36);

  return {
    ...cloneLiveSpineStroke(spine),
    mode: preset.mode,
    baseWidth,
    baseAngleDeg: preset.baseAngleDeg,
    baseContrast: preset.baseContrast,
    startCap: preset.startCap,
    endCap: preset.endCap,
    widthStops: preset.stops.map((st, idx) => ({
      id: `${spine.id}_p_${stamp}_${idx}`,
      position: st.position,
      widthLeft: round2(Math.max(1, baseWidth * st.leftRatio)),
      widthRight: round2(Math.max(1, baseWidth * st.rightRatio)),
      angleDeg: st.angleDeg,
      contrast: st.contrast,
    })),
  };
}

/**
 * Reverses the width profile along the spine (`position -> 1 - position`),
 * swapping startCap and endCap so tapered tails flip cleanly.
 */
export function flipLiveSpineWidthProfile(spine: LiveSpineStroke): LiveSpineStroke {
  const next = cloneLiveSpineStroke(spine);
  next.startCap = spine.endCap;
  next.endCap = spine.startCap;
  next.startCapConfig = spine.endCapConfig ? { ...spine.endCapConfig } : undefined;
  next.endCapConfig = spine.startCapConfig ? { ...spine.startCapConfig } : undefined;
  next.widthStops = normalizeWidthStops(
    spine.widthStops.map((s) => ({
      ...s,
      position: clampSpineNumber(1 - s.position, 0, 1),
    })),
  );
  return next;
}

/**
 * Scales all width stops and `baseWidth` of a `LiveSpineStroke` by `factor`.
 */
export function scaleLiveSpineWidth(
  spine: LiveSpineStroke,
  factor: number,
): LiveSpineStroke {
  const safeFactor = clampSpineNumber(factor, 0.15, 5.0);
  const next = cloneLiveSpineStroke(spine);
  next.baseWidth = round2(clampSpineNumber(spine.baseWidth * safeFactor, 4, 500));
  next.widthStops = spine.widthStops.map((s) => ({
    ...s,
    widthLeft: round2(clampSpineNumber(s.widthLeft * safeFactor, 0.5, 500)),
    widthRight: round2(clampSpineNumber(s.widthRight * safeFactor, 0.5, 500)),
  }));
  return next;
}

/**
 * Inserts a new Bézier anchor node on the closest segment of a `LiveSpineStroke`
 * using exact de Casteljau cubic subdivision so the spline shape stays identical
 * and remains 100% live (non-baked).
 */
export function insertNodeOnLiveSpine(
  spine: LiveSpineStroke,
  fontPoint: Point2D,
  maxDistance?: number,
): { spine: LiveSpineStroke; insertedNodeId: string } | null {
  if (spine.nodes.length < 2) return null;
  const samples = sampleLiveSpine(spine);
  if (samples.length < 2) return null;

  const segCount = spine.closed ? samples.length : samples.length - 1;
  let bestDistSq = Infinity;
  let bestSegIndex = -1;
  let bestLocalT = 0.5;

  for (let i = 0; i < segCount; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const alpha =
      lenSq > 1e-9
        ? clampSpineNumber(((fontPoint.x - a.x) * dx + (fontPoint.y - a.y) * dy) / lenSq, 0, 1)
        : 0;
    const px = a.x + dx * alpha;
    const py = a.y + dy * alpha;
    const dSq = (fontPoint.x - px) * (fontPoint.x - px) + (fontPoint.y - py) * (fontPoint.y - py);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSegIndex = a.segIndex;
      const tEnd = b.segIndex === a.segIndex ? b.segT : 1;
      bestLocalT = a.segT + (tEnd - a.segT) * alpha;
    }
  }

  if (bestSegIndex < 0) return null;
  if (maxDistance !== undefined && Math.sqrt(bestDistSq) > maxDistance) {
    return null;
  }

  const next = cloneLiveSpineStroke(spine);
  const n = next.nodes.length;
  const idxA = bestSegIndex;
  const idxB = (bestSegIndex + 1) % n;
  const nodeA = next.nodes[idxA];
  const nodeB = next.nodes[idxB];
  if (!nodeA || !nodeB) return null;

  const t = clampSpineNumber(bestLocalT, 0.04, 0.96);
  const isCurve = Boolean(nodeA.handleOut || nodeB.handleIn);
  const insertedNodeId = `spn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  let newNode: LiveSpineNode;
  if (isCurve) {
    const p0: Point2D = { x: nodeA.x, y: nodeA.y };
    const p1: Point2D = nodeA.handleOut ?? p0;
    const p2: Point2D = nodeB.handleIn ?? { x: nodeB.x, y: nodeB.y };
    const p3: Point2D = { x: nodeB.x, y: nodeB.y };

    const lerp = (u: Point2D, v: Point2D, s: number): Point2D => ({
      x: u.x + (v.x - u.x) * s,
      y: u.y + (v.y - u.y) * s,
    });
    const q0 = lerp(p0, p1, t);
    const q1 = lerp(p1, p2, t);
    const q2 = lerp(p2, p3, t);
    const r0 = lerp(q0, q1, t);
    const r1 = lerp(q1, q2, t);
    const s0 = lerp(r0, r1, t);

    nodeA.handleOut = { x: round2(q0.x), y: round2(q0.y) };
    nodeB.handleIn = { x: round2(q2.x), y: round2(q2.y) };
    newNode = {
      id: insertedNodeId,
      x: round2(s0.x),
      y: round2(s0.y),
      handleIn: { x: round2(r0.x), y: round2(r0.y) },
      handleOut: { x: round2(r1.x), y: round2(r1.y) },
      nodeType: 'smooth',
    };
  } else {
    newNode = {
      id: insertedNodeId,
      x: round2(nodeA.x + (nodeB.x - nodeA.x) * t),
      y: round2(nodeA.y + (nodeB.y - nodeA.y) * t),
      handleIn: null,
      handleOut: null,
      nodeType: 'corner',
    };
  }

  next.nodes.splice(idxA + 1, 0, newNode);
  return { spine: next, insertedNodeId };
}

/**
 * Toggles a live spine node cleanly between `smooth` (collinear cubic tangent handles)
 * and `corner` (sharp vertex with retracted handles).
 */
export function toggleLiveSpineNodeType(
  spine: LiveSpineStroke,
  nodeId: string,
): LiveSpineStroke {
  const idx = spine.nodes.findIndex((n) => n.id === nodeId);
  if (idx < 0) return spine;

  const next = cloneLiveSpineStroke(spine);
  const node = next.nodes[idx];
  const count = next.nodes.length;

  if (node.nodeType === 'smooth') {
    node.nodeType = 'corner';
    node.handleIn = null;
    node.handleOut = null;
    return next;
  }

  node.nodeType = 'smooth';
  const prevNode = idx > 0 ? next.nodes[idx - 1] : next.closed ? next.nodes[count - 1] : null;
  const nextNode = idx < count - 1 ? next.nodes[idx + 1] : next.closed ? next.nodes[0] : null;

  let tx = 1;
  let ty = 0;
  if (prevNode && nextNode) {
    const dir = normalizeSpineVec({ x: nextNode.x - prevNode.x, y: nextNode.y - prevNode.y });
    if (dir) {
      tx = dir.x;
      ty = dir.y;
    }
  } else if (nextNode) {
    const dir = normalizeSpineVec({ x: nextNode.x - node.x, y: nextNode.y - node.y });
    if (dir) {
      tx = dir.x;
      ty = dir.y;
    }
  } else if (prevNode) {
    const dir = normalizeSpineVec({ x: node.x - prevNode.x, y: node.y - prevNode.y });
    if (dir) {
      tx = dir.x;
      ty = dir.y;
    }
  }

  const lenIn = prevNode ? clampSpineNumber(dist(prevNode, node) * 0.3, 18, 120) : 0;
  const lenOut = nextNode ? clampSpineNumber(dist(node, nextNode) * 0.3, 18, 120) : 0;

  node.handleIn =
    prevNode && lenIn > 0
      ? { x: round2(node.x - tx * lenIn), y: round2(node.y - ty * lenIn) }
      : null;
  node.handleOut =
    nextNode && lenOut > 0
      ? { x: round2(node.x + tx * lenOut), y: round2(node.y + ty * lenOut) }
      : null;

  return next;
}

/**
 * Removes a node from a `LiveSpineStroke` while keeping minimum valid spline topology
 * (>= 2 nodes for open spines, >= 3 nodes for closed spines) and preserving width stops.
 */
export function deleteNodeFromLiveSpine(
  spine: LiveSpineStroke,
  nodeId: string,
): LiveSpineStroke | null {
  const minNodes = spine.closed ? 3 : 2;
  if (spine.nodes.length <= minNodes) return null;
  const idx = spine.nodes.findIndex((n) => n.id === nodeId);
  if (idx < 0) return null;
  const next = cloneLiveSpineStroke(spine);
  next.nodes.splice(idx, 1);
  return next;
}

/**
 * Updates an existing `LiveSpineStroke`'s geometry from Pen draft points (e.g. when
 * continuing/extending an open live spine) while preserving its ID, mode, caps, and width profile.
 */
export function updateLiveSpineGeometryFromDraftPoints(
  existingSpine: LiveSpineStroke,
  draftPoints: readonly PenDraftPoint[],
  closed = existingSpine.closed,
): LiveSpineStroke | null {
  if (draftPoints.length < 2) return null;
  const next = cloneLiveSpineStroke(existingSpine);
  next.closed = closed;
  next.nodes = draftPoints.map((pt, idx) => ({
    id: existingSpine.nodes[idx]?.id ?? `spn_${idx}_${Date.now().toString(36)}`,
    x: round2(pt.x),
    y: round2(pt.y),
    handleIn: pt.handleIn ? { x: round2(pt.handleIn.x), y: round2(pt.handleIn.y) } : null,
    handleOut: pt.handleOut ? { x: round2(pt.handleOut.x), y: round2(pt.handleOut.y) } : null,
    nodeType: pt.nodeType === 'smooth' ? 'smooth' : 'corner',
  }));
  return next;
}
