// Barrel facade preserving all public SFNT, GDEF, kern, GPOS, GSUB, TTF, and WOFF exports.
export {
  assembleSfntContainer,
  BinaryWriter,
  computeTableChecksum,
  packageWoff1,
  parseSfntContainer,
  rebuildSfntWithTables,
  unpackWoff1ToSfnt,
  verifySfntChecksums,
  type ParsedSfntContainer,
  type SfntTableSlice,
} from './sfnt/sfntContainer';

export {
  buildGdefTable,
  buildKernTable,
  type CompiledKernPair,
  type GdefGlyphClassification,
} from './sfnt/gdefWriter';

export {
  buildGposTable,
  inspectGposTableBinary,
  type BuildGposContext,
  type GposBinaryInspection,
  type GposBuildStats,
  type GposGlyphEntry,
} from './sfnt/gposWriter';

export {
  convertCubicToQuadratic,
  convertPathDataToTrueTypeContours,
  convertCffSfntToTrueTypeSfnt,
  type CubicCurveSegment,
  type QuadraticSegment,
  type TrueTypeGlyphInput,
  type TtfContourPoint,
} from './sfnt/ttfOutlineWriter';

export {
  inspectGsubTableBinary,
  patchGsubLookupFlags,
  type GsubBinaryInspection,
} from './sfnt/gsubFlagPatcher';

export {
  ARABIC_GSUB_EXECUTION_ORDER,
  GSUB_IGNORE_MARKS_FLAG,
  buildAdvancedGsubTable,
  type BuildAdvancedGsubInput,
  type GsubContextualRuleInput,
  type GsubLigatureRuleInput,
  type GsubSingleRuleInput,
} from './sfnt/gsubAdvancedWriter';
