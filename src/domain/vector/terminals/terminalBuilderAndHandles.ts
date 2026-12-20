import type { Point2D } from '../../nodeToolEngine';
import type {
  LiveSpineStroke,
  SpineCapStyle,
  SpineTerminalConfig,
  SpineWidthMode,
} from '../../types';
import { dist, round2 } from '../vectorShapesAndPen';
import {
  buildCurvedTaperCap,
  buildPlaneSlicedCap,
} from './terminalPlaneAndTaperCaps';
import {
  clampTerminal,
  computeAdaptiveTerminalArcSteps,
  lerpPt,
  normalizeAngle180,
  normalizeVec,
  resolveTerminalConfig,
  resolveTerminalCutAxis,
  type ResolvedTerminalConfig,
  type TerminalProfileContext,
} from './terminalPresets';
import { buildTarwisCap, buildTeardropCap } from './terminalTarwisAndTeardropCaps';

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
  const forwardR = r * clampTerminal(cfg.length, 0.35, 2.4);
  const steps = topologyLock
    ? 12
    : computeAdaptiveTerminalArcSteps(Math.PI, Math.max(r, forwardR), fastPreview);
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
    const len = clampTerminal(halfWidth * cfg.length * scale, 14, 240);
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

  const rLen = clampTerminal(halfWidth * cfg.length, 14, 180);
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
      readoutLabel:
        handle.style === 'chisel' || handle.style === 'flat'
          ? `${Math.round(base.angleDeg)}°`
          : `L ${Math.round(base.length * 100)}%`,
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
    clampTerminal(fwd / Math.max(8, handle.halfWidth * scale), 0.3, 3.5),
  );
  const nextBias = shiftKey
    ? 0
    : round2(clampTerminal(lat / Math.max(8, handle.halfWidth * 0.92), -1, 1));

  if (handle.style === 'round') {
    return {
      nextConfig: {
        ...existing,
        length: clampTerminal(nextLength, 0.35, 2.4),
      },
      readoutLabel: `L ${Math.round(clampTerminal(nextLength, 0.35, 2.4) * 100)}%`,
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
