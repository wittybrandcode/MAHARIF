import type { EditableContour, EditableGlyphGraph, EditableNode } from '../nodeToolEngine';
import { analyzeGlyphWinding } from '../pathGeometry';
import {
  cloneGraph,
  cloneNode,
  dist,
  inferNodeType,
  reverseEditableContour,
  round2,
} from './vectorShapesAndPen';

export interface CleanUpPathOptions {
  /** Minimum handle length below which a handle is stripped as zero-length/degenerate (default 0.5u). */
  handleEpsilon?: number;
  /** Maximum distance between consecutive nodes to merge as duplicates (default 0.75u). */
  duplicateEpsilon?: number;
  /** Whether to auto-fix reversed outer/counter winding directions (default true). */
  fixWinding?: boolean;
}

export interface CleanUpPathResult {
  graph: EditableGlyphGraph;
  changed: boolean;
  removedDuplicateNodes: number;
  removedZeroHandles: number;
  reversedContours: number;
  totalFixes: number;
}

function isEditableContourForCleanup(contour: EditableContour): boolean {
  if (contour.layerMeta?.sourceSpineId) return false;
  if (contour.layerMeta?.visible === false) return false;
  if (contour.layerMeta?.locked) return false;
  return true;
}

function serializeContourFontPath(contour: EditableContour): string {
  const nodes = contour.nodes;
  if (nodes.length === 0) return '';
  const parts: string[] = [`M ${round2(nodes[0].x)} ${round2(nodes[0].y)}`];
  const segCount = contour.closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    if (a.handleOut || b.handleIn) {
      const c1 = a.handleOut ?? a;
      const c2 = b.handleIn ?? b;
      parts.push(
        `C ${round2(c1.x)} ${round2(c1.y)} ${round2(c2.x)} ${round2(c2.y)} ${round2(b.x)} ${round2(b.y)}`,
      );
    } else {
      parts.push(`L ${round2(b.x)} ${round2(b.y)}`);
    }
  }
  if (contour.closed) {
    parts.push('Z');
  }
  return parts.join(' ');
}

function stripZeroHandlesOnContour(
  contour: EditableContour,
  handleEpsilon: number,
): { contour: EditableContour; removedZeroHandles: number } {
  let removedZeroHandles = 0;
  const nextNodes: EditableNode[] = contour.nodes.map((raw) => {
    const node = cloneNode(raw);
    let touched = false;
    if (
      node.handleIn &&
      (!Number.isFinite(node.handleIn.x) ||
        !Number.isFinite(node.handleIn.y) ||
        dist(node, node.handleIn) <= handleEpsilon)
    ) {
      node.handleIn = null;
      removedZeroHandles += 1;
      touched = true;
    }
    if (
      node.handleOut &&
      (!Number.isFinite(node.handleOut.x) ||
        !Number.isFinite(node.handleOut.y) ||
        dist(node, node.handleOut) <= handleEpsilon)
    ) {
      node.handleOut = null;
      removedZeroHandles += 1;
      touched = true;
    }
    if (touched) {
      node.nodeType = inferNodeType(node);
    }
    return node;
  });

  if (removedZeroHandles === 0) {
    return { contour, removedZeroHandles: 0 };
  }
  return { contour: { ...contour, nodes: nextNodes }, removedZeroHandles };
}

function removeDuplicateNodesOnContour(
  contour: EditableContour,
  duplicateEpsilon: number,
  handleEpsilon: number,
): { contour: EditableContour; removedDuplicateNodes: number } {
  const minNodes = contour.closed ? 3 : 2;
  if (contour.nodes.length < 2) {
    return { contour, removedDuplicateNodes: 0 };
  }

  let removedDuplicateNodes = 0;
  const kept: EditableNode[] = [cloneNode(contour.nodes[0])];

  for (let i = 1; i < contour.nodes.length; i += 1) {
    const prev = kept[kept.length - 1];
    const curr = cloneNode(contour.nodes[i]);
    const isCoincident = dist(prev, curr) <= duplicateEpsilon;
    const hasLoopHandleBetween =
      (prev.handleOut !== null && dist(prev, prev.handleOut) > handleEpsilon) ||
      (curr.handleIn !== null && dist(curr, curr.handleIn) > handleEpsilon);

    // Only collapse coincident consecutive nodes when no curved loop exists between them
    // and enough nodes remain to preserve contour validity.
    const remainingAfter = kept.length + (contour.nodes.length - 1 - i);
    if (isCoincident && !hasLoopHandleBetween && remainingAfter >= minNodes) {
      prev.handleOut = curr.handleOut ? { ...curr.handleOut } : null;
      prev.nodeType = inferNodeType(prev);
      removedDuplicateNodes += 1;
    } else {
      kept.push(curr);
    }
  }

  // Check closing seam duplicate (last node coincident with first node on closed contours)
  while (contour.closed && kept.length > minNodes) {
    const first = kept[0];
    const last = kept[kept.length - 1];
    const isCoincident = dist(last, first) <= duplicateEpsilon;
    const hasLoopHandleBetween =
      (last.handleOut !== null && dist(last, last.handleOut) > handleEpsilon) ||
      (first.handleIn !== null && dist(first, first.handleIn) > handleEpsilon);
    if (!isCoincident || hasLoopHandleBetween) break;
    first.handleIn = last.handleIn ? { ...last.handleIn } : null;
    first.nodeType = inferNodeType(first);
    kept.pop();
    removedDuplicateNodes += 1;
  }

  if (removedDuplicateNodes === 0) {
    return { contour, removedDuplicateNodes: 0 };
  }
  return { contour: { ...contour, nodes: kept }, removedDuplicateNodes };
}

/**
 * Performs lossless, geometry-preserving path hygiene on all editable contours:
 * 1. Strips zero-length / degenerate Bézier handles (`<= handleEpsilon`).
 * 2. Merges consecutive duplicate / coincident nodes (`<= duplicateEpsilon`) without distorting adjacent curves.
 * 3. Auto-fixes OpenType contour winding order (CCW outer contours, CW inner counters).
 */
export function cleanUpEditableGlyphGraph(
  graph: EditableGlyphGraph,
  options: CleanUpPathOptions = {},
): CleanUpPathResult {
  const handleEpsilon = options.handleEpsilon ?? 0.5;
  const duplicateEpsilon = options.duplicateEpsilon ?? 0.75;
  const fixWinding = options.fixWinding ?? true;

  if (graph.contours.length === 0) {
    return {
      graph,
      changed: false,
      removedDuplicateNodes: 0,
      removedZeroHandles: 0,
      reversedContours: 0,
      totalFixes: 0,
    };
  }

  const working = cloneGraph(graph);
  let removedZeroHandles = 0;
  let removedDuplicateNodes = 0;
  let reversedContours = 0;

  // Passes 1 & 2: Zero-length handles + coincident duplicate nodes on editable contours
  working.contours = working.contours.map((contour) => {
    if (!isEditableContourForCleanup(contour)) return contour;
    const step1 = stripZeroHandlesOnContour(contour, handleEpsilon);
    removedZeroHandles += step1.removedZeroHandles;
    const step2 = removeDuplicateNodesOnContour(step1.contour, duplicateEpsilon, handleEpsilon);
    removedDuplicateNodes += step2.removedDuplicateNodes;
    return step2.contour;
  });

  // Pass 3: Winding order validation & in-place reversal for conflicting contours
  if (fixWinding) {
    const serializedPaths: string[] = [];
    const pathToContourIdx: number[] = [];
    for (let i = 0; i < working.contours.length; i += 1) {
      const c = working.contours[i];
      if (c.layerMeta?.visible === false) continue;
      const d = serializeContourFontPath(c);
      if (!d) continue;
      serializedPaths.push(d);
      pathToContourIdx.push(i);
    }

    if (serializedPaths.length > 0) {
      const report = analyzeGlyphWinding(serializedPaths);
      if (report.hasWindingIssues) {
        const conflictContourIndices = new Set<number>();
        for (const info of report.contours) {
          if (info.hasWindingConflict && info.pathIndex < pathToContourIdx.length) {
            const cIdx = pathToContourIdx[info.pathIndex];
            if (isEditableContourForCleanup(working.contours[cIdx])) {
              conflictContourIndices.add(cIdx);
            }
          }
        }
        if (conflictContourIndices.size > 0) {
          working.contours = working.contours.map((c, idx) => {
            if (!conflictContourIndices.has(idx)) return c;
            reversedContours += 1;
            return reverseEditableContour(c);
          });
        }
      }
    }
  }

  const totalFixes = removedDuplicateNodes + removedZeroHandles + reversedContours;
  if (totalFixes === 0) {
    return {
      graph,
      changed: false,
      removedDuplicateNodes: 0,
      removedZeroHandles: 0,
      reversedContours: 0,
      totalFixes: 0,
    };
  }

  return {
    graph: working,
    changed: true,
    removedDuplicateNodes,
    removedZeroHandles,
    reversedContours,
    totalFixes,
  };
}

/**
 * Pure visibility rule for canvas Smart Snap Guides & sibling alignment lines.
 * Ensures smart guides never obstruct the canvas when Snapping is toggled off or bypassed with Alt.
 */
export function shouldShowSmartGuides(snapEnabled: boolean, altPressed: boolean): boolean {
  return Boolean(snapEnabled && !altPressed);
}

/**
 * Formats a concise bilingual summary string for Clean Up Path notifications.
 */
export function formatPathCleanupSummary(
  result: Pick<
    CleanUpPathResult,
    'changed' | 'removedDuplicateNodes' | 'removedZeroHandles' | 'reversedContours'
  >,
  tr: (en: string, ar: string) => string,
): string {
  if (!result.changed) {
    return tr('Path is already clean', 'المسار نظيف بالفعل');
  }
  const parts: string[] = [];
  if (result.removedDuplicateNodes > 0) {
    parts.push(
      tr(
        `${result.removedDuplicateNodes} duplicate ${result.removedDuplicateNodes === 1 ? 'node' : 'nodes'}`,
        `${result.removedDuplicateNodes} ${result.removedDuplicateNodes === 1 ? 'نقطة مكررة' : 'نقاط مكررة'}`,
      ),
    );
  }
  if (result.removedZeroHandles > 0) {
    parts.push(
      tr(
        `${result.removedZeroHandles} zero ${result.removedZeroHandles === 1 ? 'handle' : 'handles'}`,
        `${result.removedZeroHandles} ${result.removedZeroHandles === 1 ? 'مقبض صفري' : 'مقابض صفرية'}`,
      ),
    );
  }
  if (result.reversedContours > 0) {
    parts.push(
      tr(
        `${result.reversedContours} reversed ${result.reversedContours === 1 ? 'winding' : 'windings'}`,
        `${result.reversedContours} ${result.reversedContours === 1 ? 'اتجاه التفاف معكوس' : 'اتجاهات التفاف معكوسة'}`,
      ),
    );
  }
  return `${tr('Cleaned path:', 'تم تنظيف المسار:')} ${parts.join(' · ')}`;
}
