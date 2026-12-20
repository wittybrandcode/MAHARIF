import React, { useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  CloudArrowUp,
  FolderOpen,
  GitDiff,
  Sparkle,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import { computeBridgeArtboardSpec } from '../../domain/bridge/bridgeMath';
import type {
  BridgeSyncAnalysis,
  BridgeSyncApplyOptions,
  BridgeSyncItemStatus,
} from '../../domain/bridge/bridgeTypes';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { ResolvedPathsLayer } from '../preview/primitives';

export interface BridgeSyncWorkbenchProps {
  project: FontProject;
  analysis: BridgeSyncAnalysis | null;
  selectedIds: Set<string>;
  onToggleSelectId: (glyphId: string) => void;
  onSelectPreset: (preset: 'changed' | 'all' | 'none') => void;
  applyOptions: Omit<BridgeSyncApplyOptions, 'selectedGlyphIds'>;
  onApplyOptionsChange: (patch: Partial<Omit<BridgeSyncApplyOptions, 'selectedGlyphIds'>>) => void;
  onFilesSelected: (files: FileList | File[]) => void;
  onClearAnalysis: () => void;
  onApplySync: () => void;
  isAnalyzing: boolean;
}

const STATUS_META: Record<
  BridgeSyncItemStatus,
  { en: string; ar: string; colorClass: string }
> = {
  new: { en: 'New', ar: 'جديد', colorClass: 'text-accent-primary' },
  modified: { en: 'Modified', ar: 'معدّل', colorClass: 'text-[#60A5FA]' },
  unchanged: { en: 'Unchanged', ar: 'مطابق', colorClass: 'text-[#778194]' },
  warning: { en: 'Warning', ar: 'تنبيه', colorClass: 'text-status-warn' },
};

type FileWithRelativePath = File & { relativePath?: string };

interface MinimalFsEntry {
  isFile: boolean;
  isDirectory: boolean;
  fullPath: string;
  name: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: MinimalFsEntry[]) => void, err?: (e: unknown) => void) => void;
  };
}

interface DroppedReadResult {
  files: FileWithRelativePath[];
  skippedCount: number;
}

async function readAllDirectoryEntries(
  dirEntry: MinimalFsEntry,
  onSkip: () => void,
): Promise<MinimalFsEntry[]> {
  if (!dirEntry.createReader) return [];
  const reader = dirEntry.createReader();
  const collected: MinimalFsEntry[] = [];
  // Chrome/WebKit returns max 100 entries per readEntries call; loop until empty
  while (true) {
    const batch = await new Promise<MinimalFsEntry[]>((resolve) => {
      try {
        reader.readEntries(
          (entries) => resolve(entries),
          () => {
            onSkip();
            resolve([]);
          },
        );
      } catch {
        onSkip();
        resolve([]);
      }
    });
    if (batch.length === 0) break;
    collected.push(...batch);
  }
  return collected;
}

async function collectFilesFromEntry(
  entry: MinimalFsEntry,
  onSkip: () => void,
): Promise<FileWithRelativePath[]> {
  if (entry.isFile && entry.file) {
    return new Promise<FileWithRelativePath[]>((resolve) => {
      try {
        entry.file!(
          (file) => {
            const rel = entry.fullPath ? entry.fullPath.replace(/^\/+/, '') : file.name;
            const enriched = file as FileWithRelativePath;
            enriched.relativePath = rel;
            resolve([enriched]);
          },
          () => {
            onSkip();
            resolve([]);
          },
        );
      } catch {
        onSkip();
        resolve([]);
      }
    });
  }
  if (entry.isDirectory) {
    const children = await readAllDirectoryEntries(entry, onSkip);
    const nested = await Promise.all(
      children.map((child) => collectFilesFromEntry(child, onSkip)),
    );
    return nested.flat();
  }
  return [];
}

async function readDroppedDataTransferFiles(dt: DataTransfer): Promise<DroppedReadResult> {
  const items = dt.items ? Array.from(dt.items) : [];
  const entries: MinimalFsEntry[] = [];
  let skippedCount = 0;
  const onSkip = () => {
    skippedCount += 1;
  };
  // Must collect webkitGetAsEntry synchronously inside the drop event tick
  for (const item of items) {
    const getter = (item as DataTransferItem & { webkitGetAsEntry?: () => MinimalFsEntry | null })
      .webkitGetAsEntry;
    if (typeof getter === 'function') {
      const entry = getter.call(item);
      if (entry) entries.push(entry);
    }
  }
  if (entries.length > 0) {
    const collected = (
      await Promise.all(entries.map((ent) => collectFilesFromEntry(ent, onSkip)))
    ).flat();
    if (collected.length > 0) return { files: collected, skippedCount };
  }
  return { files: dt.files ? Array.from(dt.files) : [], skippedCount };
}

export const BridgeSyncWorkbench: React.FC<BridgeSyncWorkbenchProps> = ({
  project,
  analysis,
  selectedIds,
  onToggleSelectId,
  onSelectPreset,
  applyOptions,
  onApplyOptionsChange,
  onFilesSelected,
  onClearAnalysis,
  onApplySync,
  isAnalyzing,
}) => {
  const { locale } = useUiLocale();
  const isArabic = locale === 'ar';
  const [isDragging, setIsDragging] = useState(false);
  const [droppedSkipCount, setDroppedSkipCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const spec = useMemo(() => computeBridgeArtboardSpec(project.metrics), [project.metrics]);
  const vfMasters = project.variableFont?.enabled ? project.variableFont.masters : [];

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    void readDroppedDataTransferFiles(e.dataTransfer).then(({ files, skippedCount }) => {
      setDroppedSkipCount(skippedCount);
      if (files.length > 0) {
        onFilesSelected(files);
      }
    });
  };

  return (
    <section
      className="flex-1 min-w-0 bg-surface-canvas flex flex-col overflow-hidden"
      aria-label={isArabic ? 'استقبال ومزامنة رسوم Illustrator' : 'Receive and sync Illustrator vectors'}
    >
      {/* Hidden File & Folder Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".zip,.svg,.json"
        data-testid="bridge-file-input"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore webkitdirectory is supported in Chromium/Safari/Firefox
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {!analysis ? (
        /* Empty Dropzone State */
        <div className="flex-1 p-6 flex items-center justify-center overflow-y-auto">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`w-full max-w-[640px] rounded-none border border-dashed p-10 text-center transition-colors ${
              isDragging
                ? 'border-accent-primary bg-accent-primary/[0.06]'
                : 'border-white/[0.12] bg-surface-base'
            }`}
          >
            <CloudArrowUp
              size={38}
              weight="duotone"
              className={`mx-auto mb-3 ${isDragging ? 'text-accent-primary' : 'text-ink-muted'}`}
            />
            <h3 className="text-[15px] font-semibold text-ink-bright">
              {isAnalyzing
                ? isArabic
                  ? 'جاري تحليل حزمة المزامنة...'
                  : 'Analyzing Illustrator sync bundle...'
                : isArabic
                  ? 'أفلت مجلد التصدير أو ملف ZIP أو لوحة SVG هنا'
                  : 'Drop MAHARIF_Sync_Export folder, .zip, or SVG sheet'}
            </h3>
            <p className="mt-1.5 text-[12px] text-ink-muted max-w-[460px] mx-auto leading-relaxed">
              {isArabic
                ? 'يقرأ الجسر ملف maharif-bridge.v1.json تلقائياً، يطابق الإحداثيات 1:1 مع خط الأساس، ويعرض معاينة الفروقات قبل أي تعديل.'
                : 'Automatically reads maharif-bridge.v1.json, restores 1:1 baseline coordinates, and opens a non-destructive Before/After diff.'}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-4 rounded-none bg-accent-primary hover:bg-accent-hover text-surface-canvas text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <CloudArrowUp size={15} weight="bold" />
                {isArabic ? 'اختيار ملفات (.zip / .svg)' : 'Choose Files (.zip / .svg)'}
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="h-8 px-3.5 rounded-none bg-surface-panel hover:bg-surface-elevated border border-white/[0.08] text-ink-primary text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FolderOpen size={15} />
                {isArabic ? 'اختيار مجلد التصدير' : 'Select Export Folder'}
              </button>
            </div>

            <div className="mt-6 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[11px] text-[#757F91]">
              <span>
                {isArabic ? 'نسخة احتياطية تلقائية قبل المزامنة' : 'Auto-Snapshot before sync'}
              </span>
              <span>·</span>
              <span>{isArabic ? 'يدمج ملفات part1..part4 تلقائياً' : 'Merges part1..part4 folders automatically'}</span>
              <span>·</span>
              <span>{isArabic ? 'يحفظ Kerning دون تغيير' : 'Preserves Kerning pairs'}</span>
            </div>

            {droppedSkipCount > 0 && (
              <div
                role="status"
                className="mt-4 px-3 py-2 rounded-none bg-status-warn/10 border border-status-warn/30 text-[11.5px] text-status-warn flex items-center justify-between gap-3"
              >
                <span>
                  {isArabic
                    ? `تعذّر قراءة ${droppedSkipCount} عنصر أثناء سحب المجلد. تأكد من الصلاحيات أو استخدم زر اختيار الملفات.`
                    : `Skipped ${droppedSkipCount} unreadable item(s) while reading the dropped folder. Check permissions or use Choose Files.`}
                </span>
                <button
                  type="button"
                  onClick={() => setDroppedSkipCount(0)}
                  className="text-[11px] underline shrink-0 cursor-pointer"
                >
                  {isArabic ? 'إخفاء' : 'Dismiss'}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Visual Diff Workbench State */
        <>
          {/* Sync Header & Summary */}
          <div className="px-5 py-3.5 border-b border-white/[0.06] bg-surface-base/80 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <GitDiff size={16} weight="bold" className="text-accent-primary" />
                <h3 className="text-[14px] font-semibold text-ink-bright truncate">
                  {analysis.sourceLabel}
                </h3>
                <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                  {analysis.counts.newCount} {isArabic ? 'جديد' : 'new'} ·{' '}
                  {analysis.counts.modifiedCount} {isArabic ? 'معدّل' : 'modified'} ·{' '}
                  {analysis.counts.unchangedCount} {isArabic ? 'مطابق' : 'unchanged'}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-3 text-[11px]">
                <button
                  type="button"
                  onClick={() => onSelectPreset('changed')}
                  className="text-accent-primary hover:underline cursor-pointer"
                >
                  {isArabic ? 'تحديد الجديد والمعدّل فقط' : 'Select New & Modified'}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPreset('all')}
                  className="text-ink-secondary hover:text-ink-bright cursor-pointer"
                >
                  {isArabic ? 'تحديد الكل' : 'Select All'}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPreset('none')}
                  className="text-ink-secondary hover:text-ink-bright cursor-pointer"
                >
                  {isArabic ? 'إلغاء التحديد' : 'Clear Selection'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClearAnalysis}
                className="h-8 px-2.5 rounded-none bg-surface-panel hover:bg-surface-elevated border border-white/[0.08] text-[#B0B8C7] text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash size={14} />
                {isArabic ? 'إلغاء' : 'Reset'}
              </button>

              <button
                type="button"
                onClick={onApplySync}
                disabled={selectedIds.size === 0}
                data-testid="bridge-apply-sync-cta"
                className="h-8 px-3.5 rounded-none bg-accent-primary hover:bg-accent-hover disabled:opacity-40 text-surface-canvas text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <CheckSquare size={15} weight="bold" />
                {isArabic
                  ? `تطبيق المزامنة (${selectedIds.size})`
                  : `Apply Sync (${selectedIds.size})`}
              </button>
            </div>
          </div>

          {/* Sync Options Bar */}
          <div className="px-5 py-2.5 border-b border-white/[0.06] bg-surface-well/70 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-ink-secondary">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyOptions.updateAdvanceWidth}
                onChange={(e) => onApplyOptionsChange({ updateAdvanceWidth: e.target.checked })}
                className="accent-accent-primary"
              />
              {isArabic ? 'تحديث Advance Width' : 'Sync Advance Width'}
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyOptions.importAnchors}
                onChange={(e) => onApplyOptionsChange({ importAnchors: e.target.checked })}
                className="accent-accent-primary"
              />
              {isArabic ? 'استيراد _ANCHORS' : 'Import _ANCHORS'}
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyOptions.runAutoFix}
                onChange={(e) => onApplyOptionsChange({ runAutoFix: e.target.checked })}
                className="accent-accent-primary"
              />
              {isArabic ? 'إصلاح هندسي تلقائي' : 'Pre-Flight Auto-Fix'}
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyOptions.generateArabicSiblings}
                onChange={(e) => onApplyOptionsChange({ generateArabicSiblings: e.target.checked })}
                className="accent-accent-primary"
              />
              <span className="inline-flex items-center gap-1">
                <Sparkle size={13} className="text-accent-primary" />
                {isArabic ? 'توليد الحروف المنقوطة' : 'Derive Dotted Siblings'}
              </span>
            </label>

            {vfMasters.length > 0 && (
              <div className="inline-flex items-center gap-1.5 ms-auto">
                <span className="text-ink-muted">{isArabic ? 'الماستر:' : 'Master:'}</span>
                <select
                  value={applyOptions.targetMasterId ?? ''}
                  onChange={(e) =>
                    onApplyOptionsChange({ targetMasterId: e.target.value || null })
                  }
                  className="h-7 px-2 rounded-none bg-surface-input border border-white/[0.08] text-[11.5px] text-ink-bright"
                >
                  <option value="" className="bg-surface-well">
                    {isArabic ? 'الافتراضي' : 'Default'}
                  </option>
                  {vfMasters
                    .filter((m) => !m.isDefault)
                    .map((m) => (
                      <option key={m.id} value={m.id} className="bg-surface-well">
                        {isArabic ? m.nameAr || m.nameEn : m.nameEn}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {/* Errors / Warnings banner if any */}
          {(analysis.errors.length > 0 || analysis.warnings.length > 0) && (
            <div className="px-5 py-2 border-b border-white/[0.06] bg-[#241B14] text-status-warn text-[11.5px] flex items-center gap-2">
              <WarningCircle size={15} className="shrink-0" />
              <span className="truncate">
                {analysis.errors[0] ?? analysis.warnings[0]}
              </span>
            </div>
          )}

          {/* Before / After Diff Cards Grid */}
          <div className="flex-1 overflow-y-auto p-5">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {analysis.items.map((item) => {
                const checked = selectedIds.has(item.glyphId);
                const statusInfo = STATUS_META[item.status];
                const cellW = Math.max(spec.minWidth, item.nextAdvanceWidth, item.previousAdvanceWidth);
                const baselineY = spec.baselineFromTop;

                return (
                  <div
                    key={item.glyphId}
                    onClick={() => onToggleSelectId(item.glyphId)}
                    className={`rounded-none border transition-colors cursor-pointer overflow-hidden ${
                      checked
                        ? 'bg-surface-well border-accent-primary/50'
                        : 'bg-surface-base border-white/[0.06] opacity-75 hover:opacity-100'
                    }`}
                  >
                    {/* Diff Card Header */}
                    <div className="px-3 py-2 border-b border-white/[0.05] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {}}
                          className="accent-accent-primary"
                        />
                        <span className="text-[12px] font-mono text-ink-bright truncate">
                          {item.productionName}
                        </span>
                        <span className="text-[11px] text-ink-muted truncate">
                          {item.arabicName}
                        </span>
                      </div>
                      <span className={`text-[10.5px] font-semibold shrink-0 ${statusInfo.colorClass}`}>
                        {isArabic ? statusInfo.ar : statusInfo.en}
                      </span>
                    </div>

                    {/* Side-by-side Before / After Vector Stage */}
                    <div className="grid grid-cols-2 divide-x divide-white/[0.05] bg-surface-canvas">
                      <div className="p-2">
                        <div className="text-[9.5px] uppercase tracking-wider text-[#6D7789] mb-1">
                          {isArabic ? 'قبل' : 'Before'}
                        </div>
                        <svg
                          viewBox={`0 0 ${cellW} ${spec.height}`}
                          className="w-full h-[88px]"
                          preserveAspectRatio="xMidYMid meet"
                        >
                          <line
                            x1={0}
                            y1={baselineY}
                            x2={cellW}
                            y2={baselineY}
                            stroke="#3B4457"
                            strokeWidth={6}
                          />
                          {item.previousPaths.length > 0 ? (
                            <ResolvedPathsLayer
                              paths={item.previousPaths}
                              fillRule="nonzero"
                              artboardBaselineFromTop={baselineY}
                              fill="#8892A4"
                            />
                          ) : (
                            <text
                              x={cellW / 2}
                              y={baselineY - 120}
                              textAnchor="middle"
                              fill="#3A4252"
                              fontSize={160}
                            >
                              —
                            </text>
                          )}
                        </svg>
                      </div>

                      <div className="p-2">
                        <div className="text-[9.5px] uppercase tracking-wider text-accent-primary mb-1">
                          {isArabic ? 'بعد (Illustrator)' : 'After (Incoming)'}
                        </div>
                        <svg
                          viewBox={`0 0 ${cellW} ${spec.height}`}
                          className="w-full h-[88px]"
                          preserveAspectRatio="xMidYMid meet"
                        >
                          <line
                            x1={0}
                            y1={baselineY}
                            x2={cellW}
                            y2={baselineY}
                            stroke="#8CC63F"
                            strokeOpacity={0.65}
                            strokeWidth={6}
                          />
                          {item.nextPaths.length > 0 && (
                            <ResolvedPathsLayer
                              paths={item.nextPaths}
                              fillRule="nonzero"
                              artboardBaselineFromTop={baselineY}
                              fill="#F4F6FA"
                            />
                          )}
                        </svg>
                      </div>
                    </div>

                    {/* Metric Diff Footer */}
                    <div className="px-3 py-1.5 border-t border-white/[0.05] flex items-center justify-between text-[10.5px] font-mono tabular-nums text-ink-muted">
                      <span dir="ltr">
                        AW {Math.round(item.previousAdvanceWidth)} → {Math.round(item.nextAdvanceWidth)}u
                      </span>
                      {item.importedAnchors.length > 0 && (
                        <span className="text-[#EC4899]">
                          {item.importedAnchors.length} {isArabic ? 'مرتكز' : 'anchors'}
                        </span>
                      )}
                    </div>

                    {/* Sibling Sync Assist for Core Arabic Root Slots */}
                    {item.siblingInfo && (
                      <div
                        className="px-3 py-1.5 border-t border-white/[0.05] bg-[#11151B] flex items-center justify-between gap-2 text-[10.5px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="min-w-0 flex items-center gap-1.5 text-ink-secondary">
                          <Sparkle size={12} className="text-accent-primary shrink-0" />
                          <span className="truncate font-mono" dir="ltr">
                            → {item.siblingInfo.targetNames.slice(0, 3).join(', ')}
                            {item.siblingInfo.targetNames.length > 3
                              ? ` +${item.siblingInfo.targetNames.length - 3}`
                              : ''}
                          </span>
                        </div>
                        <label
                          className="inline-flex items-center gap-1.5 shrink-0 cursor-pointer select-none text-ink-primary"
                          title={
                            isArabic
                              ? `إعادة توليد مشتقات ${item.siblingInfo.labelAr} (${item.siblingInfo.targetNames.length})`
                              : `Regenerate ${item.siblingInfo.labelEn} siblings (${item.siblingInfo.targetNames.length})`
                          }
                        >
                          <input
                            type="checkbox"
                            data-testid={`bridge-sibling-toggle-${item.siblingInfo.rootKey}`}
                            checked={(applyOptions.regenerateRootKeys ?? []).includes(
                              item.siblingInfo.rootKey,
                            )}
                            onChange={(e) => {
                              const rk = item.siblingInfo!.rootKey;
                              const current = applyOptions.regenerateRootKeys ?? [];
                              const next = e.target.checked
                                ? Array.from(new Set([...current, rk]))
                                : current.filter((k) => k !== rk);
                              onApplyOptionsChange({ regenerateRootKeys: next });
                            }}
                            className="accent-accent-primary"
                          />
                          <span>{isArabic ? 'تحديث المشتقات' : 'Sync siblings'}</span>
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
};
