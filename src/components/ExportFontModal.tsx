import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Code,
  DownloadSimple,
  FileArchive,
  Package,
  SlidersHorizontal,
  X,
} from '@phosphor-icons/react';
import {
  getCachedCompiledLocalFormats,
  setCachedCompiledLocalFormats,
} from '../domain/compiledMatrixCache';
import {
  buildProjectExportOverview,
  formatCompiledByteSize,
} from '../domain/exportDeliverables';
import type { LocalFontCompileOptions, LocalFontCompileResult } from '../domain/localFontCompiler';
import type { FontProject, ProjectExportConfig } from '../domain/types';
import { validateProject } from '../domain/validation';
import type { VariableFontCompileOptions } from '../domain/variable/variableFontCompiler';
import type { WebfontKitOptions } from '../domain/webfontKit';
import { formatErrorCount } from '../i18n/arabicFormatting';
import { useUiLocale } from '../i18n/uiLocale';
import { compileFormatMatrixInWorker, isAbortError } from '../services/fontCompilerWorkerClient';
import { useStudioPreferences } from '../state/StudioPreferencesContext';
import { ExportFoundryProfileBar } from './export/ExportFoundryProfileBar';
import { StudioCheckbox } from './ui/StudioCheckbox';
import { StudioModal } from './ui/StudioModal';
import { StudioProgressBar } from './ui/StudioProgressBar';
import { StudioSkeleton } from './ui/StudioSkeleton';
import { StudioSpinner } from './ui/StudioSpinner';

interface ExportFontModalProps {
  open: boolean;
  project: FontProject;
  buildingLocalFont: boolean;
  buildingVariableFont?: boolean;
  onClose: () => void;
  onUpdateExportConfig: (exportConfig: ProjectExportConfig) => void;
  onDownloadLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onDownloadVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onSyncVariableMasters?: () => void;
  onExportWebfontKit: (options?: WebfontKitOptions) => Promise<void>;
  onExportProjectArchive: () => void;
  onExportUfoPackage?: () => void;
  onOpenBuildWorkspace: () => void;
}

export function ExportFontModal({
  open,
  project,
  buildingLocalFont,
  buildingVariableFont = false,
  onClose,
  onUpdateExportConfig,
  onDownloadLocalFont,
  onDownloadVariableFont,
  onSyncVariableMasters,
  onExportWebfontKit,
  onExportProjectArchive,
  onExportUfoPackage,
  onOpenBuildWorkspace,
}: ExportFontModalProps) {
  const { locale, tr } = useUiLocale();
  const { preferences } = useStudioPreferences();
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const selectedFoundryProfile = useMemo(
    () =>
      selectedProfileId
        ? preferences.foundry.profiles.find((p) => p.id === selectedProfileId) ?? null
        : null,
    [preferences.foundry.profiles, selectedProfileId],
  );
  const removeOverlapsOnExport = project.exportConfig?.removeOverlapsOnExport ?? true;
  const enableScreenHinting = project.exportConfig?.enableScreenHinting ?? true;

  const matrixBaseOptions = useMemo(
    () => ({
      includeGdef: true,
      includeGpos: true,
      includeLegacyKern: true,
      includeEmptySlots: false,
      removeOverlapsOnExport,
      enableScreenHinting,
      foundryProfile: selectedFoundryProfile,
    }),
    [enableScreenHinting, removeOverlapsOnExport, selectedFoundryProfile],
  );

  const [formatMatrix, setFormatMatrix] = useState<{
    otf: LocalFontCompileResult | null;
    ttf: LocalFontCompileResult | null;
    woff: LocalFontCompileResult | null;
    woff2: LocalFontCompileResult | null;
  }>(() => getCachedCompiledLocalFormats(project, matrixBaseOptions) ?? {
    otf: null,
    ttf: null,
    woff: null,
    woff2: null,
  });

  const overview = useMemo(
    () => buildProjectExportOverview(project, validateProject(project, locale)),
    [locale, project],
  );

  useEffect(() => {
    if (!open) return;
    const cached = getCachedCompiledLocalFormats(project, matrixBaseOptions);
    if (cached) {
      setFormatMatrix(cached);
      return;
    }

    const controller = new AbortController();
    setFormatMatrix({ otf: null, ttf: null, woff: null, woff2: null });
    compileFormatMatrixInWorker(project, matrixBaseOptions, {
      signal: controller.signal,
      onFormatReady: (format, result) => {
        if (controller.signal.aborted) return;
        setFormatMatrix((prev) => ({ ...prev, [format]: result }));
      },
    })
      .then((complete) => {
        if (controller.signal.aborted) return;
        setCachedCompiledLocalFormats(project, matrixBaseOptions, complete);
        setFormatMatrix(complete);
      })
      .catch((err) => {
        if (!isAbortError(err) && !controller.signal.aborted) {
          console.error('[ExportFontModal] Failed compiling format matrix:', err);
        }
      });

    return () => controller.abort();
  }, [matrixBaseOptions, open, project]);

  if (!open) return null;

  const isVariableEnabled = Boolean(project.variableFont?.enabled);
  const exportLockedByQa =
    preferences.export.blockExportOnCriticalErrors && overview.blockingErrors > 0;
  const preferredFormatsSet = new Set(preferences.export.preferredFormats);

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      dismissible={!buildingLocalFont && !buildingVariableFont}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      ariaLabelledBy="export-modal-title"
      testId="export-font-modal"
      overlayClassName="bg-black/72 backdrop-blur-[2px]"
      panelClassName="max-w-[660px] bg-surface-panel border-white/[0.11] rounded-none shadow-[0_24px_64px_rgba(0,0,0,0.62)] max-h-[90vh]"
      header={
        <div className="px-5 py-4 bg-surface-well border-b border-white/[0.07] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="export-modal-title"
              className="text-[15px] font-semibold tracking-[-0.015em] text-ink-bright"
            >
              {tr('Export Font & Packages', 'تصدير الخط وحزم المشروع')}
            </h2>
            <p className="text-[11.5px] text-ink-subtle mt-1 font-mono tabular-nums">
              {project.metadata.familyName} {project.metadata.styleName} ·{' '}
              <span dir="ltr">v{project.metadata.version}</span> ·{' '}
              <span dir="ltr" className="text-ink-secondary">
                {overview.outlinedCount}/{overview.totalCount}
              </span>{' '}
              {tr('glyphs drawn', 'حرف مرسوم')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={buildingLocalFont || buildingVariableFont}
            aria-label={tr('Close export dialog', 'إغلاق نافذة التصدير')}
            className="studio-btn p-1.5 rounded-none transition-colors cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X weight="bold" className="w-4 h-4" />
          </button>
        </div>
      }
    >
        {(buildingLocalFont || buildingVariableFont) && (
          <StudioProgressBar
            size="xs"
            tone="accent"
            ariaLabel={tr('Compiling font binary', 'جارٍ تجميع ملف الخط')}
            className="shrink-0"
          />
        )}

        {/* Deliverables List */}
        <div className="p-5 overflow-y-auto space-y-5 bg-surface-base">
          <ExportFoundryProfileBar
            project={project}
            selectedProfileId={selectedProfileId}
            onSelectProfileId={setSelectedProfileId}
            testId="export-modal-foundry-profile-select"
          />

          {exportLockedByQa && (
            <div
              data-testid="export-modal-qa-lock-banner"
              role="alert"
              className="px-4 py-3 rounded-none bg-status-danger/[0.10] border border-status-danger/35 flex flex-wrap items-center justify-between gap-3 text-xs text-status-danger-soft"
            >
              <span>
                {tr(
                  `Export is blocked by Studio QA preferences (${overview.blockingErrors} critical error(s) must be resolved first).`,
                  `التصدير محظور وفق تفضيلات الفحص (${formatErrorCount(overview.blockingErrors, 'ar', 'validation')} يجب معالجتها أولاً).`,
                )}
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBuildWorkspace();
                }}
                className="studio-btn h-7 px-2.5 text-[11px] font-medium rounded-none cursor-pointer shrink-0"
              >
                {tr('Fix in Validation', 'معالجة الأخطاء')}
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink-primary">
                {tr('Installable Font Files', 'ملفات الخط القابلة للتثبيت والاستخدام')}
              </span>
              {overview.blockingErrors > 0 && !exportLockedByQa && (
                <span className="text-[11px] text-status-warn-soft">
                  {locale === 'ar'
                    ? `${formatErrorCount(overview.blockingErrors, 'ar', 'validation')} — التصدير الجزئي متاح`
                    : `${formatErrorCount(overview.blockingErrors, 'en', 'validation')} — partial export active`}
                </span>
              )}
            </div>

            <div className="bg-surface-panel border border-white/[0.08] rounded-none divide-y divide-white/[0.06] overflow-hidden">
              {overview.formats.map((spec) => {
                const compiled = formatMatrix[spec.format];
                const isHeroStatic =
                  !isVariableEnabled && spec.format === preferences.export.defaultFormat;
                const isPreferred = preferredFormatsSet.has(spec.format);
                return (
                  <div
                    key={spec.format}
                    className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline gap-2">
                        <span
                          dir="ltr"
                          className={`text-xs font-mono font-semibold ${
                            isHeroStatic ? 'text-accent-soft' : 'text-ink-bright'
                          }`}
                        >
                          {spec.badge}
                        </span>
                        <span className="text-xs font-medium text-ink-primary">
                          {tr(spec.titleEn, spec.titleAr)}
                        </span>
                        {isPreferred && (
                          <span className="text-[10px] font-medium text-accent-soft">
                            {tr('Preferred', 'مفضّل')}
                          </span>
                        )}
                        <span className="text-[11px] text-ink-subtle font-mono tabular-nums inline-flex items-center" dir="ltr">
                          {compiled ? (
                            formatCompiledByteSize(compiled.bytes.byteLength)
                          ) : (
                            <StudioSkeleton className="h-3 w-11 inline-block" />
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary">
                        {tr(spec.useCaseEn, spec.useCaseAr)} ·{' '}
                        <span dir="ltr" className="font-mono text-ink-subtle whitespace-nowrap">
                          {spec.filename}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={buildingLocalFont || exportLockedByQa}
                      data-testid={`export-modal-download-${spec.format}`}
                      onClick={() =>
                        void onDownloadLocalFont({
                          ...matrixBaseOptions,
                          format: spec.format,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs rounded-none transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                        isHeroStatic
                          ? 'studio-btn-primary'
                          : 'studio-btn font-medium'
                      }`}
                    >
                      {buildingLocalFont ? (
                        <StudioSpinner size="xs" tone={isHeroStatic ? 'ink' : 'accent'} />
                      ) : (
                        <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {tr('Download', 'تنزيل')}{' '}
                        <span dir="ltr" className="font-mono">
                          {spec.badge}
                        </span>
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* OpenType 1.9 Variable Font Deliverables */}
          {(onDownloadVariableFont || onSyncVariableMasters) && (
            <div data-testid="export-modal-variable-section" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink-primary">
                  {tr('OpenType 1.9 Variable Font', 'الخط المتغير (OpenType 1.9 Variable Font)')}
                </span>
                {isVariableEnabled && project.variableFont && (
                  <span dir="ltr" className="text-[11px] font-mono tabular-nums text-accent-soft">
                    {project.variableFont.axes
                      .map((a) => `${a.tag} ${Math.round(a.minValue)}–${Math.round(a.maxValue)}`)
                      .join(' · ')}
                  </span>
                )}
              </div>

              {isVariableEnabled ? (
                <div className="bg-surface-panel border border-white/[0.08] rounded-none divide-y divide-white/[0.06] overflow-hidden">
                  <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline gap-2">
                        <span dir="ltr" className="text-xs font-mono font-semibold text-ink-bright">
                          VF.TTF
                        </span>
                        <span className="text-xs font-medium text-ink-primary">
                          {tr('Variable TrueType', 'خط متغير TrueType')}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary">
                        {tr(
                          'Single desktop & design variable font (fvar, STAT, gvar, HVAR, GDEF/GPOS).',
                          'ملف خط متغير واحد لسطح المكتب وبرامج التصميم بجميع الأوزان المتصلة.',
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={buildingVariableFont || !onDownloadVariableFont || exportLockedByQa}
                      data-testid="export-modal-download-vf-ttf"
                      onClick={() =>
                        void onDownloadVariableFont?.({
                          format: 'vf-ttf',
                          foundryProfile: selectedFoundryProfile,
                        })
                      }
                      className="studio-btn h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-none cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
                      <span>
                        {tr('Download', 'تنزيل')} <span dir="ltr" className="font-mono">VF.TTF</span>
                      </span>
                    </button>
                  </div>

                  <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline gap-2">
                        <span dir="ltr" className="text-xs font-mono font-semibold text-accent-soft">
                          VF.WOFF2
                        </span>
                        <span className="text-xs font-medium text-ink-bright">
                          {tr('Variable Webfont (Brotli)', 'خط ويب متغير (مضغوط)')}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary">
                        {(() => {
                          const masterCount = Math.max(4, project.variableFont?.masters.length ?? 4);
                          const hasSecondAxis = (project.variableFont?.axes.length ?? 1) > 1;
                          return hasSecondAxis
                            ? tr(
                                `One compressed multi-axis webfont replacing ${masterCount} static masters.`,
                                `ملف ويب متغير مضغوط واحد يغني عن ${masterCount} ملفات ماستر منفصلة.`,
                              )
                            : tr(
                                'One compressed webfont replacing Light, Regular, Bold & Black.',
                                'ملف ويب مضغوط واحد يغني عن 4 ملفات أوزان منفصلة.',
                              );
                        })()}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={buildingVariableFont || !onDownloadVariableFont || exportLockedByQa}
                      data-testid="export-modal-download-vf-woff2"
                      onClick={() =>
                        void onDownloadVariableFont?.({
                          format: 'vf-woff2',
                          foundryProfile: selectedFoundryProfile,
                        })
                      }
                      className="studio-btn-primary h-8 inline-flex items-center gap-1.5 px-3.5 text-xs rounded-none cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
                      <span>
                        {tr('Download', 'تنزيل')}{' '}
                        <span dir="ltr" className="font-mono">VF.WOFF2</span>
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-surface-panel border border-white/[0.08] rounded-none px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11.5px] text-ink-secondary flex-1 min-w-[200px]">
                    {tr(
                      'Enable Variable Font (300–900) to export continuous Variable .TTF & .WOFF2 files.',
                      'فعّل الخط المتغير (300–900) لتصدير ملفات Variable .TTF و.WOFF2 بسماكة متصلة.',
                    )}
                  </p>
                  {onSyncVariableMasters && (
                    <button
                      type="button"
                      data-testid="export-modal-enable-vf-btn"
                      onClick={onSyncVariableMasters}
                      className="studio-btn-active h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-none cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <SlidersHorizontal weight="bold" className="w-3.5 h-3.5" />
                      <span>{tr('Enable Variable Font', 'تفعيل الخط المتغير')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Bundles & Source Archive */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-ink-primary">
              {tr('Packages & Source Backup', 'الحزم الشاملة وملف المشروع')}
            </div>

            <div className={`grid grid-cols-1 ${onExportUfoPackage ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
              <div className="bg-surface-panel border border-white/[0.08] rounded-none p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-bright">
                    <Package weight="regular" className="w-4 h-4 text-ink-secondary shrink-0" />
                    <span>{tr('All Formats + Web Kit (.zip)', 'جميع الصيغ وحزمة الويب (.zip)')}</span>
                  </div>
                  <p className="text-[11px] text-ink-secondary leading-relaxed">
                    {isVariableEnabled
                      ? tr(
                          'Bundles static + Variable (.WOFF2, .TTF) fonts, @font-face CSS, and interactive HTML specimen.',
                          'يجمع الصيغ الثابتة والمتغيرة (.WOFF2 و.TTF) مع CSS وصفحة معاينة HTML تفاعلية.',
                        )
                      : tr(
                          'Bundles .WOFF2, .WOFF, .TTF, .OTF, @font-face CSS, and an HTML specimen page.',
                          'يجمع ملفات .WOFF2 و.WOFF و.TTF و.OTF مع ملف CSS وصفحة معاينة HTML.',
                        )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={buildingLocalFont || exportLockedByQa}
                  data-testid="export-modal-download-kit"
                  onClick={() =>
                    void onExportWebfontKit({
                      includeGpos: true,
                      includeLegacyKern: true,
                      includeEmptySlots: false,
                      removeOverlapsOnExport,
                      enableScreenHinting,
                      foundryProfile: selectedFoundryProfile,
                    })
                  }
                  className="studio-btn w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Package weight="regular" className="w-3.5 h-3.5" />
                  <span>{tr('Webfont Kit (.zip)', 'حزمة الويب (.zip)')}</span>
                </button>
              </div>

              <div className="bg-surface-panel border border-white/[0.08] rounded-none p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-bright">
                    <FileArchive weight="regular" className="w-4 h-4 text-ink-secondary shrink-0" />
                    <span>{tr('Editable Project (.mft)', 'ملف المشروع القابل للتحرير (.mft)')}</span>
                  </div>
                  <p className="text-[11px] text-ink-secondary leading-relaxed">
                    {tr(
                      'Saves full vector layers, anchors, kerning pairs, and metrics for MAHARIF.',
                      'يحفظ المسارات والمرتكزات والتقارب والمقاييس لإعادة فتحها في محارف.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="export-modal-download-mft"
                  onClick={onExportProjectArchive}
                  className="studio-btn w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileArchive weight="regular" className="w-3.5 h-3.5" />
                  <span>{tr('Save Source (.mft)', 'حفظ المشروع (.mft)')}</span>
                </button>
              </div>

              {onExportUfoPackage && (
                <div className="bg-surface-panel border border-white/[0.08] rounded-none p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink-bright">
                      <Code weight="regular" className="w-4 h-4 text-accent-soft shrink-0" />
                      <span>{tr('UFO v3 Source (.ufo.zip)', 'مصدر UFO v3 القياسي (.ufo.zip)')}</span>
                    </div>
                    <p className="text-[11px] text-ink-secondary leading-relaxed">
                      {locale === 'ar' ? (
                        <>
                          حزمة <bdi dir="ltr">UFO v3</bdi> قياسية (ملفات <bdi dir="ltr">GLIF</bdi> وبيانات الخط والتقارب و{' '}
                          <bdi dir="ltr">features.fea</bdi>) للتبادل مع <bdi dir="ltr">Glyphs</bdi> و{' '}
                          <bdi dir="ltr">RoboFont</bdi> و <bdi dir="ltr">FontLab</bdi>.
                        </>
                      ) : (
                        'Standard Unified Font Object (GLIF, plists, kerning & features.fea) for Glyphs, RoboFont & FontLab.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="export-modal-ufo-btn"
                    onClick={onExportUfoPackage}
                    className="studio-btn w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Code weight="regular" className="w-3.5 h-3.5 text-accent-soft" />
                    <span>{tr('Export UFO v3 (.ufo.zip)', 'تصدير UFO v3 (.ufo.zip)')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Non-destructive cleanup & Screen Hinting toggles */}
          <div className="space-y-2">
            <label className="flex items-center justify-between gap-3 px-4 py-3 bg-surface-panel border border-white/[0.08] rounded-none cursor-pointer select-none">
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink-bright">
                  {tr('Remove overlaps on export', 'دمج التداخلات تلقائياً عند التصدير')}
                </div>
                <div className="text-[11px] text-ink-subtle mt-0.5">
                  {tr(
                    'Unites overlapping strokes cleanly in exported binaries without altering Workspace curves.',
                    'يوحّد المسارات المتداخلة في ملف الخط النهائي دون تعديل منحنياتك الأصلية.',
                  )}
                </div>
              </div>
              <StudioCheckbox
                data-testid="export-modal-remove-overlaps-checkbox"
                checked={removeOverlapsOnExport}
                onChange={(e) =>
                  onUpdateExportConfig({
                    removeOverlapsOnExport: e.target.checked,
                    enableScreenHinting,
                  })
                }
              />
            </label>

            <label className="flex items-center justify-between gap-3 px-4 py-3 bg-surface-panel border border-white/[0.08] rounded-none cursor-pointer select-none">
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink-bright">
                  {tr(
                    'Screen Hinting & ClearType (gasp v1)',
                    'تحسين حدة الشاشات الصغيرة (gasp v1)',
                  )}
                </div>
                <div className="text-[11px] text-ink-subtle mt-0.5">
                  {tr(
                    'Emits OpenType gasp symmetric ClearType smoothing ranges for crisp rendering at 8–16pt.',
                    'يدرج جدول gasp قياسياً لتنعيم ClearType وضمان وضوح الحروف في المقاسات الصغيرة.',
                  )}
                </div>
              </div>
              <StudioCheckbox
                data-testid="export-modal-screen-hinting-checkbox"
                checked={enableScreenHinting}
                onChange={(e) =>
                  onUpdateExportConfig({
                    removeOverlapsOnExport,
                    enableScreenHinting: e.target.checked,
                  })
                }
              />
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/[0.07] bg-surface-well flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            data-testid="export-modal-open-build-btn"
            onClick={() => {
              onClose();
              onOpenBuildWorkspace();
            }}
            className="studio-btn-elevated h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer"
          >
            <SlidersHorizontal weight="bold" className="w-3.5 h-3.5 text-ink-secondary" />
            <span>
              {tr(
                'Open Advanced Build, Validation & HarfBuzz Inspector',
                'فتح شاشة البناء المتقدم والفحص ومعاينة HarfBuzz',
              )}
            </span>
            <ArrowRight weight="bold" className={`w-3.5 h-3.5 ${locale === 'ar' ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="studio-btn h-8 px-3.5 text-xs font-medium rounded-none transition-colors cursor-pointer"
          >
            {tr('Done', 'تم')}
          </button>
        </div>
    </StudioModal>
  );
}
