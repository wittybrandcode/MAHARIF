import type { EditableGlyphGraph } from '../nodeToolEngine';
import {
  booleanOpGlyphGraphContours,
  runNormalizedPathBoolean,
} from './boolean/booleanSolver';
import type {
  BooleanGraphResult,
  BooleanOperationKind,
  UnionGraphResult,
  UnionPathsResult,
} from './boolean/booleanTypes';

export type {
  BooleanGraphResult,
  BooleanOperationKind,
  UnionGraphResult,
  UnionPathsResult,
};

/**
 * Resolves all self-intersections (figure-8 / bowties, overlapping loops) and
 * pairwise contour overlaps via planar subdivision and non-zero winding union,
 * returning clean CCW outer contours and CW counter holes while preserving cubic Bézier curves.
 */
export function unionGlyphGraphContours(
  graph: EditableGlyphGraph,
  options?: { targetNodeIds?: string[] },
): UnionGraphResult {
  return booleanOpGlyphGraphContours(graph, { ...options, rule: 'union' });
}

/**
 * Applies a planar Bézier Boolean operation (`union`, `subtract`, `intersect`, or `exclude`)
 * across editable contours in `graph` (or the subset matching `targetNodeIds`), preserving
 * locked/hidden contours untouched and outputting CFF-valid CCW outer / CW hole contours.
 */
export function applyBooleanOpToGraph(
  graph: EditableGlyphGraph,
  operation: BooleanOperationKind,
  options?: { targetNodeIds?: string[] },
): BooleanGraphResult {
  return booleanOpGlyphGraphContours(graph, { ...options, rule: operation });
}

/**
 * Convenience wrapper performing planar Boolean Union / Remove Overlap directly on
 * normalized CFF `normalizedPathData: string[]` arrays without mutating open paths.
 */
export function unionNormalizedPaths(normalizedPathData: string[]): UnionPathsResult {
  return runNormalizedPathBoolean(normalizedPathData, 'union');
}

/**
 * Converts SVG paths authored with `fill-rule="evenodd"` into geometrically equivalent
 * OpenType `nonzero` contours (CCW outer solids, CW counter holes, with self-intersections
 * and parity holes split into clean simple cycles).
 */
export function convertEvenOddPathsToNonZero(normalizedPathData: string[]): UnionPathsResult {
  return runNormalizedPathBoolean(normalizedPathData, 'evenodd');
}

/**
 * Computes the planar union of two independent SVG paint layers (`pathGroupA` with `ruleA`
 * and `pathGroupB` with `ruleB`), preserving solid overlap when one shape encloses another.
 */
export function unionTwoNormalizedPathGroups(
  pathGroupA: string,
  pathGroupB: string,
  ruleA: 'nonzero' | 'evenodd' = 'nonzero',
  ruleB: 'nonzero' | 'evenodd' = 'nonzero',
): UnionPathsResult {
  return runNormalizedPathBoolean([pathGroupA, pathGroupB], 'union', [ruleA, ruleB]);
}
