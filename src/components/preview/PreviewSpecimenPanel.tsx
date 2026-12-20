import { useMemo, useState } from 'react';
import {
  Check,
  DownloadSimple,
  Moon,
  Printer,
  Sun,
} from '@phosphor-icons/react';
import { shapeArabicTextForPreview } from '../../domain/arabicShapingEngine';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
} from '../../domain/componentResolver';
import { ShapedArabicPreviewLine } from './primitives';
import {
  buildSpecimenFilename,
  buildSpecimenPrintHtml,
  buildSpecimenSvgDocument,
  JOINING_MATRIX_ROWS,
  REAL_WORLD_SPECIMEN_CARDS,
  SPECIMEN_PRESETS,
  WATERFALL_SIZES,
  type SpecimenTheme,
} from '../../domain/specimenGenerator';
import type { FontProject, GlyphDefinition, OpenTypeFeatureTag } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import type { LocalFontProofState } from '../../services/localFontProof';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { STUDIO_TEXT_INPUT_BASE } from '../ui/studioFieldClasses';

interface PreviewSpecimenPanelProps {
  project: FontProject;
  sampleText: string;
  activeProof: LocalFontProofState | null;
  fontFeatureSettings: string;
  activeFeatures: readonly OpenTypeFeatureTag[];
  preferAlternates: boolean;
  onChangeSampleText: (text: string) => void;
  onOpenGlyph: (glyphId: string) => void;
}

function triggerSvgDownload(svgMarkup: string, filename: string) {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function triggerIframePdfPrint(htmlDoc: string) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  const cleanup = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.addEventListener('afterprint', cleanup, { once: true });
        win.focus();
        win.print();
      }
    } catch {
      // Sandboxed iframe print fallback: silently clean up
    }
    setTimeout(cleanup, 60_000);
  };

  iframe.srcdoc = htmlDoc;
  document.body.appendChild(iframe);
}

export function PreviewSpecimenPanel({
  project,
  sampleText,
  activeProof,
  fontFeatureSettings,
  activeFeatures,
  preferAlternates,
  onChangeSampleText,
  onOpenGlyph,
}: PreviewSpecimenPanelProps) {
  const { locale, tr, t } = useUiLocale();
  const [theme, setTheme] = useState<SpecimenTheme>('dark');
  const [renderEngine, setRenderEngine] = useState<'vector' | 'fontface'>('vector');
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const isDark = theme === 'dark';
  const hasLoadedFontFace = Boolean(activeProof?.loaded && activeProof.fontFamily);
  const useFontFace = renderEngine === 'fontface' && hasLoadedFontFace;

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const outlinedGlyphs = useMemo(
    () => project.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById)),
    [glyphsById, project.glyphs],
  );

  const effectiveText = sampleText.trim() || SPECIMEN_PRESETS[0].text;

  const shaped = useMemo(
    () =>
      shapeArabicTextForPreview(effectiveText, project, {
        activeFeatures,
        preferAlternates,
      }),
    [activeFeatures, effectiveText, preferAlternates, project],
  );

  const m = project.metrics;

  const showExportToast = (msg: string) => {
    setExportStatus(msg);
    setTimeout(() => setExportStatus(null), 2600);
  };

  const handleExportSvg = () => {
    const svg = buildSpecimenSvgDocument(project, {
      sampleText: effectiveText,
      theme,
      activeFeatures,
      preferAlternates,
    });
    const filename = buildSpecimenFilename(project, 'svg');
    triggerSvgDownload(svg, filename);
    showExportToast(tr(`Exported ${filename}`, `تم تصدير ${filename}`));
  };

  const handleExportPdf = () => {
    const svg = buildSpecimenSvgDocument(project, {
      sampleText: effectiveText,
      theme: 'light',
      activeFeatures,
      preferAlternates,
    });
    const title = `${project.metadata.familyName} ${project.metadata.styleName} — Type Specimen`;
    const html = buildSpecimenPrintHtml(svg, title);
    triggerIframePdfPrint(html);
    showExportToast(tr('Opened print / PDF dialog', 'تم فتح نافذة الطباعة / PDF'));
  };

  const renderShapedVectorLine = (
    lineText: string,
    sizePx: number,
    ariaLabel: string,
    precomputed?: ReturnType<typeof shapeArabicTextForPreview>,
  ) => {
    const lineShaped =
      precomputed ??
      shapeArabicTextForPreview(lineText, project, {
        activeFeatures,
        preferAlternates,
      });

    return (
      <ShapedArabicPreviewLine
        shaped={lineShaped}
        glyphsById={glyphsById}
        fontMetrics={m}
        fontSizePx={sizePx}
        inkColor={isDark ? '#F2F5FA' : '#15181E'}
        markColor={isDark ? '#8CC63F' : '#4E8219'}
        mutedColor={isDark ? '#9BA2B0' : '#4B5260'}
        ariaLabel={ariaLabel}
        minPixelWidth={120}
        minPixelHeight={22}
      />
    );
  };

  const renderVectorWaterfallRow = (sizePx: number) =>
    renderShapedVectorLine(
      effectiveText,
      sizePx,
      tr(`Waterfall line at ${sizePx}px`, `سطر تدرج بحجم ${sizePx}px`),
      shaped,
    );

  return (
    <div
      data-testid="preview-specimen-panel"
      className="flex-1 min-h-0 overflow-y-auto px-5 py-4 bg-surface-base"
    >
      <div className="w-full min-w-0 space-y-4">
        {/* Specimen Controls Toolbar */}
        <div className="bg-surface-panel border border-white/[0.08] rounded-none p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {SPECIMEN_PRESETS.map((preset) => {
                const active = sampleText === preset.text;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`specimen-preset-${preset.id}`}
                    onClick={() => onChangeSampleText(preset.text)}
                    className={`px-2.5 py-1 text-xs rounded-none border cursor-pointer transition-colors ${
                      active
                        ? 'bg-white/[0.11] border-white/[0.16] text-ink-bright font-medium'
                        : 'studio-btn text-ink-secondary'
                    }`}
                  >
                    {locale === 'ar' ? preset.labelAr : preset.labelEn}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {hasLoadedFontFace && (
                <div className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5">
                  <button
                    type="button"
                    onClick={() => setRenderEngine('vector')}
                    className={`px-2 py-0.5 text-[11px] rounded-none cursor-pointer transition-colors ${
                      !useFontFace ? 'bg-surface-elevated text-ink-bright font-medium' : 'text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    {tr('Vector', 'متجهي')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenderEngine('fontface')}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded-none cursor-pointer transition-colors ${
                      useFontFace ? 'bg-surface-elevated text-ink-bright font-medium' : 'text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    @font-face
                  </button>
                </div>
              )}

              <button
                type="button"
                data-testid="specimen-theme-toggle"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-none cursor-pointer"
              >
                {isDark ? (
                  <>
                    <Sun weight="regular" className="w-3.5 h-3.5 text-status-warn-soft" />
                    <span>{tr('Light Sheet', 'خلفية فاتحة')}</span>
                  </>
                ) : (
                  <>
                    <Moon weight="regular" className="w-3.5 h-3.5 text-[#93C5FD]" />
                    <span>{tr('Dark Sheet', 'خلفية داكنة')}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="specimen-export-svg-btn"
                onClick={handleExportSvg}
                className="studio-btn-primary inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-none cursor-pointer"
              >
                <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
                <span>{tr('Export SVG', 'تصدير SVG')}</span>
              </button>

              <button
                type="button"
                data-testid="specimen-export-pdf-btn"
                onClick={handleExportPdf}
                className="studio-btn inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-none cursor-pointer"
              >
                <Printer weight="regular" className="w-3.5 h-3.5 text-ink-muted" />
                <span>{tr('Print / PDF', 'طباعة / PDF')}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              dir="rtl"
              data-testid="specimen-text-input"
              value={sampleText}
              onChange={(e) => onChangeSampleText(e.target.value)}
              aria-label={tr('Specimen waterfall text', 'نص عينة التدرج')}
              className={`flex-1 min-w-[240px] px-3.5 py-1.5 text-right text-lg font-arabic-specimen rounded-none ${STUDIO_TEXT_INPUT_BASE}`}
            />
            {exportStatus && (
              <span
                data-testid="specimen-export-feedback"
                className="inline-flex items-center gap-1 text-[11px] text-accent-soft"
              >
                <Check weight="bold" className="w-3.5 h-3.5" />
                {exportStatus}
              </span>
            )}
          </div>
        </div>

        {/* Specimen Sheet Surface */}
        <article
          data-testid="specimen-sheet"
          data-specimen-theme={theme}
          className={`border rounded-none transition-colors p-7 sm:p-9 space-y-7 ${
            isDark
              ? 'bg-surface-canvas border-white/[0.08] text-ink-bright'
              : 'bg-[#FAF9F6] border-[#DFDCD4] text-surface-base'
          }`}
        >
          {/* Editorial Specimen Header */}
          <header
            className={`pb-5 border-b flex flex-wrap items-end justify-between gap-4 ${
              isDark ? 'border-white/[0.07]' : 'border-[#DFDCD4]'
            }`}
          >
            <div>
              <div
                className={`text-[10.5px] font-semibold ${
                  locale === 'en' ? 'font-mono uppercase tracking-[0.16em]' : ''
                } ${isDark ? 'text-ink-muted' : 'text-line-strong'}`}
              >
                {tr('Arabic Type Specimen', 'بطاقة عينة الخط العربي')}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
                {project.metadata.familyName} {project.metadata.styleName}
              </h2>
              <p className={`text-xs mt-1 ${isDark ? 'text-ink-muted' : 'text-line-strong'}`}>
                {[project.metadata.designer, project.metadata.foundry]
                  .filter(Boolean)
                  .join(' · ') || tr('MAHARIF Arabic Font Studio', 'استوديو محارف لتصميم الخطوط العربية')}
              </p>
            </div>

            <div
              className={`flex flex-wrap items-center gap-4 text-[11px] ${
                isDark ? 'text-ink-secondary' : 'text-[#4B5260]'
              }`}
            >
              <div>
                <div
                  className={`opacity-65 text-[10px] ${
                    locale === 'en' ? 'font-mono uppercase' : ''
                  }`}
                >
                  {t('common.version')}
                </div>
                <div dir="ltr" className="font-mono tabular-nums font-bold">
                  v{project.metadata.version}
                </div>
              </div>
              <div>
                <div
                  className={`opacity-65 text-[10px] ${
                    locale === 'en' ? 'font-mono uppercase' : ''
                  }`}
                >
                  {tr('UPM', 'وحدات UPM')}
                </div>
                <div dir="ltr" className="font-mono tabular-nums font-bold">
                  {m.unitsPerEm}
                </div>
              </div>
              <div>
                <div
                  className={`opacity-65 text-[10px] ${
                    locale === 'en' ? 'font-mono uppercase' : ''
                  }`}
                >
                  {tr('Glyphs', 'المحارف')}
                </div>
                <div dir="ltr" className="font-mono tabular-nums font-bold">
                  {outlinedGlyphs.length}/{project.glyphs.length}
                </div>
              </div>
              <div>
                <div
                  className={`opacity-65 text-[10px] ${
                    locale === 'en' ? 'font-mono uppercase' : ''
                  }`}
                >
                  {tr('Kerning', 'أزواج التقارب')}
                </div>
                <div dir="ltr" className="font-mono tabular-nums font-bold">
                  {project.kerningPairs.length}
                </div>
              </div>
            </div>
          </header>

          {/* Waterfall (12px -> 96px) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3
                className={`text-[11px] font-bold flex items-center gap-1.5 ${
                  locale === 'en' ? 'font-mono uppercase tracking-[0.14em]' : ''
                } ${isDark ? 'text-accent-primary' : 'text-[#4E8219]'}`}
              >
                <span>{tr('Waterfall Scale', 'تدرّج الأحجام')}</span>
                <span dir="ltr" className="font-mono tabular-nums normal-case tracking-normal">
                  (12px — 96px)
                </span>
              </h3>
              <span
                className={`text-[11px] ${
                  useFontFace ? 'font-mono' : ''
                } ${isDark ? 'text-ink-muted' : 'text-line-strong'}`}
              >
                {useFontFace ? '@font-face' : tr('Live Shaped Outlines', 'مسارات عربية مشكّلة')}
              </span>
            </div>

            <div
              data-testid="specimen-waterfall-list"
              className={`divide-y border rounded-none overflow-hidden ${
                isDark
                  ? 'divide-white/[0.06] border-white/[0.07] bg-surface-base'
                  : 'divide-[#E6E2DA] border-[#DFDCD4] bg-white'
              }`}
            >
              {WATERFALL_SIZES.map((sizePx) => (
                <div
                  key={sizePx}
                  data-testid={`specimen-waterfall-row-${sizePx}`}
                  className="px-4 py-3 flex items-center gap-4"
                >
                  <span
                    dir="ltr"
                    className={`w-12 shrink-0 text-[11px] font-mono tabular-nums ${
                      isDark ? 'text-ink-subtle' : 'text-[#6A7180]'
                    }`}
                  >
                    {sizePx}px
                  </span>

                  {useFontFace && activeProof ? (
                    <div
                      dir="rtl"
                      lang="ar"
                      className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap text-right leading-[1.45]"
                      style={{
                        fontFamily: `"${activeProof.fontFamily}", "Noto Naskh Arabic", serif`,
                        fontSize: `${sizePx}px`,
                        fontFeatureSettings,
                      }}
                    >
                      {effectiveText}
                    </div>
                  ) : (
                    renderVectorWaterfallRow(sizePx)
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Real-World Context Proof Cards */}
          <section data-testid="specimen-real-world-section" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3
                className={`text-[10.5px] font-semibold flex items-center gap-1.5 ${
                  locale === 'en' ? 'font-mono uppercase tracking-[0.14em]' : ''
                } ${isDark ? 'text-ink-muted' : 'text-line-strong'}`}
              >
                <span>{tr('Real-World Context Proof', 'معاينة الاستخدام الواقعي')}</span>
              </h3>
              <span className={`text-[11px] ${isDark ? 'text-ink-subtle' : 'text-line-strong'}`}>
                {tr('UI · Editorial · Tashkeel', 'واجهة تطبيق · مقال · تشكيل كامل')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {REAL_WORLD_SPECIMEN_CARDS.map((card) => (
                <div
                  key={card.id}
                  data-testid={`specimen-context-card-${card.id}`}
                  className={`p-4 border rounded-none space-y-2.5 ${
                    isDark
                      ? 'bg-surface-base border-white/[0.07]'
                      : 'bg-white border-[#DFDCD4]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-current/10">
                    <span className="text-[11px] font-semibold">
                      {locale === 'ar' ? card.titleAr : card.titleEn}
                    </span>
                    <span
                      dir="ltr"
                      className={`font-mono text-[10px] ${
                        isDark ? 'text-ink-muted' : 'text-line-strong'
                      }`}
                    >
                      {card.sizePx}px
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {useFontFace && activeProof ? (
                      <>
                        <div
                          dir="rtl"
                          lang="ar"
                          className="text-right font-semibold leading-snug"
                          style={{
                            fontFamily: `"${activeProof.fontFamily}", "Noto Naskh Arabic", serif`,
                            fontSize: `${Math.round(card.sizePx * 1.25)}px`,
                            fontFeatureSettings,
                          }}
                        >
                          {card.headline}
                        </div>
                        <p
                          dir="rtl"
                          lang="ar"
                          className="text-right leading-relaxed opacity-90"
                          style={{
                            fontFamily: `"${activeProof.fontFamily}", "Noto Naskh Arabic", serif`,
                            fontSize: `${card.sizePx}px`,
                            fontFeatureSettings,
                          }}
                        >
                          {card.body}
                        </p>
                      </>
                    ) : (
                      <>
                        {renderShapedVectorLine(
                          card.headline,
                          Math.max(18, Math.round(card.sizePx * 1.25)),
                          card.titleEn,
                        )}
                        {renderShapedVectorLine(
                          card.body,
                          Math.max(15, card.sizePx),
                          card.titleEn,
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Arabic Joining Matrix Proof */}
          <section data-testid="specimen-joining-matrix-section" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3
                className={`text-[10.5px] font-semibold flex items-center gap-1.5 ${
                  locale === 'en' ? 'font-mono uppercase tracking-[0.14em]' : ''
                } ${isDark ? 'text-ink-muted' : 'text-line-strong'}`}
              >
                <span>{tr('Arabic Joining Matrix', 'مصفوفة فحص الوصلات العربية')}</span>
              </h3>
              <span className={`text-[11px] ${isDark ? 'text-ink-subtle' : 'text-line-strong'}`}>
                {tr('Click any row to load into waterfall', 'انقر على أي صف لتحميله في تدرّج الأحجام')}
              </span>
            </div>

            <div
              className={`divide-y border rounded-none overflow-hidden ${
                isDark
                  ? 'divide-white/[0.06] border-white/[0.07] bg-surface-base'
                  : 'divide-[#E6E2DA] border-[#DFDCD4] bg-white'
              }`}
            >
              {JOINING_MATRIX_ROWS.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  data-testid={`joining-matrix-row-${row.id}`}
                  onClick={() => onChangeSampleText(row.text)}
                  className={`w-full px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-start cursor-pointer transition-colors ${
                    isDark ? 'hover:bg-white/[0.03]' : 'hover:bg-[#F3F1EC]'
                  }`}
                >
                  <span
                    className={`w-44 shrink-0 text-[10.5px] font-medium ${
                      isDark ? 'text-ink-muted' : 'text-line-strong'
                    }`}
                  >
                    {locale === 'ar' ? row.labelAr : row.labelEn}
                  </span>
                  {useFontFace && activeProof ? (
                    <div
                      dir="rtl"
                      lang="ar"
                      className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap text-right text-2xl leading-[1.45]"
                      style={{
                        fontFamily: `"${activeProof.fontFamily}", "Noto Naskh Arabic", serif`,
                        fontFeatureSettings,
                      }}
                    >
                      {row.text}
                    </div>
                  ) : (
                    renderShapedVectorLine(row.text, 26, row.labelEn)
                  )}
                </button>
              ))}
            </div>
          </section>

          {/* Character Set Specimen Grid */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3
                className={`text-[10.5px] font-semibold flex items-center gap-1.5 ${
                  locale === 'en' ? 'font-mono uppercase tracking-[0.14em]' : ''
                } ${isDark ? 'text-ink-muted' : 'text-line-strong'}`}
              >
                <span>{tr('Outlined Character Set', 'جدول المحارف المرسومة')}</span>
                <span dir="ltr" className="font-mono tabular-nums normal-case tracking-normal">
                  ({outlinedGlyphs.length})
                </span>
              </h3>
              <span
                className={`text-[11px] ${isDark ? 'text-ink-subtle' : 'text-line-strong'}`}
              >
                {tr('Click any glyph to inspect in Workspace', 'انقر على أي حرف لفتحه في مساحة الرسم')}
              </span>
            </div>

            {outlinedGlyphs.length === 0 ? (
              <div
                className={`p-6 text-center text-xs border rounded-none ${
                  isDark
                    ? 'border-white/[0.07] text-ink-subtle'
                    : 'border-[#DFDCD4] text-line-strong'
                }`}
              >
                {tr(
                  'No outlined glyphs drawn yet. Draw or import outlines to populate the specimen grid.',
                  'لا توجد محارف مرسومة بعد. ارسم أو استورد الحروف لعرضها في بطاقة العينة.',
                )}
              </div>
            ) : (
              <div
                data-testid="specimen-glyph-grid"
                className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2"
              >
                {outlinedGlyphs.slice(0, 60).map((glyph: GlyphDefinition) => (
                  <button
                    key={glyph.id}
                    type="button"
                    onClick={() => onOpenGlyph(glyph.id)}
                    className={`p-2 border rounded-none text-center flex flex-col items-center gap-1.5 transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-surface-base border-white/[0.06] hover:bg-[#1B202A] hover:border-white/[0.16]'
                        : 'bg-white border-[#DFDCD4] hover:border-[#4E8219]'
                    }`}
                  >
                    <div
                      className={`w-12 h-12 flex items-center justify-center overflow-hidden ${
                        isDark ? 'text-ink-bright' : 'text-surface-base'
                      }`}
                    >
                      <GlyphOutlineThumb
                        glyph={glyph}
                        fontMetrics={m}
                        glyphsById={glyphsById}
                        fillColor={isDark ? '#F2F5FA' : '#15181E'}
                        baselineColor={isDark ? 'rgba(255,255,255,0.12)' : '#D8D4CB'}
                      />
                    </div>
                    <span
                      dir="ltr"
                      className={`text-[10px] font-mono truncate max-w-full ${
                        isDark ? 'text-ink-muted' : 'text-line-strong'
                      }`}
                    >
                      {glyph.productionName}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </article>
      </div>
    </div>
  );
}
