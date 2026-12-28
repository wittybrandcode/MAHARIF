import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { FolderOpen, UploadSimple, Warning, X } from '@phosphor-icons/react';
import {
  analyzeBatchSvgItem,
  findDuplicateTargetGlyphIds,
  isBatchItemReadyToImport,
  matchFilenameToGlyphSlot,
  type BatchSvgItem,
  type MatchConfidence,
} from '../domain/batchSvgImporter';
import { MAX_SVG_FILE_BYTES, type SvgImportAnalysis } from '../domain/svgImporter';
import type { FontMetrics, GlyphDefinition } from '../domain/types';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioTooltip } from './StudioTooltip';
import { BatchImportTable } from './modals/BatchImportTable';
import { StudioCheckbox } from './ui/StudioCheckbox';
import { StudioModal } from './ui/StudioModal';

interface RawBatchEntry {
  id: string;
  filename: string;
  rawSvgText: string;
  fileError: string | null;
  targetGlyphId: string | null;
  matchKind: MatchConfidence;
}

interface BatchImportModalProps {
  open: boolean;
  glyphs: GlyphDefinition[];
  fontMetrics: FontMetrics;
  initialFiles?: File[];
  onClose: () => void;
  onAcceptBatch: (
    entries: Array<{
      glyphId: string;
      analysis: SvgImportAnalysis;
      filename: string;
    }>,
    preserveExistingMetrics: boolean,
  ) => void;
}

export function BatchImportModal({
  open,
  glyphs,
  fontMetrics,
  initialFiles = [],
  onClose,
  onAcceptBatch,
}: BatchImportModalProps) {
  const { locale, tr } = useUiLocale();
  const [rawEntries, setRawEntries] = useState<RawBatchEntry[]>([]);
  const [autoFitToMetrics, setAutoFitToMetrics] = useState(true);
  const [preserveExistingMetrics, setPreserveExistingMetrics] = useState(true);
  const [convertEvenOddToNonZero, setConvertEvenOddToNonZero] = useState(true);
  const [expandStrokes, setExpandStrokes] = useState(true);
  const [simplifyRedundantNodes, setSimplifyRedundantNodes] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const seqRef = useRef(0);

  const glyphById = useMemo(() => new Map(glyphs.map((g) => [g.id, g])), [glyphs]);

  const ingestFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;

      const parsed: RawBatchEntry[] = await Promise.all(
        fileArray.map(async (file) => {
          seqRef.current += 1;
          const id = `batch_row_${Date.now().toString(36)}_${seqRef.current}`;
          const matched = matchFilenameToGlyphSlot(file.name, glyphs);

          if (file.size === 0) {
            return {
              id,
              filename: file.name,
              rawSvgText: '',
              fileError: tr('The selected file is empty (0 bytes).', 'الملف المحدد فارغ (0 بايت).'),
              targetGlyphId: matched.glyph?.id ?? null,
              matchKind: matched.matchKind,
            };
          }

          if (file.size > MAX_SVG_FILE_BYTES) {
            return {
              id,
              filename: file.name,
              rawSvgText: '',
              fileError: tr(
                'SVG file exceeds the 2 MB maximum upload size.',
                'يتجاوز ملف SVG الحد الأقصى المسموح به (2 ميغابايت).',
              ),
              targetGlyphId: matched.glyph?.id ?? null,
              matchKind: matched.matchKind,
            };
          }

          const mime = file.type.toLowerCase();
          const isLikelySvg =
            mime === '' ||
            mime.includes('svg') ||
            mime.includes('xml') ||
            mime === 'text/plain' ||
            file.name.toLowerCase().endsWith('.svg');

          if (!isLikelySvg) {
            return {
              id,
              filename: file.name,
              rawSvgText: '',
              fileError: tr(
                `Unsupported file type (${file.type || 'unknown'}). Expected .svg vector file.`,
                `نوع ملف غير مدعوم (${file.type || 'غير معروف'}). المتوقع ملف متجهي بصيغة .svg.`,
              ),
              targetGlyphId: matched.glyph?.id ?? null,
              matchKind: matched.matchKind,
            };
          }

          try {
            const text = await file.text();
            return {
              id,
              filename: file.name,
              rawSvgText: text,
              fileError: null,
              targetGlyphId: matched.glyph?.id ?? null,
              matchKind: matched.matchKind,
            };
          } catch {
            return {
              id,
              filename: file.name,
              rawSvgText: '',
              fileError: tr('Unable to read the selected SVG file.', 'تعذر قراءة ملف SVG المحدد.'),
              targetGlyphId: matched.glyph?.id ?? null,
              matchKind: matched.matchKind,
            };
          }
        }),
      );

      setRawEntries((prev) => [...prev, ...parsed]);
    },
    [glyphs, tr],
  );

  useEffect(() => {
    if (!open) {
      setRawEntries([]);
      setAutoFitToMetrics(true);
      setPreserveExistingMetrics(true);
      setConvertEvenOddToNonZero(true);
      setExpandStrokes(true);
      setSimplifyRedundantNodes(false);
      setIsDragging(false);
      return;
    }

    if (initialFiles.length > 0) {
      void ingestFiles(initialFiles);
    }
  }, [open, initialFiles, ingestFiles]);

  const analyzedItems = useMemo<BatchSvgItem[]>(() => {
    return rawEntries.map((entry) =>
      analyzeBatchSvgItem({
        id: entry.id,
        filename: entry.filename,
        rawSvgText: entry.rawSvgText,
        fileError: entry.fileError,
        targetGlyph: entry.targetGlyphId ? glyphById.get(entry.targetGlyphId) ?? null : null,
        matchKind: entry.matchKind,
        fontMetrics,
        autoFitToMetrics,
        preserveExistingMetrics,
        convertEvenOddToNonZero,
        expandStrokes,
        simplifyRedundantNodes,
      }),
    );
  }, [rawEntries, glyphById, fontMetrics, autoFitToMetrics, preserveExistingMetrics, convertEvenOddToNonZero, expandStrokes, simplifyRedundantNodes]);

  const duplicateGlyphIds = useMemo(
    () => findDuplicateTargetGlyphIds(analyzedItems),
    [analyzedItems],
  );

  const summary = useMemo(() => {
    let newCount = 0;
    let replaceCount = 0;
    let warningCount = 0;
    let errorCount = 0;
    let unmatchedCount = 0;
    let readyCount = 0;

    for (const item of analyzedItems) {
      if (item.status === 'new') newCount += 1;
      else if (item.status === 'replace') replaceCount += 1;
      else if (item.status === 'warning') warningCount += 1;
      else if (item.status === 'error') errorCount += 1;
      else if (item.status === 'unmatched') unmatchedCount += 1;
      if (isBatchItemReadyToImport(item)) readyCount += 1;
    }

    return {
      total: analyzedItems.length,
      newCount,
      replaceCount,
      warningCount,
      errorCount,
      unmatchedCount,
      readyCount,
    };
  }, [analyzedItems]);

  if (!open) return null;

  const canAccept = summary.readyCount > 0 && duplicateGlyphIds.size === 0;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void ingestFiles(files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void ingestFiles(e.dataTransfer.files);
    }
  };

  const handleSlotChange = (rowId: string, nextGlyphId: string) => {
    setRawEntries((prev) =>
      prev.map((entry) =>
        entry.id === rowId
          ? {
              ...entry,
              targetGlyphId: nextGlyphId || null,
              matchKind: nextGlyphId ? 'manual' : 'unmatched',
            }
          : entry,
      ),
    );
  };

  const handleRemoveRow = (rowId: string) => {
    setRawEntries((prev) => prev.filter((entry) => entry.id !== rowId));
  };

  const handleAccept = () => {
    if (!canAccept) return;
    const entries = analyzedItems
      .filter(isBatchItemReadyToImport)
      .map((item) => ({
        glyphId: item.targetGlyphId!,
        analysis: item.analysis!,
        filename: item.filename,
      }));
    if (entries.length === 0) return;
    onAcceptBatch(entries, preserveExistingMetrics);
    onClose();
  };

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      size="2xl"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      ariaLabelledBy="batch-svg-import-title"
      testId="batch-import-modal"
      overlayClassName="bg-black/75 overflow-y-auto"
      panelClassName="max-w-5xl bg-surface-raised border-line-strong rounded-none shadow-2xl my-auto max-h-[90vh]"
      header={
        <div className="px-6 py-3.5 bg-surface-hover border-b border-line-default flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 id="batch-svg-import-title" className="text-sm font-semibold text-ink-primary">
              {tr('Batch SVG Import', 'استيراد دفعي لملفات SVG')}
            </h2>
            <span
              dir="ltr"
              className="text-[11px] font-mono tabular-nums text-ink-muted truncate hidden sm:inline"
            >
              {fontMetrics.unitsPerEm} UPM · Base {fontMetrics.baseline} · beh.medi.svg · U+0628.svg
            </span>
          </div>
          <StudioTooltip label={tr('Close', 'إغلاق')} side={locale === 'ar' ? 'right' : 'left'}>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Close batch SVG import dialog', 'إغلاق نافذة الاستيراد الدفعي')}
              className="studio-btn p-1.5 rounded-none cursor-pointer"
            >
              <X weight="fill" className="w-4 h-4" />
            </button>
          </StudioTooltip>
        </div>
      }
    >

        <div className="px-6 py-4 border-b border-line-default bg-[#22252A] space-y-3 shrink-0">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border border-dashed rounded-none p-3.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isDragging
                ? 'border-accent-primary bg-accent-surface'
                : 'border-line-strong bg-surface-panel'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <FolderOpen weight="fill" className="w-5 h-5 text-accent-primary shrink-0" />
              <div className="text-xs font-medium text-ink-primary">
                {locale === 'ar' ? (
                  <>
                    أسقط ملفات <span dir="ltr" className="font-mono">.svg</span> هنا لمطابقتها مع خانات الحروف تلقائياً
                  </>
                ) : (
                  <>
                    Drop <span className="font-mono">.svg</span> files to auto-match slots
                  </>
                )}
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".svg,image/svg+xml"
                onChange={handleFileChange}
                className="hidden"
                aria-label={tr('Choose multiple SVG files to import', 'اختيار عدة ملفات SVG للاستيراد')}
                data-testid="batch-import-file-input"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="studio-btn-elevated inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer"
              >
                <UploadSimple weight="fill" className="w-3.5 h-3.5" />
                {rawEntries.length > 0
                  ? tr('Add More SVGs…', 'إضافة ملفات SVG أخرى…')
                  : tr('Select SVG Files…', 'تحديد ملفات SVG…')}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 text-ink-primary cursor-pointer">
                <StudioCheckbox
                  checked={autoFitToMetrics}
                  onChange={(e) => setAutoFitToMetrics(e.target.checked)}
                />
                <span>{tr('Auto-fit to Arabic metrics', 'ملاءمة تلقائية لمقاييس الخط العربي')}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-ink-primary cursor-pointer">
                <StudioCheckbox
                  checked={preserveExistingMetrics}
                  onChange={(e) => setPreserveExistingMetrics(e.target.checked)}
                />
                <span>{tr('Preserve existing metrics on replacement', 'الاحتفاظ بالمقاييس الحالية عند الاستبدال')}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-ink-primary cursor-pointer">
                <StudioCheckbox
                  data-testid="batch-import-convert-evenodd-checkbox"
                  checked={convertEvenOddToNonZero}
                  onChange={(e) => setConvertEvenOddToNonZero(e.target.checked)}
                />
                <span>{tr('Auto-convert evenodd to nonzero', 'تحويل evenodd تلقائياً إلى nonzero')}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-ink-primary cursor-pointer">
                <StudioCheckbox
                  data-testid="batch-import-expand-strokes-checkbox"
                  checked={expandStrokes}
                  onChange={(e) => setExpandStrokes(e.target.checked)}
                />
                <span>{tr('Expand strokes to outlines', 'توسيع السماكة إلى مسارات مغلقة')}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-ink-primary cursor-pointer">
                <StudioCheckbox
                  data-testid="batch-import-simplify-checkbox"
                  checked={simplifyRedundantNodes}
                  onChange={(e) => setSimplifyRedundantNodes(e.target.checked)}
                />
                <span>{tr('Reduce redundant nodes', 'تقليل النقاط الزائدة')}</span>
              </label>
            </div>

            {summary.total > 0 && (
              <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono tabular-nums text-ink-secondary">
                <span>
                  {summary.total} {tr('files', 'ملفات')}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-accent-primary">
                  {summary.newCount} {tr('new', 'جديد')}
                </span>
                {summary.replaceCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-accent-bright">
                      {summary.replaceCount} {tr('replace', 'استبدال')}
                    </span>
                  </>
                )}
                {summary.warningCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-status-warn-soft">
                      {summary.warningCount} {tr('warning', 'تنبيه')}
                    </span>
                  </>
                )}
                {summary.unmatchedCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-ink-muted">
                      {summary.unmatchedCount} {tr('unmatched', 'غير مطابق')}
                    </span>
                  </>
                )}
                {summary.errorCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-status-danger-soft">
                      {summary.errorCount} {tr('invalid', 'غير صالح')}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {duplicateGlyphIds.size > 0 && (
            <div className="bg-status-warn-surface border border-status-warn-border rounded-none px-3 py-2 flex items-center gap-2 text-xs text-status-warn-soft">
              <Warning weight="fill" className="w-4 h-4 shrink-0" />
              <span>
                {tr(
                  'Multiple files target the same glyph slot. Reassign or remove duplicate rows before importing.',
                  'تستهدف عدة ملفات نفس خانة المحرف. أعد التعيين أو احذف الصفوف المكررة قبل الاستيراد.',
                )}
              </span>
            </div>
          )}
        </div>

        <BatchImportTable
          analyzedItems={analyzedItems}
          glyphs={glyphs}
          glyphById={glyphById}
          duplicateGlyphIds={duplicateGlyphIds}
          fontMetrics={fontMetrics}
          preserveExistingMetrics={preserveExistingMetrics}
          onSlotChange={handleSlotChange}
          onRemoveRow={handleRemoveRow}
        />

        <div className="px-6 py-3.5 border-t border-line-default bg-surface-hover flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            {rawEntries.length > 0 && (
              <button
                type="button"
                onClick={() => setRawEntries([])}
                className="studio-btn px-2.5 py-1.5 text-xs rounded-none transition-colors cursor-pointer"
              >
                {tr('Clear Queue', 'مسح القائمة')}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="studio-btn px-3.5 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer"
            >
              {tr('Cancel', 'إلغاء')}
            </button>
            <button
              type="button"
              disabled={!canAccept}
              onClick={handleAccept}
              data-testid="batch-import-accept"
              className="studio-btn-primary px-4 py-1.5 text-xs disabled:opacity-40 disabled:pointer-events-none rounded-none transition-colors cursor-pointer"
            >
              {tr(
                `Import ${summary.readyCount} Matched Glyph${summary.readyCount === 1 ? '' : 's'}`,
                `استيراد ${summary.readyCount} محرف مطابق`,
              )}
            </button>
          </div>
        </div>
    </StudioModal>
  );
}
