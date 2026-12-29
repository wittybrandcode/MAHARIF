import {
  ArrowClockwise,
  ArrowsLeftRight,
  Moon,
  PushPin,
  Sun,
} from '@phosphor-icons/react';
import { useState } from 'react';
import {
  clampComparisonFontSize,
  COMPARISON_FONT_SIZE_MAX,
  COMPARISON_FONT_SIZE_MIN,
  COMPARISON_FONT_SIZE_PRESETS,
  type ComparisonStudioMode,
} from '../../domain/previewStudioEngine';
import { useUiLocale } from '../../i18n/uiLocale';
import type {
  LocalFontProofState,
  VariableFontProofState,
} from '../../services/localFontProof';
import type { LocalHarfBuzzShapeResult } from '../../services/localHarfBuzzShaper';

interface PinnedBeforeSnapshot {
  text: string;
  cssFeatures: string;
  glyphCount: number | null;
  totalAdvanceWidth: number | null;
}

interface PreviewComparisonStudioProps {
  sampleText: string;
  compareMode: ComparisonStudioMode;
  compareSizePx: number;
  isVfMode: boolean;
  activeProof: LocalFontProofState | null;
  activeVariableProof: VariableFontProofState | null;
  buildingLocalFont: boolean;
  cssAfter: string;
  cssBeforeRaw: string;
  liveVariationSettingsCss?: string;
  clampedWeight?: number;
  harfBuzzAfter: LocalHarfBuzzShapeResult | null;
  harfBuzzBefore: LocalHarfBuzzShapeResult | null;
  onChangeMode: (mode: ComparisonStudioMode) => void;
  onChangeSizePx: (sizePx: number) => void;
  onBuildLiveFont: () => void;
}

const LINE_HEIGHT_OPTIONS = [1.3, 1.6, 1.9] as const;

function getOpticalSizeBand(sizePx: number): { en: string; ar: string; range: string } {
  if (sizePx <= 16) {
    return { en: 'Micro UI', ar: 'أحجام واجهة دقيقة', range: '12–16px' };
  }
  if (sizePx <= 36) {
    return { en: 'Editorial Body', ar: 'متن تحريري', range: '18–36px' };
  }
  if (sizePx <= 64) {
    return { en: 'Subhead', ar: 'عنوان فرعي', range: '40–64px' };
  }
  return { en: 'Display Poster', ar: 'عنوان عرضي كبير', range: '72–120px' };
}

export function PreviewComparisonStudio({
  sampleText,
  compareMode,
  compareSizePx,
  isVfMode,
  activeProof,
  activeVariableProof,
  buildingLocalFont,
  cssAfter,
  cssBeforeRaw,
  liveVariationSettingsCss,
  clampedWeight,
  harfBuzzAfter,
  harfBuzzBefore,
  onChangeMode,
  onChangeSizePx,
  onBuildLiveFont,
}: PreviewComparisonStudioProps) {
  const { locale, tr } = useUiLocale();
  const [lineHeight, setLineHeight] = useState<number>(1.6);
  const [pinnedBefore, setPinnedBefore] = useState<PinnedBeforeSnapshot | null>(null);

  const resolvedFontFamily = isVfMode
    ? activeVariableProof?.loaded
      ? `"${activeVariableProof.fontFamily}", sans-serif`
      : null
    : activeProof?.loaded
      ? `"${activeProof.fontFamily}", sans-serif`
      : null;

  const fontLoaded = Boolean(resolvedFontFamily);
  const effectiveFontFamily = resolvedFontFamily ?? 'var(--font-arabic-specimen, sans-serif)';
  const sizePx = clampComparisonFontSize(compareSizePx);
  const sizeBand = getOpticalSizeBand(sizePx);

  const beforeText = pinnedBefore ? pinnedBefore.text : sampleText;
  const beforeCss = pinnedBefore ? pinnedBefore.cssFeatures : cssBeforeRaw;
  const beforeGlyphCount = pinnedBefore
    ? pinnedBefore.glyphCount
    : (harfBuzzBefore?.glyphs.length ?? null);
  const beforeAdvance = pinnedBefore
    ? pinnedBefore.totalAdvanceWidth
    : (harfBuzzBefore?.totalAdvanceWidth ?? null);

  const afterGlyphCount = harfBuzzAfter?.glyphs.length ?? null;
  const afterAdvance = harfBuzzAfter?.totalAdvanceWidth ?? null;
  const advanceDelta =
    beforeAdvance !== null && afterAdvance !== null ? afterAdvance - beforeAdvance : null;

  const handleTogglePinBefore = () => {
    if (pinnedBefore) {
      setPinnedBefore(null);
      return;
    }
    setPinnedBefore({
      text: sampleText,
      cssFeatures: cssAfter,
      glyphCount: afterGlyphCount,
      totalAdvanceWidth: afterAdvance,
    });
  };

  const baseSpecimenStyle = {
    fontFamily: effectiveFontFamily,
    fontSize: `${sizePx}px`,
    lineHeight,
    ...(isVfMode && liveVariationSettingsCss
      ? {
          fontWeight: clampedWeight,
          fontVariationSettings: liveVariationSettingsCss,
        }
      : {}),
  };

  return (
    <section
      data-testid="preview-comparison-studio"
      className="bg-surface-panel border border-white/[0.08] rounded-none overflow-hidden"
    >
      {/* Header Controls Bar */}
      <div className="px-3.5 py-2.5 border-b border-white/[0.07] bg-surface-well/50 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[11.5px] font-semibold tracking-tight text-ink-bright">
            {tr('Side-by-Side Comparison', 'المقارنة جنباً إلى جنب')}
          </span>

          <div className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5">
            <button
              type="button"
              data-testid="compare-mode-light_dark"
              aria-pressed={compareMode === 'light_dark'}
              onClick={() => onChangeMode('light_dark')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-none cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                compareMode === 'light_dark'
                  ? 'bg-surface-elevated text-ink-bright'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              <Sun className="w-3 h-3" />
              <span>{tr('Light / Dark', 'فاتح / داكن')}</span>
            </button>
            <button
              type="button"
              data-testid="compare-mode-before_after"
              aria-pressed={compareMode === 'before_after'}
              onClick={() => onChangeMode('before_after')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-none cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                compareMode === 'before_after'
                  ? 'bg-surface-elevated text-ink-bright'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              <ArrowsLeftRight className="w-3 h-3" />
              <span>{tr('Before / After', 'قبل / بعد')}</span>
            </button>
          </div>

          {compareMode === 'before_after' && (
            <button
              type="button"
              data-testid="compare-pin-before"
              aria-pressed={Boolean(pinnedBefore)}
              onClick={handleTogglePinBefore}
              className={`px-2.5 py-1 text-[11px] rounded-none border cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                pinnedBefore
                  ? 'bg-accent-primary/15 border-accent-primary/45 text-accent-bright'
                  : 'studio-btn text-ink-secondary'
              }`}
            >
              <PushPin weight={pinnedBefore ? 'fill' : 'regular'} className="w-3 h-3" />
              <span>
                {pinnedBefore
                  ? tr('Unpin Reference', 'إلغاء تثبيت المرجع')
                  : tr('Pin Current as Before', 'تثبيت الحالة كـ «قبل»')}
              </span>
            </button>
          )}
        </div>

        {/* Font Size 12px–120px & Leading Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-2.5 py-1 bg-surface-input border border-white/[0.08] rounded-none">
            <span className="text-[10.5px] text-ink-subtle whitespace-nowrap">
              {tr('Size', 'الحجم')}
            </span>
            <input
              type="range"
              dir="ltr"
              data-testid="compare-size-slider"
              aria-label={tr('Comparison font size (12px to 120px)', 'حجم خط المقارنة من 12 إلى 120 بكسل')}
              min={COMPARISON_FONT_SIZE_MIN}
              max={COMPARISON_FONT_SIZE_MAX}
              value={sizePx}
              onChange={(e) => onChangeSizePx(clampComparisonFontSize(Number(e.target.value)))}
              className="w-24 studio-range"
            />
            <span
              dir="ltr"
              data-testid="compare-size-readout"
              className="text-[11px] font-mono tabular-nums text-accent-soft min-w-[38px] text-end"
            >
              {sizePx}px
            </span>
          </div>

          <div
            dir="ltr"
            className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
          >
            {COMPARISON_FONT_SIZE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                data-testid={`compare-size-preset-${preset}`}
                aria-pressed={sizePx === preset}
                onClick={() => onChangeSizePx(preset)}
                className={`px-1.5 py-0.5 text-[10.5px] font-mono tabular-nums rounded-none cursor-pointer transition-colors ${
                  sizePx === preset
                    ? 'bg-accent-primary/20 text-accent-bright font-semibold'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div
            dir="ltr"
            className="inline-flex items-center p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
          >
            {LINE_HEIGHT_OPTIONS.map((lh) => (
              <button
                key={lh}
                type="button"
                aria-label={`${tr('Line height', 'ارتفاع السطر')} ${lh}`}
                aria-pressed={lineHeight === lh}
                onClick={() => setLineHeight(lh)}
                className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded-none cursor-pointer transition-colors ${
                  lineHeight === lh
                    ? 'bg-surface-elevated text-ink-bright'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {lh.toFixed(1)}×
              </button>
            ))}
          </div>

          {!fontLoaded && (
            <button
              type="button"
              data-testid="compare-compile-font-btn"
              disabled={buildingLocalFont}
              onClick={onBuildLiveFont}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-none border border-accent-primary/50 bg-accent-primary/15 text-accent-bright hover:bg-accent-primary/25 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <ArrowClockwise
                className={`w-3 h-3 ${buildingLocalFont ? 'animate-spin' : ''}`}
              />
              <span>
                {buildingLocalFont
                  ? tr('Compiling…', 'جارٍ التجميع…')
                  : tr('Build Live Font', 'تجميع الخط الحي')}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Dual Side-by-Side Comparison Panes */}
      {compareMode === 'light_dark' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-px bg-white/[0.08]">
          {/* Pane A: Obsidian Dark */}
          <div
            data-testid="compare-pane-dark"
            className="bg-surface-canvas text-ink-bright flex flex-col min-w-0"
          >
            <div className="px-4 py-2 border-b border-white/[0.06] flex items-center justify-between gap-2 text-[10.5px]">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary font-medium">
                <Moon className="w-3 h-3 text-accent-soft" />
                <span>{tr('Dark Surface', 'خلفية داكنة')}</span>
              </span>
              <span dir="ltr" className="font-mono tabular-nums text-ink-subtle">
                {sizePx}px · {lineHeight.toFixed(1)}×
              </span>
            </div>
            <div className="px-6 py-7 min-h-[168px] flex items-center overflow-x-auto">
              <div
                dir="rtl"
                style={{
                  ...baseSpecimenStyle,
                  fontFeatureSettings: cssAfter,
                  fontVariantLigatures: 'common-ligatures contextual',
                }}
                className="w-full text-right text-ink-bright break-words select-text"
              >
                {sampleText}
              </div>
            </div>
          </div>

          {/* Pane B: Paper Light */}
          <div
            data-testid="compare-pane-light"
            className="bg-stone-50 text-zinc-950 flex flex-col min-w-0"
          >
            <div className="px-4 py-2 border-b border-stone-200 flex items-center justify-between gap-2 text-[10.5px]">
              <span className="inline-flex items-center gap-1.5 text-zinc-800 font-medium">
                <Sun className="w-3 h-3 text-amber-600" />
                <span>{tr('Light Surface', 'خلفية فاتحة')}</span>
              </span>
              <span dir="ltr" className="font-mono tabular-nums text-zinc-500">
                {sizePx}px · {lineHeight.toFixed(1)}×
              </span>
            </div>
            <div className="px-6 py-7 min-h-[168px] flex items-center overflow-x-auto">
              <div
                dir="rtl"
                style={{
                  ...baseSpecimenStyle,
                  fontFeatureSettings: cssAfter,
                  fontVariantLigatures: 'common-ligatures contextual',
                }}
                className="w-full text-right text-zinc-950 break-words select-text"
              >
                {sampleText}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-px bg-white/[0.08]">
          {/* Pane A: Before (Raw Shaping / Pinned Reference) */}
          <div
            data-testid="compare-pane-before"
            className="bg-surface-canvas text-ink-bright flex flex-col min-w-0"
          >
            <div className="px-4 py-2 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
              <span className="text-ink-muted font-medium">
                {pinnedBefore
                  ? tr('Before — Pinned Reference', 'قبل — مرجع مثبّت')
                  : tr('Before — Raw (OpenType Off)', 'قبل — تشكيل خام (الميزات معطّلة)')}
              </span>
              {beforeGlyphCount !== null && beforeAdvance !== null && (
                <span
                  dir="ltr"
                  data-testid="compare-before-metrics"
                  className="font-mono tabular-nums text-ink-subtle"
                >
                  {beforeGlyphCount}g · {beforeAdvance}u
                </span>
              )}
            </div>
            <div className="px-6 py-7 min-h-[168px] flex items-center overflow-x-auto">
              <div
                dir="rtl"
                style={{
                  ...baseSpecimenStyle,
                  fontFeatureSettings: beforeCss,
                  fontVariantLigatures: pinnedBefore ? 'common-ligatures contextual' : 'none',
                }}
                className="w-full text-right text-ink-primary break-words select-text"
              >
                {beforeText}
              </div>
            </div>
          </div>

          {/* Pane B: After (Live OpenType Active) */}
          <div
            data-testid="compare-pane-after"
            className="bg-surface-canvas text-ink-bright flex flex-col min-w-0"
          >
            <div className="px-4 py-2 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
              <span className="text-accent-soft font-medium">
                {tr('After — Active OpenType', 'بعد — ميزات OpenType مفعّلة')}
              </span>
              {afterGlyphCount !== null && afterAdvance !== null && (
                <span
                  dir="ltr"
                  data-testid="compare-after-metrics"
                  className="font-mono tabular-nums text-ink-secondary"
                >
                  {afterGlyphCount}g · {afterAdvance}u
                  {advanceDelta !== null && advanceDelta !== 0 ? (
                    <span className="ms-1.5 text-accent-soft">
                      (Δ {advanceDelta > 0 ? `+${advanceDelta}` : advanceDelta}u)
                    </span>
                  ) : null}
                </span>
              )}
            </div>
            <div className="px-6 py-7 min-h-[168px] flex items-center overflow-x-auto">
              <div
                dir="rtl"
                style={{
                  ...baseSpecimenStyle,
                  fontFeatureSettings: cssAfter,
                  fontVariantLigatures: 'common-ligatures contextual',
                }}
                className="w-full text-right text-ink-bright break-words select-text"
              >
                {sampleText}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optical Size Band Footer */}
      <div className="px-3.5 py-1.5 border-t border-white/[0.07] bg-surface-well/30 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-subtle">
        <span className="inline-flex items-center gap-1.5">
          <span>{locale === 'ar' ? sizeBand.ar : sizeBand.en}</span>
          <span dir="ltr" className="font-mono tabular-nums text-ink-muted">
            ({sizeBand.range})
          </span>
        </span>
        <span dir="ltr" className="font-mono tabular-nums text-ink-muted">
          {fontLoaded
            ? isVfMode
              ? 'Live VF · HarfBuzz'
              : `Live ${activeProof?.result.format.toUpperCase() ?? 'OTF'} · HarfBuzz`
            : tr('System fallback until font proof loads', 'خط النظام مؤقتاً حتى يكتمل التجميع')}
        </span>
      </div>
    </section>
  );
}
