import type { Point2D } from '../../nodeToolEngine';
import type {
  SpineCapAngleMode,
  SpineCapStyle,
  SpineTerminalConfig,
} from '../../types';

export interface ResolvedTerminalConfig {
  angleDeg: number;
  angleMode: SpineCapAngleMode;
  length: number;
  tipWidth: number;
  curve: number;
  bias: number;
  cornerSoftness: number;
}

export interface TerminalProfileContext {
  widthLeft: number;
  widthRight: number;
  totalWidth: number;
  angleDeg: number;
  contrast: number;
}

export type ArabicTerminalPresetId =
  | 'naskh_authentic'
  | 'ruqah_crisp'
  | 'thuluth_swash'
  | 'kufi_cut'
  | 'modern_soft';

export interface ArabicTerminalPreset {
  id: ArabicTerminalPresetId;
  labelEn: string;
  labelAr: string;
  startCap: SpineCapStyle;
  endCap: SpineCapStyle;
  startCapConfig: SpineTerminalConfig;
  endCapConfig: SpineTerminalConfig;
}

export const ARABIC_TERMINAL_PRESETS: ArabicTerminalPreset[] = [
  {
    id: 'naskh_authentic',
    labelEn: 'Naskh',
    labelAr: 'نسخ أصيل',
    startCap: 'tarwis',
    endCap: 'taper',
    startCapConfig: {
      angleDeg: 38,
      angleMode: 'absolute',
      length: 0.9,
      tipWidth: 0.14,
      curve: -0.1,
      bias: -0.75,
      cornerSoftness: 0.1,
    },
    endCapConfig: {
      length: 1.45,
      tipWidth: 0.08,
      curve: -0.18,
      bias: 0.35,
      cornerSoftness: 0.05,
    },
  },
  {
    id: 'ruqah_crisp',
    labelEn: 'Ruq‘ah',
    labelAr: 'رقعة حاد',
    startCap: 'chisel',
    endCap: 'chisel',
    startCapConfig: {
      angleDeg: 42,
      angleMode: 'absolute',
      cornerSoftness: 0.06,
    },
    endCapConfig: {
      angleDeg: 42,
      angleMode: 'absolute',
      cornerSoftness: 0.06,
    },
  },
  {
    id: 'thuluth_swash',
    labelEn: 'Thuluth',
    labelAr: 'ثلث مسحوب',
    startCap: 'chisel',
    endCap: 'taper',
    startCapConfig: {
      angleDeg: 52,
      angleMode: 'absolute',
      cornerSoftness: 0.08,
    },
    endCapConfig: {
      length: 2.05,
      tipWidth: 0.05,
      curve: -0.35,
      bias: 0.52,
      cornerSoftness: 0.04,
    },
  },
  {
    id: 'kufi_cut',
    labelEn: 'Kufi Cut',
    labelAr: 'كوفي هندسي',
    startCap: 'chisel',
    endCap: 'chisel',
    startCapConfig: {
      angleDeg: 0,
      angleMode: 'absolute',
      cornerSoftness: 0,
    },
    endCapConfig: {
      angleDeg: 90,
      angleMode: 'absolute',
      cornerSoftness: 0,
    },
  },
  {
    id: 'modern_soft',
    labelEn: 'Soft Ink',
    labelAr: 'حديث ناعم',
    startCap: 'chisel',
    endCap: 'teardrop',
    startCapConfig: {
      angleDeg: 22,
      angleMode: 'relative',
      cornerSoftness: 0.3,
    },
    endCapConfig: {
      length: 1.05,
      curve: 0.25,
      bias: 0,
    },
  },
];

export function clampTerminal(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function normalizeAngle180(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 180) + 180) % 180;
}

export function normalizeVec(v: Point2D): Point2D | null {
  const len = Math.hypot(v.x, v.y);
  if (len <= 1e-7) return null;
  return { x: v.x / len, y: v.y / len };
}

export function lerpPt(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function evalQuad(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

/**
 * Resolves explicit terminal settings merged with style-appropriate Arabic calligraphy defaults.
 */
export function resolveTerminalConfig(
  style: SpineCapStyle,
  config: SpineTerminalConfig | undefined,
  fallbackAngleDeg: number,
): ResolvedTerminalConfig {
  const defaultAngleMode: SpineCapAngleMode =
    style === 'chisel' || style === 'tarwis' ? 'absolute' : 'relative';
  const angleMode: SpineCapAngleMode = config?.angleMode ?? defaultAngleMode;

  const rawAngle =
    config?.angleDeg ??
    (style === 'chisel' || style === 'tarwis'
      ? normalizeAngle180(fallbackAngleDeg)
      : 0);

  const angleDeg =
    angleMode === 'absolute'
      ? normalizeAngle180(rawAngle)
      : clampTerminal(rawAngle, -75, 75);

  const defaultLength =
    style === 'taper'
      ? 1.35
      : style === 'tarwis'
        ? 0.9
        : style === 'teardrop'
          ? 1.05
          : 1.0;

  const defaultTipWidth = style === 'tarwis' ? 0.14 : style === 'taper' ? 0.08 : 0;
  const defaultCurve = style === 'taper' ? -0.12 : style === 'teardrop' ? 0.25 : 0;
  const defaultBias = style === 'tarwis' ? -0.75 : 0;
  const defaultSoftness = style === 'chisel' ? 0.06 : style === 'tarwis' ? 0.08 : 0;

  return {
    angleDeg,
    angleMode,
    length: clampTerminal(config?.length ?? defaultLength, 0.25, 3.8),
    tipWidth: clampTerminal(config?.tipWidth ?? defaultTipWidth, 0, 0.85),
    curve: clampTerminal(config?.curve ?? defaultCurve, -1, 1),
    bias: clampTerminal(config?.bias ?? defaultBias, -1, 1),
    cornerSoftness: clampTerminal(config?.cornerSoftness ?? defaultSoftness, 0, 0.6),
  };
}

export function computeAdaptiveTerminalArcSteps(
  sweepRad: number,
  radius: number,
  fastPreview: boolean,
): number {
  const absSweep = Math.abs(sweepRad);
  if (absSweep <= 1e-4) return 1;
  const targetSagitta = fastPreview ? 0.85 : 0.16;
  const safeR = Math.max(1, radius);
  const cosArg = clampTerminal(1 - targetSagitta / safeR, -1, 1);
  const maxStepRad = Math.max(0.06, 2 * Math.acos(cosArg));
  const bySagitta = Math.ceil(absSweep / maxStepRad);
  const byAngle = Math.ceil(absSweep / (fastPreview ? 0.28 : 0.14));
  return clampTerminal(Math.max(bySagitta, byAngle, 4), 4, fastPreview ? 18 : 48);
}

/**
 * Computes a clean unit vector oriented along the terminal cut plane from `fromPt` toward `toPt`.
 */
export function resolveTerminalCutAxis(
  cfg: ResolvedTerminalConfig,
  outwardTangent: Point2D,
  latDir: Point2D,
): Point2D {
  let dir: Point2D;
  if (cfg.angleMode === 'absolute') {
    const rad = (cfg.angleDeg * Math.PI) / 180;
    dir = { x: Math.cos(rad), y: Math.sin(rad) };
  } else {
    const rad = (cfg.angleDeg * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    dir = {
      x: latDir.x * c + outwardTangent.x * s,
      y: latDir.y * c + outwardTangent.y * s,
    };
  }
  const unit = normalizeVec(dir) ?? latDir;
  const dotLat = unit.x * latDir.x + unit.y * latDir.y;
  return dotLat < 0 ? { x: -unit.x, y: -unit.y } : unit;
}

/**
 * Generates a quadratic Bezier corner fillet turning around `cornerPt`.
 */
export function sampleCornerFillet(
  cornerPt: Point2D,
  entryPt: Point2D,
  exitPt: Point2D,
  fastPreview: boolean,
): Point2D[] {
  const steps = fastPreview ? 3 : 5;
  const pts: Point2D[] = [entryPt];
  for (let i = 1; i < steps; i += 1) {
    pts.push(evalQuad(entryPt, cornerPt, exitPt, i / steps));
  }
  pts.push(exitPt);
  return pts;
}
