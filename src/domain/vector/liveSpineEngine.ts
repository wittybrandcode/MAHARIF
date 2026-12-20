import type {
  LiveSpineNode,
  LiveSpineStroke,
  SpineCapStyle,
  SpineWidthMode,
  SpineWidthStop,
} from '../types';
import type { SpineTerminalHandleGeometry } from './spineTerminals';

export type {
  LiveSpineNode,
  LiveSpineStroke,
  SpineCapStyle,
  SpineTerminalHandleGeometry,
  SpineWidthMode,
  SpineWidthStop,
};

export {
  LOCKED_CAP_ARC_STEPS,
  LOCKED_CORNER_ARC_STEPS,
} from './liveSpine/liveSpineRingGeometry';

export {
  computeSpineWidthHandles,
  evaluateMonotoneCubic1D,
  evaluateSampledSpineAtU,
  evaluateSpineProfileAt,
  normalizeWidthStops,
  projectPointOntoSpine,
  sampleLiveSpine,
  type EvaluatedSpineProfile,
  type SampledSpinePoint,
  type SpineProjectionResult,
  type SpineWidthHandleGeometry,
} from './liveSpine/liveSpineSampling';

export {
  SPINE_WIDTH_PROFILE_PRESETS,
  applyPresetToLiveSpine,
  cloneLiveSpineStroke,
  createLiveSpineFromDraftPoints,
  deleteNodeFromLiveSpine,
  flipLiveSpineWidthProfile,
  insertNodeOnLiveSpine,
  scaleLiveSpineWidth,
  toggleLiveSpineNodeType,
  updateLiveSpineGeometryFromDraftPoints,
  type SpinePresetId,
  type SpineWidthProfilePreset,
} from './liveSpine/liveSpinePresets';

export {
  expandLiveSpineToRings,
  type ExpandLiveSpineRingsOptions,
} from './liveSpine/liveSpineRingExpander';

export {
  buildLiveSpineCenterlinePath,
  buildLiveSpineFastPreviewPath,
  computeSpineTerminalHandles,
} from './liveSpine/liveSpinePreviewAndHandles';

export {
  fitSynchronizedRingsToPathStrings,
  type SynchronizedFittedRingsResult,
} from './liveSpine/liveSpineMasterSync';

export {
  buildLiveSpineContours,
  expandLiveSpineMastersLocked,
} from './liveSpine/liveSpineOutlineBuilder';
