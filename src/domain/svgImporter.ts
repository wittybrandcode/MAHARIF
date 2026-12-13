// Barrel facade preserving all public SVG import, matrix, and path normalization exports.
export { MAX_SVG_FILE_BYTES } from './svg/svgXmlScanner';

export {
  applyMatrix,
  IDENTITY_MATRIX,
  multiplyMatrix,
  parseSvgPathToSegments,
  parseTransformAttribute,
  type Matrix2D,
} from './svg/svgShapes';

export {
  buildGlyphImportPatch,
  getMarkZonePlacement,
  inspectAndNormalizeSvg,
  type SvgImportAnalysis,
  type SvgPlacementOptions,
} from './svg/svgMetricFitter';
