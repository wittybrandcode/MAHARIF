import {
  HANDLE_EPSILON,
  dist,
  evalCubic,
  lerpPt,
  roundCoord,
  type EditableNode,
  type Point2D,
} from './nodeGraphCodec';

function sampleSubchainPoints(chain: EditableNode[], samplesPerSeg = 12): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < chain.length - 1; i += 1) {
    const a = chain[i];
    const b = chain[i + 1];
    const hasOut = Boolean(a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON);
    const hasIn = Boolean(b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON);
    const p0: Point2D = { x: a.x, y: a.y };
    const p1: Point2D = hasOut && a.handleOut ? a.handleOut : lerpPt(a, b, 1 / 3);
    const p2: Point2D = hasIn && b.handleIn ? b.handleIn : lerpPt(a, b, 2 / 3);
    const p3: Point2D = { x: b.x, y: b.y };

    const startStep = i === 0 ? 0 : 1;
    for (let s = startStep; s <= samplesPerSeg; s += 1) {
      pts.push(evalCubic(p0, p1, p2, p3, s / samplesPerSeg));
    }
  }
  return pts;
}

/**
 * Fits a single cubic Bezier segment across a subchain of removed nodes using
 * chord-length parameterization + two Newton-Raphson reparameterization passes.
 */
export function fitCubicAcrossSubchain(
  startNode: EditableNode,
  removedNodes: EditableNode[],
  endNode: EditableNode,
): {
  handleOut: Point2D | null;
  handleIn: Point2D | null;
} {
  const chain = [startNode, ...removedNodes, endNode];
  let anyCurve = false;
  for (let i = 0; i < chain.length - 1; i += 1) {
    const a = chain[i];
    const b = chain[i + 1];
    if (
      (a.handleOut && dist(a, a.handleOut) > HANDLE_EPSILON) ||
      (b.handleIn && dist(b, b.handleIn) > HANDLE_EPSILON)
    ) {
      anyCurve = true;
      break;
    }
  }
  if (!anyCurve) {
    return { handleOut: null, handleIn: null };
  }

  const samples = sampleSubchainPoints(chain, 12);
  if (samples.length < 3) {
    return { handleOut: startNode.handleOut, handleIn: endNode.handleIn };
  }

  const arcLen: number[] = [0];
  for (let i = 1; i < samples.length; i += 1) {
    arcLen.push(arcLen[i - 1] + dist(samples[i - 1], samples[i]));
  }
  const totalLen = arcLen[arcLen.length - 1];
  if (totalLen < 1e-3) {
    return { handleOut: startNode.handleOut, handleIn: endNode.handleIn };
  }
  const u = arcLen.map((l) => l / totalLen);

  const p0: Point2D = { x: startNode.x, y: startNode.y };
  const p3: Point2D = { x: endNode.x, y: endNode.y };

  const resolveStartTangent = (): Point2D => {
    if (startNode.handleOut && dist(startNode, startNode.handleOut) > HANDLE_EPSILON) {
      const l = dist(startNode, startNode.handleOut);
      return {
        x: (startNode.handleOut.x - startNode.x) / l,
        y: (startNode.handleOut.y - startNode.y) / l,
      };
    }
    if (
      startNode.nodeType === 'smooth' &&
      startNode.handleIn &&
      dist(startNode, startNode.handleIn) > HANDLE_EPSILON
    ) {
      const l = dist(startNode, startNode.handleIn);
      return {
        x: (startNode.x - startNode.handleIn.x) / l,
        y: (startNode.y - startNode.handleIn.y) / l,
      };
    }
    const q = samples[1];
    const l = Math.max(1e-6, dist(p0, q));
    return { x: (q.x - p0.x) / l, y: (q.y - p0.y) / l };
  };

  const resolveEndTangent = (): Point2D => {
    if (endNode.handleIn && dist(endNode, endNode.handleIn) > HANDLE_EPSILON) {
      const l = dist(endNode, endNode.handleIn);
      return {
        x: (endNode.handleIn.x - endNode.x) / l,
        y: (endNode.handleIn.y - endNode.y) / l,
      };
    }
    if (
      endNode.nodeType === 'smooth' &&
      endNode.handleOut &&
      dist(endNode, endNode.handleOut) > HANDLE_EPSILON
    ) {
      const l = dist(endNode, endNode.handleOut);
      return {
        x: (endNode.x - endNode.handleOut.x) / l,
        y: (endNode.y - endNode.handleOut.y) / l,
      };
    }
    const q = samples[samples.length - 2];
    const l = Math.max(1e-6, dist(p3, q));
    return { x: (q.x - p3.x) / l, y: (q.y - p3.y) / l };
  };

  const t1 = resolveStartTangent();
  const t2 = resolveEndTangent();

  const solveAlphas = (paramsU: number[]): { alpha1: number; alpha2: number } => {
    let c00 = 0;
    let c01 = 0;
    let c11 = 0;
    let x0 = 0;
    let x1 = 0;

    for (let i = 1; i < samples.length - 1; i += 1) {
      const ui = paramsU[i];
      const mt = 1 - ui;
      const b0 = mt * mt * mt;
      const b1 = 3 * mt * mt * ui;
      const b2 = 3 * mt * ui * ui;
      const b3 = ui * ui * ui;

      const a1x = b1 * t1.x;
      const a1y = b1 * t1.y;
      const a2x = b2 * t2.x;
      const a2y = b2 * t2.y;

      const baseX = (b0 + b1) * p0.x + (b2 + b3) * p3.x;
      const baseY = (b0 + b1) * p0.y + (b2 + b3) * p3.y;
      const rx = samples[i].x - baseX;
      const ry = samples[i].y - baseY;

      c00 += a1x * a1x + a1y * a1y;
      c01 += a1x * a2x + a1y * a2y;
      c11 += a2x * a2x + a2y * a2y;
      x0 += rx * a1x + ry * a1y;
      x1 += rx * a2x + ry * a2y;
    }

    const det = c00 * c11 - c01 * c01;
    const fallbackLen = Math.max(HANDLE_EPSILON * 2, dist(p0, p3) / 3);
    let a1 = fallbackLen;
    let a2 = fallbackLen;

    if (Math.abs(det) > 1e-6) {
      a1 = (x0 * c11 - x1 * c01) / det;
      a2 = (c00 * x1 - c01 * x0) / det;
    }

    const maxReasonable = Math.max(totalLen * 1.5, dist(p0, p3) * 2.5, 50);
    if (!Number.isFinite(a1) || a1 <= HANDLE_EPSILON || a1 > maxReasonable) {
      a1 = fallbackLen;
    }
    if (!Number.isFinite(a2) || a2 <= HANDLE_EPSILON || a2 > maxReasonable) {
      a2 = fallbackLen;
    }
    return { alpha1: a1, alpha2: a2 };
  };

  let { alpha1, alpha2 } = solveAlphas(u);

  for (let pass = 0; pass < 2; pass += 1) {
    const p1 = { x: p0.x + t1.x * alpha1, y: p0.y + t1.y * alpha1 };
    const p2 = { x: p3.x + t2.x * alpha2, y: p3.y + t2.y * alpha2 };
    for (let i = 1; i < samples.length - 1; i += 1) {
      const ui = u[i];
      const mt = 1 - ui;
      const q = evalCubic(p0, p1, p2, p3, ui);
      const dx = q.x - samples[i].x;
      const dy = q.y - samples[i].y;
      const q1x =
        3 * mt * mt * (p1.x - p0.x) +
        6 * mt * ui * (p2.x - p1.x) +
        3 * ui * ui * (p3.x - p2.x);
      const q1y =
        3 * mt * mt * (p1.y - p0.y) +
        6 * mt * ui * (p2.y - p1.y) +
        3 * ui * ui * (p3.y - p2.y);
      const q2x = 6 * mt * (p2.x - 2 * p1.x + p0.x) + 6 * ui * (p3.x - 2 * p2.x + p1.x);
      const q2y = 6 * mt * (p2.y - 2 * p1.y + p0.y) + 6 * ui * (p3.y - 2 * p2.y + p1.y);
      const numerator = dx * q1x + dy * q1y;
      const denominator = q1x * q1x + q1y * q1y + dx * q2x + dy * q2y;
      if (Math.abs(denominator) > 1e-6) {
        const nextU = ui - numerator / denominator;
        u[i] = Math.max(u[i - 1] + 1e-4, Math.min(u[i + 1] - 1e-4, nextU));
      }
    }
    ({ alpha1, alpha2 } = solveAlphas(u));
  }

  return {
    handleOut: {
      x: roundCoord(p0.x + t1.x * alpha1),
      y: roundCoord(p0.y + t1.y * alpha1),
    },
    handleIn: {
      x: roundCoord(p3.x + t2.x * alpha2),
      y: roundCoord(p3.y + t2.y * alpha2),
    },
  };
}
