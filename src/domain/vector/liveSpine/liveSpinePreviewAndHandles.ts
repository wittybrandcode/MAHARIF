import type { Point2D } from '../../nodeToolEngine';
import type { LiveSpineStroke } from '../../types';
import {
  computeTerminalHandleForEnd,
  type SpineTerminalHandleGeometry,
} from '../spineTerminals';
import { HANDLE_EPSILON, dist, round2 } from '../vectorShapesAndPen';
import { computeOffsetPoint } from './liveSpineRingGeometry';
import { expandLiveSpineToRings } from './liveSpineRingExpander';
import {
  evalPreparedProfile,
  prepareProfileTables,
  sampleLiveSpine,
} from './liveSpineSampling';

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
