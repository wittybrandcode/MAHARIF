export {
  parseSubpaths,
  serializeSubpaths,
  type ContourRole,
  type ContourWindingInfo,
  type GlyphWindingReport,
  type ParsedSubpath,
  type PathSegment,
  type PreparedFontExportPaths,
  type WindingDirection,
} from './pathGeometry/subpathCodec';

export {
  classifyWindingDirection,
  computeSubpathSignedArea,
} from './pathGeometry/polygonTopology';

export {
  analyzeGlyphWinding,
  reverseAllContours,
  reverseSingleContour,
  reverseSubpath,
} from './pathGeometry/windingAnalyzer';

export {
  autoFixGlyphWinding,
  prepareNormalizedPathsForFontExport,
  suggestContextWordForGlyph,
} from './pathGeometry/fontExportSanitizer';
