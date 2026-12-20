import type { EditableContour, EditableNode, Point2D } from '../../../../domain/nodeToolEngine';

export interface HandleRenderItem {
  contourId: string;
  node: EditableNode;
  which: 'in' | 'out';
  pt: Point2D;
  np: { x: number; y: number };
  hp: { x: number; y: number };
  distPx: number;
  isActive: boolean;
  isSelectedHandle: boolean;
  isHovered: boolean;
}

export interface NodeRenderItem {
  contour: EditableContour;
  node: EditableNode;
  nIdx: number;
  np: { x: number; y: number };
  isSelected: boolean;
  isHovered: boolean;
  isLocked: boolean;
}

export const NODE_HIT_RADIUS_PX = 11;
export const HANDLE_HIT_RADIUS_PX = 12;
