import type { MouseEvent as ReactMouseEvent } from 'react';
import type { Point2D } from '../../../../domain/nodeToolEngine';
import { HANDLE_HIT_RADIUS_PX, type HandleRenderItem } from './nodesLayerTypes';

interface BezierHandlesOverlayProps {
  testId: string;
  items: HandleRenderItem[];
  isNodeMode: boolean;
  handleScale?: number;
  onHoverHandle: (handle: { nodeId: string; which: 'in' | 'out' } | null) => void;
  onLeaveHandle: (nodeId: string, which: 'in' | 'out') => void;
  onHandleMouseDown: (
    e: ReactMouseEvent<SVGElement>,
    nodeId: string,
    which: 'in' | 'out',
    handlePt: Point2D,
  ) => void;
  onRetractSingleHandle: (nodeId: string, which: 'in' | 'out') => void;
}

export function BezierHandlesOverlay({
  testId,
  items,
  isNodeMode,
  handleScale = 1,
  onHoverHandle,
  onLeaveHandle,
  onHandleMouseDown,
  onRetractSingleHandle,
}: BezierHandlesOverlayProps) {
  return (
    <g data-testid={testId}>
      {items.map((item) => {
        const { node, which, pt, np, hp, isActive, isSelectedHandle, isHovered } = item;
        const emphasized = isSelectedHandle || isHovered;
        const accentColor = emphasized ? '#FBBF24' : '#38BDF8';
        const armStroke = isActive ? accentColor : '#6E7685';
        const armOpacity = emphasized ? 1 : isActive ? 0.96 : 0.34;
        const dotRadius = (emphasized ? 6.5 : isActive ? 5.6 : 3.2) * handleScale;
        const dotStroke = isActive ? '#111419' : '#7B8394';
        const dotFill = isActive ? accentColor : '#1A1E26';
        const haloRadius = (emphasized ? 10 : 8.2) * handleScale;
        const haloFill = emphasized
          ? 'rgba(251, 191, 36, 0.22)'
          : 'rgba(56, 189, 248, 0.16)';

        return (
          <g key={`${node.id}_${which}`} opacity={isActive ? 1 : 0.48}>
            {isActive && (
              <line
                x1={np.x}
                y1={np.y}
                x2={hp.x}
                y2={hp.y}
                stroke="#111419"
                strokeWidth={emphasized ? 3.8 : 3.2}
                strokeOpacity={0.62}
                strokeLinecap="round"
                pointerEvents="none"
              />
            )}
            <line
              x1={np.x}
              y1={np.y}
              x2={hp.x}
              y2={hp.y}
              stroke={armStroke}
              strokeWidth={emphasized ? 2.1 : isActive ? 1.75 : 0.95}
              strokeOpacity={armOpacity}
              strokeLinecap="round"
              pointerEvents="none"
            />
            {isActive && (
              <circle
                cx={hp.x}
                cy={hp.y}
                r={haloRadius}
                fill={haloFill}
                stroke={accentColor}
                strokeWidth={emphasized ? 1.35 : 1}
                strokeOpacity={emphasized ? 0.9 : 0.65}
                pointerEvents="none"
              />
            )}
            <circle
              cx={hp.x}
              cy={hp.y}
              r={dotRadius}
              fill={dotFill}
              stroke={dotStroke}
              strokeWidth={isActive ? 1.8 : 1.1}
              pointerEvents="none"
            />
            <circle
              cx={hp.x}
              cy={hp.y}
              r={item.distPx >= 16 ? HANDLE_HIT_RADIUS_PX : Math.max(4.5, item.distPx - 4.5)}
              data-testid={`vector-handle-${node.id}-${which}`}
              data-active={isActive ? 'true' : 'false'}
              fill="transparent"
              className={isNodeMode ? 'cursor-pointer' : undefined}
              onMouseEnter={() => {
                if (isNodeMode) onHoverHandle({ nodeId: node.id, which });
              }}
              onMouseLeave={() => onLeaveHandle(node.id, which)}
              onMouseDown={(e) => onHandleMouseDown(e, node.id, which, pt)}
              onDoubleClick={(e) => {
                if (!isNodeMode) return;
                e.stopPropagation();
                onRetractSingleHandle(node.id, which);
              }}
            />
          </g>
        );
      })}
    </g>
  );
}
