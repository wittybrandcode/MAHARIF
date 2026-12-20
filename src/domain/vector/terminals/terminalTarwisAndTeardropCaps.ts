import type { Point2D } from '../../nodeToolEngine';
import { dist, evalCubic } from '../vectorShapesAndPen';
import {
  clampTerminal,
  computeAdaptiveTerminalArcSteps,
  evalQuad,
  lerpPt,
  normalizeVec,
  resolveTerminalCutAxis,
  type ResolvedTerminalConfig,
} from './terminalPresets';

/**
 * Arabic Tarwis / Entry Serif (ترويس / حلية):
 * Classic Naskh/Thuluth angled entry beak protruding gracefully on the biased side with an inclined nib crown.
 */
export function buildTarwisCap(params: {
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
  const flagLen = clampTerminal(
    Math.max(halfSpan * cfg.length * 1.1, maxEndpointAhead + Math.max(5, halfSpan * 0.4)),
    5,
    180,
  );
  const biasSign = cfg.bias <= 0 ? -1 : 1;
  const biasMag = Math.max(0.35, Math.abs(cfg.bias));
  const beakFlare = halfSpan * (0.48 * biasMag + Math.max(0, cfg.curve) * 0.2);

  const beakDir: Point2D = { x: latDir.x * biasSign, y: latDir.y * biasSign };
  const backDir: Point2D = { x: -beakDir.x, y: -beakDir.y };

  const cutDir = resolveTerminalCutAxis(cfg, outwardTangent, latDir);
  const slope = clampTerminal(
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

    const roofCtrl = {
      x: (beakPt.x + crownPt.x) * 0.5 + outwardTangent.x * (flagLen * (0.14 + cfg.curve * 0.14)),
      y: (beakPt.y + crownPt.y) * 0.5 + outwardTangent.y * (flagLen * (0.14 + cfg.curve * 0.14)),
    };
    for (let i = 1; i <= steps; i += 1) {
      pts.push(evalQuad(beakPt, roofCtrl, crownPt, i / steps));
    }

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
export function buildTeardropCap(params: {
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
  const bulbRadius = halfSpan * clampTerminal(1.16 + cfg.curve * 0.26, 0.92, 1.65);
  const minForwardClearance = Math.max(halfSpan * 0.45, maxEndpointAhead + bulbRadius * 0.32);
  const bulbForward = clampTerminal(
    Math.max(halfSpan * cfg.length * 0.95, minForwardClearance),
    minForwardClearance,
    Math.max(minForwardClearance, halfSpan * 2.8),
  );
  const biasOffset = cfg.bias * halfSpan * 0.55;

  const bulbCenter: Point2D = {
    x: midCenter.x + outwardTangent.x * bulbForward + latDir.x * biasOffset,
    y: midCenter.y + outwardTangent.y * bulbForward + latDir.y * biasOffset,
  };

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
    : computeAdaptiveTerminalArcSteps(Math.PI * 1.15, bulbRadius, fastPreview);
  const pts: Point2D[] = [];

  const neckCtrlFrom = {
    x: fromPt.x + outwardTangent.x * (bulbForward * 0.55),
    y: fromPt.y + outwardTangent.y * (bulbForward * 0.55),
  };
  for (let i = 1; i <= neckSteps; i += 1) {
    pts.push(evalQuad(fromPt, neckCtrlFrom, entryFrom, i / neckSteps));
  }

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
