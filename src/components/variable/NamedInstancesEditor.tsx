import { useMemo, useState } from 'react';
import {
  CaretDown,
  CaretRight,
  Copy,
  DownloadSimple,
  PencilSimple,
  Plus,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import type { LocalFontFormat } from '../../domain/localFontCompiler';
import type { FontProject } from '../../domain/types';
import { compileStaticInstanceAsync } from '../../domain/variable/staticInstanceExporter';
import {
  normalizeLocationForAxes,
  validateVariableFontConfig,
} from '../../domain/variable/variableDesignSpace';
import type {
  NamedVariationInstance,
  VariableFontConfig,
} from '../../domain/variable/variableTypes';
import { useUiLocale } from '../../i18n/uiLocale';

interface NamedInstancesEditorProps {
  project: FontProject;
  onUpdateVariableFontConfig?: (next: VariableFontConfig) => void;
  onNotify?: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

function triggerBinaryDownload(bytes: Uint8Array, filename: string, mimeType: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getMimeForFormat(format: LocalFontFormat): string {
  switch (format) {
    case 'ttf':
      return 'font/ttf';
    case 'otf':
      return 'font/otf';
    case 'woff':
      return 'font/woff';
    case 'woff2':
      return 'font/woff2';
  }
}

function slugifySuffix(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 36) : 'Custom';
}

export function NamedInstancesEditor({
  project,
  onUpdateVariableFontConfig,
  onNotify,
}: NamedInstancesEditorProps) {
  const { locale, tr, t } = useUiLocale();
  const vfConfig = project.variableFont;
  const [expanded, setExpanded] = useState(true);
  const [exportFormat, setExportFormat] = useState<LocalFontFormat>('ttf');
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<NamedVariationInstance | null>(null);

  const validation = useMemo(
    () => (vfConfig ? validateVariableFontConfig(vfConfig) : { ok: true, errors: [] }),
    [vfConfig],
  );

  if (!vfConfig || !vfConfig.enabled) return null;

  const startAdd = () => {
    setExpanded(true);
    const defaultCoords = normalizeLocationForAxes(vfConfig.previewCoordinates, vfConfig.axes);
    const nextIdx = vfConfig.instances.length + 1;
    const id = `inst_custom_${Date.now().toString(36)}`;
    const weightVal = Math.round(defaultCoords.wght ?? 400);
    setDraft({
      id,
      nameEn: `Custom ${nextIdx}`,
      nameAr: `نمط مخصص ${nextIdx}`,
      postScriptSuffix: `Custom${nextIdx}`,
      coordinates: { ...defaultCoords },
      weightClass: Math.max(100, Math.min(900, weightVal)),
    });
    setEditingId(id);
  };

  const startEdit = (inst: NamedVariationInstance) => {
    setExpanded(true);
    setDraft({
      ...inst,
      coordinates: normalizeLocationForAxes(inst.coordinates, vfConfig.axes),
    });
    setEditingId(inst.id);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(null);
  };

  const saveDraft = () => {
    if (!draft || !onUpdateVariableFontConfig) return;
    const sanitized: NamedVariationInstance = {
      ...draft,
      nameEn: draft.nameEn.trim() || 'Custom',
      nameAr: draft.nameAr.trim() || draft.nameEn.trim() || 'مخصص',
      postScriptSuffix: slugifySuffix(draft.postScriptSuffix || draft.nameEn),
      weightClass: Math.max(1, Math.min(1000, Math.round(draft.weightClass || 400))),
      coordinates: normalizeLocationForAxes(draft.coordinates, vfConfig.axes),
    };

    const exists = vfConfig.instances.some((i) => i.id === sanitized.id);
    const nextInstances = exists
      ? vfConfig.instances.map((i) => (i.id === sanitized.id ? sanitized : i))
      : [...vfConfig.instances, sanitized];

    onUpdateVariableFontConfig({
      ...vfConfig,
      instances: nextInstances,
    });
    setEditingId(null);
    setDraft(null);
    onNotify?.(
      'success',
      exists
        ? tr(
            `Updated named instance "${sanitized.nameEn}".`,
            `تم تحديث النمط المسمى "${sanitized.nameAr}".`,
          )
        : tr(
            `Added named instance "${sanitized.nameEn}".`,
            `تمت إضافة النمط المسمى "${sanitized.nameAr}".`,
          ),
    );
  };

  const handleDuplicate = (inst: NamedVariationInstance) => {
    if (!onUpdateVariableFontConfig) return;
    const id = `inst_custom_${Date.now().toString(36)}`;
    const copy: NamedVariationInstance = {
      ...inst,
      id,
      isDefault: false,
      nameEn: `${inst.nameEn} Copy`,
      nameAr: `${inst.nameAr} (نسخة)`,
      postScriptSuffix: slugifySuffix(`${inst.postScriptSuffix}Copy`),
      coordinates: normalizeLocationForAxes(inst.coordinates, vfConfig.axes),
    };
    onUpdateVariableFontConfig({
      ...vfConfig,
      instances: [...vfConfig.instances, copy],
    });
    startEdit(copy);
  };

  const handleDelete = (inst: NamedVariationInstance) => {
    if (!onUpdateVariableFontConfig || vfConfig.instances.length <= 1 || inst.isDefault) return;
    const nextInstances = vfConfig.instances.filter((i) => i.id !== inst.id);
    onUpdateVariableFontConfig({
      ...vfConfig,
      instances: nextInstances,
    });
    if (editingId === inst.id) cancelEdit();
    onNotify?.(
      'neutral',
      tr(`Removed named instance "${inst.nameEn}".`, `تم حذف النمط المسمى "${inst.nameAr}".`),
    );
  };

  const handleExportStatic = async (
    targetId: string,
    coords: Record<string, number>,
    instance?: Pick<NamedVariationInstance, 'nameEn' | 'postScriptSuffix' | 'weightClass'>,
    labelAr?: string,
  ) => {
    setExportingId(targetId);
    try {
      const result = await compileStaticInstanceAsync(project, coords, {
        format: exportFormat,
        instance,
      });
      triggerBinaryDownload(result.bytes, result.filename, getMimeForFormat(exportFormat));
      onNotify?.(
        'success',
        tr(
          `Exported static ${exportFormat.toUpperCase()} "${result.filename}".`,
          `تم تصدير النسخة الثابتة ${exportFormat.toUpperCase()} للنمط "${labelAr ?? result.filename}".`,
        ),
      );
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error
          ? err.message
          : tr('Failed to export static instance.', 'تعذر تصدير النسخة الثابتة.'),
      );
    } finally {
      setExportingId(null);
    }
  };

  const isAddingNew =
    Boolean(draft) && !vfConfig.instances.some((inst) => inst.id === draft?.id);

  const renderDraftForm = (activeDraft: NamedVariationInstance) => (
    <div
      data-testid="named-instance-editor-form"
      className="px-3.5 py-3 bg-surface-well border-t border-white/[0.06] space-y-3"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <label className="block space-y-1">
          <span className="text-[10.5px] text-ink-subtle">
            {tr('Name (EN)', 'الاسم (إنجليزي)')}
          </span>
          <input
            type="text"
            dir="ltr"
            data-testid="inst-input-name-en"
            value={activeDraft.nameEn}
            onChange={(e) => setDraft({ ...activeDraft, nameEn: e.target.value })}
            className="w-full h-8 px-2.5 rounded-none bg-surface-input border border-white/[0.1] text-xs text-ink-bright focus:outline-none focus:border-accent-soft/60"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10.5px] text-ink-subtle">
            {tr('Name (AR)', 'الاسم (عربي)')}
          </span>
          <input
            type="text"
            dir="rtl"
            data-testid="inst-input-name-ar"
            value={activeDraft.nameAr}
            onChange={(e) => setDraft({ ...activeDraft, nameAr: e.target.value })}
            className="w-full h-8 px-2.5 rounded-none bg-surface-input border border-white/[0.1] text-xs text-ink-bright focus:outline-none focus:border-accent-soft/60"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10.5px] text-ink-subtle">
            {tr('PostScript Suffix', 'لاحقة PostScript')}
          </span>
          <input
            type="text"
            dir="ltr"
            data-testid="inst-input-ps"
            value={activeDraft.postScriptSuffix}
            onChange={(e) => setDraft({ ...activeDraft, postScriptSuffix: e.target.value })}
            className="w-full h-8 px-2.5 rounded-none bg-surface-input border border-white/[0.1] text-xs font-mono text-ink-bright focus:outline-none focus:border-accent-soft/60"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10.5px] text-ink-subtle">
            {tr('Weight Class (100–900)', 'درجة الوزن (100–900)')}
          </span>
          <input
            type="number"
            dir="ltr"
            min={1}
            max={1000}
            step={50}
            data-testid="inst-input-weight-class"
            value={activeDraft.weightClass}
            onChange={(e) =>
              setDraft({ ...activeDraft, weightClass: Number(e.target.value) || 400 })
            }
            className="w-full h-8 px-2.5 rounded-none bg-surface-input border border-white/[0.1] text-xs font-mono tabular-nums text-ink-bright focus:outline-none focus:border-accent-soft/60"
          />
        </label>
      </div>

      {/* Per-axis coordinate sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        {vfConfig.axes.map((axis) => {
          const val = activeDraft.coordinates[axis.tag] ?? axis.defaultValue;
          return (
            <div key={axis.tag} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-ink-primary">
                  <span dir="ltr" className="font-mono text-accent-soft">
                    {axis.tag}
                  </span>{' '}
                  <span className="text-ink-subtle">
                    {locale === 'ar' ? axis.nameAr : axis.nameEn}
                  </span>
                </span>
                <input
                  type="number"
                  dir="ltr"
                  min={axis.minValue}
                  max={axis.maxValue}
                  value={Math.round(val)}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    const clamped = Number.isFinite(num)
                      ? Math.max(axis.minValue, Math.min(axis.maxValue, num))
                      : axis.defaultValue;
                    setDraft({
                      ...activeDraft,
                      coordinates: { ...activeDraft.coordinates, [axis.tag]: clamped },
                    });
                  }}
                  className="w-16 h-6 px-1.5 rounded-none bg-surface-input border border-white/[0.1] text-[11px] font-mono tabular-nums text-right text-ink-bright"
                />
              </div>
              <input
                type="range"
                dir="ltr"
                min={axis.minValue}
                max={axis.maxValue}
                step={1}
                value={val}
                onChange={(e) =>
                  setDraft({
                    ...activeDraft,
                    coordinates: {
                      ...activeDraft.coordinates,
                      [axis.tag]: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-accent-primary h-1.5 bg-white/10 rounded-none cursor-pointer"
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={cancelEdit}
          className="studio-btn h-7 px-3 text-[11px] rounded-none cursor-pointer"
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          data-testid="inst-save-btn"
          onClick={saveDraft}
          className="studio-btn-primary h-7 px-3 text-[11px] rounded-none cursor-pointer"
        >
          {tr('Save Instance', 'حفظ النمط')}
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-testid="named-instances-editor"
      className="rounded-none bg-surface-base border border-white/[0.07] overflow-hidden"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2 text-xs text-start cursor-pointer"
        >
          {expanded ? (
            <CaretDown weight="bold" className="w-3.5 h-3.5 text-ink-subtle" />
          ) : (
            <CaretRight weight="bold" className="w-3.5 h-3.5 text-ink-subtle" />
          )}
          <span className="font-semibold text-ink-bright">
            {tr('Named Instances & Static Export', 'الأنماط المسماة والتصدير الثابت')}
          </span>
          <span dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-subtle">
            {vfConfig.instances.length}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={tr('Static export format', 'صيغة التصدير الثابت')}
            data-testid="static-export-format-select"
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value as LocalFontFormat)}
            dir="ltr"
            className="h-6 px-2 rounded-none bg-surface-panel border border-white/[0.1] text-[10.5px] font-mono text-ink-primary cursor-pointer"
          >
            <option value="ttf">TTF</option>
            <option value="otf">OTF</option>
            <option value="woff2">WOFF2</option>
          </select>

          <button
            type="button"
            data-testid="export-current-coords-btn"
            disabled={exportingId !== null}
            onClick={() =>
              void handleExportStatic(
                '__preview__',
                vfConfig.previewCoordinates,
                undefined,
                tr('Current Position', 'الموضع الحالي'),
              )
            }
            className="studio-btn h-6 px-2.5 inline-flex items-center gap-1 text-[10.5px] rounded-none cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            <DownloadSimple weight="bold" className="w-3 h-3" />
            <span>
              {exportingId === '__preview__'
                ? tr('Exporting…', 'جارٍ التصدير…')
                : tr('Export Current', 'تصدير الموضع الحالي')}
            </span>
          </button>

          {onUpdateVariableFontConfig && (
            <button
              type="button"
              data-testid="inst-add-btn"
              onClick={startAdd}
              className="studio-btn-active h-6 px-2.5 inline-flex items-center gap-1 text-[10.5px] rounded-none cursor-pointer whitespace-nowrap"
            >
              <Plus weight="bold" className="w-3 h-3" />
              <span>{tr('Add Instance', 'إضافة نمط')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Validation Errors */}
      {!validation.ok && (
        <div
          data-testid="inst-validation-errors"
          className="px-3.5 py-2 bg-status-danger/[0.09] border-b border-status-danger/25 flex items-start gap-2 text-[11px] text-status-danger-soft"
        >
          <Warning weight="fill" className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {validation.errors.map((err, i) => (
              <div key={i} dir="ltr" className="font-mono text-[10.5px]">
                {err}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Body */}
      {expanded && (
        <div className="divide-y divide-white/[0.06]">
          {isAddingNew && draft && renderDraftForm(draft)}

          {vfConfig.instances.map((inst) => {
            const isEditing = editingId === inst.id && draft !== null;
            const coordsText = vfConfig.axes
              .map((a) => `${a.tag} ${Math.round(inst.coordinates[a.tag] ?? a.defaultValue)}`)
              .join(' · ');

            return (
              <div key={inst.id} data-testid={`named-instance-row-${inst.id}`}>
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-[11px] hover:bg-white/[0.02]">
                  <div className="min-w-0 flex-1 space-y-0.5 text-start">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink-bright">
                        {locale === 'ar' ? inst.nameAr : inst.nameEn}
                      </span>
                      <span dir="ltr" className="text-[10.5px] font-mono text-ink-subtle">
                        {inst.postScriptSuffix}
                      </span>
                      {inst.isDefault && (
                        <span className="text-[10px] font-mono uppercase tracking-[0.04em] text-accent-soft">
                          {tr('default', 'افتراضي')}
                        </span>
                      )}
                    </div>
                    <div>
                      <span
                        dir="ltr"
                        className="inline-block text-[10.5px] font-mono tabular-nums text-ink-secondary"
                      >
                        {coordsText} · OS/2 {inst.weightClass}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-testid={`inst-export-btn-${inst.id}`}
                      disabled={exportingId !== null}
                      onClick={() =>
                        void handleExportStatic(
                          inst.id,
                          inst.coordinates,
                          inst,
                          locale === 'ar' ? inst.nameAr : inst.nameEn,
                        )
                      }
                      title={tr(
                        `Export static ${exportFormat.toUpperCase()}`,
                        `تصدير نسخة ثابتة ${exportFormat.toUpperCase()}`,
                      )}
                      className="studio-btn h-6 px-2 inline-flex items-center gap-1 text-[10.5px] rounded-none cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <DownloadSimple weight="bold" className="w-3 h-3" />
                      <span dir="ltr" className="font-mono">
                        {exportingId === inst.id ? '…' : exportFormat.toUpperCase()}
                      </span>
                    </button>

                    {onUpdateVariableFontConfig && (
                      <>
                        <button
                          type="button"
                          onClick={() => (isEditing ? cancelEdit() : startEdit(inst))}
                          title={tr('Edit instance', 'تعديل النمط')}
                          className="studio-btn h-6 w-6 inline-flex items-center justify-center rounded-none cursor-pointer"
                        >
                          <PencilSimple weight="bold" className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(inst)}
                          title={tr('Duplicate instance', 'تكرار النمط')}
                          className="studio-btn h-6 w-6 inline-flex items-center justify-center rounded-none cursor-pointer"
                        >
                          <Copy weight="bold" className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={inst.isDefault || vfConfig.instances.length <= 1}
                          onClick={() => handleDelete(inst)}
                          title={tr('Delete instance', 'حذف النمط')}
                          className="studio-btn h-6 w-6 inline-flex items-center justify-center rounded-none cursor-pointer disabled:opacity-30 hover:text-status-danger-soft"
                        >
                          <Trash weight="bold" className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isEditing && draft && renderDraftForm(draft)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
