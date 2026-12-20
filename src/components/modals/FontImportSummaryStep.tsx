import { CheckCircle, Warning } from '@phosphor-icons/react';
import type {
  FontBinaryInspection,
  FontImportProjectOptions,
  MatchedFontGlyph,
} from '../../domain/fontBinaryImporter';
import type { FontMetrics } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { GlyphVectorPreview } from '../preview/primitives';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioSelect } from '../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_COMPACT_CLASS } from '../ui/studioFieldClasses';

function ImportedGlyphPreviewThumb({
  glyph,
  metrics,
}: {
  glyph: MatchedFontGlyph;
  metrics: FontMetrics;
}) {
  if (glyph.isSpace || glyph.normalizedPathData.length === 0) {
    return (
      <span className="text-[11px] font-mono text-[#6B7280] tabular-nums">
        {glyph.isSpace ? '␣' : '—'}
      </span>
    );
  }

  return (
    <GlyphVectorPreview
      source={{
        kind: 'paths',
        paths: glyph.normalizedPathData,
        fillRule: 'nonzero',
        bounds: glyph.boundsInFontUnits,
        advanceWidth: glyph.advanceWidth,
      }}
      framing="metric"
      fontMetrics={metrics}
      metricMinPadXRatio={0.16}
      fillColor="#ECEEF2"
      baselineColor="#2E3440"
      showBaseline
    />
  );
}

function matchLabel(method: MatchedFontGlyph['matchMethod']): string {
  switch (method) {
    case 'cmap':
      return 'cmap';
    case 'gsub_single':
      return 'GSUB';
    case 'gsub_ligature':
      return 'rlig';
    case 'gsub_alternate':
      return 'salt';
    case 'presentation_form':
      return 'FE80';
    case 'glyph_name':
      return 'name';
  }
}

interface FontImportSummaryStepProps {
  inspection: FontBinaryInspection;
  familyName: string;
  styleName: string;
  coverageMode: NonNullable<FontImportProjectOptions['coverageMode']>;
  markCleanAsReady: boolean;
  autoGenerateAnchors: boolean;
  importKerningPairs: boolean;
  previewFilter: 'all' | 'positional' | 'ligatures' | 'marks';
  filteredPreviewGlyphs: MatchedFontGlyph[];
  onSetFamilyName: (val: string) => void;
  onSetStyleName: (val: string) => void;
  onSetCoverageMode: (mode: NonNullable<FontImportProjectOptions['coverageMode']>) => void;
  onSetMarkCleanAsReady: (val: boolean) => void;
  onSetAutoGenerateAnchors: (val: boolean) => void;
  onSetImportKerningPairs: (val: boolean) => void;
  onSetPreviewFilter: (filter: 'all' | 'positional' | 'ligatures' | 'marks') => void;
}

export function FontImportSummaryStep({
  inspection,
  familyName,
  styleName,
  coverageMode,
  markCleanAsReady,
  autoGenerateAnchors,
  importKerningPairs,
  previewFilter,
  filteredPreviewGlyphs,
  onSetFamilyName,
  onSetStyleName,
  onSetCoverageMode,
  onSetMarkCleanAsReady,
  onSetAutoGenerateAnchors,
  onSetImportKerningPairs,
  onSetPreviewFilter,
}: FontImportSummaryStepProps) {
  const { tr } = useUiLocale();

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-line-default border border-line-default rounded-none overflow-hidden">
        <div className="bg-surface-raised px-3.5 py-2.5">
          <div className="text-[11px] text-ink-muted">
            {tr('Mapped Arabic Slots', 'المحارف العربية المطابقة')}
          </div>
          <div className="text-base font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
            {inspection.counts.totalMatched}
          </div>
        </div>
        <div className="bg-surface-raised px-3.5 py-2.5">
          <div className="text-[11px] text-ink-muted">
            {tr('Positional (init/medi/fina)', 'الأشكال المتصلة')}
          </div>
          <div className="text-base font-mono font-semibold text-accent-primary tabular-nums mt-0.5">
            {inspection.counts.positional}
          </div>
        </div>
        <div className="bg-surface-raised px-3.5 py-2.5">
          <div className="text-[11px] text-ink-muted">
            {tr('Ligatures & Marks', 'اللام ألف والتشكيل')}
          </div>
          <div className="text-base font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
            {inspection.counts.ligatures + inspection.counts.diacritics}
          </div>
        </div>
        <div className="bg-surface-raised px-3.5 py-2.5">
          <div className="text-[11px] text-ink-muted">
            {tr('Metrics · Kerning', 'المقاييس · Kerning')}
          </div>
          <div dir="ltr" className="text-xs font-mono text-ink-secondary tabular-nums mt-1 text-start">
            {inspection.metrics.unitsPerEm} UPM · {inspection.kerningPairs.length}{' '}
            {tr('pairs', 'زوج')}
          </div>
        </div>
      </div>

      <div
        dir="ltr"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-secondary border-b border-line-default pb-3 font-mono tabular-nums"
      >
        <span>
          Asc {inspection.metrics.ascender} / Desc {inspection.metrics.descender}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          GSUB:{' '}
          {inspection.detectedFeatures.length > 0
            ? inspection.detectedFeatures.join(', ')
            : tr('None detected (Presentation/Cmap fallback)', 'غير موجودة')}
        </span>
        {inspection.unmappedSourceGlyphsCount > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {inspection.unmappedSourceGlyphsCount}{' '}
              {tr('non-Arabic glyphs skipped', 'محارف غير عربية تم تجاهلها')}
            </span>
          </>
        )}
      </div>

      {inspection.warnings.length > 0 && (
        <div className="bg-status-warn-surface border border-status-warn-border rounded-none p-3 space-y-1">
          {inspection.warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs text-status-warn-soft">
              <Warning weight="fill" className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2">
          <label
            htmlFor="font-import-family"
            className="block text-[11px] font-medium text-ink-secondary mb-1"
          >
            {tr('Project Family Name', 'اسم عائلة الخط')}
          </label>
          <input
            id="font-import-family"
            type="text"
            dir="auto"
            value={familyName}
            onChange={(e) => onSetFamilyName(e.target.value)}
            className={STUDIO_TEXT_INPUT_COMPACT_CLASS}
          />
        </div>
        <div>
          <label
            htmlFor="font-import-style"
            className="block text-[11px] font-medium text-ink-secondary mb-1"
          >
            {tr('Style / Weight', 'النمط / الوزن')}
          </label>
          <input
            id="font-import-style"
            type="text"
            dir="auto"
            value={styleName}
            onChange={(e) => onSetStyleName(e.target.value)}
            className={STUDIO_TEXT_INPUT_COMPACT_CLASS}
          />
        </div>
        <div>
          <label
            htmlFor="font-import-coverage"
            className="block text-[11px] font-medium text-ink-secondary mb-1"
          >
            {tr('Target Inventory', 'نطاق المحارف')}
          </label>
          <StudioSelect
            id="font-import-coverage"
            wrapperClassName="w-full"
            value={coverageMode}
            onChange={(e) =>
              onSetCoverageMode(
                e.target.value as NonNullable<FontImportProjectOptions['coverageMode']>,
              )
            }
          >
            <option value="arabic_extended">
              {tr('Arabic Extended (Full workspace)', 'العربية الموسعة (مكتمل)')}
            </option>
            <option value="detected">
              {tr('Detected Categories Only', 'الفئات المكتشفة فقط')}
            </option>
            <option value="full_arabic_editorial">
              {tr('Full Editorial (+ Alternates)', 'التحريري الكامل (+ البدائل)')}
            </option>
          </StudioSelect>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-5 text-xs text-ink-primary">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <StudioCheckbox
            checked={markCleanAsReady}
            onChange={(e) => onSetMarkCleanAsReady(e.target.checked)}
          />
          <span>{tr('Mark clean outlines as Ready', 'تعيين المسارات السليمة كـ جاهزة')}</span>
        </label>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <StudioCheckbox
            checked={autoGenerateAnchors}
            onChange={(e) => onSetAutoGenerateAnchors(e.target.checked)}
          />
          <span>{tr('Auto-place Arabic mark anchors', 'إضافة نقاط تثبيت التشكيل تلقائياً')}</span>
        </label>
        {inspection.kerningPairs.length > 0 && (
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <StudioCheckbox
              checked={importKerningPairs}
              onChange={(e) => onSetImportKerningPairs(e.target.checked)}
            />
            <span>
              {tr(
                `Import ${inspection.kerningPairs.length} kerning pairs`,
                `استيراد ${inspection.kerningPairs.length} زوج Kerning`,
              )}
            </span>
          </label>
        )}
      </div>

      <div className="space-y-2.5 pt-2 border-t border-line-default">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-ink-primary">
            {tr('Extracted Vector Outlines Preview', 'معاينة المسارات المستخرجة')}
          </div>
          <div
            role="group"
            aria-label={tr('Filter extracted glyphs', 'تصفية الحروف المستخرجة')}
            className="inline-flex items-center p-0.5 bg-surface-panel border border-line-default rounded-none gap-0.5"
          >
            {(
              [
                ['all', tr('All', 'الكل')],
                ['positional', tr('Positional', 'المتصلة')],
                ['ligatures', tr('Ligatures', 'لام ألف')],
                ['marks', tr('Marks', 'التشكيل')],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onSetPreviewFilter(key)}
                className={`px-2.5 py-1 text-[11px] rounded-none transition-colors cursor-pointer ${
                  previewFilter === key
                    ? 'studio-btn-active'
                    : 'studio-btn text-ink-secondary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 max-h-60 overflow-y-auto pe-1"
          data-testid="font-import-preview-grid"
        >
          {filteredPreviewGlyphs.slice(0, 72).map((glyph) => (
            <div
              key={glyph.productionName}
              dir="ltr"
              className="bg-surface-raised border border-line-default rounded-none p-2 flex flex-col gap-1.5"
            >
              <div className="h-14 bg-surface-well border border-line-default rounded-none flex items-center justify-center overflow-hidden">
                <ImportedGlyphPreviewThumb glyph={glyph} metrics={inspection.metrics} />
              </div>
              <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
                <span className="text-ink-primary truncate" title={glyph.productionName}>
                  {glyph.productionName}
                </span>
                <span className="text-ink-muted shrink-0">
                  {matchLabel(glyph.matchMethod)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted tabular-nums">
                <span>
                  {tr('AW', 'العرض')} {glyph.advanceWidth}
                </span>
                {glyph.warnings.length > 0 ? (
                  <span className="text-status-warn-soft">!</span>
                ) : (
                  <CheckCircle weight="fill" className="w-3 h-3 text-accent-primary" />
                )}
              </div>
            </div>
          ))}
          {filteredPreviewGlyphs.length === 0 && (
            <div className="col-span-full py-6 text-center text-xs text-ink-muted">
              {tr('No glyphs in this filter category.', 'لا توجد محارف مطابقة لهذه الفئة.')}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
