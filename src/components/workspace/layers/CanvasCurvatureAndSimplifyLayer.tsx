import { memo } from 'react';
import type { EditableGlyphGraph } from '../../../domain/nodeToolEngine';
import type {
  CurvatureCombSegment,
  CurveDiagnosticsReport,
} from '../../../domain/proVectorTools';
import { fontToScreen, type WorkspaceViewport } from '../../../domain/workspaceEngine';
import { isContourVisible } from '../../../domain/glyphLayers';

interface CanvasCurvatureAndSimplifyLayerProps {
  viewport: WorkspaceViewport;
  showCurvatureComb: boolean;
  curvatureCombSegments: CurvatureCombSegment[];
  curveDiagnostics: CurveDiagnosticsReport | null;
  simplifyPreviewGraph: EditableGlyphGraph | null;
  expandStrokePreviewGraph?: EditableGlyphGraph | null;
}

function buildScreenPathFromGraph(
  graph: EditableGlyphGraph,
  viewport: WorkspaceViewport,
): string {
  const parts: string[] = [];
  for (const contour of graph.contours) {
    if (!isContourVisible(contour) || contour.nodes.length < 2) continue;
    const nodes = contour.nodes;
    const start = fontToScreen(viewport, nodes[0].x, nodes[0].y);
    parts.push(`M ${start.x.toFixed(2)} ${start.y.toFixed(2)}`);
    const segCount = contour.closed ? nodes.length : nodes.length - 1;
    for (let i = 0; i < segCount; i += 1) {
      const a = nodes[i];
      const b = nodes[(i + 1) % nodes.length];
      const end = fontToScreen(viewport, b.x, b.y);
      if (a.handleOut || b.handleIn) {
        const c1 = fontToScreen(
          viewport,
          a.handleOut ? a.handleOut.x : a.x,
          a.handleOut ? a.handleOut.y : a.y,
        );
        const c2 = fontToScreen(
          viewport,
          b.handleIn ? b.handleIn.x : b.x,
          b.handleIn ? b.handleIn.y : b.y,
        );
        parts.push(
          `C ${c1.x.toFixed(2)} ${c1.y.toFixed(2)} ${c2.x.toFixed(2)} ${c2.y.toFixed(2)} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
        );
      } else {
        parts.push(`L ${end.x.toFixed(2)} ${end.y.toFixed(2)}`);
      }
    }
    if (contour.closed) parts.push('Z');
  }
  return parts.join(' ');
}

export const CanvasCurvatureAndSimplifyLayer = memo(function CanvasCurvatureAndSimplifyLayer({
  viewport,
  showCurvatureComb,
  curvatureCombSegments,
  curveDiagnostics,
  simplifyPreviewGraph,
  expandStrokePreviewGraph = null,
}: CanvasCurvatureAndSimplifyLayerProps) {
  const simplifyPathD = simplifyPreviewGraph
    ? buildScreenPathFromGraph(simplifyPreviewGraph, viewport)
    : '';
  const expandStrokePathD = expandStrokePreviewGraph
    ? buildScreenPathFromGraph(expandStrokePreviewGraph, viewport)
    : '';

  return (
    <g className="pointer-events-none">
      {showCurvatureComb && (
        <g data-testid="workspace-curvature-comb">
          {curvatureCombSegments.map((seg) => {
            const screenTeeth = seg.teeth.map((tooth) => ({
              base: fontToScreen(viewport, tooth.base.x, tooth.base.y),
              tip: fontToScreen(viewport, tooth.tip.x, tooth.tip.y),
              sign: tooth.sign,
            }));

            const envelopePoints = screenTeeth
              .map((t) => `${t.tip.x.toFixed(1)},${t.tip.y.toFixed(1)}`)
              .join(' ');

            return (
              <g key={`${seg.contourId}_${seg.segmentIndex}`}>
                {screenTeeth.map((t, idx) => (
                  <line
                    key={idx}
                    x1={t.base.x}
                    y1={t.base.y}
                    x2={t.tip.x}
                    y2={t.tip.y}
                    stroke={t.sign >= 0 ? '#38BDF8' : '#F472B6'}
                    strokeWidth={1}
                    strokeOpacity={0.62}
                  />
                ))}
                <polyline
                  points={envelopePoints}
                  fill="none"
                  stroke="#7DD3FC"
                  strokeWidth={1.35}
                  strokeOpacity={0.9}
                />
              </g>
            );
          })}

          {curveDiagnostics?.inflections.map((inf, idx) => {
            const pt = fontToScreen(viewport, inf.point.x, inf.point.y);
            return (
              <g
                key={`inf_${inf.contourId}_${inf.segmentIndex}_${idx}`}
                data-testid="workspace-curve-inflection"
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={5.5}
                  fill="#16181D"
                  fillOpacity={0.85}
                  stroke="#F472B6"
                  strokeWidth={1.6}
                />
                <circle cx={pt.x} cy={pt.y} r={2} fill="#F472B6" />
              </g>
            );
          })}

          {curveDiagnostics?.kinks.map((kink) => {
            const pt = fontToScreen(viewport, kink.point.x, kink.point.y);
            const r = 6.5;
            const diamond = `${pt.x},${pt.y - r} ${pt.x + r},${pt.y} ${pt.x},${pt.y + r} ${pt.x - r},${pt.y}`;
            return (
              <g
                key={`kink_${kink.contourId}_${kink.nodeId}`}
                data-testid="workspace-curve-kink"
              >
                <polygon
                  points={diamond}
                  fill="#FBBF24"
                  fillOpacity={0.92}
                  stroke="#16181D"
                  strokeWidth={1.5}
                />
                <text
                  x={pt.x + 9}
                  y={pt.y - 6}
                  fill="#FBBF24"
                  fontSize="9.5"
                  fontFamily="monospace"
                  fontWeight="700"
                >
                  {Math.round(kink.angleDeg)}°
                </text>
              </g>
            );
          })}
        </g>
      )}

      {simplifyPreviewGraph && simplifyPathD && (
        <g data-testid="workspace-simplify-preview">
          <path
            d={simplifyPathD}
            fill="none"
            stroke="#8CC63F"
            strokeWidth={2.25}
            strokeDasharray="6 3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {simplifyPreviewGraph.contours.map((contour) => {
            if (!isContourVisible(contour)) return null;
            return contour.nodes.map((node) => {
              const p = fontToScreen(viewport, node.x, node.y);
              return (
                <circle
                  key={`simp_${node.id}`}
                  cx={p.x}
                  cy={p.y}
                  r={3.5}
                  fill="#16181D"
                  stroke="#8CC63F"
                  strokeWidth={1.6}
                />
              );
            });
          })}
        </g>
      )}

      {expandStrokePreviewGraph && expandStrokePathD && (
        <g data-testid="workspace-expand-stroke-preview">
          <path
            d={expandStrokePathD}
            fill="rgba(251, 191, 36, 0.22)"
            fillRule="evenodd"
            stroke="#FBBF24"
            strokeWidth={2}
            strokeDasharray="5 3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      )}
    </g>
  );
});
