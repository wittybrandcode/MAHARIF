import { parseSubpaths } from '../pathGeometry';

/**
 * Serializes any JSON-compatible JS value into a pure ES3-safe JavaScript literal
 * with ASCII-escaped Unicode (`\uXXXX`) so Adobe Illustrator ExtendScript (ES3)
 * parses Arabic glyph names and characters safely on both Windows and macOS regardless of codepage.
 */
export function serializeToEs3Literal(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  if (typeof value === 'string') {
    let out = '"';
    for (let i = 0; i < value.length; i += 1) {
      const code = value.charCodeAt(i);
      if (code === 0x22) out += '\\"';
      else if (code === 0x5c) out += '\\\\';
      else if (code === 0x0a) out += '\\n';
      else if (code === 0x0d) out += '\\r';
      else if (code === 0x09) out += '\\t';
      else if (code < 0x20 || code > 0x7e) {
        out += '\\u' + code.toString(16).padStart(4, '0');
      } else {
        out += value.charAt(i);
      }
    }
    return out + '"';
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => serializeToEs3Literal(item)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => serializeToEs3Literal(k) + ':' + serializeToEs3Literal(v));
    return '{' + entries.join(',') + '}';
  }
  return 'null';
}

export interface IllustratorBezierPointTuple {
  /** Anchor point [x, y] in font space (Y-up). */
  a: [number, number];
  /** Incoming control handle [x, y] in font space (Y-up). */
  l: [number, number];
  /** Outgoing control handle [x, y] in font space (Y-up). */
  r: [number, number];
}

export interface IllustratorSubpathPayload {
  closed: boolean;
  pts: IllustratorBezierPointTuple[];
}

function r2(n: number): number {
  const v = Math.round(n * 100) / 100;
  return Object.is(v, -0) ? 0 : v;
}

/**
 * Converts Y-up font-space SVG path strings into Adobe Illustrator `PathPoint`
 * anchor + leftDirection + rightDirection tuples (elevating quadratic `Q` to cubic `C`).
 */
export function fontPathsToIllustratorSubpaths(paths: string[]): IllustratorSubpathPayload[] {
  const result: IllustratorSubpathPayload[] = [];

  for (const d of paths) {
    const subpaths = parseSubpaths(d);
    for (const sp of subpaths) {
      if (sp.segments.length === 0) continue;

      const pts: IllustratorBezierPointTuple[] = [
        {
          a: [r2(sp.startX), r2(sp.startY)],
          l: [r2(sp.startX), r2(sp.startY)],
          r: [r2(sp.startX), r2(sp.startY)],
        },
      ];

      let curX = sp.startX;
      let curY = sp.startY;

      for (const seg of sp.segments) {
        const prev = pts[pts.length - 1];
        if (seg.type === 'L') {
          pts.push({
            a: [r2(seg.x), r2(seg.y)],
            l: [r2(seg.x), r2(seg.y)],
            r: [r2(seg.x), r2(seg.y)],
          });
          curX = seg.x;
          curY = seg.y;
        } else if (seg.type === 'Q') {
          // Exact quadratic-to-cubic degree elevation
          const c1x = curX + (2 / 3) * (seg.cx - curX);
          const c1y = curY + (2 / 3) * (seg.cy - curY);
          const c2x = seg.x + (2 / 3) * (seg.cx - seg.x);
          const c2y = seg.y + (2 / 3) * (seg.cy - seg.y);
          prev.r = [r2(c1x), r2(c1y)];
          pts.push({
            a: [r2(seg.x), r2(seg.y)],
            l: [r2(c2x), r2(c2y)],
            r: [r2(seg.x), r2(seg.y)],
          });
          curX = seg.x;
          curY = seg.y;
        } else {
          prev.r = [r2(seg.x1), r2(seg.y1)];
          pts.push({
            a: [r2(seg.x), r2(seg.y)],
            l: [r2(seg.x2), r2(seg.y2)],
            r: [r2(seg.x), r2(seg.y)],
          });
          curX = seg.x;
          curY = seg.y;
        }
      }

      // If closed and last point duplicates first point, merge incoming handle onto first point
      if (sp.closed && pts.length > 2) {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (
          Math.abs(first.a[0] - last.a[0]) < 0.05 &&
          Math.abs(first.a[1] - last.a[1]) < 0.05
        ) {
          first.l = last.l;
          pts.pop();
        }
      }

      if (pts.length >= 2) {
        result.push({ closed: sp.closed, pts });
      }
    }
  }

  return result;
}
