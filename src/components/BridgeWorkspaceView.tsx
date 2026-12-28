import React, { useCallback, useMemo, useState } from 'react';
import { ArrowsClockwise, Export, PlugsConnected } from '@phosphor-icons/react';
import {
  countBridgeScopeGlyphs,
  loadCustomBridgeGlyphIds,
  saveCustomBridgeGlyphIds,
  selectGlyphsForBridge,
} from '../domain/bridge/bridgeSelection';
import {
  analyzeBridgeImportBundle,
  applyBridgeSyncToProject,
  type BridgeInputFile,
} from '../domain/bridge/bridgeSyncImporter';
import type {
  BridgeFormat,
  BridgeKitOptions,
  BridgeSyncAnalysis,
  BridgeSyncApplyOptions,
  BridgeSyncApplySummary,
} from '../domain/bridge/bridgeTypes';
import { buildIllustratorBridgeKit } from '../domain/bridge/illustratorKitBuilder';
import { buildUniversalSvgSheet } from '../domain/bridge/svgSheetGenerator';
import type { FontProject } from '../domain/types';
import { useUiLocale } from '../i18n/uiLocale';
import { downloadBytesFile, downloadTextFile } from '../services/fileDownloadService';
import { BridgeBlueprintPreview } from './bridge/BridgeBlueprintPreview';
import { BridgeConfigSidebar } from './bridge/BridgeConfigSidebar';
import { BridgeCustomGlyphPicker } from './bridge/BridgeCustomGlyphPicker';
import { BridgeGuideInspector } from './bridge/BridgeGuideInspector';
import { BridgeSyncStepperBar } from './bridge/BridgeSyncStepperBar';
import { BridgeSyncWorkbench } from './bridge/BridgeSyncWorkbench';

export interface BridgeWorkspaceViewProps {
  project: FontProject;
  onApplySyncedProject: (nextProject: FontProject, summary: BridgeSyncApplySummary) => void;
  onOpenSnapshots: () => void;
  onNotify: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

type BridgeTabMode = 'export' | 'receive';

export const BridgeWorkspaceView: React.FC<BridgeWorkspaceViewProps> = ({
  project,
  onApplySyncedProject,
  onOpenSnapshots,
  onNotify,
}) => {
  const { locale } = useUiLocale();
  const isArabic = locale === 'ar';
  const [mode, setMode] = useState<BridgeTabMode>('export');
  const [format, setFormat] = useState<BridgeFormat>('illustrator_jsx_kit');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [customPickerOpen, setCustomPickerOpen] = useState(false);

  const [options, setOptions] = useState<BridgeKitOptions>(() => {
    const savedIds = loadCustomBridgeGlyphIds(project.id);
    const validIds = new Set(project.glyphs.map((g) => g.id));
    return {
      scope: 'roots_18',
      category: 'arabic_letters',
      customGlyphIds: savedIds.filter((id) => validIds.has(id)),
      masterId: null,
      includeExistingOutlines: true,
      includeAnchorLayer: true,
      includeGuideLabels: true,
      includeRulersAndBearings: true,
      includeSnapGuides: true,
      includeDraftingGrid: false,
      layoutDensity: 'balanced',
      gridColumns: 8,
      artboardGapPt: 200,
    };
  });

  const [analysis, setAnalysis] = useState<BridgeSyncAnalysis | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [applyOptions, setApplyOptions] = useState<
    Omit<BridgeSyncApplyOptions, 'selectedGlyphIds'>
  >({
    targetMasterId: null,
    updateAdvanceWidth: true,
    importAnchors: true,
    runAutoFix: true,
    generateArabicSiblings: false,
    regenerateRootKeys: [],
  });

  const scopeCounts = useMemo(
    () => countBridgeScopeGlyphs(project, options.category),
    [project, options.category],
  );

  const selectedGlyphs = useMemo(
    () =>
      selectGlyphsForBridge(project, {
        scope: options.scope,
        category: options.category,
        customGlyphIds: options.customGlyphIds,
      }),
    [project, options.scope, options.category, options.customGlyphIds],
  );

  const handleOptionsPatch = useCallback(
    (patch: Partial<BridgeKitOptions>) => {
      if (patch.customGlyphIds !== undefined) {
        saveCustomBridgeGlyphIds(project.id, patch.customGlyphIds);
      }
      setOptions((prev) => ({ ...prev, ...patch }));
    },
    [project.id],
  );

  const handleDownload = useCallback(() => {
    if (selectedGlyphs.length === 0) return;
    setIsGenerating(true);
    try {
      if (format === 'illustrator_jsx_kit') {
        const built = buildIllustratorBridgeKit(project, options);
        downloadBytesFile(built.zipBytes, built.filename, 'application/zip');
        onNotify(
          'success',
          isArabic
            ? `تم توليد حزمة Illustrator (${built.glyphs.length} لوحاً هندسياً 1:1).`
            : `Downloaded Illustrator Bridge Kit (${built.glyphs.length} artboards, 1pt = 1u).`,
        );
      } else {
        const sheet = buildUniversalSvgSheet(project, options);
        downloadTextFile(sheet.svgText, sheet.filename, 'image/svg+xml;charset=utf-8');
        onNotify(
          'success',
          isArabic
            ? `تم تحميل لوحة SVG الشاملة (${sheet.glyphs.length} محرفاً).`
            : `Downloaded Universal SVG Sheet (${sheet.glyphs.length} glyphs).`,
        );
      }
    } catch (err) {
      onNotify(
        'error',
        isArabic
          ? `تعذر إنشاء حزمة الجسر: ${err instanceof Error ? err.message : 'خطأ غير متوقع'}`
          : `Failed to generate bridge kit: ${err instanceof Error ? err.message : 'Unexpected error'}`,
      );
    } finally {
      setIsGenerating(false);
    }
  }, [format, isArabic, onNotify, options, project, selectedGlyphs.length]);

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      setIsAnalyzing(true);
      try {
        const rawInputs: BridgeInputFile[] = await Promise.all(
          files.map(async (f) => {
            const withPaths = f as File & { relativePath?: string; webkitRelativePath?: string };
            return {
              name: withPaths.relativePath || withPaths.webkitRelativePath || f.name,
              bytes: new Uint8Array(await f.arrayBuffer()),
            };
          }),
        );

        const nextAnalysis = analyzeBridgeImportBundle(project, rawInputs);
        setAnalysis(nextAnalysis);

        const initialSelected = new Set<string>(
          nextAnalysis.items.filter((it) => it.selected).map((it) => it.glyphId),
        );
        // If everything is unchanged, still allow user to inspect without forcing selection
        setSelectedIds(initialSelected);
        setApplyOptions((prev) => ({
          ...prev,
          targetMasterId: nextAnalysis.targetMasterId,
          regenerateRootKeys: [],
        }));

        if (!nextAnalysis.ok) {
          onNotify(
            'warning',
            nextAnalysis.errors[0] ||
              (isArabic ? 'لم يتم العثور على مسارات متوافقة في الحزمة.' : 'No compatible glyphs found in bundle.'),
          );
        } else {
          onNotify(
            'neutral',
            isArabic
              ? `تم تحليل ${nextAnalysis.counts.total} محرفاً (${nextAnalysis.counts.newCount} جديد، ${nextAnalysis.counts.modifiedCount} معدّل).`
              : `Analyzed ${nextAnalysis.counts.total} glyphs (${nextAnalysis.counts.newCount} new, ${nextAnalysis.counts.modifiedCount} modified).`,
          );
        }
      } catch (err) {
        onNotify(
          'error',
          isArabic
            ? `تعذر قراءة الملفات: ${err instanceof Error ? err.message : 'خطأ غير متوقع'}`
            : `Failed to read import bundle: ${err instanceof Error ? err.message : 'Unexpected error'}`,
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [isArabic, onNotify, project],
  );

  const handleToggleSelectId = useCallback((glyphId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(glyphId)) next.delete(glyphId);
      else next.add(glyphId);
      return next;
    });
  }, []);

  const handleSelectPreset = useCallback(
    (preset: 'changed' | 'all' | 'none') => {
      if (!analysis) return;
      if (preset === 'none') {
        setSelectedIds(new Set());
        return;
      }
      if (preset === 'all') {
        setSelectedIds(new Set(analysis.items.map((it) => it.glyphId)));
        return;
      }
      setSelectedIds(
        new Set(
          analysis.items
            .filter((it) => it.status === 'new' || it.status === 'modified')
            .map((it) => it.glyphId),
        ),
      );
    },
    [analysis],
  );

  const handleApplySync = useCallback(() => {
    if (!analysis || selectedIds.size === 0) return;
    const result = applyBridgeSyncToProject(project, analysis, {
      ...applyOptions,
      selectedGlyphIds: Array.from(selectedIds),
    });
    onApplySyncedProject(result.nextProject, result.summary);
    setAnalysis(null);
    setSelectedIds(new Set());
    setApplyOptions((prev) => ({ ...prev, regenerateRootKeys: [] }));
  }, [analysis, applyOptions, onApplySyncedProject, project, selectedIds]);

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className="h-full min-h-0 flex flex-col bg-surface-canvas overflow-hidden"
    >
      {/* Compact Workspace Sub-Header with Mode Switcher */}
      <div className="shrink-0 h-12 px-4 sm:px-5 bg-surface-base border-b border-white/[0.06] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <PlugsConnected size={17} weight="duotone" className="text-accent-primary shrink-0" />
          <div className="min-w-0">
            <h1 className="text-[13.5px] font-semibold text-ink-bright truncate">
              {isArabic
                ? 'جسر Adobe Illustrator وبرامج الفيكتور'
                : 'Adobe Illustrator & Vector Bridge'}
            </h1>
          </div>
          <span
            dir="ltr"
            className="hidden md:inline-block text-[11px] font-mono text-ink-muted border-s border-white/[0.08] ps-2.5"
          >
            maharif-bridge/v1
          </span>
        </div>

        {/* Recessed Segmented Control: Blueprint & Export vs. Receive & Sync */}
        <div
          className="inline-flex items-center p-0.5 rounded-none bg-surface-input border border-white/[0.07] shrink-0"
          role="tablist"
          aria-label={isArabic ? 'وضع جسر Illustrator' : 'Illustrator bridge mode'}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'export'}
            data-testid="bridge-mode-export"
            onClick={() => setMode('export')}
            className={`h-7 px-3 rounded-none text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'export'
                ? 'bg-surface-elevated text-ink-bright'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            <Export size={13} weight="bold" />
            <span>{isArabic ? 'تجهيز وتصدير الكراسة' : 'Blueprint & Export'}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'receive'}
            data-testid="bridge-mode-receive"
            onClick={() => setMode('receive')}
            className={`h-7 px-3 rounded-none text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'receive'
                ? 'bg-surface-elevated text-ink-bright'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            <ArrowsClockwise size={13} weight="bold" />
            <span>{isArabic ? 'استقبال ومزامنة' : 'Receive & Sync'}</span>
          </button>
        </div>
      </div>

      {/* 3-Stage 1:1 Artboard Sync Ribbon */}
      <BridgeSyncStepperBar
        mode={mode}
        format={format}
        metrics={project.metrics}
        selectedGlyphCount={selectedGlyphs.length}
        pendingSyncCount={selectedIds.size}
        onSelectMode={setMode}
      />

      {/* 3-Pane Responsive Bridge Studio Layout */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {mode === 'export' && (
          <BridgeConfigSidebar
            project={project}
            format={format}
            onFormatChange={setFormat}
            options={options}
            onOptionsChange={handleOptionsPatch}
            scopeCounts={scopeCounts}
            onOpenCustomPicker={() => setCustomPickerOpen(true)}
          />
        )}

        {mode === 'export' ? (
          <BridgeBlueprintPreview
            project={project}
            glyphs={selectedGlyphs}
            format={format}
            options={options}
            onDownload={handleDownload}
            isGenerating={isGenerating}
          />
        ) : (
          <BridgeSyncWorkbench
            project={project}
            analysis={analysis}
            selectedIds={selectedIds}
            onToggleSelectId={handleToggleSelectId}
            onSelectPreset={handleSelectPreset}
            applyOptions={applyOptions}
            onApplyOptionsChange={(patch) =>
              setApplyOptions((prev) => ({ ...prev, ...patch }))
            }
            onFilesSelected={handleFilesSelected}
            onClearAnalysis={() => {
              setAnalysis(null);
              setSelectedIds(new Set());
              setApplyOptions((prev) => ({ ...prev, regenerateRootKeys: [] }));
            }}
            onApplySync={handleApplySync}
            isAnalyzing={isAnalyzing}
          />
        )}

        <BridgeGuideInspector
          project={project}
          format={format}
          onOpenSnapshots={onOpenSnapshots}
        />
      </div>

      <BridgeCustomGlyphPicker
        open={customPickerOpen}
        project={project}
        masterId={options.masterId}
        selectedGlyphIds={options.customGlyphIds ?? []}
        onChangeSelectedIds={(nextIds) =>
          handleOptionsPatch({ scope: 'custom', customGlyphIds: nextIds })
        }
        onClose={() => setCustomPickerOpen(false)}
      />
    </div>
  );
};
