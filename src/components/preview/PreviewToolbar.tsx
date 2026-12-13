import {
  AlignBottomSimple,
  ArrowsLeftRight,
  Selection,
  SlidersHorizontal,
  Sparkle,
  TextT,
} from '@phosphor-icons/react';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';

export interface PreviewTestSuite {
  id: string;
  label: string;
  labelAr: string;
  text: string;
}

interface PreviewToolbarProps {
  testSuites: PreviewTestSuite[];
  sampleText: string;
  zoomHeightPx: number;
  showMetricGuides: boolean;
  showAdvanceBoxes: boolean;
  preferAlternates: boolean;
  enableStylisticAlternates: boolean;
  showSystemReference: boolean;
  showShapingPanel: boolean;
  hasKerningAction: boolean;
  onSelectSuiteText: (text: string) => void;
  onToggleMetricGuides: () => void;
  onToggleAdvanceBoxes: () => void;
  onTogglePreferAlternates: () => void;
  onToggleSystemReference: () => void;
  onSetZoomHeightPx: (val: number) => void;
  onOpenKerning?: () => void;
  onToggleShapingPanel: () => void;
}

export function PreviewToolbar({
  testSuites,
  sampleText,
  zoomHeightPx,
  showMetricGuides,
  showAdvanceBoxes,
  preferAlternates,
  enableStylisticAlternates,
  showSystemReference,
  showShapingPanel,
  hasKerningAction,
  onSelectSuiteText,
  onToggleMetricGuides,
  onToggleAdvanceBoxes,
  onTogglePreferAlternates,
  onToggleSystemReference,
  onSetZoomHeightPx,
  onOpenKerning,
  onToggleShapingPanel,
}: PreviewToolbarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3A3E47]">
      <h1 className="text-base font-semibold text-[#DCE0E8]">
        {tr('Shaping & Preview', 'الربط والمعاينة')}
      </h1>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex p-0.5 bg-[#1B1E24] border border-[#434853] rounded-none me-1 gap-0.5">
          {testSuites.map((suite) => (
            <button
              key={suite.id}
              type="button"
              data-testid={`preview-suite-${suite.id}`}
              onClick={() => onSelectSuiteText(suite.text)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap ${
                sampleText === suite.text
                  ? 'studio-btn-active'
                  : 'studio-btn text-[#B8BEC9]'
              }`}
            >
              {locale === 'ar' ? suite.labelAr : suite.label}
            </button>
          ))}
        </div>

        <StudioTooltip label={tr('Toggle Metric Lines', 'إظهار/إخفاء خطوط المقاييس')} side="bottom">
          <button
            type="button"
            aria-label={tr('Metrics', 'المقاييس')}
            aria-pressed={showMetricGuides}
            onClick={onToggleMetricGuides}
            className={`w-7 h-7 flex items-center justify-center rounded-none cursor-pointer ${
              showMetricGuides ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <AlignBottomSimple weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Toggle Advance Width Boxes', 'إظهار/إخفاء صناديق العرض')} side="bottom">
          <button
            type="button"
            aria-label={tr('Advance Boxes', 'صناديق العرض')}
            aria-pressed={showAdvanceBoxes}
            onClick={onToggleAdvanceBoxes}
            className={`w-7 h-7 flex items-center justify-center rounded-none cursor-pointer ${
              showAdvanceBoxes ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Selection weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Prefer Stylistic Alternates (salt)', 'تفضيل البدائل الأسلوبية (salt)')} side="bottom">
          <button
            type="button"
            aria-label={tr('Alternates (salt)', 'البدائل (salt)')}
            disabled={!enableStylisticAlternates}
            aria-pressed={preferAlternates}
            onClick={onTogglePreferAlternates}
            className={`w-7 h-7 flex items-center justify-center rounded-none ${
              !enableStylisticAlternates
                ? 'bg-[#1B1E24] border border-[#3A3E47] text-[#525866] cursor-not-allowed'
                : preferAlternates
                  ? 'studio-btn-active cursor-pointer'
                  : 'studio-btn cursor-pointer'
            }`}
          >
            <Sparkle weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Toggle System Font Comparison', 'مقارنة مع خط النظام')} side="bottom">
          <button
            type="button"
            aria-label={tr('System Reference', 'مرجع خط النظام')}
            aria-pressed={showSystemReference}
            onClick={onToggleSystemReference}
            className={`w-7 h-7 flex items-center justify-center rounded-none cursor-pointer ${
              showSystemReference ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <TextT weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Specimen Scale', 'حجم العينة')} side="bottom">
          <div className="flex items-center px-2 h-7 bg-[#1B1E24] border border-[#434853] rounded-none">
            <input
              id="preview-canvas-height"
              type="range"
              dir="ltr"
              min={140}
              max={320}
              value={zoomHeightPx}
              aria-label={tr('Specimen scale', 'حجم العينة')}
              onChange={(e) => onSetZoomHeightPx(Number(e.target.value))}
              className="w-20 studio-range"
            />
          </div>
        </StudioTooltip>

        {hasKerningAction && onOpenKerning && (
          <StudioTooltip label={tr('Open Arabic Kerning Editor', 'فتح محرر التقارب العربي')} side="bottom">
            <button
              type="button"
              data-testid="preview-open-kerning"
              onClick={onOpenKerning}
              aria-label={tr('Open Kerning Editor', 'فتح محرر التقارب')}
              className="studio-btn-elevated w-7 h-7 flex items-center justify-center rounded-none cursor-pointer"
            >
              <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        )}

        <StudioTooltip label={tr('Shaping Presets & Features', 'إعدادات الربط والميزات')} side="bottom">
          <button
            type="button"
            data-testid="preview-toggle-shaping"
            aria-expanded={showShapingPanel}
            aria-pressed={showShapingPanel}
            onClick={onToggleShapingPanel}
            aria-label={tr('Configure Shaping', 'إعدادات الربط')}
            className={`h-7 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
              showShapingPanel ? 'studio-btn-active' : 'studio-btn-elevated'
            }`}
          >
            <SlidersHorizontal weight="fill" className="w-3.5 h-3.5" />
            <span>{tr('Shaping Config', 'إعدادات الربط')}</span>
          </button>
        </StudioTooltip>
      </div>
    </div>
  );
}
