export {
  collectSiblingObjectSnapGuides,
  computeObjectsBoundingBox,
  extractCanvasSelectableObjects,
  makeContourObjectId,
  makeSpineObjectId,
  selectObjectsInMarquee,
  type CanvasClipboardPayload,
  type CanvasObjectsMutationResult,
  type CanvasSelectableObject,
} from './selection/selectionQueries';

export { buildCombinedGraphAndSpinesPatch } from './selection/selectionPatchBuilder';

export {
  flipCanvasObjects,
  scaleCanvasObjects,
  translateCanvasObjects,
} from './selection/selectionMoveScaleFlip';

export {
  alignCanvasObjects,
  deleteCanvasObjects,
} from './selection/selectionAlignAndDelete';

export {
  computeClipboardPayloadBounds,
  extractClipboardPayload,
  pasteClipboardPayload,
  pasteClipboardPayloadAtPoint,
} from './selection/selectionClipboard';
