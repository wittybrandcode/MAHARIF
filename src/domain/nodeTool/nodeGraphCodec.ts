import { calculateRightSideBearing } from '../fontUnits';
import { parseSubpaths, type ParsedSubpath } from '../pathGeometry';
import type {
  BoundingBox,
  ContourLayerMeta,
  GlyphAsset,
  GlyphDefinition,
  GlyphMetrics,
} from '../types';

export interface Point2D {
  x: number;
  y: number;
}

export type NodeType = 'smooth' | 'corner';

export interface EditableNode {
  id: string;
  x: number;
  y: number;
  handleIn: Point2D | null;
  handleOut: Point2D | null;
  nodeType: NodeType;
}

export interface EditableContour {
  id: string;
  pathIndex: number;
  subpathIndex: number;
  closed: boolean;
  nodes: EditableNode[];
  layerMeta?: ContourLayerMeta;
}

export interface EditableGlyphGraph {
  contours: EditableContour[];
  pathEntryCount: number;
}

export interface EditableSegmentHit {
  contourId: string;
  segmentIndex: number;
  t: number;
  point: Point2D;
  distance: number;
}

const CLOSE_EPSILON = 0.05;
export const HANDLE_EPSILON = 0.25;

export function roundCoord(v: number): number {
  return Math.round(v * 100) / 100;
}

export function nodeCornerCoordKey(x: number, y: number): string {
  return `${Math.round(x * 10)}:${Math.round(y * 10)}`;
}

export function fmtNum(v: number): string {
  const r = roundCoord(v);
  return Object.is(r, -0) ? '0' : String(r);
}

export function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function lerpPt(a: Point2D, b: Point2D, t: number): Point2D {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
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

export function cloneGraph(graph: EditableGlyphGraph): EditableGlyphGraph {
  return {
    pathEntryCount: graph.pathEntryCount,
    contours: graph.contours.map((c) => ({
      ...c,
      layerMeta: c.layerMeta ? { ...c.layerMeta } : undefined,
      nodes: c.nodes.map((n) => ({
        ...n,
        handleIn: n.handleIn ? { ...n.handleIn } : null,
        handleOut: n.handleOut ? { ...n.handleOut } : null,
      })),
    })),
  };
}

function subpathToEditableContour(
  sp: ParsedSubpath,
  pathIndex: number,
  subpathIndex: number,
  tx: (rx: number) => number,
  ty: (ry: number) => number,
): EditableContour {
  const nodes: EditableNode[] = [
    {
      id: `c${pathIndex}_${subpathIndex}_n0`,
      x: tx(sp.startX),
      y: ty(sp.startY),
      handleIn: null,
      handleOut: null,
      nodeType: 'corner',
    },
  ];

  let curX = tx(sp.startX);
  let curY = ty(sp.startY);

  for (let sIdx = 0; sIdx < sp.segments.length; sIdx += 1) {
    const seg = sp.segments[sIdx];
    const endX = tx(seg.x);
    const endY = ty(seg.y);

    let cp1: Point2D | null = null;
    let cp2: Point2D | null = null;

    if (seg.type === 'Q') {
      const qx = tx(seg.cx);
      const qy = ty(seg.cy);
      cp1 = {
        x: curX + (2 / 3) * (qx - curX),
        y: curY + (2 / 3) * (qy - curY),
      };
      cp2 = {
        x: endX + (2 / 3) * (qx - endX),
        y: endY + (2 / 3) * (qy - endY),
      };
    } else if (seg.type === 'C') {
      cp1 = { x: tx(seg.x1), y: ty(seg.y1) };
      cp2 = { x: tx(seg.x2), y: ty(seg.y2) };
    }

    const prevNode = nodes[nodes.length - 1];
    prevNode.handleOut = cp1 && dist(prevNode, cp1) > HANDLE_EPSILON ? cp1 : null;

    const endPt = { x: endX, y: endY };
    const cleanCp2 = cp2 && dist(endPt, cp2) > HANDLE_EPSILON ? cp2 : null;

    const isClosingToStart =
      sp.closed &&
      sIdx === sp.segments.length - 1 &&
      nodes.length > 1 &&
      Math.hypot(endX - nodes[0].x, endY - nodes[0].y) <= CLOSE_EPSILON;

    if (isClosingToStart) {
      nodes[0].handleIn = cleanCp2;
    } else {
      nodes.push({
        id: `c${pathIndex}_${subpathIndex}_n${nodes.length}`,
        x: endX,
        y: endY,
        handleIn: cleanCp2,
        handleOut: null,
        nodeType: 'corner',
      });
    }

    curX = endX;
    curY = endY;
  }

  for (const n of nodes) {
    n.nodeType = inferNodeType(n);
  }

  return {
    id: `contour_${pathIndex}_${subpathIndex}`,
    pathIndex,
    subpathIndex,
    closed: sp.closed,
    nodes,
  };
}

/**
 * Parses a glyph's normalized SVG paths into a directly editable font-unit
 * Bézier graph (`EditableGlyphGraph`), elevating `Q` curves cleanly to cubic `C`
 * handles and deduplicating closed contour seams.
 */
export function buildEditableGraphFromGlyph(glyph: GlyphDefinition): EditableGlyphGraph {
  if (!glyph.asset || glyph.asset.normalizedPathData.length === 0) {
    return { contours: [], pathEntryCount: 0 };
  }

  const { scaleX, scaleY, offsetX, offsetY } = glyph.metrics;
  const tx = (rx: number) => rx * scaleX + offsetX;
  const ty = (ry: number) => ry * scaleY + offsetY;

  const cornerKeySet = new Set(glyph.asset.cornerNodeKeys ?? []);
  const savedMeta = glyph.asset.contourMetadata ?? [];
  const contours: EditableContour[] = [];
  let flatIdx = 0;
  for (let pIdx = 0; pIdx < glyph.asset.normalizedPathData.length; pIdx += 1) {
    const subpaths = parseSubpaths(glyph.asset.normalizedPathData[pIdx]);
    for (let sIdx = 0; sIdx < subpaths.length; sIdx += 1) {
      const contour = subpathToEditableContour(subpaths[sIdx], pIdx, sIdx, tx, ty);
      if (contour.nodes.length > 0) {
        if (cornerKeySet.size > 0) {
          for (const node of contour.nodes) {
            if (cornerKeySet.has(nodeCornerCoordKey(node.x, node.y))) {
              node.nodeType = 'corner';
            }
          }
        }
        const existingMeta = savedMeta[flatIdx];
        if (existingMeta) {
          contour.layerMeta = { ...existingMeta };
        }
        flatIdx += 1;
        contours.push(contour);
      }
    }
  }

  return {
    contours,
    pathEntryCount: glyph.asset.normalizedPathData.length,
  };
}

function serializeContourToRawPath(
  contour: EditableContour,
  invX: (fx: number) => number,
  invY: (fy: number) => number,
): string {
  const nodes = contour.nodes;
  if (nodes.length === 0) return '';

  const parts: string[] = [`M ${fmtNum(invX(nodes[0].x))} ${fmtNum(invY(nodes[0].y))}`];
  const segCount = contour.closed ? nodes.length : nodes.length - 1;

  for (let i = 0; i < segCount; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const isClosingSeg = contour.closed && i === nodes.length - 1;

    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);

    if (!hasOut && !hasIn) {
      if (!isClosingSeg) {
        parts.push(`L ${fmtNum(invX(b.x))} ${fmtNum(invY(b.y))}`);
      }
    } else {
      const cp1 = a.handleOut ?? { x: a.x, y: a.y };
      const cp2 = b.handleIn ?? { x: b.x, y: b.y };
      parts.push(
        `C ${fmtNum(invX(cp1.x))} ${fmtNum(invY(cp1.y))} ${fmtNum(invX(cp2.x))} ${fmtNum(invY(cp2.y))} ${fmtNum(invX(b.x))} ${fmtNum(invY(b.y))}`,
      );
    }
  }

  if (contour.closed) {
    parts.push('Z');
  }

  return parts.join(' ');
}

/**
 * Computes exact tight axis-aligned bounding box for raw normalized SVG path strings
 * including true cubic and quadratic Bézier extrema (`B'(t) = 0`).
 */
export function computeExactPathDataBounds(pathData: string[]): BoundingBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  const cubicExtrema1D = (p0: number, p1: number, p2: number, p3: number): number[] => {
    const ts: number[] = [];
    const a = 3 * (-p0 + 3 * p1 - 3 * p2 + p3);
    const b = 6 * (p0 - 2 * p1 + p2);
    const c = 3 * (p1 - p0);
    if (Math.abs(a) < 1e-9) {
      if (Math.abs(b) > 1e-9) {
        const t = -c / b;
        if (t > 0 && t < 1) ts.push(t);
      }
    } else {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        const t1 = (-b + sq) / (2 * a);
        const t2 = (-b - sq) / (2 * a);
        if (t1 > 0 && t1 < 1) ts.push(t1);
        if (t2 > 0 && t2 < 1) ts.push(t2);
      }
    }
    return ts;
  };

  const quadExtremum1D = (p0: number, p1: number, p2: number): number | null => {
    const denom = p0 - 2 * p1 + p2;
    if (Math.abs(denom) < 1e-9) return null;
    const t = (p0 - p1) / denom;
    return t > 0 && t < 1 ? t : null;
  };

  for (const d of pathData) {
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      let cx = sp.startX;
      let cy = sp.startY;
      include(cx, cy);

      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          include(seg.x, seg.y);
          cx = seg.x;
          cy = seg.y;
        } else if (seg.type === 'Q') {
          include(seg.x, seg.y);
          const tx = quadExtremum1D(cx, seg.cx, seg.x);
          if (tx !== null) {
            const mt = 1 - tx;
            include(mt * mt * cx + 2 * mt * tx * seg.cx + tx * tx * seg.x, cy);
          }
          const ty = quadExtremum1D(cy, seg.cy, seg.y);
          if (ty !== null) {
            const mt = 1 - ty;
            include(cx, mt * mt * cy + 2 * mt * ty * seg.cy + ty * ty * seg.y);
          }
          cx = seg.x;
          cy = seg.y;
        } else {
          include(seg.x, seg.y);
          for (const t of cubicExtrema1D(cx, seg.x1, seg.x2, seg.x)) {
            const pt = evalCubic(
              { x: cx, y: cy },
              { x: seg.x1, y: seg.y1 },
              { x: seg.x2, y: seg.y2 },
              { x: seg.x, y: seg.y },
              t,
            );
            include(pt.x, pt.y);
          }
          for (const t of cubicExtrema1D(cy, seg.y1, seg.y2, seg.y)) {
            const pt = evalCubic(
              { x: cx, y: cy },
              { x: seg.x1, y: seg.y1 },
              { x: seg.x2, y: seg.y2 },
              { x: seg.x, y: seg.y },
              t,
            );
            include(pt.x, pt.y);
          }
          cx = seg.x;
          cy = seg.y;
        }
      }
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }

  return {
    minX: roundCoord(minX),
    minY: roundCoord(minY),
    maxX: roundCoord(maxX),
    maxY: roundCoord(maxY),
    width: roundCoord(Math.max(0, maxX - minX)),
    height: roundCoord(Math.max(0, maxY - minY)),
  };
}

/**
 * Serializes an edited font-space `EditableGlyphGraph` back into `normalizedPathData`,
 * tight `boundsInFontUnits`, and updated `leftSideBearing` / `rightSideBearing`.
 */
export function serializeGraphToGlyphAssetUpdate(
  graph: EditableGlyphGraph,
  glyph: GlyphDefinition,
): {
  normalizedPathData: string[];
  boundsInFontUnits: BoundingBox;
  metrics: GlyphMetrics;
  cornerNodeKeys: string[];
  contourMetadata?: ContourLayerMeta[];
} {
  const safeScaleX = Math.abs(glyph.metrics.scaleX) < 1e-6 ? 1 : glyph.metrics.scaleX;
  const safeScaleY = Math.abs(glyph.metrics.scaleY) < 1e-6 ? 1 : glyph.metrics.scaleY;
  const invX = (fx: number) => (fx - glyph.metrics.offsetX) / safeScaleX;
  const invY = (fy: number) => (fy - glyph.metrics.offsetY) / safeScaleY;

  const grouped = new Map<number, Array<{ pathStr: string; meta: ContourLayerMeta | undefined }>>();
  const cornerNodeKeys: string[] = [];
  for (const contour of graph.contours) {
    if (contour.nodes.length === 0) continue;
    for (const node of contour.nodes) {
      if (node.nodeType === 'corner' && inferNodeType(node) === 'smooth') {
        cornerNodeKeys.push(nodeCornerCoordKey(node.x, node.y));
      }
    }
    const pathStr = serializeContourToRawPath(contour, invX, invY);
    if (!pathStr) continue;
    const list = grouped.get(contour.pathIndex) ?? [];
    list.push({ pathStr, meta: contour.layerMeta });
    grouped.set(contour.pathIndex, list);
  }

  const normalizedPathData: string[] = [];
  const orderedMeta: ContourLayerMeta[] = [];
  let hasCustomMeta = false;
  const indices = [...grouped.keys()].sort((a, b) => a - b);
  let flatIdx = 0;
  for (const pIdx of indices) {
    const entries = grouped.get(pIdx) ?? [];
    const joined = entries.map((e) => e.pathStr).join(' ').trim();
    if (!joined) continue;
    normalizedPathData.push(joined);
    for (const entry of entries) {
      const m = entry.meta ?? {
        id: `layer_c_${flatIdx + 1}`,
        name: `Contour ${flatIdx + 1}`,
        visible: true,
        locked: false,
        exportable: true,
      };
      if (
        m.visible === false ||
        m.locked === true ||
        m.exportable === false ||
        m.name !== `Contour ${flatIdx + 1}` ||
        Boolean(m.groupId) ||
        Boolean(m.groupName) ||
        Boolean(m.sourceSpineId)
      ) {
        hasCustomMeta = true;
      }
      orderedMeta.push({ ...m });
      flatIdx += 1;
    }
  }

  const boundsInFontUnits = computeExactPathDataBounds(normalizedPathData);
  const tMinX = Math.min(
    boundsInFontUnits.minX * glyph.metrics.scaleX + glyph.metrics.offsetX,
    boundsInFontUnits.maxX * glyph.metrics.scaleX + glyph.metrics.offsetX,
  );
  const tMaxX = Math.max(
    boundsInFontUnits.minX * glyph.metrics.scaleX + glyph.metrics.offsetX,
    boundsInFontUnits.maxX * glyph.metrics.scaleX + glyph.metrics.offsetX,
  );
  const tWidth = Math.max(0, tMaxX - tMinX);
  const lsb = Math.round(tMinX);
  const rsb = calculateRightSideBearing(glyph.metrics.advanceWidth, lsb, tWidth);

  return {
    normalizedPathData,
    boundsInFontUnits,
    metrics: {
      ...glyph.metrics,
      leftSideBearing: lsb,
      rightSideBearing: rsb,
    },
    cornerNodeKeys,
    contourMetadata: hasCustomMeta ? orderedMeta : undefined,
  };
}

export function buildGlyphAssetForOutline(
  glyph: Pick<GlyphDefinition, 'asset' | 'productionName'>,
  normalizedPathData: string[],
  boundsInFontUnits?: BoundingBox,
  cornerNodeKeys?: string[],
  contourMetadata?: ContourLayerMeta[] | null,
  liveSpines?: GlyphAsset['liveSpines'] | null,
): GlyphAsset {
  const resolvedMeta =
    contourMetadata !== undefined
      ? contourMetadata && contourMetadata.length > 0
        ? contourMetadata.map((m) => ({ ...m }))
        : undefined
      : glyph.asset?.contourMetadata?.map((m) => ({ ...m }));

  const resolvedSpines =
    liveSpines !== undefined
      ? liveSpines && liveSpines.length > 0
        ? liveSpines
        : undefined
      : glyph.asset?.liveSpines;

  if (glyph.asset) {
    return {
      ...glyph.asset,
      normalizedPathData: [...normalizedPathData],
      boundsInFontUnits: boundsInFontUnits
        ? { ...boundsInFontUnits }
        : { ...glyph.asset.boundsInFontUnits },
      cornerNodeKeys:
        cornerNodeKeys !== undefined
          ? cornerNodeKeys.length > 0
            ? [...cornerNodeKeys]
            : undefined
          : glyph.asset.cornerNodeKeys,
      contourMetadata: resolvedMeta,
      liveSpines: resolvedSpines,
    };
  }
  return {
    id: `asset_draw_${Date.now().toString(36)}`,
    originalFilename: `${glyph.productionName}.svg`,
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: [...normalizedPathData],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: boundsInFontUnits
      ? { ...boundsInFontUnits }
      : { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    warnings: [],
    cornerNodeKeys: cornerNodeKeys && cornerNodeKeys.length > 0 ? [...cornerNodeKeys] : undefined,
    contourMetadata: resolvedMeta,
    liveSpines: resolvedSpines,
  };
}

export function buildDrawnGlyphPatch(
  graph: EditableGlyphGraph,
  glyph: GlyphDefinition,
): Pick<GlyphDefinition, 'status' | 'asset' | 'metrics'> {
  const update = serializeGraphToGlyphAssetUpdate(graph, glyph);
  return {
    status: glyph.status === 'empty' ? 'imported' : glyph.status,
    asset: buildGlyphAssetForOutline(
      glyph,
      update.normalizedPathData,
      update.boundsInFontUnits,
      update.cornerNodeKeys,
      update.contourMetadata ?? null,
    ),
    metrics: update.metrics,
  };
}
