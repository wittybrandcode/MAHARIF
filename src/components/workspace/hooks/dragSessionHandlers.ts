import type { DragMoveContext } from './dragHandlers/dragMoveTypes';
import { handleGuidesMetricsDrag } from './dragHandlers/handleGuidesMetricsDrag';
import { handleLiveSpineDrag } from './dragHandlers/handleLiveSpineDrag';
import { handleMarqueeAndDrawingDrag } from './dragHandlers/handleMarqueeAndDrawingDrag';
import { handleNodeBezierDrag } from './dragHandlers/handleNodeBezierDrag';
import { handleObjectTransformDrag } from './dragHandlers/handleObjectTransformDrag';
import { handleOutlineAndComponentDrag } from './dragHandlers/handleOutlineAndComponentDrag';

export { commitDragMouseUp, type DragCommitContext } from './dragCommitHandler';
export type { DragMoveContext } from './dragHandlers/dragMoveTypes';

export function processDragMouseMove(ctx: DragMoveContext): void {
  if (handleOutlineAndComponentDrag(ctx)) return;
  if (handleGuidesMetricsDrag(ctx)) return;
  if (handleNodeBezierDrag(ctx)) return;
  if (handleLiveSpineDrag(ctx)) return;
  if (handleObjectTransformDrag(ctx)) return;
  handleMarqueeAndDrawingDrag(ctx);
}
