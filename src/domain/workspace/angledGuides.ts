import type { Guide, PinnedRuler, SnapPreferences } from '../types';
import { fontToScreen, type WorkspaceViewport } from './workspaceViewport';

export interface CalligraphyAnglePreset {
  angleDeg: number;
  label: string;
  shortLabel: string;
}

export const CALLIGRAPHY_ANGLE_PRESETS: CalligraphyAnglePreset[] = [
  { angleDeg: 78, label: 'Naskh Slant (78°)', shortLabel: '78°' },
  { angleDeg: 82, label: 'Upright Italic (82°)', shortLabel: '82°' },
  { angleDeg: 72, label: 'Ruq’ah Slant (72°)', shortLabel: '72°' },
  { angleDeg: 65, label: 'Farsi / Nastaliq (65°)', shortLabel: '65°' },
  { angleDeg: 45, label: 'Diagonal (45°)', shortLabel: '45°' },
];

export const DEFAULT_ANGLED_GUIDE_DEG = 78;

/**
 * Normalizes any guide angle in degrees into `[0, 180)` rounded to 1 decimal place
 * because an infinite guide line at θ and θ + 180° is identical.
 */
export function normalizeGuideAngle(angleDeg: number): number {
  if (!Number.isFinite(angleDeg)) return DEFAULT_ANGLED_GUIDE_DEG;
  const mod = ((angleDeg % 180) + 180) % 180;
  const rounded = Math.round(mod * 10) / 10;
  return rounded >= 180 || Object.is(rounded, -0) ? 0 : rounded;
}

export function getAngledGuideAngleDeg(guide: Pick<Guide, 'angleDeg'>): number {
  return normalizeGuideAngle(guide.angleDeg ?? DEFAULT_ANGLED_GUIDE_DEG);
}

export function getAngledGuideAnchor(guide: Pick<Guide, 'position' | 'originY'>): {
  x: number;
  y: number;
} {
  return {
    x: guide.position,
    y: guide.originY ?? 0,
  };
}

/**
 * Projects a font-space point orthogonally onto an infinite angled guide line.
 */
export function projectPointOntoAngledGuide(
  point: { x: number; y: number },
  guide: Pick<Guide, 'position' | 'originY' | 'angleDeg'>,
): {
  projected: { x: number; y: number };
  distance: number;
  signedDistance: number;
} {
  const anchor = getAngledGuideAnchor(guide);
  const rad = (getAngledGuideAngleDeg(guide) * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  // Unit normal perpendicular to u
  const nx = -uy;
  const ny = ux;

  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const along = dx * ux + dy * uy;
  const signedDistance = dx * nx + dy * ny;

  return {
    projected: {
      x: anchor.x + along * ux,
      y: anchor.y + along * uy,
    },
    distance: Math.abs(signedDistance),
    signedDistance,
  };
}

export interface AngledGuideSnapResult {
  snapped: boolean;
  x: number;
  y: number;
  distance: number;
  guideId: string | null;
  label: string | null;
  angleDeg: number | null;
}

/**
 * Snaps a 2D font-space point to the nearest visible angled guide within the
 * current snap tolerance (screen pixels converted to font units).
 */
export function snapPointToAngledGuides(params: {
  rawX: number;
  rawY: number;
  projectGuides: Guide[];
  glyphGuides: Guide[];
  snapPreferences: SnapPreferences;
  pixelsPerUnit: number;
  excludeGuideId?: string;
  altBypass?: boolean;
}): AngledGuideSnapResult {
  const {
    rawX,
    rawY,
    projectGuides,
    glyphGuides,
    snapPreferences,
    pixelsPerUnit,
    excludeGuideId,
    altBypass = false,
  } = params;

  const miss: AngledGuideSnapResult = {
    snapped: false,
    x: rawX,
    y: rawY,
    distance: Infinity,
    guideId: null,
    label: null,
    angleDeg: null,
  };

  if (!snapPreferences.enabled || altBypass || !snapPreferences.targets.guides) {
    return miss;
  }

  const thresholdFontUnits = snapPreferences.tolerancePx / Math.max(0.01, pixelsPerUnit);
  const allGuides = [...projectGuides, ...glyphGuides];

  let best: AngledGuideSnapResult = miss;

  for (const g of allGuides) {
    if (g.orientation !== 'angled' || !g.visible || g.id === excludeGuideId) continue;
    const proj = projectPointOntoAngledGuide({ x: rawX, y: rawY }, g);
    if (proj.distance <= thresholdFontUnits && proj.distance < best.distance) {
      const deg = getAngledGuideAngleDeg(g);
      best = {
        snapped: true,
        x: proj.projected.x,
        y: proj.projected.y,
        distance: proj.distance,
        guideId: g.id,
        label: g.label || `Angled (${deg}°)`,
        angleDeg: deg,
      };
    }
  }

  return best;
}

export interface AngledGuideCanvasSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  pivotX: number;
  pivotY: number;
  labelX: number;
  labelY: number;
  labelAnchor: 'start' | 'end';
}

/**
 * Clips an infinite angled guide line in screen space against the canvas bounds
 * `[0..canvasWidth, 0..canvasHeight]` so the guide always spans edge-to-edge cleanly
 * and places its badge neatly inside the visible viewport.
 */
export function computeAngledGuideCanvasSegment(
  guide: Pick<Guide, 'position' | 'originY' | 'angleDeg'>,
  viewport: WorkspaceViewport,
  canvasWidth: number,
  canvasHeight: number,
): AngledGuideCanvasSegment | null {
  if (canvasWidth <= 0 || canvasHeight <= 0) return null;

  const anchor = getAngledGuideAnchor(guide);
  const pivot = fontToScreen(viewport, anchor.x, anchor.y);
  const rad = (getAngledGuideAngleDeg(guide) * Math.PI) / 180;
  // Screen Y increases downward while font Y increases upward -> negate sin(rad)
  const dx = Math.cos(rad);
  const dy = -Math.sin(rad);

  // Liang-Barsky infinite line clip against [0, canvasWidth] x [0, canvasHeight]
  let tMin = -Infinity;
  let tMax = Infinity;
  const clipAxis = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) {
      return q >= 0;
    }
    const t = q / p;
    if (p < 0) {
      if (t > tMax) return false;
      if (t > tMin) tMin = t;
    } else {
      if (t < tMin) return false;
      if (t < tMax) tMax = t;
    }
    return true;
  };

  const inside =
    clipAxis(-dx, pivot.x) &&
    clipAxis(dx, canvasWidth - pivot.x) &&
    clipAxis(-dy, pivot.y) &&
    clipAxis(dy, canvasHeight - pivot.y);

  if (!inside || !Number.isFinite(tMin) || !Number.isFinite(tMax)) {
    return null;
  }

  const x1 = pivot.x + tMin * dx;
  const y1 = pivot.y + tMin * dy;
  const x2 = pivot.x + tMax * dx;
  const y2 = pivot.y + tMax * dy;

  // Pick the upper endpoint for label placement, nudged slightly inward along the line
  const topIsFirst = y1 <= y2;
  const topX = topIsFirst ? x1 : x2;
  const topY = topIsFirst ? y1 : y2;
  const otherX = topIsFirst ? x2 : x1;
  const otherY = topIsFirst ? y2 : y1;
  const segLen = Math.hypot(otherX - topX, otherY - topY);
  const inset = Math.min(28, segLen * 0.25);
  const invLen = segLen > 1e-6 ? 1 / segLen : 0;

  const baseX = topX + (otherX - topX) * invLen * inset;
  const baseY = topY + (otherY - topY) * invLen * inset;
  const nearRightEdge = baseX > canvasWidth - 175;
  const labelAnchor: 'start' | 'end' = nearRightEdge ? 'end' : 'start';
  const rawLabelX = nearRightEdge ? baseX - 8 : baseX + 8;
  const rawLabelY = baseY + 12;

  return {
    x1,
    y1,
    x2,
    y2,
    pivotX: pivot.x,
    pivotY: pivot.y,
    labelX: nearRightEdge
      ? Math.max(120, Math.min(canvasWidth - 10, rawLabelX))
      : Math.max(10, Math.min(canvasWidth - 175, rawLabelX)),
    labelY: Math.max(18, Math.min(canvasHeight - 10, rawLabelY)),
    labelAnchor,
  };
}

/**
 * Converts a pinned measurement ruler into a persistent Horizontal, Vertical, or Angled guide.
 * When `mode === 'auto'`, nearly-horizontal (<0.5°) becomes Horizontal, nearly-vertical (<0.5°)
 * becomes Vertical, and any diagonal segment becomes an Angled guide at the exact measured angle.
 */
export function convertRulerToGuide(
  ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
  scope: 'project' | 'glyph' = 'glyph',
  mode: 'auto' | 'horizontal' | 'vertical' | 'angled' = 'auto',
): Guide {
  const dx = ruler.p2.x - ruler.p1.x;
  const dy = ruler.p2.y - ruler.p1.y;
  const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const normDeg = normalizeGuideAngle(rawDeg);
  const midX = Math.round((ruler.p1.x + ruler.p2.x) / 2);
  const midY = Math.round((ruler.p1.y + ruler.p2.y) / 2);
  const id = `guide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const isNearlyHorizontal = normDeg <= 0.5 || normDeg >= 179.5;
  const isNearlyVertical = Math.abs(normDeg - 90) <= 0.5;

  const resolvedMode: 'horizontal' | 'vertical' | 'angled' =
    mode === 'auto'
      ? isNearlyHorizontal
        ? 'horizontal'
        : isNearlyVertical
          ? 'vertical'
          : 'angled'
      : mode;

  if (resolvedMode === 'horizontal') {
    return {
      id,
      orientation: 'horizontal',
      position: midY,
      label: ruler.label?.trim() || `Ruler H (${midY})`,
      locked: false,
      visible: true,
      scope,
    };
  }

  if (resolvedMode === 'vertical') {
    return {
      id,
      orientation: 'vertical',
      position: midX,
      label: ruler.label?.trim() || `Ruler V (${midX})`,
      locked: false,
      visible: true,
      scope,
    };
  }

  return {
    id,
    orientation: 'angled',
    position: Math.round(ruler.p1.x),
    originY: Math.round(ruler.p1.y),
    angleDeg: normDeg,
    label: ruler.label?.trim() || `Ruler ${normDeg}°`,
    locked: false,
    visible: true,
    scope,
  };
}
