import { ArrowCounterClockwise } from '@phosphor-icons/react';
import {
  KASHIDA_CHAR,
  insertKashidaIntoArabicText,
  stripKashidaFromText,
} from '../../domain/arabicShapingEngine';
import type {
  ActivePreviewOpenTypeFeature,
  PreviewInteractiveFeatureTag,
} from '../../domain/previewStudioEngine';
import { ARABIC_LANGUAGE_SYSTEMS } from '../../domain/stylisticAlternates';
import type { ArabicLanguageSystemTag, FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

export type InteractiveFeatureTag = PreviewInteractiveFeatureTag;

interface PreviewOpenTypeFeatureBarProps {
  project: FontProject;
  sampleText: string;
  activeOpenTypeFeatures: readonly ActivePreviewOpenTypeFeature[];
  hiddenFeatureCount: number;
  featureToggles: Record<PreviewInteractiveFeatureTag, boolean>;
  activeLocalizationLanguages: readonly ArabicLanguageSystemTag[];
  previewLanguageTag: ArabicLanguageSystemTag;
  activeOverrideCount: number;
  kashidaCount: 1 | 2 | 3;
  onToggleFeatureTag: (tag: PreviewInteractiveFeatureTag) => void;
  onChangePreviewLanguageTag: (lang: ArabicLanguageSystemTag) => void;
  onResetAlternateSwaps: () => void;
  onChangeKashidaCount: (count: 1 | 2 | 3) => void;
  onChangeSampleText: (nextText: string) => void;
}

export function PreviewOpenTypeFeatureBar({
  project,
  sampleText,
  activeOpenTypeFeatures,
  hiddenFeatureCount,
  featureToggles,
  activeLocalizationLanguages,
  previewLanguageTag,
  activeOverrideCount,
  kashidaCount,
  onToggleFeatureTag,
  onChangePreviewLanguageTag,
  onResetAlternateSwaps,
  onChangeKashidaCount,
  onChangeSampleText,
}: PreviewOpenTypeFeatureBarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      data-testid="preview-opentype-feature-bar"
      className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 bg-surface-panel border border-white/[0.07] rounded-none"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-ink-subtle me-1">
          {tr('Active OpenType', 'ميزات OpenType الفعّالة')}
        </span>

        {activeOpenTypeFeatures.length === 0 ? (
          <span
            data-testid="preview-opentype-empty-note"
            className="text-[11px] text-ink-muted"
          >
            {tr(
              'Default Arabic joining active — no optional features configured yet',
              'الربط العربي الأساسي مفعّل — لا توجد ميزات إضافية في هذا المشروع بعد',
            )}
          </span>
        ) : (
          activeOpenTypeFeatures.map((feat) => {
            const active = Boolean(featureToggles[feat.tag]);
            const displayLabel = locale === 'ar' ? feat.labelAr : feat.labelEn;
            return (
              <button
                key={feat.tag}
                type="button"
                data-testid={`preview-feature-toggle-${feat.tag}`}
                aria-pressed={active}
                title={`${displayLabel} (${feat.tag}) — ${feat.activeItemCount}`}
                onClick={() => onToggleFeatureTag(feat.tag)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-none border cursor-pointer transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-accent-primary/14 border-accent-primary/45 text-ink-bright font-medium'
                    : 'bg-surface-input/60 border-white/[0.08] text-ink-muted hover:bg-white/[0.05] hover:text-ink-primary'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 shrink-0 ${
                    active ? 'bg-accent-primary' : 'bg-white/[0.22]'
                  }`}
                />
                <span>{displayLabel}</span>
                <span
                  dir="ltr"
                  className={`text-[10px] font-mono tabular-nums ${
                    active ? 'text-accent-soft' : 'text-ink-subtle'
                  }`}
                >
                  {feat.tag}
                </span>
              </button>
            );
          })
        )}

        {hiddenFeatureCount > 0 && (
          <span
            data-testid="preview-opentype-hidden-count"
            className="text-[10.5px] text-ink-subtle/80 ms-1 tabular-nums"
          >
            {tr(
              `${hiddenFeatureCount} unused hidden`,
              `أُخفيت ${hiddenFeatureCount} غير مستخدمة`,
            )}
          </span>
        )}

        {activeLocalizationLanguages.length > 0 && (
          <select
            aria-label={tr('OpenType localization language (locl)', 'لغة التوطين (locl)')}
            data-testid="preview-locl-language-select"
            value={previewLanguageTag}
            onChange={(e) => onChangePreviewLanguageTag(e.target.value as ArabicLanguageSystemTag)}
            className="px-2 py-1 text-[11px] font-mono bg-surface-input border border-white/[0.12] text-accent-soft rounded-none cursor-pointer ms-1"
          >
            <option value="dflt">locl: dflt</option>
            {activeLocalizationLanguages
              .filter((tag) => tag !== 'dflt')
              .map((tag) => {
                const info = ARABIC_LANGUAGE_SYSTEMS.find((l) => l.tag === tag);
                return (
                  <option key={tag} value={tag}>
                    locl: {info ? (locale === 'ar' ? info.shortAr : info.shortEn) : tag.trim()}
                  </option>
                );
              })}
          </select>
        )}

        {activeOverrideCount > 0 && (
          <button
            type="button"
            data-testid="preview-reset-alternate-swaps-btn"
            onClick={onResetAlternateSwaps}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-none border border-accent-primary/50 bg-accent-primary/10 text-accent-bright hover:bg-accent-primary/20 cursor-pointer transition-colors whitespace-nowrap ms-1"
          >
            <ArrowCounterClockwise weight="bold" className="w-3 h-3" />
            <span>
              {tr(
                `Reset Swaps (${activeOverrideCount})`,
                `إعادة ضبط البدائل (${activeOverrideCount})`,
              )}
            </span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-ink-subtle">
          {tr('Kashida', 'كشيدة')}
        </span>
        <div
          dir="ltr"
          className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none text-[10px] font-mono gap-0.5"
        >
          {([1, 2, 3] as const).map((cnt) => (
            <button
              key={cnt}
              type="button"
              onClick={() => onChangeKashidaCount(cnt)}
              className={`px-1.5 py-0.5 rounded-none cursor-pointer tabular-nums transition-colors ${
                kashidaCount === cnt
                  ? 'bg-surface-elevated text-ink-bright font-medium'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              {cnt}×
            </button>
          ))}
        </div>
        <button
          type="button"
          data-testid="preview-insert-kashida-btn"
          onClick={() =>
            onChangeSampleText(insertKashidaIntoArabicText(sampleText, kashidaCount, project))
          }
          className="studio-btn px-2.5 py-1 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
        >
          {tr('Insert ـ', 'إدراج ـ')}
        </button>
        <button
          type="button"
          data-testid="preview-strip-kashida-btn"
          disabled={!sampleText.includes(KASHIDA_CHAR)}
          onClick={() => onChangeSampleText(stripKashidaFromText(sampleText))}
          className="studio-btn px-2 py-1 text-[11px] rounded-none disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
        >
          {tr('Clear', 'مسح')}
        </button>
      </div>
    </div>
  );
}
