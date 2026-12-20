export {
  buildGlyphLookupMap,
  detectComponentCycle,
  findComponentDependents,
  findTransitiveDependentGlyphIds,
  glyphHasComponentCycle,
  glyphHasComponents,
  glyphHasOwnArtwork,
  glyphHasResolvedArtwork,
  type CompositeResolutionResult,
  type ResolvedComponentLayer,
} from './glyphComponents/componentGraphQueries';

export {
  computePathDataBounds,
  mergeBoundingBoxes,
  resolveGlyphOwnFontUnitPaths,
  transformPathDataAffine,
  type PathAffineTransformOptions,
} from './glyphComponents/componentPathTransforms';

export {
  computeCompositeBounds,
  resolveCompositeFontUnitPathsNonZero,
  resolveGlyphComposite,
  syncDependentGlyphMetrics,
} from './glyphComponents/componentCompositeSolver';

export {
  appendDetachedGlyphCopyToPatch,
  createComponentRefId,
  decomposeGlyphComponentsToPatch,
} from './glyphComponents/componentDecomposeAndCopy';
