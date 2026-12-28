import { normalizeNibSettings } from '../../../../domain/proVectorTools';
import { fontToScreen, type WorkspaceViewport } from '../../../../domain/workspaceEngine';
import type {
  ActiveTool,
  CalligraphicNibSettings,
  DragInteraction,
} from '../../workspaceTypes';

interface ToolCursorPreviewOverlayProps {
  viewport: WorkspaceViewport;
  effectiveTool: ActiveTool;
  dragState: DragInteraction | null;
  pointerFontPos: { x: number; y: number } | null;
  penDrawMode: 'contour' | 'live_spine';
  penSpineBaseWidth: number;
  calligraphySettings: CalligraphicNibSettings;
}

export function ToolCursorPreviewOverlay({
  viewport,
  effectiveTool,
  dragState,
  pointerFontPos,
  penDrawMode,
  penSpineBaseWidth,
  calligraphySettings,
}: ToolCursorPreviewOverlayProps) {
  if (!pointerFontPos) return null;
  const hoverScreen = fontToScreen(viewport, pointerFontPos.x, pointerFontPos.y);

  if (effectiveTool === 'calligraphy') {
    const norm = normalizeNibSettings(calligraphySettings);
    const nibRx = Math.max(3, norm.width * 0.5 * viewport.pixelsPerUnit);
    const nibRy = Math.max(1.4, norm.width * 0.5 * norm.contrast * viewport.pixelsPerUnit);
    const nibScreenRot = -norm.angleDeg;
    const axisSpan = Math.max(12, nibRx + 8);
    const label = `${Math.round(norm.width)}u · ${Math.round(norm.angleDeg)}°`;
    const badgeWidth = Math.max(64, label.length * 6.2 + 12);
    const badgeOffsetX = Math.max(12, nibRx + 8);
    const badgeOffsetY = -Math.max(18, nibRy + 12);

    return (
      <g
        data-testid="workspace-calligraphy-nib-cursor"
        pointerEvents="none"
        transform={`translate(${hoverScreen.x}, ${hoverScreen.y})`}
      >
        {/* Horizontal reference axis to make nib angle immediately readable */}
        <line
          x1={-axisSpan}
          y1={0}
          x2={axisSpan}
          y2={0}
          stroke="var(--text-muted)"
          strokeWidth={0.9}
          strokeOpacity={0.55}
          strokeDasharray="2 2"
        />
        <g transform={`rotate(${nibScreenRot})`}>
          <ellipse
            cx={0}
            cy={0}
            rx={nibRx}
            ry={nibRy}
            fill="rgba(251, 191, 36, 0.2)"
            stroke="var(--status-warn)"
            strokeWidth={1.35}
          />
          <line
            x1={-nibRx}
            y1={0}
            x2={nibRx}
            y2={0}
            stroke="var(--status-warn)"
            strokeWidth={1.35}
            strokeOpacity={0.95}
          />
          <line
            x1={-nibRx}
            y1={-2.5}
            x2={-nibRx}
            y2={2.5}
            stroke="var(--status-warn)"
            strokeWidth={1.1}
          />
          <line
            x1={nibRx}
            y1={-2.5}
            x2={nibRx}
            y2={2.5}
            stroke="var(--status-warn)"
            strokeWidth={1.1}
          />
          <circle cx={0} cy={0} r={1.8} fill="var(--status-warn)" />
        </g>
        {!dragState && (
          <g
            data-testid="workspace-calligraphy-nib-readout"
            transform={`translate(${badgeOffsetX}, ${badgeOffsetY})`}
          >
            <rect
              x={0}
              y={0}
              width={badgeWidth}
              height={17}
              fill="var(--surface-canvas)"
              fillOpacity={0.92}
              stroke="var(--status-warn)"
              strokeOpacity={0.85}
              strokeWidth={1}
            />
            <text
              x={badgeWidth / 2}
              y={11.5}
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize={9.5}
              fontFamily="var(--font-mono)"
            >
              {label}
            </text>
          </g>
        )}
      </g>
    );
  }

  if (effectiveTool === 'pen' && penDrawMode === 'live_spine' && !dragState) {
    const safeWidth = Math.max(4, Math.round(penSpineBaseWidth));
    const radiusPx = Math.max(3.5, safeWidth * 0.5 * viewport.pixelsPerUnit);
    const label = `${safeWidth}u`;
    const badgeWidth = Math.max(38, label.length * 6.4 + 12);
    const badgeOffsetX = Math.max(10, radiusPx + 7);
    const badgeOffsetY = -Math.max(16, radiusPx * 0.5 + 10);

    return (
      <g
        data-testid="workspace-pen-spine-cursor"
        pointerEvents="none"
        transform={`translate(${hoverScreen.x}, ${hoverScreen.y})`}
      >
        <circle
          cx={0}
          cy={0}
          r={radiusPx}
          fill="rgba(56, 189, 248, 0.14)"
          stroke="var(--status-info)"
          strokeWidth={1.25}
          strokeDasharray="3 2"
        />
        <line
          x1={-radiusPx}
          y1={0}
          x2={radiusPx}
          y2={0}
          stroke="var(--status-info)"
          strokeWidth={0.9}
          strokeOpacity={0.65}
        />
        <circle cx={0} cy={0} r={2} fill="var(--status-info)" />
        <g
          data-testid="workspace-pen-spine-readout"
          transform={`translate(${badgeOffsetX}, ${badgeOffsetY})`}
        >
          <rect
            x={0}
            y={0}
            width={badgeWidth}
            height={17}
            fill="var(--surface-canvas)"
            fillOpacity={0.92}
            stroke="var(--status-info)"
            strokeOpacity={0.85}
            strokeWidth={1}
          />
          <text
            x={badgeWidth / 2}
            y={11.5}
            textAnchor="middle"
            fill="var(--text-primary)"
            fontSize={9.5}
            fontFamily="var(--font-mono)"
          >
            {label}
          </text>
        </g>
      </g>
    );
  }

  return null;
}
