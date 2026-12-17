import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { TextT, Translate, UploadSimple, WarningCircle, X } from '@phosphor-icons/react';
import {
  buildProjectFromFontInspection,
  type FontBinaryInspection,
  type FontImportProjectOptions,
} from '../domain/fontBinaryImporter';
import {
  mergeLatinCompanionFromFontBuffer,
  type LatinCompanionMergeResult,
} from '../domain/fontImport/latinCompanionMerger';
import type { FontProject } from '../domain/types';
import { useUiLocale } from '../i18n/uiLocale';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  inspectFontBinaryInWorker,
  isAbortError,
} from '../services/fontCompilerWorkerClient';
import { StudioTooltip } from './StudioTooltip';
import { FontImportSummaryStep } from './modals/FontImportSummaryStep';
import { StudioCheckbox } from './ui/StudioCheckbox';

interface FontImportModalProps {
  open: boolean;
  activeProject?: FontProject | null;
  initialMode?: 'new_project' | 'merge_latin';
  initialFile?: File | null;
  onClose: () => void;
  onCreateProject: (project: FontProject) => Promise<void>;
  onMergeLatinCompanion?: (result: LatinCompanionMergeResult) => void;
}

export function FontImportModal({
  open,
  activeProject = null,
  initialMode = 'new_project',
  initialFile = null,
  onClose,
  onCreateProject,
  onMergeLatinCompanion,
}: FontImportModalProps) {
  const { locale, tr } = useUiLocale();
  const canMergeLatin = Boolean(activeProject && onMergeLatinCompanion);
  const [modalMode, setModalMode] = useState<'new_project' | 'merge_latin'>(
    canMergeLatin && initialMode === 'merge_latin' ? 'merge_latin' : 'new_project',
  );
  const [selectedFileMeta, setSelectedFileMeta] = useState<{
    name: string;
    buffer: ArrayBuffer;
  } | null>(null);
  const [mergeDigits, setMergeDigits] = useState(true);
  const [mergeUpper, setMergeUpper] = useState(true);
  const [mergeLower, setMergeLower] = useState(true);
  const [mergePunct, setMergePunct] = useState(true);
  const [mergeMatchCap, setMergeMatchCap] = useState(true);
  const [mergeOverwrite, setMergeOverwrite] = useState(false);
  const [inspection, setInspection] = useState<FontBinaryInspection | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [familyName, setFamilyName] = useState('');
  const [styleName, setStyleName] = useState('Regular');
  const [designer, setDesigner] = useState('');
  const [coverageMode, setCoverageMode] =
    useState<NonNullable<FontImportProjectOptions['coverageMode']>>('arabic_extended');
  const [autoGenerateAnchors, setAutoGenerateAnchors] = useState(true);
  const [markCleanAsReady, setMarkCleanAsReady] = useState(true);
  const [importKerningPairs, setImportKerningPairs] = useState(true);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'positional' | 'ligatures' | 'marks'>('all');

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inspectAbortRef = useRef<AbortController | null>(null);

  useModalFocusTrap(dialogRef, open);

  const inspectFile = useCallback(async (file: File) => {
    inspectAbortRef.current?.abort();
    const controller = new AbortController();
    inspectAbortRef.current = controller;

    setIsParsing(true);
    setSubmitError(null);
    try {
      const buffer = await file.arrayBuffer();
      if (controller.signal.aborted) return;
      setSelectedFileMeta({ name: file.name, buffer: buffer.slice(0) });

      const result = await inspectFontBinaryInWorker(buffer, file.name, controller.signal);
      if (controller.signal.aborted) return;

      setInspection(result);
      if (result.ok) {
        setFamilyName(result.metadata.familyName);
        setStyleName(result.metadata.styleName);
        setDesigner(result.metadata.designer);
        setCoverageMode(
          result.counts.alternates > 0
            ? 'full_arabic_editorial'
            : result.counts.diacritics > 0 || result.counts.numerals > 0
              ? 'arabic_extended'
              : 'detected',
        );
        setPreviewFilter('all');
      }
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        return;
      }
      setInspection(null);
      setSubmitError(
        err instanceof Error
          ? err.message
          : tr('Unable to read the selected font file.', 'تعذر قراءة ملف الخط المحدد.'),
      );
    } finally {
      if (inspectAbortRef.current === controller) {
        setIsParsing(false);
      }
    }
  }, [tr]);

  useEffect(() => {
    if (!open) {
      inspectAbortRef.current?.abort();
      inspectAbortRef.current = null;
      setInspection(null);
      setSelectedFileMeta(null);
      setIsParsing(false);
      setIsDragging(false);
      setIsCreating(false);
      setSubmitError(null);
      return;
    }
    setModalMode(canMergeLatin && initialMode === 'merge_latin' ? 'merge_latin' : 'new_project');
    if (initialFile) {
      void inspectFile(initialFile);
    }
    return () => {
      inspectAbortRef.current?.abort();
      inspectAbortRef.current = null;
    };
  }, [open, initialFile, inspectFile, canMergeLatin, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredPreviewGlyphs = useMemo(() => {
    if (!inspection?.ok) return [];
    const list = inspection.matchedGlyphs;
    if (previewFilter === 'positional') {
      return list.filter(
        (g) => g.form === 'initial' || g.form === 'medial' || g.form === 'final',
      );
    }
    if (previewFilter === 'ligatures') {
      return list.filter((g) => g.category === 'ligatures');
    }
    if (previewFilter === 'marks') {
      return list.filter((g) => g.category === 'diacritics' || g.form === 'mark');
    }
    return list;
  }, [inspection, previewFilter]);

  if (!open) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void inspectFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void inspectFile(file);
    }
  };

  const handleCreate = async () => {
    if (isCreating) return;
    if (modalMode === 'merge_latin') {
      if (!activeProject || !onMergeLatinCompanion || !selectedFileMeta) return;
      setSubmitError(null);
      setIsCreating(true);
      try {
        const res = await mergeLatinCompanionFromFontBuffer(
          selectedFileMeta.buffer.slice(0),
          selectedFileMeta.name,
          activeProject,
          {
            includeDigits: mergeDigits,
            includeUppercase: mergeUpper,
            includeLowercase: mergeLower,
            includePunctuation: mergePunct,
            autoMatchCapHeight: mergeMatchCap,
            overwriteExisting: mergeOverwrite,
          },
        );
        if (!res.ok) {
          setSubmitError(
            res.error ??
              tr('No matching Latin or digit glyphs were found.', 'لم يتم العثور على حروف لاتينية أو أرقام مطابقة.'),
          );
          return;
        }
        onMergeLatinCompanion(res);
        onClose();
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : tr('Failed to merge Latin companion glyphs.', 'تعذر دمج الحروف اللاتينية والأرقام.'),
        );
      } finally {
        setIsCreating(false);
      }
      return;
    }

    if (!inspection?.ok) return;
    if (!familyName.trim() || !styleName.trim()) {
      setSubmitError(
        tr(
          'Family name and style name are required.',
          'اسم العائلة والنمط مطلوبان.',
        ),
      );
      return;
    }
    setSubmitError(null);
    setIsCreating(true);
    try {
      const project = buildProjectFromFontInspection(inspection, {
        familyName: familyName.trim(),
        styleName: styleName.trim(),
        designer: designer.trim(),
        coverageMode,
        autoGenerateAnchors,
        markCleanAsReady,
        importKerningPairs,
      });
      await onCreateProject(project);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : tr('Failed to create editable font project.', 'تعذر إنشاء مشروع الخط.'),
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="font-import-modal-title"
      data-testid="font-import-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="w-full max-w-4xl bg-[#242830] border border-[#494F5C] rounded-none shadow-2xl overflow-hidden my-auto flex flex-col max-h-[90vh]"
      >
        <div className="px-6 py-3.5 bg-[#2A2E37] border-b border-[#434853] flex items-center justify-between gap-4 shrink-0">
          <h2 id="font-import-modal-title" className="text-sm font-semibold text-[#DCE0E8]">
            {tr('Import Font (.OTF / .TTF / .WOFF / .WOFF2)', 'استيراد خط (.OTF / .TTF / .WOFF / .WOFF2)')}
          </h2>
          <StudioTooltip label={tr('Close', 'إغلاق')} side={locale === 'ar' ? 'right' : 'left'}>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Close font import dialog', 'إغلاق نافذة استيراد الخط')}
              className="studio-btn p-1.5 rounded-none cursor-pointer"
            >
              <X weight="fill" className="w-4 h-4" />
            </button>
          </StudioTooltip>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5 bg-[#1B1E24]">
          {canMergeLatin && activeProject && (
            <div
              data-testid="font-import-mode-tabs"
              className="grid grid-cols-2 border border-[#434853] bg-[#16181D]"
            >
              <button
                type="button"
                data-testid="font-import-mode-new"
                onClick={() => {
                  setModalMode('new_project');
                  setSubmitError(null);
                }}
                className={`py-2 px-3 text-xs font-semibold cursor-pointer transition-colors flex items-center justify-center gap-2 ${
                  modalMode === 'new_project'
                    ? 'bg-[#1E2B16] text-[#A3E052] shadow-[inset_0_-2px_0_#8CC63F]'
                    : 'text-[#9FA6B4] hover:text-white'
                }`}
              >
                <TextT weight="fill" className="w-3.5 h-3.5" />
                <span>{tr('Create New Font Project', 'إنشاء مشروع خط جديد')}</span>
              </button>
              <button
                type="button"
                data-testid="font-import-mode-merge-latin"
                onClick={() => {
                  setModalMode('merge_latin');
                  setSubmitError(null);
                }}
                className={`py-2 px-3 text-xs font-semibold cursor-pointer transition-colors flex items-center justify-center gap-2 ${
                  modalMode === 'merge_latin'
                    ? 'bg-[#1E2B16] text-[#A3E052] shadow-[inset_0_-2px_0_#8CC63F]'
                    : 'text-[#9FA6B4] hover:text-white'
                }`}
              >
                <Translate weight="fill" className="w-3.5 h-3.5" />
                <span>
                  {tr(
                    `Merge Latin & 0–9 into "${activeProject.metadata.familyName}"`,
                    `دمج لاتيني وأرقام في «${activeProject.metadata.familyName}»`,
                  )}
                </span>
              </button>
            </div>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border border-dashed rounded-none p-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isDragging
                ? 'border-[#8CC63F] bg-[#1D2817]'
                : 'border-[#494F5C] bg-[#242830]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <TextT weight="fill" className="w-5 h-5 text-[#8CC63F] shrink-0" />
              <div className="min-w-0">
                <div dir="ltr" className="text-xs font-medium text-[#DCE0E8] truncate text-start">
                  {selectedFileMeta
                    ? selectedFileMeta.name
                    : tr('Drop .otf, .ttf, .woff, or .woff2 file', 'اسحب ملف .otf أو .ttf أو .woff أو .woff2')}
                </div>
                <div dir="ltr" className="text-[11px] font-mono tabular-nums text-[#8E95A2] mt-0.5 text-start">
                  {inspection?.ok
                    ? `${inspection.outlineFormat === 'truetype' ? 'TTF' : 'OTF'} · ${inspection.rawUnitsPerEm} UPM · ${inspection.totalSourceGlyphs} ${tr('glyphs', 'محرف')}`
                    : '.otf · .ttf · .woff · .woff2'}
                </div>
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".otf,.ttf,.woff,.woff2,font/otf,font/ttf,font/woff,font/woff2,application/font-sfnt,application/font-woff"
                onChange={handleFileChange}
                className="hidden"
                aria-label={tr('Choose compiled font file', 'اختيار ملف خط مُجمّع')}
                data-testid="font-import-file-input"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isParsing}
                className="studio-btn-elevated inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
              >
                <UploadSimple weight="fill" className="w-3.5 h-3.5" />
                {isParsing
                  ? tr('Parsing…', 'جارٍ التحليل…')
                  : selectedFileMeta
                    ? tr('Replace Font File…', 'اختيار ملف آخر…')
                    : tr('Select Font File…', 'اختر ملف خط…')}
              </button>
            </div>
          </div>

          {(submitError || (modalMode === 'new_project' && inspection && !inspection.ok)) && (
            <div
              role="alert"
              className="bg-[#522026] border border-[#7F2D36] rounded-none p-3.5 space-y-1.5 text-xs text-[#FECACA]"
            >
              <div className="flex items-center gap-2 font-semibold text-[#FECACA]">
                <WarningCircle weight="fill" className="w-4 h-4 shrink-0" />
                <span>{tr('Unable to import font file', 'تعذر استيراد ملف الخط')}</span>
              </div>
              {submitError && <p>{submitError}</p>}
              {modalMode === 'new_project' &&
                inspection?.errors.map((errMsg, idx) => <p key={idx}>{errMsg}</p>)}
            </div>
          )}

          {modalMode === 'merge_latin' && activeProject ? (
            <div
              data-testid="font-import-merge-latin-options"
              className="bg-[#242830] border border-[#434853] p-4 space-y-3"
            >
              <div>
                <h3 className="text-xs font-semibold text-[#DCE0E8]">
                  {tr(
                    'Selective Latin & Numerals Companion Merge',
                    'دمج انتقائي للأرقام والحروف اللاتينية المرافقة',
                  )}
                </h3>
                <p className="text-[11px] text-[#8E95A2] mt-0.5">
                  {tr(
                    'Imports only the selected character groups into your active Arabic project while leaving every Arabic glyph untouched.',
                    'يستورد المجموعات المحددة فقط داخل مشروعك العربي مع الحفاظ على جميع حروفك العربية كما هي دون أي تعديل.',
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#DCE0E8]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <StudioCheckbox
                    checked={mergeDigits}
                    onChange={(e) => setMergeDigits(e.target.checked)}
                  />
                  <span>{tr('Western Numerals (0–9)', 'الأرقام اللاتينية (0–9)')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <StudioCheckbox
                    checked={mergeUpper}
                    onChange={(e) => setMergeUpper(e.target.checked)}
                  />
                  <span>{tr('Uppercase Latin (A–Z)', 'الحروف الكبيرة (A–Z)')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <StudioCheckbox
                    checked={mergeLower}
                    onChange={(e) => setMergeLower(e.target.checked)}
                  />
                  <span>{tr('Lowercase Latin (a–z)', 'الحروف الصغيرة (a–z)')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <StudioCheckbox
                    checked={mergePunct}
                    onChange={(e) => setMergePunct(e.target.checked)}
                  />
                  <span>{tr('Basic Punctuation (! ? : ( ) - / @ %)', 'علامات الترقيم الأساسية')}</span>
                </label>
              </div>

              <div className="pt-2.5 border-t border-[#3A3E47] space-y-2 text-xs text-[#B8BEC9]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <StudioCheckbox
                    checked={mergeMatchCap}
                    onChange={(e) => setMergeMatchCap(e.target.checked)}
                  />
                  <span>
                    {tr(
                      `Auto-match Cap Height to active Arabic project (${activeProject.metrics.capHeight}u)`,
                      `مطابقة ارتفاع الحروف تلقائياً مع مشروعك العربي (${activeProject.metrics.capHeight} وحدة)`,
                    )}
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <StudioCheckbox
                    checked={mergeOverwrite}
                    onChange={(e) => setMergeOverwrite(e.target.checked)}
                  />
                  <span>
                    {tr(
                      'Overwrite existing drawn Latin/numeral slots',
                      'استبدال الحروف اللاتينية أو الأرقام المرسومة مسبقاً',
                    )}
                  </span>
                </label>
              </div>
            </div>
          ) : (
            inspection?.ok && (
              <FontImportSummaryStep
                inspection={inspection}
                familyName={familyName}
                styleName={styleName}
                coverageMode={coverageMode}
                markCleanAsReady={markCleanAsReady}
                autoGenerateAnchors={autoGenerateAnchors}
                importKerningPairs={importKerningPairs}
                previewFilter={previewFilter}
                filteredPreviewGlyphs={filteredPreviewGlyphs}
                onSetFamilyName={setFamilyName}
                onSetStyleName={setStyleName}
                onSetCoverageMode={setCoverageMode}
                onSetMarkCleanAsReady={setMarkCleanAsReady}
                onSetAutoGenerateAnchors={setAutoGenerateAnchors}
                onSetImportKerningPairs={setImportKerningPairs}
                onSetPreviewFilter={setPreviewFilter}
              />
            )
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-[#434853] bg-[#2A2E37] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="studio-btn px-3.5 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer"
          >
            {tr('Cancel', 'إلغاء')}
          </button>
          <button
            type="button"
            disabled={
              isParsing ||
              isCreating ||
              (modalMode === 'merge_latin' ? !selectedFileMeta : !inspection?.ok)
            }
            onClick={() => void handleCreate()}
            data-testid="font-import-accept"
            className="studio-btn-primary px-4 py-1.5 text-xs disabled:opacity-40 disabled:pointer-events-none rounded-none transition-colors cursor-pointer whitespace-nowrap"
          >
            {modalMode === 'merge_latin'
              ? isCreating
                ? tr('Merging…', 'جارٍ الدمج…')
                : tr('Merge Latin & Digits', 'دمج الحروف والأرقام')
              : isCreating
                ? tr('Creating…', 'جارٍ الإنشاء…')
                : tr('Create Project', 'إنشاء المشروع')}
          </button>
        </div>
      </div>
    </div>
  );
}
