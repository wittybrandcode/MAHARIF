import React from 'react';
import { CaretLeft, CaretRight, Ruler } from '@phosphor-icons/react';
import type { BridgeFormat } from '../../domain/bridge/bridgeTypes';
import type { FontMetrics } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

export interface BridgeSyncStepperBarProps {
  mode: 'export' | 'receive';
  format: BridgeFormat;
  metrics: FontMetrics;
  selectedGlyphCount: number;
  pendingSyncCount: number;
  onSelectMode: (mode: 'export' | 'receive') => void;
}

/**
 * Compact 3-stage 1:1 Artboard Sync ribbon for the Adobe Illustrator Bridge.
 * Keeps the Export -> Draw (1pt = 1u) -> Receive & Sync loop scannable at a glance.
 */
export const BridgeSyncStepperBar: React.FC<BridgeSyncStepperBarProps> = ({
  mode,
  format,
  metrics,
  selectedGlyphCount,
  pendingSyncCount,
  onSelectMode,
}) => {
  const { locale, tr } = useUiLocale();
  const isArabic = locale === 'ar';
  const StepArrow = isArabic ? CaretLeft : CaretRight;

  return (
    <div
      data-testid="bridge-sync-stepper"
      className="shrink-0 min-h-9 px-4 sm:px-5 bg-surface-well border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5"
    >
      <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
        {/* Step 01: Export 1:1 Kit */}
        <button
          type="button"
          data-testid="bridge-step-export"
          onClick={() => onSelectMode('export')}
          aria-current={mode === 'export' ? 'step' : undefined}
          className={`h-9 inline-flex items-center gap-2 border-b-2 transition-colors cursor-pointer text-[11.5px] ${
            mode === 'export'
              ? 'border-accent-primary text-ink-bright font-medium'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          <span
            dir="ltr"
            className={`font-mono text-[10.5px] tabular-nums font-semibold ${
              mode === 'export' ? 'text-accent-primary' : 'text-ink-muted'
            }`}
          >
            01
          </span>
          <span>
            {format === 'illustrator_jsx_kit'
              ? tr('Export 1:1 Kit', 'تصدير الكراسة (1:1)')
              : tr('Export SVG Sheet', 'تصدير لوحة SVG')}
          </span>
          <span
            dir="ltr"
            className="font-mono text-[10.5px] tabular-nums text-ink-secondary px-1.5 py-0.5 bg-surface-input border border-white/[0.07] rounded-none"
          >
            {selectedGlyphCount}
          </span>
        </button>

        <StepArrow size={11} weight="bold" className="text-ink-muted/60 shrink-0" aria-hidden="true" />

        {/* Step 02: Draw in Illustrator with live 1pt = 1u contract */}
        <div
          data-testid="bridge-step-contract"
          className="h-9 inline-flex items-center gap-2 text-[11.5px] text-ink-secondary"
        >
          <span dir="ltr" className="font-mono text-[10.5px] tabular-nums font-semibold text-ink-muted">
            02
          </span>
          <span className="truncate">
            {format === 'illustrator_jsx_kit'
              ? tr('Draw in Illustrator', 'ارسم في Illustrator')
              : tr('Edit in Vector App', 'عدّل في برنامج الفيكتور')}
          </span>
          <span
            dir="ltr"
            className="hidden md:inline-flex items-center font-mono text-[10.5px] tabular-nums text-accent-soft bg-accent-surface/70 border border-accent-primary/25 px-1.5 py-0.5 rounded-none"
          >
            1pt = 1u · {metrics.unitsPerEm} UPM · Base {metrics.baseline}
          </span>
        </div>

        <StepArrow size={11} weight="bold" className="text-ink-muted/60 shrink-0" aria-hidden="true" />

        {/* Step 03: Drop & Sync Diff */}
        <button
          type="button"
          data-testid="bridge-step-receive"
          onClick={() => onSelectMode('receive')}
          aria-current={mode === 'receive' ? 'step' : undefined}
          className={`h-9 inline-flex items-center gap-2 border-b-2 transition-colors cursor-pointer text-[11.5px] ${
            mode === 'receive'
              ? 'border-accent-primary text-ink-bright font-medium'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          <span
            dir="ltr"
            className={`font-mono text-[10.5px] tabular-nums font-semibold ${
              mode === 'receive' ? 'text-accent-primary' : 'text-ink-muted'
            }`}
          >
            03
          </span>
          <span>{tr('Drop & Sync Diff', 'إفلات ومزامنة الفروقات')}</span>
          {pendingSyncCount > 0 && (
            <span
              dir="ltr"
              className="font-mono text-[10.5px] tabular-nums text-accent-primary px-1.5 py-0.5 bg-accent-surface border border-accent-primary/35 rounded-none"
            >
              {pendingSyncCount}
            </span>
          )}
        </button>
      </div>

      {/* Right-aligned 1:1 Artboard Sync indicator */}
      <div className="hidden xl:inline-flex items-center gap-1.5 text-[11px] font-mono text-ink-muted shrink-0">
        <Ruler size={12} weight="bold" className="text-accent-primary" />
        <span>{tr('1:1 Artboard Sync', 'تزامن ألواح 1:1')}</span>
      </div>
    </div>
  );
};
