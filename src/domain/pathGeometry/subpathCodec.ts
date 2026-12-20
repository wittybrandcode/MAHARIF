import type { BoundingBox } from '../types';

export type WindingDirection = 'CCW' | 'CW' | 'degenerate';
export type ContourRole = 'outer' | 'counter' | 'open';

export type PathSegment =
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; cx: number; cy: number; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

export interface ParsedSubpath {
  startX: number;
  startY: number;
  segments: PathSegment[];
  closed: boolean;
}

export interface ContourWindingInfo {
  pathIndex: number;
  subpathIndex: number;
  contourIndex: number;
  isClosed: boolean;
  signedArea: number;
  direction: WindingDirection;
  nestingDepth: number;
  role: ContourRole;
  expectedDirection: 'CCW' | 'CW' | null;
  hasWindingConflict: boolean;
  overlapsOtherContour: boolean;
  hasSelfIntersection: boolean;
  bounds: BoundingBox | null;
}

export interface GlyphWindingReport {
  contours: ContourWindingInfo[];
  closedCount: number;
  openCount: number;
  outerCount: number;
  counterCount: number;
  conflictCount: number;
  overlappingContourCount: number;
  selfIntersectingCount: number;
  hasWindingIssues: boolean;
  hasOverlapOrSelfIntersection: boolean;
  issueMessage: string | null;
}

export interface PreparedFontExportPaths {
  normalizedPathData: string[];
  report: GlyphWindingReport;
  fixedWindingCount: number;
  closedOpenCount: number;
  droppedDegenerateCount: number;
}

const TOKEN_REGEX = /([a-zA-Z])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;
export const CURVE_STEPS = 24;
export const CLOSE_EPSILON = 1e-3;
export const AREA_EPSILON = 1e-2;

function fmt(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Parses an SVG path `d` string supporting M/m, L/l, H/h, V/v, Q/q, T/t, C/c, S/s, and Z/z
 * into normalized absolute subpaths with L, Q, and C segments.
 */
export function parseSubpaths(d: string): ParsedSubpath[] {
  const tokens: string[] = [];
  let match: RegExpExecArray | null;
  TOKEN_REGEX.lastIndex = 0;
  while ((match = TOKEN_REGEX.exec(d)) !== null) {
    tokens.push(match[0]);
  }
  if (tokens.length === 0) return [];

  const subpaths: ParsedSubpath[] = [];
  let current: ParsedSubpath | null = null;
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let lastCmd = '';
  let lastQuadCtrl: { x: number; y: number } | null = null;
  let lastCubicCtrl: { x: number; y: number } | null = null;

  const isCommand = (tok: string | undefined) =>
    Boolean(tok && /^[a-zA-Z]$/.test(tok));

  const readNum = (idx: { i: number }): number => {
    const val = Number(tokens[idx.i]);
    idx.i += 1;
    return Number.isFinite(val) ? val : 0;
  };

  const createSubpath = (x: number, y: number): ParsedSubpath => {
    const sp: ParsedSubpath = { startX: x, startY: y, segments: [], closed: false };
    subpaths.push(sp);
    return sp;
  };

  const idx = { i: 0 };
  while (idx.i < tokens.length) {
    let cmd = tokens[idx.i];
    if (isCommand(cmd)) {
      idx.i += 1;
    } else {
      cmd = lastCmd;
      if (!cmd) {
        idx.i += 1;
        continue;
      }
    }

    const upper = cmd.toUpperCase();
    const isRel = cmd !== upper;

    if (upper === 'M') {
      let firstPair = true;
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const nx = readNum(idx) + (isRel ? curX : 0);
        const ny = readNum(idx) + (isRel ? curY : 0);
        if (firstPair) {
          startX = nx;
          startY = ny;
          curX = nx;
          curY = ny;
          current = createSubpath(nx, ny);
          firstPair = false;
        } else {
          if (!current) current = createSubpath(curX, curY);
          current.segments.push({ type: 'L', x: nx, y: ny });
          curX = nx;
          curY = ny;
        }
        lastQuadCtrl = null;
        lastCubicCtrl = null;
      }
      lastCmd = isRel ? 'l' : 'L';
      continue;
    }

    if (upper === 'Z') {
      if (current) {
        current.closed = true;
      }
      curX = startX;
      curY = startY;
      lastQuadCtrl = null;
      lastCubicCtrl = null;
      lastCmd = upper;
      continue;
    }

    if (!current) {
      current = createSubpath(curX, curY);
    }

    if (upper === 'L') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const nx = readNum(idx) + (isRel ? curX : 0);
        const ny = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'L', x: nx, y: ny });
        curX = nx;
        curY = ny;
      }
      lastQuadCtrl = null;
      lastCubicCtrl = null;
    } else if (upper === 'H') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const nx = readNum(idx) + (isRel ? curX : 0);
        current.segments.push({ type: 'L', x: nx, y: curY });
        curX = nx;
      }
      lastQuadCtrl = null;
      lastCubicCtrl = null;
    } else if (upper === 'V') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const ny = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'L', x: curX, y: ny });
        curY = ny;
      }
      lastQuadCtrl = null;
      lastCubicCtrl = null;
    } else if (upper === 'Q') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const cx: number = readNum(idx) + (isRel ? curX : 0);
        const cy: number = readNum(idx) + (isRel ? curY : 0);
        const x: number = readNum(idx) + (isRel ? curX : 0);
        const y: number = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'Q', cx, cy, x, y });
        lastQuadCtrl = { x: cx, y: cy };
        lastCubicCtrl = null;
        curX = x;
        curY = y;
      }
    } else if (upper === 'T') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const cx: number = lastQuadCtrl ? 2 * curX - lastQuadCtrl.x : curX;
        const cy: number = lastQuadCtrl ? 2 * curY - lastQuadCtrl.y : curY;
        const x: number = readNum(idx) + (isRel ? curX : 0);
        const y: number = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'Q', cx, cy, x, y });
        lastQuadCtrl = { x: cx, y: cy };
        lastCubicCtrl = null;
        curX = x;
        curY = y;
      }
    } else if (upper === 'C') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const x1: number = readNum(idx) + (isRel ? curX : 0);
        const y1: number = readNum(idx) + (isRel ? curY : 0);
        const x2: number = readNum(idx) + (isRel ? curX : 0);
        const y2: number = readNum(idx) + (isRel ? curY : 0);
        const x: number = readNum(idx) + (isRel ? curX : 0);
        const y: number = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'C', x1, y1, x2, y2, x, y });
        lastCubicCtrl = { x: x2, y: y2 };
        lastQuadCtrl = null;
        curX = x;
        curY = y;
      }
    } else if (upper === 'S') {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        const x1: number = lastCubicCtrl ? 2 * curX - lastCubicCtrl.x : curX;
        const y1: number = lastCubicCtrl ? 2 * curY - lastCubicCtrl.y : curY;
        const x2: number = readNum(idx) + (isRel ? curX : 0);
        const y2: number = readNum(idx) + (isRel ? curY : 0);
        const x: number = readNum(idx) + (isRel ? curX : 0);
        const y: number = readNum(idx) + (isRel ? curY : 0);
        current.segments.push({ type: 'C', x1, y1, x2, y2, x, y });
        lastCubicCtrl = { x: x2, y: y2 };
        lastQuadCtrl = null;
        curX = x;
        curY = y;
      }
    } else {
      while (idx.i < tokens.length && !isCommand(tokens[idx.i])) {
        idx.i += 1;
      }
    }

    lastCmd = cmd;
  }

  return subpaths;
}

export function serializeSubpaths(subpaths: ParsedSubpath[]): string {
  return subpaths
    .map((sp) => {
      const parts: string[] = [`M ${fmt(sp.startX)} ${fmt(sp.startY)}`];
      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          parts.push(`L ${fmt(seg.x)} ${fmt(seg.y)}`);
        } else if (seg.type === 'Q') {
          parts.push(`Q ${fmt(seg.cx)} ${fmt(seg.cy)} ${fmt(seg.x)} ${fmt(seg.y)}`);
        } else {
          parts.push(
            `C ${fmt(seg.x1)} ${fmt(seg.y1)} ${fmt(seg.x2)} ${fmt(seg.y2)} ${fmt(seg.x)} ${fmt(seg.y)}`,
          );
        }
      }
      if (sp.closed) {
        parts.push('Z');
      }
      return parts.join(' ');
    })
    .join(' ');
}
