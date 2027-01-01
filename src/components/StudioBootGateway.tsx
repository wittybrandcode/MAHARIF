import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import {
  ACTIVE_BRAND_BOOT_MOTION,
  resolveBootMotionBehavior,
} from '../domain/brandMotionConfig';
import { STUDIO_PREFERENCES_STORAGE_KEY } from '../domain/studioPreferences';
import {
  canEnterWelcomeContainers,
  computeStrokeFormationProgress,
  shouldRenderWelcomeContainers,
  type WelcomeBootStagePhase,
} from '../domain/welcomeBootState';
import { DesktopOnlyGate } from './DesktopOnlyGate';
import { Pixels } from './ui/Pixels';
import { WelcomeBootStage } from './welcome/WelcomeBootStage';

interface StudioAppProps {
  skipBootPreloader?: boolean;
  skipWelcomeOnMount?: boolean;
}

function isAutostartRequested(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  } catch {
    return false;
  }
}

function readBootLocale(): 'ar' | 'en' {
  try {
    const saved = window.localStorage.getItem('maharif-ui-locale');
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    // Ignore storage access failures in restricted frames
  }
  return 'en';
}

function readStoredReduceMotion(): boolean {
  try {
    const raw = window.localStorage.getItem(STUDIO_PREFERENCES_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { general?: { reduceMotion?: unknown } };
    return parsed?.general?.reduceMotion === true;
  } catch {
    return false;
  }
}

function readSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Featherweight entry gateway mounted immediately by `src/main.tsx`.
 * Keeps the critical boot graph to ~6 tiny modules (<1s mount) while loading
 * the full Studio application asynchronously during Stage 01's RTL stroke trace.
 */
export function StudioBootGateway() {
  const mountTimeRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : Date.now(),
  );
  const autostartRef = useRef<boolean>(isAutostartRequested());
  const studioReduceMotionRef = useRef<boolean>(
    typeof window !== 'undefined' ? readStoredReduceMotion() : false,
  );
  const systemReduceMotionRef = useRef<boolean>(readSystemReducedMotion());
  const motionBehavior = resolveBootMotionBehavior({
    prefersReducedMotion: systemReduceMotionRef.current,
    studioReduceMotion: studioReduceMotionRef.current,
    autostart: autostartRef.current,
    spec: ACTIVE_BRAND_BOOT_MOTION,
  });

  const initialStrokeRef = useRef<number>(
    typeof window !== 'undefined'
      ? Math.max(
          0.08,
          Math.min(
            0.55,
            Number(
              (window as Window & { __MAHARIF_BOOT_STROKE__?: number })
                .__MAHARIF_BOOT_STROKE__ ?? 0.08,
            ),
          ),
        )
      : 0.08,
  );

  const loadCompletedAtRef = useRef<number | null>(null);
  const [LoadedApp, setLoadedApp] = useState<ComponentType<StudioAppProps> | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [phase, setPhase] = useState<WelcomeBootStagePhase>(() =>
    autostartRef.current ? 'ready' : 'loading',
  );
  const [strokeProgress, setStrokeProgress] = useState<number>(
    motionBehavior.reducedMotionActive ? 1 : initialStrokeRef.current,
  );

  const locale = typeof window !== 'undefined' ? readBootLocale() : 'en';
  const isStudioLoading = LoadedApp === null;

  useEffect(() => {
    if (typeof document !== 'undefined' && motionBehavior.reducedMotionActive) {
      document.documentElement.dataset.reduceMotion = 'true';
    }
  }, [motionBehavior.reducedMotionActive]);

  // Dynamically load the full Studio bundle immediately after lightweight boot mount
  useEffect(() => {
    let cancelled = false;

    const loadAppWithRetry = async () => {
      try {
        const mod = await import('../App');
        if (!cancelled) {
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          loadCompletedAtRef.current = Math.max(0, now - mountTimeRef.current);
          setLoadedApp(() => mod.default);
        }
      } catch {
        // Retry once after a brief backoff in case the dev server just restarted
        await new Promise((r) => window.setTimeout(r, 900));
        if (cancelled) return;
        try {
          const mod = await import('../App');
          if (!cancelled) {
            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
            loadCompletedAtRef.current = Math.max(0, now - mountTimeRef.current);
            setLoadedApp(() => mod.default);
          }
        } catch {
          if (!cancelled) {
            setLoadError(true);
          }
        }
      }
    };

    void loadAppWithRetry();
    return () => {
      cancelled = true;
    };
  }, []);

  // Instant desktop boot skip when OS/Studio Reduce Motion or ?autostart=1 is enabled
  useEffect(() => {
    if (!isStudioLoading && motionBehavior.skipIntroAnimation && phase !== 'ready') {
      setPhase('ready');
    }
  }, [isStudioLoading, motionBehavior.skipIntroAnimation, phase]);

  // Stage 01 -> Stage 02: drive smooth RTL stroke formation while App loads,
  // then illuminate pure crisp white fill and await the user's click.
  useEffect(() => {
    if (phase !== 'loading' || motionBehavior.skipIntroAnimation) return;

    let rafId = 0;

    const step = () => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsedMs = Math.max(0, now - mountTimeRef.current);
      const nextProgress = computeStrokeFormationProgress({
        elapsedMs,
        isLoadingProjects: isStudioLoading,
        loadCompletedAtMs: loadCompletedAtRef.current,
        initialProgress: initialStrokeRef.current,
        minFormationMs: motionBehavior.effectiveMinDurationMs,
        prefersReducedMotion: motionBehavior.reducedMotionActive,
      });

      setStrokeProgress(nextProgress);

      if (!isStudioLoading && nextProgress >= 1) {
        setPhase(motionBehavior.reducedMotionActive ? 'ready' : 'awaiting-click');
        return;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    isStudioLoading,
    motionBehavior.effectiveMinDurationMs,
    motionBehavior.reducedMotionActive,
    motionBehavior.skipIntroAnimation,
    phase,
  ]);

  const handleEnter = useCallback(() => {
    if (!canEnterWelcomeContainers(phase) || !LoadedApp) return;
    setPhase(motionBehavior.reducedMotionActive ? 'ready' : 'exiting');
  }, [LoadedApp, motionBehavior.reducedMotionActive, phase]);

  // Stage 03: dissolve wordmark stage cleanly over effectiveExitDurationMs while Welcome containers stagger in
  useEffect(() => {
    if (phase !== 'exiting') return;
    const timer = window.setTimeout(() => {
      setPhase('ready');
    }, motionBehavior.effectiveExitDurationMs);
    return () => window.clearTimeout(timer);
  }, [motionBehavior.effectiveExitDurationMs, phase]);

  const showApp = shouldRenderWelcomeContainers(phase) && LoadedApp !== null;

  return (
    <>
      <DesktopOnlyGate />
      {showApp && LoadedApp && (
        <LoadedApp
          skipBootPreloader
          skipWelcomeOnMount={autostartRef.current}
        />
      )}

      {phase !== 'ready' && (
        <>
          {/* Own the live Pixels backdrop until App mounts its own WelcomeScreen */}
          {!showApp && (
            <div
              aria-hidden="true"
              className="fixed inset-0 z-40 bg-surface-canvas overflow-hidden pointer-events-none"
            >
              {!motionBehavior.disableBackdropPixels && (
                <Pixels
                  angle={-90}
                  contrast={1.3}
                  gap={0}
                  glow={0}
                  intensity={0.44}
                  interactive={false}
                  levels={6}
                  scale={1}
                  seed={0}
                  shimmer={0.35}
                  shape="round"
                  size={7}
                  speed={0.55}
                />
              )}
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_28%,rgba(7,9,12,0.72)_100%)]" />
              <svg className="absolute inset-0 w-full h-full opacity-[0.14]">
                <line
                  x1="0"
                  y1="22%"
                  x2="100%"
                  y2="22%"
                  stroke="var(--color-accent-primary)"
                  strokeOpacity="0.22"
                  strokeDasharray="4 8"
                />
                <line
                  x1="0"
                  y1="78%"
                  x2="100%"
                  y2="78%"
                  stroke="var(--color-accent-primary)"
                  strokeOpacity="0.16"
                  strokeDasharray="4 8"
                />
              </svg>
            </div>
          )}

          <WelcomeBootStage
            phase={phase}
            strokeProgress={strokeProgress}
            motionMode={motionBehavior.mode}
            customMotionAssetUrl={motionBehavior.assetUrl}
            reducedMotion={motionBehavior.reducedMotionActive}
            onEnter={handleEnter}
            hasLoadError={loadError}
            onReload={() => window.location.reload()}
            loadingLabel={
              locale === 'ar'
                ? 'جارٍ تحميل استوديو محارف…'
                : 'Loading MAHARIF studio…'
            }
            enterLabel={
              locale === 'ar'
                ? 'الدخول إلى استوديو محارف'
                : 'Enter MAHARIF Studio'
            }
            reloadLabel={
              locale === 'ar'
                ? 'إعادة تحميل استوديو محارف'
                : 'Reload MAHARIF Studio'
            }
          />
        </>
      )}
    </>
  );
}
