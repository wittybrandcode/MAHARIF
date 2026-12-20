import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle,
  Eye,
  GridFour,
  Moon,
  Sun,
  Warning,
  WarningCircle,
} from '@phosphor-icons/react';
import { shapeArabicTextForPreview } from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import { ShapedArabicPreviewLine } from './primitives';
import {
  buildSmallSizeProofReport,
  inspectGlyphAtMicroSize,
  MICRO_PROOF_PRESETS,
  MICRO_PROOF_SIZES,
  type GlyphMicroSizeAnalysis,
  type MicroLegibilityRisk,
  type MicroProofSizePx,
} from '../../domain/smallSizeProof';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import type { LocalFontProofState } from '../../services/localFontProof';
import { STUDIO_TEXT_INPUT_BASE } from '../ui/studioFieldClasses';

export interface SmallSizeProofPanelProps {
  project: FontProject;
  sampleText: string;
  activeProof: LocalFontProofState | null;
  fontFeatureSettings: string;
  activeFeatures: readonly string[];
  preferAlternates: boolean;
  onChangeSampleText: (text: string) => void;
  onOpenGlyph: (glyphId: string) => void;
}

type SurfaceTheme = 'split' | 'light' | 'dark';

function PixelGridCanvas({
  analysis,
  isDark,
}: {
  analysis: GlyphMicroSizeAnalysis;
  isDark: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !analysis.bitmap) return;
    const { width, height, pixels } = analysis.bitmap;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(width, height);
    const bgR = isDark ? 15 : 247;
    const bgG = isDark ? 18 : 248;
    const bgB = isDark ? 24 : 250;
    const fgR = isDark ? 243 : 16;
    const fgG = isDark ? 245 : 20;
    const fgB = isDark ? 249 : 26;

    for (let i = 0; i < width * height; i += 1) {
      const a = pixels[i] / 255;
      const o = i * 4;
      img.data[o] = Math.round(bgR * (1 - a) + fgR * a);
      img.data[o + 1] = Math.round(bgG * (1 - a) + fgG * a);
      img.data[o + 2] = Math.round(bgB * (1 - a) + fgB * a);
      img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [analysis.bitmap, isDark]);

  if (!analysis.bitmap) {
    return (
      <div className="w-[84px] h-[84px] rounded-none border border-dashed border-white/[0.12] flex items-center justify-center text-2xl text-ink-dim">
        {analysis.referenceDisplay}
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid={`micro-pixel-canvas-${analysis.productionName}`}
      className="w-[88px] h-[88px] rounded-none border border-white/[0.12]"
      style={{ imageRendering: 'pixelated' }}
    />
  );
}

function RiskBadge({
  risk,
  isArabic,
  isEmpty = false,
}: {
  risk: MicroLegibilityRisk;
  isArabic: boolean;
  isEmpty?: boolean;
}) {
  if (isEmpty) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-none bg-white/[0.06] text-ink-muted text-[10px] font-medium">
        {isArabic ? 'فارغ' : 'Empty'}
      </span>
    );
  }
  if (risk === 'crowded') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none bg-status-danger-surface/80 text-status-danger-soft text-[10px] font-medium">
        <WarningCircle size={11} weight="fill" />
        {isArabic ? 'مزدحم' : 'Crowded'}
      </span>
    );
  }
  if (risk === 'watch') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none bg-[#4A3B14]/80 text-status-warn-soft text-[10px] font-medium">
        <Warning size={11} weight="fill" />
        {isArabic ? 'مراجعة' : 'Watch'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none bg-[#20331A]/90 text-accent-soft text-[10px] font-medium">
      <CheckCircle size={11} weight="fill" />
      {isArabic ? 'واضح' : 'Clear'}
    </span>
  );
}


export function SmallSizeProofPanel({
  project,
  sampleText,
  activeProof,
  fontFeatureSettings,
  activeFeatures,
  preferAlternates,
  onChangeSampleText,
  onOpenGlyph,
}: SmallSizeProofPanelProps) {
  const { locale, tr } = useUiLocale();
  const isArabic = locale === 'ar';
  const [surface, setSurface] = useState<SurfaceTheme>('split');
  const [targetPx, setTargetPx] = useState<MicroProofSizePx>(12);
  const [selectedGlyphId, setSelectedGlyphId] = useState<string | null>(null);

  const hasLoadedFontFace = Boolean(activeProof?.loaded && activeProof.fontFamily);
  const activeText = sampleText.trim() || MICRO_PROOF_PRESETS[0].text;

  const shaped = useMemo(
    () =>
      shapeArabicTextForPreview(activeText, project, {
        preferAlternates,
        activeFeatures: activeFeatures as never,
      }),
    [activeFeatures, activeText, preferAlternates, project],
  );

  const report = useMemo(
    () => buildSmallSizeProofReport(project, activeText, targetPx),
    [activeText, project, targetPx],
  );

  const glyphsById = useMemo(() => buildGlyphLookupMap(project.glyphs), [project.glyphs]);

  const focusedAnalysis = useMemo(() => {
    if (selectedGlyphId) {
      const target = project.glyphs.find((g) => g.id === selectedGlyphId);
      if (target) return inspectGlyphAtMicroSize(project, target, targetPx, glyphsById);
    }
    return report.items[0] ?? null;
  }, [glyphsById, project, report.items, selectedGlyphId, targetPx]);

  const hasAnyRenderedArtwork = shaped.tokens.some((t) => t.hasArtwork);

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="micro-size-proof-panel"
      className="flex-1 min-h-0 overflow-y-auto px-5 py-4 bg-surface-base space-y-4"
    >
      {/* Top Controls Bar */}
      <div className="bg-surface-well border border-white/[0.07] rounded-none p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-[13.5px] font-semibold text-ink-bright flex items-center gap-2">
              <GridFour size={15} weight="duotone" className="text-accent-primary" />
              <span>{tr('Micro-Size & Hinting Legibility Lab', 'مختبر وضوح الأحجام الصغيرة والشاشة')}</span>
            </h2>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              {hasLoadedFontFace
                ? tr(
                    'Rendering live compiled @font-face alongside pixel-grid counter diagnostics.',
                    'يعرض الخط المصدّر فعلياً مع تحليل انغلاق الفتحات على شبكة البكسل.',
                  )
                : tr(
                    'Vector fallback waterfall + pixel-grid raster simulation via non-zero winding proof.',
                    'شلال فيكتور مباشر مع محاكاة نقطية على شبكة البكسل لكشف تداخل التفاصيل.',
                  )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Surface Theme Toggle */}
            <div
              className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
              role="group"
              aria-label={tr('Proof background polarity', 'خلفية المعاينة')}
            >
              {(
                [
                  { id: 'split', en: 'Split', ar: 'مزدوج', icon: Eye },
                  { id: 'light', en: 'Light', ar: 'فاتح', icon: Sun },
                  { id: 'dark', en: 'Dark', ar: 'داكن', icon: Moon },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = surface === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`micro-theme-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => setSurface(opt.id)}
                    className={`h-7 px-2 rounded-none text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? 'bg-surface-elevated text-ink-bright font-medium'
                        : 'text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    <Icon size={12} weight={active ? 'fill' : 'regular'} />
                    <span>{isArabic ? opt.ar : opt.en}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <input
          type="text"
          dir="rtl"
          value={sampleText}
          onChange={(e) => onChangeSampleText(e.target.value)}
          data-testid="micro-sample-input"
          aria-label={tr('Micro-size test string', 'نص اختبار الأحجام الصغيرة')}
          className={`w-full px-3.5 py-2 text-right text-base font-arabic-specimen rounded-none ${STUDIO_TEXT_INPUT_BASE}`}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {MICRO_PROOF_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`micro-preset-${preset.id}`}
                onClick={() => onChangeSampleText(preset.text)}
                className="studio-btn px-2.5 py-1 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
              >
                {isArabic ? preset.labelAr : preset.labelEn}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5" dir="ltr">
            <span className="text-[10.5px] text-ink-subtle">{tr('Grid px', 'حجم الشبكة')}</span>
            <select
              value={targetPx}
              onChange={(e) => setTargetPx(Number(e.target.value) as MicroProofSizePx)}
              data-testid="micro-grid-size-select"
              aria-label={tr('Pixel grid target size', 'حجم شبكة البكسل')}
              className="h-7 px-2 rounded-none bg-surface-input border border-white/[0.1] text-[11px] font-mono text-ink-bright cursor-pointer"
            >
              {MICRO_PROOF_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}px
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Optical Size Waterfall (10px – 28px) */}
      <div
        className={`grid gap-3 ${surface === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}
      >
        {(surface === 'split' ? (['light', 'dark'] as const) : ([surface] as const)).map(
          (mode) => {
            const isLight = mode === 'light';
            return (
              <div
                key={mode}
                data-testid={`micro-waterfall-${mode}`}
                className={`rounded-none border p-4 space-y-2.5 ${
                  isLight
                    ? 'bg-[#F7F8FA] border-black/10 text-[#111318]'
                    : 'bg-[#0E1116] border-white/[0.08] text-[#F3F5F9]'
                }`}
              >
                <div className="flex items-center justify-between text-[10.5px] font-mono opacity-65">
                  <span>{isLight ? tr('LIGHT PAPER', 'خلفية فاتحة') : tr('DARK UI', 'خلفية داكنة')}</span>
                  <span>10px → 28px</span>
                </div>

                <div className="divide-y divide-current/10">
                  {MICRO_PROOF_SIZES.map((sz) => (
                    <div
                      key={sz}
                      className={`py-2 flex items-center gap-3 ${
                        sz === targetPx
                          ? isLight
                            ? 'bg-accent-primary/15 -mx-2 px-2 rounded-none'
                            : 'bg-accent-primary/10 -mx-2 px-2 rounded-none'
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        dir="ltr"
                        onClick={() => setTargetPx(sz)}
                        className="w-10 shrink-0 text-start text-[10.5px] font-mono tabular-nums opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        {sz}px
                      </button>
                      <div className="flex-1 min-w-0 overflow-hidden text-right" dir="rtl">
                        {hasLoadedFontFace ? (
                          <div
                            className="truncate leading-normal"
                            style={{
                              fontFamily: `"${activeProof!.fontFamily}", sans-serif`,
                              fontSize: `${sz}px`,
                              fontFeatureSettings,
                            }}
                          >
                            {activeText}
                          </div>
                        ) : hasAnyRenderedArtwork ? (
                          <ShapedArabicPreviewLine
                            shaped={shaped}
                            glyphsById={glyphsById}
                            fontMetrics={project.metrics}
                            fontSizePx={sz}
                            inkColor={isLight ? '#15181E' : '#F2F5FA'}
                            markColor={isLight ? '#4E8219' : '#8CC63F'}
                            mutedColor={isLight ? '#4B5260' : '#9BA2B0'}
                            minPixelWidth={80}
                            minPixelHeight={18}
                          />
                        ) : (
                          <div
                            className="truncate font-arabic-specimen leading-normal opacity-80"
                            style={{ fontSize: `${sz}px` }}
                          >
                            {activeText}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          },
        )}
      </div>

      {/* Pixel-Grid Low-DPI Simulation & Counter Diagnostics */}
      <div className="bg-surface-well border border-white/[0.07] rounded-none p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[12.5px] font-semibold text-ink-bright">
              {tr(
                `Pixel-Grid Simulation & Counter Audit (${targetPx}px)`,
                `محاكاة شبكة البكسل وكشف التصادمات (${targetPx}px)`,
              )}
            </h3>
            <p className="text-[11px] text-ink-muted">
              {tr(
                'Inspects inner counters (meem, waw, heh) and ink density via supersampled non-zero rasterization.',
                'يفحص الفتحات الداخلية (م، و، ه) وكثافة الحبر باستخدام التحويل النقطي الدقيق.',
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
            <span className="text-accent-soft">
              {report.clearCount} {tr('clear', 'واضح')}
            </span>
            <span className="text-[#5C6474]">·</span>
            <span className="text-status-warn-soft">
              {report.watchCount} {tr('watch', 'مراجعة')}
            </span>
            <span className="text-[#5C6474]">·</span>
            <span className="text-status-danger-soft">
              {report.crowdedCount} {tr('crowded', 'مزدحم')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 items-start">
          {/* Focused Low-DPI Pixel Grid Preview */}
          {focusedAnalysis && (
            <div className="rounded-none bg-surface-input border border-white/[0.07] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div dir="ltr" className="text-[11.5px] font-mono text-ink-bright truncate">
                    {focusedAnalysis.productionName}
                  </div>
                  <div className="text-[11px] text-ink-muted">{focusedAnalysis.arabicName}</div>
                </div>
                <RiskBadge
                  risk={focusedAnalysis.risk}
                  isArabic={isArabic}
                  isEmpty={!focusedAnalysis.hasArtwork}
                />
              </div>

              <div className="flex items-center justify-center gap-3 py-1">
                <PixelGridCanvas analysis={focusedAnalysis} isDark={false} />
                <PixelGridCanvas analysis={focusedAnalysis} isDark={true} />
              </div>

              <p className="text-[11px] text-[#B4BCCB] leading-relaxed">
                {isArabic ? focusedAnalysis.noteAr : focusedAnalysis.noteEn}
              </p>

              <div className="flex items-center justify-between text-[10.5px] font-mono text-ink-subtle pt-1 border-t border-white/[0.06]">
                <span>
                  {focusedAnalysis.bitmapWidth}×{focusedAnalysis.bitmapHeight}px ·{' '}
                  {focusedAnalysis.inkCoveragePct}% {tr('ink', 'حبر')}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenGlyph(focusedAnalysis.glyphId)}
                  className="text-accent-soft hover:underline cursor-pointer font-sans"
                >
                  {tr('Open Glyph →', 'تعديل المحرف ←')}
                </button>
              </div>
            </div>
          )}

          {/* Scanned Glyph Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {report.items.map((item) => {
              const selected = focusedAnalysis?.glyphId === item.glyphId;
              return (
                <button
                  key={item.glyphId}
                  type="button"
                  data-testid={`micro-glyph-card-${item.productionName}`}
                  onClick={() => setSelectedGlyphId(item.glyphId)}
                  className={`rounded-none border p-2.5 text-start space-y-1.5 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1F261D] border-accent-primary/75'
                      : 'bg-surface-input border-white/[0.06] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-lg leading-none font-arabic-specimen text-ink-bright">
                      {item.referenceDisplay}
                    </span>
                    <RiskBadge
                      risk={item.risk}
                      isArabic={isArabic}
                      isEmpty={!item.hasArtwork}
                    />
                  </div>
                  <div dir="ltr" className="text-[10px] font-mono text-ink-secondary truncate">
                    {item.productionName}
                  </div>
                  <div className="text-[10px] font-mono text-ink-dim tabular-nums">
                    {item.hasArtwork
                      ? `${item.inkCoveragePct}% ${tr('ink', 'حبر')} · ${item.subpathCount}p`
                      : tr('Empty slot', 'فارغ')}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
