import { useMemo } from 'react';
import type { EditableGlyphGraph } from '../../../../domain/nodeToolEngine';
import { fontToScreen, type WorkspaceViewport } from '../../../../domain/workspaceEngine';
import type { DragInteraction } from '../../workspaceTypes';

interface NodeDragCoordBadgeProps {
  enabled: boolean;
  editableGraph: EditableGlyphGraph | null;
  dragState: DragInteraction | null;
  viewport: WorkspaceViewport;
}

export function NodeDragCoordBadge({
  enabled,
  editableGraph,
  dragState,
  viewport,
}: NodeDragCoordBadgeProps) {
  const activeDragCoordinate = useMemo(() => {
    if (
      !enabled ||
      !editableGraph ||
      !dragState ||
      (dragState.kind !== 'move_nodes' && dragState.kind !== 'move_handle') ||
      !dragState.hasMoved
    ) {
      return null;
    }
    for (const c of editableGraph.contours) {
      const targetId =
        dragState.kind === 'move_nodes' ? dragState.primaryNodeId : dragState.nodeId;
      const found = c.nodes.find((n) => n.id === targetId);
      if (!found) continue;
      const pt =
        dragState.kind === 'move_nodes'
          ? { x: found.x, y: found.y }
          : dragState.which === 'in'
            ? found.handleIn
            : found.handleOut;
      if (!pt) return null;
      return {
        fontX: Math.round(pt.x),
        fontY: Math.round(pt.y),
        screen: fontToScreen(viewport, pt.x, pt.y),
      };
    }
    return null;
  }, [dragState, editableGraph, enabled, viewport]);

  if (!activeDragCoordinate) return null;

  return (
    <g
      data-testid="node-drag-coord-badge"
      pointerEvents="none"
      transform={`translate(${activeDragCoordinate.screen.x + 14}, ${activeDragCoordinate.screen.y - 26})`}
    >
      <rect
        x={0}
        y={0}
        width={94}
        height={18}
        fill="var(--surface-canvas)"
        fillOpacity={0.92}
        stroke="var(--accent-primary)"
        strokeWidth={1}
      />
      <text
        x={47}
        y={12.5}
        textAnchor="middle"
        fill="var(--text-primary)"
        fontSize={10}
        fontFamily="var(--font-mono)"
      >
        {activeDragCoordinate.fontX}, {activeDragCoordinate.fontY}
      </text>
    </g>
  );
}
