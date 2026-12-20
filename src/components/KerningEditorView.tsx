import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye } from '@phosphor-icons/react';
import { shapeArabicTextForPreview } from '../domain/arabicShapingEngine';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../domain/componentResolver';
import { fontYToSvgY } from '../domain/fontUnits';
import {
  buildKerningFeaturesSnippet,
  findKerningPair,
  normalizeKerningValue,
  removeKerningClass,
  removeKerningPair,
  resolveArabicTemplates,
  resolvePairKerning,
  upsertKerningClass,
  upsertKerningPair,
} from '../domain/kerningEngine';
import {
  selectAdjacentKerningPair,
  type KerningPairTarget,
} from '../domain/kerningStageEngine';
import {
  scanArabicKerningPairs,
  type KerningAuditFinding,
} from '../domain/opticalSpacingAssist';
import type { FontProject, GlyphDefinition, KerningClass, KerningPair } from '../domain/types';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioTooltip } from './StudioTooltip';
import { KerningClassesBuilder } from './kerning/KerningClassesBuilder';
import { KerningCollisionScanner } from './kerning/KerningCollisionScanner';
import { KerningContextStrip } from './kerning/KerningContextStrip';
import { KerningPairsList } from './kerning/KerningPairsList';
import { KerningPresetsPanel } from './kerning/KerningPresetsPanel';
import { KerningStageCanvas } from './kerning/KerningStageCanvas';
import { SplitPaneContainer } from './ui/SplitPaneContainer';

interface KerningEditorViewProps {
  project: FontProject;
  onUpdateKerningPairs: (
    pairs: KerningPair[],
    immediate?: boolean,
    batchOptions?: { snapshotLabel?: string; toastMessage?: string },
  ) => void;
  onUpdateKerningClasses: (classes: KerningClass[], immediate?: boolean) => void;
  onOpenGlyph: (glyphId: string) => void;
  onOpenPreview: () => void;
}

export function KerningEditorView({
  project,
  onUpdateKerningPairs,
  onUpdateKerningClasses,
  onOpenGlyph,
  onOpenPreview,
}: KerningEditorViewProps) {
  const { locale, tr } = useUiLocale();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');
  const pairs = project.kerningPairs ?? [];
  const classes = project.kerningClasses ?? [];
  const templates = useMemo(() => resolveArabicTemplates(project), [project]);

  const defaultRight =
    templates[1]?.rightGlyph.productionName ??
    templates[0]?.rightGlyph.productionName ??
    project.glyphs[0]?.productionName ??
    'alef';
  const defaultLeft =
    templates[1]?.leftGlyph.productionName ??
    templates[0]?.leftGlyph.productionName ??
    project.glyphs[1]?.productionName ??
    'beh';

  const [rightName, setRightName] = useState<string>(defaultRight);
  const [leftName, setLeftName] = useState<string>(defaultLeft);
  const [contextWord, setContextWord] = useState<string>('دار');
  const [rightPanelTab, setRightPanelTab] = useState<'pairs' | 'presets' | 'scanner' | 'classes'>('pairs');
  const [scannerTargetGap, setScannerTargetGap] = useState<number>(60);
  const [pairsSearch, setPairsSearch] = useState('');
  const [copiedFea, setCopiedFea] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassMembers, setNewClassMembers] = useState('');

  const stageSvgRef = useRef<SVGSVGElement | null>(null);
  const [dragState, setDragState] = useState<{
    startClientX: number;
    startValue: number;
    currentValue: number;
    fontUnitsPerPx: number;
    directionSign: 1 | -1;
    source: 'left' | 'right' | 'bridge';
  } | null>(null);
  const dragStateRef = useRef(dragState);
  dragStateRef.current = dragState;
  const pairsRef = useRef(pairs);
  pairsRef.current = pairs;

  const byName = useMemo(
    () => new Map(project.glyphs.map((g) => [g.productionName, g])),
    [project.glyphs],
  );
  const classByName = useMemo(
    () => new Map(classes.map((c) => [c.name, c])),
    [classes],
  );

  useEffect(() => {
    if (!byName.has(rightName) && !classByName.has(rightName)) {
      setRightName(defaultRight);
    }
    if (!byName.has(leftName) && !classByName.has(leftName)) {
      setLeftName(defaultLeft);
    }
  }, [byName, classByName, defaultLeft, defaultRight, leftName, project.id, rightName]);

  const resolveSampleGlyph = (targetName: string): GlyphDefinition | null => {
    const direct = byName.get(targetName);
    if (direct) return direct;
    const cls = classByName.get(targetName);
    if (cls && cls.members.length > 0) {
      return byName.get(cls.members[0]) ?? null;
    }
    return null;
  };

  const rightGlyph = resolveSampleGlyph(rightName);
  const leftGlyph = resolveSampleGlyph(leftName);

  const exactPair = useMemo(
    () => findKerningPair(pairs, rightName, leftName),
    [leftName, pairs, rightName],
  );

  const effectiveKern = useMemo(() => {
    if (dragState) return dragState.currentValue;
    if (exactPair) return exactPair.value;
    if (!rightName.startsWith('@') && !leftName.startsWith('@')) {
      return resolvePairKerning(rightName, leftName, pairs, classes);
    }
    return 0;
  }, [classes, dragState, exactPair, leftName, pairs, rightName]);

  const [draftValueText, setDraftValueText] = useState<string>(String(effectiveKern));

  useEffect(() => {
    setDraftValueText(String(effectiveKern));
  }, [effectiveKern, rightName, leftName]);

  const commitKernValue = (nextVal: number, immediate = true) => {
    const clean = normalizeKerningValue(nextVal);
    onUpdateKerningPairs(upsertKerningPair(pairs, rightName, leftName, clean), immediate);
  };

  const isDragging = dragState !== null;

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent | PointerEvent) => {
      const active = dragStateRef.current;
      if (!active) return;
      const dxPx = e.clientX - active.startClientX;
      const sensitivity = e.altKey ? 0.25 : 1;
      const deltaFont = dxPx * active.fontUnitsPerPx * sensitivity * active.directionSign;
      let rawNext = active.startValue + deltaFont;
      if (e.shiftKey) {
        rawNext = Math.round(rawNext / 10) * 10;
      } else {
        rawNext = Math.round(rawNext);
      }
      const nextValue = normalizeKerningValue(rawNext);
      setDragState((prev) => (prev ? { ...prev, currentValue: nextValue } : null));
    };
    const onUp = () => {
      const active = dragStateRef.current;
      if (!active) return;
      dragStateRef.current = null;
      setDragState(null);
      onUpdateKerningPairs(
        upsertKerningPair(pairsRef.current, rightName, leftName, active.currentValue),
        true,
      );
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDragging, leftName, onUpdateKerningPairs, rightName]);

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const importedGlyphs = useMemo(
    () => project.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById)),
    [glyphsById, project.glyphs],
  );
  const emptyGlyphs = useMemo(
    () => project.glyphs.filter((g) => !glyphHasResolvedArtwork(g, glyphsById)),
    [glyphsById, project.glyphs],
  );

  const m = project.metrics;
  const rightAw = rightGlyph?.metrics.advanceWidth ?? m.defaultAdvanceWidth;
  const leftAw = leftGlyph?.metrics.advanceWidth ?? m.defaultAdvanceWidth;

  const stageGeometry = useMemo(() => {
    const padX = Math.max(200, Math.round(m.unitsPerEm * 0.22));
    const topFontY = Math.max(m.ascender, m.topMarkZoneTop) + m.unitsPerEm * 0.14;
    const bottomFontY = Math.min(m.descender, m.bottomMarkZoneBottom) - m.unitsPerEm * 0.14;
    const viewHeight = Math.max(400, topFontY - bottomFontY);
    const pairSpan = Math.max(m.unitsPerEm * 1.1, leftAw + rightAw + Math.abs(effectiveKern));
    const centerOriginX = Math.round(pairSpan / 2) + Math.round((rightAw - leftAw) / 2);
    const rightOriginX = centerOriginX;
    const leftOriginX = rightOriginX - effectiveKern - leftAw;
    const minContentX = Math.min(leftOriginX, rightOriginX, 0);
    const maxContentX = Math.max(leftOriginX + leftAw, rightOriginX + rightAw, pairSpan);
    return {
      viewMinX: minContentX - padX,
      viewWidth: maxContentX - minContentX + padX * 2,
      viewHeight,
      topFontY,
      rightOriginX,
      leftOriginX,
      baselineSvgY: fontYToSvgY(m.baseline, topFontY),
      ascenderSvgY: fontYToSvgY(m.ascender, topFontY),
      bodySvgY: fontYToSvgY(m.arabicBodyHeight, topFontY),
      descenderSvgY: fontYToSvgY(m.descender, topFontY),
    };
  }, [effectiveKern, leftAw, m, rightAw]);

  const previewProject = useMemo(() => {
    if (!dragState) return project;
    return {
      ...project,
      kerningPairs: upsertKerningPair(pairs, rightName, leftName, dragState.currentValue),
    };
  }, [dragState, leftName, pairs, project, rightName]);

  const contextShaped = useMemo(
    () => shapeArabicTextForPreview(contextWord || ' ', previewProject),
    [contextWord, previewProject],
  );

  const contextSvgGeometry = useMemo(() => {
    const padX = Math.max(120, Math.round(m.unitsPerEm * 0.12));
    const topFontY = Math.max(m.ascender, m.topMarkZoneTop) + m.unitsPerEm * 0.1;
    const bottomFontY = Math.min(m.descender, m.bottomMarkZoneBottom) - m.unitsPerEm * 0.1;
    const viewHeight = Math.max(300, topFontY - bottomFontY);
    const contentW = Math.max(m.unitsPerEm * 2, contextShaped.totalAdvanceWidth);
    return {
      minX: -padX,
      viewWidth: contentW + padX * 2,
      viewHeight,
      topFontY,
      lineStartX: Math.max(0, (contentW - contextShaped.totalAdvanceWidth) / 2),
      baselineSvgY: fontYToSvgY(m.baseline, topFontY),
      bodySvgY: fontYToSvgY(m.arabicBodyHeight, topFontY),
    };
  }, [contextShaped.totalAdvanceWidth, m]);

  const filteredPairs = useMemo(() => {
    const q = pairsSearch.trim().toLowerCase();
    if (!q) return pairs;
    return pairs.filter(
      (p) =>
        p.rightGlyph.toLowerCase().includes(q) ||
        p.leftGlyph.toLowerCase().includes(q) ||
        String(p.value).includes(q),
    );
  }, [pairs, pairsSearch]);

  const feaSnippet = useMemo(
    () => buildKerningFeaturesSnippet(pairs, classes),
    [classes, pairs],
  );

  const handleCreateClass = () => {
    const members = newClassMembers
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!newClassName.trim() || members.length === 0) return;
    onUpdateKerningClasses(upsertKerningClass(classes, newClassName, members), true);
    setNewClassName('');
    setNewClassMembers('');
  };

  const handleCopyFea = async () => {
    try {
      await navigator.clipboard.writeText(feaSnippet);
      setCopiedFea(true);
      setTimeout(() => setCopiedFea(false), 1800);
    } catch {
      // Clipboard optional in restricted environments
    }
  };

  const pairNavSequence = useMemo<KerningPairTarget[]>(() => {
    const templateContextMap = new Map<string, string>();
    for (const t of templates) {
      templateContextMap.set(
        `${t.rightGlyph.productionName}::${t.leftGlyph.productionName}`,
        t.template.contextWord,
      );
    }

    if (pairsSearch.trim().length > 0 && filteredPairs.length > 0) {
      return filteredPairs.map((p) => ({
        rightName: p.rightGlyph,
        leftName: p.leftGlyph,
        contextWord: templateContextMap.get(`${p.rightGlyph}::${p.leftGlyph}`),
      }));
    }

    const seen = new Set<string>();
    const combined: KerningPairTarget[] = [];

    for (const p of filteredPairs) {
      const key = `${p.rightGlyph}::${p.leftGlyph}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({
        rightName: p.rightGlyph,
        leftName: p.leftGlyph,
        contextWord: templateContextMap.get(key),
      });
    }

    for (const t of templates) {
      const key = `${t.rightGlyph.productionName}::${t.leftGlyph.productionName}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({
        rightName: t.rightGlyph.productionName,
        leftName: t.leftGlyph.productionName,
        contextWord: t.template.contextWord,
      });
    }

    return combined;
  }, [filteredPairs, pairsSearch, templates]);

  const handleStepPair = (direction: 1 | -1) => {
    const next = selectAdjacentKerningPair(pairNavSequence, rightName, leftName, direction);
    if (!next) return;
    setRightName(next.rightName);
    setLeftName(next.leftName);
    if (next.contextWord) {
      setContextWord(next.contextWord);
    } else {
      const rg = resolveSampleGlyph(next.rightName);
      const lg = resolveSampleGlyph(next.leftName);
      if (rg && lg) {
        setContextWord(`${rg.baseChar}${lg.baseChar}`);
      }
    }
  };

  const startVisualKernDrag = (
    e: React.MouseEvent,
    source: 'left' | 'right' | 'bridge',
    fontUnitsPerPxOverride?: number,
  ) => {
    e.preventDefault();
    const svg = stageSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const fontUnitsPerPx =
      fontUnitsPerPxOverride && Number.isFinite(fontUnitsPerPxOverride) && fontUnitsPerPxOverride > 0
        ? fontUnitsPerPxOverride
        : rect.width > 0
          ? stageGeometry.viewWidth / rect.width
          : 1;
    // Left glyph & seam handle: dragging right reduces gap (negative kern) -> -1
    // Right glyph: dragging left reduces gap (negative kern) -> +1
    const directionSign: 1 | -1 = source === 'right' ? 1 : -1;
    setDragState({
      startClientX: e.clientX,
      startValue: effectiveKern,
      currentValue: effectiveKern,
      fontUnitsPerPx,
      directionSign,
      source,
    });
  };

  const scanResult = useMemo(
    () =>
      scanArabicKerningPairs(project, {
        targetGapUnits: scannerTargetGap,
        looseExcessThreshold: 80,
      }),
    [project, scannerTargetGap],
  );

  const handlePreviewScanFinding = (finding: KerningAuditFinding) => {
    setRightName(finding.rightName);
    setLeftName(finding.leftName);
    setContextWord(finding.contextWord);
  };

  const handleApplyScanFinding = (finding: KerningAuditFinding) => {
    setRightName(finding.rightName);
    setLeftName(finding.leftName);
    setContextWord(finding.contextWord);
    onUpdateKerningPairs(
      upsertKerningPair(pairs, finding.rightName, finding.leftName, finding.suggestedKern),
      true,
    );
  };

  const handleApplyAllScanFindings = (findings: KerningAuditFinding[]) => {
    if (findings.length === 0) return;
    let nextPairs = pairs;
    for (const finding of findings) {
      nextPairs = upsertKerningPair(
        nextPairs,
        finding.rightName,
        finding.leftName,
        finding.suggestedKern,
      );
    }
    onUpdateKerningPairs(nextPairs, true, {
      snapshotLabel: tr(
        `Auto before kerning scanner apply (${findings.length} pairs)`,
        `نسخة تلقائية قبل تطبيق مقترحات التقارب (${findings.length} زوج)`,
      ),
      toastMessage: tr(
        `Applied ${findings.length} suggested kerning pair${findings.length === 1 ? '' : 's'} (safety snapshot saved).`,
        `تم تطبيق ${findings.length} مقترح تقارب تلقائياً مع حفظ نسخة احتياطية.`,
      ),
    });
  };

  const sidebarContent = (
    <aside
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="h-full bg-surface-well flex flex-col min-h-0 overflow-hidden"
    >
      <div className="p-2 border-b border-white/[0.07] bg-surface-base shrink-0">
        <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-none bg-surface-input border border-white/[0.07]">
          <button
            type="button"
            data-testid="kern-sidebar-tab-pairs"
            onClick={() => setRightPanelTab('pairs')}
            className={`py-1 px-1 text-[10.5px] rounded-none transition-colors cursor-pointer whitespace-nowrap truncate ${
              rightPanelTab === 'pairs'
                ? 'bg-surface-elevated text-ink-bright font-semibold shadow-sm'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            {tr('Pairs', 'الأزواج')} ({pairs.length})
          </button>
          <button
            type="button"
            data-testid="kern-sidebar-tab-presets"
            onClick={() => setRightPanelTab('presets')}
            className={`py-1 px-1 text-[10.5px] rounded-none transition-colors cursor-pointer whitespace-nowrap truncate ${
              rightPanelTab === 'presets'
                ? 'bg-surface-elevated text-ink-bright font-semibold shadow-sm'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            {tr('Presets', 'المجموعات')}
          </button>
          <button
            type="button"
            data-testid="kern-sidebar-tab-scanner"
            onClick={() => setRightPanelTab('scanner')}
            className={`py-1 px-1 text-[10.5px] rounded-none transition-colors cursor-pointer whitespace-nowrap truncate ${
              rightPanelTab === 'scanner'
                ? 'bg-surface-elevated text-ink-bright font-semibold shadow-sm'
                : scanResult.collisionCount > 0
                  ? 'text-status-danger-soft hover:bg-status-danger/10'
                  : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            {tr('Scan', 'الماسح')} ({scanResult.findings.length})
          </button>
          <button
            type="button"
            data-testid="kern-sidebar-tab-classes"
            onClick={() => setRightPanelTab('classes')}
            className={`py-1 px-1 text-[10.5px] rounded-none transition-colors cursor-pointer whitespace-nowrap truncate ${
              rightPanelTab === 'classes'
                ? 'bg-surface-elevated text-ink-bright font-semibold shadow-sm'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            {tr('Classes', 'الفئات')} ({classes.length})
          </button>
        </div>
      </div>

      {rightPanelTab === 'pairs' ? (
        <KerningPairsList
          totalPairsCount={pairs.length}
          filteredPairs={filteredPairs}
          pairsSearch={pairsSearch}
          rightName={rightName}
          leftName={leftName}
          resolveSampleGlyph={resolveSampleGlyph}
          onPairsSearchChange={setPairsSearch}
          onSelectPair={(pair) => {
            setRightName(pair.rightGlyph);
            setLeftName(pair.leftGlyph);
            const rg = resolveSampleGlyph(pair.rightGlyph);
            const lg = resolveSampleGlyph(pair.leftGlyph);
            if (rg && lg) {
              setContextWord(`${rg.baseChar}${lg.baseChar}`);
            }
          }}
          onRemovePair={(pairId) =>
            onUpdateKerningPairs(removeKerningPair(pairs, pairId), true)
          }
        />
      ) : rightPanelTab === 'presets' ? (
        <KerningPresetsPanel
          project={project}
          pairs={pairs}
          activeRightName={rightName}
          activeLeftName={leftName}
          onPreviewPair={(r, l, ctx) => {
            setRightName(r);
            setLeftName(l);
            setContextWord(ctx);
          }}
          onApplyPairs={(nextPairs, summary) => {
            onUpdateKerningPairs(nextPairs, true, {
              snapshotLabel: tr(
                `Auto before kerning preset pack: ${summary.labelEn} (+${summary.added})`,
                `نسخة تلقائية قبل تطبيق مجموعة التقارب: ${summary.labelAr} (+${summary.added})`,
              ),
              toastMessage: tr(
                `Applied ${summary.added} pair(s) from "${summary.labelEn}".`,
                `تم تطبيق ${summary.added} زوج تقارب من مجموعة «${summary.labelAr}».`,
              ),
            });
          }}
        />
      ) : rightPanelTab === 'scanner' ? (
        <KerningCollisionScanner
          scanResult={scanResult}
          targetGapUnits={scannerTargetGap}
          activeRightName={rightName}
          activeLeftName={leftName}
          onChangeTargetGap={setScannerTargetGap}
          onPreviewFinding={handlePreviewScanFinding}
          onApplyFinding={handleApplyScanFinding}
          onApplyAllFindings={handleApplyAllScanFindings}
        />
      ) : (
        <KerningClassesBuilder
          classes={classes}
          newClassName={newClassName}
          newClassMembers={newClassMembers}
          feaSnippet={feaSnippet}
          copiedFea={copiedFea}
          onClassNameChange={setNewClassName}
          onClassMembersChange={setNewClassMembers}
          onCreateClass={handleCreateClass}
          onRemoveClass={(id) =>
            onUpdateKerningClasses(removeKerningClass(classes, id), true)
          }
          onCopyFea={() => void handleCopyFea()}
        />
      )}
    </aside>
  );

  const stageCanvas = (
    <KerningStageCanvas
      project={project}
      classes={classes}
      importedGlyphs={importedGlyphs}
      emptyGlyphs={emptyGlyphs}
      rightName={rightName}
      leftName={leftName}
      rightGlyph={rightGlyph}
      leftGlyph={leftGlyph}
      rightAw={rightAw}
      leftAw={leftAw}
      exactPair={exactPair ?? null}
      effectiveKern={effectiveKern}
      isDragging={isDragging}
      dragDelta={dragState ? dragState.currentValue - dragState.startValue : 0}
      dragSource={dragState?.source ?? null}
      draftValueText={draftValueText}
      contextWord={contextWord}
      stageSvgRef={stageSvgRef}
      stageGeometry={stageGeometry}
      contextShaped={contextShaped}
      contextSvgGeometry={contextSvgGeometry}
      hideContextStrip={isDesktopXl}
      onSelectLeftName={(nextLeft) => {
        setLeftName(nextLeft);
        const lg = resolveSampleGlyph(nextLeft);
        if (rightGlyph && lg) {
          setContextWord(`${rightGlyph.baseChar}${lg.baseChar}`);
        }
      }}
      onSelectRightName={(nextRight) => {
        setRightName(nextRight);
        const rg = resolveSampleGlyph(nextRight);
        if (rg && leftGlyph) {
          setContextWord(`${rg.baseChar}${leftGlyph.baseChar}`);
        }
      }}
      onSwapPair={() => {
        const prevRight = rightName;
        const prevLeft = leftName;
        setRightName(prevLeft);
        setLeftName(prevRight);
      }}
      onSetDraftValueText={setDraftValueText}
      onCommitKernValue={commitKernValue}
      onRemovePair={(pairId) => onUpdateKerningPairs(removeKerningPair(pairs, pairId), true)}
      onSetContextWord={setContextWord}
      onStartDragLeftGlyph={(e, fupp) => startVisualKernDrag(e, 'left', fupp)}
      onStartDragRightGlyph={(e, fupp) => startVisualKernDrag(e, 'right', fupp)}
      onStartDragBridge={(e, fupp) => startVisualKernDrag(e, 'bridge', fupp)}
      onStepPair={handleStepPair}
      onOpenGlyph={onOpenGlyph}
    />
  );

  const stageWithSplitContext = isDesktopXl ? (
    <SplitPaneContainer
      storageKey="maharif-split-kerning-context"
      testId="split-kerning-context"
      direction="vertical"
      primarySide="end"
      defaultPrimarySize={128}
      minPrimarySize={84}
      maxPrimarySize={240}
      collapsible
      secondary={stageCanvas}
      primary={
        <KerningContextStrip
          metrics={m}
          glyphsById={glyphsById}
          rightName={rightName}
          leftName={leftName}
          contextWord={contextWord}
          contextShaped={contextShaped}
          contextSvgGeometry={contextSvgGeometry}
          onSetContextWord={setContextWord}
        />
      }
    />
  ) : (
    stageCanvas
  );

  return (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="flex-1 min-h-0 flex flex-col overflow-hidden bg-surface-base">
      <div className="px-4 py-2 border-b border-white/[0.07] bg-surface-well flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="sr-only">
            {tr('Kerning', 'التقارب')}
          </h1>
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
            {tr('Pair Templates', 'قوالب الأزواج')}
          </span>
          <span className="hidden md:inline text-[11px] font-mono tabular-nums text-ink-subtle">
            · {pairs.length} {tr('pairs', 'زوج')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {templates.map((tpl) => {
            const isSelected =
              rightName === tpl.rightGlyph.productionName &&
              leftName === tpl.leftGlyph.productionName;
            return (
              <StudioTooltip key={tpl.template.id} label={tpl.template.note} side="bottom">
                <button
                  type="button"
                  data-testid={`kern-template-${tpl.template.id}`}
                  onClick={() => {
                    setRightName(tpl.rightGlyph.productionName);
                    setLeftName(tpl.leftGlyph.productionName);
                    setContextWord(tpl.template.contextWord);
                  }}
                  className={`px-2.5 py-1 text-xs rounded-none border transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    isSelected ? 'studio-btn-active' : 'studio-btn'
                  }`}
                >
                  <span dir="rtl" className="font-arabic-specimen text-sm leading-none">
                    {tpl.template.labelArabic}
                  </span>
                  {tpl.currentValue !== null && tpl.currentValue !== 0 && (
                    <span
                      dir="ltr"
                      className={`text-[10px] font-mono tabular-nums ${
                        isSelected ? 'text-accent-soft font-semibold' : 'text-accent-primary'
                      }`}
                    >
                      {tpl.currentValue > 0 ? `+${tpl.currentValue}` : tpl.currentValue}
                    </span>
                  )}
                </button>
              </StudioTooltip>
            );
          })}

          <button
            type="button"
            data-testid="kerning-open-preview"
            onClick={onOpenPreview}
            className="studio-btn-primary ms-1 inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-none cursor-pointer whitespace-nowrap"
          >
            <Eye weight="fill" className="w-3.5 h-3.5" />
            <span>{tr('Preview', 'معاينة')}</span>
          </button>
        </div>
      </div>

      {isDesktopXl ? (
        <SplitPaneContainer
          storageKey="maharif-kerning-inspector-width"
          testId="split-kerning-sidebar"
          defaultPrimarySize={320}
          minPrimarySize={260}
          maxPrimarySize={460}
          primarySide="end"
          collapsible
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          secondary={stageWithSplitContext}
          primary={sidebarContent}
        />
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
          {stageWithSplitContext}
          <div className="border-t border-white/[0.07]">{sidebarContent}</div>
        </div>
      )}
    </div>
  );
}
