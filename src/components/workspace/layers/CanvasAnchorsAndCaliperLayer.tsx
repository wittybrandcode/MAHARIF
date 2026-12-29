import type { MouseEvent as ReactMouseEvent } from 'react';
import { ANCHOR_CLASS_META, type MarkAttachmentPreview } from '../../../domain/anchorEngine';
import type { MarkCloudResult } from '../../../domain/arabicSmartTools';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../../../domain/previewPathResolver';
import type { StackedDiacriticPreviewResult } from '../../../domain/stackedDiacriticPreview';
import type { GlyphDefinition, PinnedRuler } from '../../../domain/types';
import {
  cloneWorkspaceSnapshot,
  computeCaliperMeasurement,
  fontToScreen,
  type CaliperMeasurement,
  type WorkspaceSnapshot,
  type WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import type {
  ActiveTool,
  DragInteraction,
  InspectorTab,
  WorkspaceContextTarget,
} from '../workspaceTypes';

interface CanvasAnchorsAndCaliperLayerProps {
  glyph: GlyphDefinition;
  canvasSize: { width: number; height: number };
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  currentSnapshot: WorkspaceSnapshot | null;
  selectedAnchorId: string | null;
  isMarkGlyph: boolean;
  previewPartnerGlyph: GlyphDefinition | null;
  markAttachmentPreview: MarkAttachmentPreview | null;
  showMarkCloud?: boolean;
  markCloudOverlay?: MarkCloudResult | null;
  stackedDiacriticPreview?: StackedDiacriticPreviewResult | null;
  activeCaliper: CaliperMeasurement | null;
  pinnedRulers?: PinnedRuler[];
  showCrosshair: boolean;
  pointerFontPos: { x: number; y: number } | null;
  onSelectAnchorId: (id: string) => void;
  onSetInspectorTab: (tab: InspectorTab) => void;
  onSetDragState: (drag: DragInteraction) => void;
  onClearCaliper?: () => void;
  onConvertRulerToGuide?: (
    ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
    mode?: 'auto' | 'horizontal' | 'vertical' | 'angled',
    scope?: 'project' | 'glyph',
  ) => void;
  onDeletePinnedRuler?: (rulerId: string) => void;
  onOpenContextMenu: (e: ReactMouseEvent<Element>, target: WorkspaceContextTarget) => void;
}

export function CanvasAnchorsAndCaliperLayer({
  glyph,
  canvasSize,
  viewport,
  effectiveTool,
  currentSnapshot,
  selectedAnchorId,
  isMarkGlyph,
  previewPartnerGlyph,
  markAttachmentPreview,
  showMarkCloud = false,
  markCloudOverlay = null,
  stackedDiacriticPreview = null,
  activeCaliper,
  pinnedRulers = [],
  showCrosshair,
  pointerFontPos,
  onSelectAnchorId,
  onSetInspectorTab,
  onSetDragState,
  onClearCaliper,
  onConvertRulerToGuide,
  onDeletePinnedRuler,
  onOpenContextMenu,
}: CanvasAnchorsAndCaliperLayerProps) {
  return (
    <>
      {/* 8b. Mark Cloud Overlay (simultaneous diacritics + collision diagnostics) */}
      {showMarkCloud && markCloudOverlay && markCloudOverlay.applicable && (
        <g
          data-testid="workspace-mark-cloud"
          data-collisions={markCloudOverlay.collisionCount}
          data-mark-count={markCloudOverlay.items.length}
          pointerEvents="none"
        >
          <g
            transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
          >
            {markCloudOverlay.items.map((item) => {
              const fill = item.colliding
                ? '#F87171'
                : item.tight
                  ? '#FBBF24'
                  : '#38BDF8';
              const stroke = item.colliding
                ? '#EF4444'
                : item.tight
                  ? '#F59E0B'
                  : '#7DD3FC';
              const resolvedCloud = resolvePreviewDisplayPaths(item.pathData, 'nonzero');
              if (!resolvedCloud.d) return null;
              return (
                <g
                  key={item.key}
                  data-testid={`mark-cloud-item-${item.key}`}
                  data-colliding={item.colliding ? 'true' : 'false'}
                >
                  <path
                    d={resolvedCloud.d}
                    fill={fill}
                    fillOpacity={item.colliding ? 0.36 : item.tight ? 0.3 : 0.22}
                    stroke={stroke}
                    strokeOpacity={item.colliding ? 0.92 : 0.58}
                    strokeWidth={
                      (item.colliding ? 1.5 : 0.9) / Math.max(0.08, viewport.pixelsPerUnit)
                    }
                    strokeDasharray={
                      item.colliding
                        ? `${4 / Math.max(0.08, viewport.pixelsPerUnit)} ${2.5 / Math.max(0.08, viewport.pixelsPerUnit)}`
                        : undefined
                    }
                    fillRule={resolvedCloud.fillRule}
                  />
                </g>
              );
            })}
          </g>

          {/* Highlight colliding mark bounding callouts in crisp screen coordinates */}
          {markCloudOverlay.items
            .filter((item) => item.colliding)
            .slice(0, 3)
            .map((item, idx) => {
              const tl = fontToScreen(viewport, item.bounds.minX, item.bounds.maxY);
              const br = fontToScreen(viewport, item.bounds.maxX, item.bounds.minY);
              const boxW = Math.max(8, br.x - tl.x);
              const boxH = Math.max(8, br.y - tl.y);
              const labelX = br.x + 6;
              const labelY = tl.y + 11 + idx * 14;
              return (
                <g key={`collide-${item.key}`} data-testid={`mark-cloud-collision-${item.key}`}>
                  <rect
                    x={tl.x - 2}
                    y={tl.y - 2}
                    width={boxW + 4}
                    height={boxH + 4}
                    fill="none"
                    stroke="#F87171"
                    strokeWidth={1.1}
                    strokeDasharray="3 2"
                  />
                  <rect
                    x={labelX - 3}
                    y={labelY - 9}
                    width={82}
                    height={13}
                    fill="#3B1519"
                    stroke="#F87171"
                    strokeWidth={0.75}
                  />
                  <text
                    x={labelX}
                    y={labelY}
                    fill="#FECACA"
                    fontSize={9}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {`${item.productionName} ${item.clearanceUnits}u`}
                  </text>
                </g>
              );
            })}

          {/* Show subtle estimated anchor target rings if glyph has no explicit top/bottom anchors */}
          {markCloudOverlay.topAnchor.estimated &&
            (() => {
              const pt = fontToScreen(
                viewport,
                markCloudOverlay.topAnchor.x,
                markCloudOverlay.topAnchor.y,
              );
              return (
                <g opacity={0.75}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={6}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={1}
                    strokeDasharray="2 2"
                  />
                  <text
                    x={pt.x + 9}
                    y={pt.y + 3}
                    fill="#7DD3FC"
                    fontSize={9}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    top (est)
                  </text>
                </g>
              );
            })()}
          {markCloudOverlay.bottomAnchor.estimated &&
            (() => {
              const pt = fontToScreen(
                viewport,
                markCloudOverlay.bottomAnchor.x,
                markCloudOverlay.bottomAnchor.y,
              );
              return (
                <g opacity={0.75}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={6}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={1}
                    strokeDasharray="2 2"
                  />
                  <text
                    x={pt.x + 9}
                    y={pt.y + 3}
                    fill="#7DD3FC"
                    fontSize={9}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    bottom (est)
                  </text>
                </g>
              );
            })()}
        </g>
      )}

      {/* 8c. Live Stacked Compound Diacritics Overlay (mark + mkmk GPOS parity) */}
      {stackedDiacriticPreview &&
        stackedDiacriticPreview.applicable &&
        stackedDiacriticPreview.layers.length > 0 && (
          <g
            data-testid="workspace-stacked-diacritics-overlay"
            data-preset={stackedDiacriticPreview.preset.id}
            data-layer-count={stackedDiacriticPreview.layers.length}
            pointerEvents="none"
          >
            <g
              transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
            >
              {stackedDiacriticPreview.layers.map((layer, idx) => {
                const resolved = resolvePreviewDisplayPaths(layer.pathData, 'nonzero');
                if (!resolved.d) return null;
                const mkmkCollides =
                  idx > 0 && Boolean(stackedDiacriticPreview.markToMarkCollision?.collides);
                const isCollision = layer.collidesWithBase || mkmkCollides;
                const fill = isCollision
                  ? '#F87171'
                  : layer.gposLookup === 'mkmk'
                    ? '#8CC63F'
                    : '#38BDF8';
                const stroke = isCollision
                  ? '#EF4444'
                  : layer.gposLookup === 'mkmk'
                    ? '#A3E635'
                    : '#7DD3FC';
                return (
                  <path
                    key={layer.key}
                    data-testid={`stacked-diacritic-layer-${layer.productionName}`}
                    data-gpos-lookup={layer.gposLookup}
                    d={resolved.d}
                    fill={fill}
                    fillOpacity={isCollision ? 0.44 : layer.gposLookup === 'mkmk' ? 0.42 : 0.36}
                    stroke={stroke}
                    strokeOpacity={0.95}
                    strokeWidth={1.3 / Math.max(0.08, viewport.pixelsPerUnit)}
                    fillRule={resolved.fillRule}
                  />
                );
              })}
            </g>

            {/* Connector & sharp 0px clearance telemetry badge */}
            {(() => {
              const first = stackedDiacriticPreview.layers[0];
              const second = stackedDiacriticPreview.layers[1];
              const p1 = fontToScreen(viewport, first.anchorPoint.x, first.anchorPoint.y);
              const p2 = second
                ? fontToScreen(viewport, second.anchorPoint.x, second.anchorPoint.y)
                : null;
              const topLayer = second ?? first;
              const badgeAnchor = topLayer.bounds
                ? fontToScreen(
                    viewport,
                    (topLayer.bounds.minX + topLayer.bounds.maxX) / 2,
                    topLayer.bounds.maxY,
                  )
                : p2 ?? p1;
              const mkmk = stackedDiacriticPreview.markToMarkCollision;
              const hasDanger =
                stackedDiacriticPreview.anyBaseCollision || Boolean(mkmk?.collides);
              const gapText = mkmk
                ? mkmk.collides
                  ? `mkmk -${mkmk.overlapY}u`
                  : `mkmk +${mkmk.verticalGap}u`
                : stackedDiacriticPreview.minBaseClearance !== null
                  ? `mark ${stackedDiacriticPreview.minBaseClearance >= 0 ? '+' : ''}${stackedDiacriticPreview.minBaseClearance}u`
                  : 'mark';
              const badgeText = `${stackedDiacriticPreview.preset.labelEn} · ${gapText}`;
              const badgeW = Math.max(132, badgeText.length * 6.1 + 14);
              const rawAboveY = badgeAnchor.y - 24;
              const rightSidePt = topLayer.bounds
                ? fontToScreen(
                    viewport,
                    topLayer.bounds.maxX,
                    (topLayer.bounds.minY + topLayer.bounds.maxY) / 2,
                  )
                : p2 ?? p1;
              const placeBeside = rawAboveY < 8;
              const badgeX = Math.max(
                8,
                Math.min(
                  canvasSize.width - badgeW - 8,
                  placeBeside ? rightSidePt.x + 12 : badgeAnchor.x - badgeW / 2,
                ),
              );
              const badgeY = Math.max(
                8,
                Math.min(
                  canvasSize.height - 25,
                  placeBeside ? rightSidePt.y - 8.5 : rawAboveY,
                ),
              );
              return (
                <g>
                  {p2 && (
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={hasDanger ? '#F87171' : '#8CC63F'}
                      strokeWidth={1.2}
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle
                    cx={p1.x}
                    cy={p1.y}
                    r={3}
                    fill="#14171C"
                    stroke="#38BDF8"
                    strokeWidth={1.3}
                  />
                  {p2 && (
                    <circle
                      cx={p2.x}
                      cy={p2.y}
                      r={3}
                      fill="#14171C"
                      stroke={hasDanger ? '#F87171' : '#8CC63F'}
                      strokeWidth={1.3}
                    />
                  )}
                  <rect
                    x={badgeX}
                    y={badgeY}
                    width={badgeW}
                    height={17}
                    rx={0}
                    fill={hasDanger ? '#3B1519' : '#16181D'}
                    stroke={hasDanger ? '#F87171' : '#8CC63F'}
                    strokeWidth={0.9}
                  />
                  <text
                    x={badgeX + badgeW / 2}
                    y={badgeY + 11.5}
                    textAnchor="middle"
                    fill={hasDanger ? '#FECACA' : '#DCE0E8'}
                    fontSize={9.5}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {badgeText}
                  </text>
                </g>
              );
            })()}
          </g>
        )}

      {/* 9. Live Mark Attachment Preview Overlay */}
      {previewPartnerGlyph && markAttachmentPreview && (
        <g data-testid="workspace-mark-preview" pointerEvents="none">
          {(() => {
            const shiftX = isMarkGlyph ? -markAttachmentPreview.deltaX : markAttachmentPreview.deltaX;
            const shiftY = isMarkGlyph ? -markAttachmentPreview.deltaY : markAttachmentPreview.deltaY;
            const targetAnchorPt = fontToScreen(
              viewport,
              markAttachmentPreview.baseAnchor.x,
              markAttachmentPreview.baseAnchor.y,
            );
            return (
              <>
                {previewPartnerGlyph.asset ? (() => {
                  const resolvedPartner = resolvePreviewDisplayPathsForGlyph(previewPartnerGlyph);
                  return (
                    <g
                      transform={`translate(${viewport.originScreenX + (previewPartnerGlyph.metrics.offsetX + shiftX) * viewport.pixelsPerUnit}, ${viewport.originScreenY - (previewPartnerGlyph.metrics.offsetY + shiftY) * viewport.pixelsPerUnit}) scale(${previewPartnerGlyph.metrics.scaleX * viewport.pixelsPerUnit}, ${-previewPartnerGlyph.metrics.scaleY * viewport.pixelsPerUnit})`}
                    >
                      {resolvedPartner.d && (
                        <path
                          d={resolvedPartner.d}
                          fill={isMarkGlyph ? '#8CC63F' : '#B8BEC9'}
                          fillOpacity={0.58}
                          fillRule={resolvedPartner.fillRule}
                        />
                      )}
                    </g>
                  );
                })() : (
                  <g>
                    <circle cx={targetAnchorPt.x} cy={targetAnchorPt.y} r={14} fill="rgba(140, 198, 63, 0.14)" stroke="#8CC63F" strokeWidth={1.25} strokeDasharray="3 2" />
                    <text x={targetAnchorPt.x} y={targetAnchorPt.y + 4} textAnchor="middle" fill="#DCE0E8" fontSize={14} fontFamily="Noto Naskh Arabic, serif">
                      {previewPartnerGlyph.baseChar}
                    </text>
                  </g>
                )}
                {!isMarkGlyph && (
                  <circle cx={targetAnchorPt.x} cy={targetAnchorPt.y} r={9} fill="none" stroke="#8CC63F" strokeWidth={1} strokeDasharray="3 2" />
                )}
              </>
            );
          })()}
        </g>
      )}

      {/* 10. Interactive Mark & Cursive Attachment Anchors */}
      {glyph.anchors.map((anc) => {
        if (anc.visible === false) return null;
        const pt = fontToScreen(viewport, anc.x, anc.y);
        const meta = ANCHOR_CLASS_META[anc.anchorClass];
        const isSelected = selectedAnchorId === anc.id;
        const isLocked = Boolean(anc.locked);
        const canInteract = effectiveTool === 'select' || effectiveTool === 'anchor';
        const radius = isSelected ? 5.5 : 4.2;
        return (
          <g
            key={anc.id}
            data-testid={`workspace-anchor-${anc.name}`}
            data-locked={isLocked ? 'true' : 'false'}
            className={canInteract ? (isLocked ? 'cursor-pointer' : 'cursor-move') : undefined}
            opacity={isLocked ? 0.72 : 1}
            onMouseDown={(e) => {
              if (!canInteract || e.button !== 0 || !currentSnapshot) return;
              e.stopPropagation();
              onSelectAnchorId(anc.id);
              onSetInspectorTab('anchors');
              if (isLocked) return;
              onSetDragState({
                kind: 'move_anchor',
                anchorId: anc.id,
                initialSnapshot: cloneWorkspaceSnapshot(currentSnapshot),
                hasMoved: false,
              });
            }}
            onContextMenu={(e) => {
              onSelectAnchorId(anc.id);
              onSetInspectorTab('anchors');
              onOpenContextMenu(e, { kind: 'anchor', anchorId: anc.id });
            }}
          >
            {isSelected && (
              <circle cx={pt.x} cy={pt.y} r={10} fill="none" stroke={meta.color} strokeWidth={1.25} strokeOpacity={0.75} />
            )}
            <circle cx={pt.x} cy={pt.y} r={11} fill="transparent" />
            <polygon
              points={`${pt.x},${pt.y - radius} ${pt.x + radius},${pt.y} ${pt.x},${pt.y + radius} ${pt.x - radius},${pt.y}`}
              fill={isLocked ? '#1A1E26' : meta.color}
              fillOpacity={isSelected ? 1 : 0.82}
              stroke={isLocked ? meta.color : '#0E1013'}
              strokeWidth={isLocked ? 1.5 : 1.25}
            />
            <text
              x={pt.x + 9}
              y={pt.y + 3.5}
              fill={meta.color}
              fontSize={10}
              fontWeight={isSelected ? 600 : 400}
              fontFamily="IBM Plex Mono, monospace"
              opacity={isSelected ? 0.96 : 0.62}
              pointerEvents="none"
            >
              {isSelected ? `${anc.name} (${anc.x}, ${anc.y})` : anc.name}
            </text>
          </g>
        );
      })}

      {/* 12. Pinned Measurement Rulers (Multiple per Glyph) */}
      {pinnedRulers.map((ruler, idx) => {
        if (!ruler.visible) return null;
        const m = computeCaliperMeasurement(ruler.p1, ruler.p2);
        const s1 = fontToScreen(viewport, m.p1.x, m.p1.y);
        const s2 = fontToScreen(viewport, m.p2.x, m.p2.y);
        const mid = fontToScreen(viewport, m.midpoint.x, m.midpoint.y);
        const prefix = ruler.label?.trim() || `#${idx + 1}`;
        const badgeLabel = `${prefix} · D ${m.distance}u · ΔX ${m.dx} · ΔY ${m.dy} · ${m.angleDeg}°`;
        const convertBtnW = onConvertRulerToGuide ? 20 : 0;
        const deleteBtnW = onDeletePinnedRuler ? 18 : 0;
        const actionsW = convertBtnW + deleteBtnW;
        const textW = Math.max(158, badgeLabel.length * 6.25 + 18);
        const badgeW = textW + actionsW;
        const badgeLeft = mid.x - badgeW / 2;
        const badgeTop = mid.y - 24;
        const ctxTarget: WorkspaceContextTarget = {
          kind: 'caliper',
          rulerId: ruler.id,
          p1: ruler.p1,
          p2: ruler.p2,
          midpoint: m.midpoint,
        };
        return (
          <g
            key={ruler.id}
            data-testid={`workspace-pinned-ruler-${idx}`}
            data-ruler-id={ruler.id}
          >
            <line x1={s1.x} y1={s1.y} x2={s2.x} y2={s1.y} stroke="#8CC63F" strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.4} pointerEvents="none" />
            <line x1={s2.x} y1={s1.y} x2={s2.x} y2={s2.y} stroke="#8CC63F" strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.4} pointerEvents="none" />
            <line x1={s1.x} y1={s1.y} x2={s2.x} y2={s2.y} stroke="#8CC63F" strokeWidth={1.75} pointerEvents="none" />
            <line
              x1={s1.x}
              y1={s1.y}
              x2={s2.x}
              y2={s2.y}
              stroke="transparent"
              strokeWidth={12}
              pointerEvents="stroke"
              onContextMenu={(e) => onOpenContextMenu(e, ctxTarget)}
            />
            <circle cx={s1.x} cy={s1.y} r={3.5} fill="#14171C" stroke="#8CC63F" strokeWidth={1.5} pointerEvents="none" />
            <circle cx={s2.x} cy={s2.y} r={3.5} fill="#14171C" stroke="#8CC63F" strokeWidth={1.5} pointerEvents="none" />
            <rect
              x={badgeLeft}
              y={badgeTop}
              width={badgeW}
              height={18}
              rx={0}
              fill="#16181D"
              stroke="#8CC63F"
              strokeOpacity={0.85}
              strokeWidth={1}
              pointerEvents="auto"
              onContextMenu={(e) => onOpenContextMenu(e, ctxTarget)}
            />
            <text
              x={badgeLeft + textW / 2}
              y={badgeTop + 12}
              textAnchor="middle"
              fill="#DCE0E8"
              fontSize={9.75}
              fontFamily="IBM Plex Mono, monospace"
              pointerEvents="none"
            >
              {badgeLabel}
            </text>
            {onConvertRulerToGuide && (
              <g
                data-testid={`workspace-ruler-convert-${idx}`}
                className="cursor-pointer"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onConvertRulerToGuide(ruler, 'auto', 'glyph');
                }}
              >
                <title>Convert ruler to guide</title>
                <rect
                  x={badgeLeft + textW}
                  y={badgeTop}
                  width={convertBtnW}
                  height={18}
                  fill="#1D2630"
                  stroke="#38BDF8"
                  strokeOpacity={0.6}
                  strokeWidth={0.75}
                />
                {/* Crisp slanted guide line icon */}
                <line
                  x1={badgeLeft + textW + 5}
                  y1={badgeTop + 13}
                  x2={badgeLeft + textW + 15}
                  y2={badgeTop + 5}
                  stroke="#38BDF8"
                  strokeWidth={1.5}
                  strokeDasharray="2.5 1.5"
                />
                <circle
                  cx={badgeLeft + textW + 10}
                  cy={badgeTop + 9}
                  r={1.7}
                  fill="#14171C"
                  stroke="#38BDF8"
                  strokeWidth={1.1}
                />
              </g>
            )}
            {onDeletePinnedRuler && (
              <g
                data-testid={`workspace-ruler-delete-${idx}`}
                className="cursor-pointer"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeletePinnedRuler(ruler.id);
                }}
              >
                <title>Delete ruler</title>
                <rect
                  x={badgeLeft + textW + convertBtnW}
                  y={badgeTop}
                  width={deleteBtnW}
                  height={18}
                  fill="#242830"
                  stroke="#8CC63F"
                  strokeOpacity={0.5}
                  strokeWidth={0.75}
                />
                <line
                  x1={badgeLeft + badgeW - deleteBtnW + 5.5}
                  y1={badgeTop + 5.5}
                  x2={badgeLeft + badgeW - 5.5}
                  y2={badgeTop + 12.5}
                  stroke="#F87171"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
                <line
                  x1={badgeLeft + badgeW - 5.5}
                  y1={badgeTop + 5.5}
                  x2={badgeLeft + badgeW - deleteBtnW + 5.5}
                  y2={badgeTop + 12.5}
                  stroke="#F87171"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
              </g>
            )}
          </g>
        );
      })}

      {/* 12b. Live Caliper Rubber-Band During Active Measure Drag (M) */}
      {activeCaliper &&
        (() => {
          const s1 = fontToScreen(viewport, activeCaliper.p1.x, activeCaliper.p1.y);
          const s2 = fontToScreen(viewport, activeCaliper.p2.x, activeCaliper.p2.y);
          const mid = fontToScreen(viewport, activeCaliper.midpoint.x, activeCaliper.midpoint.y);
          const badgeLabel = `D ${activeCaliper.distance}u · ΔX ${activeCaliper.dx} · ΔY ${activeCaliper.dy} · ${activeCaliper.angleDeg}°`;
          const badgeW = Math.max(170, badgeLabel.length * 6.2 + 16);
          const badgeLeft = mid.x - badgeW / 2;
          const badgeTop = mid.y - 24;
          return (
            <g data-testid="workspace-caliper-overlay" pointerEvents="none">
              <line x1={s1.x} y1={s1.y} x2={s2.x} y2={s1.y} stroke="#A3E635" strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.55} />
              <line x1={s2.x} y1={s1.y} x2={s2.x} y2={s2.y} stroke="#A3E635" strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.55} />
              <line x1={s1.x} y1={s1.y} x2={s2.x} y2={s2.y} stroke="#A3E635" strokeWidth={1.85} />
              <circle cx={s1.x} cy={s1.y} r={3.5} fill="#14171C" stroke="#A3E635" strokeWidth={1.5} />
              <circle cx={s2.x} cy={s2.y} r={3.5} fill="#14171C" stroke="#A3E635" strokeWidth={1.5} />
              <rect
                x={badgeLeft}
                y={badgeTop}
                width={badgeW}
                height={18}
                rx={0}
                fill="#16181D"
                stroke="#A3E63F"
                strokeOpacity={0.9}
                strokeWidth={1}
              />
              <text
                x={badgeLeft + badgeW / 2}
                y={badgeTop + 12}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize={10}
                fontFamily="IBM Plex Mono, monospace"
              >
                {badgeLabel}
              </text>
            </g>
          );
        })()}
      {void onClearCaliper}

      {/* 13. Full-Canvas Live Pointer Crosshair (C) */}
      {showCrosshair &&
        pointerFontPos &&
        (() => {
          const p = fontToScreen(viewport, pointerFontPos.x, pointerFontPos.y);
          return (
            <g data-testid="workspace-crosshair-overlay" pointerEvents="none">
              <line x1={p.x} y1={0} x2={p.x} y2={canvasSize.height} stroke="#8E95A2" strokeWidth={1} strokeDasharray="2 3" strokeOpacity={0.5} />
              <line x1={0} y1={p.y} x2={canvasSize.width} y2={p.y} stroke="#8E95A2" strokeWidth={1} strokeDasharray="2 3" strokeOpacity={0.5} />
            </g>
          );
        })()}
    </>
  );
}
