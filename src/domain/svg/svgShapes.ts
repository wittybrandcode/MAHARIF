import type { BoundingBox } from '../types';

export type Matrix2D = [number, number, number, number, number, number];

/* -------------------------------------------------------------------------- */
/* 2D Affine Matrix Math                                                      */
/* -------------------------------------------------------------------------- */

export const IDENTITY_MATRIX: Matrix2D = [1, 0, 0, 1, 0, 0];

export function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function applyMatrix(m: Matrix2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function parseTransformAttribute(transformStr: string | undefined): {
  matrix: Matrix2D;
  unsupportedTransforms: string[];
} {
  if (!transformStr || !transformStr.trim()) {
    return { matrix: IDENTITY_MATRIX, unsupportedTransforms: [] };
  }

  let current: Matrix2D = [...IDENTITY_MATRIX];
  const unsupportedTransforms: string[] = [];
  const fnRegex = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;

  while ((match = fnRegex.exec(transformStr)) !== null) {
    const fn = match[1].toLowerCase();
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);

    if (nums.some((n) => !Number.isFinite(n))) {
      unsupportedTransforms.push(match[0]);
      continue;
    }

    let next: Matrix2D | null = null;
    if (fn === 'translate') {
      const tx = nums[0] ?? 0;
      const ty = nums[1] ?? 0;
      next = [1, 0, 0, 1, tx, ty];
    } else if (fn === 'scale') {
      const sx = nums[0] ?? 1;
      const sy = nums.length >= 2 ? nums[1] : sx;
      next = [sx, 0, 0, sy, 0, 0];
    } else if (fn === 'rotate') {
      const deg = nums[0] ?? 0;
      const rad = (deg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1];
        const cy = nums[2];
        const t1: Matrix2D = [1, 0, 0, 1, cx, cy];
        const rot: Matrix2D = [cos, sin, -sin, cos, 0, 0];
        const t2: Matrix2D = [1, 0, 0, 1, -cx, -cy];
        next = multiplyMatrix(multiplyMatrix(t1, rot), t2);
      } else {
        next = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (fn === 'skewx') {
      const rad = ((nums[0] ?? 0) * Math.PI) / 180;
      next = [1, 0, Math.tan(rad), 1, 0, 0];
    } else if (fn === 'skewy') {
      const rad = ((nums[0] ?? 0) * Math.PI) / 180;
      next = [1, Math.tan(rad), 0, 1, 0, 0];
    } else if (fn === 'matrix' && nums.length === 6) {
      next = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    } else {
      unsupportedTransforms.push(match[0]);
    }

    if (next) {
      current = multiplyMatrix(current, next);
    }
  }

  return { matrix: current, unsupportedTransforms };
}

/* -------------------------------------------------------------------------- */
/* SVG Path Parser -> Normalized Cubic / Line / Close Segments                */
/* -------------------------------------------------------------------------- */

export type SvgPathSegment =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Z' };

function tokenizePathData(d: string): string[] {
  const tokens: string[] = [];
  const regex = /([a-zA-Z])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(d)) !== null) {
    tokens.push(match[0]);
  }
  return tokens;
}

/**
 * Converts an SVG elliptical arc (A/a) into one or more cubic Bezier curves
 * using the W3C SVG 1.1 F.6.5 / F.6.6 endpoint-to-center parameterization.
 */
function arcToCubicSegments(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  phiDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number,
): Array<Extract<SvgPathSegment, { type: 'C' }>> {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6 || (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6)) {
    return [{ type: 'C', x1, y1, x2, y2, x: x2, y: y2 }];
  }

  const phi = (phiDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;

  const lambda = x1pSq / rxSq + y1pSq / rySq;
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    rx *= scale;
    ry *= scale;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1pSq - ry2 * x1pSq);
  const den = rx2 * y1pSq + ry2 * x1pSq;
  const sign = largeArcFlag === sweepFlag ? -1 : 1;
  const coef = den === 0 ? 0 : sign * Math.sqrt(num / den);

  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const angleBetween = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const cosVal = Math.min(1, Math.max(-1, len === 0 ? 1 : dot / len));
    const angle = Math.acos(cosVal);
    return ux * vy - uy * vx < 0 ? -angle : angle;
  };

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;

  const theta1 = angleBetween(1, 0, ux, uy);
  let dTheta = angleBetween(ux, uy, vx, vy);
  if (!sweepFlag && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweepFlag && dTheta < 0) dTheta += 2 * Math.PI;

  const segmentCount = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
  const delta = dTheta / segmentCount;
  const alpha = (4 / 3) * Math.tan(delta / 4);

  const mapPoint = (theta: number): [number, number] => {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    return [
      cx + cosPhi * rx * cosT - sinPhi * ry * sinT,
      cy + sinPhi * rx * cosT + cosPhi * ry * sinT,
    ];
  };

  const mapDerivative = (theta: number): [number, number] => {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    return [
      -cosPhi * rx * sinT - sinPhi * ry * cosT,
      -sinPhi * rx * sinT + cosPhi * ry * cosT,
    ];
  };

  const cubics: Array<Extract<SvgPathSegment, { type: 'C' }>> = [];
  for (let i = 0; i < segmentCount; i++) {
    const t0 = theta1 + i * delta;
    const t1 = t0 + delta;
    const [p0x, p0y] = mapPoint(t0);
    const [p3x, p3y] = mapPoint(t1);
    const [d0x, d0y] = mapDerivative(t0);
    const [d1x, d1y] = mapDerivative(t1);

    cubics.push({
      type: 'C',
      x1: p0x + alpha * d0x,
      y1: p0y + alpha * d0y,
      x2: p3x - alpha * d1x,
      y2: p3y - alpha * d1y,
      x: p3x,
      y: p3y,
    });
  }

  return cubics;
}

export function parseSvgPathToSegments(d: string): {
  segments: SvgPathSegment[];
  openSubpaths: number;
} {
  const tokens = tokenizePathData(d);
  const segments: SvgPathSegment[] = [];
  let idx = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let lastCtrlX = 0;
  let lastCtrlY = 0;
  let prevCmd = '';
  let openSubpaths = 0;
  let subpathHasDrawing = false;
  let subpathClosed = true;

  const isCommand = (t: string | undefined) => !!t && /^[a-zA-Z]$/.test(t);
  const readNum = () => {
    const val = Number(tokens[idx++]);
    return Number.isFinite(val) ? val : 0;
  };
  const hasMoreNumbers = () => idx < tokens.length && !isCommand(tokens[idx]);

  while (idx < tokens.length) {
    if (isCommand(tokens[idx])) {
      cmd = tokens[idx++];
    } else if (!cmd) {
      break;
    }

    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M') {
      if (subpathHasDrawing && !subpathClosed) {
        openSubpaths += 1;
      }
      const x = readNum() + (isRel ? curX : 0);
      const y = readNum() + (isRel ? curY : 0);
      curX = x;
      curY = y;
      startX = x;
      startY = y;
      segments.push({ type: 'M', x, y });
      subpathHasDrawing = false;
      subpathClosed = false;
      prevCmd = upper;
      cmd = isRel ? 'l' : 'L';
      continue;
    }

    if (upper === 'Z') {
      segments.push({ type: 'Z' });
      curX = startX;
      curY = startY;
      subpathClosed = true;
      prevCmd = upper;
      cmd = '';
      continue;
    }

    if (upper === 'L') {
      do {
        const x = readNum() + (isRel ? curX : 0);
        const y = readNum() + (isRel ? curY : 0);
        segments.push({ type: 'L', x, y });
        curX = x;
        curY = y;
        subpathHasDrawing = true;
        prevCmd = upper;
      } while (hasMoreNumbers());
    } else if (upper === 'H') {
      do {
        const x = readNum() + (isRel ? curX : 0);
        segments.push({ type: 'L', x, y: curY });
        curX = x;
        subpathHasDrawing = true;
        prevCmd = upper;
      } while (hasMoreNumbers());
    } else if (upper === 'V') {
      do {
        const y = readNum() + (isRel ? curY : 0);
        segments.push({ type: 'L', x: curX, y });
        curY = y;
        subpathHasDrawing = true;
        prevCmd = upper;
      } while (hasMoreNumbers());
    } else if (upper === 'C') {
      do {
        const x1 = readNum() + (isRel ? curX : 0);
        const y1 = readNum() + (isRel ? curY : 0);
        const x2 = readNum() + (isRel ? curX : 0);
        const y2 = readNum() + (isRel ? curY : 0);
        const x = readNum() + (isRel ? curX : 0);
        const y = readNum() + (isRel ? curY : 0);
        segments.push({ type: 'C', x1, y1, x2, y2, x, y });
        lastCtrlX = x2;
        lastCtrlY = y2;
        curX = x;
        curY = y;
        subpathHasDrawing = true;
        prevCmd = upper;
      } while (hasMoreNumbers());
    } else if (upper === 'S') {
      do {
        const x1 = prevCmd === 'C' || prevCmd === 'S' ? 2 * curX - lastCtrlX : curX;
        const y1 = prevCmd === 'C' || prevCmd === 'S' ? 2 * curY - lastCtrlY : curY;
        const x2 = readNum() + (isRel ? curX : 0);
        const y2 = readNum() + (isRel ? curY : 0);
        const x = readNum() + (isRel ? curX : 0);
        const y = readNum() + (isRel ? curY : 0);
        segments.push({ type: 'C', x1, y1, x2, y2, x, y });
        lastCtrlX = x2;
        lastCtrlY = y2;
        curX = x;
        curY = y;
        subpathHasDrawing = true;
        prevCmd = upper;
      } while (hasMoreNumbers());
    } else if (upper === 'Q') {
      do {
        const qx = readNum() + (isRel ? curX : 0);
        const qy = readNum() + (isRel ? curY : 0);
        const x = readNum() + (isRel ? curX : 0);
        const y = readNum() + (isRel ? curY : 0);
        const x1 = curX + (2 / 3) * (qx - curX);
        const y1 = curY + (2 / 3) * (qy - curY);
        const x2 = x + (2 / 3) * (qx - x);
        const y2 = y + (2 / 3) * (qy - y);
        segments.push({ type: 'C', x1, y1, x2, y2, x, y });
        lastCtrlX = qx;
        lastCtrlY = qy;
        curX = x;
        curY = y;
        subpathHasDrawing = true;
        prevCmd = upper;
      } while (hasMoreNumbers());
    } else if (upper === 'T') {
      do {
        const qx = prevCmd === 'Q' || prevCmd === 'T' ? 2 * curX - lastCtrlX : curX;
        const qy = prevCmd === 'Q' || prevCmd === 'T' ? 2 * curY - lastCtrlY : curY;
        const x = readNum() + (isRel ? curX : 0);
        const y = readNum() + (isRel ? curY : 0);
        const x1 = curX + (2 / 3) * (qx - curX);
        const y1 = curY + (2 / 3) * (qy - curY);
        const x2 = x + (2 / 3) * (qx - x);
        const y2 = y + (2 / 3) * (qy - y);
        segments.push({ type: 'C', x1, y1, x2, y2, x, y });
        lastCtrlX = qx;
        lastCtrlY = qy;
        curX = x;
        curY = y;
        subpathHasDrawing = true;
        prevCmd = upper;
      } while (hasMoreNumbers());
    } else if (upper === 'A') {
      do {
        const rx = readNum();
        const ry = readNum();
        const rot = readNum();
        const largeArc = readNum();
        const sweep = readNum();
        const x = readNum() + (isRel ? curX : 0);
        const y = readNum() + (isRel ? curY : 0);
        const cubics = arcToCubicSegments(curX, curY, rx, ry, rot, largeArc, sweep, x, y);
        segments.push(...cubics);
        curX = x;
        curY = y;
        subpathHasDrawing = true;
        prevCmd = upper;
      } while (hasMoreNumbers());
    } else {
      break;
    }
  }

  if (subpathHasDrawing && !subpathClosed) {
    openSubpaths += 1;
  }

  return { segments, openSubpaths };
}

export function transformSegments(segments: SvgPathSegment[], matrix: Matrix2D): SvgPathSegment[] {
  return segments.map((seg) => {
    if (seg.type === 'Z') return seg;
    if (seg.type === 'M' || seg.type === 'L') {
      const [x, y] = applyMatrix(matrix, seg.x, seg.y);
      return { type: seg.type, x, y };
    }
    const [x1, y1] = applyMatrix(matrix, seg.x1, seg.y1);
    const [x2, y2] = applyMatrix(matrix, seg.x2, seg.y2);
    const [x, y] = applyMatrix(matrix, seg.x, seg.y);
    return { type: 'C', x1, y1, x2, y2, x, y };
  });
}

function formatCoord(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

export function serializeSegments(segments: SvgPathSegment[]): string {
  return segments
    .map((seg) => {
      if (seg.type === 'Z') return 'Z';
      if (seg.type === 'M') return `M ${formatCoord(seg.x)} ${formatCoord(seg.y)}`;
      if (seg.type === 'L') return `L ${formatCoord(seg.x)} ${formatCoord(seg.y)}`;
      return `C ${formatCoord(seg.x1)} ${formatCoord(seg.y1)} ${formatCoord(seg.x2)} ${formatCoord(seg.y2)} ${formatCoord(seg.x)} ${formatCoord(seg.y)}`;
    })
    .join(' ');
}

/**
 * Computes tight bounds for a list of transformed paths by evaluating cubic Bezier
 * curves across dense samples (exact endpoints + 16 interior samples per cubic).
 */
export function computeSegmentsBounds(paths: SvgPathSegment[][]): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const segs of paths) {
    let cx = 0;
    let cy = 0;
    for (const seg of segs) {
      if (seg.type === 'M' || seg.type === 'L') {
        include(seg.x, seg.y);
        cx = seg.x;
        cy = seg.y;
      } else if (seg.type === 'C') {
        include(seg.x, seg.y);
        for (let step = 1; step < 16; step++) {
          const t = step / 16;
          const mt = 1 - t;
          const x =
            mt * mt * mt * cx +
            3 * mt * mt * t * seg.x1 +
            3 * mt * t * t * seg.x2 +
            t * t * t * seg.x;
          const y =
            mt * mt * mt * cy +
            3 * mt * mt * t * seg.y1 +
            3 * mt * t * t * seg.y2 +
            t * t * t * seg.y;
          include(x, y);
        }
        cx = seg.x;
        cy = seg.y;
      }
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  return {
    minX: Math.round(minX * 100) / 100,
    minY: Math.round(minY * 100) / 100,
    maxX: Math.round(maxX * 100) / 100,
    maxY: Math.round(maxY * 100) / 100,
    width: Math.round((maxX - minX) * 100) / 100,
    height: Math.round((maxY - minY) * 100) / 100,
  };
}
