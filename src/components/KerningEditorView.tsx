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
import type { FontProject, GlyphDefinition, KerningClass, KerningPair } from '../domain/types';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioTooltip } from './StudioTooltip';
import { KerningClassesBuilder } from './kerning/KerningClassesBuilder';
import { KerningContextStrip } from './kerning/KerningContextStrip';
import { KerningPairsList } from './kerning/KerningPairsList';
import { KerningStageCanvas } from './kerning/KerningStageCanvas';
import { SplitPaneContainer } from './ui/SplitPaneContainer';

interface KerningEditorViewProps {
  project: FontProject;
  onUpdateKerningPairs: (pairs: KerningPair[], immediate?: boolean) => void;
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
  const [rightPanelTab, setRightPanelTab] = useState<'pairs' | 'classes'>('pairs');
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
    const onMove = (e: MouseEvent) => {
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
      setDragState(null);
      if (active) {
        onUpdateKerningPairs(
          upsertKerningPair(pairsRef.current, rightName, leftName, active.currentValue),
          true,
        );
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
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

  const startVisualKernDrag = (
    e: React.MouseEvent,
    source: 'left' | 'right' | 'bridge',
  ) => {
    e.preventDefault();
    const svg = stageSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const fontUnitsPerPx = rect.width > 0 ? stageGeometry.viewWidth / rect.width : 1;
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

  const sidebarContent = (
    <aside
      className="h-full bg-[#242830] flex flex-col min-h-0 overflow-hidden"
    >
      <div className="p-1.5 border-b border-[#3A3E47] grid grid-cols-2 gap-1 bg-[#1B1E24] shrink-0">
        <button
          type="button"
          onClick={() => setRightPanelTab('pairs')}
          className={`py-1 text-xs rounded-none cursor-pointer ${
            rightPanelTab === 'pairs' ? 'studio-btn-active' : 'studio-btn'
          }`}
        >
          {tr('Pairs', 'الأزواج')} ({pairs.length})
        </button>
        <button
          type="button"
          onClick={() => setRightPanelTab('classes')}
          className={`py-1 text-xs rounded-none cursor-pointer ${
            rightPanelTab === 'classes' ? 'studio-btn-active' : 'studio-btn'
          }`}
        >
          {tr('Classes & FEA', 'الفئات وFEA')} ({classes.length})
        </button>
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
      onStartDragLeftGlyph={(e) => startVisualKernDrag(e, 'left')}
      onStartDragRightGlyph={(e) => startVisualKernDrag(e, 'right')}
      onStartDragBridge={(e) => startVisualKernDrag(e, 'bridge')}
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
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#1B1E24]">
      <div className="px-4 py-1.5 border-b border-[#3A3E47] bg-[#242830] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="sr-only">
            {tr('Kerning', 'التقارب')}
          </h1>
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#8E95A2]">
            {tr('Pair Templates', 'قوالب الأزواج')}
          </span>
          <span className="hidden md:inline text-[11px] font-mono tabular-nums text-[#8E95A2]">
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
                  className={`px-2 py-0.5 text-xs rounded-none border transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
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
                        isSelected ? 'text-[#0E1706] font-bold' : 'text-[#8CC63F]'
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
            className="studio-btn-primary ms-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs rounded-none cursor-pointer whitespace-nowrap"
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
          <div className="border-t border-[#3A3E47]">{sidebarContent}</div>
        </div>
      )}
    </div>
  );
}
