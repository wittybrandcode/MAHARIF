import type { UnitsPerEm } from '../types';
import { zoomViewportAtPoint, type WorkspaceViewport } from '../workspaceEngine';

export interface WheelViewportInput {
  viewport: WorkspaceViewport;
  deltaX: number;
  deltaY: number;
  /** 0 = DOM_DELTA_PIXEL, 1 = DOM_DELTA_LINE, 2 = DOM_DELTA_PAGE */
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  pointerScreenX: number;
  pointerScreenY: number;
  unitsPerEm: UnitsPerEm;
  invertWheelZoom: boolean;
}

export interface WheelViewportResult {
  viewport: WorkspaceViewport;
  mode: 'zoom' | 'pan';
}

/**
 * Pure, predictable CAD wheel/trackpad viewport transform:
 * - `Shift + Wheel` (without Ctrl/Cmd): smooth horizontal pan.
 * - Dominant horizontal trackpad swipe (`|deltaX| > |deltaY| * 1.15` in pixel mode without Ctrl/Cmd):
 *   smooth 2D pan.
 * - Vertical mouse wheel or `Ctrl/Cmd` trackpad pinch: proportional smooth exponential zoom
 *   anchored strictly under `(pointerScreenX, pointerScreenY)` with zero coordinate jump.
 */
export function computeWheelViewportUpdate(input: WheelViewportInput): WheelViewportResult {
  const {
    viewport,
    deltaX,
    deltaY,
    deltaMode,
    ctrlKey,
    metaKey,
    shiftKey,
    pointerScreenX,
    pointerScreenY,
    unitsPerEm,
    invertWheelZoom,
  } = input;

  const lineScale = deltaMode === 1 ? 32 : deltaMode === 2 ? 240 : 1;
  const dx = Number.isFinite(deltaX) ? deltaX * lineScale : 0;
  const dy = Number.isFinite(deltaY) ? deltaY * lineScale : 0;

  if (dx === 0 && dy === 0) {
    return { viewport, mode: 'zoom' };
  }

  const isPinch = ctrlKey || metaKey;

  // Shift + Wheel => horizontal pan (standard vector/CAD convention)
  if (shiftKey && !isPinch) {
    const panX = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    return {
      mode: 'pan',
      viewport: {
        ...viewport,
        originScreenX: viewport.originScreenX - panX,
      },
    };
  }

  // Horizontal 2-finger trackpad swipe (pixel delta mode, clearly horizontal)
  if (!isPinch && deltaMode === 0 && Math.abs(dx) > Math.abs(dy) * 1.15 && Math.abs(dx) >= 2) {
    return {
      mode: 'pan',
      viewport: {
        ...viewport,
        originScreenX: viewport.originScreenX - dx,
        originScreenY: viewport.originScreenY - dy,
      },
    };
  }

  // Smooth exponential zoom anchored at cursor point.
  // Mouse notch (~100px) => ~1.12x; trackpad pinch => crisp proportional scaling.
  const signedDelta = invertWheelZoom ? dy : -dy;
  const sensitivity = isPinch ? 0.0045 : 0.00115;
  const clampedStep = Math.max(-0.35, Math.min(0.35, signedDelta * sensitivity));
  const factor = Math.exp(clampedStep);

  return {
    mode: 'zoom',
    viewport: zoomViewportAtPoint(
      viewport,
      viewport.pixelsPerUnit * factor,
      pointerScreenX,
      pointerScreenY,
      unitsPerEm,
    ),
  };
}

/**
 * Unified canvas cursor resolver across all workspace tools and active drag states.
 * Guarantees middle-mouse / Space panning ALWAYS shows `cursor-grabbing`, width dragging
 * shows `cursor-ew-resize`, and precision drawing tools show `cursor-crosshair`.
 */
export function resolveCanvasCursor(
  effectiveTool: string,
  dragKind: string | null | undefined,
): string {
  if (dragKind === 'pan') {
    return 'cursor-grabbing';
  }
  if (dragKind === 'drag_spine_width' || dragKind === 'move_advance_width' || dragKind === 'move_lsb' || dragKind === 'move_rsb') {
    return 'cursor-ew-resize';
  }
  if (dragKind === 'move_nodes' || dragKind === 'move_handle' || dragKind === 'move_outline' || dragKind === 'move_anchor') {
    return 'cursor-grabbing';
  }
  if (effectiveTool === 'pan') {
    return 'cursor-grab';
  }
  if (
    effectiveTool === 'anchor' ||
    effectiveTool === 'measure' ||
    effectiveTool === 'pen' ||
    effectiveTool === 'calligraphy' ||
    effectiveTool === 'shapes' ||
    effectiveTool === 'knife' ||
    effectiveTool === 'width'
  ) {
    return 'cursor-crosshair';
  }
  return 'cursor-default';
}
