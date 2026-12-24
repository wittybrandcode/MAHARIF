import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { Code, TextT, Translate, UploadSimple, WarningCircle, X } from '@phosphor-icons/react';
import {
  buildProjectFromFontInspection,
  type FontBinaryInspection,
  type FontImportProjectOptions,
} from '../domain/fontBinaryImporter';
import {
  mergeLatinCompanionFromFontBuffer,
  type LatinCompanionMergeResult,
} from '../domain/fontImport/latinCompanionMerger';
import type { UfoImportSuccess } from '../domain/interop/ufoV3Codec';
import type { FontProject } from '../domain/types';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioModal } from './ui/StudioModal';
import {
  inspectFontBinaryInWorker,
  isAbortError,
} from '../services/fontCompilerWorkerClient';
import { StudioTooltip } from './StudioTooltip';
import { FontImportSummaryStep } from './modals/FontImportSummaryStep';
import { StudioCheckbox } from './ui/StudioCheckbox';
import { StudioProgressBar } from './ui/StudioProgressBar';
import { StudioSpinner } from './ui/StudioSpinner';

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
  const [ufoImport, setUfoImport] = useState<UfoImportSuccess | null>(null);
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
  const [previewFilter, setPreviewFilter] = useState<
    'all' | 'positional' | 'ligatures' | 'marks' | 'alternates'
  >('all');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inspectAbortRef = useRef<AbortController | null>(null);

  const inspectFile = useCallback(async (file: File) => {
    inspectAbortRef.current?.abort();
    const controller = new AbortController();
    inspectAbortRef.current = controller;

    setIsParsing(true);
    setSubmitError(null);
    setUfoImport(null);
    try {
      const buffer = await file.arrayBuffer();
      if (controller.signal.aborted) return;
      setSelectedFileMeta({ name: file.name, buffer: buffer.slice(0) });

      if (file.name.toLowerCase().endsWith('.zip')) {
        const { isUfoZipArchive, importUfoZipToProject } = await import('../domain/interop/ufoV3Codec');
        if (controller.signal.aborted) return;
        if (!isUfoZipArchive(buffer)) {
          setInspection(null);
          setSubmitError(
            tr(
              'The selected .zip archive does not contain a valid UFO metainfo.plist.',
              'ملف .zip المحدد لا يحتوي على حزمة UFO صالحة (ملف metainfo.plist مفقود).',
            ),
          );
          return;
        }
        const parsedUfo = importUfoZipToProject(buffer, file.name);
        if (!parsedUfo.ok) {
          setInspection(null);
          setSubmitError(parsedUfo.error);
          return;
        }
        setInspection(null);
        setUfoImport(parsedUfo);
        setFamilyName(parsedUfo.project.metadata.familyName);
        setStyleName(parsedUfo.project.metadata.styleName);
        setDesigner(parsedUfo.project.metadata.designer);
        return;
      }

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
      setUfoImport(null);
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
      setUfoImport(null);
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
    if (previewFilter === 'alternates') {
      return list.filter((g) => g.category === 'alternates' && g.unicode === null);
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

    if (ufoImport) {
      if (!familyName.trim() || !styleName.trim()) {
        setSubmitError(
          tr('Family name and style name are required.', 'اسم العائلة والنمط مطلوبان.'),
        );
        return;
      }
      setSubmitError(null);
      setIsCreating(true);
      try {
        const nextProject: FontProject = {
          ...ufoImport.project,
          metadata: {
            ...ufoImport.project.metadata,
            familyName: familyName.trim(),
            styleName: styleName.trim(),
            designer: designer.trim() || ufoImport.project.metadata.designer,
          },
        };
        await onCreateProject(nextProject);
        onClose();
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : tr('Failed to import UFO project.', 'تعذر استيراد مشروع UFO.'),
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
    <StudioModal
      open={open}
      onClose={onClose}
      dismissible={!isCreating}
      size="xl"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      ariaLabelledBy="font-import-modal-title"
      testId="font-import-modal"
      overlayClassName="bg-black/75 overflow-y-auto"
      panelClassName="max-w-4xl bg-surface-raised border-line-strong rounded-none shadow-2xl my-auto max-h-[90vh]"
      header={
        <div className="px-6 py-3.5 bg-surface-hover border-b border-line-default flex items-center justify-between gap-4 shrink-0">
          <h2 id="font-import-modal-title" className="text-sm font-semibold text-ink-primary">
            {tr(
              'Import Font (.OTF / .TTF / .WOFF2 / .UFO.ZIP)',
              'استيراد خط (.OTF / .TTF / .WOFF2 / .UFO.ZIP)',
            )}
          </h2>
          <StudioTooltip label={tr('Close', 'إغلاق')} side={locale === 'ar' ? 'right' : 'left'}>
            <button
              type="button"
              onClick={onClose}
              disabled={isCreating}
              aria-label={tr('Close font import dialog', 'إغلاق نافذة استيراد الخط')}
              className="studio-btn p-1.5 rounded-none cursor-pointer disabled:opacity-40"
            >
              <X weight="fill" className="w-4 h-4" />
            </button>
          </StudioTooltip>
        </div>
      }
    >

        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5 bg-surface-panel">
          {canMergeLatin && activeProject && (
            <div
              data-testid="font-import-mode-tabs"
              className="grid grid-cols-2 border border-line-default bg-surface-well"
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
                    ? 'bg-accent-surface text-accent-soft shadow-[inset_0_-2px_0_#8CC63F]'
                    : 'text-ink-secondary hover:text-white'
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
                    ? 'bg-accent-surface text-accent-soft shadow-[inset_0_-2px_0_#8CC63F]'
                    : 'text-ink-secondary hover:text-white'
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
                ? 'border-accent-primary bg-accent-surface'
                : 'border-line-strong bg-surface-raised'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <TextT weight="fill" className="w-5 h-5 text-accent-primary shrink-0" />
              <div className="min-w-0">
                <div dir="ltr" className="text-xs font-medium text-ink-primary truncate text-start">
                  {selectedFileMeta
                    ? selectedFileMeta.name
                    : tr(
                        'Drop .otf, .ttf, .woff, .woff2, or .ufo.zip file',
                        'اسحب ملف .otf أو .ttf أو .woff أو .woff2 أو .ufo.zip',
                      )}
                </div>
                <div dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-muted mt-0.5 text-start">
                  {ufoImport
                    ? `UFO v${ufoImport.stats.ufoFormatVersion} · ${ufoImport.stats.scaledToUnitsPerEm} UPM · ${ufoImport.stats.outlinedGlyphs} ${tr('outlined', 'مرسوم')} · ${ufoImport.stats.kerningPairCount} ${tr('kerning pairs', 'أزواج تقارب')}`
                    : inspection?.ok
                      ? `${inspection.outlineFormat === 'truetype' ? 'TTF' : 'OTF'} · ${inspection.rawUnitsPerEm} UPM · ${inspection.totalSourceGlyphs} ${tr('glyphs', 'محرف')}`
                      : '.otf · .ttf · .woff · .woff2 · .ufo.zip'}
                </div>
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".otf,.ttf,.woff,.woff2,.zip,.ufo.zip,font/otf,font/ttf,font/woff,font/woff2,application/font-sfnt,application/font-woff,application/zip"
                onChange={handleFileChange}
                className="hidden"
                aria-label={tr('Choose compiled font or UFO v3 file', 'اختيار ملف خط أو حزمة UFO v3')}
                data-testid="font-import-file-input"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isParsing}
                className="studio-btn-elevated inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
              >
                {isParsing ? (
                  <StudioSpinner size="xs" tone="accent" />
                ) : (
                  <UploadSimple weight="fill" className="w-3.5 h-3.5" />
                )}
                {isParsing
                  ? tr('Parsing…', 'جارٍ التحليل…')
                  : selectedFileMeta
                    ? tr('Replace Font File…', 'اختيار ملف آخر…')
                    : tr('Select Font File…', 'اختر ملف خط…')}
              </button>
            </div>
          </div>

          {(isParsing || isCreating) && (
            <StudioProgressBar
              size="xs"
              tone="accent"
              label={
                isParsing
                  ? tr('Inspecting font tables & outlines…', 'جارٍ فحص جداول ومسارات الخط…')
                  : tr('Creating project workspace…', 'جارٍ إنشاء مساحة المشروع…')
              }
            />
          )}

          {(submitError || (modalMode === 'new_project' && inspection && !inspection.ok)) && (
            <div
              role="alert"
              className="bg-status-danger-surface border border-status-danger-border rounded-none p-3.5 space-y-1.5 text-xs text-status-danger-soft"
            >
              <div className="flex items-center gap-2 font-semibold text-status-danger-soft">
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
              className="bg-surface-raised border border-line-default p-4 space-y-3"
            >
              <div>
                <h3 className="text-xs font-semibold text-ink-primary">
                  {tr(
                    'Selective Latin & Numerals Companion Merge',
                    'دمج انتقائي للأرقام والحروف اللاتينية المرافقة',
                  )}
                </h3>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  {tr(
                    'Imports only the selected character groups into your active Arabic project while leaving every Arabic glyph untouched.',
                    'يستورد المجموعات المحددة فقط داخل مشروعك العربي مع الحفاظ على جميع حروفك العربية كما هي دون أي تعديل.',
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-ink-primary">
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

              <div className="pt-2.5 border-t border-line-default space-y-2 text-xs text-ink-secondary">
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
          ) : ufoImport ? (
            <div
              data-testid="ufo-import-preview"
              className="bg-surface-raised border border-line-default rounded-none p-4 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-bright">
                  <Code weight="bold" className="w-4 h-4 text-accent-soft shrink-0" />
                  <span>
                    {tr(
                      `UFO v${ufoImport.stats.ufoFormatVersion} Source Package Ready`,
                      `حزمة مصدر UFO v${ufoImport.stats.ufoFormatVersion} جاهزة للاستيراد`,
                    )}
                  </span>
                </div>
                <span dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-secondary">
                  {ufoImport.stats.rawUnitsPerEm !== ufoImport.stats.scaledToUnitsPerEm
                    ? `${ufoImport.stats.rawUnitsPerEm} -> ${ufoImport.stats.scaledToUnitsPerEm} UPM`
                    : `${ufoImport.stats.scaledToUnitsPerEm} UPM`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-ink-secondary block">{tr('Family Name', 'اسم العائلة')}</span>
                  <input
                    type="text"
                    value={familyName}
                    onChange={(e) => setFamilyName(e.target.value)}
                    className="studio-input w-full h-8 px-2.5 text-xs rounded-none"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-ink-secondary block">{tr('Style Name', 'النمط')}</span>
                  <input
                    type="text"
                    value={styleName}
                    onChange={(e) => setStyleName(e.target.value)}
                    className="studio-input w-full h-8 px-2.5 text-xs rounded-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="px-3 py-2 bg-surface-base border border-line-default rounded-none">
                  <div className="text-[10.5px] text-ink-subtle">{tr('Outlined GLIFs', 'محارف مرسومة')}</div>
                  <div dir="ltr" className="font-mono font-semibold text-ink-bright tabular-nums mt-0.5">
                    {ufoImport.stats.outlinedGlyphs}
                  </div>
                </div>
                <div className="px-3 py-2 bg-surface-base border border-line-default rounded-none">
                  <div className="text-[10.5px] text-ink-subtle">{tr('Composites', 'محارف مركّبة')}</div>
                  <div dir="ltr" className="font-mono font-semibold text-ink-bright tabular-nums mt-0.5">
                    {ufoImport.stats.compositeGlyphs}
                  </div>
                </div>
                <div className="px-3 py-2 bg-surface-base border border-line-default rounded-none">
                  <div className="text-[10.5px] text-ink-subtle">{tr('Anchors', 'مرتكزات')}</div>
                  <div dir="ltr" className="font-mono font-semibold text-ink-bright tabular-nums mt-0.5">
                    {ufoImport.stats.anchorCount}
                  </div>
                </div>
                <div className="px-3 py-2 bg-surface-base border border-line-default rounded-none">
                  <div className="text-[10.5px] text-ink-subtle">{tr('Kerning Pairs', 'أزواج تقارب')}</div>
                  <div dir="ltr" className="font-mono font-semibold text-ink-bright tabular-nums mt-0.5">
                    {ufoImport.stats.kerningPairCount}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            inspection?.ok && (
              <FontImportSummaryStep
                key={`${inspection.filename}:${inspection.fileSizeBytes}`}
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

        <div className="px-6 py-3.5 border-t border-line-default bg-surface-hover flex items-center justify-end gap-2.5 shrink-0">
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
              (modalMode === 'merge_latin' ? !selectedFileMeta : !inspection?.ok && !ufoImport)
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
    </StudioModal>
  );
}
