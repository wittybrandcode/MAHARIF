import { useState } from 'react';
import { SlidersHorizontal } from '@phosphor-icons/react';
import { WEIGHT_VARIANT_PRESETS } from '../../domain/vector/liveSpineSync';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

interface WeightFamilyGeneratorCardProps {
  liveSpineGlyphCount: number;
  onCreateWeightVariant: (options: {
    styleName: string;
    weightMultiplier: number;
    openAfterCreate?: boolean;
  }) => Promise<FontProject | null>;
}

export function WeightFamilyGeneratorCard({
  liveSpineGlyphCount,
  onCreateWeightVariant,
}: WeightFamilyGeneratorCardProps) {
  const { locale, tr } = useUiLocale();
  const [creatingWeightId, setCreatingWeightId] = useState<string | null>(null);
  const [openVariantAfterCreate, setOpenVariantAfterCreate] = useState(false);

  return (
    <section
      data-testid="build-weight-family-generator"
      className="bg-surface-panel border border-white/[0.08] rounded-none p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <SlidersHorizontal weight="bold" className="w-4 h-4 text-ink-secondary shrink-0" />
          <div>
            <h2 className="text-[12.5px] font-semibold text-ink-bright">
              {tr('Weight Family Generator (Live Spines)', 'مولّد أوزان العائلة (من السبلاين الحي)')}
            </h2>
            <p className="text-[11px] text-ink-subtle mt-0.5">
              {liveSpineGlyphCount > 0
                ? tr(
                    `Clone this project into new Light, Medium, Bold, or Black weights with auto-rebalanced spacing (${liveSpineGlyphCount} live-spine glyphs).`,
                    `أنشئ أوزان خفيف، متوسط، عريض، أو سميك بنقرة واحدة مع ضبط تلقائي للمسافات (${liveSpineGlyphCount} حرفاً بالسبلاين الحي).`,
                  )
                : tr(
                    'Draw strokes with the Live Variable Spine tool to generate Light/Bold weight variants in 1 click.',
                    'ارسم الحروف بأداة السبلاين الحي المتغير لتتمكن من توليد أوزان خفيف وعريض تلقائياً بنقرة واحدة.',
                  )}
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer select-none">
          <input
            type="checkbox"
            checked={openVariantAfterCreate}
            onChange={(e) => setOpenVariantAfterCreate(e.target.checked)}
            className="accent-accent-primary"
          />
          <span>{tr('Open immediately', 'فتح الوزن فوراً')}</span>
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {WEIGHT_VARIANT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`generate-weight-${preset.id}`}
            disabled={liveSpineGlyphCount === 0 || creatingWeightId !== null}
            onClick={async () => {
              setCreatingWeightId(preset.id);
              try {
                await onCreateWeightVariant({
                  styleName: preset.styleName,
                  weightMultiplier: preset.multiplier,
                  openAfterCreate: openVariantAfterCreate,
                });
              } finally {
                setCreatingWeightId(null);
              }
            }}
            className="bg-surface-base border border-white/[0.07] hover:border-white/[0.18] hover:bg-surface-panel py-2.5 px-3 text-start flex flex-col gap-0.5 rounded-none transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span className="text-xs font-semibold text-ink-bright">
              {creatingWeightId === preset.id
                ? tr('Creating…', 'جارٍ الإنشاء…')
                : locale === 'ar'
                  ? preset.labelAr
                  : preset.styleName}
            </span>
            <span dir="ltr" className="text-[10.5px] font-mono text-ink-secondary tabular-nums">
              ×{preset.multiplier}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
