export {
  MARK_CLOUD_SPECS,
  buildFallbackDiacriticPaths,
  computeMarkCloudOverlay,
  type MarkCloudItem,
  type MarkCloudResult,
  type MarkCloudSpec,
  type MarkCloudZone,
} from './arabicSmart/markCloudOverlay';

export {
  computeLiveJoiningDiagnostics,
  type JoinSeamBand,
  type JoinSeamReport,
  type JoinSeamStatus,
  type LiveJoiningDiagnostics,
} from './arabicSmart/liveJoiningDiagnostics';

export {
  SMART_DOT_COMPONENT_PREFIX,
  SMART_DOT_FAMILIES,
  buildMasterDotGlyph,
  buildMasterDotPaths,
  detectSmartDotFamilyForGlyph,
  extractGlyphBaseProductionName,
  findSmartDotSpecForGlyph,
  type MasterDotKind,
  type SmartDotFamilySpec,
  type SmartDotLetterSpec,
  type SmartDotPosition,
  type SmartDotStyle,
} from './arabicSmart/smartDotCatalogAndMasters';

export {
  applySmartDotComponentsToProject,
  computeSmartDotPlacement,
  realignDependentSmartDots,
  type ApplySmartDotsOptions,
  type ApplySmartDotsResult,
} from './arabicSmart/smartDotPlacementAndApply';
