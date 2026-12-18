import { useEffect, useMemo, useRef, useState } from 'react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  ArrowRight,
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
import { StudioCheckbox } from './ui/StudioCheckbox';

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
  onOpenBuildWorkspace,
}: ExportFontModalProps) {
  const { locale, tr } = useUiLocale();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const removeOverlapsOnExport = project.exportConfig?.removeOverlapsOnExport ?? true;

  useModalFocusTrap(dialogRef, open);

  const matrixBaseOptions = useMemo(
    () => ({
      includeGdef: true,
      includeGpos: true,
      includeLegacyKern: true,
      includeEmptySlots: false,
      removeOverlapsOnExport,
    }),
    [removeOverlapsOnExport],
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        data-testid="export-font-modal"
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="w-full max-w-[660px] bg-[#1A1E26] border border-white/[0.11] rounded-[12px] shadow-[0_24px_64px_rgba(0,0,0,0.62)] overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#181C24] border-b border-white/[0.07] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="export-modal-title"
              className="text-[15px] font-semibold tracking-[-0.015em] text-[#F5F7FA]"
            >
              {tr('Export Font & Packages', 'تصدير الخط وحزم المشروع')}
            </h2>
            <p className="text-[11.5px] text-[#7D8594] mt-1 font-mono tabular-nums">
              {project.metadata.familyName} {project.metadata.styleName} ·{' '}
              <span dir="ltr">v{project.metadata.version}</span> ·{' '}
              <span dir="ltr" className="text-[#A8B0BE]">
                {overview.outlinedCount}/{overview.totalCount}
              </span>{' '}
              {tr('glyphs drawn', 'حرف مرسوم')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Close export dialog', 'إغلاق نافذة التصدير')}
            className="studio-btn p-1.5 rounded-[6px] transition-colors cursor-pointer shrink-0"
          >
            <X weight="bold" className="w-4 h-4" />
          </button>
        </div>

        {/* Deliverables List */}
        <div className="p-5 overflow-y-auto space-y-5 bg-[#14171D]">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#E6E9EF]">
                {tr('Installable Font Files', 'ملفات الخط القابلة للتثبيت والاستخدام')}
              </span>
              {overview.blockingErrors > 0 && (
                <span className="text-[11px] text-[#F2C97D]">
                  {locale === 'ar'
                    ? `${formatErrorCount(overview.blockingErrors, 'ar', 'validation')} — التصدير الجزئي متاح`
                    : `${formatErrorCount(overview.blockingErrors, 'en', 'validation')} — partial export active`}
                </span>
              )}
            </div>

            <div className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] divide-y divide-white/[0.06] overflow-hidden">
              {overview.formats.map((spec) => {
                const compiled = formatMatrix[spec.format];
                const isHeroStatic = !isVariableEnabled && spec.format === 'otf';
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
                            isHeroStatic ? 'text-[#A8DC63]' : 'text-[#F5F7FA]'
                          }`}
                        >
                          {spec.badge}
                        </span>
                        <span className="text-xs font-medium text-[#E6E9EF]">
                          {tr(spec.titleEn, spec.titleAr)}
                        </span>
                        <span className="text-[11px] text-[#7D8594] font-mono tabular-nums" dir="ltr">
                          {compiled ? formatCompiledByteSize(compiled.bytes.byteLength) : '…'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A8B0BE]">
                        {tr(spec.useCaseEn, spec.useCaseAr)} ·{' '}
                        <span dir="ltr" className="font-mono text-[#7D8594] whitespace-nowrap">
                          {spec.filename}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={buildingLocalFont}
                      data-testid={`export-modal-download-${spec.format}`}
                      onClick={() =>
                        void onDownloadLocalFont({
                          ...matrixBaseOptions,
                          format: spec.format,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs rounded-[5px] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                        isHeroStatic
                          ? 'studio-btn-primary'
                          : 'studio-btn font-medium'
                      }`}
                    >
                      <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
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
                <span className="font-semibold text-[#E6E9EF]">
                  {tr('OpenType 1.9 Variable Font', 'الخط المتغير (OpenType 1.9 Variable Font)')}
                </span>
                {isVariableEnabled && project.variableFont && (
                  <span dir="ltr" className="text-[11px] font-mono tabular-nums text-[#A8DC63]">
                    {project.variableFont.axes
                      .map((a) => `${a.tag} ${Math.round(a.minValue)}–${Math.round(a.maxValue)}`)
                      .join(' · ')}
                  </span>
                )}
              </div>

              {isVariableEnabled ? (
                <div className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] divide-y divide-white/[0.06] overflow-hidden">
                  <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline gap-2">
                        <span dir="ltr" className="text-xs font-mono font-semibold text-[#F5F7FA]">
                          VF.TTF
                        </span>
                        <span className="text-xs font-medium text-[#E6E9EF]">
                          {tr('Variable TrueType', 'خط متغير TrueType')}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A8B0BE]">
                        {tr(
                          'Single desktop & design variable font (fvar, STAT, gvar, HVAR, GDEF/GPOS).',
                          'ملف خط متغير واحد لسطح المكتب وبرامج التصميم بجميع الأوزان المتصلة.',
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={buildingVariableFont || !onDownloadVariableFont}
                      data-testid="export-modal-download-vf-ttf"
                      onClick={() => void onDownloadVariableFont?.({ format: 'vf-ttf' })}
                      className="studio-btn h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-[5px] cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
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
                        <span dir="ltr" className="text-xs font-mono font-semibold text-[#A8DC63]">
                          VF.WOFF2
                        </span>
                        <span className="text-xs font-medium text-[#F5F7FA]">
                          {tr('Variable Webfont (Brotli)', 'خط ويب متغير (مضغوط)')}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A8B0BE]">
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
                      disabled={buildingVariableFont || !onDownloadVariableFont}
                      data-testid="export-modal-download-vf-woff2"
                      onClick={() => void onDownloadVariableFont?.({ format: 'vf-woff2' })}
                      className="studio-btn-primary h-8 inline-flex items-center gap-1.5 px-3.5 text-xs rounded-[5px] cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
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
                <div className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11.5px] text-[#A8B0BE] flex-1 min-w-[200px]">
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
                      className="studio-btn-active h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-[5px] cursor-pointer whitespace-nowrap shrink-0"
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
            <div className="text-xs font-semibold text-[#E6E9EF]">
              {tr('Packages & Source Backup', 'الحزم الشاملة وملف المشروع')}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F5F7FA]">
                    <Package weight="regular" className="w-4 h-4 text-[#A8B0BE] shrink-0" />
                    <span>{tr('All Formats + Web Kit (.zip)', 'جميع الصيغ وحزمة الويب (.zip)')}</span>
                  </div>
                  <p className="text-[11px] text-[#A8B0BE] leading-relaxed">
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
                  disabled={buildingLocalFont}
                  data-testid="export-modal-download-kit"
                  onClick={() =>
                    void onExportWebfontKit({
                      includeGpos: true,
                      includeLegacyKern: true,
                      includeEmptySlots: false,
                      removeOverlapsOnExport,
                    })
                  }
                  className="studio-btn w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium rounded-[5px] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Package weight="regular" className="w-3.5 h-3.5" />
                  <span>{tr('Download Webfont Kit (.zip)', 'تنزيل الحزمة الشاملة (.zip)')}</span>
                </button>
              </div>

              <div className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F5F7FA]">
                    <FileArchive weight="regular" className="w-4 h-4 text-[#A8B0BE] shrink-0" />
                    <span>{tr('Editable Project (.mft)', 'ملف المشروع القابل للتحرير (.mft)')}</span>
                  </div>
                  <p className="text-[11px] text-[#A8B0BE] leading-relaxed">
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
                  className="studio-btn w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium rounded-[5px] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileArchive weight="regular" className="w-3.5 h-3.5" />
                  <span>{tr('Save Source (.mft)', 'حفظ ملف المشروع (.mft)')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Non-destructive cleanup toggle */}
          <label className="flex items-center justify-between gap-3 px-4 py-3 bg-[#1A1E26] border border-white/[0.08] rounded-[8px] cursor-pointer select-none">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#F5F7FA]">
                {tr('Remove overlaps on export', 'دمج التداخلات تلقائياً عند التصدير')}
              </div>
              <div className="text-[11px] text-[#7D8594] mt-0.5">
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
                onUpdateExportConfig({ removeOverlapsOnExport: e.target.checked })
              }
            />
          </label>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/[0.07] bg-[#181C24] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            data-testid="export-modal-open-build-btn"
            onClick={() => {
              onClose();
              onOpenBuildWorkspace();
            }}
            className="studio-btn-elevated h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-[6px] transition-colors cursor-pointer"
          >
            <SlidersHorizontal weight="bold" className="w-3.5 h-3.5 text-[#A8B0BE]" />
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
            className="studio-btn h-8 px-3.5 text-xs font-medium rounded-[6px] transition-colors cursor-pointer"
          >
            {tr('Done', 'تم')}
          </button>
        </div>
      </div>
    </div>
  );
}
