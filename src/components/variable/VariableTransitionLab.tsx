import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowsLeftRight, Pause, Play, Repeat } from '@phosphor-icons/react';
import {
  advanceTransitionPhase,
  computeAnimatedAxisCoords,
  deriveInitialPhaseFromAxis,
  findNearestNamedInstance,
  TRANSITION_SPEEDS,
  type TransitionMode,
  type TransitionSpeed,
} from '../../domain/variable/variableTransitionMath';
import type { NamedVariationInstance, VariationAxis } from '../../domain/variable/variableTypes';
import { useUiLocale } from '../../i18n/uiLocale';

interface VariableTransitionLabProps {
  axes: readonly VariationAxis[];
  instances: readonly NamedVariationInstance[];
  liveCoords: Record<string, number>;
  isPlaying: boolean;
  onSetPlaying: (playing: boolean) => void;
  onEnsureVariableMode: () => void;
  onChangeLiveCoords: (coordsPatch: Record<string, number>) => void;
}

export function VariableTransitionLab({
  axes,
  instances,
  liveCoords,
  isPlaying,
  onSetPlaying,
  onEnsureVariableMode,
  onChangeLiveCoords,
}: VariableTransitionLabProps) {
  const { locale, tr } = useUiLocale();
  const [mode, setMode] = useState<TransitionMode>('ping_pong');
  const [speed, setSpeed] = useState<TransitionSpeed>(1);
  const [selectedTags, setSelectedTags] = useState<string[]>(() => axes.map((a) => a.tag));
  const [reducedMotion, setReducedMotion] = useState(false);

  const phaseRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChangeLiveCoords);
  onChangeRef.current = onChangeLiveCoords;

  // Keep selectedTags synced when axes change (e.g. toggling CNTR)
  const axisTagsKey = axes.map((a) => a.tag).join('|');
  useEffect(() => {
    const valid = axes.map((a) => a.tag);
    setSelectedTags((prev) => {
      const kept = prev.filter((t) => valid.includes(t));
      if (kept.length > 0) return kept;
      return valid;
    });
  }, [axisTagsKey, axes]);

  // Respect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) {
        onSetPlaying(false);
      }
    };
    apply();
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, [onSetPlaying]);

  // Drive smooth ~30fps axis transitions while playing
  useEffect(() => {
    if (!isPlaying || axes.length === 0 || selectedTags.length === 0 || reducedMotion) {
      lastFrameRef.current = null;
      return;
    }

    const primaryAxis = axes.find((a) => selectedTags.includes(a.tag)) ?? axes[0];
    phaseRef.current = deriveInitialPhaseFromAxis(
      primaryAxis,
      liveCoords[primaryAxis.tag],
      mode,
    );
    lastFrameRef.current = performance.now();
    let lastEmit = 0;
    let rafId = 0;

    const tick = (now: number) => {
      const prevTime = lastFrameRef.current ?? now;
      const dt = Math.min(100, Math.max(0, now - prevTime));
      lastFrameRef.current = now;
      phaseRef.current = advanceTransitionPhase(phaseRef.current, dt, speed);

      if (now - lastEmit >= 32) {
        lastEmit = now;
        const patch = computeAnimatedAxisCoords(axes, selectedTags, phaseRef.current, mode);
        onChangeRef.current(patch);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
    // Intentionally exclude liveCoords so the loop isn't restarted on every frame emit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [axes, isPlaying, mode, reducedMotion, selectedTags, speed]);

  const nearestInstance = useMemo(
    () => findNearestNamedInstance(axes, instances, liveCoords),
    [axes, instances, liveCoords],
  );

  if (axes.length === 0) return null;

  const toggleAxisTag = (tag: string) => {
    setSelectedTags((prev) => {
      if (prev.includes(tag)) {
        if (prev.length === 1) return prev; // keep at least 1 active axis
        return prev.filter((t) => t !== tag);
      }
      return [...prev, tag];
    });
  };

  return (
    <div
      data-testid="vf-transition-lab"
      className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.05]"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="vf-transition-play-btn"
          aria-pressed={isPlaying}
          disabled={reducedMotion}
          title={
            reducedMotion
              ? tr('Disabled by system reduced-motion setting', 'معطّل حسب إعداد تقليل الحركة في النظام')
              : undefined
          }
          onClick={() => {
            onEnsureVariableMode();
            onSetPlaying(!isPlaying);
          }}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] font-medium rounded-none border cursor-pointer whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
            isPlaying
              ? 'bg-accent-primary/[0.18] border-accent-primary/45 text-accent-soft'
              : 'studio-btn text-ink-primary'
          }`}
        >
          {isPlaying ? (
            <Pause weight="fill" className="w-3 h-3" />
          ) : (
            <Play weight="fill" className="w-3 h-3" />
          )}
          <span>
            {isPlaying
              ? tr('Pause Transition', 'إيقاف الانتقال')
              : tr('Auto-Play Axes', 'تشغيل حي للمحاور')}
          </span>
        </button>

        {/* Wave Mode Switch */}
        <div
          dir="ltr"
          role="group"
          aria-label={tr('Transition mode', 'نمط الحركة')}
          className="inline-flex p-0.5 bg-surface-input border border-white/[0.07] rounded-none text-[10px] gap-0.5"
        >
          <button
            type="button"
            data-testid="vf-transition-mode-ping-pong"
            aria-pressed={mode === 'ping_pong'}
            onClick={() => setMode('ping_pong')}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none cursor-pointer transition-colors ${
              mode === 'ping_pong'
                ? 'bg-surface-elevated text-ink-bright'
                : 'text-ink-subtle hover:text-ink-primary'
            }`}
          >
            <ArrowsLeftRight weight="bold" className="w-2.5 h-2.5" />
            <span>{tr('Ping-Pong', 'ذهاب/إياب')}</span>
          </button>
          <button
            type="button"
            data-testid="vf-transition-mode-loop"
            aria-pressed={mode === 'loop'}
            onClick={() => setMode('loop')}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none cursor-pointer transition-colors ${
              mode === 'loop'
                ? 'bg-surface-elevated text-ink-bright'
                : 'text-ink-subtle hover:text-ink-primary'
            }`}
          >
            <Repeat weight="bold" className="w-2.5 h-2.5" />
            <span>{tr('Loop', 'تكرار')}</span>
          </button>
        </div>

        {/* Speed Selector */}
        <div
          dir="ltr"
          role="group"
          aria-label={tr('Transition speed', 'سرعة الانتقال')}
          className="inline-flex p-0.5 bg-surface-input border border-white/[0.07] rounded-none text-[10px] font-mono gap-0.5"
        >
          {TRANSITION_SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              data-testid={`vf-transition-speed-${s}`}
              aria-pressed={speed === s}
              onClick={() => setSpeed(s)}
              className={`px-1.5 py-0.5 rounded-none cursor-pointer transition-colors tabular-nums ${
                speed === s
                  ? 'bg-surface-elevated text-ink-bright'
                  : 'text-ink-subtle hover:text-ink-primary'
              }`}
            >
              {s}×
            </button>
          ))}
        </div>

        {/* Axis Scope Toggles */}
        {axes.length > 1 && (
          <div
            dir="ltr"
            role="group"
            aria-label={tr('Animated axes', 'المحاور المتحركة')}
            className="inline-flex items-center gap-1 ms-1"
          >
            {axes.map((axis) => {
              const active = selectedTags.includes(axis.tag);
              return (
                <button
                  key={axis.tag}
                  type="button"
                  data-testid={`vf-transition-axis-${axis.tag}`}
                  aria-pressed={active}
                  onClick={() => toggleAxisTag(axis.tag)}
                  className={`px-1.5 py-0.5 rounded-none text-[10px] font-mono border cursor-pointer transition-colors ${
                    active
                      ? 'bg-white/[0.1] border-white/[0.18] text-ink-bright'
                      : 'bg-transparent border-white/[0.06] text-ink-subtle hover:text-ink-primary'
                  }`}
                >
                  {axis.tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Nearest Named Instance Readout */}
      <div className="flex items-center gap-2 text-[10.5px] text-ink-subtle">
        {reducedMotion && (
          <span className="text-status-warn-soft">
            {tr('Reduced motion active', 'وضع تقليل الحركة مفعّل')}
          </span>
        )}
        {nearestInstance && (
          <span
            data-testid="vf-nearest-instance-label"
            className="inline-flex items-center gap-1.5"
          >
            <span>{tr('Nearest:', 'أقرب نمط:')}</span>
            <span className="font-medium text-ink-primary">
              {locale === 'ar' ? nearestInstance.nameAr : nearestInstance.nameEn}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
