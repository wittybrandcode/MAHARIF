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
import type { WebfontKitOptions } from '../domain/webfontKit';
import { formatErrorCount } from '../i18n/arabicFormatting';
import { useUiLocale } from '../i18n/uiLocale';
import { compileFormatMatrixInWorker, isAbortError } from '../services/fontCompilerWorkerClient';
import { StudioCheckbox } from './ui/StudioCheckbox';

interface ExportFontModalProps {
  open: boolean;
  project: FontProject;
  buildingLocalFont: boolean;
  onClose: () => void;
  onUpdateExportConfig: (exportConfig: ProjectExportConfig) => void;
  onDownloadLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onExportWebfontKit: (options?: WebfontKitOptions) => Promise<void>;
  onExportProjectArchive: () => void;
  onOpenBuildWorkspace: () => void;
}

export function ExportFontModal({
  open,
  project,
  buildingLocalFont,
  onClose,
  onUpdateExportConfig,
  onDownloadLocalFont,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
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
        className="w-full max-w-[660px] bg-[#242830] border border-[#494F5C] rounded-none shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#2A2E37] border-b border-[#434853] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="export-modal-title" className="text-base font-semibold text-[#DCE0E8]">
              {tr('Export Font & Packages', 'تصدير الخط وحزم المشروع')}
            </h2>
            <p className="text-xs text-[#8E95A2] mt-1 font-mono tabular-nums">
              {project.metadata.familyName} {project.metadata.styleName} ·{' '}
              <span dir="ltr">v{project.metadata.version}</span> ·{' '}
              <span dir="ltr">
                {overview.outlinedCount}/{overview.totalCount}
              </span>{' '}
              {tr('glyphs drawn', 'حرف مرسوم')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Close export dialog', 'إغلاق نافذة التصدير')}
            className="studio-btn p-1.5 rounded-none transition-colors cursor-pointer shrink-0"
          >
            <X weight="fill" className="w-4 h-4" />
          </button>
        </div>

        {/* Deliverables List */}
        <div className="p-5 overflow-y-auto space-y-4 bg-[#1B1E24]">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#DCE0E8]">
                {tr('Installable Font Files', 'ملفات الخط القابلة للتثبيت والاستخدام')}
              </span>
              {overview.blockingErrors > 0 && (
                <span className="text-[11px] text-[#E6C47A]">
                  {locale === 'ar'
                    ? `${formatErrorCount(overview.blockingErrors, 'ar', 'validation')} — التصدير الجزئي متاح`
                    : `${formatErrorCount(overview.blockingErrors, 'en', 'validation')} — partial export active`}
                </span>
              )}
            </div>

            <div className="bg-[#242830] border border-[#434853] rounded-none divide-y divide-[#3A3E47]">
              {overview.formats.map((spec) => {
                const compiled = formatMatrix[spec.format];
                return (
                  <div
                    key={spec.format}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline gap-2">
                        <span dir="ltr" className="text-xs font-mono font-semibold text-[#8CC63F]">
                          {spec.badge}
                        </span>
                        <span className="text-xs font-medium text-[#DCE0E8]">
                          {tr(spec.titleEn, spec.titleAr)}
                        </span>
                        <span className="text-[11px] text-[#8E95A2] font-mono tabular-nums" dir="ltr">
                          {compiled ? formatCompiledByteSize(compiled.bytes.byteLength) : '…'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#B8BEC9]">
                        {tr(spec.useCaseEn, spec.useCaseAr)} ·{' '}
                        <span dir="ltr" className="font-mono text-[#8E95A2] whitespace-nowrap">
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
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-none transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                        spec.format === 'otf'
                          ? 'studio-btn-primary'
                          : 'studio-btn-elevated font-medium'
                      }`}
                    >
                      <DownloadSimple weight="fill" className="w-3.5 h-3.5" />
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

          {/* Bundles & Source Archive */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#DCE0E8]">
              {tr('Packages & Source Backup', 'الحزم الشاملة وملف المشروع')}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#242830] border border-[#434853] rounded-none p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#DCE0E8]">
                    <Package weight="fill" className="w-4 h-4 text-[#8CC63F] shrink-0" />
                    <span>{tr('All Formats + Web Kit (.zip)', 'جميع الصيغ وحزمة الويب (.zip)')}</span>
                  </div>
                  <p className="text-[11px] text-[#B8BEC9]">
                    {tr(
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
                  className="studio-btn-elevated w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Package weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
                  <span>{tr('Download Webfont Kit (.zip)', 'تنزيل الحزمة الشاملة (.zip)')}</span>
                </button>
              </div>

              <div className="bg-[#242830] border border-[#434853] rounded-none p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#DCE0E8]">
                    <FileArchive weight="fill" className="w-4 h-4 text-[#8CC63F] shrink-0" />
                    <span>{tr('Editable Project (.mft)', 'ملف المشروع القابل للتحرير (.mft)')}</span>
                  </div>
                  <p className="text-[11px] text-[#B8BEC9]">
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
                  className="studio-btn-elevated w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileArchive weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
                  <span>{tr('Save Source (.mft)', 'حفظ ملف المشروع (.mft)')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Non-destructive cleanup toggle */}
          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#242830] border border-[#434853] rounded-none cursor-pointer select-none">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#DCE0E8]">
                {tr('Remove overlaps on export', 'دمج التداخلات تلقائياً عند التصدير')}
              </div>
              <div className="text-[11px] text-[#B8BEC9]">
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
        <div className="px-5 py-3 border-t border-[#434853] bg-[#2A2E37] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            data-testid="export-modal-open-build-btn"
            onClick={() => {
              onClose();
              onOpenBuildWorkspace();
            }}
            className="studio-btn-elevated px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer"
          >
            <SlidersHorizontal weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
            <span>
              {tr(
                'Open Advanced Build, Validation & HarfBuzz Inspector',
                'فتح شاشة البناء المتقدم والفحص ومعاينة HarfBuzz',
              )}
            </span>
            <ArrowRight weight="fill" className={`w-3.5 h-3.5 ${locale === 'ar' ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="studio-btn px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer"
          >
            {tr('Done', 'تم')}
          </button>
        </div>
      </div>
    </div>
  );
}
