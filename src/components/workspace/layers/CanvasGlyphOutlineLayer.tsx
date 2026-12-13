import { useMemo, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import {
  buildGlyphLookupMap,
  resolveGlyphComposite,
} from '../../../domain/componentResolver';
import { getVisibleGlyphOutlineBuckets } from '../../../domain/glyphLayers';
import type { EditableGlyphGraph, EditableSegmentHit, Point2D } from '../../../domain/nodeToolEngine';
import { parseSubpaths, serializeSubpaths } from '../../../domain/pathGeometry';
import {
  buildTracingImageCssFilter,
  computeTracingImageBounds,
} from '../../../domain/tracingImage';
import type { BoundingBox, GlyphDefinition } from '../../../domain/types';
import {
  cloneWorkspaceSnapshot,
  fontToScreen,
  screenToFont,
  type ScaleHandle,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import {
  SCALE_HANDLE_CURSORS,
  type ActiveTool,
  type DragInteraction,
  type WorkspaceContextTarget,
} from '../workspaceTypes';

interface CanvasGlyphOutlineLayerProps {
  projectGlyphs: readonly GlyphDefinition[];
  glyph: GlyphDefinition;
  selectedComponentId: string | null;
  onSelectComponentId: (id: string | null) => void;
  canvasHostRef: RefObject<HTMLDivElement | null>;
  canvasSize: { width: number; height: number };
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  isNodeMode: boolean;
  wireframeMode: boolean;
  showDimensions: boolean;
  currentSnapshot: WorkspaceSnapshot | null;
  transformedBounds: BoundingBox | null;
  outlineScreenBox: { x: number; y: number; width: number; height: number } | null;
  handlePositions: Array<{ handle: ScaleHandle; cx: number; cy: number }>;
  originScreen: { x: number; y: number };
  awScreenX: number;
  lsbScreenX: number;
  rsbScreenX: number;
  descenderY: number;
  editableGraph: EditableGlyphGraph | null;
  onSetDragState: (drag: DragInteraction) => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
  onFindClosestSegmentHit: (
    graph: EditableGlyphGraph,
    pt: Point2D,
    maxDist: number,
  ) => EditableSegmentHit | null;
}

export function CanvasGlyphOutlineLayer({
  projectGlyphs,
  glyph,
  selectedComponentId,
  onSelectComponentId,
  canvasHostRef,
  canvasSize,
  viewport,
  effectiveTool,
  isNodeMode,
  wireframeMode,
  showDimensions,
  currentSnapshot,
  transformedBounds,
  outlineScreenBox,
  handlePositions,
  originScreen,
  awScreenX,
  lsbScreenX,
  rsbScreenX,
  descenderY,
  editableGraph,
  onSetDragState,
  onOpenContextMenu,
  onFindClosestSegmentHit,
}: CanvasGlyphOutlineLayerProps) {
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(projectGlyphs),
    [projectGlyphs],
  );
  const composite = useMemo(
    () => resolveGlyphComposite(glyph, glyphsById),
    [glyph, glyphsById],
  );

  const outlineBuckets = useMemo(() => getVisibleGlyphOutlineBuckets(glyph), [glyph]);

  const startMoveOutline = (e: ReactMouseEvent<SVGElement>) => {
    if (
      effectiveTool !== 'select' ||
      e.button !== 0 ||
      !currentSnapshot ||
      outlineBuckets.allVisibleLocked
    ) {
      return;
    }
    e.stopPropagation();
    const rect = canvasHostRef.current?.getBoundingClientRect();
    const fp = screenToFont(viewport, rect ? e.clientX - rect.left : 0, rect ? e.clientY - rect.top : 0);
    onSetDragState({
      kind: 'move_outline',
      startFontX: fp.x,
      startFontY: fp.y,
      initialMetrics: { ...glyph.metrics },
      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
      hasMoved: false,
    });
  };

  const selectedLayer = composite.layers.find(
    (l) => l.componentId === selectedComponentId && l.bounds && !l.cycleBlocked && l.visible,
  );
  const selectedLayerScreenBox = selectedLayer?.bounds
    ? (() => {
        const tl = fontToScreen(viewport, selectedLayer.bounds.minX, selectedLayer.bounds.maxY);
        const br = fontToScreen(viewport, selectedLayer.bounds.maxX, selectedLayer.bounds.minY);
        return {
          x: tl.x,
          y: tl.y,
          width: Math.max(4, br.x - tl.x),
          height: Math.max(4, br.y - tl.y),
        };
      })()
    : null;

  const { closedSolidPathD, openSolidPathD } = useMemo(() => {
    const closedList: string[] = [];
    const openList: string[] = [];
    for (const d of outlineBuckets.solidPathData) {
      const subpaths = parseSubpaths(d);
      const closedSubs = subpaths.filter((sp) => sp.closed);
      const openSubs = subpaths.filter((sp) => !sp.closed);
      if (closedSubs.length > 0) closedList.push(serializeSubpaths(closedSubs));
      if (openSubs.length > 0) openList.push(serializeSubpaths(openSubs));
    }
    return {
      closedSolidPathD: closedList.join(' '),
      openSolidPathD: openList.join(' '),
    };
  }, [outlineBuckets.solidPathData]);

  const tracingImageRender = useMemo(() => {
    const img = glyph.backgroundLayer?.tracingImage;
    if (!img || !img.visible || !img.dataUrl) return null;
    const bounds = computeTracingImageBounds(img);
    const tl = fontToScreen(viewport, bounds.minX, bounds.maxY);
    const br = fontToScreen(viewport, bounds.maxX, bounds.minY);
    return {
      img,
      x: tl.x,
      y: tl.y,
      width: Math.max(4, br.x - tl.x),
      height: Math.max(4, br.y - tl.y),
      filter: buildTracingImageCssFilter(img),
    };
  }, [glyph.backgroundLayer?.tracingImage, viewport]);

  const startMoveTracingImage = (e: ReactMouseEvent<SVGElement>) => {
    const img = glyph.backgroundLayer?.tracingImage;
    if (
      !img ||
      img.locked ||
      effectiveTool !== 'select' ||
      e.button !== 0 ||
      !currentSnapshot
    ) {
      return;
    }
    e.stopPropagation();
    const rect = canvasHostRef.current?.getBoundingClientRect();
    const fp = screenToFont(
      viewport,
      rect ? e.clientX - rect.left : 0,
      rect ? e.clientY - rect.top : 0,
    );
    onSetDragState({
      kind: 'move_tracing_image',
      startFontX: fp.x,
      startFontY: fp.y,
      initialX: img.x,
      initialY: img.y,
      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
      hasMoved: false,
    });
  };

  const hasVisibleOwnOutline =
    outlineBuckets.solidPathData.length > 0 || outlineBuckets.constructionPathData.length > 0;

  return (
    <>
      {/* Background Reference Tracing Image (non-exportable, screen-space right-side-up) */}
      {tracingImageRender && (
        <g
          data-testid="workspace-tracing-image-layer"
          pointerEvents={
            !tracingImageRender.img.locked && effectiveTool === 'select' ? 'auto' : 'none'
          }
          className={
            !tracingImageRender.img.locked && effectiveTool === 'select'
              ? 'cursor-move'
              : undefined
          }
          onMouseDown={startMoveTracingImage}
        >
          <image
            data-testid="workspace-tracing-image"
            href={tracingImageRender.img.dataUrl}
            x={tracingImageRender.x}
            y={tracingImageRender.y}
            width={tracingImageRender.width}
            height={tracingImageRender.height}
            opacity={tracingImageRender.img.opacity}
            preserveAspectRatio="none"
            style={
              tracingImageRender.filter
                ? { filter: tracingImageRender.filter }
                : undefined
            }
          />
          {!tracingImageRender.img.locked && effectiveTool === 'select' && (
            <rect
              x={tracingImageRender.x}
              y={tracingImageRender.y}
              width={tracingImageRender.width}
              height={tracingImageRender.height}
              fill="none"
              stroke="#38BDF8"
              strokeWidth={1}
              strokeOpacity={0.5}
              strokeDasharray="4 4"
              pointerEvents="none"
            />
          )}
        </g>
      )}

      {/* Background Sketch / Comparison Layer (non-exportable, Y-up font units) */}
      {glyph.backgroundLayer &&
        glyph.backgroundLayer.visible &&
        glyph.backgroundLayer.pathData.length > 0 && (
          <g
            data-testid="workspace-background-layer"
            pointerEvents="none"
            transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
          >
            <path
              d={glyph.backgroundLayer.pathData.join(' ')}
              fill="#94A3B8"
              fillOpacity={Math.max(0.06, Math.min(0.55, glyph.backgroundLayer.opacity * 0.55))}
              fillRule="nonzero"
              stroke="#94A3B8"
              strokeWidth={1.25}
              strokeOpacity={Math.max(0.25, Math.min(0.9, glyph.backgroundLayer.opacity + 0.25))}
              strokeDasharray="5 3"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )}

      {glyph.asset && (
        <g data-testid="workspace-imported-outline">
          <g
            transform={`translate(${viewport.originScreenX + glyph.metrics.offsetX * viewport.pixelsPerUnit}, ${viewport.originScreenY - glyph.metrics.offsetY * viewport.pixelsPerUnit}) scale(${glyph.metrics.scaleX * viewport.pixelsPerUnit}, ${-glyph.metrics.scaleY * viewport.pixelsPerUnit})`}
            className={
              effectiveTool === 'select' && !outlineBuckets.allVisibleLocked
                ? 'cursor-move'
                : undefined
            }
            onMouseDown={startMoveOutline}
            onContextMenu={(e) => {
              if (isNodeMode && editableGraph) {
                const rect = canvasHostRef.current?.getBoundingClientRect();
                const fp = screenToFont(viewport, rect ? e.clientX - rect.left : 0, rect ? e.clientY - rect.top : 0);
                const hit = onFindClosestSegmentHit(
                  editableGraph,
                  fp,
                  14 / Math.max(0.05, viewport.pixelsPerUnit),
                );
                if (hit) {
                  onOpenContextMenu(e, {
                    kind: 'segment',
                    contourId: hit.contourId,
                    segmentIndex: hit.segmentIndex,
                    t: hit.t,
                    point: hit.point,
                  });
                  return;
                }
              }
              onOpenContextMenu(e, { kind: 'outline' });
            }}
          >
            {closedSolidPathD && (
              <path
                data-contour-count={outlineBuckets.solidPathData.length}
                d={closedSolidPathD}
                fill={wireframeMode ? 'transparent' : '#DCE0E8'}
                fillOpacity={wireframeMode ? 0 : isNodeMode ? 0.78 : 0.93}
                fillRule="nonzero"
                stroke={wireframeMode || isNodeMode ? '#8CC63F' : 'none'}
                strokeWidth={wireframeMode ? 1.4 : isNodeMode ? 1 : 0}
                strokeOpacity={isNodeMode && !wireframeMode ? 0.65 : 1}
                vectorEffect={wireframeMode || isNodeMode ? 'non-scaling-stroke' : undefined}
              />
            )}
            {openSolidPathD && (
              <path
                data-testid="workspace-open-spine-outline"
                d={openSolidPathD}
                fill="none"
                stroke={isNodeMode || wireframeMode ? '#8CC63F' : '#DCE0E8'}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {outlineBuckets.constructionPathData.length > 0 && (
              <path
                data-testid="workspace-construction-outline"
                d={outlineBuckets.constructionPathData.join(' ')}
                fill="#38BDF8"
                fillOpacity={0.07}
                fillRule="nonzero"
                stroke="#38BDF8"
                strokeWidth={1.35}
                strokeOpacity={0.85}
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>

          {/* Bounding Box & 8 Scale Handles (hidden during direct node editing or when all visible contours are locked) */}
          {outlineScreenBox && hasVisibleOwnOutline && !isNodeMode && !outlineBuckets.allVisibleLocked && (
            <g>
              <rect
                x={outlineScreenBox.x}
                y={outlineScreenBox.y}
                width={outlineScreenBox.width}
                height={outlineScreenBox.height}
                fill="transparent"
                stroke="#8CC63F"
                strokeWidth={1}
                strokeDasharray="4 3"
                strokeOpacity={0.8}
                className={effectiveTool === 'select' ? 'cursor-move' : 'pointer-events-none'}
                onMouseDown={startMoveOutline}
                onContextMenu={(e) => onOpenContextMenu(e, { kind: 'outline' })}
              />
              {effectiveTool === 'select' &&
                handlePositions.map(({ handle, cx, cy }) => (
                  <rect
                    key={handle}
                    data-testid={`scale-handle-${handle}`}
                    x={cx - 4}
                    y={cy - 4}
                    width={8}
                    height={8}
                    fill="#14171C"
                    stroke="#8CC63F"
                    strokeWidth={1.5}
                    style={{ cursor: SCALE_HANDLE_CURSORS[handle] }}
                    onMouseDown={(e) => {
                      if (e.button !== 0 || !currentSnapshot) return;
                      e.stopPropagation();
                      onSetDragState({
                        kind: 'scale_outline',
                        handle,
                        initialMetrics: { ...glyph.metrics },
                        initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                        hasMoved: false,
                      });
                    }}
                  />
                ))}
            </g>
          )}
        </g>
      )}

      {/* Linked Component Layers (already resolved in Y-up font units) */}
      {composite.layers.length > 0 && (
        <g data-testid="workspace-composite-components">
          <g
            transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
          >
            {composite.layers.map((layer) => {
              if (!layer.visible || layer.cycleBlocked || layer.pathData.length === 0) return null;
              const isSelected = selectedComponentId === layer.componentId;
              const compRef = (glyph.components ?? []).find((c) => c.id === layer.componentId);
              return (
                <g
                  key={layer.componentId}
                  data-testid={`workspace-component-layer-${layer.componentId}`}
                  data-source-glyph={layer.sourceProductionName}
                  className={
                    effectiveTool === 'select' && !layer.locked ? 'cursor-move' : 'cursor-pointer'
                  }
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    onSelectComponentId(layer.componentId);
                    if (effectiveTool !== 'select' || layer.locked || !currentSnapshot || !compRef) {
                      return;
                    }
                    e.stopPropagation();
                    const rect = canvasHostRef.current?.getBoundingClientRect();
                    const fp = screenToFont(
                      viewport,
                      rect ? e.clientX - rect.left : 0,
                      rect ? e.clientY - rect.top : 0,
                    );
                    onSetDragState({
                      kind: 'move_component',
                      componentId: layer.componentId,
                      startFontX: fp.x,
                      startFontY: fp.y,
                      initialOffsetX: compRef.offsetX,
                      initialOffsetY: compRef.offsetY,
                      initialComponents: (glyph.components ?? []).map((c) => ({ ...c })),
                      initialMetrics: { ...glyph.metrics },
                      initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                      hasMoved: false,
                    });
                  }}
                >
                  <path
                    d={layer.pathData.join(' ')}
                    fill={wireframeMode ? 'transparent' : isSelected ? '#DCE0E8' : '#B8BEC9'}
                    fillOpacity={wireframeMode ? 0 : isSelected ? 0.96 : 0.88}
                    fillRule="nonzero"
                    stroke={wireframeMode || isSelected ? '#8CC63F' : 'none'}
                    strokeWidth={wireframeMode ? 1.4 : isSelected ? 1.2 : 0}
                    vectorEffect={wireframeMode || isSelected ? 'non-scaling-stroke' : undefined}
                  />
                </g>
              );
            })}
          </g>

          {selectedLayerScreenBox && !isNodeMode && (
            <rect
              x={selectedLayerScreenBox.x}
              y={selectedLayerScreenBox.y}
              width={selectedLayerScreenBox.width}
              height={selectedLayerScreenBox.height}
              fill="none"
              stroke="#8CC63F"
              strokeWidth={1.25}
              strokeDasharray="4 3"
              pointerEvents="none"
            />
          )}

          {!glyph.asset && outlineScreenBox && !isNodeMode && !selectedLayerScreenBox && (
            <rect
              x={outlineScreenBox.x}
              y={outlineScreenBox.y}
              width={outlineScreenBox.width}
              height={outlineScreenBox.height}
              fill="none"
              stroke="#475569"
              strokeWidth={1}
              strokeDasharray="4 4"
              pointerEvents="none"
            />
          )}
        </g>
      )}

      {/* LSB / Width / RSB Dimension Brackets (D) */}
      {showDimensions && (
        <g data-testid="workspace-dimension-brackets" pointerEvents="none">
          {(() => {
            const barY = Math.min(canvasSize.height - 46, Math.max(40, descenderY + 26));
            const totalY = barY + 18;
            const bMinX = outlineScreenBox ? outlineScreenBox.x : lsbScreenX;
            const bMaxX = outlineScreenBox ? outlineScreenBox.x + outlineScreenBox.width : rsbScreenX;
            return (
              <>
                {Math.abs(bMinX - originScreen.x) >= 16 && (
                  <g>
                    <line x1={originScreen.x} y1={barY} x2={bMinX} y2={barY} stroke="#8CC63F" strokeWidth={1} strokeOpacity={0.75} />
                    <line x1={originScreen.x} y1={barY - 4} x2={originScreen.x} y2={barY + 4} stroke="#8CC63F" strokeWidth={1} />
                    <line x1={bMinX} y1={barY - 4} x2={bMinX} y2={barY + 4} stroke="#8CC63F" strokeWidth={1} />
                    {Math.abs(bMinX - originScreen.x) >= 44 && (
                      <text x={(originScreen.x + bMinX) / 2} y={barY - 4} textAnchor="middle" fill="#8CC63F" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                        LSB {glyph.metrics.leftSideBearing}
                      </text>
                    )}
                  </g>
                )}
                {transformedBounds && outlineScreenBox && outlineScreenBox.width >= 28 && (
                  <g>
                    <line x1={bMinX} y1={barY} x2={bMaxX} y2={barY} stroke="#8E95A2" strokeWidth={1} strokeOpacity={0.65} />
                    <text x={(bMinX + bMaxX) / 2} y={barY - 4} textAnchor="middle" fill="#B8BEC9" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                      W {Math.round(transformedBounds.width)}
                    </text>
                  </g>
                )}
                {Math.abs(awScreenX - bMaxX) >= 16 && (
                  <g>
                    <line x1={bMaxX} y1={barY} x2={awScreenX} y2={barY} stroke="#8CC63F" strokeWidth={1} strokeOpacity={0.75} />
                    <line x1={bMaxX} y1={barY - 4} x2={bMaxX} y2={barY + 4} stroke="#8CC63F" strokeWidth={1} />
                    <line x1={awScreenX} y1={barY - 4} x2={awScreenX} y2={barY + 4} stroke="#8CC63F" strokeWidth={1} />
                    {Math.abs(awScreenX - bMaxX) >= 44 && (
                      <text x={(bMaxX + awScreenX) / 2} y={barY - 4} textAnchor="middle" fill="#8CC63F" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                        RSB {glyph.metrics.rightSideBearing}
                      </text>
                    )}
                  </g>
                )}
                {Math.abs(awScreenX - originScreen.x) >= 32 && (
                  <g>
                    <line x1={originScreen.x} y1={totalY} x2={awScreenX} y2={totalY} stroke="#8E95A2" strokeWidth={1} strokeOpacity={0.7} />
                    <line x1={originScreen.x} y1={totalY - 3} x2={originScreen.x} y2={totalY + 3} stroke="#8E95A2" strokeWidth={1} />
                    <line x1={awScreenX} y1={totalY - 3} x2={awScreenX} y2={totalY + 3} stroke="#8E95A2" strokeWidth={1} />
                    <text x={(originScreen.x + awScreenX) / 2} y={totalY + 11} textAnchor="middle" fill="#DCE0E8" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                      AW {glyph.metrics.advanceWidth}u
                    </text>
                  </g>
                )}
              </>
            );
          })()}
        </g>
      )}
    </>
  );
}
