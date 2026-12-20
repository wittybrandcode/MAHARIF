import { useState, type FormEvent } from 'react';
import { ArrowCounterClockwise, FloppyDisk } from '@phosphor-icons/react';
import type { FontMetrics, GlyphDefinition } from '../../domain/types';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { NumericScrubberInput } from '../ui/NumericScrubberInput';
import { SplitPaneContainer } from '../ui/SplitPaneContainer';
import { VerticalMetricsRulerStage } from './VerticalMetricsRulerStage';

const GLOBAL_METRIC_FIELDS: Array<{
  field: keyof Omit<FontMetrics, 'unitsPerEm'>;
  label: string;
  labelAr: string;
  hint: string;
  hintAr: string;
}> = [
  { field: 'ascender', label: 'Ascender', labelAr: 'الصاعد (Ascender)', hint: 'Alef / Lam peak', hintAr: 'أعلى نقطة للألف واللام' },
  { field: 'descender', label: 'Descender', labelAr: 'النازل (Descender)', hint: 'Negative Y-depth', hintAr: 'عمق النزول السالب تحت السطر' },
  { field: 'arabicBodyHeight', label: 'Arabic Body Top', labelAr: 'ارتفاع جسم الحرف', hint: 'Tooth / loop height', hintAr: 'ارتفاع الأسنان والحلقات العربية' },
  { field: 'capHeight', label: 'Cap Height', labelAr: 'ارتفاع الحروف الكبيرة', hint: 'Latin / numeral top', hintAr: 'أعلى ارتفاع للأرقام واللاتينية' },
  { field: 'xHeight', label: 'x-Height', labelAr: 'ارتفاع x', hint: 'Secondary reference', hintAr: 'مرجع ثانوي للارتفاع' },
  { field: 'topMarkZoneBottom', label: 'Top Mark Bottom', labelAr: 'أدنى التشكيل العلوي', hint: 'Upper diacritic floor', hintAr: 'الحد الأدنى لنطاق الحركات العلوية' },
  { field: 'topMarkZoneTop', label: 'Top Mark Top', labelAr: 'أعلى التشكيل العلوي', hint: 'Upper diacritic ceiling', hintAr: 'الحد الأعلى لنطاق الحركات العلوية' },
  { field: 'bottomMarkZoneTop', label: 'Bottom Mark Top', labelAr: 'أعلى التشكيل السفلي', hint: 'Lower diacritic top', hintAr: 'الحد الأعلى لنطاق الحركات السفلية' },
  { field: 'bottomMarkZoneBottom', label: 'Bottom Mark Bottom', labelAr: 'أدنى التشكيل السفلي', hint: 'Lower diacritic floor', hintAr: 'الحد الأدنى لنطاق الحركات السفلية' },
  { field: 'defaultAdvanceWidth', label: 'Default Advance', labelAr: 'عرض التقدم الافتراضي', hint: 'Base slot width', hintAr: 'العرض الافتراضي للخانة' },
  { field: 'defaultSideBearing', label: 'Default Side Bearing', labelAr: 'الهامش الجانبي الافتراضي', hint: 'Import auto-fit LSB', hintAr: 'الهامش الجانبي عند الملاءمة التلقائية' },
];

interface GlobalMetricsEditorCardProps {
  draftMetrics: FontMetrics;
  glyphs: readonly GlyphDefinition[];
  metricErrors: Record<string, string>;
  metricsDirty: boolean;
  onFieldChange: (field: keyof Omit<FontMetrics, 'unitsPerEm'>, raw: string) => void;
  onApplyPresetMetrics: (nextMetrics: FontMetrics) => void;
  onResetDefaults: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function GlobalMetricsEditorCard({
  draftMetrics,
  glyphs,
  metricErrors,
  metricsDirty,
  onFieldChange,
  onApplyPresetMetrics,
  onResetDefaults,
  onSubmit,
}: GlobalMetricsEditorCardProps) {
  const { locale, tr, t } = useUiLocale();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');
  const [highlightedField, setHighlightedField] = useState<
    keyof Omit<FontMetrics, 'unitsPerEm'> | null
  >(null);

  const metricsGridPane = (
    <div className="min-w-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
      {/* 12th reference card so grid always resolves evenly in 2, 3, or 4 columns with zero orphan cell */}
      <div className="bg-surface-base border border-white/[0.07] rounded-none px-2.5 py-2 flex flex-col justify-between gap-1">
        <span className="text-[10px] font-medium text-ink-subtle truncate">
          {tr('EM Square (UPM)', 'مقياس الخط (UPM)')}
        </span>
        <div className="h-[26px] flex items-center justify-between px-2 bg-surface-panel border border-white/[0.06] rounded-none">
          <span dir="ltr" className="text-xs font-mono font-semibold text-ink-bright tabular-nums">
            {draftMetrics.unitsPerEm}u
          </span>
          <span className="text-[10px] font-mono text-accent-soft">
            {tr('Base 0u', 'سطر 0u')}
          </span>
        </div>
      </div>

      {GLOBAL_METRIC_FIELDS.map(({ field, label, labelAr, hint, hintAr }) => {
        const isHighlighted = highlightedField === field;
        return (
          <div
            key={field}
            onMouseEnter={() => setHighlightedField(field)}
            onMouseLeave={() => setHighlightedField((cur) => (cur === field ? null : cur))}
            onFocusCapture={() => setHighlightedField(field)}
            onBlurCapture={() => setHighlightedField((cur) => (cur === field ? null : cur))}
            className={`space-y-0.5 bg-surface-base border rounded-none px-2.5 py-2 transition-colors ${
              isHighlighted ? 'border-accent-primary/60' : 'border-white/[0.07]'
            }`}
          >
            <div title={locale === 'ar' ? hintAr : hint}>
              <NumericScrubberInput
                id={`ma-global-${field}`}
                layout="stacked"
                label={locale === 'ar' ? labelAr : label}
                step={10}
                unit="u"
                inputWidthClass="w-full"
                value={draftMetrics[field]}
                onValueChange={(raw) => onFieldChange(field, raw)}
              />
            </div>
            {metricErrors[field] && (
              <p className="text-[10px] text-status-danger-soft">{metricErrors[field]}</p>
            )}
          </div>
        );
      })}
    </div>
  );

  const rulerStagePane = (
    <VerticalMetricsRulerStage
      metrics={draftMetrics}
      glyphs={glyphs}
      highlightedField={highlightedField}
      onHighlightField={setHighlightedField}
      onFieldChange={(field, nextValue) => onFieldChange(field, String(nextValue))}
      onApplyPreset={(nextMetrics) => onApplyPresetMetrics(nextMetrics)}
    />
  );

  return (
    <form
      onSubmit={onSubmit}
      data-testid="global-metrics-section"
      className="bg-surface-panel border border-white/[0.08] rounded-none p-4 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-ink-bright">
            {tr('Vertical Metrics & UPM Ruler', 'المقاييس الرأسية ومسطرة الـ UPM')}{' '}
            <span dir="ltr" className="font-mono font-medium text-ink-secondary">
              ({draftMetrics.unitsPerEm} UPM)
            </span>
          </h2>
          <span className="text-[11px] font-mono text-ink-subtle">
            · {tr('Baseline', 'السطر')}{' '}
            <span dir="ltr" className="tabular-nums text-accent-soft">
              {draftMetrics.baseline}u
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <StudioTooltip label={tr('Reset Defaults', 'استعادة الافتراضي')} side="top">
            <button
              type="button"
              data-testid="global-metrics-reset"
              aria-label={tr('Reset Defaults', 'استعادة الافتراضي')}
              onClick={onResetDefaults}
              className="studio-btn p-1.5 rounded-none cursor-pointer"
            >
              <ArrowCounterClockwise weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
          <button
            type="submit"
            data-testid="global-metrics-save"
            className={`inline-flex items-center gap-1.5 h-7 px-3 text-xs rounded-none cursor-pointer whitespace-nowrap ${
              metricsDirty ? 'studio-btn-primary' : 'studio-btn font-medium'
            }`}
          >
            <FloppyDisk weight="bold" className="w-3.5 h-3.5" />
            {t('common.save')}
          </button>
        </div>
      </div>

      {isDesktopXl ? (
        <SplitPaneContainer
          storageKey="maharif-split-metrics-ruler-v2"
          testId="split-metrics-diagram"
          direction="horizontal"
          primarySide="end"
          defaultPrimarySize={540}
          minPrimarySize={400}
          maxPrimarySize={780}
          collapsible
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          secondary={<div className="pe-2">{metricsGridPane}</div>}
          primary={<div className="ps-3 h-full">{rulerStagePane}</div>}
        />
      ) : (
        <div className="space-y-4">
          {rulerStagePane}
          <div className="pt-3 border-t border-white/[0.06]">{metricsGridPane}</div>
        </div>
      )}
    </form>
  );
}
