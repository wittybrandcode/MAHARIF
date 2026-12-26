import type { EditableGlyphGraph } from '../../../../domain/nodeToolEngine';
import { fontToScreen, type WorkspaceViewport } from '../../../../domain/workspaceEngine';

interface ContourDiagnosticsOverlayProps {
  editableGraph: EditableGlyphGraph;
  viewport: WorkspaceViewport;
  showDirectionArrows: boolean;
  showOpenContourWarnings: boolean;
}

export function ContourDiagnosticsOverlay({
  editableGraph,
  viewport,
  showDirectionArrows,
  showOpenContourWarnings,
}: ContourDiagnosticsOverlayProps) {
  if (!showDirectionArrows && !showOpenContourWarnings) return null;

  return (
    <g pointerEvents="none">
      {showDirectionArrows && (
        <g data-testid="contour-direction-arrows">
          {editableGraph.contours.map((contour) => {
            if (contour.layerMeta?.visible === false || contour.nodes.length < 2) return null;
            const n0 = contour.nodes[0];
            const target = n0.handleOut ?? contour.nodes[1];
            const p0 = fontToScreen(viewport, n0.x, n0.y);
            const p1 = fontToScreen(viewport, target.x, target.y);
            const dx = p1.x - p0.x;
            const dy = p1.y - p0.y;
            const len = Math.hypot(dx, dy);
            if (len < 6) return null;
            const ux = dx / len;
            const uy = dy / len;
            const tipDist = Math.min(18, len * 0.55);
            const tipX = p0.x + ux * tipDist;
            const tipY = p0.y + uy * tipDist;
            const backX = tipX - ux * 6.5;
            const backY = tipY - uy * 6.5;
            const px = -uy * 3.4;
            const py = ux * 3.4;
            const pts = `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(backX + px).toFixed(1)},${(backY + py).toFixed(1)} ${(backX - px).toFixed(1)},${(backY - py).toFixed(1)}`;
            return (
              <polygon
                key={`dir-${contour.id}`}
                points={pts}
                fill="var(--color-accent-primary)"
                fillOpacity={0.9}
              />
            );
          })}
        </g>
      )}

      {showOpenContourWarnings && (
        <g data-testid="open-contour-warning-markers">
          {editableGraph.contours.map((contour) => {
            if (
              contour.closed ||
              contour.layerMeta?.visible === false ||
              contour.layerMeta?.sourceSpineId ||
              contour.nodes.length < 2
            ) {
              return null;
            }
            const first = fontToScreen(viewport, contour.nodes[0].x, contour.nodes[0].y);
            const lastNode = contour.nodes[contour.nodes.length - 1];
            const last = fontToScreen(viewport, lastNode.x, lastNode.y);
            return (
              <g key={`open-${contour.id}`}>
                <line
                  x1={first.x}
                  y1={first.y}
                  x2={last.x}
                  y2={last.y}
                  stroke="var(--color-status-warn)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  strokeOpacity={0.7}
                />
                {[first, last].map((pt, idx) => (
                  <polygon
                    key={idx}
                    points={`${pt.x},${pt.y - 6} ${pt.x + 6},${pt.y} ${pt.x},${pt.y + 6} ${pt.x - 6},${pt.y}`}
                    fill="none"
                    stroke="var(--color-status-warn)"
                    strokeWidth={1.35}
                  />
                ))}
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
}
