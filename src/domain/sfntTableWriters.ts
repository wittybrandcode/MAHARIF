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
  inspectGdefTableBinary,
  type BuildGdefOptions,
  type CompiledKernPair,
  type GdefGlyphClassification,
  type InspectedGdefTable,
} from './sfnt/gdefWriter';

export {
  DEFAULT_GASP_RANGES,
  GASP_DOGRAY,
  GASP_GRIDFIT,
  GASP_SYMMETRIC_GRIDFIT,
  GASP_SYMMETRIC_SMOOTHING,
  buildGaspTable,
  computeCffHintMetrics,
  inspectGaspTableBinary,
  type CffHintMetrics,
  type GaspRangeRecord,
  type InspectedGaspTable,
} from './sfnt/gaspWriter';

export {
  VALUE_FORMAT_X_ADVANCE,
  VALUE_FORMAT_X_ADVANCE_WITH_DEVICE,
  VALUE_FORMAT_X_ADV_DEVICE,
  VARIATION_INDEX_DELTA_FORMAT,
  GposVariationStoreCollector,
  buildAnchorTableWithVariation,
  buildVariationIndexTable,
  inspectAnchorTableBinary,
  resolveAnchorVariationIndices,
  resolveKerningVariationIndex,
  type GposVariableMasterData,
  type GposVariationIndex,
  type InspectedAnchorTable,
  type VariableAnchorVariations,
} from './sfnt/gposVariationTables';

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
  type GsubAlternateRuleInput,
  type GsubContextualRuleInput,
  type GsubLigatureRuleInput,
  type GsubLocalizedSingleRuleInput,
  type GsubMultipleRuleInput,
  type GsubSingleRuleInput,
} from './sfnt/gsubAdvancedWriter';

export {
  inspectNameTableBinary,
  patchCommercialMetadataInNameTable,
  patchNameTableForVariations,
  type InspectedNameTable,
  type PatchedVariableNameTableResult,
  type VariableNameAllocationInput,
} from './sfnt/namePatcher';

export {
  buildAvarTable,
  buildFvarTable,
  f2Dot14ToFloat,
  fixed16_16ToFloat,
  floatToF2Dot14,
  floatToFixed16_16,
  inspectAvarTableBinary,
  inspectFvarTableBinary,
  type BuildFvarInput,
  type FvarAxisRecordInput,
  type FvarInstanceRecordInput,
  type InspectedAvarTable,
  type InspectedFvarTable,
} from './sfnt/fvarWriter';

export {
  STAT_FLAG_ELIDABLE_AXIS_VALUE_NAME,
  STAT_FLAG_OLDER_SIBLING_FONT_ATTRIBUTE,
  buildStatTable,
  inspectStatTableBinary,
  type BuildStatInput,
  type InspectedStatTable,
  type StatAxisValueFormat1Input,
  type StatDesignAxisInput,
} from './sfnt/statWriter';

export {
  buildGvarTable,
  inspectGvarTableBinary,
  packGvarDeltas,
  unpackGvarDeltas,
  type BuildGvarInput,
  type GvarGlyphVariationInput,
  type InspectedGvarTable,
  type InspectedGvarTuple,
} from './sfnt/gvarWriter';

export {
  buildDeltaSetIndexMapFormat0,
  buildHvarTable,
  buildItemVariationStore,
  buildMvarTable,
  inspectHvarTableBinary,
  inspectItemVariationStoreBinary,
  inspectMvarTableBinary,
  type BuildHvarInput,
  type BuildItemVariationStoreInput,
  type BuildMvarInput,
  type InspectedHvarTable,
  type InspectedItemVariationStore,
  type InspectedMvarTable,
  type ItemVariationDataInput,
  type MvarMetricRecordInput,
} from './sfnt/hvarMvarWriter';

