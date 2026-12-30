import { memo, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import type { Guide } from '../../../domain/types';
import { shouldShowSmartGuides } from '../../../domain/vector/pathCleanupEngine';
import {
  cloneWorkspaceSnapshot,
  computeAngledGuideCanvasSegment,
  fontToScreen,
  getAngledGuideAngleDeg,
  screenToFont,
  type SnapResult,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import type {
  ActiveTool,
  DragInteraction,
  WorkspaceContextTarget,
} from '../workspaceTypes';

interface CanvasGuidesLayerProps {
  canvasHostRef?: RefObject<HTMLDivElement | null>;
  canvasSize: { width: number; height: number };
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  dragState: DragInteraction | null;
  currentSnapshot: WorkspaceSnapshot | null;
  allGuides: Guide[];
  hoveredGuideId: string | null;
  selectedGuideId: string | null;
  activeSnapX: SnapResult | null;
  activeSnapY: SnapResult | null;
  activeAngledSnapGuideId?: string | null;
  snapEnabled?: boolean;
  altPressed?: boolean;
  onSetDragState: (drag: DragInteraction) => void;
  onSetHoveredGuideId: (updater: (prev: string | null) => string | null) => void;
  onSelectGuideId: (id: string) => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

export const CanvasGuidesLayer = memo(function CanvasGuidesLayer({
  canvasHostRef,
  canvasSize,
  viewport,
  effectiveTool,
  dragState,
  currentSnapshot,
  allGuides,
  hoveredGuideId,
  selectedGuideId,
  activeSnapX,
  activeSnapY,
  activeAngledSnapGuideId = null,
  snapEnabled = true,
  altPressed = false,
  onSetDragState,
  onSetHoveredGuideId,
  onSelectGuideId,
  onOpenContextMenu,
}: CanvasGuidesLayerProps) {
  const showSmartSnapLines = shouldShowSmartGuides(snapEnabled, altPressed);
  return (
    <>
      {allGuides
        .filter((g) => g.visible)
        .map((g) => {
          const isGuideActive = hoveredGuideId === g.id || selectedGuideId === g.id;
          const isAngledSnapped =
            g.orientation === 'angled' && activeAngledSnapGuideId === g.id;
          const color = isAngledSnapped
            ? '#A3E635'
            : isGuideActive
              ? '#DCE0E8'
              : g.orientation === 'angled'
                ? g.scope === 'project'
                  ? '#38BDF8'
                  : '#7DD3FC'
                : g.scope === 'project'
                  ? '#8CC63F'
                  : '#B8BEC9';

          const handleGuideMouseDown = (e: ReactMouseEvent<SVGElement>) => {
            onSelectGuideId(g.id);
            if (effectiveTool !== 'select' || g.locked || e.button !== 0 || !currentSnapshot) {
              return;
            }
            e.stopPropagation();
            const rect = canvasHostRef?.current?.getBoundingClientRect();
            const fp = rect
              ? screenToFont(viewport, e.clientX - rect.left, e.clientY - rect.top)
              : { x: g.position, y: g.originY ?? 0 };
            onSetDragState({
              kind: 'move_guide',
              guideId: g.id,
              scope: g.scope,
              orientation: g.orientation,
              initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
              hasMoved: false,
              ...(g.orientation === 'angled'
                ? {
                    startFontX: fp.x,
                    startFontY: fp.y,
                    initialPosition: g.position,
                    initialOriginY: g.originY ?? 0,
                  }
                : {}),
            });
          };

          const handleGuideContextMenu = (e: ReactMouseEvent<SVGElement>) => {
            onSelectGuideId(g.id);
            onOpenContextMenu(e, { kind: 'guide', guide: g });
          };

          if (g.orientation === 'angled') {
            const seg = computeAngledGuideCanvasSegment(
              g,
              viewport,
              canvasSize.width,
              canvasSize.height,
            );
            if (!seg) return null;
            const deg = getAngledGuideAngleDeg(g);
            return (
              <g
                key={g.id}
                data-testid={`workspace-guide-${g.id}`}
                data-guide-orientation="angled"
                data-guide-angle={deg}
              >
                <line
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  stroke={color}
                  strokeWidth={isAngledSnapped ? 2.25 : isGuideActive ? 1.85 : 1.25}
                  strokeDasharray={isAngledSnapped ? '4 2' : '6 3'}
                  strokeOpacity={isAngledSnapped || isGuideActive ? 1 : 0.85}
                />
                <line
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  stroke="transparent"
                  strokeWidth={10}
                  className={effectiveTool === 'select' && !g.locked ? 'cursor-move' : undefined}
                  onMouseEnter={() => onSetHoveredGuideId(() => g.id)}
                  onMouseLeave={() => onSetHoveredGuideId((prev) => (prev === g.id ? null : prev))}
                  onMouseDown={handleGuideMouseDown}
                  onContextMenu={handleGuideContextMenu}
                />
                <circle
                  data-testid={`workspace-guide-pivot-${g.id}`}
                  cx={seg.pivotX}
                  cy={seg.pivotY}
                  r={isGuideActive || isAngledSnapped ? 4.5 : 3.2}
                  fill="#14171C"
                  stroke={color}
                  strokeWidth={1.5}
                  className={effectiveTool === 'select' && !g.locked ? 'cursor-move' : undefined}
                  onMouseEnter={() => onSetHoveredGuideId(() => g.id)}
                  onMouseLeave={() => onSetHoveredGuideId((prev) => (prev === g.id ? null : prev))}
                  onMouseDown={handleGuideMouseDown}
                  onContextMenu={handleGuideContextMenu}
                />
                <text
                  x={seg.labelX}
                  y={seg.labelY}
                  textAnchor={seg.labelAnchor}
                  fill={color}
                  fontSize={10}
                  fontFamily="IBM Plex Mono, monospace"
                  pointerEvents="none"
                >
                  ∠{deg}° · {g.label}
                  {g.locked ? ' [Locked]' : ''}
                </text>
              </g>
            );
          }

          if (g.orientation === 'vertical') {
            const gx = fontToScreen(viewport, g.position, 0).x;
            return (
              <g key={g.id} data-testid={`workspace-guide-${g.id}`}>
                <line
                  x1={gx}
                  y1={0}
                  x2={gx}
                  y2={canvasSize.height}
                  stroke={color}
                  strokeWidth={isGuideActive ? 1.85 : 1.25}
                  strokeDasharray="6 3"
                  strokeOpacity={isGuideActive ? 1 : 0.85}
                />
                <line
                  x1={gx}
                  y1={0}
                  x2={gx}
                  y2={canvasSize.height}
                  stroke="transparent"
                  strokeWidth={9}
                  className={effectiveTool === 'select' && !g.locked ? 'cursor-ew-resize' : undefined}
                  onMouseEnter={() => onSetHoveredGuideId(() => g.id)}
                  onMouseLeave={() => onSetHoveredGuideId((prev) => (prev === g.id ? null : prev))}
                  onMouseDown={handleGuideMouseDown}
                  onContextMenu={handleGuideContextMenu}
                />
                <text x={gx + 5} y={18} fill={color} fontSize={10} fontFamily="IBM Plex Mono, monospace">
                  {g.label} ({g.position}){g.locked ? ' [Locked]' : ''}
                </text>
              </g>
            );
          }

          const gy = fontToScreen(viewport, 0, g.position).y;
          return (
            <g key={g.id} data-testid={`workspace-guide-${g.id}`}>
              <line
                x1={0}
                y1={gy}
                x2={canvasSize.width}
                y2={gy}
                stroke={color}
                strokeWidth={isGuideActive ? 1.85 : 1.25}
                strokeDasharray="6 3"
                strokeOpacity={isGuideActive ? 1 : 0.85}
              />
              <line
                x1={0}
                y1={gy}
                x2={canvasSize.width}
                y2={gy}
                stroke="transparent"
                strokeWidth={9}
                className={effectiveTool === 'select' && !g.locked ? 'cursor-ns-resize' : undefined}
                onMouseEnter={() => onSetHoveredGuideId(() => g.id)}
                onMouseLeave={() => onSetHoveredGuideId((prev) => (prev === g.id ? null : prev))}
                onMouseDown={handleGuideMouseDown}
                onContextMenu={handleGuideContextMenu}
              />
              <text
                x={canvasSize.width - 10}
                y={gy - 5}
                textAnchor="end"
                fill={color}
                fontSize={10}
                fontFamily="IBM Plex Mono, monospace"
              >
                {g.label} ({g.position}){g.locked ? ' [Locked]' : ''}
              </text>
            </g>
          );
        })}

      {/* Preview line when dragging a new guide off a ruler */}
      {dragState?.kind === 'drag_new_guide' && (
        <g pointerEvents="none">
          {dragState.orientation === 'vertical' ? (
            <line
              x1={fontToScreen(viewport, dragState.currentPosition, 0).x}
              y1={0}
              x2={fontToScreen(viewport, dragState.currentPosition, 0).x}
              y2={canvasSize.height}
              stroke="#8CC63F"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
          ) : (
            <line
              x1={0}
              y1={fontToScreen(viewport, 0, dragState.currentPosition).y}
              x2={canvasSize.width}
              y2={fontToScreen(viewport, 0, dragState.currentPosition).y}
              stroke="#8CC63F"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
          )}
        </g>
      )}

      {/* Active Smart Snap Indicator Lines (hidden cleanly whenever Snap is off or Alt-bypassed) */}
      {showSmartSnapLines && activeSnapX?.snapped && activeSnapX.guideLineValue !== null && (() => {
        const sx = fontToScreen(viewport, activeSnapX.guideLineValue, 0).x;
        const tag = activeSnapX.label ?? `X ${Math.round(activeSnapX.guideLineValue)}`;
        const tagW = Math.max(54, Math.round(tag.length * 6.1 + 12));
        const tagX = sx + tagW + 10 > canvasSize.width ? sx - tagW - 6 : sx + 6;
        return (
          <g data-testid="workspace-snap-line-x" pointerEvents="none">
            <line
              x1={sx}
              y1={0}
              x2={sx}
              y2={canvasSize.height}
              stroke="var(--accent-primary)"
              strokeWidth={1.5}
              strokeDasharray="4 2"
            />
            <rect
              x={tagX}
              y={8}
              width={tagW}
              height={17}
              fill="var(--surface-canvas)"
              fillOpacity={0.94}
              stroke="var(--accent-primary)"
              strokeWidth={1}
            />
            <text
              x={tagX + tagW / 2}
              y={19.5}
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize={9.5}
              fontFamily="var(--font-mono)"
            >
              {tag}
            </text>
          </g>
        );
      })()}
      {showSmartSnapLines && activeSnapY?.snapped && activeSnapY.guideLineValue !== null && (() => {
        const sy = fontToScreen(viewport, 0, activeSnapY.guideLineValue).y;
        const tag = activeSnapY.label ?? `Y ${Math.round(activeSnapY.guideLineValue)}`;
        const tagW = Math.max(54, Math.round(tag.length * 6.1 + 12));
        const tagY = sy - 22 < 4 ? sy + 6 : sy - 22;
        return (
          <g data-testid="workspace-snap-line-y" pointerEvents="none">
            <line
              x1={0}
              y1={sy}
              x2={canvasSize.width}
              y2={sy}
              stroke="var(--accent-primary)"
              strokeWidth={1.5}
              strokeDasharray="4 2"
            />
            <rect
              x={10}
              y={tagY}
              width={tagW}
              height={17}
              fill="var(--surface-canvas)"
              fillOpacity={0.94}
              stroke="var(--accent-primary)"
              strokeWidth={1}
            />
            <text
              x={10 + tagW / 2}
              y={tagY + 11.5}
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize={9.5}
              fontFamily="var(--font-mono)"
            >
              {tag}
            </text>
          </g>
        );
      })()}
    </>
  );
});
