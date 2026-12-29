import { ArrowCounterClockwise, Trash } from '@phosphor-icons/react';
import type { KerningPair } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioNumberInput } from '../../ui/StudioNumberInput';

interface KerningValueControlsBarProps {
  effectiveKern: number;
  draftValueText: string;
  exactPair: KerningPair | null;
  onSetDraftValueText: (raw: string) => void;
  onCommitKernValue: (nextVal: number, immediate?: boolean) => void;
  onRemovePair: (pairId: string) => void;
}

export function KerningValueControlsBar({
  effectiveKern,
  draftValueText,
  exactPair,
  onSetDraftValueText,
  onCommitKernValue,
  onRemovePair,
}: KerningValueControlsBarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="px-3.5 py-2.5 border-t border-white/[0.07] bg-surface-well flex flex-wrap items-center justify-between gap-2.5"
    >
      <div dir="ltr" className="flex flex-wrap items-center gap-1">
        {[-20, -5, -1].map((delta) => (
          <button
            key={delta}
            type="button"
            data-testid={`kern-step-${delta}`}
            onClick={() => onCommitKernValue(effectiveKern + delta, true)}
            className="studio-btn px-2 py-1 text-xs font-mono tabular-nums rounded-none cursor-pointer"
          >
            {delta}
          </button>
        ))}

        <StudioNumberInput
          size="sm"
          step={1}
          data-testid="kern-value-input"
          aria-label={tr('Kerning value in font units', 'قيمة التقارب بوحدات الخط')}
          value={draftValueText}
          className="w-24 mx-1"
          inputClassName="text-center"
          onChange={(e) => {
            const raw = e.target.value;
            onSetDraftValueText(raw);
            if (raw === '' || raw === '-') return;
            const parsed = Number(raw);
            if (Number.isFinite(parsed)) {
              onCommitKernValue(parsed, true);
            }
          }}
          onBlur={() => {
            const parsed = Number(draftValueText);
            if (Number.isFinite(parsed)) {
              onCommitKernValue(parsed, true);
            } else {
              onSetDraftValueText(String(effectiveKern));
            }
          }}
        />

        {[1, 5, 20].map((delta) => (
          <button
            key={delta}
            type="button"
            data-testid={`kern-step-+${delta}`}
            onClick={() => onCommitKernValue(effectiveKern + delta, true)}
            className="studio-btn px-2 py-1 text-xs font-mono tabular-nums rounded-none cursor-pointer"
          >
            +{delta}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <span
          dir="ltr"
          data-testid="kern-alt-arrow-hint"
          className="hidden sm:inline text-[10.5px] font-mono tabular-nums text-ink-subtle whitespace-nowrap"
        >
          Alt+←/→ (±1u) · Shift (±10u)
        </span>
        <button
          type="button"
          data-testid="kern-reset-zero"
          onClick={() => onCommitKernValue(0, true)}
          className="studio-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-none cursor-pointer"
        >
          <ArrowCounterClockwise weight="fill" className="w-3 h-3" />
          <span>0u</span>
        </button>
        {exactPair && (
          <button
            type="button"
            onClick={() => onRemovePair(exactPair.id)}
            className="studio-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-none cursor-pointer"
          >
            <Trash weight="fill" className="w-3 h-3" />
            <span>{tr('Remove', 'حذف')}</span>
          </button>
        )}
      </div>
    </div>
  );
}
