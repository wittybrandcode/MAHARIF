import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle, Warning } from '@phosphor-icons/react';
import {
  computeCoverageTemplateAudit,
  type FontBinaryInspection,
  type FontImportProjectOptions,
  type MatchedFontGlyph,
} from '../../domain/fontBinaryImporter';
import type { FontMetrics } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { GlyphVectorPreview } from '../preview/primitives';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioSelect } from '../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_COMPACT_CLASS } from '../ui/studioFieldClasses';
import { FontImportAuditPanel, type ImportAuditTab } from './FontImportAuditPanel';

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

function matchLabel(glyph: MatchedFontGlyph): string {
  switch (glyph.matchMethod) {
    case 'cmap':
      return 'cmap';
    case 'gsub_single':
      return 'GSUB';
    case 'gsub_ligature':
      return 'rlig';
    case 'gsub_alternate':
      return glyph.openTypeFeature ?? 'salt';
    case 'presentation_form':
      return 'FE80';
    case 'glyph_name':
      return 'name';
    case 'harfbuzz_probe':
      return 'HB';
  }
}

export type ImportPreviewFilter = 'all' | 'positional' | 'ligatures' | 'marks' | 'alternates';

interface FontImportSummaryStepProps {
  inspection: FontBinaryInspection;
  familyName: string;
  styleName: string;
  coverageMode: NonNullable<FontImportProjectOptions['coverageMode']>;
  markCleanAsReady: boolean;
  autoGenerateAnchors: boolean;
  importKerningPairs: boolean;
  previewFilter: ImportPreviewFilter;
  filteredPreviewGlyphs: MatchedFontGlyph[];
  onSetFamilyName: (val: string) => void;
  onSetStyleName: (val: string) => void;
  onSetCoverageMode: (mode: NonNullable<FontImportProjectOptions['coverageMode']>) => void;
  onSetMarkCleanAsReady: (val: boolean) => void;
  onSetAutoGenerateAnchors: (val: boolean) => void;
  onSetImportKerningPairs: (val: boolean) => void;
  onSetPreviewFilter: (filter: ImportPreviewFilter) => void;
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

  const templateAudit = useMemo(
    () => computeCoverageTemplateAudit(inspection, coverageMode),
    [inspection, coverageMode],
  );

  const [auditTab, setAuditTab] = useState<ImportAuditTab>(() =>
    templateAudit.remainingTemplateCount > 0 ? 'missing' : 'skipped',
  );
  const [auditExpanded, setAuditExpanded] = useState<boolean>(
    () => templateAudit.remainingTemplateCount > 0,
  );
  const [auditHighlighted, setAuditHighlighted] = useState(false);
  const [forceOpenSlotName, setForceOpenSlotName] = useState<string | null>(null);
  const auditPanelRef = useRef<HTMLElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    },
    [],
  );

  const openAuditTab = (tab: ImportAuditTab) => {
    setAuditTab(tab);
    setAuditExpanded(true);
    if (tab === 'missing' && templateAudit.missingSlots.length > 0) {
      setForceOpenSlotName(templateAudit.missingSlots[0].productionName);
    }
    setAuditHighlighted(true);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setAuditHighlighted(false);
    }, 900);
    window.requestAnimationFrame(() => {
      auditPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const isMissingAlreadyOpen = auditExpanded && auditTab === 'missing';

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-line-default border border-line-default rounded-none overflow-hidden">
        <div className="bg-surface-raised px-3.5 py-2.5" data-testid="font-import-stat-coverage">
          <div className="text-[11px] text-ink-muted">
            {tr('Template Coverage', 'تغطية القالب العربي')}
          </div>
          <div dir="ltr" className="text-base font-mono font-semibold text-ink-primary tabular-nums mt-0.5 text-start">
            {templateAudit.importedTemplateCount}
            <span className="text-xs font-normal text-ink-muted">
              /{templateAudit.templateSlotCount}
            </span>
          </div>
          {templateAudit.alternatesImportedCount > 0 && (
            <div
              className="text-[10.5px] font-mono text-accent-soft tabular-nums mt-0.5 truncate"
              data-testid="font-import-stat-alternates"
            >
              +{templateAudit.alternatesImportedCount} {tr('alternates', 'بديل')}{' '}
              {templateAudit.alternateFeatureTags.length > 0 && (
                <span dir="ltr" className="text-ink-muted">
                  ({templateAudit.alternateFeatureTags.join(', ')})
                </span>
              )}
            </div>
          )}
          {templateAudit.latinImportedCount > 0 && (
            <div className="text-[10.5px] font-mono text-ink-secondary tabular-nums mt-0.5">
              +{templateAudit.latinImportedCount} {tr('Latin & digits', 'لاتيني وأرقام')}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (isMissingAlreadyOpen && templateAudit.remainingTemplateCount > 0) {
              setAuditExpanded(false);
            } else {
              openAuditTab('missing');
            }
          }}
          data-testid="font-import-stat-remaining"
          className="bg-surface-raised hover:bg-surface-hover px-3.5 py-2.5 text-start transition-colors cursor-pointer"
        >
          <div className="text-[11px] text-ink-muted">
            {tr('Remaining Unimported', 'متبقي غير مستورد')}
          </div>
          <div
            className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${
              templateAudit.remainingTemplateCount > 0
                ? 'text-status-warn-soft'
                : 'text-accent-primary'
            }`}
          >
            {templateAudit.remainingTemplateCount}
          </div>
          <div className="text-[10.5px] text-ink-secondary mt-0.5 truncate">
            {templateAudit.remainingTemplateCount === 0
              ? tr('100% template complete', 'مكتمل بالكامل')
              : isMissingAlreadyOpen
                ? tr('Shown below · click to hide', 'معروض أدناه · اضغط للإخفاء')
                : tr('Click to inspect reasons', 'اضغط لعرض الأسباب')}
          </div>
        </button>

        <div className="bg-surface-raised px-3.5 py-2.5">
          <div className="text-[11px] text-ink-muted">
            {tr('Positional · Ligatures', 'المتصلة · لام ألف والتشكيل')}
          </div>
          <div className="text-base font-mono font-semibold text-accent-primary tabular-nums mt-0.5">
            {inspection.counts.positional}
          </div>
          <div className="text-[10.5px] font-mono text-ink-secondary tabular-nums mt-0.5">
            {inspection.counts.ligatures} {tr('lig', 'لام ألف')} · {inspection.counts.diacritics}{' '}
            {tr('marks', 'تشكيل')}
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
          <div dir="ltr" className="text-[10.5px] font-mono text-ink-subtle tabular-nums mt-0.5 text-start">
            Asc {inspection.metrics.ascender} / Desc {inspection.metrics.descender}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px] text-ink-secondary border-b border-line-default pb-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span dir="ltr" className="font-mono tabular-nums">
            OT:{' '}
            {inspection.detectedFeatures.length > 0
              ? inspection.detectedFeatures.join(', ')
              : tr('None detected (Presentation/Cmap fallback)', 'غير موجودة')}
          </span>
          {inspection.importedGposSummary.totalImportedAnchors > 0 && (
            <span
              className="font-mono tabular-nums text-accent-soft"
              data-testid="font-import-stat-gpos-anchors"
            >
              · {inspection.importedGposSummary.totalImportedAnchors}{' '}
              {tr('GPOS anchors', 'نقطة ارتكاز GPOS')}
              {inspection.importedGposSummary.hasCursiveAttachment
                ? ` (${tr('incl. curs', 'شاملاً curs')})`
                : ''}
            </span>
          )}
          {(() => {
            const r = inspection.importedShapingRules;
            const totalRules =
              r.localizationRules.length +
              r.compositionRules.length +
              r.customLigatures.length +
              r.contextualRules.length;
            if (totalRules === 0) return null;
            const parts: string[] = [];
            if (r.localizationRules.length > 0) parts.push(`${r.localizationRules.length} locl`);
            if (r.compositionRules.length > 0) parts.push(`${r.compositionRules.length} ccmp`);
            if (r.customLigatures.length > 0) parts.push(`${r.customLigatures.length} liga`);
            if (r.contextualRules.length > 0) parts.push(`${r.contextualRules.length} calt`);
            return (
              <span
                className="font-mono tabular-nums text-accent-soft"
                data-testid="font-import-stat-gsub-rules"
              >
                · {totalRules} {tr('GSUB rules', 'قاعدة GSUB')}{' '}
                <span dir="ltr" className="text-ink-muted">
                  ({parts.join(' · ')})
                </span>
              </span>
            );
          })()}
        </div>
        {inspection.unmappedSourceGlyphsCount > 0 && (
          <button
            type="button"
            onClick={() => openAuditTab('skipped')}
            data-testid="font-import-skipped-trigger"
            className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary hover:text-ink-bright underline decoration-line-default underline-offset-4 transition-colors cursor-pointer tabular-nums"
          >
            <span>
              {tr(
                `${inspection.unmappedSourceGlyphsCount} extra source glyphs outside template`,
                `${inspection.unmappedSourceGlyphsCount} محرفاً إضافياً في الملف خارج القالب`,
              )}
            </span>
            <span className="text-accent-primary no-underline font-medium">
              ({tr('Why?', 'لماذا؟')})
            </span>
          </button>
        )}
      </div>

      <FontImportAuditPanel
        ref={auditPanelRef}
        inspection={inspection}
        templateAudit={templateAudit}
        activeTab={auditTab}
        expanded={auditExpanded}
        highlighted={auditHighlighted}
        forceOpenSlotName={forceOpenSlotName}
        onSelectTab={setAuditTab}
        onToggleExpanded={() => setAuditExpanded((prev) => !prev)}
      />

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
          <span>
            {inspection.importedGposSummary.totalImportedAnchors > 0
              ? tr(
                  'Keep original GPOS anchors & fill missing',
                  'اعتماد مرتكزات الملف الأصلي وتوليد الناقص تلقائياً',
                )
              : tr('Auto-place Arabic mark anchors', 'إضافة نقاط تثبيت التشكيل تلقائياً')}
          </span>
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
                ...(inspection.counts.alternates > 0
                  ? ([
                      [
                        'alternates',
                        `${tr('Alternates', 'البدائل')} (${inspection.counts.alternates})`,
                      ],
                    ] as const)
                  : []),
              ] as ReadonlyArray<readonly [ImportPreviewFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                data-testid={`font-import-preview-tab-${key}`}
                onClick={() => onSetPreviewFilter(key)}
                className={`px-2.5 py-1 text-[11px] rounded-none transition-colors cursor-pointer tabular-nums ${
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
                  {matchLabel(glyph)}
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
