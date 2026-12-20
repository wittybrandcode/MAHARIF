import type { NamedVariationInstance, VariationAxis } from './variableTypes';

export type TransitionMode = 'ping_pong' | 'loop';
export type TransitionSpeed = 0.5 | 1 | 2;

export const TRANSITION_SPEEDS: readonly TransitionSpeed[] = [0.5, 1, 2];

/** Base full-cycle duration in milliseconds at 1x speed. */
export const BASE_TRANSITION_CYCLE_MS = 4800;

/**
 * Evaluates a normalized [0, 1] wave position for a monotonic phase value.
 * - `ping_pong`: smooth cosine ease-in-out sweeping 0 -> 1 -> 0
 * - `loop`: smooth linear ramp sweeping 0 -> 1 and wrapping cleanly
 */
export function evaluateTransitionWave(phase: number, mode: TransitionMode): number {
  const wrapped = ((phase % 1) + 1) % 1;
  if (mode === 'loop') {
    return wrapped;
  }
  // Cosine ping-pong: 0 at 0.0, 1 at 0.5, 0 at 1.0 with zero-velocity turnaround
  return 0.5 - 0.5 * Math.cos(wrapped * Math.PI * 2);
}

/**
 * Advances a normalized phase value `[0, 1)` by `deltaMs` at the chosen speed.
 */
export function advanceTransitionPhase(
  currentPhase: number,
  deltaMs: number,
  speed: TransitionSpeed,
  cycleMs = BASE_TRANSITION_CYCLE_MS,
): number {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0 || !Number.isFinite(cycleMs) || cycleMs <= 0) {
    return ((currentPhase % 1) + 1) % 1;
  }
  const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
  const next = currentPhase + (deltaMs * safeSpeed) / cycleMs;
  return ((next % 1) + 1) % 1;
}

/**
 * Projects a normalized wave [0, 1] onto the target axis range, rounded to integer coordinates.
 */
export function interpolateAxisValue(axis: Pick<VariationAxis, 'minValue' | 'maxValue'>, wave: number): number {
  const min = Number.isFinite(axis.minValue) ? axis.minValue : 0;
  const max = Number.isFinite(axis.maxValue) ? axis.maxValue : min;
  const clampedWave = Math.max(0, Math.min(1, Number.isFinite(wave) ? wave : 0));
  return Math.round(min + (max - min) * clampedWave);
}

/**
 * Computes live axis coordinates for all animated axis tags at a given phase.
 * Secondary axes get a subtle phase offset when animating multiple axes together
 * so designers can visually inspect combined weight × contrast transitions.
 */
export function computeAnimatedAxisCoords(
  axes: readonly VariationAxis[],
  animatedTags: readonly string[],
  phase: number,
  mode: TransitionMode,
): Record<string, number> {
  const tagSet = new Set(animatedTags);
  const activeAnimatedAxes = axes.filter((a) => tagSet.has(a.tag));
  const out: Record<string, number> = {};

  activeAnimatedAxes.forEach((axis, idx) => {
    const offset = activeAnimatedAxes.length > 1 ? idx / (activeAnimatedAxes.length * 2) : 0;
    const wave = evaluateTransitionWave(phase + offset, mode);
    out[axis.tag] = interpolateAxisValue(axis, wave);
  });

  return out;
}

/**
 * Converts a live coordinate record to its initial normalized phase `[0, 0.5]`
 * for a primary axis so pressing Play starts smoothly from the slider's position.
 */
export function deriveInitialPhaseFromAxis(
  axis: Pick<VariationAxis, 'minValue' | 'maxValue' | 'defaultValue'> | undefined,
  currentValue: number | undefined,
  mode: TransitionMode,
): number {
  if (!axis) return 0;
  const span = axis.maxValue - axis.minValue;
  if (!Number.isFinite(span) || span <= 0) return 0;
  const val = Number.isFinite(currentValue) ? (currentValue as number) : axis.defaultValue;
  const t = Math.max(0, Math.min(1, (val - axis.minValue) / span));
  if (mode === 'loop') {
    return t;
  }
  // Inverse of 0.5 - 0.5 * cos(2*pi*phase) on [0, 0.5]
  return Math.acos(Math.max(-1, Math.min(1, 1 - 2 * t))) / (Math.PI * 2);
}

/**
 * Finds the closest named variation instance in normalized multi-axis space.
 */
export function findNearestNamedInstance(
  axes: readonly VariationAxis[],
  instances: readonly NamedVariationInstance[],
  coords: Record<string, number>,
): NamedVariationInstance | null {
  if (axes.length === 0 || instances.length === 0) return null;

  let best: NamedVariationInstance | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const inst of instances) {
    let distSq = 0;
    for (const axis of axes) {
      const span = axis.maxValue - axis.minValue;
      if (!Number.isFinite(span) || span <= 0) continue;
      const cur = Number.isFinite(coords[axis.tag]) ? coords[axis.tag] : axis.defaultValue;
      const target = Number.isFinite(inst.coordinates[axis.tag])
        ? inst.coordinates[axis.tag]
        : axis.defaultValue;
      const norm = (cur - target) / span;
      distSq += norm * norm;
    }
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = inst;
    }
  }

  return best;
}

/**
 * Builds an OpenType `font-variation-settings` CSS string from axis order + coordinates.
 */
export function formatVariationSettingsCss(
  axes: readonly Pick<VariationAxis, 'tag'>[],
  coords: Record<string, number>,
  fallbackTag = 'wght',
): string {
  const tags = axes.length > 0 ? axes.map((a) => a.tag) : [fallbackTag];
  return tags.map((tag) => `"${tag}" ${Math.round(coords[tag] ?? 0)}`).join(', ');
}
