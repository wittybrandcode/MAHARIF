import { useMemo, type FormEvent } from 'react';
import { ArrowCounterClockwise, FloppyDisk } from '@phosphor-icons/react';
import type { FontMetrics } from '../../domain/types';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { NumericScrubberInput } from '../ui/NumericScrubberInput';
import { SplitPaneContainer } from '../ui/SplitPaneContainer';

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
  metricErrors: Record<string, string>;
  metricsDirty: boolean;
  onFieldChange: (field: keyof Omit<FontMetrics, 'unitsPerEm'>, raw: string) => void;
  onResetDefaults: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function GlobalMetricsEditorCard({
  draftMetrics,
  metricErrors,
  metricsDirty,
  onFieldChange,
  onResetDefaults,
  onSubmit,
}: GlobalMetricsEditorCardProps) {
  const { locale, tr } = useUiLocale();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');

  const diagramGeometry = useMemo(() => {
    const dm = draftMetrics;
    const topY = Math.max(dm.topMarkZoneTop, dm.ascender) + dm.unitsPerEm * 0.14;
    const bottomY = Math.min(dm.bottomMarkZoneBottom, dm.descender) - dm.unitsPerEm * 0.14;
    const span = Math.max(200, topY - bottomY);
    const svgH = 270;
    const toSvgY = (fontY: number) => ((topY - fontY) / span) * (svgH - 28) + 14;
    const ascSvg = toSvgY(dm.ascender);
    const capSvg = toSvgY(dm.capHeight);
    const capOffset = Math.abs(capSvg - ascSvg) < 16 ? 10 : -4;
    return {
      svgH,
      topMarkTop: toSvgY(dm.topMarkZoneTop),
      topMarkBottom: toSvgY(dm.topMarkZoneBottom),
      bottomMarkTop: toSvgY(dm.bottomMarkZoneTop),
      bottomMarkBottom: toSvgY(dm.bottomMarkZoneBottom),
      ascender: ascSvg,
      capHeight: capSvg,
      capOffset,
      arabicBody: toSvgY(dm.arabicBodyHeight),
      baseline: toSvgY(dm.baseline),
      descender: toSvgY(dm.descender),
    };
  }, [draftMetrics]);

  const metricsGridPane = (
    <div className="min-w-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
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

      {GLOBAL_METRIC_FIELDS.map(({ field, label, labelAr, hint, hintAr }) => (
        <div
          key={field}
          className="space-y-0.5 bg-[#16181D] border border-[#3A3E47] rounded-none px-2.5 py-2"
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
      ))}
    </div>
  );

  const diagramPane = (
    <div className="h-full flex flex-col justify-between">
      <div className="flex items-center justify-between text-[10px] font-mono text-[#8E95A2] mb-2">
        <span>{tr('Mark Zones', 'نطاق التشكيل')}</span>
        <span dir="ltr" className="tabular-nums text-[#8CC63F]">
          {draftMetrics.topMarkZoneBottom}–{draftMetrics.topMarkZoneTop}
        </span>
      </div>
      <div dir="ltr" className="flex-1 min-h-[210px] bg-[#16181D] border border-[#3A3E47] p-2 flex items-center">
        <svg
          data-testid="global-metrics-diagram"
          viewBox={`0 0 320 ${diagramGeometry.svgH}`}
          className="w-full h-[220px] block"
          role="img"
          aria-label={tr(
            'Live Arabic vertical metrics and mark zones diagram',
            'مخطط المقاييس الرأسية ونطاقات التشكيل العربي',
          )}
        >
          <rect
            x={10}
            y={Math.min(diagramGeometry.topMarkTop, diagramGeometry.topMarkBottom)}
            width={300}
            height={Math.max(4, Math.abs(diagramGeometry.topMarkBottom - diagramGeometry.topMarkTop))}
            fill="rgba(140, 198, 63, 0.10)"
            stroke="#8CC63F"
            strokeOpacity={0.4}
            strokeDasharray="3 3"
          />
          <rect
            x={10}
            y={Math.min(diagramGeometry.bottomMarkTop, diagramGeometry.bottomMarkBottom)}
            width={300}
            height={Math.max(4, Math.abs(diagramGeometry.bottomMarkBottom - diagramGeometry.bottomMarkTop))}
            fill="rgba(140, 198, 63, 0.08)"
            stroke="#8CC63F"
            strokeOpacity={0.35}
            strokeDasharray="3 3"
          />

          {[
            { y: diagramGeometry.ascender, dy: -4, label: `Asc ${draftMetrics.ascender}`, color: '#B8BEC9', align: 'left' },
            { y: diagramGeometry.arabicBody, dy: -4, label: `Body ${draftMetrics.arabicBodyHeight}`, color: '#8CC63F', align: 'left' },
            { y: diagramGeometry.capHeight, dy: diagramGeometry.capOffset, label: `Cap ${draftMetrics.capHeight}`, color: '#8E95A2', align: 'right' },
            { y: diagramGeometry.baseline, dy: -4, label: `Base ${draftMetrics.baseline}`, color: '#ECEFF4', align: 'left' },
            { y: diagramGeometry.descender, dy: -4, label: `Desc ${draftMetrics.descender}`, color: '#8E95A2', align: 'left' },
          ].map((line, i) => (
            <g key={i}>
              <line
                x1={10}
                y1={line.y}
                x2={310}
                y2={line.y}
                stroke={line.color}
                strokeOpacity={0.7}
                strokeWidth={line.color === '#ECEFF4' ? 1.5 : 1}
              />
              <text
                x={line.align === 'left' ? 16 : 304}
                y={line.y + line.dy}
                textAnchor={line.align === 'left' ? 'start' : 'end'}
                fill={line.color}
                fontSize={9}
                fontFamily="IBM Plex Mono, monospace"
              >
                {line.label}
              </text>
            </g>
          ))}

          <text
            x={170}
            y={diagramGeometry.baseline}
            textAnchor="middle"
            fill="#DCE0E8"
            fillOpacity={0.26}
            fontSize={Math.max(40, Math.min(86, diagramGeometry.baseline - diagramGeometry.arabicBody + 22))}
            fontFamily="Noto Naskh Arabic, serif"
          >
            بَ
          </text>
        </svg>
      </div>
    </div>
  );

  return (
    <form
      onSubmit={onSubmit}
      data-testid="global-metrics-section"
      className="bg-[#242830] border border-[#434853] rounded-none p-3.5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#DCE0E8]">
            {tr('Vertical Metrics', 'المقاييس الرأسية')} ({draftMetrics.unitsPerEm} UPM)
          </h2>
          <span className="text-[11px] font-mono text-[#8E95A2]">
            · {tr('Baseline', 'السطر')} {draftMetrics.baseline}u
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
          storageKey="maharif-split-metrics-diagram"
          testId="split-metrics-diagram"
          direction="horizontal"
          primarySide="end"
          defaultPrimarySize={380}
          minPrimarySize={300}
          maxPrimarySize={580}
          collapsible
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          secondary={<div className="pe-2">{metricsGridPane}</div>}
          primary={<div className="ps-3 h-full">{diagramPane}</div>}
        />
      ) : (
        <div className="space-y-4">
          {metricsGridPane}
          <div className="pt-3 border-t border-[#3A3E47]">{diagramPane}</div>
        </div>
      )}
    </form>
  );
}
