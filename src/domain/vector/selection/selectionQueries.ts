import { isContourLocked, isContourVisible } from '../../glyphLayers';
import type {
  EditableContour,
  EditableGlyphGraph,
} from '../../nodeTool/nodeGraphCodec';
import type { BoundingBox, LiveSpineStroke } from '../../types';
import type { GlyphLiveSpinePatch } from '../liveSpineSync';
import { round2 } from '../vectorShapesAndPen';

export interface CanvasSelectableObject {
  /** Stable logical ID: `"spine:<spineId>"` for Live Spines, `"contour:<contourId>"` for manual contours. */
  id: string;
  kind: 'spine' | 'contour';
  spineId?: string;
  contourIds: string[];
  name: string;
  visible: boolean;
  locked: boolean;
  exportable: boolean;
  bounds: BoundingBox;
  /** Combined SVG path `d` in Y-up font-unit coordinates for accurate hit-testing & selection outlines. */
  svgPathD: string;
}

export interface CanvasClipboardPayload {
  sourceGlyphId: string;
  contours: EditableContour[];
  spines: LiveSpineStroke[];
}

export interface CanvasObjectsMutationResult {
  nextGraph: EditableGlyphGraph;
  nextSpines: LiveSpineStroke[];
  resultObjectIds: string[];
  patch: GlyphLiveSpinePatch;
  changed: boolean;
}

export function makeSpineObjectId(spineId: string): string {
  return `spine:${spineId}`;
}

export function makeContourObjectId(contourId: string): string {
  return `contour:${contourId}`;
}

function contourToSvgPathD(contour: EditableContour): string {
  const nodes = contour.nodes;
  if (nodes.length === 0) return '';
  const parts: string[] = [`M ${round2(nodes[0].x)} ${round2(nodes[0].y)}`];
  const segCount = contour.closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const hasOut = Boolean(a.handleOut);
    const hasIn = Boolean(b.handleIn);
    if (!hasOut && !hasIn) {
      if (!(contour.closed && i === nodes.length - 1)) {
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
  if (contour.closed) parts.push('Z');
  return parts.join(' ');
}

function computeContoursBounds(contours: readonly EditableContour[]): BoundingBox | null {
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

  for (const c of contours) {
    const n = c.nodes.length;
    if (n === 0) continue;
    for (let i = 0; i < n; i += 1) {
      const a = c.nodes[i];
      include(a.x, a.y);
      if (i < n - 1 || c.closed) {
        const b = c.nodes[(i + 1) % n];
        if (a.handleOut || b.handleIn) {
          const p0 = { x: a.x, y: a.y };
          const p1 = a.handleOut ?? p0;
          const p3 = { x: b.x, y: b.y };
          const p2 = b.handleIn ?? p3;
          for (let k = 1; k < 8; k += 1) {
            const t = k / 8;
            const mt = 1 - t;
            const x =
              mt * mt * mt * p0.x +
              3 * mt * mt * t * p1.x +
              3 * mt * t * t * p2.x +
              t * t * t * p3.x;
            const y =
              mt * mt * mt * p0.y +
              3 * mt * mt * t * p1.y +
              3 * mt * t * t * p2.y +
              t * t * t * p3.y;
            include(x, y);
          }
        }
      }
    }
  }

  if (!Number.isFinite(minX)) return null;
  return {
    minX: round2(minX),
    minY: round2(minY),
    maxX: round2(maxX),
    maxY: round2(maxY),
    width: round2(Math.max(0, maxX - minX)),
    height: round2(Math.max(0, maxY - minY)),
  };
}

/**
 * Extracts all logical selectable objects (Live Spines grouped by `sourceSpineId`,
 * plus individual manual contours) in Y-up font-unit coordinates.
 */
export function extractCanvasSelectableObjects(
  editableGraph: EditableGlyphGraph | null,
  fontLiveSpines: readonly LiveSpineStroke[],
): CanvasSelectableObject[] {
  if (!editableGraph || editableGraph.contours.length === 0) return [];

  const spineMap = new Map<string, LiveSpineStroke>();
  for (const sp of fontLiveSpines) {
    spineMap.set(sp.id, sp);
  }

  const spineContoursMap = new Map<string, EditableContour[]>();
  const orderedKeys: Array<
    { kind: 'spine'; spineId: string } | { kind: 'contour'; contour: EditableContour; idx: number }
  > = [];

  for (let i = 0; i < editableGraph.contours.length; i += 1) {
    const contour = editableGraph.contours[i];
    const sourceSpineId = contour.layerMeta?.sourceSpineId;
    if (sourceSpineId && spineMap.has(sourceSpineId)) {
      if (!spineContoursMap.has(sourceSpineId)) {
        spineContoursMap.set(sourceSpineId, []);
        orderedKeys.push({ kind: 'spine', spineId: sourceSpineId });
      }
      spineContoursMap.get(sourceSpineId)!.push(contour);
    } else {
      orderedKeys.push({ kind: 'contour', contour, idx: i });
    }
  }

  const objects: CanvasSelectableObject[] = [];
  for (const entry of orderedKeys) {
    if (entry.kind === 'spine') {
      const spine = spineMap.get(entry.spineId)!;
      const contours = spineContoursMap.get(entry.spineId) ?? [];
      const bounds = computeContoursBounds(contours);
      if (!bounds) continue;
      objects.push({
        id: makeSpineObjectId(spine.id),
        kind: 'spine',
        spineId: spine.id,
        contourIds: contours.map((c) => c.id),
        name: spine.name,
        visible: spine.visible !== false && contours.some((c) => isContourVisible(c)),
        locked: Boolean(spine.locked) || contours.every((c) => isContourLocked(c)),
        exportable: spine.exportable !== false,
        bounds,
        svgPathD: contours.map(contourToSvgPathD).filter(Boolean).join(' '),
      });
    } else {
      const { contour, idx } = entry;
      const bounds = computeContoursBounds([contour]);
      if (!bounds) continue;
      objects.push({
        id: makeContourObjectId(contour.id),
        kind: 'contour',
        contourIds: [contour.id],
        name: contour.layerMeta?.name || `Contour ${idx + 1}`,
        visible: isContourVisible(contour),
        locked: isContourLocked(contour),
        exportable: contour.layerMeta ? contour.layerMeta.exportable !== false : true,
        bounds,
        svgPathD: contourToSvgPathD(contour),
      });
    }
  }

  return objects;
}

/**
 * Computes the union bounding box of the selected objects in font-unit coordinates.
 */
export function computeObjectsBoundingBox(
  objects: readonly CanvasSelectableObject[],
  selectedObjectIds: ReadonlySet<string>,
): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const obj of objects) {
    if (!selectedObjectIds.has(obj.id) || !obj.visible) continue;
    if (obj.bounds.minX < minX) minX = obj.bounds.minX;
    if (obj.bounds.minY < minY) minY = obj.bounds.minY;
    if (obj.bounds.maxX > maxX) maxX = obj.bounds.maxX;
    if (obj.bounds.maxY > maxY) maxY = obj.bounds.maxY;
  }

  if (!Number.isFinite(minX)) return null;
  return {
    minX: round2(minX),
    minY: round2(minY),
    maxX: round2(maxX),
    maxY: round2(maxY),
    width: round2(Math.max(0, maxX - minX)),
    height: round2(Math.max(0, maxY - minY)),
  };
}

/**
 * Returns IDs of all visible, unlocked objects whose bounding box intersects the marquee rectangle.
 */
export function selectObjectsInMarquee(
  objects: readonly CanvasSelectableObject[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  return objects
    .filter((obj) => {
      if (!obj.visible || obj.locked) return false;
      return !(
        obj.bounds.maxX < minX ||
        obj.bounds.minX > maxX ||
        obj.bounds.maxY < minY ||
        obj.bounds.minY > maxY
      );
    })
    .map((obj) => obj.id);
}

/**
 * Collects sibling-object alignment snap targets (left/center/right X and bottom/center/top Y)
 * from all UNSELECTED visible objects in the glyph for Illustrator/Figma-style smart alignment.
 */
export function collectSiblingObjectSnapGuides(
  objects: readonly CanvasSelectableObject[],
  selectedObjectIds: ReadonlySet<string>,
): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  for (const obj of objects) {
    if (!obj.visible || selectedObjectIds.has(obj.id)) continue;
    x.push(obj.bounds.minX, (obj.bounds.minX + obj.bounds.maxX) * 0.5, obj.bounds.maxX);
    y.push(obj.bounds.minY, (obj.bounds.minY + obj.bounds.maxY) * 0.5, obj.bounds.maxY);
  }
  return { x, y };
}
