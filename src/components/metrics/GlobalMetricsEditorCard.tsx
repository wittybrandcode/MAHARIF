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
  const { locale, tr } = useUiLocale();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');
  const [highlightedField, setHighlightedField] = useState<
    keyof Omit<FontMetrics, 'unitsPerEm'> | null
  >(null);

  const metricsGridPane = (
    <div className="min-w-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
      {/* 12th reference card so grid always resolves evenly in 2, 3, or 4 columns with zero orphan cell */}
      <div className="bg-[#16181D] border border-[#3A3E47] rounded-none px-2.5 py-2 flex flex-col justify-between gap-1">
        <span className="text-[10px] font-medium text-[#8E95A2] truncate">
          {tr('EM Square (UPM)', 'مقياس الخط (UPM)')}
        </span>
        <div className="h-[26px] flex items-center justify-between px-2 bg-[#1D2026] border border-[#323640] rounded-none">
          <span dir="ltr" className="text-xs font-mono font-semibold text-[#DCE0E8] tabular-nums">
            {draftMetrics.unitsPerEm}u
          </span>
          <span className="text-[10px] font-mono text-[#8CC63F]">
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
            className={`space-y-0.5 bg-[#16181D] border rounded-none px-2.5 py-2 transition-colors ${
              isHighlighted ? 'border-[#8CC63F]' : 'border-[#3A3E47]'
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
              <p className="text-[10px] text-[#FECACA]">{metricErrors[field]}</p>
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
      className="bg-[#242830] border border-[#434853] rounded-none p-3.5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold tracking-wide text-[#DCE0E8]">
            {tr('Vertical Metrics & UPM Ruler', 'المقاييس الرأسية ومسطرة الـ UPM')}{' '}
            <span dir="ltr" className="font-mono font-semibold text-[#B8BEC9]">
              ({draftMetrics.unitsPerEm} UPM)
            </span>
          </h2>
          <span className="text-[11px] font-mono text-[#8E95A2]">
            · {tr('Baseline', 'السطر')}{' '}
            <span dir="ltr" className="tabular-nums text-[#8CC63F]">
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
              <ArrowCounterClockwise weight="fill" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
          <button
            type="submit"
            data-testid="global-metrics-save"
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-none cursor-pointer whitespace-nowrap ${
              metricsDirty ? 'studio-btn-primary' : 'studio-btn-elevated'
            }`}
          >
            <FloppyDisk weight="fill" className="w-3.5 h-3.5" />
            {tr('Save', 'حفظ')}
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
          <div className="pt-3 border-t border-[#3A3E47]">{metricsGridPane}</div>
        </div>
      )}
    </form>
  );
}
