import { useMemo, type MouseEvent as ReactMouseEvent } from 'react';
import { Trash, X } from '@phosphor-icons/react';
import type { LiveSpineStroke, SpineWidthStop } from '../../../domain/types';
import {
  buildLiveSpineCenterlinePath,
  cloneLiveSpineStroke,
  computeSpineTerminalHandles,
  computeSpineWidthHandles,
  evaluateSpineProfileAt,
  projectPointOntoSpine,
} from '../../../domain/vector/liveSpineEngine';
import {
  cloneWorkspaceSnapshot,
  fontToScreen,
  screenToFont,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import type { ActiveTool, DragInteraction } from '../workspaceTypes';

interface CanvasLiveSpineOverlayProps {
  fontLiveSpines: LiveSpineStroke[];
  fastPreviewPath: string | null;
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  wireframeMode: boolean;
  dragState: DragInteraction | null;
  currentSnapshot: WorkspaceSnapshot | null;
  pointerFontPos: { x: number; y: number } | null;
  selectedSpineId: string | null;
  selectedWidthStopId: string | null;
  selectedSpineNodeId?: string | null;
  onSelectSpineId: (id: string | null) => void;
  onSelectWidthStopId: (id: string | null) => void;
  onSelectSpineNode?: (spineId: string, nodeId: string | null) => void;
  onToggleSpineNodeType?: (spineId: string, nodeId: string) => void;
  onInsertSpineNode?: (spineId: string, fontPoint: { x: number; y: number }) => void;
  onActivateWidthTool?: (spineId: string) => void;
  onOpenStopPopover: (spineId: string, stopId: string, screenX: number, screenY: number) => void;
  onSetDragState: (drag: DragInteraction) => void;
}

export function CanvasLiveSpineOverlay({
  fontLiveSpines,
  fastPreviewPath,
  viewport,
  effectiveTool,
  wireframeMode,
  dragState,
  currentSnapshot,
  pointerFontPos,
  selectedSpineId,
  selectedWidthStopId,
  selectedSpineNodeId = null,
  onSelectSpineId,
  onSelectWidthStopId,
  onSelectSpineNode,
  onToggleSpineNodeType,
  onInsertSpineNode,
  onActivateWidthTool: _onActivateWidthTool,
  onOpenStopPopover,
  onSetDragState,
}: CanvasLiveSpineOverlayProps) {
  const isSpineInteractive =
    effectiveTool === 'width' ||
    effectiveTool === 'nodes' ||
    dragState?.kind === 'drag_spine_width' ||
    dragState?.kind === 'drag_spine_stop_slide' ||
    dragState?.kind === 'drag_spine_terminal' ||
    dragState?.kind === 'drag_spine_node' ||
    dragState?.kind === 'drag_spine_handle';

  const hoverPreview = useMemo(() => {
    if (effectiveTool !== 'width' || dragState || !pointerFontPos || fontLiveSpines.length === 0) {
      return null;
    }
    const maxDist = 22 / Math.max(0.05, viewport.pixelsPerUnit);
    let best: {
      x: number;
      y: number;
      u: number;
      totalWidth: number;
      dist: number;
    } | null = null;
    for (const spine of fontLiveSpines) {
      if (!spine.visible || spine.locked) continue;
      const proj = projectPointOntoSpine(spine, pointerFontPos);
      if (!proj) continue;
      const prof = evaluateSpineProfileAt(spine, proj.u);
      const threshold = Math.max(maxDist, Math.max(prof.widthLeft, prof.widthRight) + 8 / Math.max(0.05, viewport.pixelsPerUnit));
      if (proj.distance <= threshold && (!best || proj.distance < best.dist)) {
        best = {
          x: proj.point.x,
          y: proj.point.y,
          u: proj.u,
          totalWidth: Math.round(prof.widthLeft + prof.widthRight),
          dist: proj.distance,
        };
      }
    }
    return best;
  }, [dragState, effectiveTool, fontLiveSpines, pointerFontPos, viewport.pixelsPerUnit]);

  if (fontLiveSpines.length === 0 && !fastPreviewPath) {
    return null;
  }

  return (
    <g data-testid="workspace-live-spine-overlay">
      {/* 60fps fast preview fill during active drag (replaces static contour with zero lag) */}
      {fastPreviewPath && (
        <g
          data-testid="live-spine-fast-preview"
          pointerEvents="none"
          transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
        >
          <path
            d={fastPreviewPath}
            fill={wireframeMode ? 'transparent' : '#DCE0E8'}
            fillOpacity={wireframeMode ? 0 : 0.93}
            fillRule="nonzero"
            stroke={wireframeMode ? '#8CC63F' : '#38BDF8'}
            strokeWidth={wireframeMode ? 1.4 : 1}
            strokeOpacity={wireframeMode ? 1 : 0.6}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      )}

      {/* Subtle centerline indicator in Select mode so users always see live spines remain unbaked */}
      {!isSpineInteractive &&
        effectiveTool === 'select' &&
        fontLiveSpines.map((spine) => {
          if (!spine.visible) return null;
          const centerlineD = buildLiveSpineCenterlinePath(spine);
          if (!centerlineD) return null;
          return (
            <g
              key={`hint_${spine.id}`}
              transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
            >
              <path
                data-testid={`live-spine-select-hint-${spine.id}`}
                d={centerlineD}
                fill="none"
                stroke="#38BDF8"
                strokeWidth={1.35}
                strokeOpacity={0.5}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            </g>
          );
        })}

      {isSpineInteractive &&
        fontLiveSpines.map((spine) => {
          if (!spine.visible) return null;
          const isSelectedSpine =
            selectedSpineId === spine.id || (!selectedSpineId && fontLiveSpines[0]?.id === spine.id);
          const centerlineD = buildLiveSpineCenterlinePath(spine);
          const widthHandles =
            effectiveTool === 'width' ||
            dragState?.kind === 'drag_spine_width' ||
            dragState?.kind === 'drag_spine_stop_slide'
              ? computeSpineWidthHandles(spine)
              : [];
          const terminalHandles =
            !spine.locked &&
            !spine.closed &&
            (effectiveTool === 'width' || dragState?.kind === 'drag_spine_terminal')
              ? computeSpineTerminalHandles(spine)
              : [];

          return (
            <g key={spine.id} data-testid={`live-spine-group-${spine.id}`}>
              {/* Spine centerline in Y-up font transform */}
              {centerlineD && (
                <g
                  transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
                >
                  <path
                    data-testid={`live-spine-centerline-${spine.id}`}
                    d={centerlineD}
                    fill="none"
                    stroke={isSelectedSpine ? '#38BDF8' : '#7DD3FC'}
                    strokeWidth={isSelectedSpine ? 2 : 1.25}
                    strokeOpacity={isSelectedSpine ? 0.95 : 0.55}
                    strokeDasharray={isSelectedSpine ? undefined : '4 3'}
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                  {/* Interactive centerline hit strip in Node Tool: double-click inserts a new spline anchor node */}
                  {effectiveTool === 'nodes' && !spine.locked && onInsertSpineNode && (
                    <path
                      data-testid={`live-spine-centerline-hit-${spine.id}`}
                      d={centerlineD}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      vectorEffect="non-scaling-stroke"
                      className="cursor-crosshair"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        const svg = e.currentTarget.ownerSVGElement;
                        if (!svg) return;
                        const rect = svg.getBoundingClientRect();
                        const fp = screenToFont(viewport, e.clientX - rect.left, e.clientY - rect.top);
                        onInsertSpineNode(spine.id, fp);
                      }}
                    />
                  )}
                </g>
              )}

              {/* Spine Anchor Nodes & Cubic Bezier Handles */}
              {!spine.locked &&
                spine.nodes.map((node) => {
                  const sc = fontToScreen(viewport, node.x, node.y);
                  const isSelectedNode = isSelectedSpine && selectedSpineNodeId === node.id;
                  const inSc = node.handleIn
                    ? fontToScreen(viewport, node.handleIn.x, node.handleIn.y)
                    : null;
                  const outSc = node.handleOut
                    ? fontToScreen(viewport, node.handleOut.x, node.handleOut.y)
                    : null;

                  const startNodeDrag = (e: ReactMouseEvent<SVGElement>) => {
                    if (e.button !== 0 || !currentSnapshot) return;
                    e.stopPropagation();
                    onSelectSpineId(spine.id);
                    onSelectSpineNode?.(spine.id, node.id);
                    onSetDragState({
                      kind: 'drag_spine_node',
                      spineId: spine.id,
                      nodeId: node.id,
                      startFontX: node.x,
                      startFontY: node.y,
                      initialSpines: fontLiveSpines.map(cloneLiveSpineStroke),
                      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                      hasMoved: false,
                    });
                  };

                  const handleNodeDoubleClick = (e: ReactMouseEvent<SVGElement>) => {
                    e.stopPropagation();
                    onSelectSpineId(spine.id);
                    onSelectSpineNode?.(spine.id, node.id);
                    onToggleSpineNodeType?.(spine.id, node.id);
                  };

                  const startHandleDrag = (which: 'in' | 'out') => (e: ReactMouseEvent<SVGElement>) => {
                    if (e.button !== 0 || !currentSnapshot) return;
                    e.stopPropagation();
                    onSelectSpineId(spine.id);
                    onSetDragState({
                      kind: 'drag_spine_handle',
                      spineId: spine.id,
                      nodeId: node.id,
                      which,
                      initialSpines: fontLiveSpines.map(cloneLiveSpineStroke),
                      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                      hasMoved: false,
                    });
                  };

                  return (
                    <g key={node.id}>
                      {inSc && (
                        <>
                          <line
                            x1={sc.x}
                            y1={sc.y}
                            x2={inSc.x}
                            y2={inSc.y}
                            stroke="#38BDF8"
                            strokeWidth={1}
                            strokeOpacity={0.75}
                            pointerEvents="none"
                          />
                          <circle
                            data-testid={`spine-handle-in-${node.id}`}
                            cx={inSc.x}
                            cy={inSc.y}
                            r={3.5}
                            fill="#14171C"
                            stroke="#38BDF8"
                            strokeWidth={1.5}
                            className="cursor-pointer"
                            onMouseDown={startHandleDrag('in')}
                          />
                        </>
                      )}
                      {outSc && (
                        <>
                          <line
                            x1={sc.x}
                            y1={sc.y}
                            x2={outSc.x}
                            y2={outSc.y}
                            stroke="#38BDF8"
                            strokeWidth={1}
                            strokeOpacity={0.75}
                            pointerEvents="none"
                          />
                          <circle
                            data-testid={`spine-handle-out-${node.id}`}
                            cx={outSc.x}
                            cy={outSc.y}
                            r={3.5}
                            fill="#14171C"
                            stroke="#38BDF8"
                            strokeWidth={1.5}
                            className="cursor-pointer"
                            onMouseDown={startHandleDrag('out')}
                          />
                        </>
                      )}
                      {node.nodeType === 'smooth' ? (
                        <circle
                          data-testid={`spine-node-${node.id}`}
                          cx={sc.x}
                          cy={sc.y}
                          r={isSelectedNode ? 5.5 : 4.5}
                          fill={isSelectedNode ? '#8CC63F' : '#14171C'}
                          stroke={isSelectedNode ? '#FFFFFF' : '#38BDF8'}
                          strokeWidth={1.75}
                          className="cursor-move"
                          onMouseDown={startNodeDrag}
                          onDoubleClick={handleNodeDoubleClick}
                        />
                      ) : (
                        <rect
                          data-testid={`spine-node-${node.id}`}
                          x={sc.x - (isSelectedNode ? 5 : 4)}
                          y={sc.y - (isSelectedNode ? 5 : 4)}
                          width={isSelectedNode ? 10 : 8}
                          height={isSelectedNode ? 10 : 8}
                          fill={isSelectedNode ? '#8CC63F' : '#14171C'}
                          stroke={isSelectedNode ? '#FFFFFF' : '#38BDF8'}
                          strokeWidth={1.75}
                          className="cursor-move"
                          onMouseDown={startNodeDrag}
                          onDoubleClick={handleNodeDoubleClick}
                        />
                      )}
                    </g>
                  );
                })}

              {/* Interactive Width Stop Crossbars & Handles */}
              {!spine.locked &&
                widthHandles.map((h) => {
                  const stopId = h.stop.id;
                  const cSc = fontToScreen(viewport, h.center.x, h.center.y);
                  const lSc = fontToScreen(viewport, h.leftPoint.x, h.leftPoint.y);
                  const rSc = fontToScreen(viewport, h.rightPoint.x, h.rightPoint.y);
                  const isSelectedStop = selectedWidthStopId === stopId;

                  const startWidthDrag = (side: 'left' | 'right') => (e: ReactMouseEvent<SVGElement>) => {
                    if (e.button !== 0 || !currentSnapshot) return;
                    e.stopPropagation();
                    onSelectSpineId(spine.id);
                    onSelectWidthStopId(stopId);
                    onSetDragState({
                      kind: 'drag_spine_width',
                      spineId: spine.id,
                      stopId,
                      side,
                      initialSpines: fontLiveSpines.map(cloneLiveSpineStroke),
                      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                      hasMoved: false,
                    });
                  };

                  const startSlideDrag = (e: ReactMouseEvent<SVGElement>) => {
                    if (e.button !== 0 || !currentSnapshot) return;
                    e.stopPropagation();
                    onSelectSpineId(spine.id);
                    onSelectWidthStopId(stopId);
                    onSetDragState({
                      kind: 'drag_spine_stop_slide',
                      spineId: spine.id,
                      stopId,
                      initialSpines: fontLiveSpines.map(cloneLiveSpineStroke),
                      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                      hasMoved: false,
                    });
                  };

                  const handleDoubleClickStop = (e: ReactMouseEvent<SVGElement>) => {
                    e.stopPropagation();
                    onSelectSpineId(spine.id);
                    onSelectWidthStopId(stopId);
                    onOpenStopPopover(spine.id, stopId, cSc.x, cSc.y);
                  };

                  return (
                    <g key={stopId}>
                      <line
                        x1={lSc.x}
                        y1={lSc.y}
                        x2={rSc.x}
                        y2={rSc.y}
                        stroke={isSelectedStop ? '#A3E635' : '#8CC63F'}
                        strokeWidth={isSelectedStop ? 2 : 1.4}
                        strokeOpacity={isSelectedStop ? 0.95 : 0.8}
                        pointerEvents="none"
                      />
                      {/* Left handle */}
                      <circle
                        data-testid={`spine-width-handle-left-${stopId}`}
                        cx={lSc.x}
                        cy={lSc.y}
                        r={isSelectedStop ? 5 : 4.2}
                        fill="#FFFFFF"
                        stroke={isSelectedStop ? '#A3E635' : '#8CC63F'}
                        strokeWidth={2}
                        className="cursor-ew-resize"
                        onMouseDown={startWidthDrag('left')}
                        onDoubleClick={handleDoubleClickStop}
                      />
                      {/* Right handle */}
                      <circle
                        data-testid={`spine-width-handle-right-${stopId}`}
                        cx={rSc.x}
                        cy={rSc.y}
                        r={isSelectedStop ? 5 : 4.2}
                        fill="#FFFFFF"
                        stroke={isSelectedStop ? '#A3E635' : '#8CC63F'}
                        strokeWidth={2}
                        className="cursor-ew-resize"
                        onMouseDown={startWidthDrag('right')}
                        onDoubleClick={handleDoubleClickStop}
                      />
                      {/* Center slide diamond */}
                      <polygon
                        data-testid={`spine-width-stop-${stopId}`}
                        points={`${cSc.x},${cSc.y - 5.5} ${cSc.x + 5.5},${cSc.y} ${cSc.x},${cSc.y + 5.5} ${cSc.x - 5.5},${cSc.y}`}
                        fill={isSelectedStop ? '#8CC63F' : '#14171C'}
                        stroke={isSelectedStop ? '#FFFFFF' : '#8CC63F'}
                        strokeWidth={1.6}
                        className="cursor-grab"
                        onMouseDown={startSlideDrag}
                        onDoubleClick={handleDoubleClickStop}
                      />
                      {isSelectedStop && (
                        <g pointerEvents="none">
                          <rect
                            x={cSc.x + 8}
                            y={cSc.y - 23}
                            width={36}
                            height={15}
                            fill="#14171C"
                            fillOpacity={0.94}
                            stroke="#8CC63F"
                            strokeWidth={1}
                          />
                          <text
                            x={cSc.x + 26}
                            y={cSc.y - 12.5}
                            textAnchor="middle"
                            fill="#A3E635"
                            fontSize={9.5}
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {Math.round(h.stop.widthLeft + h.stop.widthRight)}u
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

              {/* Interactive Amber Terminal Gizmos (Start / End Cut Angle, Taper Length & Bias) */}
              {terminalHandles.map((th) => {
                const anchorSc = fontToScreen(viewport, th.anchor.x, th.anchor.y);
                const handleSc = fontToScreen(viewport, th.handlePoint.x, th.handlePoint.y);
                const cutA = th.cutLine ? fontToScreen(viewport, th.cutLine[0].x, th.cutLine[0].y) : null;
                const cutB = th.cutLine ? fontToScreen(viewport, th.cutLine[1].x, th.cutLine[1].y) : null;
                const isDraggingThis =
                  dragState?.kind === 'drag_spine_terminal' &&
                  dragState.spineId === spine.id &&
                  dragState.end === th.end;
                const isChiselOrFlat = th.style === 'chisel' || th.style === 'flat';

                const startTerminalDrag = (e: ReactMouseEvent<SVGElement>) => {
                  if (e.button !== 0 || !currentSnapshot) return;
                  e.stopPropagation();
                  onSelectSpineId(spine.id);
                  onSetDragState({
                    kind: 'drag_spine_terminal',
                    spineId: spine.id,
                    end: th.end,
                    initialHandle: th,
                    initialSpines: fontLiveSpines.map(cloneLiveSpineStroke),
                    initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                    hasMoved: false,
                    lastPointerFontX: th.handlePoint.x,
                    lastPointerFontY: th.handlePoint.y,
                    readoutLabel: '',
                  });
                };

                return (
                  <g
                    key={`terminal_${spine.id}_${th.end}`}
                    data-testid={`spine-terminal-gizmo-${th.end}-${spine.id}`}
                  >
                    {isChiselOrFlat && cutA && cutB ? (
                      <line
                        x1={cutA.x}
                        y1={cutA.y}
                        x2={cutB.x}
                        y2={cutB.y}
                        stroke={isDraggingThis ? '#FDE68A' : '#F59E0B'}
                        strokeWidth={isDraggingThis ? 2.2 : 1.6}
                        strokeDasharray="4 2.5"
                        pointerEvents="none"
                      />
                    ) : (
                      <line
                        x1={anchorSc.x}
                        y1={anchorSc.y}
                        x2={handleSc.x}
                        y2={handleSc.y}
                        stroke={isDraggingThis ? '#FDE68A' : '#F59E0B'}
                        strokeWidth={isDraggingThis ? 2 : 1.5}
                        strokeDasharray="3 2.5"
                        pointerEvents="none"
                      />
                    )}
                    <circle
                      cx={anchorSc.x}
                      cy={anchorSc.y}
                      r={2.5}
                      fill="#F59E0B"
                      fillOpacity={0.85}
                      pointerEvents="none"
                    />
                    {isChiselOrFlat ? (
                      <circle
                        data-testid={`spine-terminal-handle-${th.end}`}
                        data-spine-id={spine.id}
                        cx={handleSc.x}
                        cy={handleSc.y}
                        r={isDraggingThis ? 6 : 5}
                        fill={isDraggingThis ? '#FBBF24' : '#14171C'}
                        stroke={isDraggingThis ? '#FFFFFF' : '#F59E0B'}
                        strokeWidth={2}
                        className="cursor-grab"
                        onMouseDown={startTerminalDrag}
                      />
                    ) : (
                      <polygon
                        data-testid={`spine-terminal-handle-${th.end}`}
                        data-spine-id={spine.id}
                        points={`${handleSc.x},${handleSc.y - 6} ${handleSc.x + 6},${handleSc.y} ${handleSc.x},${handleSc.y + 6} ${handleSc.x - 6},${handleSc.y}`}
                        fill={isDraggingThis ? '#FBBF24' : '#14171C'}
                        stroke={isDraggingThis ? '#FFFFFF' : '#F59E0B'}
                        strokeWidth={2}
                        className="cursor-move"
                        onMouseDown={startTerminalDrag}
                      />
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}

      {/* Hover indicator along spine in Width Tool */}
      {hoverPreview &&
        (() => {
          const sc = fontToScreen(viewport, hoverPreview.x, hoverPreview.y);
          return (
            <g pointerEvents="none" data-testid="spine-width-hover-indicator">
              <circle
                cx={sc.x}
                cy={sc.y}
                r={4.5}
                fill="#8CC63F"
                fillOpacity={0.35}
                stroke="#8CC63F"
                strokeWidth={1.5}
              />
              <rect
                x={sc.x + 8}
                y={sc.y - 18}
                width={74}
                height={16}
                fill="#16181D"
                stroke="#8CC63F"
                strokeWidth={1}
                fillOpacity={0.92}
              />
              <text
                x={sc.x + 12}
                y={sc.y - 6}
                fill="#DCE0E8"
                fontSize={9.5}
                fontFamily="IBM Plex Mono, monospace"
              >
                {Math.round(hoverPreview.u * 100)}% · {hoverPreview.totalWidth}u
              </text>
            </g>
          );
        })()}
    </g>
  );
}

interface SpineWidthStopPopoverProps {
  spine: LiveSpineStroke;
  stop: SpineWidthStop;
  screenX: number;
  screenY: number;
  canvasSize: { width: number; height: number };
  onUpdateStop: (spineId: string, stopId: string, patch: Partial<SpineWidthStop>) => void;
  onDeleteStop: (spineId: string, stopId: string) => void;
  onClose: () => void;
}

export function SpineWidthStopPopover({
  spine,
  stop,
  screenX,
  screenY,
  canvasSize,
  onUpdateStop,
  onDeleteStop,
  onClose,
}: SpineWidthStopPopoverProps) {
  const { locale, tr } = useUiLocale();
  const totalWidth = Math.round((stop.widthLeft + stop.widthRight) * 10) / 10;
  const clampedLeft = Math.max(12, Math.min(canvasSize.width - 236, screenX + 14));
  const clampedTop = Math.max(48, Math.min(canvasSize.height - 190, screenY - 24));
  const canDelete = spine.widthStops.length > 1;

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="spine-width-stop-popover"
      onMouseDown={(e) => e.stopPropagation()}
      style={{ left: `${clampedLeft}px`, top: `${clampedTop}px` }}
      className="absolute z-30 w-[224px] bg-[#1B1E24] border border-[#8CC63F] shadow-2xl p-2.5 space-y-2 text-[11px] text-[#DCE0E8]"
    >
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#3A3E47]">
        <span className="font-semibold text-[#8CC63F] text-[10.5px] uppercase tracking-wide">
          {tr('Width Stop', 'نقطة السماكة')} · {Math.round(stop.position * 100)}%
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={tr('Close width stop editor', 'إغلاق محرر نقطة السماكة')}
          className="p-0.5 studio-btn rounded-none cursor-pointer"
        >
          <X weight="bold" className="w-3 h-3" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-0.5">
          <span className="block text-[9.5px] text-[#8E95A2]">{tr('Total (u)', 'الإجمالي (u)')}</span>
          <input
            type="number"
            dir="ltr"
            data-testid="stop-popover-total"
            min={0}
            max={800}
            step={2}
            value={totalWidth}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v)) return;
              const half = Math.max(0, Math.min(400, v / 2));
              onUpdateStop(spine.id, stop.id, { widthLeft: half, widthRight: half });
            }}
            className="w-full px-1.5 py-1 bg-[#14171C] border border-[#434853] font-mono text-[11px] text-[#DCE0E8] focus:outline-none focus:border-[#8CC63F]"
          />
        </label>
        <label className="space-y-0.5">
          <span className="block text-[9.5px] text-[#8E95A2]">{tr('Position %', 'الموضع %')}</span>
          <input
            type="number"
            dir="ltr"
            data-testid="stop-popover-position"
            min={0}
            max={100}
            step={1}
            value={Math.round(stop.position * 100)}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v)) return;
              onUpdateStop(spine.id, stop.id, {
                position: Math.max(0, Math.min(1, v / 100)),
              });
            }}
            className="w-full px-1.5 py-1 bg-[#14171C] border border-[#434853] font-mono text-[11px] text-[#DCE0E8] focus:outline-none focus:border-[#8CC63F]"
          />
        </label>
        <label className="space-y-0.5">
          <span className="block text-[9.5px] text-[#8E95A2]">{tr('Left (u)', 'يسار (u)')}</span>
          <input
            type="number"
            dir="ltr"
            data-testid="stop-popover-left"
            min={0}
            max={400}
            step={1}
            value={Math.round(stop.widthLeft * 10) / 10}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v)) return;
              onUpdateStop(spine.id, stop.id, { widthLeft: Math.max(0, Math.min(400, v)) });
            }}
            className="w-full px-1.5 py-1 bg-[#14171C] border border-[#434853] font-mono text-[11px] text-[#DCE0E8] focus:outline-none focus:border-[#8CC63F]"
          />
        </label>
        <label className="space-y-0.5">
          <span className="block text-[9.5px] text-[#8E95A2]">{tr('Right (u)', 'يمين (u)')}</span>
          <input
            type="number"
            dir="ltr"
            data-testid="stop-popover-right"
            min={0}
            max={400}
            step={1}
            value={Math.round(stop.widthRight * 10) / 10}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v)) return;
              onUpdateStop(spine.id, stop.id, { widthRight: Math.max(0, Math.min(400, v)) });
            }}
            className="w-full px-1.5 py-1 bg-[#14171C] border border-[#434853] font-mono text-[11px] text-[#DCE0E8] focus:outline-none focus:border-[#8CC63F]"
          />
        </label>
      </div>

      {spine.mode === 'calligraphic' && (
        <label className="block space-y-0.5">
          <span className="block text-[9.5px] text-[#8E95A2]">
            {tr('Local Nib Angle (°)', 'زاوية القلم الموضعية (°)')}
          </span>
          <input
            type="number"
            dir="ltr"
            data-testid="stop-popover-angle"
            min={0}
            max={180}
            step={1}
            value={Math.round(stop.angleDeg ?? spine.baseAngleDeg)}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v)) return;
              onUpdateStop(spine.id, stop.id, { angleDeg: ((v % 180) + 180) % 180 });
            }}
            className="w-full px-1.5 py-1 bg-[#14171C] border border-[#434853] font-mono text-[11px] text-[#DCE0E8] focus:outline-none focus:border-[#8CC63F]"
          />
        </label>
      )}

      {canDelete && (
        <button
          type="button"
          data-testid="stop-popover-delete"
          onClick={() => {
            onDeleteStop(spine.id, stop.id);
            onClose();
          }}
          className="w-full py-1 inline-flex items-center justify-center gap-1 studio-btn-danger rounded-none text-[10.5px] cursor-pointer"
        >
          <Trash weight="fill" className="w-3 h-3" />
          <span>{tr('Delete Stop', 'حذف النقطة')}</span>
        </button>
      )}
    </div>
  );
}
