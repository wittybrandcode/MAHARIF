// Barrel facade preserving all public binary font import exports.
export {
  MAX_FONT_FILE_BYTES,
  type FontBinaryInspection,
  type FontGlyphMatchMethod,
  type FontImportAudit,
  type FontImportProjectOptions,
  type ImportedShapingRules,
  type MatchedFontGlyph,
  type MissingStudioSlot,
  type MissingStudioSlotReason,
  type SkippedGlyphCategory,
  type SkippedSourceGlyphGroup,
  type SkippedSourceGlyphSample,
} from './fontImport/fontImportTypes';

export {
  type ImportedGlyphAnchor,
  type ImportedGposSummary,
} from './fontImport/gposAnchorExtractor';

export {
  computeCoverageTemplateAudit,
  type CoverageTemplateAuditSummary,
} from './fontImport/importAudit';

export { inspectFontBinary, inspectFontBinaryAsync } from './fontImport/inspectFontBinary';
export { buildProjectFromFontInspection } from './fontImport/fontProjectMaterializer';
