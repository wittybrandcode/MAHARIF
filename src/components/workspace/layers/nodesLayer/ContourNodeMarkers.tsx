import type { MouseEvent as ReactMouseEvent } from 'react';
import {
  findIntraContourSmartAlignGuides,
  type EditableGlyphGraph,
  type EditableNode,
  type Point2D,
} from '../../../../domain/nodeToolEngine';
import { shouldShowSmartGuides } from '../../../../domain/vector/pathCleanupEngine';
import { fontToScreen, type WorkspaceViewport } from '../../../../domain/workspaceEngine';
import type { DragInteraction, WorkspaceContextTarget } from '../../workspaceTypes';
import { NODE_HIT_RADIUS_PX, type NodeRenderItem } from './nodesLayerTypes';

interface ContourNodeMarkersProps {
  testId: string;
  items: NodeRenderItem[];
  isNodeMode: boolean;
  altPressed: boolean;
  handleScale?: number;
  onHoverNode: (nodeId: string) => void;
  onLeaveNode: (nodeId: string) => void;
  onNodeMouseDown: (
    e: ReactMouseEvent<SVGElement>,
    node: EditableNode,
    isSelected: boolean,
  ) => void;
  onSelectNodeIds: (ids: string[]) => void;
  onToggleNodeType: (nodeId: string) => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

export function ContourNodeMarkers({
  testId,
  items,
  isNodeMode,
  altPressed,
  handleScale = 1,
  onHoverNode,
  onLeaveNode,
  onNodeMouseDown,
  onSelectNodeIds,
  onToggleNodeType,
  onOpenContextMenu,
}: ContourNodeMarkersProps) {
  return (
    <g data-testid={testId}>
      {items.map((item) => {
        const { contour, node, nIdx, np, isSelected, isHovered, isLocked } = item;
        if (isLocked) {
          return (
            <g
              key={node.id}
              opacity={0.38}
              pointerEvents="none"
              data-testid={`vector-node-locked-${node.id}`}
            >
              <rect
                x={np.x - 2.6}
                y={np.y - 2.6}
                width={5.2}
                height={5.2}
                fill="#494F5C"
                stroke="#8E95A2"
                strokeWidth={1}
              />
            </g>
          );
        }

        const commonFill = isSelected
          ? '#8CC63F'
          : isHovered
            ? '#FFFFFF'
            : nIdx === 0
              ? '#B8BEC9'
              : '#DCE0E8';
        const commonStroke = isSelected ? '#14171C' : isHovered ? '#8CC63F' : '#494F5C';

        const handleContextMenu = (e: ReactMouseEvent<SVGElement>) => {
          if (!isNodeMode) return;
          if (!isSelected) onSelectNodeIds([node.id]);
          onOpenContextMenu(e, { kind: 'node', nodeId: node.id, contourId: contour.id });
        };

        const visualRadius = (isSelected ? 4.8 : isHovered ? 4.6 : 3.9) * handleScale;
        const visualSquareHalf = (isSelected ? 4.3 : isHovered ? 4.1 : 3.4) * handleScale;

        return (
          <g key={node.id}>
            {(isSelected || isHovered) && (
              <circle
                cx={np.x}
                cy={np.y}
                r={(isSelected ? 7.8 : 7.2) * handleScale}
                fill={isHovered && !isSelected ? 'rgba(140, 198, 63, 0.12)' : 'none'}
                stroke="#8CC63F"
                strokeWidth={isSelected ? 1.25 : 1}
                strokeOpacity={isSelected ? 0.9 : 0.7}
                pointerEvents="none"
              />
            )}
            {node.nodeType === 'smooth' ? (
              <circle
                cx={np.x}
                cy={np.y}
                r={visualRadius}
                fill={commonFill}
                stroke={commonStroke}
                strokeWidth={1.35}
                pointerEvents="none"
              />
            ) : (
              <rect
                x={np.x - visualSquareHalf}
                y={np.y - visualSquareHalf}
                width={visualSquareHalf * 2}
                height={visualSquareHalf * 2}
                fill={commonFill}
                stroke={commonStroke}
                strokeWidth={1.35}
                pointerEvents="none"
              />
            )}
            <circle
              cx={np.x}
              cy={np.y}
              r={NODE_HIT_RADIUS_PX}
              data-testid={`vector-node-${node.id}`}
              data-selected={isSelected ? 'true' : 'false'}
              data-node-type={node.nodeType}
              fill="transparent"
              className={
                isNodeMode ? (altPressed ? 'cursor-crosshair' : 'cursor-move') : undefined
              }
              onMouseEnter={() => {
                if (isNodeMode) onHoverNode(node.id);
              }}
              onMouseLeave={() => onLeaveNode(node.id)}
              onMouseDown={(e) => onNodeMouseDown(e, node, isSelected)}
              onDoubleClick={(e) => {
                if (!isNodeMode) return;
                e.stopPropagation();
                onToggleNodeType(node.id);
              }}
              onContextMenu={handleContextMenu}
            />
          </g>
        );
      })}
    </g>
  );
}

interface SmartAlignGuidesOverlayProps {
  dragState: DragInteraction | null;
  editableGraph: EditableGlyphGraph;
  viewport: WorkspaceViewport;
  snapEnabled?: boolean;
  altPressed?: boolean;
}

export function SmartAlignGuidesOverlay({
  dragState,
  editableGraph,
  viewport,
  snapEnabled = true,
  altPressed = false,
}: SmartAlignGuidesOverlayProps) {
  if (
    !shouldShowSmartGuides(snapEnabled, altPressed) ||
    !(dragState?.kind === 'move_nodes' || dragState?.kind === 'move_handle') ||
    !dragState.hasMoved
  ) {
    return null;
  }

  let activePt: Point2D | null = null;
  let activeNodeId = '';
  let excludeSet = new Set<string>();
  let includeSelf = false;
  if (dragState.kind === 'move_nodes') {
    activeNodeId = dragState.primaryNodeId;
    excludeSet = new Set(dragState.selectedNodeIds);
    for (const c of editableGraph.contours) {
      const found = c.nodes.find((n) => n.id === activeNodeId);
      if (found) {
        activePt = { x: found.x, y: found.y };
        break;
      }
    }
  } else {
    activeNodeId = dragState.nodeId;
    excludeSet = new Set<string>();
    includeSelf = true;
    for (const c of editableGraph.contours) {
      const found = c.nodes.find((n) => n.id === activeNodeId);
      if (found) {
        const h = dragState.which === 'in' ? found.handleIn : found.handleOut;
        if (h) activePt = h;
        break;
      }
    }
  }
  if (!activePt) return null;

  const guides = findIntraContourSmartAlignGuides(
    editableGraph,
    activePt,
    activeNodeId,
    excludeSet,
    1.5,
    includeSelf,
  );
  if (guides.length === 0) return null;

  return (
    <g data-testid="smart-align-guides" pointerEvents="none">
      {guides.map((g) => {
        const fromS = fontToScreen(viewport, g.from.x, g.from.y);
        const toS = fontToScreen(viewport, g.to.x, g.to.y);
        const segLenPx = Math.hypot(toS.x - fromS.x, toS.y - fromS.y);
        const midX = (fromS.x + toS.x) * 0.5;
        const midY = (fromS.y + toS.y) * 0.5;
        const axisLabel = g.axis === 'x' ? `X ${Math.round(g.to.x)}` : `Y ${Math.round(g.to.y)}`;
        const badgeW = Math.max(42, Math.round(axisLabel.length * 6 + 10));
        return (
          <g key={`${g.axis}_${g.targetNodeId}`}>
            <line
              data-testid={`smart-align-guide-${g.axis}`}
              x1={fromS.x}
              y1={fromS.y}
              x2={toS.x}
              y2={toS.y}
              stroke="var(--accent-primary)"
              strokeWidth={1.25}
              strokeDasharray="3 3"
              strokeOpacity={0.94}
            />
            <circle
              cx={toS.x}
              cy={toS.y}
              r={6}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth={1.1}
              strokeOpacity={0.85}
            />
            {segLenPx >= 44 && (
              <g transform={`translate(${midX - badgeW / 2}, ${midY - 8.5})`}>
                <rect
                  x={0}
                  y={0}
                  width={badgeW}
                  height={16}
                  fill="var(--surface-canvas)"
                  fillOpacity={0.92}
                  stroke="var(--accent-primary)"
                  strokeOpacity={0.8}
                  strokeWidth={1}
                />
                <text
                  x={badgeW / 2}
                  y={11}
                  textAnchor="middle"
                  fill="var(--text-primary)"
                  fontSize={9}
                  fontFamily="var(--font-mono)"
                >
                  {axisLabel}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
