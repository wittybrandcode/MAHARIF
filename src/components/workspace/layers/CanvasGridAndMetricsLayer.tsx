import { memo, useMemo, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type {
  JoinSeamReport,
  LiveJoiningDiagnostics,
} from '../../../domain/arabicSmartTools';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
} from '../../../domain/componentResolver';
import { resolveZoomAdaptiveGrid } from '../../../domain/fontUnits';
import type { FontProject, GlyphDefinition } from '../../../domain/types';
import {
  cloneWorkspaceSnapshot,
  fontToScreen,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import { GlyphCompositeLayers } from '../../preview/primitives';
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
    rightShiftX?: number | null;
    leftShiftX?: number | null;
  };
  joiningDiagnostics?: LiveJoiningDiagnostics | null;
  onSelectGlyph?: (glyphId: string) => void;
  onSetDragState: (drag: DragInteraction) => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

export const CanvasGridAndMetricsLayer = memo(function CanvasGridAndMetricsLayer({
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
  onSelectGlyph,
  onSetDragState,
  onOpenContextMenu,
}: CanvasGridAndMetricsLayerProps) {
  const m = project.metrics;
  const [hoveredNeighborSide, setHoveredNeighborSide] = useState<'right' | 'left' | null>(null);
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
    side: 'right' | 'left',
    nb: GlyphDefinition,
    shiftX: number,
    shiftY: number,
    edgeScreenX: number,
    labelMidX: number,
  ) => {
    const nbHasArt = glyphHasResolvedArtwork(nb, glyphsById);
    const isHovered = hoveredNeighborSide === side;
    const canJump = Boolean(onSelectGlyph) && effectiveTool === 'select';
    const minBoxX = Math.min(
      fontToScreen(viewport, shiftX, 0).x,
      fontToScreen(viewport, shiftX + nb.metrics.advanceWidth, 0).x,
    );
    const boxW = Math.max(24, Math.abs(nb.metrics.advanceWidth * viewport.pixelsPerUnit));

    return (
      <g
        data-testid={side === 'right' ? 'canvas-neighbor-right' : 'canvas-neighbor-left'}
        data-neighbor-glyph={nb.productionName}
        opacity={isHovered ? 0.54 : 0.24}
        className={canJump ? 'cursor-pointer' : undefined}
        style={{ transition: 'opacity 140ms ease' }}
        onMouseEnter={() => {
          if (canJump) setHoveredNeighborSide(side);
        }}
        onMouseLeave={() => {
          setHoveredNeighborSide((prev) => (prev === side ? null : prev));
        }}
        onMouseDown={(e) => {
          if (!canJump || e.button !== 0) return;
          e.stopPropagation();
        }}
        onClick={(e) => {
          if (!canJump || !onSelectGlyph) return;
          e.stopPropagation();
          onSelectGlyph(nb.id);
        }}
        onDoubleClick={(e) => {
          if (!onSelectGlyph) return;
          e.stopPropagation();
          onSelectGlyph(nb.id);
        }}
      >
        {/* Interactive hit box for neighbor click-to-edit */}
        <rect
          x={minBoxX}
          y={ascenderY}
          width={boxW}
          height={Math.max(40, descenderY - ascenderY)}
          fill={isHovered ? 'rgba(56, 189, 248, 0.06)' : 'transparent'}
          stroke={isHovered ? '#38BDF8' : 'transparent'}
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        <line
          x1={edgeScreenX}
          y1={ascenderY}
          x2={edgeScreenX}
          y2={descenderY}
          stroke={isHovered ? '#38BDF8' : '#475569'}
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        {nbHasArt ? (
          <g
            transform={`translate(${viewport.originScreenX + shiftX * viewport.pixelsPerUnit}, ${viewport.originScreenY - shiftY * viewport.pixelsPerUnit}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
          >
            <GlyphCompositeLayers
              glyph={nb}
              glyphsById={glyphsById}
              fill={isHovered ? '#E2E8F0' : '#CBD5E1'}
            />
          </g>
        ) : (
          <text
            x={labelMidX}
            y={originScreen.y}
            textAnchor="middle"
            fill={isHovered ? '#E2E8F0' : '#94A3B8'}
            fontSize={m.unitsPerEm * 0.52 * viewport.pixelsPerUnit}
            fontFamily="Noto Naskh Arabic, serif"
          >
            {nb.referenceDisplay}
          </text>
        )}
        {/* Neighbor glyph label shown cleanly on hover */}
        {isHovered && (
          <g pointerEvents="none">
            <rect
              x={labelMidX - 46}
              y={ascenderY + 6}
              width={92}
              height={16}
              rx={0}
              fill="#0B1622"
              stroke="#38BDF8"
              strokeWidth={1}
            />
            <text
              x={labelMidX}
              y={ascenderY + 17}
              textAnchor="middle"
              fill="#E0F2FE"
              fontSize={9}
              fontFamily="IBM Plex Mono, monospace"
            >
              {nb.productionName}
            </text>
          </g>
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
      <line
        x1={lsbScreenX}
        y1={0}
        x2={lsbScreenX}
        y2={canvasSize.height}
        stroke={dragState?.kind === 'move_lsb' ? '#38BDF8' : '#8CC63F'}
        strokeWidth={dragState?.kind === 'move_lsb' ? 1.5 : 1}
        strokeDasharray="5 5"
        strokeOpacity={dragState?.kind === 'move_lsb' ? 0.95 : 0.44}
        pointerEvents="none"
      />
      <line
        data-testid="workspace-rsb-guide-handle"
        x1={rsbScreenX}
        y1={0}
        x2={rsbScreenX}
        y2={canvasSize.height}
        stroke="transparent"
        strokeWidth={7}
        className={effectiveTool === 'select' ? 'cursor-ew-resize' : undefined}
        onMouseDown={(e) => {
          if (effectiveTool !== 'select' || e.button !== 0 || !currentSnapshot) return;
          e.stopPropagation();
          onSetDragState({
            kind: 'move_rsb',
            initialMetrics: { ...glyph.metrics },
            initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
            hasMoved: false,
          });
        }}
        onContextMenu={(e) => onOpenContextMenu(e, { kind: 'advance_width' })}
      />
      <line
        x1={rsbScreenX}
        y1={0}
        x2={rsbScreenX}
        y2={canvasSize.height}
        stroke={dragState?.kind === 'move_rsb' ? '#38BDF8' : '#8CC63F'}
        strokeWidth={dragState?.kind === 'move_rsb' ? 1.5 : 1}
        strokeDasharray="5 5"
        strokeOpacity={dragState?.kind === 'move_rsb' ? 0.95 : 0.44}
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
        <g data-testid="workspace-context-neighbors">
          {/* Continuous subtle sky baseline joining guide across active glyph & live neighbors */}
          {(contextualNeighbors.rightNeighbor || contextualNeighbors.leftNeighbor) && (
            <line
              x1={
                contextualNeighbors.leftNeighbor
                  ? fontToScreen(
                      viewport,
                      joiningDiagnostics?.leftSeam?.neighborShiftX ??
                        contextualNeighbors.leftShiftX ??
                        -contextualNeighbors.leftNeighbor.metrics.advanceWidth,
                      0,
                    ).x
                  : originScreen.x
              }
              y1={originScreen.y}
              x2={
                contextualNeighbors.rightNeighbor
                  ? fontToScreen(
                      viewport,
                      (joiningDiagnostics?.rightSeam?.neighborShiftX ??
                        contextualNeighbors.rightShiftX ??
                        glyph.metrics.advanceWidth) +
                        contextualNeighbors.rightNeighbor.metrics.advanceWidth,
                      0,
                    ).x
                  : awScreenX
              }
              y2={originScreen.y}
              stroke="#38BDF8"
              strokeWidth={1.25}
              strokeOpacity={0.42}
              strokeDasharray="6 4"
              pointerEvents="none"
            />
          )}
          {contextualNeighbors.rightNeighbor &&
            (() => {
              const nb = contextualNeighbors.rightNeighbor;
              const rightShiftX =
                joiningDiagnostics?.rightSeam?.neighborShiftX ??
                contextualNeighbors.rightShiftX ??
                glyph.metrics.advanceWidth;
              const rightShiftY = joiningDiagnostics?.rightSeam?.neighborShiftY ?? 0;
              const nbAwScreenX = fontToScreen(viewport, rightShiftX + nb.metrics.advanceWidth, 0).x;
              return renderNeighbor(
                'right',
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
                joiningDiagnostics?.leftSeam?.neighborShiftX ??
                contextualNeighbors.leftShiftX ??
                -nb.metrics.advanceWidth;
              const leftShiftY = joiningDiagnostics?.leftSeam?.neighborShiftY ?? 0;
              const nbStartScreenX = fontToScreen(viewport, leftShiftX, 0).x;
              return renderNeighbor(
                'left',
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
                    rx={0}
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

      {/* 8. Interactive LSB & RSB Sidebearing Drag Handles (rendered above neighbor hit boxes) */}
      {effectiveTool === 'select' && currentSnapshot && (
        <g>
          <g
            data-testid="canvas-lsb-handle"
            className="cursor-ew-resize"
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              onSetDragState({
                kind: 'move_lsb',
                initialMetrics: { ...glyph.metrics },
                initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                hasMoved: false,
              });
            }}
          >
            <rect
              x={lsbScreenX - 27}
              y={descenderY - 19}
              width={54}
              height={16}
              rx={0}
              fill={dragState?.kind === 'move_lsb' ? '#0C2433' : '#161B22'}
              stroke={
                dragState?.kind === 'move_lsb' || glyph.metrics.lsbLink
                  ? '#38BDF8'
                  : 'rgba(140, 198, 63, 0.55)'
              }
              strokeWidth={1}
            />
            <text
              x={lsbScreenX}
              y={descenderY - 8}
              textAnchor="middle"
              fill={glyph.metrics.lsbLink ? '#7DD3FC' : '#A3D95B'}
              fontSize={8.5}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
            >
              {glyph.metrics.lsbLink ? '=' : ''}LSB {glyph.metrics.leftSideBearing}
            </text>
          </g>
          <g
            data-testid="canvas-rsb-handle"
            className="cursor-ew-resize"
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              onSetDragState({
                kind: 'move_rsb',
                initialMetrics: { ...glyph.metrics },
                initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                hasMoved: false,
              });
            }}
          >
            <rect
              x={awScreenX - 27}
              y={descenderY - 19}
              width={54}
              height={16}
              rx={0}
              fill={dragState?.kind === 'move_rsb' || dragState?.kind === 'move_advance_width' ? '#0C2433' : '#161B22'}
              stroke={dragState?.kind === 'move_rsb' || dragState?.kind === 'move_advance_width' ? '#38BDF8' : 'rgba(56, 189, 248, 0.55)'}
              strokeWidth={1}
            />
            <text
              x={awScreenX}
              y={descenderY - 8}
              textAnchor="middle"
              fill="#7DD3FC"
              fontSize={8.5}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
            >
              {glyph.metrics.rsbLink ? '=' : ''}RSB {glyph.metrics.rightSideBearing}
            </text>
          </g>
        </g>
      )}

      {/* Live tabular readout banner while dragging LSB / RSB / AW */}
      {(dragState?.kind === 'move_lsb' ||
        dragState?.kind === 'move_rsb' ||
        dragState?.kind === 'move_advance_width') && (
        <g pointerEvents="none" data-testid="canvas-sidebearing-live-readout">
          <rect
            x={(dragState.kind === 'move_lsb' ? lsbScreenX : awScreenX) - 89}
            y={ascenderY - 25}
            width={178}
            height={19}
            rx={0}
            fill="#0B1622"
            stroke="#38BDF8"
            strokeWidth={1}
          />
          <text
            x={dragState.kind === 'move_lsb' ? lsbScreenX : awScreenX}
            y={ascenderY - 12.5}
            textAnchor="middle"
            fill="#E0F2FE"
            fontSize={9.5}
            fontWeight={600}
            fontFamily="IBM Plex Mono, monospace"
          >
            {`LSB ${glyph.metrics.leftSideBearing}u · RSB ${glyph.metrics.rightSideBearing}u · AW ${glyph.metrics.advanceWidth}u`}
          </text>
        </g>
      )}
    </>
  );
});
