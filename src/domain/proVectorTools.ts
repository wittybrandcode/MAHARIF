export type { PenDraftPoint, ShapePrimitiveKind } from './vector/vectorShapesAndPen';

export {
  appendContourToGraph,
  buildShapeContour,
  computeContourSignedArea,
  createContourFromPenPoints,
  reverseEditableContour,
} from './vector/vectorShapesAndPen';

export { findLineGraphIntersections, sliceGraphWithLine } from './vector/vectorKnife';

export type { GeometryTransformOptions } from './vector/vectorGeometryOps';

export {
  addExtremaToGraph,
  duplicateContoursInGraph,
  retractHandlesOnNodes,
  roundGraphCoordinates,
  toggleSegmentCurveType,
  transformGraphGeometry,
} from './vector/vectorGeometryOps';

export type {
  BooleanGraphResult,
  BooleanOperationKind,
  UnionGraphResult,
  UnionPathsResult,
} from './vector/vectorBooleanOps';

export {
  applyBooleanOpToGraph,
  convertEvenOddPathsToNonZero,
  unionGlyphGraphContours,
  unionNormalizedPaths,
} from './vector/vectorBooleanOps';

export type {
  SimplifyGraphOptions,
  SimplifyGraphResult,
} from './vector/vectorSimplify';

export {
  cleanDegenerateNodes,
  simplifyContour,
  simplifyGraphContours,
} from './vector/vectorSimplify';

export type {
  CubicDerivativeSample,
  CurvatureCombOptions,
  CurvatureCombSegment,
  CurvatureCombTooth,
  CurveDiagnosticsReport,
  CurveInflectionDiagnostic,
  CurveKinkDiagnostic,
} from './vector/vectorCurvature';

export {
  computeGraphCurvatureComb,
  detectGraphCurveDiagnostics,
  evaluateCubicDerivatives,
} from './vector/vectorCurvature';

export type {
  CalligraphicNibPreset,
  CalligraphicNibSettings,
  CalligraphicPresetId,
  ExpandGraphStrokesResult,
} from './vector/vectorCalligraphy';

export {
  CALLIGRAPHIC_NIB_PRESETS,
  DEFAULT_CALLIGRAPHIC_NIB,
  buildCalligraphicPreviewSvgPath,
  computeNibSupportVector,
  expandContourStroke,
  expandGraphStrokes,
  expandPenDraftToContours,
  expandPolylineWithNib,
  normalizeNibSettings,
} from './vector/vectorCalligraphy';
