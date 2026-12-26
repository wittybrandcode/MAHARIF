import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ClockCounterClockwise,
  FloppyDisk,
  IdentificationCard,
  Plus,
  Ruler,
  Stack,
} from '@phosphor-icons/react';
import {
  generateArabicGlyphInventory,
  getCoveragePresetConfig,
} from '../domain/arabicInventory';
import { DEFAULT_VENDOR_ID } from '../domain/commercialMetadata';
import { FontMetadataSchema } from '../domain/schemas';
import { useUiLocale } from '../i18n/uiLocale';
import { useStudioPreferences } from '../state/StudioPreferencesContext';
import { ProjectMetadataLegalCard } from './settings/ProjectMetadataLegalCard';
import { ProjectOpenTypeClassCard } from './settings/ProjectOpenTypeClassCard';
import { StudioCheckbox } from './ui/StudioCheckbox';
import { STUDIO_TEXT_INPUT_CLASS, STUDIO_TEXTAREA_CLASS } from './ui/studioFieldClasses';
import type {
  CoverageConfig,
  CoveragePreset,
  FontMetadata,
  FontProject,
  ProjectExportConfig,
  ProjectSnapshot,
} from '../domain/types';

interface ProjectSettingsViewProps {
  project: FontProject;
  snapshots: ProjectSnapshot[];
  onSaveMetadata: (metadata: FontMetadata) => void;
  onSaveCoverage: (coverage: CoverageConfig) => void;
  onUpdateExportConfig: (exportConfig: ProjectExportConfig) => void;
  onOpenMetrics: () => void;
  onCreateSnapshot: (label: string) => Promise<ProjectSnapshot | null>;
  onOpenSnapshots: () => void;
}

type ToggleableCoverageKey = keyof Omit<CoverageConfig, 'preset' | 'arabicLetters'>;

export function ProjectSettingsView({
  project,
  snapshots,
  onSaveMetadata,
  onSaveCoverage,
  onUpdateExportConfig,
  onOpenMetrics,
  onCreateSnapshot,
  onOpenSnapshots,
}: ProjectSettingsViewProps) {
  const { locale, tr } = useUiLocale();
  const { preferences } = useStudioPreferences();
  const [metadata, setMetadata] = useState<FontMetadata>(project.metadata);
  const [coverage, setCoverage] = useState<CoverageConfig>(project.coverage);
  const [metaErrors, setMetaErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setMetadata(project.metadata);
    setCoverage(project.coverage);
    setMetaErrors({});
  }, [project.id, project.metadata, project.coverage]);

  const projectedSlotCount = useMemo(
    () =>
      generateArabicGlyphInventory(
        coverage,
        project.metrics,
        '2026-01-01T00:00:00.000Z',
      ).length,
    [coverage, project.metrics],
  );

  const isMetaDirty = useMemo(
    () => JSON.stringify(metadata) !== JSON.stringify(project.metadata),
    [metadata, project.metadata],
  );

  const handleMetadataSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result = FontMetadataSchema.safeParse(metadata);
    if (!result.success) {
      const errs: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!errs[key]) errs[key] = issue.message;
      }
      setMetaErrors(errs);
      return;
    }
    setMetaErrors({});
    onSaveMetadata(result.data);
  };

  const handleCoverageSave = () => {
    onSaveCoverage(coverage);
  };

  const coverageOptions: Array<[ToggleableCoverageKey, string]> = [
    ['hamzaForms', tr('Hamza Variants', 'أشكال الهمزة')],
    ['diacritics', tr('Diacritics', 'الحركات والتشكيل')],
    ['numerals', tr('Numerals', 'الأرقام')],
    ['punctuation', tr('Punctuation', 'علامات الترقيم')],
    ['ligatures', tr('Lam-Alef Ligatures', 'رباط لام ألف')],
    ['alternates', tr('Alternates', 'البدائل')],
    ['ornaments', tr('Ornaments & Borders', 'الزخارف والفواصل')],
    ['symbols', tr('Arabic Symbols', 'الرموز العربية')],
  ];

  const maxSnapshots = preferences.persistence.maxSnapshotsPerProject;

  return (
    <div
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-surface-base"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className="shrink-0 px-4 py-2 bg-surface-hover border-b border-line-default flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-ink-primary whitespace-nowrap">
            {tr('Project Settings', 'إعدادات المشروع')}
          </h1>
          <span className="text-[11px] tabular-nums text-ink-muted truncate inline-flex items-center gap-1.5">
            <bdi dir="ltr" className="font-mono">
              {project.metadata.familyName}
            </bdi>
            <span aria-hidden="true">·</span>
            <span>
              <span dir="ltr" className="font-mono">
                {project.glyphs.length}
              </span>{' '}
              {tr('slots', 'خانة')}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isMetaDirty && (
            <span className="text-[11px] text-status-warn font-medium whitespace-nowrap">
              {tr('Unsaved changes', 'تعديلات غير محفوظة')}
            </span>
          )}
          <button
            type="submit"
            form="project-metadata-form"
            data-testid="settings-save-metadata-btn"
            className="studio-btn-primary h-[26px] inline-flex items-center gap-1.5 px-3 text-[11px] font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
          >
            <FloppyDisk weight="fill" className="w-3.5 h-3.5" />
            <span>{tr('Save Metadata', 'حفظ البيانات')}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-surface-panel">
        <form
          id="project-metadata-form"
          onSubmit={handleMetadataSubmit}
          noValidate
          className="w-full grid grid-cols-1 xl:grid-cols-2 gap-4 items-start"
        >
          {/* Primary Column: Identity & Naming + Legal & Licensing */}
          <div className="space-y-4 min-w-0">
            {/* 1. Identity & Naming */}
            <section
              data-testid="settings-identity-card"
              className="bg-surface-raised border border-line-default rounded-none overflow-hidden"
            >
              <div className="px-3.5 py-2 border-b border-line-default bg-surface-hover flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <IdentificationCard weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
                  <h2 className="text-xs font-semibold text-ink-primary truncate">
                    {tr('Identity & Naming', 'الهوية والتسمية')}
                  </h2>
                </div>
                <span dir="ltr" className="text-[10px] font-mono text-ink-muted shrink-0">
                  name &amp; achVendID
                </span>
              </div>

              <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="settings-family" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Family Name', 'اسم العائلة')}
                  </label>
                  <input
                    id="settings-family"
                    data-testid="settings-family"
                    type="text"
                    dir="auto"
                    value={metadata.familyName}
                    onChange={(e) => setMetadata({ ...metadata, familyName: e.target.value })}
                    className={STUDIO_TEXT_INPUT_CLASS}
                  />
                  {metaErrors.familyName && (
                    <p className="text-[11px] text-status-danger mt-1">{metaErrors.familyName}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-style" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Style Name', 'النمط / الوزن')}
                  </label>
                  <input
                    id="settings-style"
                    data-testid="settings-style"
                    type="text"
                    dir="auto"
                    value={metadata.styleName}
                    onChange={(e) => setMetadata({ ...metadata, styleName: e.target.value })}
                    className={STUDIO_TEXT_INPUT_CLASS}
                  />
                  {metaErrors.styleName && (
                    <p className="text-[11px] text-status-danger mt-1">{metaErrors.styleName}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-preferred-family" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Preferred Family (NameID 16)', 'العائلة الطباعية (NameID 16)')}
                  </label>
                  <input
                    id="settings-preferred-family"
                    data-testid="settings-preferred-family"
                    type="text"
                    dir="auto"
                    placeholder={tr('Optional for multi-weight families', 'اختياري للعائلات متعددة الأوزان')}
                    value={metadata.preferredFamily ?? ''}
                    onChange={(e) => setMetadata({ ...metadata, preferredFamily: e.target.value })}
                    className={STUDIO_TEXT_INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="settings-preferred-subfamily" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Preferred Subfamily (NameID 17)', 'النمط الطباعي (NameID 17)')}
                  </label>
                  <input
                    id="settings-preferred-subfamily"
                    data-testid="settings-preferred-subfamily"
                    type="text"
                    dir="auto"
                    placeholder={tr('e.g. SemiBold, Display Light', 'مثال: شبه عريض أو خفيف للعرض')}
                    value={metadata.preferredSubfamily ?? ''}
                    onChange={(e) => setMetadata({ ...metadata, preferredSubfamily: e.target.value })}
                    className={STUDIO_TEXT_INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="settings-designer" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Designer (NameID 9)', 'المصمم (NameID 9)')}
                  </label>
                  <input
                    id="settings-designer"
                    data-testid="settings-designer"
                    type="text"
                    dir="auto"
                    value={metadata.designer}
                    onChange={(e) => setMetadata({ ...metadata, designer: e.target.value })}
                    className={STUDIO_TEXT_INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="settings-foundry" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Foundry (NameID 8)', 'المسبك (NameID 8)')}
                  </label>
                  <input
                    id="settings-foundry"
                    data-testid="settings-foundry"
                    type="text"
                    dir="auto"
                    value={metadata.foundry}
                    onChange={(e) => setMetadata({ ...metadata, foundry: e.target.value })}
                    className={STUDIO_TEXT_INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="settings-version" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Version (NameID 5)', 'الإصدار (NameID 5)')}
                  </label>
                  <input
                    id="settings-version"
                    data-testid="settings-version"
                    type="text"
                    dir="ltr"
                    value={metadata.version}
                    onChange={(e) => setMetadata({ ...metadata, version: e.target.value })}
                    className={`${STUDIO_TEXT_INPUT_CLASS} font-mono tabular-nums`}
                  />
                  {metaErrors.version && (
                    <p className="text-[11px] text-status-danger mt-1">{metaErrors.version}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-vendor-id" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Vendor ID (4 ASCII chars)', 'معرّف المسبك (4 أحرف ASCII)')}
                  </label>
                  <input
                    id="settings-vendor-id"
                    data-testid="settings-vendor-id"
                    type="text"
                    dir="ltr"
                    maxLength={4}
                    placeholder={DEFAULT_VENDOR_ID}
                    value={metadata.vendorId ?? ''}
                    onChange={(e) => setMetadata({ ...metadata, vendorId: e.target.value })}
                    className={`${STUDIO_TEXT_INPUT_CLASS} font-mono uppercase tracking-wider`}
                  />
                  {metaErrors.vendorId && (
                    <p className="text-[11px] text-status-danger mt-1">{metaErrors.vendorId}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="settings-sample-text" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Sample Text (NameID 19)', 'نص العينة الافتراضي (NameID 19)')}
                  </label>
                  <input
                    id="settings-sample-text"
                    data-testid="settings-sample-text"
                    type="text"
                    dir="auto"
                    placeholder={tr(
                      'Arabic specimen sentence for OS font managers (e.g. أبجد هوز حطي كلمن)',
                      'جملة معاينة عربية لمديري الخطوط في النظام (مثال: أبجد هوز حطي كلمن)',
                    )}
                    value={metadata.sampleText ?? ''}
                    onChange={(e) => setMetadata({ ...metadata, sampleText: e.target.value })}
                    className={STUDIO_TEXT_INPUT_CLASS}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="settings-desc" className="block text-[11px] text-ink-secondary mb-1">
                    {tr('Description & Notes (NameID 10)', 'الوصف والملاحظات (NameID 10)')}
                  </label>
                  <textarea
                    id="settings-desc"
                    data-testid="settings-desc"
                    rows={2}
                    dir="auto"
                    value={metadata.description}
                    onChange={(e) => setMetadata({ ...metadata, description: e.target.value })}
                    className={STUDIO_TEXTAREA_CLASS}
                  />
                </div>
              </div>
            </section>

            {/* 2. Legal & Commercial Licensing */}
            <ProjectMetadataLegalCard
              metadata={metadata}
              onChange={setMetadata}
              errors={metaErrors}
            />
          </div>

          {/* Secondary Column: OpenType Classification, Coverage, Export Hygiene, Metrics & Snapshots */}
          <div className="space-y-4 min-w-0">
            {/* 3. OpenType Classification */}
            <ProjectOpenTypeClassCard
              metadata={metadata}
              onChange={setMetadata}
              errors={metaErrors}
            />

            {/* 4. Arabic Coverage Reconciliation */}
            <section
              data-testid="settings-coverage-card"
              className="bg-surface-raised border border-line-default rounded-none overflow-hidden"
            >
              <div className="px-3.5 py-2 border-b border-line-default bg-surface-hover flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xs font-semibold text-ink-primary">
                  {tr('Coverage', 'التغطية')}
                </h2>
                <button
                  type="button"
                  data-testid="settings-apply-coverage-btn"
                  onClick={handleCoverageSave}
                  className="studio-btn-primary h-[24px] inline-flex items-center gap-1.5 px-2.5 text-[11px] rounded-none transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FloppyDisk weight="fill" className="w-3 h-3" />
                  <span>{tr(`Apply (${projectedSlotCount})`, `تطبيق (${projectedSlotCount})`)}</span>
                </button>
              </div>

              <div className="p-3.5 space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['standard_arabic', tr('Standard Arabic', 'العربية الأساسية')],
                      ['arabic_extended', tr('Arabic Extended', 'العربية الموسعة')],
                      ['full_arabic_editorial', tr('Full Editorial', 'التحرير الكامل')],
                    ] as Array<[Exclude<CoveragePreset, 'custom'>, string]>
                  ).map(([presetId, label]) => (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => setCoverage(getCoveragePresetConfig(presetId))}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-none transition-colors cursor-pointer ${
                        coverage.preset === presetId
                          ? 'studio-btn-active'
                          : 'studio-btn text-ink-secondary'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 pt-2.5 border-t border-line-default">
                  {coverageOptions.map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 text-xs text-ink-primary py-0.5 cursor-pointer"
                    >
                      <StudioCheckbox
                        data-testid={`settings-coverage-${key}`}
                        checked={Boolean(coverage[key])}
                        onChange={() =>
                          setCoverage((prev) => ({
                            ...prev,
                            preset: 'custom',
                            [key]: !prev[key],
                          }))
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </section>

            {/* 5. Export Hygiene */}
            <section
              data-testid="settings-export-overlap-card"
              className="bg-surface-raised border border-line-default rounded-none p-3.5 space-y-2.5"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <Stack weight="fill" className="w-4 h-4 text-accent-primary shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <h2 className="text-xs font-medium text-ink-primary">
                    {tr('Export Overlap Cleanup', 'دمج تداخلات التصدير غير التدميري')}
                  </h2>
                  <p className="text-[11px] text-ink-muted">
                    {tr(
                      'Automatically unite overlapping contours during .OTF/.TTF/.WOFF build while preserving editable curves in Workspace.',
                      'يوحّد المسارات المتداخلة تلقائياً في نسخة التصدير النهائية دون تعديل منحنياتك الأصلية في مساحة الرسم.',
                    )}
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-primary cursor-pointer select-none">
                <StudioCheckbox
                  data-testid="settings-remove-overlaps-checkbox"
                  checked={project.exportConfig?.removeOverlapsOnExport ?? true}
                  onChange={(e) =>
                    onUpdateExportConfig({ removeOverlapsOnExport: e.target.checked })
                  }
                />
                <span>{tr('Remove overlaps on export', 'دمج التداخلات تلقائياً عند التصدير')}</span>
              </label>
            </section>

            {/* 6. Metrics Link & Snapshots */}
            <div className="bg-surface-raised border border-line-default rounded-none divide-y divide-line-default min-w-0">
              <section
                data-testid="settings-metrics-link-card"
                className="p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Ruler weight="fill" className="w-4 h-4 text-accent-primary shrink-0" />
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="text-xs font-medium text-ink-primary">
                      {tr('Global Font Metrics', 'المقاييس العامة للخط')}
                    </h2>
                    <div className="text-[11px] text-ink-muted font-mono tabular-nums" dir="ltr">
                      {project.metrics.unitsPerEm} UPM · Asc {project.metrics.ascender} · Body{' '}
                      {project.metrics.arabicBodyHeight} · AW {project.metrics.defaultAdvanceWidth}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="settings-open-metrics-btn"
                  onClick={onOpenMetrics}
                  className="studio-btn-elevated h-[26px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>{tr('Edit in Metrics & Kerning', 'تعديل في المقاييس والتقارب')}</span>
                  <ArrowRight weight="fill" className={`w-3.5 h-3.5 ${locale === 'ar' ? 'rotate-180' : ''}`} />
                </button>
              </section>

              <section
                data-testid="settings-snapshots-card"
                className="p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ClockCounterClockwise weight="fill" className="w-4 h-4 text-accent-primary shrink-0" />
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="text-xs font-medium text-ink-primary">
                      {tr('Snapshots', 'نقاط الاسترجاع')}
                    </h2>
                    <div className="text-[11px] text-ink-muted font-mono tabular-nums truncate">
                      {snapshots.length}/{maxSnapshots}
                      {snapshots[0] ? ` · ${snapshots[0].label}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="settings-quick-snapshot-btn"
                    onClick={() =>
                      void onCreateSnapshot(
                        `${tr('Checkpoint', 'نقطة حفظ')} · ${new Date().toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`,
                      )
                    }
                    className="studio-btn-elevated h-[26px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus weight="fill" className="w-3.5 h-3.5 text-accent-primary" />
                    <span>{tr('New Snapshot', 'لقطة جديدة')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="settings-manage-snapshots-btn"
                    onClick={onOpenSnapshots}
                    className="studio-btn-primary h-[26px] inline-flex items-center gap-1.5 px-2.5 text-[11px] rounded-none transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ClockCounterClockwise weight="fill" className="w-3.5 h-3.5" />
                    <span>{tr('Manage', 'إدارة')}</span>
                  </button>
                </div>
              </section>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
