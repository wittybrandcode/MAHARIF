export {
  SHAPING_PRESETS,
  buildShapingConfigForPreset,
  computeShapingReadinessSummary,
  localizeShapingPreset,
  type ShapingFeatureStatus,
  type ShapingPresetDefinition,
  type ShapingReadinessSummary,
} from './arabicShaping/shapingPresetsAndReadiness';

export {
  KASHIDA_CHAR,
  insertKashidaIntoArabicText,
  stripKashidaFromText,
} from './arabicShaping/kashidaInsertionEngine';

export {
  type ArabicShapingPreviewResult,
  type ShapeArabicPreviewOptions,
  type ShapedAttachedMark,
  type ShapedPreviewToken,
} from './arabicShaping/shapingRulePasses';

export { shapeArabicTextForPreview } from './arabicShaping/previewShapingPipeline';
