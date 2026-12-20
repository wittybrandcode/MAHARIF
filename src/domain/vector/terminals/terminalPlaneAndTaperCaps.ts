import type { Point2D } from '../../nodeToolEngine';
import { dist, evalCubic } from '../vectorShapesAndPen';
import {
  clampTerminal,
  lerpPt,
  normalizeVec,
  resolveTerminalCutAxis,
  sampleCornerFillet,
  type ResolvedTerminalConfig,
} from './terminalPresets';

/**
 * True Plane-Sliced Chisel / Slanted Flat terminal:
 * Projects both rail endpoints cleanly onto the inclined cut plane without creating bowties or notches,
 * and optionally adds warm ink micro-filleting (`cornerSoftness`) to both cut corners.
 */
export function buildPlaneSlicedCap(params: {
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

  const midCenter = lerpPt(fromPt, toPt, 0.5);
  const cutDir = resolveTerminalCutAxis(cfg, outwardTangent, latDir);

  const cosAlpha = Math.max(0.32, Math.abs(cutDir.x * latDir.x + cutDir.y * latDir.y));
  const sinAlpha = cutDir.x * outwardTangent.x + cutDir.y * outwardTangent.y;
  const shearRatio = clampTerminal(sinAlpha / cosAlpha, -1.85, 1.85);

  const advFromRaw = -halfSpan * shearRatio;
  const advToRaw = halfSpan * shearRatio;

  const curFromProj =
    (fromPt.x - midCenter.x) * outwardTangent.x + (fromPt.y - midCenter.y) * outwardTangent.y;
  const curToProj =
    (toPt.x - midCenter.x) * outwardTangent.x + (toPt.y - midCenter.y) * outwardTangent.y;

  let deltaFrom = advFromRaw - curFromProj;
  let deltaTo = advToRaw - curToProj;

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

  const cutLen = dist(pFrom, pTo);
  const filletR = clampTerminal(cfg.cornerSoftness * halfSpan * 0.65, 0.5, cutLen * 0.42);
  const cutUnit = normalizeVec({ x: pTo.x - pFrom.x, y: pTo.y - pFrom.y }) ?? latDir;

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
export function buildCurvedTaperCap(params: {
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
  const taperLen = clampTerminal(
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

  const shoulderForward = clampTerminal(0.36 + cfg.curve * 0.24, 0.14, 0.68);
  const tipBack = clampTerminal(0.34 - cfg.curve * 0.12, 0.14, 0.55);
  const bellyScale = clampTerminal(0.22 + cfg.curve * 0.34, -0.14, 0.68);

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
      : clampTerminal(Math.ceil(taperLen / 10), 8, 18);
  const pts: Point2D[] = [];

  for (let i = 1; i <= segSteps; i += 1) {
    pts.push(evalCubic(fromPt, c1From, c2From, tipFrom, i / segSteps));
  }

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
