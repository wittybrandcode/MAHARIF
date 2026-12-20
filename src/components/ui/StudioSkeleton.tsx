import { useEffect, useState } from 'react';
import { shouldRevealDeferredLoader } from './studioFeedbackMath';

export interface StudioSkeletonProps {
  className?: string;
  testId?: string;
}

/**
 * Base sharp 0px skeleton bone with RTL-aware low-contrast charcoal shimmer.
 */
export function StudioSkeleton({ className = '', testId }: StudioSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      className={`studio-shimmer rounded-none ${className}`}
    />
  );
}

function useDeferredReveal(delayMs: number): boolean {
  const [visible, setVisible] = useState(() => shouldRevealDeferredLoader(0, delayMs));

  useEffect(() => {
    if (shouldRevealDeferredLoader(0, delayMs)) {
      setVisible(true);
      return;
    }
    setVisible(false);
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  return visible;
}

export type StudioViewSkeletonVariant =
  | 'projects'
  | 'inventory'
  | 'workspace'
  | 'bridge'
  | 'metrics'
  | 'kerning'
  | 'preview'
  | 'shaping'
  | 'build'
  | 'validation'
  | 'settings'
  | 'micro'
  | 'qa';

export interface StudioViewSkeletonProps {
  variant?: StudioViewSkeletonVariant;
  /** Accessible status label announced politely while the view loads. */
  label?: string;
  /** Delay (ms) before revealing the skeleton to eliminate flicker on fast loads. */
  delayMs?: number;
  className?: string;
}

/**
 * Zero-layout-shift view skeleton mirroring each MAHARIF studio section's real layout.
 */
export function StudioViewSkeleton({
  variant = 'inventory',
  label = 'Loading…',
  delayMs = 120,
  className = '',
}: StudioViewSkeletonProps) {
  const visible = useDeferredReveal(delayMs);

  if (!visible) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className={`flex-1 min-h-0 bg-[var(--surface-base)] ${className}`}
      />
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid={`studio-skeleton-${variant}`}
      className={`flex-1 min-h-0 flex flex-col bg-[var(--surface-base)] overflow-hidden select-none ${className}`}
    >
      <span className="sr-only">{label}</span>

      {variant === 'workspace' ? (
        <>
          <div className="h-[36px] shrink-0 px-3 border-b border-white/[0.06] flex items-center justify-between gap-3 bg-[var(--surface-panel)]">
            <div className="flex items-center gap-2">
              <StudioSkeleton className="h-5 w-16" />
              <StudioSkeleton className="h-5 w-28" />
              <StudioSkeleton className="h-5 w-20" />
            </div>
            <div className="flex items-center gap-2">
              <StudioSkeleton className="h-5 w-14" />
              <StudioSkeleton className="h-5 w-14" />
            </div>
          </div>
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <div className="w-[44px] shrink-0 border-e border-white/[0.06] p-2 flex flex-col gap-2 bg-[var(--surface-panel)]">
              {Array.from({ length: 8 }).map((_, idx) => (
                <StudioSkeleton key={idx} className="w-7 h-7" />
              ))}
            </div>
            <div className="flex-1 min-w-0 bg-[var(--surface-canvas)] p-8 flex flex-col items-center justify-center relative">
              <StudioSkeleton className="w-56 h-72" />
              <div className="absolute inset-x-10 bottom-1/3 h-px bg-white/[0.06]" />
            </div>
            <div className="hidden lg:flex w-[264px] shrink-0 border-s border-white/[0.06] p-3.5 flex-col gap-3 bg-[var(--surface-panel)]">
              <StudioSkeleton className="h-6 w-full" />
              <StudioSkeleton className="h-16 w-full" />
              <div className="grid grid-cols-3 gap-2">
                <StudioSkeleton className="h-10" />
                <StudioSkeleton className="h-10" />
                <StudioSkeleton className="h-10" />
              </div>
              <StudioSkeleton className="h-24 w-full" />
              <StudioSkeleton className="h-8 w-full" />
            </div>
          </div>
        </>
      ) : variant === 'metrics' || variant === 'kerning' ? (
        <div className="flex-1 min-h-0 p-4 space-y-4 overflow-hidden">
          <div className="flex items-center justify-between gap-3">
            <StudioSkeleton className="h-7 w-56" />
            <div className="flex items-center gap-2">
              <StudioSkeleton className="h-7 w-20" />
              <StudioSkeleton className="h-7 w-24" />
            </div>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_1fr] gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {Array.from({ length: 12 }).map((_, idx) => (
                <StudioSkeleton key={idx} className="h-14" />
              ))}
            </div>
            <StudioSkeleton className="h-[300px] w-full" />
          </div>
          <StudioSkeleton className="h-16 w-full" />
        </div>
      ) : variant === 'preview' || variant === 'shaping' || variant === 'micro' || variant === 'qa' ? (
        <div className="flex-1 min-h-0 p-4 space-y-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StudioSkeleton className="h-7 w-24" />
              <StudioSkeleton className="h-7 w-24" />
              <StudioSkeleton className="h-7 w-24" />
            </div>
            <StudioSkeleton className="h-7 w-40" />
          </div>
          <StudioSkeleton className="h-12 w-full" />
          <StudioSkeleton className="h-56 w-full" />
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
            {Array.from({ length: 8 }).map((_, idx) => (
              <StudioSkeleton key={idx} className="h-14" />
            ))}
          </div>
        </div>
      ) : variant === 'projects' || variant === 'build' || variant === 'validation' || variant === 'settings' || variant === 'bridge' ? (
        <div className="flex-1 min-h-0 p-5 space-y-4 overflow-hidden max-w-6xl w-full mx-auto">
          <div className="flex items-center justify-between gap-3">
            <StudioSkeleton className="h-7 w-48" />
            <StudioSkeleton className="h-8 w-28" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <StudioSkeleton key={idx} className="h-32" />
            ))}
          </div>
        </div>
      ) : (
        /* inventory default */
        <>
          <div className="h-[44px] shrink-0 px-3 border-b border-white/[0.06] flex items-center justify-between gap-3 bg-[var(--surface-panel)]">
            <div className="flex items-center gap-2">
              <StudioSkeleton className="h-6 w-32" />
              <StudioSkeleton className="h-6 w-48" />
            </div>
            <div className="flex items-center gap-2">
              <StudioSkeleton className="h-6 w-24" />
              <StudioSkeleton className="h-6 w-24" />
            </div>
          </div>
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <div className="flex-1 min-w-0 p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5 content-start overflow-hidden">
              {Array.from({ length: 15 }).map((_, idx) => (
                <StudioSkeleton key={idx} className="h-[116px]" />
              ))}
            </div>
            <div className="hidden lg:flex w-[276px] shrink-0 border-s border-white/[0.06] p-4 flex-col gap-3 bg-[var(--surface-panel)]">
              <StudioSkeleton className="h-5 w-32" />
              <StudioSkeleton className="h-8 w-full" />
              <StudioSkeleton className="h-36 w-full" />
              <StudioSkeleton className="h-20 w-full" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export interface StudioModalLoadingFallbackProps {
  label?: string;
  delayMs?: number;
}

/**
 * Quiet deferred modal frame skeleton used as Suspense fallback for lazy modals.
 * Avoids visual flash when chunks resolve within `delayMs`.
 */
export function StudioModalLoadingFallback({
  label = 'Loading dialog…',
  delayMs = 120,
}: StudioModalLoadingFallbackProps) {
  const visible = useDeferredReveal(delayMs);
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="studio-modal-skeleton"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4 studio-backdrop-enter"
    >
      <span className="sr-only">{label}</span>
      <div className="w-full max-w-[520px] rounded-none border border-white/[0.09] bg-[var(--surface-panel)] studio-modal-enter overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06] bg-surface-input flex items-center justify-between gap-3">
          <StudioSkeleton className="h-4 w-44" />
          <StudioSkeleton className="h-5 w-5" />
        </div>
        <div className="p-5 space-y-3">
          <StudioSkeleton className="h-10 w-full" />
          <StudioSkeleton className="h-24 w-full" />
          <div className="flex items-center justify-end gap-2 pt-2">
            <StudioSkeleton className="h-8 w-20" />
            <StudioSkeleton className="h-8 w-24" />
          </div>
        </div>
      </div>
    </div>
  );
}
