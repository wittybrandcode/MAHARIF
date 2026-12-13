// Barrel facade preserving all public binary font import exports.
export {
  MAX_FONT_FILE_BYTES,
  type FontBinaryInspection,
  type FontGlyphMatchMethod,
  type FontImportProjectOptions,
  type MatchedFontGlyph,
} from './fontImport/fontImportTypes';

export { inspectFontBinary, inspectFontBinaryAsync } from './fontImport/inspectFontBinary';
export { buildProjectFromFontInspection } from './fontImport/fontProjectMaterializer';
