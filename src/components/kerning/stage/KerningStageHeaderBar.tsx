import { Columns, Ruler } from '@phosphor-icons/react';
import type { KerningCaliperMeasurement } from '../../../domain/kerningStageEngine';
import type { KerningPair } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';

interface KerningStageHeaderBarProps {
  rightName: string;
  leftName: string;
  rightAw: number;
  leftAw: number;
  exactPair: KerningPair | null;
  effectiveKern: number;
  isDragging: boolean;
  showCaliper: boolean;
  showSidebearings: boolean;
  caliper: KerningCaliperMeasurement | null;
  onToggleCaliper: () => void;
  onToggleSidebearings: () => void;
}

export function KerningStageHeaderBar({
  rightName,
  leftName,
  rightAw,
  leftAw,
  exactPair,
  effectiveKern,
  isDragging,
  showCaliper,
  showSidebearings,
  caliper,
  onToggleCaliper,
  onToggleSidebearings,
}: KerningStageHeaderBarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="px-3.5 py-2 border-b border-white/[0.07] bg-surface-well flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span>{tr('RTL Pair:', 'زوج RTL:')}</span>
        <span dir="ltr" className="inline-flex items-center gap-1.5 font-mono">
          <span className="text-ink-primary">{rightName}</span>
          <span className="text-ink-dim">←</span>
          <span className="text-accent-soft font-semibold">{leftName}</span>
        </span>
        {!exactPair && !isDragging && effectiveKern !== 0 && (
          <span className="text-ink-secondary">
            {tr('· inherited from class', '· موروث من الفئة')}
          </span>
        )}
        <span className="hidden xl:inline text-[10px] text-ink-subtle">
          · {tr('←/→ 1u · Shift 10u · 0 reset · Tab next', '←/→ 1u · Shift 10u · 0 تصفير · Tab التالي')}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center rounded-none overflow-hidden border border-white/[0.08] bg-surface-input">
          <button
            type="button"
            data-testid="kern-toggle-caliper"
            aria-pressed={showCaliper}
            onClick={onToggleCaliper}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] transition-colors cursor-pointer border-e border-white/[0.07] ${
              showCaliper
                ? caliper?.classification === 'collision'
                  ? 'bg-status-danger/[0.15] text-status-danger-soft font-semibold'
                  : 'bg-accent-primary/[0.14] text-accent-soft font-semibold'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            <Ruler weight="bold" className="w-3 h-3" />
            <span>{tr('Caliper', 'مقياس الحبر')}</span>
          </button>
          <button
            type="button"
            data-testid="kern-toggle-sidebearings"
            aria-pressed={showSidebearings}
            onClick={onToggleSidebearings}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
              showSidebearings
                ? 'bg-status-info/[0.14] text-status-info-soft font-semibold'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            <Columns weight="bold" className="w-3 h-3" />
            <span>{tr('LSB/RSB', 'الهوامش')}</span>
          </button>
        </div>

        <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-white/[0.08]" />

        {caliper && (
          <span
            data-testid="kern-caliper-header-readout"
            className={`inline-flex items-center gap-1 font-semibold ${
              caliper.classification === 'collision'
                ? 'text-status-danger'
                : caliper.classification === 'tight'
                  ? 'text-status-warn'
                  : caliper.classification === 'loose'
                    ? 'text-status-info'
                    : 'text-accent-primary'
            }`}
          >
            <span>
              {caliper.classification === 'collision'
                ? tr('Collision', 'تصادم')
                : tr('Gap', 'الفجوة')}
            </span>
            <span dir="ltr" className="font-mono tabular-nums">
              {caliper.minGapUnits}u
            </span>
          </span>
        )}

        <span dir="ltr" className="hidden md:inline font-mono tabular-nums text-ink-subtle">
          R {rightAw}u · L {leftAw}u
        </span>

        <span
          data-testid="kern-stage-readout"
          className={`inline-flex items-center gap-1 ${
            effectiveKern !== 0 || isDragging
              ? 'text-accent-primary font-bold'
              : 'text-ink-muted'
          }`}
        >
          <span>{tr('Kern', 'التقارب')}</span>
          <span dir="ltr" className="font-mono tabular-nums">
            {effectiveKern > 0 ? `+${effectiveKern}` : effectiveKern}u
          </span>
        </span>
      </div>
    </div>
  );
}
