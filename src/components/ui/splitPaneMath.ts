export type SplitDirection = 'horizontal' | 'vertical';
export type SplitPrimarySide = 'start' | 'end';
export type SplitTextDir = 'ltr' | 'rtl';

export function clampSplitSize(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  const safeMin = Math.min(min, max);
  const safeMax = Math.max(min, max);
  return Math.max(safeMin, Math.min(safeMax, Math.round(value)));
}

export function computeSignedSplitDelta(
  deltaPx: number,
  direction: SplitDirection,
  primarySide: SplitPrimarySide,
  dir: SplitTextDir,
): number {
  const sideSign = primarySide === 'end' ? -1 : 1;
  if (direction === 'horizontal') {
    const rtlFactor = dir === 'rtl' ? -1 : 1;
    return deltaPx * sideSign * rtlFactor;
  }
  return deltaPx * sideSign;
}

export interface PointerSplitInput {
  startSize: number;
  deltaPx: number;
  direction: SplitDirection;
  primarySide: SplitPrimarySide;
  dir: SplitTextDir;
  min: number;
  max: number;
  collapsible?: boolean;
  collapseThresholdPx?: number;
}

export function computePointerSplitSize(input: PointerSplitInput): {
  size: number;
  shouldCollapse: boolean;
} {
  const signedDelta = computeSignedSplitDelta(
    input.deltaPx,
    input.direction,
    input.primarySide,
    input.dir,
  );
  const rawNext = input.startSize + signedDelta;
  const threshold = input.collapseThresholdPx ?? 48;
  const shouldCollapse = Boolean(input.collapsible && rawNext <= input.min - threshold);
  return {
    size: clampSplitSize(rawNext, input.min, input.max),
    shouldCollapse,
  };
}

export function computeKeyboardSplitDelta(
  key: string,
  shiftKey: boolean,
  direction: SplitDirection,
  primarySide: SplitPrimarySide,
  dir: SplitTextDir,
): number {
  const magnitude = shiftKey ? 32 : 8;
  let axisDelta = 0;
  if (direction === 'horizontal') {
    if (key === 'ArrowLeft') axisDelta = -magnitude;
    else if (key === 'ArrowRight') axisDelta = magnitude;
  } else {
    if (key === 'ArrowUp') axisDelta = -magnitude;
    else if (key === 'ArrowDown') axisDelta = magnitude;
  }
  if (axisDelta === 0) return 0;
  return computeSignedSplitDelta(axisDelta, direction, primarySide, dir);
}
