import { constrainAngleStep, type Point2D } from '../../../../domain/nodeToolEngine';
import { normalizeNibSettings } from '../../../../domain/proVectorTools';
import {
  buildLiveSpineFastPreviewPath,
  createLiveSpineFromDraftPoints,
} from '../../../../domain/vector/liveSpineEngine';
import { fontToScreen, type WorkspaceViewport } from '../../../../domain/workspaceEngine';
import type {
  ActiveTool,
  CalligraphicNibSettings,
  DragInteraction,
  PenDraftPoint,
} from '../../workspaceTypes';

interface ToolDrawingPreviewsOverlayProps {
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  shiftPressed: boolean;
  dragState: DragInteraction | null;
  pointerFontPos: { x: number; y: number } | null;
  penDraftPoints: PenDraftPoint[];
  penHoveredStartPoint: boolean;
  penDrawMode: 'contour' | 'live_spine';
  penSpineBaseWidth: number;
  calligraphySettings: CalligraphicNibSettings;
  knifePreviewIntersections: Point2D[];
}

export function ToolDrawingPreviewsOverlay({
  viewport,
  effectiveTool,
  shiftPressed,
  dragState,
  pointerFontPos,
  penDraftPoints,
  penHoveredStartPoint,
  penDrawMode,
  penSpineBaseWidth,
  calligraphySettings,
  knifePreviewIntersections,
}: ToolDrawingPreviewsOverlayProps) {
  return (
    <>
      {/* Marquee Selection Box in Nodes Mode */}
      {dragState?.kind === 'marquee_nodes' &&
        (() => {
          const p1 = fontToScreen(viewport, dragState.startFontX, dragState.startFontY);
          const p2 = fontToScreen(viewport, dragState.currentFontX, dragState.currentFontY);
          const width = Math.abs(p2.x - p1.x);
          const height = Math.abs(p2.y - p1.y);
          if (width < 2 && height < 2) return null;
          return (
            <rect
              data-testid="node-marquee-box"
              x={Math.min(p1.x, p2.x)}
              y={Math.min(p1.y, p2.y)}
              width={width}
              height={height}
              fill="rgba(140, 198, 63, 0.12)"
              stroke="#8CC63F"
              strokeWidth={1}
              strokeDasharray="4 2"
              pointerEvents="none"
            />
          );
        })()}

      {/* Live Pen Bezier Drawing Preview (P) */}
      {effectiveTool === 'pen' && penDraftPoints.length > 0 && (
        <g data-testid="workspace-pen-overlay" pointerEvents="none">
          {(() => {
            const screenPts = penDraftPoints.map((p) => ({
              pt: fontToScreen(viewport, p.x, p.y),
              hIn: p.handleIn ? fontToScreen(viewport, p.handleIn.x, p.handleIn.y) : null,
              hOut: p.handleOut ? fontToScreen(viewport, p.handleOut.x, p.handleOut.y) : null,
              nodeType: p.nodeType,
            }));
            let d = `M ${screenPts[0].pt.x} ${screenPts[0].pt.y}`;
            for (let i = 0; i < screenPts.length - 1; i += 1) {
              const a = screenPts[i];
              const b = screenPts[i + 1];
              if (a.hOut || b.hIn) {
                const c1 = a.hOut ?? a.pt;
                const c2 = b.hIn ?? b.pt;
                d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.pt.x} ${b.pt.y}`;
              } else {
                d += ` L ${b.pt.x} ${b.pt.y}`;
              }
            }
            const last = screenPts[screenPts.length - 1];
            const lastFont = penDraftPoints[penDraftPoints.length - 1];
            const constrainedHoverFont =
              pointerFontPos && shiftPressed && !penHoveredStartPoint
                ? constrainAngleStep(lastFont, pointerFontPos, 45)
                : pointerFontPos;
            const hoverScreen = constrainedHoverFont
              ? fontToScreen(viewport, constrainedHoverFont.x, constrainedHoverFont.y)
              : null;
            const rubberTarget =
              penHoveredStartPoint && screenPts.length >= 3 ? screenPts[0].pt : hoverScreen;
            const isLiveSpinePen = penDrawMode === 'live_spine';
            const penAccent = isLiveSpinePen ? '#38BDF8' : '#8CC63F';
            let liveSpinePreviewD = '';
            if (isLiveSpinePen) {
              const previewPts: PenDraftPoint[] =
                !dragState && constrainedHoverFont && !penHoveredStartPoint
                  ? [
                      ...penDraftPoints,
                      {
                        x: constrainedHoverFont.x,
                        y: constrainedHoverFont.y,
                        handleIn: null,
                        handleOut: null,
                        nodeType: 'corner',
                      },
                    ]
                  : [...penDraftPoints];
              if (previewPts.length >= 2) {
                const draftSpine = createLiveSpineFromDraftPoints(previewPts, {
                  closed: penHoveredStartPoint && penDraftPoints.length >= 3,
                  mode: 'perpendicular',
                  baseWidth: Math.max(4, penSpineBaseWidth),
                  startCap: 'round',
                  endCap: 'round',
                });
                liveSpinePreviewD = buildLiveSpineFastPreviewPath(draftSpine);
              }
            }
            return (
              <>
                {liveSpinePreviewD && (
                  <g
                    data-testid="pen-live-spine-draft-preview"
                    transform={`translate(${viewport.originScreenX}, ${viewport.originScreenY}) scale(${viewport.pixelsPerUnit}, ${-viewport.pixelsPerUnit})`}
                  >
                    <path
                      d={liveSpinePreviewD}
                      fill="#38BDF8"
                      fillOpacity={0.22}
                      stroke="#38BDF8"
                      strokeOpacity={0.65}
                      strokeWidth={1.1}
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={penAccent}
                  strokeWidth={1.75}
                  strokeLinecap="square"
                />
                {rubberTarget && !dragState && (
                  <path
                    d={
                      last.hOut
                        ? `M ${last.pt.x} ${last.pt.y} C ${last.hOut.x} ${last.hOut.y} ${rubberTarget.x} ${rubberTarget.y} ${rubberTarget.x} ${rubberTarget.y}`
                        : `M ${last.pt.x} ${last.pt.y} L ${rubberTarget.x} ${rubberTarget.y}`
                    }
                    fill="none"
                    stroke={penAccent}
                    strokeOpacity={0.6}
                    strokeWidth={1.25}
                    strokeDasharray="4 3"
                  />
                )}
                {screenPts.map((sp, idx) => (
                  <g key={idx}>
                    {sp.hIn && (
                      <>
                        <line
                          x1={sp.pt.x}
                          y1={sp.pt.y}
                          x2={sp.hIn.x}
                          y2={sp.hIn.y}
                          stroke="#B8BEC9"
                          strokeWidth={1}
                          strokeOpacity={0.75}
                        />
                        <circle
                          cx={sp.hIn.x}
                          cy={sp.hIn.y}
                          r={3}
                          fill="#14171C"
                          stroke={penAccent}
                          strokeWidth={1.25}
                        />
                      </>
                    )}
                    {sp.hOut && (
                      <>
                        <line
                          x1={sp.pt.x}
                          y1={sp.pt.y}
                          x2={sp.hOut.x}
                          y2={sp.hOut.y}
                          stroke="#B8BEC9"
                          strokeWidth={1}
                          strokeOpacity={0.75}
                        />
                        <circle
                          cx={sp.hOut.x}
                          cy={sp.hOut.y}
                          r={3}
                          fill="#14171C"
                          stroke={penAccent}
                          strokeWidth={1.25}
                        />
                      </>
                    )}
                    {idx === 0 && penHoveredStartPoint && (
                      <circle
                        cx={sp.pt.x}
                        cy={sp.pt.y}
                        r={8.5}
                        fill={
                          isLiveSpinePen ? 'rgba(56, 189, 248, 0.22)' : 'rgba(140, 198, 63, 0.2)'
                        }
                        stroke={penAccent}
                        strokeWidth={1.5}
                      />
                    )}
                    {sp.nodeType === 'smooth' ? (
                      <circle
                        cx={sp.pt.x}
                        cy={sp.pt.y}
                        r={idx === 0 ? 4.5 : 3.5}
                        fill={idx === 0 ? penAccent : '#14171C'}
                        stroke={penAccent}
                        strokeWidth={1.5}
                      />
                    ) : (
                      <rect
                        x={sp.pt.x - (idx === 0 ? 4 : 3.2)}
                        y={sp.pt.y - (idx === 0 ? 4 : 3.2)}
                        width={idx === 0 ? 8 : 6.4}
                        height={idx === 0 ? 8 : 6.4}
                        fill={idx === 0 ? penAccent : '#14171C'}
                        stroke={penAccent}
                        strokeWidth={1.5}
                      />
                    )}
                  </g>
                ))}
              </>
            );
          })()}
        </g>
      )}

      {/* Live Calligraphic Nib (Qalam) Freehand Brush Trail & Reticle (Q) */}
      {effectiveTool === 'calligraphy' && (
        <g data-testid="workspace-calligraphy-overlay" pointerEvents="none">
          {(() => {
            const norm = normalizeNibSettings(calligraphySettings);
            const activeFreehand = dragState?.kind === 'freehand_qalam' ? dragState.samples : null;
            let freehandCenterD = '';
            if (activeFreehand && activeFreehand.length >= 2) {
              const firstSc = fontToScreen(viewport, activeFreehand[0].x, activeFreehand[0].y);
              freehandCenterD = `M ${firstSc.x} ${firstSc.y}`;
              for (let i = 1; i < activeFreehand.length; i += 1) {
                const sc = fontToScreen(viewport, activeFreehand[i].x, activeFreehand[i].y);
                freehandCenterD += ` L ${sc.x} ${sc.y}`;
              }
            }

            const hoverScreen = pointerFontPos
              ? fontToScreen(viewport, pointerFontPos.x, pointerFontPos.y)
              : null;

            const nibRx = Math.max(2.5, norm.width * 0.5 * viewport.pixelsPerUnit);
            const nibRy = Math.max(1.2, norm.width * 0.5 * norm.contrast * viewport.pixelsPerUnit);
            const nibScreenRot = -norm.angleDeg;

            return (
              <>
                {freehandCenterD && (
                  <path
                    data-testid="workspace-calligraphy-freehand-trail"
                    d={freehandCenterD}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={1.5}
                    strokeOpacity={0.85}
                    strokeDasharray="3 2"
                  />
                )}

                {hoverScreen && (
                  <g
                    data-testid="workspace-calligraphy-nib-cursor"
                    transform={`translate(${hoverScreen.x}, ${hoverScreen.y}) rotate(${nibScreenRot})`}
                  >
                    <ellipse
                      cx={0}
                      cy={0}
                      rx={nibRx}
                      ry={nibRy}
                      fill="rgba(251, 191, 36, 0.22)"
                      stroke="#FBBF24"
                      strokeWidth={1.35}
                    />
                    <line
                      x1={-nibRx}
                      y1={0}
                      x2={nibRx}
                      y2={0}
                      stroke="#FBBF24"
                      strokeWidth={1.25}
                      strokeOpacity={0.9}
                    />
                    <circle cx={0} cy={0} r={1.8} fill="#FBBF24" />
                  </g>
                )}
              </>
            );
          })()}
        </g>
      )}

      {/* Live Shape Primitive Preview (R) */}
      {dragState?.kind === 'draw_shape' &&
        (() => {
          let x2 = dragState.currentFontX;
          let y2 = dragState.currentFontY;
          if (dragState.constrainSquare) {
            const dx = x2 - dragState.startFontX;
            const dy = y2 - dragState.startFontY;
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            x2 = dragState.startFontX + (dx >= 0 ? side : -side);
            y2 = dragState.startFontY + (dy >= 0 ? side : -side);
          }
          const s1 = fontToScreen(
            viewport,
            Math.min(dragState.startFontX, x2),
            Math.max(dragState.startFontY, y2),
          );
          const s2 = fontToScreen(
            viewport,
            Math.max(dragState.startFontX, x2),
            Math.min(dragState.startFontY, y2),
          );
          const wPx = Math.max(1, s2.x - s1.x);
          const hPx = Math.max(1, s2.y - s1.y);
          const cx = (s1.x + s2.x) / 2;
          const cy = (s1.y + s2.y) / 2;
          return (
            <g data-testid="workspace-shape-preview" pointerEvents="none">
              {dragState.shapeKind === 'rect' && (
                <rect
                  x={s1.x}
                  y={s1.y}
                  width={wPx}
                  height={hPx}
                  fill="rgba(140, 198, 63, 0.14)"
                  stroke="#8CC63F"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                />
              )}
              {dragState.shapeKind === 'ellipse' && (
                <ellipse
                  cx={cx}
                  cy={cy}
                  rx={wPx / 2}
                  ry={hPx / 2}
                  fill="rgba(140, 198, 63, 0.14)"
                  stroke="#8CC63F"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                />
              )}
              {dragState.shapeKind === 'diamond' && (
                <polygon
                  points={`${cx},${s1.y} ${s2.x},${cy} ${cx},${s2.y} ${s1.x},${cy}`}
                  fill="rgba(140, 198, 63, 0.14)"
                  stroke="#8CC63F"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                />
              )}
              <rect
                x={s2.x + 8}
                y={s2.y - 18}
                width={84}
                height={18}
                rx={0}
                fill="#16181D"
                stroke="#8CC63F"
                strokeOpacity={0.85}
              />
              <text
                x={s2.x + 50}
                y={s2.y - 6}
                textAnchor="middle"
                fill="#DCE0E8"
                fontSize={10}
                fontFamily="IBM Plex Mono, monospace"
              >
                {Math.round(Math.abs(x2 - dragState.startFontX))} ×{' '}
                {Math.round(Math.abs(y2 - dragState.startFontY))}u
              </text>
            </g>
          );
        })()}

      {/* Live Knife Cut Line Overlay (K) */}
      {dragState?.kind === 'knife_cut' &&
        (() => {
          const s1 = fontToScreen(viewport, dragState.p1.x, dragState.p1.y);
          const s2 = fontToScreen(viewport, dragState.p2.x, dragState.p2.y);
          return (
            <g data-testid="workspace-knife-overlay" pointerEvents="none">
              <line
                x1={s1.x}
                y1={s1.y}
                x2={s2.x}
                y2={s2.y}
                stroke="#E06C75"
                strokeWidth={2}
                strokeDasharray="5 3"
              />
              <circle cx={s1.x} cy={s1.y} r={3.5} fill="#14171C" stroke="#E06C75" strokeWidth={1.5} />
              <circle cx={s2.x} cy={s2.y} r={3.5} fill="#14171C" stroke="#E06C75" strokeWidth={1.5} />
              {knifePreviewIntersections.map((hit, i) => {
                const hs = fontToScreen(viewport, hit.x, hit.y);
                return (
                  <g key={i} data-testid="knife-intersection-dot">
                    <circle
                      cx={hs.x}
                      cy={hs.y}
                      r={8.5}
                      fill="rgba(140, 198, 63, 0.24)"
                      stroke="#8CC63F"
                      strokeWidth={1.15}
                      strokeOpacity={0.85}
                    />
                    <circle
                      cx={hs.x}
                      cy={hs.y}
                      r={4}
                      fill="#8CC63F"
                      stroke="#14171C"
                      strokeWidth={1.25}
                    />
                  </g>
                );
              })}
            </g>
          );
        })()}
    </>
  );
}
