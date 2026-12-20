import type { Point2D } from '../../nodeToolEngine';
import type { EditableGlyphGraph } from '../../nodeToolEngine';

export type BooleanOperationKind = 'union' | 'subtract' | 'intersect' | 'exclude';

export interface UnionPathsResult {
  normalizedPathData: string[];
  changed: boolean;
  beforeContourCount: number;
  afterContourCount: number;
  beforeNodeCount: number;
  afterNodeCount: number;
  intersectionCount: number;
}

export interface UnionGraphResult {
  graph: EditableGlyphGraph;
  changed: boolean;
  beforeContourCount: number;
  afterContourCount: number;
  beforeNodeCount: number;
  afterNodeCount: number;
  intersectionCount: number;
  operation?: BooleanOperationKind;
}

export type BooleanGraphResult = UnionGraphResult;

export const FLATNESS_TOLERANCE = 0.05;
export const MAX_SUBDIV_DEPTH = 9;
export const WELD_TOLERANCE = 2e-3;
export const AREA_EPSILON = 0.1;

export interface OrigSegmentSpec {
  origSegId: number;
  contourIdx: number;
  isCurve: boolean;
  p0: Point2D;
  p1: Point2D;
  p2: Point2D;
  p3: Point2D;
}

export interface FlatSubSeg {
  id: number;
  contourIdx: number;
  a: Point2D;
  b: Point2D;
  origSegId: number;
  t0: number;
  t1: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ElemSegment {
  fromV: number;
  toV: number;
  origSegId: number;
  t0: number;
  t1: number;
  contourIdx: number;
}

export interface DirectedBoundaryEdge {
  id: number;
  fromV: number;
  toV: number;
  origSegId: number;
  t0: number;
  t1: number;
  reversed: boolean;
  used: boolean;
}
