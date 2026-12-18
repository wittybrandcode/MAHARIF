import type { Point2D } from '../nodeToolEngine';
import type {
  LiveSpineStroke,
  SpineCapAngleMode,
  SpineCapStyle,
  SpineTerminalConfig,
  SpineWidthMode,
} from '../types';
import { dist, evalCubic, round2 } from './vectorShapesAndPen';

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

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle180(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 180) + 180) % 180;
}

function normalizeVec(v: Point2D): Point2D | null {
  const len = Math.hypot(v.x, v.y);
  if (len <= 1e-7) return null;
  return { x: v.x / len, y: v.y / len };
}

function lerpPt(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function evalQuad(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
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
      : clamp(rawAngle, -75, 75);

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
    length: clamp(config?.length ?? defaultLength, 0.25, 3.8),
    tipWidth: clamp(config?.tipWidth ?? defaultTipWidth, 0, 0.85),
    curve: clamp(config?.curve ?? defaultCurve, -1, 1),
    bias: clamp(config?.bias ?? defaultBias, -1, 1),
    cornerSoftness: clamp(config?.cornerSoftness ?? defaultSoftness, 0, 0.6),
  };
}

function computeAdaptiveArcSteps(sweepRad: number, radius: number, fastPreview: boolean): number {
  const absSweep = Math.abs(sweepRad);
  if (absSweep <= 1e-4) return 1;
  const targetSagitta = fastPreview ? 0.85 : 0.16;
  const safeR = Math.max(1, radius);
  const cosArg = clamp(1 - targetSagitta / safeR, -1, 1);
  const maxStepRad = Math.max(0.06, 2 * Math.acos(cosArg));
  const bySagitta = Math.ceil(absSweep / maxStepRad);
  const byAngle = Math.ceil(absSweep / (fastPreview ? 0.28 : 0.14));
  return clamp(Math.max(bySagitta, byAngle, 4), 4, fastPreview ? 18 : 48);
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
    // Rotate lateral vector toward outwardTangent by angleDeg
    dir = {
      x: latDir.x * c + outwardTangent.x * s,
      y: latDir.y * c + outwardTangent.y * s,
    };
  }
  const unit = normalizeVec(dir) ?? latDir;
  // Orient consistently from fromPt -> toPt
  const dotLat = unit.x * latDir.x + unit.y * latDir.y;
  return dotLat < 0 ? { x: -unit.x, y: -unit.y } : unit;
}

/**
 * Generates a quadratic Bezier corner fillet turning from `prevDir` into `nextDir` around `cornerPt`.
 */
function sampleCornerFillet(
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

/**
 * True Plane-Sliced Chisel / Slanted Flat terminal:
 * Projects both rail endpoints cleanly onto the inclined cut plane without creating bowties or notches,
 * and optionally adds warm ink micro-filleting (`cornerSoftness`) to both cut corners.
 */
function buildPlaneSlicedCap(params: {
  fromPt: Point2D;
  toPt: Point2D;
  outwardTangent: Point2D;
  cfg: ResolvedTerminalConfig;
  isFlatStyle: boolean;
  fastPreview: boolean;
  topologyLock?: boolean;
}): Point2D[] {
  const { fromPt, toPt, outwardTangent, cfg, isFlatStyle, fastPreview, topologyLock } = params;
  const span = dist(fromPt, toPt);
  if (span < (topologyLock ? 1e-4 : 0.75)) return [];

  // Exact zero-slant, zero-softness flat cap needs no intermediate points
  if (
    isFlatStyle &&
    cfg.angleMode === 'relative' &&
    Math.abs(cfg.angleDeg) < 0.25 &&
    cfg.cornerSoftness < 0.01
  ) {
    return [];
  }

  const latDir = normalizeVec({ x: toPt.x - fromPt.x, y: toPt.y - fromPt.y });
  if (!latDir) return [];
  const halfSpan = span * 0.5;

  // Component of rail endpoints along outwardTangent (can differ slightly for calligraphic nibs)
  const midCenter = lerpPt(fromPt, toPt, 0.5);
  const cutDir = resolveTerminalCutAxis(cfg, outwardTangent, latDir);

  const cosAlpha = Math.max(0.32, Math.abs(cutDir.x * latDir.x + cutDir.y * latDir.y));
  const sinAlpha = cutDir.x * outwardTangent.x + cutDir.y * outwardTangent.y;
  const shearRatio = clamp(sinAlpha / cosAlpha, -1.85, 1.85);

  // Target points on the cut line passing through midCenter + forward lift so neither corner digs back into the rail
  const advFromRaw = -halfSpan * shearRatio;
  const advToRaw = halfSpan * shearRatio;

  // Account for any existing offset along outwardTangent between fromPt/toPt and midCenter
  const curFromProj =
    (fromPt.x - midCenter.x) * outwardTangent.x + (fromPt.y - midCenter.y) * outwardTangent.y;
  const curToProj =
    (toPt.x - midCenter.x) * outwardTangent.x + (toPt.y - midCenter.y) * outwardTangent.y;

  let deltaFrom = advFromRaw - curFromProj;
  let deltaTo = advToRaw - curToProj;

  // Ensure both corners stay at or slightly ahead of the rail endpoints (never looping backward over the rail)
  const minDelta = Math.min(deltaFrom, deltaTo);
  if (minDelta < 0) {
    const lift = -minDelta;
    deltaFrom += lift;
    deltaTo += lift;
  }

  const pFrom: Point2D = {
    x: fromPt.x + outwardTangent.x * deltaFrom,
    y: fromPt.y + outwardTangent.y * deltaFrom,
  };
  const pTo: Point2D = {
    x: toPt.x + outwardTangent.x * deltaTo,
    y: toPt.y + outwardTangent.y * deltaTo,
  };

  if (cfg.cornerSoftness < 0.01) {
    if (topologyLock) {
      return [pFrom, pTo];
    }
    const out: Point2D[] = [];
    if (dist(fromPt, pFrom) > 0.35) out.push(pFrom);
    if (dist(toPt, pTo) > 0.35) out.push(pTo);
    return out;
  }

  // Apply warm ink corner filleting at both corners of the cut
  const cutLen = dist(pFrom, pTo);
  const filletR = clamp(cfg.cornerSoftness * halfSpan * 0.65, 0.5, cutLen * 0.42);
  const cutUnit = normalizeVec({ x: pTo.x - pFrom.x, y: pTo.y - pFrom.y }) ?? latDir;

  // Ensure we have enough forward extension along outwardTangent to fillet cleanly without digging back
  const minExt = Math.max(0, filletR * 0.85 - Math.min(deltaFrom, deltaTo));
  const cFrom: Point2D = {
    x: pFrom.x + outwardTangent.x * minExt,
    y: pFrom.y + outwardTangent.y * minExt,
  };
  const cTo: Point2D = {
    x: pTo.x + outwardTangent.x * minExt,
    y: pTo.y + outwardTangent.y * minExt,
  };

  const fromEntry: Point2D = {
    x: cFrom.x - outwardTangent.x * Math.min(filletR, dist(fromPt, cFrom) * 0.9),
    y: cFrom.y - outwardTangent.y * Math.min(filletR, dist(fromPt, cFrom) * 0.9),
  };
  const fromExit: Point2D = {
    x: cFrom.x + cutUnit.x * filletR,
    y: cFrom.y + cutUnit.y * filletR,
  };

  const toEntry: Point2D = {
    x: cTo.x - cutUnit.x * filletR,
    y: cTo.y - cutUnit.y * filletR,
  };
  const toExit: Point2D = {
    x: cTo.x - outwardTangent.x * Math.min(filletR, dist(toPt, cTo) * 0.9),
    y: cTo.y - outwardTangent.y * Math.min(filletR, dist(toPt, cTo) * 0.9),
  };

  return [
    ...sampleCornerFillet(cFrom, fromEntry, fromExit, fastPreview),
    ...sampleCornerFillet(cTo, toEntry, toExit, fastPreview),
  ];
}

/**
 * Parametric G1-continuous Curved Calligraphic Taper (سحبة / ذيل منحني):
 * Smooth dual cubic Bezier curves with controllable length, tip sharpness, concavity/convexity, and lateral bias.
 */
function buildCurvedTaperCap(params: {
  fromPt: Point2D;
  toPt: Point2D;
  outwardTangent: Point2D;
  cfg: ResolvedTerminalConfig;
  fastPreview: boolean;
  topologyLock?: boolean;
}): Point2D[] {
  const { fromPt, toPt, outwardTangent, cfg, fastPreview, topologyLock } = params;
  const span = dist(fromPt, toPt);
  if (span < (topologyLock ? 1e-4 : 0.75)) return [];
  const latDir = normalizeVec({ x: toPt.x - fromPt.x, y: toPt.y - fromPt.y });
  if (!latDir) return [];

  const halfSpan = span * 0.5;
  const midCenter = lerpPt(fromPt, toPt, 0.5);
  const maxEndpointAhead = Math.max(
    0,
    (fromPt.x - midCenter.x) * outwardTangent.x + (fromPt.y - midCenter.y) * outwardTangent.y,
    (toPt.x - midCenter.x) * outwardTangent.x + (toPt.y - midCenter.y) * outwardTangent.y,
  );
  const taperLen = clamp(
    Math.max(halfSpan * cfg.length * 1.45, maxEndpointAhead + Math.max(5, halfSpan * 0.35)),
    5,
    260,
  );
  const biasOffset = cfg.bias * halfSpan * 0.92;
  const tipHalf = halfSpan * cfg.tipWidth * 0.5;

  const tipCenter: Point2D = {
    x: midCenter.x + outwardTangent.x * taperLen + latDir.x * biasOffset,
    y: midCenter.y + outwardTangent.y * taperLen + latDir.y * biasOffset,
  };
  const tipFrom: Point2D = {
    x: tipCenter.x - latDir.x * tipHalf,
    y: tipCenter.y - latDir.y * tipHalf,
  };
  const tipTo: Point2D = {
    x: tipCenter.x + latDir.x * tipHalf,
    y: tipCenter.y + latDir.y * tipHalf,
  };

  // Control points: G1-aligned along outwardTangent at fromPt & toPt, shaped by `curve`
  // curve < 0 => concave calligraphic flick; curve > 0 => full convex almond/leaf shoulder
  const shoulderForward = clamp(0.36 + cfg.curve * 0.24, 0.14, 0.68);
  const tipBack = clamp(0.34 - cfg.curve * 0.12, 0.14, 0.55);
  const bellyScale = clamp(0.22 + cfg.curve * 0.34, -0.14, 0.68);

  const c1From: Point2D = {
    x: fromPt.x + outwardTangent.x * (taperLen * shoulderForward),
    y: fromPt.y + outwardTangent.y * (taperLen * shoulderForward),
  };
  const c2From: Point2D = {
    x:
      tipFrom.x -
      outwardTangent.x * (taperLen * tipBack) -
      latDir.x * (halfSpan * bellyScale * (1 + Math.max(0, cfg.bias) * 0.35)),
    y:
      tipFrom.y -
      outwardTangent.y * (taperLen * tipBack) -
      latDir.y * (halfSpan * bellyScale * (1 + Math.max(0, cfg.bias) * 0.35)),
  };

  const c1To: Point2D = {
    x:
      tipTo.x -
      outwardTangent.x * (taperLen * tipBack) +
      latDir.x * (halfSpan * bellyScale * (1 + Math.max(0, -cfg.bias) * 0.35)),
    y:
      tipTo.y -
      outwardTangent.y * (taperLen * tipBack) +
      latDir.y * (halfSpan * bellyScale * (1 + Math.max(0, -cfg.bias) * 0.35)),
  };
  const c2To: Point2D = {
    x: toPt.x + outwardTangent.x * (taperLen * shoulderForward),
    y: toPt.y + outwardTangent.y * (taperLen * shoulderForward),
  };

  const segSteps = topologyLock
    ? 12
    : fastPreview
      ? 6
      : clamp(Math.ceil(taperLen / 10), 8, 18);
  const pts: Point2D[] = [];

  for (let i = 1; i <= segSteps; i += 1) {
    pts.push(evalCubic(fromPt, c1From, c2From, tipFrom, i / segSteps));
  }

  // Smooth rounded micro-tip (width-independent condition when topologyLock is active)
  const emitRoundedTip = topologyLock ? cfg.tipWidth > 0.01 : tipHalf > 0.6;
  if (emitRoundedTip) {
    const tipArcSteps = topologyLock ? 4 : fastPreview ? 2 : 4;
    for (let i = 1; i < tipArcSteps; i += 1) {
      const phi = (Math.PI * i) / tipArcSteps;
      const c = -Math.cos(phi);
      const s = Math.sin(phi);
      pts.push({
        x: tipCenter.x + latDir.x * tipHalf * c + outwardTangent.x * tipHalf * 0.65 * s,
        y: tipCenter.y + latDir.y * tipHalf * c + outwardTangent.y * tipHalf * 0.65 * s,
      });
    }
    pts.push(tipTo);
  }

  for (let i = 1; i < segSteps; i += 1) {
    pts.push(evalCubic(tipTo, c1To, c2To, toPt, i / segSteps));
  }

  return pts;
}

/**
 * Arabic Tarwis / Entry Serif (ترويس / حلية):
 * Classic Naskh/Thuluth angled entry beak protruding gracefully on the biased side with an inclined nib crown.
 */
function buildTarwisCap(params: {
  fromPt: Point2D;
  toPt: Point2D;
  outwardTangent: Point2D;
  cfg: ResolvedTerminalConfig;
  fastPreview: boolean;
  topologyLock?: boolean;
}): Point2D[] {
  const { fromPt, toPt, outwardTangent, cfg, fastPreview, topologyLock } = params;
  const span = dist(fromPt, toPt);
  if (span < (topologyLock ? 1e-4 : 0.75)) return [];
  const latDir = normalizeVec({ x: toPt.x - fromPt.x, y: toPt.y - fromPt.y });
  if (!latDir) return [];

  const halfSpan = span * 0.5;
  const midCenter = lerpPt(fromPt, toPt, 0.5);
  const maxEndpointAhead = Math.max(
    0,
    (fromPt.x - midCenter.x) * outwardTangent.x + (fromPt.y - midCenter.y) * outwardTangent.y,
    (toPt.x - midCenter.x) * outwardTangent.x + (toPt.y - midCenter.y) * outwardTangent.y,
  );
  const flagLen = clamp(
    Math.max(halfSpan * cfg.length * 1.1, maxEndpointAhead + Math.max(5, halfSpan * 0.4)),
    5,
    180,
  );
  const biasSign = cfg.bias <= 0 ? -1 : 1;
  const biasMag = Math.max(0.35, Math.abs(cfg.bias));
  const beakFlare = halfSpan * (0.48 * biasMag + Math.max(0, cfg.curve) * 0.2);

  // Beak side flares outward and hooks slightly at the nib crown; opposite side crowns higher with angled cut
  const beakDir: Point2D = { x: latDir.x * biasSign, y: latDir.y * biasSign };
  const backDir: Point2D = { x: -beakDir.x, y: -beakDir.y };

  // Compute crown slope from angleDeg (clamped gracefully)
  const cutDir = resolveTerminalCutAxis(cfg, outwardTangent, latDir);
  const slope = clamp(
    (cutDir.x * outwardTangent.x + cutDir.y * outwardTangent.y) /
      Math.max(0.4, Math.abs(cutDir.x * latDir.x + cutDir.y * latDir.y)),
    -0.85,
    0.85,
  );

  const beakPt: Point2D = {
    x:
      midCenter.x +
      beakDir.x * (halfSpan + beakFlare) +
      outwardTangent.x * (flagLen * (0.48 + Math.max(0, -slope * biasSign) * 0.25)),
    y:
      midCenter.y +
      beakDir.y * (halfSpan + beakFlare) +
      outwardTangent.y * (flagLen * (0.48 + Math.max(0, -slope * biasSign) * 0.25)),
  };

  const crownPt: Point2D = {
    x:
      midCenter.x +
      backDir.x * (halfSpan * (0.86 - cfg.tipWidth * 0.2)) +
      outwardTangent.x * (flagLen * (1.05 + Math.abs(slope) * 0.22)),
    y:
      midCenter.y +
      backDir.y * (halfSpan * (0.86 - cfg.tipWidth * 0.2)) +
      outwardTangent.y * (flagLen * (1.05 + Math.abs(slope) * 0.22)),
  };

  const steps = fastPreview ? 4 : 8;
  const pts: Point2D[] = [];

  if (biasSign < 0) {
    // Beak is on the `fromPt` side, high crown is on the `toPt` side
    const cNeck1 = {
      x: fromPt.x + outwardTangent.x * (flagLen * 0.34),
      y: fromPt.y + outwardTangent.y * (flagLen * 0.34),
    };
    const cNeck2 = {
      x: beakPt.x - beakDir.x * (beakFlare * 0.35) - outwardTangent.x * (flagLen * 0.14),
      y: beakPt.y - beakDir.y * (beakFlare * 0.35) - outwardTangent.y * (flagLen * 0.14),
    };
    for (let i = 1; i <= steps; i += 1) {
      pts.push(evalCubic(fromPt, cNeck1, cNeck2, beakPt, i / steps));
    }

    // Slightly curved calligraphic roof from beakPt to crownPt
    const roofCtrl = {
      x: (beakPt.x + crownPt.x) * 0.5 + outwardTangent.x * (flagLen * (0.14 + cfg.curve * 0.14)),
      y: (beakPt.y + crownPt.y) * 0.5 + outwardTangent.y * (flagLen * (0.14 + cfg.curve * 0.14)),
    };
    for (let i = 1; i <= steps; i += 1) {
      pts.push(evalQuad(beakPt, roofCtrl, crownPt, i / steps));
    }

    // Smooth back transition from crownPt down into toPt
    const cBack1 = {
      x: crownPt.x + backDir.x * (halfSpan * 0.12) - outwardTangent.x * (flagLen * 0.25),
      y: crownPt.y + backDir.y * (halfSpan * 0.12) - outwardTangent.y * (flagLen * 0.25),
    };
    const cBack2 = {
      x: toPt.x + outwardTangent.x * (flagLen * 0.42),
      y: toPt.y + outwardTangent.y * (flagLen * 0.42),
    };
    for (let i = 1; i < steps; i += 1) {
      pts.push(evalCubic(crownPt, cBack1, cBack2, toPt, i / steps));
    }
  } else {
    // High crown on `fromPt` side, beak on `toPt` side
    const cBack1 = {
      x: fromPt.x + outwardTangent.x * (flagLen * 0.42),
      y: fromPt.y + outwardTangent.y * (flagLen * 0.42),
    };
    const cBack2 = {
      x: crownPt.x + backDir.x * (halfSpan * 0.12) - outwardTangent.x * (flagLen * 0.25),
      y: crownPt.y + backDir.y * (halfSpan * 0.12) - outwardTangent.y * (flagLen * 0.25),
    };
    for (let i = 1; i <= steps; i += 1) {
      pts.push(evalCubic(fromPt, cBack1, cBack2, crownPt, i / steps));
    }

    const roofCtrl = {
      x: (crownPt.x + beakPt.x) * 0.5 + outwardTangent.x * (flagLen * (0.14 + cfg.curve * 0.14)),
      y: (crownPt.y + beakPt.y) * 0.5 + outwardTangent.y * (flagLen * (0.14 + cfg.curve * 0.14)),
    };
    for (let i = 1; i <= steps; i += 1) {
      pts.push(evalQuad(crownPt, roofCtrl, beakPt, i / steps));
    }

    const cNeck1 = {
      x: beakPt.x - beakDir.x * (beakFlare * 0.35) - outwardTangent.x * (flagLen * 0.14),
      y: beakPt.y - beakDir.y * (beakFlare * 0.35) - outwardTangent.y * (flagLen * 0.14),
    };
    const cNeck2 = {
      x: toPt.x + outwardTangent.x * (flagLen * 0.34),
      y: toPt.y + outwardTangent.y * (flagLen * 0.34),
    };
    for (let i = 1; i < steps; i += 1) {
      pts.push(evalCubic(beakPt, cNeck1, cNeck2, toPt, i / steps));
    }
  }

  return pts;
}

/**
 * Organic Teardrop / Bulb Terminal (قطرة / دمعة):
 * Smoothly swells beyond the rail into a lush editorial/calligraphic finial.
 */
function buildTeardropCap(params: {
  fromPt: Point2D;
  toPt: Point2D;
  outwardTangent: Point2D;
  cfg: ResolvedTerminalConfig;
  fastPreview: boolean;
  topologyLock?: boolean;
}): Point2D[] {
  const { fromPt, toPt, outwardTangent, cfg, fastPreview, topologyLock } = params;
  const span = dist(fromPt, toPt);
  if (span < (topologyLock ? 1e-4 : 0.75)) return [];
  const latDir = normalizeVec({ x: toPt.x - fromPt.x, y: toPt.y - fromPt.y });
  if (!latDir) return [];

  const halfSpan = span * 0.5;
  const midCenter = lerpPt(fromPt, toPt, 0.5);
  const maxEndpointAhead = Math.max(
    0,
    (fromPt.x - midCenter.x) * outwardTangent.x + (fromPt.y - midCenter.y) * outwardTangent.y,
    (toPt.x - midCenter.x) * outwardTangent.x + (toPt.y - midCenter.y) * outwardTangent.y,
  );
  const bulbRadius = halfSpan * clamp(1.16 + cfg.curve * 0.26, 0.92, 1.65);
  const minForwardClearance = Math.max(halfSpan * 0.45, maxEndpointAhead + bulbRadius * 0.32);
  const bulbForward = clamp(
    Math.max(halfSpan * cfg.length * 0.95, minForwardClearance),
    minForwardClearance,
    Math.max(minForwardClearance, halfSpan * 2.8),
  );
  const biasOffset = cfg.bias * halfSpan * 0.55;

  const bulbCenter: Point2D = {
    x: midCenter.x + outwardTangent.x * bulbForward + latDir.x * biasOffset,
    y: midCenter.y + outwardTangent.y * bulbForward + latDir.y * biasOffset,
  };

  // Start and end angles around bulbCenter so the bulb joins both rails smoothly with a gentle neck
  const entryFrom: Point2D = {
    x: bulbCenter.x - latDir.x * bulbRadius - outwardTangent.x * (bulbRadius * 0.15),
    y: bulbCenter.y - latDir.y * bulbRadius - outwardTangent.y * (bulbRadius * 0.15),
  };
  const exitTo: Point2D = {
    x: bulbCenter.x + latDir.x * bulbRadius - outwardTangent.x * (bulbRadius * 0.15),
    y: bulbCenter.y + latDir.y * bulbRadius - outwardTangent.y * (bulbRadius * 0.15),
  };

  const neckSteps = topologyLock ? 5 : fastPreview ? 3 : 5;
  const arcSteps = topologyLock
    ? 14
    : computeAdaptiveArcSteps(Math.PI * 1.15, bulbRadius, fastPreview);
  const pts: Point2D[] = [];

  const neckCtrlFrom = {
    x: fromPt.x + outwardTangent.x * (bulbForward * 0.55),
    y: fromPt.y + outwardTangent.y * (bulbForward * 0.55),
  };
  for (let i = 1; i <= neckSteps; i += 1) {
    pts.push(evalQuad(fromPt, neckCtrlFrom, entryFrom, i / neckSteps));
  }

  // Sweeping outer bulb arc from -latDir through +outwardTangent to +latDir
  const startAngle = -Math.PI * 0.08;
  const endAngle = Math.PI * 1.08;
  for (let i = 1; i < arcSteps; i += 1) {
    const phi = startAngle + ((endAngle - startAngle) * i) / arcSteps;
    const c = -Math.cos(phi);
    const s = Math.sin(phi);
    pts.push({
      x: bulbCenter.x + latDir.x * bulbRadius * c + outwardTangent.x * bulbRadius * s,
      y: bulbCenter.y + latDir.y * bulbRadius * c + outwardTangent.y * bulbRadius * s,
    });
  }
  pts.push(exitTo);

  const neckCtrlTo = {
    x: toPt.x + outwardTangent.x * (bulbForward * 0.55),
    y: toPt.y + outwardTangent.y * (bulbForward * 0.55),
  };
  for (let i = 1; i < neckSteps; i += 1) {
    pts.push(evalQuad(exitTo, neckCtrlTo, toPt, i / neckSteps));
  }

  return pts;
}

/**
 * Unified Parametric Terminal Builder used by `liveSpineEngine.ts` (and Qalam strokes).
 */
export function buildParametricTerminalPoints(params: {
  style: SpineCapStyle;
  config?: SpineTerminalConfig;
  center: Point2D;
  outwardTangent: Point2D;
  fromPt: Point2D;
  toPt: Point2D;
  fromNormal: Point2D;
  toNormal: Point2D;
  profile: TerminalProfileContext;
  mode: SpineWidthMode;
  sampleCalligraphicArc: (
    center: Point2D,
    startNormal: Point2D,
    endNormal: Point2D,
    ccw: boolean,
    totalWidth: number,
    angleDeg: number,
    contrast: number,
    fastPreview: boolean,
  ) => Point2D[];
  fastPreview?: boolean;
  topologyLock?: boolean;
}): Point2D[] {
  const {
    style,
    config,
    center,
    outwardTangent,
    fromPt,
    toPt,
    fromNormal,
    toNormal,
    profile,
    mode,
    sampleCalligraphicArc,
    fastPreview = false,
    topologyLock = false,
  } = params;

  if (
    !Number.isFinite(fromPt.x) ||
    !Number.isFinite(fromPt.y) ||
    !Number.isFinite(toPt.x) ||
    !Number.isFinite(toPt.y) ||
    !Number.isFinite(outwardTangent.x) ||
    !Number.isFinite(outwardTangent.y)
  ) {
    return [];
  }

  const cfg = resolveTerminalConfig(style, config, profile.angleDeg);

  if (style === 'flat' || style === 'chisel') {
    return buildPlaneSlicedCap({
      fromPt,
      toPt,
      outwardTangent,
      cfg,
      isFlatStyle: style === 'flat',
      fastPreview,
      topologyLock,
    });
  }

  if (style === 'taper') {
    return buildCurvedTaperCap({
      fromPt,
      toPt,
      outwardTangent,
      cfg,
      fastPreview,
      topologyLock,
    });
  }

  if (style === 'tarwis') {
    return buildTarwisCap({
      fromPt,
      toPt,
      outwardTangent,
      cfg,
      fastPreview,
      topologyLock,
    });
  }

  if (style === 'teardrop') {
    return buildTeardropCap({
      fromPt,
      toPt,
      outwardTangent,
      cfg,
      fastPreview,
      topologyLock,
    });
  }

  // style === 'round'
  if (mode === 'calligraphic' && Math.abs(cfg.length - 1) < 0.05) {
    return sampleCalligraphicArc(
      center,
      fromNormal,
      toNormal,
      true,
      profile.totalWidth,
      profile.angleDeg,
      profile.contrast,
      fastPreview,
    );
  }

  const midCenter = lerpPt(fromPt, toPt, 0.5);
  const radialAxis: Point2D = {
    x: (fromPt.x - toPt.x) * 0.5,
    y: (fromPt.y - toPt.y) * 0.5,
  };
  const r = Math.hypot(radialAxis.x, radialAxis.y);
  if (r < (topologyLock ? 1e-4 : 0.75)) return [];
  const forwardR = r * clamp(cfg.length, 0.35, 2.4);
  const steps = topologyLock
    ? 12
    : computeAdaptiveArcSteps(Math.PI, Math.max(r, forwardR), fastPreview);
  const pts: Point2D[] = [];
  for (let i = 1; i < steps; i += 1) {
    const phi = (Math.PI * i) / steps;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    pts.push({
      x: midCenter.x + radialAxis.x * c + outwardTangent.x * forwardR * s,
      y: midCenter.y + radialAxis.y * c + outwardTangent.y * forwardR * s,
    });
  }
  return pts;
}

export interface SpineTerminalHandleGeometry {
  end: 'start' | 'end';
  style: SpineCapStyle;
  config: ResolvedTerminalConfig;
  anchor: Point2D;
  outwardTangent: Point2D;
  lateralAxis: Point2D;
  halfWidth: number;
  /** Primary draggable handle tip in Y-up font coordinates. */
  handlePoint: Point2D;
  /** Optional cut-plane visualization endpoints for chisel/flat terminals. */
  cutLine?: [Point2D, Point2D];
}

/**
 * Computes on-canvas interactive gizmo geometry for an open Live Spine's start and end terminals.
 */
export function computeTerminalHandleForEnd(params: {
  end: 'start' | 'end';
  style: SpineCapStyle;
  config?: SpineTerminalConfig;
  center: Point2D;
  outwardTangent: Point2D;
  leftPt: Point2D;
  rightPt: Point2D;
  fallbackAngleDeg: number;
}): SpineTerminalHandleGeometry {
  const { end, style, config, outwardTangent, leftPt, rightPt, fallbackAngleDeg } = params;
  const cfg = resolveTerminalConfig(style, config, fallbackAngleDeg);

  // Order fromPt -> toPt to match buildParametricTerminalPoints winding
  const fromPt = end === 'end' ? rightPt : leftPt;
  const toPt = end === 'end' ? leftPt : rightPt;
  const latAxis =
    normalizeVec({ x: toPt.x - fromPt.x, y: toPt.y - fromPt.y }) ?? {
      x: -outwardTangent.y,
      y: outwardTangent.x,
    };
  const halfWidth = Math.max(10, dist(fromPt, toPt) * 0.5);
  const anchor = lerpPt(fromPt, toPt, 0.5);

  if (style === 'chisel' || style === 'flat') {
    const cutDir = resolveTerminalCutAxis(cfg, outwardTangent, latAxis);
    const barHalf = Math.max(24, halfWidth * 1.18);
    const a: Point2D = {
      x: anchor.x - cutDir.x * barHalf,
      y: anchor.y - cutDir.y * barHalf,
    };
    const b: Point2D = {
      x: anchor.x + cutDir.x * barHalf,
      y: anchor.y + cutDir.y * barHalf,
    };
    return {
      end,
      style,
      config: cfg,
      anchor,
      outwardTangent,
      lateralAxis: latAxis,
      halfWidth,
      handlePoint: b,
      cutLine: [a, b],
    };
  }

  if (style === 'taper' || style === 'tarwis' || style === 'teardrop') {
    const scale = style === 'taper' ? 1.45 : style === 'tarwis' ? 1.1 : 1.0;
    const len = clamp(halfWidth * cfg.length * scale, 14, 240);
    const biasOffset =
      style === 'taper'
        ? cfg.bias * halfWidth * 0.92
        : style === 'tarwis'
          ? cfg.bias * halfWidth * 0.75
          : cfg.bias * halfWidth * 0.55;
    const handlePoint: Point2D = {
      x: anchor.x + outwardTangent.x * len + latAxis.x * biasOffset,
      y: anchor.y + outwardTangent.y * len + latAxis.y * biasOffset,
    };
    return {
      end,
      style,
      config: cfg,
      anchor,
      outwardTangent,
      lateralAxis: latAxis,
      halfWidth,
      handlePoint,
    };
  }

  // Round terminal handle: extends along outwardTangent
  const rLen = clamp(halfWidth * cfg.length, 14, 180);
  return {
    end,
    style,
    config: cfg,
    anchor,
    outwardTangent,
    lateralAxis: latAxis,
    halfWidth,
    handlePoint: {
      x: anchor.x + outwardTangent.x * rLen,
      y: anchor.y + outwardTangent.y * rLen,
    },
  };
}

/**
 * Applies an on-canvas terminal handle drag directly into an updated `SpineTerminalConfig`
 * (rotates cut angle for chisel/flat, adjusts length + bias for taper/tarwis/teardrop/round).
 */
export function applyTerminalHandleDrag(params: {
  spine: LiveSpineStroke;
  handle: SpineTerminalHandleGeometry;
  pointerFont: Point2D;
  shiftKey: boolean;
}): {
  nextConfig: SpineTerminalConfig;
  readoutLabel: string;
} {
  const { spine, handle, pointerFont, shiftKey } = params;
  const existing =
    handle.end === 'start' ? spine.startCapConfig : spine.endCapConfig;
  const base = resolveTerminalConfig(handle.style, existing, spine.baseAngleDeg);
  if (!Number.isFinite(pointerFont.x) || !Number.isFinite(pointerFont.y)) {
    return {
      nextConfig: { ...existing },
      readoutLabel: handle.style === 'chisel' || handle.style === 'flat' ? `${Math.round(base.angleDeg)}°` : `L ${Math.round(base.length * 100)}%`,
    };
  }
  const vx = pointerFont.x - handle.anchor.x;
  const vy = pointerFont.y - handle.anchor.y;

  if (handle.style === 'chisel' || handle.style === 'flat') {
    if (Math.hypot(vx, vy) < 1) {
      return {
        nextConfig: { ...existing, angleDeg: base.angleDeg, angleMode: base.angleMode },
        readoutLabel: `${Math.round(base.angleDeg)}°`,
      };
    }
    let worldDeg = normalizeAngle180((Math.atan2(vy, vx) * 180) / Math.PI);
    if (shiftKey) {
      worldDeg = normalizeAngle180(Math.round(worldDeg / 15) * 15);
    } else {
      worldDeg = round2(worldDeg);
    }
    return {
      nextConfig: {
        ...existing,
        angleMode: 'absolute',
        angleDeg: worldDeg,
        cornerSoftness: existing?.cornerSoftness ?? base.cornerSoftness,
      },
      readoutLabel: `${Math.round(worldDeg)}°`,
    };
  }

  const fwd = vx * handle.outwardTangent.x + vy * handle.outwardTangent.y;
  const lat = vx * handle.lateralAxis.x + vy * handle.lateralAxis.y;
  const scale =
    handle.style === 'taper' ? 1.45 : handle.style === 'tarwis' ? 1.1 : 1.0;
  const nextLength = round2(
    clamp(fwd / Math.max(8, handle.halfWidth * scale), 0.3, 3.5),
  );
  const nextBias = shiftKey
    ? 0
    : round2(clamp(lat / Math.max(8, handle.halfWidth * 0.92), -1, 1));

  if (handle.style === 'round') {
    return {
      nextConfig: {
        ...existing,
        length: clamp(nextLength, 0.35, 2.4),
      },
      readoutLabel: `L ${Math.round(clamp(nextLength, 0.35, 2.4) * 100)}%`,
    };
  }

  return {
    nextConfig: {
      ...existing,
      length: nextLength,
      bias: nextBias,
      tipWidth: existing?.tipWidth ?? base.tipWidth,
      curve: existing?.curve ?? base.curve,
    },
    readoutLabel: `L ${Math.round(nextLength * 100)}% · B ${nextBias >= 0 ? '+' : ''}${Math.round(nextBias * 100)}%`,
  };
}
