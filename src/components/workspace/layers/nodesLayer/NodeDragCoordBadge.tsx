import { useMemo } from 'react';
import type { EditableGlyphGraph } from '../../../../domain/nodeToolEngine';
import { fontToScreen, type WorkspaceViewport } from '../../../../domain/workspaceEngine';
import type { DragInteraction } from '../../workspaceTypes';

interface NodeDragCoordBadgeProps {
  enabled: boolean;
  editableGraph: EditableGlyphGraph | null;
  dragState: DragInteraction | null;
  viewport: WorkspaceViewport;
  altPressed?: boolean;
  shiftPressed?: boolean;
}

export function NodeDragCoordBadge({
  enabled,
  editableGraph,
  dragState,
  viewport,
  altPressed = false,
  shiftPressed = false,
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
      if (dragState.kind === 'move_nodes') {
        const label = `${Math.round(found.x)}, ${Math.round(found.y)}${shiftPressed ? ' · AXIS' : ''}`;
        return {
          label,
          screen: fontToScreen(viewport, found.x, found.y),
        };
      }
      const pt = dragState.which === 'in' ? found.handleIn : found.handleOut;
      if (!pt) return null;
      const dx = pt.x - found.x;
      const dy = pt.y - found.y;
      const length = Math.round(Math.hypot(dx, dy));
      const angle = Math.round((((Math.atan2(dy, dx) * 180) / Math.PI) + 360) % 360);
      const modTag = altPressed ? ' · BREAK' : shiftPressed ? ' · 45°' : '';
      return {
        label: `L ${length}u · ${angle}°${modTag}`,
        screen: fontToScreen(viewport, pt.x, pt.y),
      };
    }
    return null;
  }, [altPressed, dragState, editableGraph, enabled, shiftPressed, viewport]);

  if (!activeDragCoordinate) return null;
  const badgeWidth = Math.max(94, Math.round(activeDragCoordinate.label.length * 6.3 + 14));

  return (
    <g
      data-testid="node-drag-coord-badge"
      pointerEvents="none"
      transform={`translate(${activeDragCoordinate.screen.x + 14}, ${activeDragCoordinate.screen.y - 26})`}
    >
      <rect
        x={0}
        y={0}
        width={badgeWidth}
        height={18}
        fill="var(--surface-canvas)"
        fillOpacity={0.94}
        stroke="var(--accent-primary)"
        strokeWidth={1}
      />
      <text
        x={badgeWidth / 2}
        y={12.5}
        textAnchor="middle"
        fill="var(--text-primary)"
        fontSize={10}
        fontFamily="var(--font-mono)"
      >
        {activeDragCoordinate.label}
      </text>
    </g>
  );
}
