export type WelcomeBootStagePhase =
  | 'loading'
  | 'awaiting-click'
  | 'exiting'
  | 'ready';

export interface StrokeFormationInput {
  elapsedMs: number;
  isLoadingProjects: boolean;
  loadCompletedAtMs: number | null;
  initialProgress?: number;
  minFormationMs?: number;
  finishTailMs?: number;
  prefersReducedMotion?: boolean;
}

export interface WordmarkClipRect {
  x: number;
  width: number;
}

const DEFAULT_MIN_FORMATION_MS = 1450;
const DEFAULT_FINISH_TAIL_MS = 320;
const VIEWBOX_WIDTH = 420;
const DEFAULT_WORD_BOUNDS = { left: 36, right: 384 };

export function getInitialBootStagePhase(
  isLoadingProjects: boolean,
): WelcomeBootStagePhase {
  return isLoadingProjects ? 'loading' : 'ready';
}

export function canEnterWelcomeContainers(
  phase: WelcomeBootStagePhase,
): boolean {
  return phase === 'awaiting-click';
}

export function shouldRenderWelcomeContainers(
  phase: WelcomeBootStagePhase,
): boolean {
  return phase === 'exiting' || phase === 'ready';
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 2.4);
}

/**
 * Computes normalized [0..1] right-to-left stroke formation progress for the
 * `محارف` boot wordmark:
 * - While loading, asymptotically advances from `initialProgress` up to 0.88.
 * - Once loading finishes, smoothly traces through to 1.0 over at least
 *   `minFormationMs` (or a crisp `finishTailMs` tail if loading exceeded it).
 */
export function computeStrokeFormationProgress({
  elapsedMs,
  isLoadingProjects,
  loadCompletedAtMs,
  initialProgress = 0.06,
  minFormationMs = DEFAULT_MIN_FORMATION_MS,
  finishTailMs = DEFAULT_FINISH_TAIL_MS,
  prefersReducedMotion = false,
}: StrokeFormationInput): number {
  const safeElapsed = Math.max(0, elapsedMs);
  const startP = clamp01(Math.min(0.65, initialProgress));

  if (prefersReducedMotion) {
    return isLoadingProjects ? 0.5 : 1;
  }

  // Smooth right-to-left asymptotic progression while still loading
  const asymptoticCap = 0.88;
  const asymptoticProgress =
    startP + (asymptoticCap - startP) * (1 - Math.exp(-safeElapsed / 900));

  if (isLoadingProjects || loadCompletedAtMs === null) {
    return clamp01(asymptoticProgress);
  }

  // Ensure the full word stroke has enough beat to visibly trace from م to ف
  const targetFinishMs = Math.max(
    minFormationMs,
    loadCompletedAtMs + finishTailMs,
  );

  if (safeElapsed >= targetFinishMs) {
    return 1;
  }

  // If load finished before minFormationMs, trace smoothly from startP to 1 across [0..targetFinishMs]
  if (loadCompletedAtMs < minFormationMs - finishTailMs) {
    return clamp01(startP + (1 - startP) * easeOutCubic(safeElapsed / targetFinishMs));
  }

  // Otherwise smoothly bridge from the asymptotic value at loadCompletedAtMs to 1
  const startAtComplete = clamp01(
    startP + (asymptoticCap - startP) * (1 - Math.exp(-Math.max(0, loadCompletedAtMs) / 900)),
  );
  const tailRatio = clamp01(
    (safeElapsed - loadCompletedAtMs) / Math.max(1, targetFinishMs - loadCompletedAtMs),
  );
  return clamp01(startAtComplete + (1 - startAtComplete) * easeOutCubic(tailRatio));
}

/**
 * Computes an RTL SVG clip rectangle (anchored on the right edge of the Arabic
 * wordmark so `م → ح → ا → ر → ف` reveals naturally from right to left).
 */
export function computeRtlWordmarkRevealClip(
  progress: number,
  bounds: { left: number; right: number } = DEFAULT_WORD_BOUNDS,
): WordmarkClipRect {
  const p = clamp01(progress);
  if (p >= 1) {
    return { x: 0, width: VIEWBOX_WIDTH };
  }
  if (p <= 0) {
    return { x: bounds.right, width: 0 };
  }
  const span = Math.max(0, bounds.right - bounds.left);
  const width = Number((span * p).toFixed(2));
  const x = Number((bounds.right - width).toFixed(2));
  return { x, width };
}
