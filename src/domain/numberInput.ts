export interface NumericStepOptions {
  currentValue: string | number;
  direction: 1 | -1;
  step?: number;
  min?: number;
  max?: number;
  coarse?: boolean;
  fine?: boolean;
}

export interface NumericScrubOptions {
  startValue: number;
  deltaPx: number;
  pixelsPerStep?: number;
  step?: number;
  min?: number;
  max?: number;
  coarse?: boolean;
  fine?: boolean;
  decimals?: number;
}

function getDecimalPlaces(num: number): number {
  if (!Number.isFinite(num)) return 0;
  const str = String(num);
  const expIdx = str.indexOf('e-');
  if (expIdx !== -1) {
    const exp = Number(str.slice(expIdx + 2));
    const mantissa = str.slice(0, expIdx);
    const dot = mantissa.indexOf('.');
    const mantissaDecimals = dot === -1 ? 0 : mantissa.length - dot - 1;
    return exp + mantissaDecimals;
  }
  const dot = str.indexOf('.');
  return dot === -1 ? 0 : str.length - dot - 1;
}

export function clampNumericValue(value: number, min?: number, max?: number): number {
  let next = value;
  if (typeof min === 'number' && Number.isFinite(min)) {
    next = Math.max(min, next);
  }
  if (typeof max === 'number' && Number.isFinite(max)) {
    next = Math.min(max, next);
  }
  return next;
}

function parseInputNumber(currentValue: string | number): number {
  if (typeof currentValue === 'number') return currentValue;
  if (currentValue.trim() === '') return Number.NaN;
  return Number(currentValue);
}

export function stepNumericValue({
  currentValue,
  direction,
  step = 1,
  min,
  max,
  coarse = false,
  fine = false,
}: NumericStepOptions): number {
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  const parsed = parseInputNumber(currentValue);
  const base = Number.isFinite(parsed)
    ? parsed
    : typeof min === 'number' && Number.isFinite(min)
      ? min
      : 0;

  const multiplier = coarse ? 10 : fine ? 0.1 : 1;
  const delta = safeStep * multiplier * direction;
  const extraFineDecimal = fine ? 1 : 0;
  const decimals = Math.max(
    getDecimalPlaces(base),
    getDecimalPlaces(safeStep) + extraFineDecimal,
  );
  const factor = Math.pow(10, Math.min(6, decimals));
  const rounded = Math.round((base + delta) * factor) / factor;

  return clampNumericValue(rounded, min, max);
}

export function scrubNumericValue({
  startValue,
  deltaPx,
  pixelsPerStep = 3,
  step = 1,
  min,
  max,
  coarse = false,
  fine = false,
  decimals,
}: NumericScrubOptions): number {
  const safeStart = Number.isFinite(startValue) ? startValue : 0;
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  const safePps = Number.isFinite(pixelsPerStep) && pixelsPerStep > 0 ? pixelsPerStep : 3;
  const multiplier = coarse ? 10 : fine ? 0.1 : 1;
  const steps = Math.trunc(deltaPx / safePps);
  const rawNext = safeStart + steps * safeStep * multiplier;
  const resolvedDecimals =
    typeof decimals === 'number' && Number.isFinite(decimals)
      ? Math.max(0, Math.min(6, decimals))
      : Math.min(6, Math.max(getDecimalPlaces(safeStart), getDecimalPlaces(safeStep) + (fine ? 1 : 0)));
  const factor = Math.pow(10, resolvedDecimals);
  const rounded = Math.round(rawNext * factor) / factor;

  return clampNumericValue(rounded, min, max);
}

export function getWheelStepDirection(deltaY: number): 1 | -1 | 0 {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  return deltaY < 0 ? 1 : -1;
}

export function canStepNumericValue(
  currentValue: string | number,
  direction: 1 | -1,
  min?: number,
  max?: number,
): boolean {
  const parsed = parseInputNumber(currentValue);
  if (!Number.isFinite(parsed)) return true;
  if (direction === 1 && typeof max === 'number' && Number.isFinite(max)) {
    return parsed < max;
  }
  if (direction === -1 && typeof min === 'number' && Number.isFinite(min)) {
    return parsed > min;
  }
  return true;
}
