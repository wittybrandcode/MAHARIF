/**
 * Pluggable Brand Motion Configuration for MAHARIF's Boot Gateway & Welcome Stage.
 *
 * Chapter 5.3 drop-in contract:
 * - Default mode is `'builtin-outline'` (zero-dependency SVG RTL stroke trace).
 * - When the final custom Outline Motion asset is delivered (Animated SVG, Lottie `.json/.lottie`,
 *   or Rive `.riv`), update `ACTIVE_BRAND_BOOT_MOTION` here to switch the boot stage cleanly
 *   without refactoring boot timing, recovery states, or `prefers-reduced-motion` handling.
 */

export type BrandBootMotionMode = 'builtin-outline' | 'custom-svg' | 'lottie' | 'rive';

export interface BrandBootMotionSpec {
  readonly mode: BrandBootMotionMode;
  readonly assetUrl?: string;
  readonly minDurationMs: number;
  readonly exitDurationMs: number;
  readonly respectReducedMotion: boolean;
}

export interface BootMotionBehaviorInput {
  prefersReducedMotion: boolean;
  studioReduceMotion: boolean;
  autostart: boolean;
  spec?: BrandBootMotionSpec;
}

export interface ResolvedBootMotionBehavior {
  mode: BrandBootMotionMode;
  assetUrl?: string;
  reducedMotionActive: boolean;
  skipIntroAnimation: boolean;
  disableBackdropPixels: boolean;
  effectiveMinDurationMs: number;
  effectiveExitDurationMs: number;
}

const MIN_BOOT_DURATION_MS = 600;
const MAX_BOOT_DURATION_MS = 2400;
const MAX_EXIT_DURATION_MS = 800;

export const ACTIVE_BRAND_BOOT_MOTION: BrandBootMotionSpec = {
  mode: 'builtin-outline',
  minDurationMs: 1450,
  exitDurationMs: 420,
  respectReducedMotion: true,
};

function clampDuration(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Resolves effective boot stage motion parameters from OS accessibility preference,
 * in-app Studio Reduce Motion preference, `?autostart=1`, and the active brand motion spec.
 */
export function resolveBootMotionBehavior({
  prefersReducedMotion,
  studioReduceMotion,
  autostart,
  spec = ACTIVE_BRAND_BOOT_MOTION,
}: BootMotionBehaviorInput): ResolvedBootMotionBehavior {
  const reducedMotionActive =
    spec.respectReducedMotion && (prefersReducedMotion || studioReduceMotion);
  const skipIntroAnimation = autostart || reducedMotionActive;
  const normalizedAssetUrl =
    typeof spec.assetUrl === 'string' && spec.assetUrl.trim().length > 0
      ? spec.assetUrl.trim()
      : undefined;

  // Fall back safely to builtin-outline if an external motion mode lacks a configured asset URL
  const effectiveMode: BrandBootMotionMode =
    spec.mode !== 'builtin-outline' && !normalizedAssetUrl
      ? 'builtin-outline'
      : spec.mode;

  if (skipIntroAnimation) {
    return {
      mode: effectiveMode,
      assetUrl: normalizedAssetUrl,
      reducedMotionActive,
      skipIntroAnimation: true,
      disableBackdropPixels: true,
      effectiveMinDurationMs: 0,
      effectiveExitDurationMs: 0,
    };
  }

  return {
    mode: effectiveMode,
    assetUrl: normalizedAssetUrl,
    reducedMotionActive: false,
    skipIntroAnimation: false,
    disableBackdropPixels: false,
    effectiveMinDurationMs: clampDuration(
      spec.minDurationMs,
      MIN_BOOT_DURATION_MS,
      MAX_BOOT_DURATION_MS,
      ACTIVE_BRAND_BOOT_MOTION.minDurationMs,
    ),
    effectiveExitDurationMs: clampDuration(
      spec.exitDurationMs,
      120,
      MAX_EXIT_DURATION_MS,
      ACTIVE_BRAND_BOOT_MOTION.exitDurationMs,
    ),
  };
}
