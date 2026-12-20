import { Trash } from '@phosphor-icons/react';
import type { GlyphDefinition, KerningPair } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioSearchInput } from '../ui/StudioSearchInput';

interface KerningPairsListProps {
  totalPairsCount: number;
  filteredPairs: KerningPair[];
  pairsSearch: string;
  rightName: string;
  leftName: string;
  resolveSampleGlyph: (name: string) => GlyphDefinition | null;
  onPairsSearchChange: (val: string) => void;
  onSelectPair: (pair: KerningPair) => void;
  onRemovePair: (pairId: string) => void;
}

export function KerningPairsList({
  totalPairsCount,
  filteredPairs,
  pairsSearch,
  rightName,
  leftName,
  resolveSampleGlyph,
  onPairsSearchChange,
  onSelectPair,
  onRemovePair,
}: KerningPairsListProps) {
  const { tr } = useUiLocale();

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="p-3 border-b border-white/[0.07] shrink-0">
        <StudioSearchInput
          wrapperClassName="w-full"
          data-testid="kern-pairs-search"
          value={pairsSearch}
          onChange={(e) => onPairsSearchChange(e.target.value)}
          placeholder={tr('Filter pairs…', 'تصفية الأزواج…')}
          aria-label={tr('Filter saved kerning pairs', 'تصفية أزواج التقارب المحفوظة')}
        />
      </div>

      <div data-testid="kern-pairs-list" className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
        {filteredPairs.length === 0 ? (
          <div className="p-5 text-center space-y-2.5">
            <p className="text-xs font-medium text-ink-secondary">
              {totalPairsCount === 0
                ? tr('No kerning pairs saved yet', 'لا توجد أزواج تقارب محفوظة بعد')
                : tr('No matching pairs', 'لا توجد أزواج مطابقة')}
            </p>
            {totalPairsCount === 0 && (
              <>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  {tr(
                    'Pick a template above or drag the green left glyph on the stage to commit a pair.',
                    'اختر قالباً من الأعلى أو اسحب الحرف الأخضر الأيسر على المسرح لحفظ الزوج.',
                  )}
                </p>
                <div dir="rtl" className="flex items-center justify-center gap-1.5 pt-1">
                  {['د ← ر', 'و ← ا', 'ر ← م'].map((ex) => (
                    <span
                      key={ex}
                      className="px-2.5 py-0.5 bg-surface-base border border-white/[0.08] rounded-none font-arabic-specimen text-xs text-ink-primary"
                    >
                      {ex}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          filteredPairs.map((pair) => {
            const isActive = pair.rightGlyph === rightName && pair.leftGlyph === leftName;
            const rg = resolveSampleGlyph(pair.rightGlyph);
            const lg = resolveSampleGlyph(pair.leftGlyph);
            return (
              <div
                key={pair.id}
                data-testid={`kern-pair-row-${pair.rightGlyph}__${pair.leftGlyph}`}
                className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                  isActive ? 'bg-accent-primary/[0.09] border-s-2 border-accent-primary' : 'hover:bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectPair(pair)}
                  className="flex-1 min-w-0 flex items-center justify-between gap-2 text-start cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      dir="rtl"
                      className="font-arabic-specimen text-base text-ink-primary w-9 text-center shrink-0"
                    >
                      {rg?.baseChar ?? ''}
                      {lg?.baseChar ?? ''}
                    </span>
                    <div dir="ltr" className="min-w-0 font-mono text-[11px] truncate text-ink-primary">
                      <span>{pair.rightGlyph}</span>
                      <span className="text-ink-dim mx-1">←</span>
                      <span className="text-accent-soft">{pair.leftGlyph}</span>
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    className={`font-mono tabular-nums text-[11px] shrink-0 ${
                      pair.value !== 0 ? 'text-accent-soft font-semibold' : 'text-ink-dim'
                    }`}
                  >
                    {pair.value > 0 ? `+${pair.value}` : pair.value}u
                  </span>
                </button>
                <button
                  type="button"
                  data-testid={`kern-delete-${pair.id}`}
                  aria-label={tr(
                    `Delete kerning pair ${pair.rightGlyph} and ${pair.leftGlyph}`,
                    `حذف زوج التقارب ${pair.rightGlyph} و ${pair.leftGlyph}`,
                  )}
                  onClick={() => onRemovePair(pair.id)}
                  className="studio-btn p-1 hover:bg-status-danger-surface hover:text-status-danger-soft rounded-none cursor-pointer shrink-0"
                >
                  <Trash weight="fill" className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
