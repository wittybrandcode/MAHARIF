import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  FileCode,
  UploadSimple,
  Warning,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { StudioTooltip } from './StudioTooltip';
import {
  inspectAndNormalizeSvg,
  MAX_SVG_FILE_BYTES,
  type SvgImportAnalysis,
} from '../domain/svgImporter';
import type { FontMetrics, GlyphDefinition } from '../domain/types';
import { localizeGlyphForm, useUiLocale } from '../i18n/uiLocale';
import { SvgImportPreviewPane } from './modals/SvgImportPreviewPane';
import { StudioModal } from './ui/StudioModal';

interface SvgImportModalProps {
  open: boolean;
  targetGlyph: GlyphDefinition | null;
  fontMetrics: FontMetrics;
  initialFile?: File | null;
  onClose: () => void;
  onAccept: (
    glyphId: string,
    analysis: SvgImportAnalysis,
    filename: string,
    preserveExistingMetrics: boolean,
  ) => void;
}

export function SvgImportModal({
  open,
  targetGlyph,
  fontMetrics,
  initialFile = null,
  onClose,
  onAccept,
}: SvgImportModalProps) {
  const { locale, tr } = useUiLocale();
  const [filename, setFilename] = useState<string>('');
  const [rawSvgText, setRawSvgText] = useState<string>('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [autoFitToMetrics, setAutoFitToMetrics] = useState(true);
  const [preserveExistingMetrics, setPreserveExistingMetrics] = useState(true);
  const [convertEvenOddToNonZero, setConvertEvenOddToNonZero] = useState(true);
  const [expandStrokes, setExpandStrokes] = useState(true);
  const [simplifyRedundantNodes, setSimplifyRedundantNodes] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFile = async (file: File) => {
    setFileError(null);

    if (file.size === 0) {
      setFilename(file.name);
      setRawSvgText('');
      setFileError(tr('The selected file is empty (0 bytes).', 'الملف المحدد فارغ (0 بايت).'));
      return;
    }

    if (file.size > MAX_SVG_FILE_BYTES) {
      setFilename(file.name);
      setRawSvgText('');
      setFileError(
        tr(
          'SVG file exceeds the 2 MB maximum upload size.',
          'يتجاوز ملف SVG الحد الأقصى المسموح به (2 ميغابايت).',
        ),
      );
      return;
    }

    const mime = file.type.toLowerCase();
    const isLikelySvg =
      mime === '' ||
      mime.includes('svg') ||
      mime.includes('xml') ||
      mime === 'text/plain' ||
      file.name.toLowerCase().endsWith('.svg');

    if (!isLikelySvg) {
      setFilename(file.name);
      setRawSvgText('');
      setFileError(
        tr(
          `Unsupported file type (${file.type || 'unknown'}). Export an individual vector .svg file from Adobe Illustrator.`,
          `نوع ملف غير مدعوم (${file.type || 'غير معروف'}). يرجى تصدير ملف متجهي فردي بصيغة .svg.`,
        ),
      );
      return;
    }

    try {
      const text = await file.text();
      setFilename(file.name);
      setRawSvgText(text);
    } catch {
      setFileError(tr('Unable to read the selected SVG file.', 'تعذر قراءة ملف SVG المحدد.'));
    }
  };

  useEffect(() => {
    if (!open) {
      setFilename('');
      setRawSvgText('');
      setFileError(null);
      setAutoFitToMetrics(true);
      setPreserveExistingMetrics(true);
      setConvertEvenOddToNonZero(true);
      setExpandStrokes(true);
      setSimplifyRedundantNodes(false);
      setIsDragging(false);
      return;
    }

    if (initialFile) {
      void loadFile(initialFile);
    }
  }, [open, initialFile, targetGlyph?.id]);

  const analysis = useMemo<SvgImportAnalysis | null>(() => {
    if (!targetGlyph || !rawSvgText) return null;
    return inspectAndNormalizeSvg(rawSvgText, targetGlyph, fontMetrics, {
      autoFitToMetrics,
      preserveExistingMetrics,
      convertEvenOddToNonZero,
      expandStrokes,
      simplifyRedundantNodes,
    });
  }, [
    rawSvgText,
    targetGlyph,
    fontMetrics,
    autoFitToMetrics,
    preserveExistingMetrics,
    convertEvenOddToNonZero,
    expandStrokes,
    simplifyRedundantNodes,
  ]);

  if (!open || !targetGlyph) return null;

  const isReplacing = targetGlyph.asset !== null;
  const hasBlockingErrors = Boolean(fileError || (analysis && !analysis.ok));
  const canAccept = Boolean(!fileError && analysis?.ok && analysis.boundsInFontUnits);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void loadFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void loadFile(file);
    }
  };

  const handleAccept = () => {
    if (!canAccept || !analysis) return;
    onAccept(targetGlyph.id, analysis, filename || 'imported.svg', preserveExistingMetrics);
    onClose();
  };

  return (
    <StudioModal
      open={open && Boolean(targetGlyph)}
      onClose={onClose}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      ariaLabelledBy="svg-import-modal-title"
      overlayClassName="bg-black/75 overflow-y-auto"
      panelClassName="max-w-3xl bg-surface-raised border-line-strong rounded-none shadow-2xl my-auto"
      header={
        <div className="px-6 py-3.5 bg-surface-hover border-b border-line-default flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 id="svg-import-modal-title" className="text-sm font-semibold text-ink-primary">
              {isReplacing ? tr('Replace SVG', 'استبدال ملف SVG') : tr('Import SVG', 'استيراد ملف SVG')}
            </h2>
            <p className="text-[11px] text-ink-muted mt-0.5 truncate">
              <span dir="ltr" className="text-accent-primary font-mono">
                {targetGlyph.productionName}
              </span>{' '}
              · {locale === 'ar' ? targetGlyph.arabicName : targetGlyph.transliteration} (
              {localizeGlyphForm(targetGlyph.form, locale)})
            </p>
          </div>
          <StudioTooltip label={tr('Close', 'إغلاق')} side={locale === 'ar' ? 'right' : 'left'}>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Close SVG import dialog', 'إغلاق نافذة استيراد SVG')}
              className="studio-btn p-1.5 rounded-none cursor-pointer"
            >
              <X weight="fill" className="w-4 h-4" />
            </button>
          </StudioTooltip>
        </div>
      }
    >

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto bg-surface-panel">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border border-dashed rounded-none p-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isDragging
                ? 'border-accent-primary bg-accent-surface'
                : 'border-line-strong bg-surface-raised'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <FileCode weight="fill" className="w-5 h-5 text-accent-primary shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-ink-primary truncate">
                  {filename ? (
                    <span dir="ltr" className="font-mono">
                      {filename}
                    </span>
                  ) : (
                    tr('Drop Illustrator .svg here', 'اسحب ملف Illustrator .svg هنا')
                  )}
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span>{tr('Slot:', 'الخانة:')}</span>
                  <span dir="ltr" className="font-mono text-ink-secondary">
                    {targetGlyph.productionName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr" className="font-mono tabular-nums">
                    {fontMetrics.unitsPerEm} UPM · Base {fontMetrics.baseline}
                  </span>
                </div>
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".svg,image/svg+xml"
                onChange={handleFileChange}
                className="hidden"
                aria-label={tr('Choose SVG file to import', 'اختيار ملف SVG للاستيراد')}
                data-testid="svg-import-file-input"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="studio-btn-elevated inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none cursor-pointer"
              >
                <UploadSimple weight="fill" className="w-3.5 h-3.5" />
                {filename
                  ? tr('Choose Different SVG', 'اختيار ملف SVG آخر')
                  : tr('Select SVG File', 'تحديد ملف SVG')}
              </button>
            </div>
          </div>

          {hasBlockingErrors && (
            <div
              role="alert"
              className="bg-status-danger-surface border border-status-danger-border rounded-none p-4 space-y-2 text-xs"
            >
              <div className="flex items-center gap-2 font-semibold text-status-danger-soft">
                <WarningCircle weight="fill" className="w-4 h-4 shrink-0" />
                <span>{tr('SVG Rejected — Cannot Import', 'تم رفض ملف SVG — تعذر الاستيراد')}</span>
              </div>
              <ul className="list-disc ps-5 space-y-1 text-status-danger-soft">
                {fileError && <li>{fileError}</li>}
                {analysis?.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
              {isReplacing && (
                <p className="text-[11px] text-status-danger-soft/90 pt-1">
                  {locale === 'ar' ? (
                    <>
                      الرسم الصالح الحالي في الخانة{' '}
                      <span dir="ltr" className="font-mono">
                        {targetGlyph.productionName}
                      </span>{' '}
                      محفوظ بأمان دون تغيير.
                    </>
                  ) : (
                    <>
                      Your existing valid drawing in <span className="font-mono">{targetGlyph.productionName}</span>{' '}
                      remains safely preserved.
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {analysis && analysis.warnings.length > 0 && (
            <div
              role="status"
              className="bg-status-warn-surface border border-status-warn-border rounded-none p-4 space-y-2 text-xs"
            >
              <div className="flex items-center gap-2 font-semibold text-status-warn-soft">
                <Warning weight="fill" className="w-4 h-4 shrink-0" />
                <span>
                  {tr(
                    `${analysis.warnings.length} Geometry Warning${
                      analysis.warnings.length === 1 ? '' : 's'
                    } (Slot will be marked Needs Review)`,
                    `${analysis.warnings.length} تنبيه هندسي (سيتم تمييز الخانة بأنها تحتاج مراجعة)`,
                  )}
                </span>
              </div>
              <ul className="list-disc ps-5 space-y-1 text-status-warn-soft">
                {analysis.warnings.map((warn, i) => (
                  <li key={i}>{warn}</li>
                ))}
              </ul>
            </div>
          )}

          {analysis?.ok && (
            <SvgImportPreviewPane
              analysis={analysis}
              targetGlyph={targetGlyph}
              fontMetrics={fontMetrics}
              isReplacing={isReplacing}
              autoFitToMetrics={autoFitToMetrics}
              preserveExistingMetrics={preserveExistingMetrics}
              convertEvenOddToNonZero={convertEvenOddToNonZero}
              expandStrokes={expandStrokes}
              simplifyRedundantNodes={simplifyRedundantNodes}
              onSetAutoFitToMetrics={setAutoFitToMetrics}
              onSetPreserveExistingMetrics={setPreserveExistingMetrics}
              onSetConvertEvenOddToNonZero={setConvertEvenOddToNonZero}
              onSetExpandStrokes={setExpandStrokes}
              onSetSimplifyRedundantNodes={setSimplifyRedundantNodes}
            />
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-line-default bg-surface-hover flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="studio-btn px-4 py-2 text-xs font-medium rounded-none cursor-pointer"
          >
            {tr('Cancel', 'إلغاء')}
          </button>
          <button
            type="button"
            disabled={!canAccept}
            onClick={handleAccept}
            className={`px-4 py-2 text-xs rounded-none ${
              canAccept
                ? 'studio-btn-primary cursor-pointer'
                : 'studio-btn opacity-45 cursor-not-allowed'
            }`}
          >
            {isReplacing ? tr('Replace Outline', 'استبدال المسار') : tr('Import Outline', 'استيراد المسار')}
          </button>
        </div>
    </StudioModal>
  );
}
