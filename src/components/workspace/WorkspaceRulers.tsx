import { memo, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import type { FontMetrics, Guide } from '../../domain/types';
import {
  cloneWorkspaceSnapshot,
  fontToScreen,
  screenToFont,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../domain/workspaceEngine';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import {
  RULER_LEFT_WIDTH,
  RULER_TOP_HEIGHT,
  type DragInteraction,
  type WorkspaceContextTarget,
} from './workspaceTypes';

interface RulerTick {
  fontPos: number;
  screenPos: number;
  tier: 'major' | 'mid' | 'minor';
}

interface WorkspaceTopRulerRowProps {
  fontMetrics: FontMetrics;
  viewport: WorkspaceViewport;
  canvasHostRef: RefObject<HTMLDivElement | null>;
  originScreenX: number;
  awScreenX: number;
  outlineScreenBox: { x: number; y: number; width: number; height: number } | null;
  horizontalTicks: Array<{ fontX: number; screenX: number; tier: 'major' | 'mid' | 'minor' }>;
  allGuides: Guide[];
  hoveredGuideId: string | null;
  selectedGuideId: string | null;
  trackedFontX: number | null;
  showCrosshair: boolean;
  currentSnapshot: WorkspaceSnapshot | null;
  onToggleCrosshair: () => void;
  onSetHoveredGuideId: (updater: (prev: string | null) => string | null) => void;
  onSelectGuideId: (id: string) => void;
  onOpenGuidesInspector: () => void;
  onStartDrag: (drag: DragInteraction) => void;
  onClearContextMenu: () => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

export const WorkspaceTopRulerRow = memo(function WorkspaceTopRulerRow({
  fontMetrics,
  viewport,
  canvasHostRef,
  originScreenX,
  awScreenX,
  outlineScreenBox,
  horizontalTicks,
  allGuides,
  hoveredGuideId,
  selectedGuideId,
  trackedFontX,
  showCrosshair,
  currentSnapshot,
  onToggleCrosshair,
  onSetHoveredGuideId,
  onSelectGuideId,
  onOpenGuidesInspector,
  onStartDrag,
  onClearContextMenu,
  onOpenContextMenu,
}: WorkspaceTopRulerRowProps) {
  const { tr } = useUiLocale();
  return (
    <div dir="ltr" className="flex shrink-0" style={{ height: RULER_TOP_HEIGHT }}>
      <StudioTooltip
        label={tr(
          `Crosshair (C) · ${fontMetrics.unitsPerEm} Units Per Em`,
          `المؤشر المتقاطع (C) · ${fontMetrics.unitsPerEm} وحدة لكل Em`,
        )}
        side="bottom"
      >
        <button
          type="button"
          data-testid="workspace-ruler-corner"
          onClick={onToggleCrosshair}
          onContextMenu={(e) => onOpenContextMenu(e, { kind: 'ruler_corner' })}
          aria-label={tr(
            'Toggle canvas crosshair from ruler corner',
            'تبديل مؤشر التقاطع من زاوية المسطرة',
          )}
          aria-pressed={showCrosshair}
          className={`shrink-0 border-r border-b border-white/[0.07] flex flex-col items-center justify-center text-[9px] font-mono tabular-nums cursor-pointer rounded-none transition-colors ${
            showCrosshair
              ? 'text-accent-ink bg-accent-primary font-semibold'
              : 'text-ink-muted bg-surface-well hover:text-ink-bright hover:bg-surface-panel'
          }`}
          style={{ width: RULER_LEFT_WIDTH }}
        >
          <span>{fontMetrics.unitsPerEm}u</span>
        </button>
      </StudioTooltip>

      <div
        data-testid="workspace-ruler-horizontal"
        onMouseDown={(e) => {
          if (e.button !== 0 || !currentSnapshot) return;
          const rect = canvasHostRef.current?.getBoundingClientRect();
          const sx = rect ? e.clientX - rect.left : 0;
          const pos = Math.round(screenToFont(viewport, sx, 0).x);
          onClearContextMenu();
          onStartDrag({
            kind: 'drag_new_guide',
            orientation: 'vertical',
            initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
            currentPosition: pos,
            insideCanvas: false,
          });
        }}
        onContextMenu={(e) => {
          const rect = canvasHostRef.current?.getBoundingClientRect();
          const sx = rect ? e.clientX - rect.left : 0;
          const pos = Math.round(screenToFont(viewport, sx, 0).x);
          onOpenContextMenu(e, {
            kind: 'ruler',
            orientation: 'vertical',
            fontPosition: pos,
          });
        }}
        title={tr(
          'Drag down to add Vertical Guide · Drag pins to adjust · Right-click for presets',
          'اسحب للأسفل لإضافة دليل عمودي · اسحب الدبابيس للتعديل · زر أيمن للخيارات',
        )}
        className="flex-1 bg-surface-base border-b border-white/[0.07] relative overflow-hidden cursor-row-resize"
      >
        <svg width="100%" height={RULER_TOP_HEIGHT} className="block">
          {/* Advance Span & Outline Bounds Highlight on Horizontal Ruler */}
          <rect
            x={Math.min(originScreenX, awScreenX)}
            y={RULER_TOP_HEIGHT - 2.5}
            width={Math.max(1, Math.abs(awScreenX - originScreenX))}
            height={2.5}
            fill="#8CC63F"
            fillOpacity={0.18}
          />
          {outlineScreenBox && (
            <rect
              x={outlineScreenBox.x}
              y={RULER_TOP_HEIGHT - 2.5}
              width={outlineScreenBox.width}
              height={2.5}
              fill="#8CC63F"
              fillOpacity={0.78}
            />
          )}

          {/* 3-Tier Ruler Ticks */}
          {horizontalTicks.map((t) => (
            <g key={t.fontX}>
              <line
                x1={t.screenX}
                y1={t.tier === 'major' ? 3 : t.tier === 'mid' ? 13 : 19}
                x2={t.screenX}
                y2={RULER_TOP_HEIGHT}
                stroke={
                  t.fontX === 0
                    ? '#8CC63F'
                    : t.tier === 'major'
                      ? 'rgba(255, 255, 255, 0.22)'
                      : t.tier === 'mid'
                        ? 'rgba(255, 255, 255, 0.12)'
                        : 'rgba(255, 255, 255, 0.06)'
                }
                strokeWidth={t.fontX === 0 ? 1.25 : 1}
              />
              {t.tier === 'major' && (
                <text
                  x={t.screenX + 3}
                  y={12}
                  fill={t.fontX === 0 ? '#8CC63F' : '#7C8596'}
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {t.fontX}
                </text>
              )}
            </g>
          ))}

          {/* Interactive Guide Pins on Horizontal Ruler */}
          {allGuides
            .filter((g) => g.visible && g.orientation === 'vertical')
            .map((g) => {
              const gx = fontToScreen(viewport, g.position, 0).x;
              const active = hoveredGuideId === g.id || selectedGuideId === g.id;
              const pinColor = g.scope === 'project' ? '#8CC63F' : '#DCE0E8';
              return (
                <g
                  key={`pin_${g.id}`}
                  data-testid={`ruler-guide-pin-${g.id}`}
                  className={g.locked ? 'cursor-not-allowed' : 'cursor-ew-resize'}
                  onMouseEnter={() => onSetHoveredGuideId(() => g.id)}
                  onMouseLeave={() => onSetHoveredGuideId((prev) => (prev === g.id ? null : prev))}
                  onMouseDown={(e) => {
                    if (e.button !== 0 || !currentSnapshot) return;
                    e.stopPropagation();
                    onSelectGuideId(g.id);
                    onClearContextMenu();
                    if (g.locked) return;
                    onStartDrag({
                      kind: 'move_guide',
                      guideId: g.id,
                      scope: g.scope,
                      orientation: g.orientation,
                      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                      hasMoved: false,
                    });
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectGuideId(g.id);
                    onOpenGuidesInspector();
                  }}
                  onContextMenu={(e) => {
                    onSelectGuideId(g.id);
                    onOpenContextMenu(e, { kind: 'guide', guide: g });
                  }}
                >
                  <rect x={gx - 6} y={0} width={12} height={RULER_TOP_HEIGHT} fill="transparent" />
                  <polygon
                    points={`${gx - 4.5},${RULER_TOP_HEIGHT - 8} ${gx + 4.5},${RULER_TOP_HEIGHT - 8} ${gx},${RULER_TOP_HEIGHT - 1}`}
                    fill={active ? '#FFFFFF' : pinColor}
                    stroke="#14171C"
                    strokeWidth={1}
                  />
                </g>
              );
            })}

          {/* Live Tracked X Indicator Tag */}
          {trackedFontX !== null && (
            <g pointerEvents="none">
              {(() => {
                const sx = fontToScreen(viewport, trackedFontX, 0).x;
                const label = `${Math.round(trackedFontX)}`;
                const tagW = Math.max(24, label.length * 6.5 + 8);
                return (
                  <>
                    <line
                      x1={sx}
                      y1={0}
                      x2={sx}
                      y2={RULER_TOP_HEIGHT}
                      stroke="#8CC63F"
                      strokeWidth={1.5}
                    />
                    <rect
                      x={sx - tagW / 2}
                      y={1}
                      width={tagW}
                      height={13}
                      rx={0}
                      fill="#8CC63F"
                    />
                    <text
                      x={sx}
                      y={10.5}
                      textAnchor="middle"
                      fill="#0E1706"
                      fontSize={9}
                      fontWeight="bold"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {label}
                    </text>
                  </>
                );
              })()}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
});

interface WorkspaceVerticalRulerProps {
  viewport: WorkspaceViewport;
  canvasHostRef: RefObject<HTMLDivElement | null>;
  ascenderY: number;
  descenderY: number;
  outlineScreenBox: { x: number; y: number; width: number; height: number } | null;
  verticalTicks: Array<{ fontY: number; screenY: number; tier: 'major' | 'mid' | 'minor' }>;
  allGuides: Guide[];
  hoveredGuideId: string | null;
  selectedGuideId: string | null;
  trackedFontY: number | null;
  currentSnapshot: WorkspaceSnapshot | null;
  onSetHoveredGuideId: (updater: (prev: string | null) => string | null) => void;
  onSelectGuideId: (id: string) => void;
  onOpenGuidesInspector: () => void;
  onStartDrag: (drag: DragInteraction) => void;
  onClearContextMenu: () => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

export const WorkspaceVerticalRuler = memo(function WorkspaceVerticalRuler({
  viewport,
  canvasHostRef,
  ascenderY,
  descenderY,
  outlineScreenBox,
  verticalTicks,
  allGuides,
  hoveredGuideId,
  selectedGuideId,
  trackedFontY,
  currentSnapshot,
  onSetHoveredGuideId,
  onSelectGuideId,
  onOpenGuidesInspector,
  onStartDrag,
  onClearContextMenu,
  onOpenContextMenu,
}: WorkspaceVerticalRulerProps) {
  const { tr } = useUiLocale();
  return (
    <div
      dir="ltr"
      data-testid="workspace-ruler-vertical"
      onMouseDown={(e) => {
        if (e.button !== 0 || !currentSnapshot) return;
        const rect = canvasHostRef.current?.getBoundingClientRect();
        const sy = rect ? e.clientY - rect.top : 0;
        const pos = Math.round(screenToFont(viewport, 0, sy).y);
        onClearContextMenu();
        onStartDrag({
          kind: 'drag_new_guide',
          orientation: 'horizontal',
          initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
          currentPosition: pos,
          insideCanvas: false,
        });
      }}
      onContextMenu={(e) => {
        const rect = canvasHostRef.current?.getBoundingClientRect();
        const sy = rect ? e.clientY - rect.top : 0;
        const pos = Math.round(screenToFont(viewport, 0, sy).y);
        onOpenContextMenu(e, {
          kind: 'ruler',
          orientation: 'horizontal',
          fontPosition: pos,
        });
      }}
      title={tr(
        'Drag right to add Horizontal Guide · Drag pins to adjust · Right-click for presets',
        'اسحب لليمين لإضافة دليل أفقي · اسحب الدبابيس للتعديل · زر أيمن للخيارات',
      )}
      style={{ width: RULER_LEFT_WIDTH }}
      className="shrink-0 bg-surface-base border-r border-white/[0.07] relative overflow-hidden cursor-col-resize"
    >
      <svg width={RULER_LEFT_WIDTH} height="100%" className="block">
        {/* Ascender..Descender & Active Glyph Y-Span Highlight */}
        <rect
          x={RULER_LEFT_WIDTH - 2.5}
          y={Math.min(ascenderY, descenderY)}
          width={2.5}
          height={Math.max(1, Math.abs(descenderY - ascenderY))}
          fill="#8CC63F"
          fillOpacity={0.18}
        />
        {outlineScreenBox && (
          <rect
            x={RULER_LEFT_WIDTH - 2.5}
            y={outlineScreenBox.y}
            width={2.5}
            height={outlineScreenBox.height}
            fill="#8CC63F"
            fillOpacity={0.78}
          />
        )}

        {/* 3-Tier Ruler Ticks */}
        {verticalTicks.map((t) => (
          <g key={t.fontY}>
            <line
              x1={t.tier === 'major' ? 4 : t.tier === 'mid' ? 20 : 30}
              y1={t.screenY}
              x2={RULER_LEFT_WIDTH}
              y2={t.screenY}
              stroke={
                t.fontY === 0
                  ? '#8CC63F'
                  : t.tier === 'major'
                    ? 'rgba(255, 255, 255, 0.22)'
                    : t.tier === 'mid'
                      ? 'rgba(255, 255, 255, 0.12)'
                      : 'rgba(255, 255, 255, 0.06)'
              }
              strokeWidth={t.fontY === 0 ? 1.25 : 1}
            />
            {t.tier === 'major' && (
              <text
                x={RULER_LEFT_WIDTH - 5}
                y={t.screenY - 3}
                textAnchor="end"
                fill={t.fontY === 0 ? '#8CC63F' : '#7C8596'}
                fontSize={9}
                fontFamily="JetBrains Mono, monospace"
              >
                {t.fontY}
              </text>
            )}
          </g>
        ))}

        {/* Interactive Guide Pins on Vertical Ruler */}
        {allGuides
          .filter((g) => g.visible && g.orientation === 'horizontal')
          .map((g) => {
            const gy = fontToScreen(viewport, 0, g.position).y;
            const active = hoveredGuideId === g.id || selectedGuideId === g.id;
            const pinColor = g.scope === 'project' ? '#8CC63F' : '#DCE0E8';
            return (
              <g
                key={`pin_${g.id}`}
                data-testid={`ruler-guide-pin-${g.id}`}
                className={g.locked ? 'cursor-not-allowed' : 'cursor-ns-resize'}
                onMouseEnter={() => onSetHoveredGuideId(() => g.id)}
                onMouseLeave={() => onSetHoveredGuideId((prev) => (prev === g.id ? null : prev))}
                onMouseDown={(e) => {
                  if (e.button !== 0 || !currentSnapshot) return;
                  e.stopPropagation();
                  onSelectGuideId(g.id);
                  onClearContextMenu();
                  if (g.locked) return;
                  onStartDrag({
                    kind: 'move_guide',
                    guideId: g.id,
                    scope: g.scope,
                    orientation: g.orientation,
                    initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                    hasMoved: false,
                  });
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectGuideId(g.id);
                  onOpenGuidesInspector();
                }}
                onContextMenu={(e) => {
                  onSelectGuideId(g.id);
                  onOpenContextMenu(e, { kind: 'guide', guide: g });
                }}
              >
                <rect x={0} y={gy - 6} width={RULER_LEFT_WIDTH} height={12} fill="transparent" />
                <polygon
                  points={`${RULER_LEFT_WIDTH - 8},${gy - 4.5} ${RULER_LEFT_WIDTH - 8},${gy + 4.5} ${RULER_LEFT_WIDTH - 1},${gy}`}
                  fill={active ? '#FFFFFF' : pinColor}
                  stroke="#14171C"
                  strokeWidth={1}
                />
              </g>
            );
          })}

        {/* Live Tracked Y Indicator Tag */}
        {trackedFontY !== null && (
          <g pointerEvents="none">
            {(() => {
              const sy = fontToScreen(viewport, 0, trackedFontY).y;
              const label = `${Math.round(trackedFontY)}`;
              return (
                <>
                  <line
                    x1={0}
                    y1={sy}
                    x2={RULER_LEFT_WIDTH}
                    y2={sy}
                    stroke="#8CC63F"
                    strokeWidth={1.5}
                  />
                  <rect
                    x={2}
                    y={sy - 7}
                    width={RULER_LEFT_WIDTH - 6}
                    height={14}
                    rx={0}
                    fill="#8CC63F"
                  />
                  <text
                    x={(RULER_LEFT_WIDTH - 2) / 2}
                    y={sy + 3}
                    textAnchor="middle"
                    fill="#0E1706"
                    fontSize={9}
                    fontWeight="bold"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {label}
                  </text>
                </>
              );
            })()}
          </g>
        )}
      </svg>
    </div>
  );
});

export type { RulerTick };
