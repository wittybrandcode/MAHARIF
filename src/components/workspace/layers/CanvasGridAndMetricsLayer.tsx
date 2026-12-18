import { useMemo, type MouseEvent as ReactMouseEvent } from 'react';
import type {
  JoinSeamReport,
  LiveJoiningDiagnostics,
} from '../../../domain/arabicSmartTools';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
  resolveGlyphComposite,
} from '../../../domain/componentResolver';
import { resolveZoomAdaptiveGrid } from '../../../domain/fontUnits';
import type { FontProject, GlyphDefinition } from '../../../domain/types';
import {
  cloneWorkspaceSnapshot,
  fontToScreen,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import type {
  ActiveTool,
  DragInteraction,
  MetricReferenceLine,
  WorkspaceContextTarget,
} from '../workspaceTypes';

interface CanvasGridAndMetricsLayerProps {
  project: FontProject;
  glyph: GlyphDefinition;
  canvasSize: { width: number; height: number };
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  dragState: DragInteraction | null;
  currentSnapshot: WorkspaceSnapshot | null;
  showReferenceGhost: boolean;
  showContextPreview: boolean;
  gridLines: {
    x: Array<{ pos: number; screen: number; major: boolean; tier: 'major' | 'mid' | 'minor' | 'micro' }>;
    y: Array<{ pos: number; screen: number; major: boolean; tier: 'major' | 'mid' | 'minor' | 'micro' }>;
  };
  metricLines: MetricReferenceLine[];
  originScreen: { x: number; y: number };
  awScreenX: number;
  lsbScreenX: number;
  rsbScreenX: number;
  ascenderY: number;
  descenderY: number;
  topMarkTopY: number;
  topMarkBottomY: number;
  bottomMarkTopY: number;
  bottomMarkBottomY: number;
  contextualNeighbors: {
    rightNeighbor: GlyphDefinition | null;
    leftNeighbor: GlyphDefinition | null;
  };
  joiningDiagnostics?: LiveJoiningDiagnostics | null;
  onSetDragState: (drag: DragInteraction) => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

export function CanvasGridAndMetricsLayer({
  project,
  glyph,
  canvasSize,
  viewport,
  effectiveTool,
  dragState,
  currentSnapshot,
  showReferenceGhost,
  showContextPreview,
  gridLines,
  metricLines,
  originScreen,
  awScreenX,
  lsbScreenX,
  rsbScreenX,
  ascenderY,
  descenderY,
  topMarkTopY,
  topMarkBottomY,
  bottomMarkTopY,
  bottomMarkBottomY,
  contextualNeighbors,
  joiningDiagnostics = null,
  onSetDragState,
  onOpenContextMenu,
}: CanvasGridAndMetricsLayerProps) {
  const m = project.metrics;
  const resolvedGrid = useMemo(
    () =>
      resolveZoomAdaptiveGrid(
        project.snapPreferences.gridSpacing,
        project.snapPreferences.gridSubdivisions,
        viewport.pixelsPerUnit,
      ),
    [
      project.snapPreferences.gridSpacing,
      project.snapPreferences.gridSubdivisions,
      viewport.pixelsPerUnit,
    ],
  );
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );
  const glyphHasArtwork = glyphHasResolvedArtwork(glyph, glyphsById);

  const renderNeighbor = (
    nb: GlyphDefinition,
    shiftX: number,
    shiftY: number,
    edgeScreenX: number,
    labelMidX: number,
  ) => {
    const nbHasArt = glyphHasResolvedArtwork(nb, glyphsById);
    const composite = nbHasArt ? resolveGlyphComposite(nb, glyphsById) : null;
    return (
      <g opacity={0.38}>
        <line
          x1={edgeScreenX}
          y1={ascenderY}
          x2={edgeScreenX}
          y2={descenderY}
          stroke="#475569"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        {nbHasArt ? (
          <>
            {nb.asset && nb.asset.normalizedPathData.length > 0 && (
              <g
                transform={`translate(${viewport.originScreenX + (shiftX + nb.metrics.offsetX) * viewport.pixelsPerUnit}, ${viewport.originScreenY - (shiftY + nb.metrics.offsetY) * viewport.pixelsPerUnit}) scale(${nb.metrics.scaleX * viewport.pixelsPerUnit}, ${-nb.metrics.scaleY * viewport.pixelsPerUnit})`}
              >
                <path d={nb.asset.normalizedPathData.join(' ')} fill="#94A3B8" fillRule="nonzero" />
              </g>
            )}
            {composite && composite.layers.some((l) => !l.cycleBlocked && l.pathData.length > 0) && (
              <g
                transform={`translate(${viewport.originScreenX + shiftX * viewport.pixelsPerUnit}, ${viewport.originScreenY - shiftY * viewport.pixelsPerUnit}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
              >
                {composite.layers.map((layer) =>
                  !layer.cycleBlocked && layer.pathData.length > 0 ? (
                    <path
                      key={layer.componentId}
                      d={layer.pathData.join(' ')}
                      fill="#94A3B8"
                      fillRule="nonzero"
                    />
                  ) : null,
                )}
              </g>
            )}
          </>
        ) : (
          <text
            x={labelMidX}
            y={originScreen.y}
            textAnchor="middle"
            fill="#94A3B8"
            fontSize={m.unitsPerEm * 0.52 * viewport.pixelsPerUnit}
            fontFamily="Noto Naskh Arabic, serif"
          >
            {nb.referenceDisplay}
          </text>
        )}
      </g>
    );
  };

  return (
    <>
      {/* 1. Major / Midpoint / Minor / Zoom-Adaptive Micro Grid */}
      {project.snapPreferences.showGrid && (
        <g
          data-testid="workspace-grid"
          data-major-step={resolvedGrid.majorStep}
          data-minor-step={resolvedGrid.minorStep}
          data-subdivisions={resolvedGrid.subdivisions}
          data-micro-step={resolvedGrid.microStep ?? ''}
          data-effective-step={resolvedGrid.effectiveSnapStep}
        >
          {gridLines.x.map((lx) => (
            <line
              key={`gx_${lx.pos}`}
              data-tier={lx.tier}
              x1={lx.screen}
              y1={0}
              x2={lx.screen}
              y2={canvasSize.height}
              stroke={
                lx.tier === 'major'
                  ? 'rgba(255, 255, 255, 0.068)'
                  : lx.tier === 'mid'
                    ? 'rgba(255, 255, 255, 0.04)'
                    : lx.tier === 'minor'
                      ? 'rgba(255, 255, 255, 0.022)'
                      : 'rgba(255, 255, 255, 0.012)'
              }
              strokeWidth={1}
            />
          ))}
          {gridLines.y.map((ly) => (
            <line
              key={`gy_${ly.pos}`}
              data-tier={ly.tier}
              x1={0}
              y1={ly.screen}
              x2={canvasSize.width}
              y2={ly.screen}
              stroke={
                ly.tier === 'major'
                  ? 'rgba(255, 255, 255, 0.068)'
                  : ly.tier === 'mid'
                    ? 'rgba(255, 255, 255, 0.04)'
                    : ly.tier === 'minor'
                      ? 'rgba(255, 255, 255, 0.022)'
                      : 'rgba(255, 255, 255, 0.012)'
              }
              strokeWidth={1}
            />
          ))}
        </g>
      )}

      {/* 2. Top & Bottom Mark Zones */}
      <rect
        x={Math.min(originScreen.x, awScreenX)}
        y={Math.min(topMarkTopY, topMarkBottomY)}
        width={Math.abs(awScreenX - originScreen.x)}
        height={Math.abs(topMarkBottomY - topMarkTopY)}
        fill="rgba(255, 255, 255, 0.022)"
      />
      <rect
        x={Math.min(originScreen.x, awScreenX)}
        y={Math.min(bottomMarkTopY, bottomMarkBottomY)}
        width={Math.abs(awScreenX - originScreen.x)}
        height={Math.abs(bottomMarkBottomY - bottomMarkTopY)}
        fill="rgba(255, 255, 255, 0.022)"
      />

      {/* 3. Advance Width Box */}
      <rect
        x={originScreen.x}
        y={ascenderY}
        width={Math.max(0, awScreenX - originScreen.x)}
        height={Math.max(0, descenderY - ascenderY)}
        fill="rgba(255, 255, 255, 0.015)"
        stroke="rgba(255, 255, 255, 0.14)"
        strokeWidth={1}
      />

      {/* Origin X=0 Vertical Axis */}
      <line
        x1={originScreen.x}
        y1={0}
        x2={originScreen.x}
        y2={canvasSize.height}
        stroke="rgba(255, 255, 255, 0.22)"
        strokeWidth={1}
      />

      {/* Draggable Advance Width Right Edge */}
      <line
        data-testid="workspace-aw-handle"
        x1={awScreenX}
        y1={0}
        x2={awScreenX}
        y2={canvasSize.height}
        stroke="#8CC63F"
        strokeWidth={6}
        strokeOpacity={0}
        className={effectiveTool === 'select' ? 'cursor-ew-resize' : undefined}
        onMouseDown={(e) => {
          if (effectiveTool !== 'select' || e.button !== 0 || !currentSnapshot) return;
          e.stopPropagation();
          onSetDragState({
            kind: 'move_advance_width',
            initialMetrics: { ...glyph.metrics },
            initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
            hasMoved: false,
          });
        }}
        onContextMenu={(e) => onOpenContextMenu(e, { kind: 'advance_width' })}
      />
      <line
        x1={awScreenX}
        y1={0}
        x2={awScreenX}
        y2={canvasSize.height}
        stroke="rgba(255, 255, 255, 0.34)"
        strokeWidth={1.15}
        pointerEvents="none"
      />

      {/* 4. Interactive Side Bearing Guides */}
      {glyph.asset && (
        <line
          data-testid="workspace-lsb-handle"
          x1={lsbScreenX}
          y1={0}
          x2={lsbScreenX}
          y2={canvasSize.height}
          stroke="transparent"
          strokeWidth={7}
          className={effectiveTool === 'select' ? 'cursor-ew-resize' : undefined}
          onMouseDown={(e) => {
            if (effectiveTool !== 'select' || e.button !== 0 || !currentSnapshot) return;
            e.stopPropagation();
            onSetDragState({
              kind: 'move_lsb',
              initialMetrics: { ...glyph.metrics },
              initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
              hasMoved: false,
            });
          }}
          onContextMenu={(e) => onOpenContextMenu(e, { kind: 'lsb' })}
        />
      )}
      <line
        x1={lsbScreenX}
        y1={0}
        x2={lsbScreenX}
        y2={canvasSize.height}
        stroke="#8CC63F"
        strokeWidth={dragState?.kind === 'move_lsb' ? 1.5 : 1}
        strokeDasharray="5 5"
        strokeOpacity={dragState?.kind === 'move_lsb' ? 0.9 : 0.44}
        pointerEvents="none"
      />
      <line
        x1={rsbScreenX}
        y1={0}
        x2={rsbScreenX}
        y2={canvasSize.height}
        stroke="#8CC63F"
        strokeWidth={1}
        strokeDasharray="5 5"
        strokeOpacity={0.44}
        pointerEvents="none"
      />

      {/* 5. Horizontal Metric Reference Lines */}
      {metricLines.map((line) => {
        const sy = fontToScreen(viewport, 0, line.y).y;
        if (sy < -24 || sy > canvasSize.height + 24) return null;
        return (
          <g key={line.key} pointerEvents="none">
            <line
              x1={0}
              y1={sy}
              x2={canvasSize.width}
              y2={sy}
              stroke={line.color}
              strokeWidth={line.y === 0 ? 1.35 : 1}
              strokeDasharray={line.dash}
              strokeOpacity={line.y === 0 ? 0.78 : 0.24}
            />
            <text
              x={line.align === 'left' ? 10 : canvasSize.width - 10}
              y={sy - 5}
              textAnchor={line.align === 'left' ? 'start' : 'end'}
              fill={line.color}
              fontSize={10}
              fontFamily="IBM Plex Mono, monospace"
              opacity={line.y === 0 ? 0.84 : 0.48}
            >
              {line.label}
            </text>
          </g>
        );
      })}

      {/* Origin & Advance Width Badges */}
      <circle cx={originScreen.x} cy={originScreen.y} r={3.2} fill="#8CC63F" />
      <text x={originScreen.x + 8} y={originScreen.y + 14} fill="#8E95A2" fontSize={10} fontFamily="IBM Plex Mono, monospace" opacity={0.72}>
        0,0
      </text>
      <text x={awScreenX + 6} y={originScreen.y + 14} fill="#B8BEC9" fontSize={10} fontFamily="IBM Plex Mono, monospace" opacity={0.72}>
        AW={glyph.metrics.advanceWidth}
      </text>

      {/* 7. Reference Arabic Ghost */}
      {showReferenceGhost && (
        <text
          x={(originScreen.x + awScreenX) / 2}
          y={originScreen.y}
          textAnchor="middle"
          fill="#64748B"
          fillOpacity={glyphHasArtwork ? 0.12 : 0.3}
          fontSize={m.unitsPerEm * 0.56 * viewport.pixelsPerUnit}
          fontFamily="Noto Naskh Arabic, serif"
          pointerEvents="none"
        >
          {glyph.referenceDisplay}
        </text>
      )}

      {/* 7b. Arabic Joining Context Preview Neighbors & Live Seam Diagnostics */}
      {showContextPreview && (
        <g data-testid="workspace-context-neighbors" pointerEvents="none">
          {contextualNeighbors.rightNeighbor &&
            (() => {
              const nb = contextualNeighbors.rightNeighbor;
              const rightShiftX =
                joiningDiagnostics?.rightSeam?.neighborShiftX ?? glyph.metrics.advanceWidth;
              const rightShiftY = joiningDiagnostics?.rightSeam?.neighborShiftY ?? 0;
              const nbAwScreenX = fontToScreen(viewport, rightShiftX + nb.metrics.advanceWidth, 0).x;
              return renderNeighbor(
                nb,
                rightShiftX,
                rightShiftY,
                nbAwScreenX,
                (awScreenX + nbAwScreenX) / 2,
              );
            })()}
          {contextualNeighbors.leftNeighbor &&
            (() => {
              const nb = contextualNeighbors.leftNeighbor;
              const leftShiftX =
                joiningDiagnostics?.leftSeam?.neighborShiftX ?? -nb.metrics.advanceWidth;
              const leftShiftY = joiningDiagnostics?.leftSeam?.neighborShiftY ?? 0;
              const nbStartScreenX = fontToScreen(viewport, leftShiftX, 0).x;
              return renderNeighbor(
                nb,
                leftShiftX,
                leftShiftY,
                nbStartScreenX,
                (nbStartScreenX + originScreen.x) / 2,
              );
            })()}

          {[joiningDiagnostics?.rightSeam, joiningDiagnostics?.leftSeam]
            .filter((seam): seam is JoinSeamReport => Boolean(seam))
            .map((seam) => {
              const sx = fontToScreen(viewport, seam.seamX, 0).x;
              const tone =
                seam.status === 'ok'
                  ? { stroke: '#8CC63F', fill: '#1D2817', text: '#C7F08B' }
                  : seam.status === 'gap'
                    ? { stroke: '#F87171', fill: '#3B1519', text: '#FECACA' }
                    : seam.status === 'step_mismatch'
                      ? { stroke: '#FBBF24', fill: '#332512', text: '#FDE68A' }
                      : { stroke: '#64748B', fill: '#1E222B', text: '#94A3B8' };

              const badgeText =
                seam.status === 'ok'
                  ? `JOIN ✓ ${seam.overlapUnits >= 0 ? `+${seam.overlapUnits}u` : `${seam.overlapUnits}u`}`
                  : seam.status === 'gap'
                    ? `GAP ${seam.overlapUnits}u`
                    : seam.status === 'step_mismatch'
                      ? `STEP Δ${Math.max(seam.verticalStepDelta, seam.thicknessDelta)}u`
                      : 'EMPTY';

              const bandTopY = seam.activeBand
                ? fontToScreen(viewport, seam.seamX, seam.activeBand.yMax).y
                : originScreen.y - 24;
              const bandBotY = seam.activeBand
                ? fontToScreen(viewport, seam.seamX, seam.activeBand.yMin).y
                : originScreen.y;
              const bandH = Math.max(6, bandBotY - bandTopY);
              const pillW = Math.max(62, badgeText.length * 6.2 + 12);
              const pillY = originScreen.y + 26;

              return (
                <g
                  key={seam.side}
                  data-testid={`workspace-join-seam-${seam.side}`}
                  data-seam-status={seam.status}
                >
                  {/* Seam Kashida band highlight */}
                  <rect
                    x={sx - 3}
                    y={bandTopY}
                    width={6}
                    height={bandH}
                    fill={tone.stroke}
                    fillOpacity={0.28}
                    stroke={tone.stroke}
                    strokeWidth={1.2}
                  />
                  {/* Neighbor Kashida comparison ticks when step mismatch exists */}
                  {seam.neighborBand && seam.status === 'step_mismatch' && (() => {
                    const nbTopY = fontToScreen(viewport, seam.seamX, seam.neighborBand.yMax).y;
                    const nbBotY = fontToScreen(viewport, seam.seamX, seam.neighborBand.yMin).y;
                    const dir = seam.side === 'right' ? 1 : -1;
                    return (
                      <line
                        x1={sx + dir * 7}
                        y1={nbTopY}
                        x2={sx + dir * 7}
                        y2={nbBotY}
                        stroke="#94A3B8"
                        strokeWidth={2}
                        strokeDasharray="2 2"
                      />
                    );
                  })()}
                  {/* Crisp seam status callout pill below baseline */}
                  <rect
                    x={sx - pillW / 2}
                    y={pillY}
                    width={pillW}
                    height={16}
                    rx={4}
                    fill={tone.fill}
                    stroke={tone.stroke}
                    strokeWidth={1}
                  />
                  <text
                    x={sx}
                    y={pillY + 11}
                    textAnchor="middle"
                    fill={tone.text}
                    fontSize={9}
                    fontWeight={600}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {badgeText}
                  </text>
                </g>
              );
            })}
        </g>
      )}
    </>
  );
}
