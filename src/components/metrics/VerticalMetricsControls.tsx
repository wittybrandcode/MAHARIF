import {
  Eye,
  EyeSlash,
  GridFour,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
} from '@phosphor-icons/react';
import {
  ARABIC_METRIC_PRESETS,
  buildArabicMetricPreset,
  type ArabicMetricPresetId,
  type selectVerticalSpecimenGlyphs,
} from '../../domain/metricsRulerEngine';
import type { FontMetrics } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { StudioSegmentedControl } from '../ui/StudioSegmentedControl';
import type { StageZoomMode } from './verticalMetricsStageHelpers';

type SpecimenData = ReturnType<typeof selectVerticalSpecimenGlyphs>;

export interface VerticalMetricsTopControlsProps {
  metrics: FontMetrics;
  activePresetId: ArabicMetricPresetId | null;
  zoomMode: StageZoomMode;
  showMarkZones: boolean;
  showGrid: boolean;
  onApplyPreset: (nextMetrics: FontMetrics, presetId: ArabicMetricPresetId) => void;
  onChangeZoomMode: (mode: StageZoomMode) => void;
  onToggleMarkZones: () => void;
  onToggleGrid: () => void;
}

export function VerticalMetricsTopControls({
  metrics,
  activePresetId,
  zoomMode,
  showMarkZones,
  showGrid,
  onApplyPreset,
  onChangeZoomMode,
  onToggleMarkZones,
  onToggleGrid,
}: VerticalMetricsTopControlsProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="flex flex-wrap items-center justify-between gap-2 bg-surface-base border border-white/[0.07] rounded-none px-2.5 py-1.5"
    >
      {/* Arabic Proportions Presets */}
      <div
        role="group"
        aria-label={tr('Arabic metric presets', 'قوالب النسب العربية')}
        className="flex flex-wrap items-center gap-1"
      >
        {ARABIC_METRIC_PRESETS.map((preset) => {
          const isActive = activePresetId === preset.id;
          return (
            <StudioTooltip
              key={preset.id}
              label={locale === 'ar' ? preset.descriptionAr : preset.descriptionEn}
              side="top"
            >
              <button
                type="button"
                data-testid={`metric-preset-${preset.id}`}
                aria-pressed={isActive}
                onClick={() => {
                  const next = buildArabicMetricPreset(preset.id, metrics.unitsPerEm);
                  onApplyPreset(next, preset.id);
                }}
                className={`px-2 py-1 text-[11px] font-medium rounded-none transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  isActive
                    ? 'bg-accent-primary/[0.12] border-accent-primary/45 text-ink-bright'
                    : 'bg-surface-panel border-white/[0.07] text-ink-secondary hover:text-ink-bright hover:border-white/[0.16]'
                }`}
              >
                {locale === 'ar' ? preset.shortNameAr : preset.shortNameEn}
              </button>
            </StudioTooltip>
          );
        })}
      </div>

      {/* Zoom & Visual Layer Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <StudioSegmentedControl
          dir="ltr"
          size="2xs"
          value={zoomMode}
          onChange={onChangeZoomMode}
          ariaLabel={tr('Ruler zoom', 'تكبير المسطرة')}
          options={[
            { value: 'fit', label: tr('Fit', 'ملاءمة'), testId: 'metrics-stage-zoom-fit' },
            { value: '100', label: '100%', testId: 'metrics-stage-zoom-100' },
            { value: '150', label: '150%', testId: 'metrics-stage-zoom-150' },
          ]}
        />

        <StudioTooltip
          label={tr('Toggle Tashkeel mark zones', 'إظهار/إخفاء نطاقات التشكيل')}
          side="top"
        >
          <button
            type="button"
            data-testid="metrics-stage-toggle-marks"
            aria-pressed={showMarkZones}
            aria-label={tr('Toggle mark zones', 'إظهار أو إخفاء نطاقات التشكيل')}
            onClick={onToggleMarkZones}
            className={`p-1 border rounded-none cursor-pointer transition-colors ${
              showMarkZones
                ? 'bg-surface-elevated border-white/[0.16] text-ink-bright'
                : 'bg-surface-input border-white/[0.07] text-ink-subtle hover:text-ink-primary'
            }`}
          >
            {showMarkZones ? (
              <Eye weight="bold" className="w-3.5 h-3.5" />
            ) : (
              <EyeSlash weight="bold" className="w-3.5 h-3.5" />
            )}
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Toggle fine UPM grid', 'إظهار/إخفاء الشبكة الدقيقة')} side="top">
          <button
            type="button"
            data-testid="metrics-stage-toggle-grid"
            aria-pressed={showGrid}
            aria-label={tr('Toggle fine grid', 'إظهار أو إخفاء الشبكة')}
            onClick={onToggleGrid}
            className={`p-1 border rounded-none cursor-pointer transition-colors ${
              showGrid
                ? 'bg-surface-elevated border-white/[0.16] text-ink-bright'
                : 'bg-surface-input border-white/[0.07] text-ink-subtle hover:text-ink-primary'
            }`}
          >
            <GridFour weight="bold" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <div className="hidden sm:flex items-center gap-0.5">
          <StudioTooltip label={tr('Zoom out', 'تصغير')} side="top">
            <button
              type="button"
              aria-label={tr('Zoom out ruler', 'تصغير المسطرة')}
              onClick={() => onChangeZoomMode(zoomMode === '150' ? '100' : 'fit')}
              className="p-1 bg-surface-input border border-white/[0.07] text-ink-subtle hover:text-ink-primary rounded-none cursor-pointer"
            >
              <MagnifyingGlassMinus className="w-3 h-3" />
            </button>
          </StudioTooltip>
          <StudioTooltip label={tr('Zoom in', 'تكبير')} side="top">
            <button
              type="button"
              aria-label={tr('Zoom in ruler', 'تكبير المسطرة')}
              onClick={() => onChangeZoomMode(zoomMode === 'fit' ? '100' : '150')}
              className="p-1 bg-surface-input border border-white/[0.07] text-ink-subtle hover:text-ink-primary rounded-none cursor-pointer"
            >
              <MagnifyingGlassPlus className="w-3 h-3" />
            </button>
          </StudioTooltip>
        </div>
      </div>
    </div>
  );
}

export interface VerticalMetricsSummaryBarProps {
  totalEmSpan: number;
  bodyRatioPct: number;
  specimen: SpecimenData;
}

export function VerticalMetricsSummaryBar({
  totalEmSpan,
  bodyRatioPct,
  specimen,
}: VerticalMetricsSummaryBarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-muted px-0.5"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span>
          {tr('Vertical Span', 'المدى الرأسي')}{' '}
          <strong dir="ltr" className="font-mono tabular-nums text-ink-primary font-medium">
            {totalEmSpan}u
          </strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {tr('Body / Asc', 'الجسم / الصاعد')}{' '}
          <strong dir="ltr" className="font-mono tabular-nums text-accent-primary font-medium">
            {bodyRatioPct}%
          </strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {tr('Drag guides', 'اسحب الخطوط')}{' '}
          <span dir="ltr" className="font-mono text-[10px] text-ink-subtle">
            (Shift 10u · Alt 1u)
          </span>
        </span>
      </div>

      {specimen.hasRealArtwork && specimen.maxInkY !== null && specimen.minInkY !== null && (
        <div className="flex items-center gap-2">
          <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
            Ink {specimen.minInkY}..{specimen.maxInkY}u
          </span>
          {specimen.overflowCount > 0 && (
            <span className="text-status-danger font-medium">
              {tr(
                `${specimen.overflowCount} glyph(s) exceed bounds`,
                `${specimen.overflowCount} محرف يتجاوز الحدود`,
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
