import { isContourEditable } from '../../glyphLayers';
import { buildEditableGraphFromGlyph } from '../../nodeTool/nodeGraphCodec';
import type { EditableContour, EditableGlyphGraph } from '../../nodeToolEngine';
import {
  analyzeGlyphWinding,
  autoFixGlyphWinding,
  serializeSubpaths,
  type ParsedSubpath,
} from '../../pathGeometry';
import type { GlyphDefinition } from '../../types';
import { cloneGraph } from '../vectorShapesAndPen';
import {
  AREA_EPSILON,
  type BooleanOperationKind,
  type DirectedBoundaryEdge,
  type UnionGraphResult,
  type UnionPathsResult,
} from './booleanTypes';
import {
  editableContourToSubpath,
  extractSimpleClosedCycles,
  reconstructContourFromCycle,
} from './cycleReconstruction';
import {
  buildDedupedElementaryEdges,
  computePairwiseSegmentSplits,
  findSafeNormalProbeDist,
  flattenContoursToSegments,
} from './planarSubdivision';
import {
  buildOperandGroups,
  createSolidMembershipClassifier,
} from './booleanMembership';
import {
  alignContoursWindingByStrictNesting,
  cloneNodeContour,
  computePolygonBounds,
  computePolygonSignedArea,
  countGraphNodes,
  detectPolygonSelfIntersection,
  hasAnyContourOverlapOrSelfIntersection,
  isPolygonStrictlyContained,
  sampleContourPolyline,
  type SampledContourEntry,
} from './polygonPredicates';

function getTargetContourIds(graph: EditableGlyphGraph, targetNodeIds?: string[]): Set<string> {
  if (!targetNodeIds || targetNodeIds.length === 0) {
    return new Set(graph.contours.map((c) => c.id));
  }
  const nodeSet = new Set(targetNodeIds);
  const matching = new Set<string>();
  for (const c of graph.contours) {
    if (c.nodes.some((n) => nodeSet.has(n.id))) {
      matching.add(c.id);
    }
  }
  return matching.size > 0 ? matching : new Set(graph.contours.map((c) => c.id));
}

export function booleanOpGlyphGraphContours(
  graph: EditableGlyphGraph,
  options?: {
    targetNodeIds?: string[];
    rule?: BooleanOperationKind | 'evenodd';
    groupRules?: Array<'nonzero' | 'evenodd'>;
  },
): UnionGraphResult {
  const rule = options?.rule ?? 'union';
  const operationLabel: BooleanOperationKind = rule === 'evenodd' ? 'exclude' : rule;
  const groupRules = options?.groupRules;
  const beforeContourCount = graph.contours.length;
  const beforeNodeCount = countGraphNodes(graph.contours);
  const targetIds = getTargetContourIds(graph, options?.targetNodeIds);

  const untouchedContours: EditableContour[] = [];
  const workingRaw: EditableContour[] = [];

  for (const contour of graph.contours) {
    const cloned = cloneNodeContour(contour);
    let hasNonFiniteAnchor = false;
    for (const nd of cloned.nodes) {
      if (!Number.isFinite(nd.x) || !Number.isFinite(nd.y)) {
        hasNonFiniteAnchor = true;
        break;
      }
      if (nd.handleIn && (!Number.isFinite(nd.handleIn.x) || !Number.isFinite(nd.handleIn.y))) {
        nd.handleIn = null;
      }
      if (nd.handleOut && (!Number.isFinite(nd.handleOut.x) || !Number.isFinite(nd.handleOut.y))) {
        nd.handleOut = null;
      }
    }
    if (hasNonFiniteAnchor) continue;
    const hasCurve = cloned.nodes.some((n) => Boolean(n.handleIn || n.handleOut));
    const minNodes = hasCurve ? 2 : 3;
    if (
      !targetIds.has(cloned.id) ||
      !isContourEditable(cloned) ||
      !cloned.closed ||
      cloned.nodes.length < minNodes
    ) {
      untouchedContours.push(cloned);
    } else {
      workingRaw.push(cloned);
    }
  }

  const unchanged = (intersectionCount = 0): UnionGraphResult => ({
    graph: cloneGraph(graph),
    changed: false,
    beforeContourCount,
    afterContourCount: beforeContourCount,
    beforeNodeCount,
    afterNodeCount: beforeNodeCount,
    intersectionCount,
    operation: operationLabel,
  });

  const requiresPair = rule === 'subtract' || rule === 'intersect';
  if (workingRaw.length === 0 || (requiresPair && workingRaw.length < 2)) {
    return unchanged();
  }

  const rawPolyEntries: SampledContourEntry[] = workingRaw.map((c) => {
    const poly = sampleContourPolyline(c, 0.25);
    return {
      contour: c,
      poly,
      bounds: computePolygonBounds(poly),
      area: computePolygonSignedArea(poly),
      hasSelfIntersection: detectPolygonSelfIntersection(poly),
    };
  });

  const validIndices: number[] = [];
  for (let i = 0; i < rawPolyEntries.length; i += 1) {
    const e = rawPolyEntries[i];
    if (e.poly.length >= 3 && (Math.abs(e.area) > AREA_EPSILON || e.hasSelfIntersection)) {
      validIndices.push(i);
    }
  }
  const droppedDegenerateCount = workingRaw.length - validIndices.length;
  const polyEntries = validIndices.map((idx) => rawPolyEntries[idx]);
  const activeWorking = validIndices.map((idx) => workingRaw[idx]);
  workingRaw.length = 0;
  workingRaw.push(...activeWorking);

  if (workingRaw.length === 0 || (requiresPair && workingRaw.length < 2)) {
    if (droppedDegenerateCount > 0 && !requiresPair && untouchedContours.length > 0) {
      return {
        graph: {
          contours: untouchedContours,
          pathEntryCount: Math.max(graph.pathEntryCount, untouchedContours.length),
        },
        changed: true,
        beforeContourCount,
        afterContourCount: untouchedContours.length,
        beforeNodeCount,
        afterNodeCount: countGraphNodes(untouchedContours),
        intersectionCount: 0,
        operation: operationLabel,
      };
    }
    return unchanged();
  }

  const depths = polyEntries.map(() => 0);
  for (let i = 0; i < polyEntries.length; i += 1) {
    const a = polyEntries[i];
    if (!a.bounds || a.poly.length < 3 || Math.abs(a.area) <= AREA_EPSILON) continue;
    for (let j = 0; j < polyEntries.length; j += 1) {
      if (i === j) continue;
      const b = polyEntries[j];
      if (!b.bounds || b.poly.length < 3 || Math.abs(b.area) <= Math.abs(a.area) + AREA_EPSILON) {
        continue;
      }
      if (isPolygonStrictlyContained(a.poly, a.bounds, b.poly, b.bounds)) {
        depths[i] += 1;
      }
    }
  }
  const roles: Array<'outer' | 'counter'> = depths.map((d) => (d % 2 === 1 ? 'counter' : 'outer'));

  const hasAnyOverlapOrSelf = hasAnyContourOverlapOrSelfIntersection(polyEntries, groupRules);
  if ((rule === 'union' || rule === 'evenodd') && !hasAnyOverlapOrSelf) {
    const { contours: aligned, reversedCount } = alignContoursWindingByStrictNesting(workingRaw);
    if (reversedCount === 0 && droppedDegenerateCount === 0) {
      return unchanged();
    }
    const merged = [...untouchedContours, ...aligned];
    return {
      graph: {
        contours: merged,
        pathEntryCount: Math.max(graph.pathEntryCount, merged.length),
      },
      changed: true,
      beforeContourCount,
      afterContourCount: merged.length,
      beforeNodeCount,
      afterNodeCount: countGraphNodes(merged),
      intersectionCount: 0,
      operation: operationLabel,
    };
  }

  // Step 1-3: Flatten, compute intersections, weld vertices & deduplicate edges
  const { origSpecs, flatSegs, contourPolysHighRes } = flattenContoursToSegments(workingRaw, roles);
  const { segSplits, intersectionCount } = computePairwiseSegmentSplits(flatSegs);
  const { vertices, dedupedEdges } = buildDedupedElementaryEdges(flatSegs, segSplits);

  // Step 4: Planar solid membership classification
  const operandGroups = buildOperandGroups(workingRaw, polyEntries, rule);
  const isPointFilled = createSolidMembershipClassifier(
    workingRaw,
    contourPolysHighRes,
    operandGroups,
    rule,
    groupRules,
  );

  const boundaryEdges: DirectedBoundaryEdge[] = [];
  for (let i = 0; i < dedupedEdges.length; i += 1) {
    const e = dedupedEdges[i];
    const u = vertices[e.fromV];
    const v = vertices[e.toV];
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;

    const midX = (u.x + v.x) * 0.5;
    const midY = (u.y + v.y) * 0.5;
    const nx = -dy / len;
    const ny = dx / len;
    const probeDist = findSafeNormalProbeDist(midX, midY, len, dedupedEdges, i, vertices);

    const leftFilled = isPointFilled({ x: midX + nx * probeDist, y: midY + ny * probeDist });
    const rightFilled = isPointFilled({ x: midX - nx * probeDist, y: midY - ny * probeDist });

    if (leftFilled && !rightFilled) {
      boundaryEdges.push({
        id: boundaryEdges.length,
        fromV: e.fromV,
        toV: e.toV,
        origSegId: e.origSegId,
        t0: e.t0,
        t1: e.t1,
        reversed: false,
        used: false,
      });
    } else if (!leftFilled && rightFilled) {
      boundaryEdges.push({
        id: boundaryEdges.length,
        fromV: e.toV,
        toV: e.fromV,
        origSegId: e.origSegId,
        t0: e.t0,
        t1: e.t1,
        reversed: true,
        used: false,
      });
    }
  }

  // Step 5-6: Trace cycles, reconstruct curves & align final winding
  const cycles = extractSimpleClosedCycles(boundaryEdges, vertices);
  const stamp = Date.now().toString(36);
  let nextPathIdx = untouchedContours.reduce((m, c) => Math.max(m, c.pathIndex), -1) + 1;
  const reconstructed: EditableContour[] = [];

  for (let idx = 0; idx < cycles.length; idx += 1) {
    const cId = `${rule}_${stamp}_${idx}`;
    const contour = reconstructContourFromCycle(
      cycles[idx],
      vertices,
      origSpecs,
      cId,
      nextPathIdx,
      0,
    );
    if (contour) {
      reconstructed.push(contour);
      nextPathIdx += 1;
    }
  }

  const { contours: alignedResult } = alignContoursWindingByStrictNesting(reconstructed);
  if (alignedResult.length === 0) {
    return unchanged(intersectionCount);
  }

  const allWorkingNonExportable = workingRaw.every((c) => c.layerMeta?.exportable === false);
  const decoratedResult = allWorkingNonExportable
    ? alignedResult.map((c, idx) => ({
        ...c,
        layerMeta: {
          id: `layer_${rule}_${stamp}_${idx}`,
          name: `Contour ${untouchedContours.length + idx + 1}`,
          visible: true,
          locked: false,
          exportable: false,
        },
      }))
    : alignedResult;

  const finalContours = [...untouchedContours, ...decoratedResult];
  return {
    graph: {
      contours: finalContours,
      pathEntryCount: Math.max(graph.pathEntryCount, nextPathIdx),
    },
    changed: true,
    beforeContourCount,
    afterContourCount: finalContours.length,
    beforeNodeCount,
    afterNodeCount: countGraphNodes(finalContours),
    intersectionCount,
    operation: operationLabel,
  };
}

export function runNormalizedPathBoolean(
  normalizedPathData: string[],
  rule: 'union' | 'evenodd',
  groupRules?: Array<'nonzero' | 'evenodd'>,
): UnionPathsResult {
  if (normalizedPathData.length === 0) {
    return {
      normalizedPathData: [],
      changed: false,
      beforeContourCount: 0,
      afterContourCount: 0,
      beforeNodeCount: 0,
      afterNodeCount: 0,
      intersectionCount: 0,
    };
  }

  const syntheticGlyph: GlyphDefinition = {
    id: '__boolean_tmp__',
    productionName: '__boolean_tmp__',
    category: 'arabic_letters',
    baseChar: '',
    referenceDisplay: '',
    unicode: null,
    baseUnicode: null,
    arabicName: '',
    transliteration: '',
    joiningType: 'non_joining',
    form: 'isolated',
    openTypeFeature: null,
    required: false,
    status: 'imported',
    asset: {
      id: '__boolean_asset__',
      originalFilename: 'boolean.svg',
      importedAt: '',
      rawSvg: '',
      normalizedPathData: [...normalizedPathData],
      fillRule: rule === 'evenodd' ? 'evenodd' : 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      warnings: [],
    },
    metrics: {
      advanceWidth: 600,
      leftSideBearing: 0,
      rightSideBearing: 0,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '',
  };

  const graph = buildEditableGraphFromGlyph(syntheticGlyph);
  const res = booleanOpGlyphGraphContours(graph, { rule, groupRules });

  if (!res.changed) {
    const reportBefore = analyzeGlyphWinding(normalizedPathData);
    if (reportBefore.hasWindingIssues) {
      const fixed = autoFixGlyphWinding(normalizedPathData);
      const countNodes = res.beforeNodeCount;
      return {
        normalizedPathData: fixed.fixedPathData,
        changed: fixed.changedCount > 0,
        beforeContourCount: fixed.reportBefore.closedCount,
        afterContourCount: fixed.reportAfter.closedCount,
        beforeNodeCount: countNodes,
        afterNodeCount: countNodes,
        intersectionCount: 0,
      };
    }
    return {
      normalizedPathData: [...normalizedPathData],
      changed: false,
      beforeContourCount: res.beforeContourCount,
      afterContourCount: res.afterContourCount,
      beforeNodeCount: res.beforeNodeCount,
      afterNodeCount: res.afterNodeCount,
      intersectionCount: 0,
    };
  }

  const grouped = new Map<number, ParsedSubpath[]>();
  for (const c of res.graph.contours) {
    const sp = editableContourToSubpath(c);
    if (sp.segments.length === 0) continue;
    const list = grouped.get(c.pathIndex) ?? [];
    list.push(sp);
    grouped.set(c.pathIndex, list);
  }
  const indices = [...grouped.keys()].sort((a, b) => a - b);
  const outPaths = indices
    .map((pIdx) => serializeSubpaths(grouped.get(pIdx)!).trim())
    .filter(Boolean);

  return {
    normalizedPathData: outPaths,
    changed: true,
    beforeContourCount: res.beforeContourCount,
    afterContourCount: res.afterContourCount,
    beforeNodeCount: res.beforeNodeCount,
    afterNodeCount: res.afterNodeCount,
    intersectionCount: res.intersectionCount,
  };
}
