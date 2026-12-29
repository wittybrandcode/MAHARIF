import {
  Check,
  DownloadSimple,
  FilePdf,
  Image as ImageIcon,
  Moon,
  NoteBlank,
  Printer,
  Sun,
} from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { shapeArabicTextForPreview } from '../../domain/arabicShapingEngine';
import {
  buildCommercialSpecimenDataModel,
  COMMERCIAL_SPECIMEN_TEMPLATES,
  type CommercialSpecimenConfig,
  type SpecimenTemplateId,
} from '../../domain/commercialSpecimenEngine';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import { ARABIC_PREVIEW_TEMPLATES } from '../../domain/previewStudioEngine';
import type { SpecimenTheme } from '../../domain/specimenGenerator';
import type { FontProject, GlyphDefinition, OpenTypeFeatureTag } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import {
  exportCommercialSpecimenA4Pdf,
  exportCommercialSpecimenPng,
} from '../../services/commercialSpecimenRenderer';
import type { LocalFontProofState } from '../../services/localFontProof';
import { getPlatformRuntimeInfo } from '../../services/platformBridge';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { STUDIO_TEXT_INPUT_BASE } from '../ui/studioFieldClasses';
import { ShapedArabicPreviewLine } from './primitives';

interface CommercialSpecimenStudioCardProps {
  project: FontProject;
  config: CommercialSpecimenConfig;
  activeProof: LocalFontProofState | null;
  fontFeatureSettings: string;
  activeFeatures: readonly OpenTypeFeatureTag[];
  preferAlternates: boolean;
  onChangeConfig: (patch: Partial<CommercialSpecimenConfig>) => void;
  onExportSvg: () => void;
  onPrintSheet: () => void;
}

export function CommercialSpecimenStudioCard({
  project,
  config,
  activeProof,
  fontFeatureSettings,
  activeFeatures,
  preferAlternates,
  onChangeConfig,
  onExportSvg,
  onPrintSheet,
}: CommercialSpecimenStudioCardProps) {
  const { locale, tr } = useUiLocale();
  const [exportingKind, setExportingKind] = useState<'png' | 'pdf' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const platformInfo = useMemo(() => getPlatformRuntimeInfo(), []);
  const glyphsById = useMemo(() => buildGlyphLookupMap(project.glyphs), [project.glyphs]);
  const model = useMemo(
    () => buildCommercialSpecimenDataModel(project, config),
    [config, project],
  );

  const compiledFontFamily = activeProof?.loaded ? activeProof.fontFamily : null;
  const palette = model.palette;
  const isSocial = config.template === 'social_card';

  const pushFeedback = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 3200);
  };

  const handleSavePng = async () => {
    if (exportingKind) return;
    setExportingKind('png');
    try {
      const filename = await exportCommercialSpecimenPng(project, config, {
        compiledFontFamily,
        activeFeatures,
        preferAlternates,
      });
      pushFeedback(
        platformInfo.supportsNativeFileDialog
          ? tr(`Saved PNG via Windows dialog (${filename})`, `تم حفظ بطاقة PNG (${filename})`)
          : tr(`Saved ${filename}`, `تم حفظ ${filename}`),
      );
    } catch {
      pushFeedback(tr('Failed to export PNG specimen', 'تعذّر تصدير بطاقة PNG'));
    } finally {
      setExportingKind(null);
    }
  };

  const handleSaveA4Pdf = async () => {
    if (exportingKind) return;
    setExportingKind('pdf');
    try {
      const filename = await exportCommercialSpecimenA4Pdf(project, config, {
        compiledFontFamily,
        activeFeatures,
        preferAlternates,
      });
      pushFeedback(
        platformInfo.supportsNativeFileDialog
          ? tr(`Saved A4 PDF via Windows dialog (${filename})`, `تم حفظ عينة A4 PDF (${filename})`)
          : tr(`Saved ${filename}`, `تم حفظ ${filename}`),
      );
    } catch {
      pushFeedback(tr('Failed to export A4 PDF specimen', 'تعذّر تصدير ملف A4 PDF'));
    } finally {
      setExportingKind(null);
    }
  };

  const renderPreviewArabicLine = (text: string, sizePx: number, color: string) => {
    if (compiledFontFamily) {
      return (
        <div
          dir="rtl"
          lang="ar"
          style={{
            fontFamily: `"${compiledFontFamily}", "Cairo", sans-serif`,
            fontSize: `${sizePx}px`,
            lineHeight: 1.48,
            color,
            fontFeatureSettings,
            fontVariantLigatures: 'common-ligatures contextual',
          }}
          className="text-right break-words"
        >
          {text}
        </div>
      );
    }
    const shaped = shapeArabicTextForPreview(text, project, {
      activeFeatures,
      preferAlternates,
    });
    return (
      <ShapedArabicPreviewLine
        shaped={shaped}
        glyphsById={glyphsById}
        fontMetrics={project.metrics}
        fontSizePx={sizePx}
        inkColor={color}
        markColor={palette.accent}
        mutedColor={palette.muted}
        ariaLabel={text}
        minPixelWidth={120}
        minPixelHeight={24}
      />
    );
  };

  const themeOptions: {
    id: SpecimenTheme;
    labelEn: string;
    labelAr: string;
    icon: typeof Moon;
  }[] = [
    { id: 'dark', labelEn: 'Dark', labelAr: 'داكنة', icon: Moon },
    { id: 'light', labelEn: 'Light', labelAr: 'فاتحة', icon: Sun },
    { id: 'paper', labelEn: 'Paper', labelAr: 'ورقية', icon: NoteBlank },
  ];

  const templateList: SpecimenTemplateId[] = ['social_card', 'a4_sheet'];

  return (
    <section
      data-testid="commercial-specimen-studio"
      className="bg-surface-panel border border-white/[0.08] rounded-none overflow-hidden"
    >
      {/* Top Studio Header & Primary Export Actions */}
      <div className="px-4 py-3 border-b border-white/[0.07] bg-surface-well/50 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[13.5px] font-semibold text-ink-bright tracking-tight">
            {tr('Commercial Specimen Studio', 'استوديو عينات الطباعة التجارية')}
          </h2>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {tr(
              'Export crisp offline Social Cards (PNG) and print-ready ISO A4 PDF sheets using your compiled Arabic font',
              'تصدير بطاقات عرض اجتماعي PNG وملفات عينة A4 جاهزة للطباعة (PDF) دون إنترنت بالخط المُجمّع فعلياً',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="specimen-export-png-btn"
            disabled={exportingKind !== null}
            onClick={() => void handleSavePng()}
            className="studio-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <ImageIcon weight="bold" className="w-3.5 h-3.5" />
            <span>
              {exportingKind === 'png'
                ? tr('Rendering PNG…', 'جارٍ تصدير PNG…')
                : tr('Save Social PNG', 'حفظ بطاقة PNG')}
            </span>
          </button>

          <button
            type="button"
            data-testid="specimen-export-a4-pdf-btn"
            disabled={exportingKind !== null}
            onClick={() => void handleSaveA4Pdf()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none border border-accent-primary/45 bg-accent-primary/14 text-accent-bright hover:bg-accent-primary/22 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <FilePdf weight="bold" className="w-3.5 h-3.5" />
            <span>
              {exportingKind === 'pdf'
                ? tr('Building A4 PDF…', 'جارٍ بناء A4 PDF…')
                : tr('Save A4 PDF', 'حفظ عينة A4 PDF')}
            </span>
          </button>

          <button
            type="button"
            data-testid="specimen-export-svg-btn"
            onClick={onExportSvg}
            className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-none cursor-pointer whitespace-nowrap"
          >
            <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
            <span>{tr('SVG', 'SVG')}</span>
          </button>

          <button
            type="button"
            data-testid="specimen-export-pdf-btn"
            onClick={onPrintSheet}
            className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-none cursor-pointer whitespace-nowrap"
          >
            <Printer weight="regular" className="w-3.5 h-3.5 text-ink-muted" />
            <span>{tr('Print', 'طباعة')}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Configuration Sidebar + Live Commercial Specimen Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-px bg-white/[0.07]">
        {/* Controls Column */}
        <div className="xl:col-span-4 bg-surface-panel p-4 space-y-4">
          {/* Template Selector */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-ink-secondary">
              {tr('Specimen Template', 'قالب العينة')}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {templateList.map((tplId) => {
                const spec = COMMERCIAL_SPECIMEN_TEMPLATES[tplId];
                const active = config.template === tplId;
                return (
                  <button
                    key={tplId}
                    type="button"
                    data-testid={`specimen-template-${tplId}`}
                    aria-pressed={active}
                    onClick={() => onChangeConfig({ template: tplId })}
                    className={`p-2.5 text-start border rounded-none cursor-pointer transition-colors ${
                      active
                        ? 'bg-accent-primary/14 border-accent-primary/50 text-ink-bright'
                        : 'bg-surface-input/70 border-white/[0.08] text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    <div className="text-[11.5px] font-semibold">
                      {locale === 'ar' ? spec.labelAr : spec.labelEn}
                    </div>
                    <div
                      dir="ltr"
                      className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                        active ? 'text-accent-soft' : 'text-ink-subtle'
                      }`}
                    >
                      {locale === 'ar' ? spec.badgeAr : spec.badgeEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3-Theme Selector: Dark / Light / Paper */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-ink-secondary">
              {tr('Specimen Theme', 'سمة العينة')}
            </div>
            <div className="grid grid-cols-3 gap-1 bg-surface-input p-1 border border-white/[0.08] rounded-none">
              {themeOptions.map((opt) => {
                const Icon = opt.icon;
                const active = config.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`specimen-theme-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => onChangeConfig({ theme: opt.id })}
                    className={`px-2 py-1.5 text-[11px] font-medium rounded-none cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-surface-elevated text-ink-bright'
                        : 'text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    <Icon weight={active ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
                    <span>{locale === 'ar' ? opt.labelAr : opt.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Customizable Copy Inputs */}
          <div className="space-y-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Display Headline', 'العنوان الرئيسي المعروض')}
              </span>
              <input
                type="text"
                dir="rtl"
                data-testid="specimen-custom-headline"
                value={config.headlineText}
                onChange={(e) => onChangeConfig({ headlineText: e.target.value })}
                className={`w-full px-3 py-1.5 text-right text-sm font-arabic-specimen rounded-none ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Vocalized Subhead / Passage', 'النص المشكّل الفرعي')}
              </span>
              <textarea
                rows={2}
                dir="rtl"
                data-testid="specimen-custom-subhead"
                value={config.subheadText}
                onChange={(e) => onChangeConfig({ subheadText: e.target.value })}
                className={`w-full px-3 py-1.5 text-right text-xs leading-relaxed font-arabic-specimen rounded-none resize-none ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-ink-secondary">
                {tr('Foundry / Designer Credit', 'اسم المسبك / المصمّم')}
              </span>
              <input
                type="text"
                data-testid="specimen-custom-foundry"
                value={config.foundryOverride}
                placeholder={tr('e.g. MAHARIF Foundry · Designer Name', 'مثال: مسبك محارف · اسم المصمّم')}
                onChange={(e) => onChangeConfig({ foundryOverride: e.target.value })}
                className={`w-full px-3 py-1.5 text-xs rounded-none ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>
          </div>

          {/* Quick Arabic Copy Presets */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] text-ink-subtle">
              {tr('Quick Arabic Copy', 'نصوص عربية جاهزة')}
            </div>
            <div className="flex flex-wrap gap-1">
              {ARABIC_PREVIEW_TEMPLATES.slice(0, 5).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() =>
                    onChangeConfig({
                      headlineText: tpl.text.length > 68 ? tpl.text.slice(0, 68) : tpl.text,
                      waterfallText: tpl.text,
                    })
                  }
                  className="studio-btn px-2 py-1 text-[10.5px] rounded-none cursor-pointer"
                >
                  {locale === 'ar' ? tpl.labelAr : tpl.labelEn}
                </button>
              ))}
            </div>
          </div>

          {/* Include Toggles */}
          <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-white/[0.06] text-[11px] text-ink-secondary">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={config.showWaterfall}
                onChange={(e) => onChangeConfig({ showWaterfall: e.target.checked })}
                className="accent-accent-primary"
              />
              <span>{tr('Graduated Sizes', 'تدرّج الأحجام')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={config.showCharacterGrid}
                onChange={(e) => onChangeConfig({ showCharacterGrid: e.target.checked })}
                className="accent-accent-primary"
              />
              <span>{tr('Character Set', 'مجموعة الحروف')}</span>
            </label>
          </div>

          {statusMessage && (
            <div
              data-testid="commercial-specimen-feedback"
              className="px-3 py-2 border border-accent-primary/40 bg-accent-primary/10 text-[11px] text-accent-bright inline-flex items-center gap-1.5 w-full"
            >
              <Check weight="bold" className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{statusMessage}</span>
            </div>
          )}
        </div>

        {/* Live WYSIWYG Specimen Canvas Stage */}
        <div className="xl:col-span-8 bg-surface-base p-5 flex flex-col items-center justify-center gap-3 min-w-0">
          <div className="w-full flex items-center justify-between text-[10.5px] text-ink-subtle">
            <span>
              {tr('Live Commercial Proof', 'معاينة العينة التجارية الحية')} ·{' '}
              {locale === 'ar' ? model.templateSpec.labelAr : model.templateSpec.labelEn}
            </span>
            <span dir="ltr" className="font-mono tabular-nums text-ink-muted">
              {compiledFontFamily
                ? 'Live Compiled Font · HarfBuzz'
                : tr('Vector Outlines Proof', 'مسارات متجهة دقيقة')}
              {platformInfo.supportsNativeFileDialog ? ' · Tauri Save Dialog' : ' · Offline Ready'}
            </span>
          </div>

          <div
            data-testid="commercial-specimen-preview-card"
            data-specimen-template={config.template}
            data-specimen-theme={config.theme}
            style={{
              backgroundColor: palette.bg,
              color: palette.ink,
              borderColor: palette.border,
            }}
            className={`w-full border p-5 sm:p-6 transition-colors ${
              isSocial ? 'max-w-4xl' : 'max-w-2xl'
            }`}
          >
            <div
              style={{ borderColor: palette.border }}
              className="border p-4 sm:p-5 space-y-4"
            >
              {/* Card Foundry Header */}
              <div
                style={{ borderColor: palette.border }}
                className="pb-3 border-b flex flex-wrap items-end justify-between gap-3"
              >
                <div className="min-w-0">
                  <div
                    dir="ltr"
                    style={{ color: palette.accent }}
                    className="text-[10px] font-mono font-bold tracking-[0.16em] uppercase"
                  >
                    ARABIC TYPE SPECIMEN
                  </div>
                  <div className="text-lg sm:text-xl font-bold tracking-tight mt-0.5 truncate">
                    {model.fullTitle}
                  </div>
                  <div style={{ color: palette.muted }} className="text-[11px] truncate">
                    {model.foundryLine}
                  </div>
                </div>
                <div
                  dir="ltr"
                  style={{ color: palette.muted }}
                  className="text-end font-mono tabular-nums text-[10.5px] space-y-0.5"
                >
                  <div>
                    {model.versionLabel} · {model.upm} UPM · {model.outlinedCount}/
                    {model.totalGlyphCount}
                  </div>
                  <div style={{ color: palette.accent }} className="text-[10px]">
                    {model.activeFeatures.length > 0
                      ? model.activeFeatures.map((f) => f.tag).join(' · ')
                      : 'init · medi · fina · rlig'}
                  </div>
                </div>
              </div>

              {/* Hero Display Plate */}
              <div
                style={{
                  backgroundColor: palette.panel,
                  borderColor: palette.border,
                }}
                className="border px-5 py-5 space-y-3 overflow-hidden"
              >
                {renderPreviewArabicLine(model.headlineText, isSocial ? 40 : 44, palette.ink)}
                {renderPreviewArabicLine(model.subheadText, isSocial ? 18 : 20, palette.muted)}
              </div>

              {/* Graduated Waterfall Preview */}
              {config.showWaterfall && (
                <div
                  style={{ borderColor: palette.border }}
                  className="divide-y border-t border-b"
                >
                  {model.waterfallSizes.slice(0, isSocial ? 3 : 5).map((sz) => (
                    <div
                      key={sz}
                      style={{ borderColor: palette.border }}
                      className="py-2 flex items-baseline gap-3 overflow-hidden"
                    >
                      <span
                        dir="ltr"
                        style={{ color: palette.subtle }}
                        className="w-10 shrink-0 text-[10px] font-mono tabular-nums"
                      >
                        {sz}px
                      </span>
                      <div className="flex-1 min-w-0">
                        {renderPreviewArabicLine(
                          model.waterfallText,
                          Math.min(sz, isSocial ? 32 : 36),
                          palette.ink,
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Character Set Showcase */}
              {config.showCharacterGrid && model.characterSample.length > 0 && (
                <div className="space-y-1.5">
                  <div
                    dir="ltr"
                    style={{ color: palette.accent }}
                    className="text-[9.5px] font-mono font-bold tracking-[0.14em] uppercase"
                  >
                    CHARACTER SET ({model.outlinedCount} OUTLINED)
                  </div>
                  <div
                    className={`grid gap-1 ${
                      isSocial ? 'grid-cols-8 sm:grid-cols-12' : 'grid-cols-6 sm:grid-cols-9'
                    }`}
                  >
                    {model.characterSample
                      .slice(0, isSocial ? 12 : 18)
                      .map((glyph: GlyphDefinition) => (
                        <div
                          key={glyph.id}
                          style={{
                            backgroundColor: palette.panel,
                            borderColor: palette.border,
                          }}
                          className="border p-1.5 flex flex-col items-center gap-0.5 overflow-hidden"
                        >
                          <div className="w-8 h-8 flex items-center justify-center">
                            <GlyphOutlineThumb
                              glyph={glyph}
                              fontMetrics={project.metrics}
                              glyphsById={glyphsById}
                              fillColor={palette.ink}
                              baselineColor={palette.border}
                            />
                          </div>
                          <span
                            dir="ltr"
                            style={{ color: palette.muted }}
                            className="text-[8.5px] font-mono truncate max-w-full"
                          >
                            {glyph.productionName}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Colophon */}
              <div
                dir="ltr"
                style={{ color: palette.subtle }}
                className="pt-1 flex items-center justify-between text-[9.5px] font-mono"
              >
                <span>{model.fullTitle}</span>
                <span>MAHARIF STUDIO · OFFLINE SPECIMEN</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
