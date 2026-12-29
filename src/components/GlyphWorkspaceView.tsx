import { useEffect, useMemo, useState } from 'react';
import { PenNib, SquaresFour } from '@phosphor-icons/react';
import {
  extractSvgFromClipboardText,
  parseClipboardSvgForGlyph,
} from '../domain/bridge/clipboardSvgParser';
import { isTypingTarget } from '../domain/domUtils';
import { getPrimaryContextWordForGlyph } from '../domain/workspace/liveContextWords';
import { shouldToggleFocusModeOnTab } from '../domain/workspaceContextModel';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useUiLocale } from '../i18n/uiLocale';
import { useStudioStatus } from '../state/StudioStatusContext';
import { SplitPaneContainer } from './ui/SplitPaneContainer';
import { useWorkspaceInteraction } from './workspace/useWorkspaceInteraction';
import { WorkspaceCanvas } from './workspace/WorkspaceCanvas';
import { WorkspaceFocusHud } from './workspace/WorkspaceFocusHud';
import { WorkspaceInspector } from './workspace/WorkspaceInspector';
import { WorkspaceLiveWordStrip } from './workspace/WorkspaceLiveWordStrip';
import { WorkspaceTopRulerRow, WorkspaceVerticalRuler } from './workspace/WorkspaceRulers';
import { WorkspaceToolDock } from './workspace/WorkspaceToolDock';
import { WorkspaceToolRail } from './workspace/WorkspaceToolRail';
import {
  MasterSwitcherStrip,
  useActiveMasterPreview,
} from './workspace/MasterSwitcherStrip';
import type { GlyphWorkspaceViewProps } from './workspace/workspaceTypes';

export function GlyphWorkspaceView(props: GlyphWorkspaceViewProps) {
  const { locale, tr } = useUiLocale();
  const {
    project,
    onUpdateGlyph,
    onUpdateSnapPreferences,
    onOpenImportModal,
    onRemoveArtwork,
    onSetGlyphStatus,
    onGoToInventory,
    hasOpenTabs = true,
    onReopenGlyph,
    onSelectVariableMaster,
    onSyncVariableMasters,
    onNotify,
  } = props;

  const isDesktopLg = useMediaQuery('(min-width: 1024px)');
  const [inspectorDrawerOpen, setInspectorDrawerOpen] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [liveWordCollapsed, setLiveWordCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('maharif-workspace-liveword-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const handleLiveWordCollapsedChange = (next: boolean) => {
    setLiveWordCollapsed(next);
    try {
      window.localStorage.setItem('maharif-workspace-liveword-collapsed', next ? '1' : '0');
    } catch {
      // ignore storage errors in restricted environments
    }
  };
  const [liveWordMode, setLiveWordMode] = useState<'auto' | 'custom'>('auto');
  const [liveWordCustomText, setLiveWordCustomText] = useState('');
  const [showMasterOverlay, setShowMasterOverlay] = useState(true);
  const activeGlyphForWord = props.selectedGlyph ?? project.glyphs[0] ?? null;
  const effectiveLiveWordText = useMemo(() => {
    if (liveWordMode === 'custom') return liveWordCustomText;
    return activeGlyphForWord ? getPrimaryContextWordForGlyph(activeGlyphForWord, project) : '';
  }, [activeGlyphForWord, liveWordCustomText, liveWordMode, project]);
  const ws = useWorkspaceInteraction(props, effectiveLiveWordText);
  const { setWorkspaceStatus, clearWorkspaceStatus } = useStudioStatus();
  const { overlay: activeMasterOverlay } = useActiveMasterPreview(
    project,
    ws.glyph,
    showMasterOverlay,
  );

  // Desktop focus shortcuts: Ctrl/Cmd+\ toggles docked inspector; Tab toggles true Focus / Zen Mode
  // (in Nodes mode with an editable outline, Tab/Shift+Tab remains reserved for cycling vector nodes)
  const hasOutlineAsset = Boolean(ws.glyph?.asset);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target);
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '\\' || e.code === 'Backslash')) {
        e.preventDefault();
        setFocusMode((wasFocused) => {
          if (wasFocused) {
            setInspectorCollapsed(false);
            return false;
          }
          setInspectorCollapsed((prev) => !prev);
          return false;
        });
        return;
      }
      if (
        shouldToggleFocusModeOnTab({
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          shiftKey: e.shiftKey,
          isTyping: typing,
          effectiveTool: ws.effectiveTool,
          hasOutlineAsset,
        })
      ) {
        e.preventDefault();
        setFocusMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasOutlineAsset, ws.effectiveTool]);

  // B5: Instant Clipboard SVG Paste (Ctrl+V / Cmd+V) directly from Adobe Illustrator or Figma
  const activeGlyphForPaste = ws.glyph;
  useEffect(() => {
    if (!activeGlyphForPaste || !hasOpenTabs) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const dt = e.clipboardData;
      if (!dt) return;
      const rawSvg = dt.getData('image/svg+xml') || dt.getData('text/plain') || '';
      if (!extractSvgFromClipboardText(rawSvg)) return;

      const parsed = parseClipboardSvgForGlyph(
        rawSvg,
        activeGlyphForPaste,
        project.metrics,
        'auto',
      );
      if (!parsed.ok || parsed.normalizedPathData.length === 0) {
        onNotify?.(
          'warning',
          parsed.error ??
            tr(
              'Clipboard SVG could not be parsed as vector outlines.',
              'تعذر تحليل كود SVG من الحافظة كمسارات فيكتور.',
            ),
        );
        return;
      }

      e.preventDefault();
      ws.recordHistoryPoint();
      const nowIso = new Date().toISOString();
      const bounds = parsed.boundsInFontUnits ?? {
        minX: 0,
        minY: 0,
        maxX: activeGlyphForPaste.metrics.advanceWidth,
        maxY: project.metrics.arabicBodyHeight,
        width: activeGlyphForPaste.metrics.advanceWidth,
        height: project.metrics.arabicBodyHeight,
      };
      const nextAdvance =
        parsed.usedMode === 'exact_1to1' && parsed.suggestedAdvanceWidth !== null
          ? parsed.suggestedAdvanceWidth
          : activeGlyphForPaste.metrics.advanceWidth;

      onUpdateGlyph(
        activeGlyphForPaste.id,
        {
          asset: {
            id: `clipboard_${Date.now()}`,
            originalFilename: 'illustrator_clipboard.svg',
            rawSvg,
            normalizedPathData: parsed.normalizedPathData,
            fillRule: parsed.fillRule,
            viewBox: {
              x: bounds.minX,
              y: bounds.minY,
              width: Math.max(1, bounds.width),
              height: Math.max(1, bounds.height),
            },
            boundsInFontUnits: bounds,
            warnings: parsed.warnings,
            importedAt: nowIso,
          },
          metrics: {
            ...activeGlyphForPaste.metrics,
            advanceWidth: nextAdvance,
            offsetX: 0,
            offsetY: 0,
            scaleX: 1,
            scaleY: 1,
          },
          status:
            activeGlyphForPaste.status === 'empty' ? 'imported' : activeGlyphForPaste.status,
          updatedAt: nowIso,
        },
        true,
      );

      const modeLabel =
        parsed.usedMode === 'exact_1to1'
          ? tr('1:1 Artboard Coordinates', 'إحداثيات اللوح 1:1')
          : tr('Smart Baseline Fit', 'مواءمة ذكية لخط الأساس');
      onNotify?.(
        'success',
        tr(
          `Pasted vector outline from clipboard into ${activeGlyphForPaste.productionName} (${modeLabel}).`,
          `تم لصق المسار من الحافظة داخل ${activeGlyphForPaste.arabicName} (${modeLabel}).`,
        ),
      );
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activeGlyphForPaste, hasOpenTabs, onNotify, onUpdateGlyph, project.metrics, tr, ws]);

  // Feed live CAD coordinates, zoom, snap & topology counts to StudioStatusBar
  const glyph = ws.glyph;
  useEffect(() => {
    if (!glyph || !hasOpenTabs) {
      clearWorkspaceStatus();
      return;
    }
    setWorkspaceStatus({
      glyphName: glyph.productionName,
      cursorPos: ws.pointerFontPos,
      zoomPercent: ws.zoomPercent,
      snapEnabled: project.snapPreferences.enabled,
      showGrid: project.snapPreferences.showGrid,
      activeTool: ws.effectiveTool,
      contourCount: ws.outlineTopologyStats?.contourCount ?? null,
      nodeCount: ws.outlineTopologyStats?.nodeCount ?? null,
      anchorCount: glyph.anchors.length,
      onToggleSnap: ws.toggleMasterSnap,
      onToggleGrid: ws.toggleGrid,
      onFitGlyph: ws.handleFitGlyph,
    });
  }, [
    clearWorkspaceStatus,
    glyph,
    hasOpenTabs,
    project.snapPreferences.enabled,
    project.snapPreferences.showGrid,
    setWorkspaceStatus,
    ws.effectiveTool,
    ws.handleFitGlyph,
    ws.outlineTopologyStats?.contourCount,
    ws.outlineTopologyStats?.nodeCount,
    ws.pointerFontPos,
    ws.toggleGrid,
    ws.toggleMasterSnap,
    ws.zoomPercent,
  ]);

  useEffect(() => {
    return () => clearWorkspaceStatus();
  }, [clearWorkspaceStatus]);

  if (!glyph) {
    return (
      <div
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="flex-1 flex items-center justify-center p-6 text-xs text-ink-muted bg-surface-panel"
      >
        {tr('No glyphs', 'لا توجد حروف')}
      </div>
    );
  }

  if (!hasOpenTabs) {
    return (
      <div
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        data-testid="workspace-empty-tabs"
        className="flex-1 min-h-0 flex items-center justify-center bg-surface-panel p-6 select-none"
      >
        <div className="max-w-xs w-full text-center space-y-4">
          <div className="w-10 h-10 mx-auto rounded-none bg-surface-raised border border-line-default flex items-center justify-center text-accent-primary">
            <PenNib weight="fill" className="w-4 h-4" />
          </div>
          <h2 className="text-sm font-medium text-ink-primary">
            {tr('No open tabs', 'لا توجد تبويبات مفتوحة')}
          </h2>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onGoToInventory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium studio-btn-elevated rounded-none cursor-pointer"
            >
              <SquaresFour weight="fill" className="w-3.5 h-3.5" />
              <span>{tr('Inventory', 'المخزون')}</span>
            </button>
            {onReopenGlyph && (
              <button
                type="button"
                onClick={() => onReopenGlyph(glyph.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs studio-btn-primary cursor-pointer"
              >
                <PenNib weight="fill" className="w-3.5 h-3.5" />
                <span>{glyph.productionName}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const canvasDrawingArea = (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-surface-canvas select-none">
        {!focusMode && project.variableFont?.enabled && onSelectVariableMaster && onSyncVariableMasters && (
          <MasterSwitcherStrip
            project={project}
            glyph={glyph}
            showMasterOverlay={showMasterOverlay}
            onToggleMasterOverlay={() => setShowMasterOverlay((prev) => !prev)}
            onSelectMaster={(masterId) => onSelectVariableMaster(masterId)}
            onSyncMasters={onSyncVariableMasters}
          />
        )}
        <WorkspaceTopRulerRow
          fontMetrics={project.metrics}
          viewport={ws.viewport}
          canvasHostRef={ws.canvasHostRef}
          originScreenX={ws.originScreen.x}
          awScreenX={ws.awScreenX}
          outlineScreenBox={ws.outlineScreenBox}
          horizontalTicks={ws.horizontalTicks}
          allGuides={ws.allGuides}
          hoveredGuideId={ws.hoveredGuideId}
          selectedGuideId={ws.selectedGuideId}
          trackedFontX={ws.trackedFontX}
          showCrosshair={ws.showCrosshair}
          currentSnapshot={ws.currentSnapshot}
          onToggleCrosshair={() => ws.setShowCrosshair((prev) => !prev)}
          onSetHoveredGuideId={ws.setHoveredGuideId}
          onSelectGuideId={ws.setSelectedGuideId}
          onOpenGuidesInspector={() => ws.setInspectorTab('guides_snap')}
          onStartDrag={ws.setDragState}
          onClearContextMenu={() => ws.setContextMenu(null)}
          onOpenContextMenu={ws.openContextMenu}
        />

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <WorkspaceVerticalRuler
            viewport={ws.viewport}
            canvasHostRef={ws.canvasHostRef}
            ascenderY={ws.ascenderY}
            descenderY={ws.descenderY}
            outlineScreenBox={ws.outlineScreenBox}
            verticalTicks={ws.verticalTicks}
            allGuides={ws.allGuides}
            hoveredGuideId={ws.hoveredGuideId}
            selectedGuideId={ws.selectedGuideId}
            trackedFontY={ws.trackedFontY}
            currentSnapshot={ws.currentSnapshot}
            onSetHoveredGuideId={ws.setHoveredGuideId}
            onSelectGuideId={ws.setSelectedGuideId}
            onOpenGuidesInspector={() => ws.setInspectorTab('guides_snap')}
            onStartDrag={ws.setDragState}
            onClearContextMenu={() => ws.setContextMenu(null)}
            onOpenContextMenu={ws.openContextMenu}
          />

          <div className="relative flex-1 min-w-0 min-h-0 flex overflow-hidden">
            {focusMode && (
              <WorkspaceFocusHud
                effectiveTool={ws.effectiveTool}
                onExitFocus={() => setFocusMode(false)}
              />
            )}
            <WorkspaceCanvas
            project={project}
            glyph={glyph}
            activeMasterOverlay={activeMasterOverlay}
            canvasHostRef={ws.canvasHostRef}
            canvasSize={ws.canvasSize}
            viewport={ws.viewport}
            effectiveTool={ws.effectiveTool}
            dragState={ws.dragState}
            isDraggingSvg={ws.isDraggingSvg}
            showNodes={ws.showNodes}
            showDimensions={ws.showDimensions}
            wireframeMode={ws.wireframeMode}
            showCrosshair={ws.showCrosshair}
            showCurvatureComb={ws.showCurvatureComb}
            showReferenceGhost={ws.showReferenceGhost}
            showContextPreview={ws.showContextPreview}
            showMarkCloud={ws.showMarkCloud}
            hoveredGuideId={ws.hoveredGuideId}
            selectedGuideId={ws.selectedGuideId}
            selectedAnchorId={ws.selectedAnchorId}
            selectedComponentId={ws.selectedComponentId}
            selectedNodeIds={ws.selectedNodeIds}
            selectedHandle={ws.selectedHandle}
            pointerFontPos={ws.pointerFontPos}
            activeSnapX={ws.activeSnapX}
            activeSnapY={ws.activeSnapY}
            activeAngledSnapGuideId={ws.activeAngledSnapGuideId}
            altPressed={ws.altPressed}
            shiftPressed={ws.shiftPressed}
            currentSnapshot={ws.currentSnapshot}
            transformedBounds={ws.transformedBounds}
            outlineScreenBox={ws.outlineScreenBox}
            handlePositions={ws.handlePositions}
            gridLines={ws.gridLines}
            metricLines={ws.metricLines}
            allGuides={ws.allGuides}
            originScreen={ws.originScreen}
            awScreenX={ws.awScreenX}
            lsbScreenX={ws.lsbScreenX}
            rsbScreenX={ws.rsbScreenX}
            ascenderY={ws.ascenderY}
            descenderY={ws.descenderY}
            topMarkTopY={ws.topMarkTopY}
            topMarkBottomY={ws.topMarkBottomY}
            bottomMarkTopY={ws.bottomMarkTopY}
            bottomMarkBottomY={ws.bottomMarkBottomY}
            outlineDetails={ws.outlineDetails}
            editableGraph={ws.editableGraph}
            contextualNeighbors={ws.contextualNeighbors}
            joiningDiagnostics={ws.joiningDiagnostics}
            onSelectGlyph={props.onSelectGlyph}
            isMarkGlyph={ws.isMarkGlyph}
            previewPartnerGlyph={ws.previewPartnerGlyph}
            markAttachmentPreview={ws.markAttachmentPreview}
            markCloudOverlay={ws.markCloudOverlay}
            stackedDiacriticPreview={ws.stackedDiacriticPreview}
            activeCaliper={ws.activeCaliper}
            pinnedRulers={ws.pinnedRulers}
            onClearCaliper={ws.clearCaliper}
            onConvertRulerToGuide={ws.handleConvertRulerToGuide}
            onDeletePinnedRuler={ws.handleDeletePinnedRuler}
            contextMenu={ws.contextMenu}
            contextMenuEntries={ws.contextMenuEntries}
            onWheelZoom={ws.handleWheelZoom}
            onDragOver={ws.handleCanvasDragOver}
            onDragLeave={() => ws.setIsDraggingSvg(false)}
            onDrop={ws.handleCanvasDrop}
            onMouseDown={ws.handleCanvasMouseDown}
            onMouseMove={ws.handleCanvasMouseMove}
            onMouseLeaveCanvas={() => ws.setPointerFontPos(null)}
            onOpenContextMenu={ws.openContextMenu}
            onCloseContextMenu={() => ws.setContextMenu(null)}
            onSetDragState={ws.setDragState}
            onSetHoveredGuideId={ws.setHoveredGuideId}
            onSelectGuideId={ws.setSelectedGuideId}
            onSelectAnchorId={ws.setSelectedAnchorId}
            onSelectComponentId={ws.setSelectedComponentId}
            onSelectNodeIds={ws.setSelectedNodeIds}
            onSelectHandle={ws.setSelectedHandle}
            onToggleNodeType={ws.handleToggleNodeType}
            onInsertNodeAtSegment={ws.handleInsertNodeAtSegment}
            onFindClosestSegmentHit={ws.findClosestSegmentHit}
            onSetInspectorTab={ws.setInspectorTab}
            shapePrimitiveKind={ws.shapePrimitiveKind}
            onSelectShapePrimitiveKind={ws.setShapePrimitiveKind}
            penDraftPoints={ws.penDraftPoints}
            penHoveredStartPoint={ws.penHoveredStartPoint}
            knifePreviewIntersections={ws.knifePreviewIntersections}
            onCommitPenDraft={ws.handleCommitPenDraft}
            onPopPenPoint={ws.handlePopPenPoint}
            onCancelPenDraft={ws.handleCancelPenDraft}
            onDoubleClickPen={ws.handleCanvasDoubleClick}
            onAddExtrema={ws.handleAddExtrema}
            onRoundCoordinates={ws.handleRoundCoordinates}
            onRetractHandles={ws.handleRetractHandles}
            onRetractSingleHandle={ws.handleRetractSingleHandle}
            onToggleSelectedNodesType={() => ws.handleConvertNodesType()}
            onBalanceHandles={() => ws.handleBalanceHandlesAction()}
            onAlignSelectedNodes={ws.handleAlignSelectedNodesAction}
            onDistributeSelectedNodes={ws.handleDistributeSelectedNodesAction}
            curvatureCombSegments={ws.curvatureCombSegments}
            curveDiagnostics={ws.curveDiagnostics}
            simplifyActive={ws.simplifyActive}
            simplifyTolerance={ws.simplifyTolerance}
            simplifyPreview={ws.simplifyPreview}
            onToggleSimplify={ws.handleToggleSimplify}
            onSetSimplifyTolerance={ws.handleSetSimplifyTolerance}
            onApplySimplify={ws.handleApplySimplify}
            onCancelSimplify={ws.handleCancelSimplify}
            calligraphySettings={ws.calligraphySettings}
            onSetCalligraphySettings={ws.setCalligraphySettings}
            onApplyCalligraphyPreset={ws.applyCalligraphyPreset}
            onCommitCalligraphyDraft={ws.handleCommitCalligraphyDraft}
            expandStrokeActive={ws.expandStrokeActive}
            expandStrokePreview={ws.expandStrokePreview}
            onToggleExpandStroke={ws.handleToggleExpandStroke}
            onApplyExpandStroke={ws.handleApplyExpandStroke}
            onCancelExpandStroke={ws.handleCancelExpandStroke}
            fontLiveSpines={ws.fontLiveSpines}
            fastPreviewSpineId={ws.fastPreviewSpineId}
            fastPreviewPath={ws.fastPreviewPath}
            selectedSpineId={ws.selectedSpineId}
            selectedWidthStopId={ws.selectedWidthStopId}
            selectedSpineNodeId={ws.selectedSpineNode?.nodeId ?? null}
            penDrawMode={ws.penDrawMode}
            onSetPenDrawMode={ws.setPenDrawMode}
            penSpineBaseWidth={ws.penSpineBaseWidth}
            onSetPenSpineBaseWidth={ws.setPenSpineBaseWidth}
            continuingSpineId={ws.continuingSpineId}
            stopPopover={ws.stopPopover}
            onSelectSpineId={ws.setSelectedSpineId}
            onSelectWidthStopId={ws.setSelectedWidthStopId}
            onSelectSpineNode={ws.handleSelectSpineNode}
            onToggleSpineNodeType={ws.handleToggleSpineNodeType}
            onInsertSpineNode={ws.handleInsertSpineNode}
            onActivateWidthTool={ws.handleActivateWidthToolForSpine}
            onStartDrawLiveSpine={ws.handleStartDrawLiveSpine}
            onContinueLiveSpine={ws.handleContinueLiveSpine}
            onConvertOpenContourToLiveSpine={ws.handleConvertOpenContourToLiveSpine}
            onSetStopPopover={ws.setStopPopover}
            onCommitPenAsLiveSpine={ws.handleCommitPenAsLiveSpine}
            onCommitCalligraphyAsLiveSpine={ws.handleCommitCalligraphyAsLiveSpine}
            onUpdateLiveSpineStop={ws.handleUpdateLiveSpineStop}
            onDeleteLiveSpineStop={ws.handleDeleteLiveSpineStop}
            canvasObjects={ws.canvasObjects}
            selectedObjectIds={ws.selectedObjectIds}
            hoveredObjectId={ws.hoveredObjectId}
            onHoverObjectId={ws.setHoveredObjectId}
            onSelectObjectIds={ws.setSelectedObjectIds}
            onDoubleClickObject={ws.handleDoubleClickCanvasObject}
            onDuplicateSelectedObjects={ws.handleDuplicateSelectedObjects}
            onDeleteSelectedObjects={ws.handleDeleteSelectedObjects}
            onFlipSelectedObjects={ws.handleFlipSelectedObjects}
            onAlignSelectedObjects={ws.handleAlignSelectedObjects}
            onEditSelectedObjectNodes={ws.handleEditSelectedObjectNodes}
            inspectorDockedOpen={isDesktopLg && !focusMode && !inspectorCollapsed}
            windingReport={ws.windingReport}
            onFixPathHygiene={ws.handleFixPathHygiene}
          />
          </div>
        </div>
    </div>
  );

  const canvasViewportStack = (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="flex-1 min-w-0 min-h-0 flex overflow-hidden bg-surface-canvas">
      {!focusMode && (
        <WorkspaceToolDock
          effectiveTool={ws.effectiveTool}
          showNodes={ws.showNodes}
          canUndo={ws.history.past.length > 0}
          canRedo={ws.history.future.length > 0}
          onSelectTool={ws.handleSelectTool}
          onToggleNodes={ws.handleToggleNodeTool}
          onSelectAnchorTool={() => {
            ws.handleSelectTool('anchor');
          }}
          onUndo={ws.handleUndo}
          onRedo={ws.handleRedo}
        />
      )}

      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <SplitPaneContainer
          testId="workspace-liveword-split"
          storageKey="maharif-split-workspace-liveword"
          direction="vertical"
          defaultPrimarySize={114}
          minPrimarySize={84}
          maxPrimarySize={240}
          primarySide="end"
          collapsible
          collapsed={focusMode || liveWordCollapsed}
          hideDivider={focusMode || liveWordCollapsed}
          onCollapsedChange={handleLiveWordCollapsedChange}
          collapseLabel={tr('Resize or collapse live word strip', 'تغيير ارتفاع أو طي شريط الكلمة الحية')}
          secondary={canvasDrawingArea}
          primary={
            <WorkspaceLiveWordStrip
              project={project}
              glyph={glyph}
              onSelectGlyph={props.onSelectGlyph}
              fastPreviewSpineId={ws.fastPreviewSpineId}
              fastPreviewPath={ws.fastPreviewPath}
              collapsed={false}
              onToggleCollapsed={() => handleLiveWordCollapsedChange(true)}
              mode={liveWordMode}
              onModeChange={setLiveWordMode}
              customText={liveWordCustomText}
              onCustomTextChange={setLiveWordCustomText}
            />
          }
        />
        {!focusMode && liveWordCollapsed && (
          <WorkspaceLiveWordStrip
            project={project}
            glyph={glyph}
            onSelectGlyph={props.onSelectGlyph}
            fastPreviewSpineId={ws.fastPreviewSpineId}
            fastPreviewPath={ws.fastPreviewPath}
            collapsed
            onToggleCollapsed={() => handleLiveWordCollapsedChange(false)}
            mode={liveWordMode}
            onModeChange={setLiveWordMode}
            customText={liveWordCustomText}
            onCustomTextChange={setLiveWordCustomText}
          />
        )}
      </div>
    </div>
  );

  const renderInspector = (variant: 'docked' | 'drawer') => (
    <WorkspaceInspector
      variant={variant}
      onCloseDrawer={variant === 'drawer' ? () => setInspectorDrawerOpen(false) : undefined}
      project={project}
      glyph={glyph}
      inspectorTab={ws.inspectorTab}
      effectiveTool={ws.effectiveTool}
      editableGraph={ws.editableGraph}
      selectedNodeIds={ws.selectedNodeIds}
      selectedObjectIds={ws.selectedObjectIds}
      calligraphySettings={ws.calligraphySettings}
      onSetCalligraphySettings={ws.setCalligraphySettings}
      onApplyCalligraphyPreset={ws.applyCalligraphyPreset}
      penDrawMode={ws.penDrawMode}
      onSetPenDrawMode={ws.setPenDrawMode}
      penSpineBaseWidth={ws.penSpineBaseWidth}
      onSetPenSpineBaseWidth={ws.setPenSpineBaseWidth}
      transformedBounds={ws.transformedBounds}
      confirmRemove={ws.confirmRemove}
      selectedAnchorId={ws.selectedAnchorId}
      selectedComponentId={ws.selectedComponentId}
      placementAnchorClass={ws.placementAnchorClass}
      previewPartnerGlyphId={ws.previewPartnerGlyphId}
      previewPartnerGlyph={ws.previewPartnerGlyph}
      previewPartnerCandidates={ws.previewPartnerCandidates}
      markAttachmentPreview={ws.markAttachmentPreview}
      isMarkGlyph={ws.isMarkGlyph}
      allGuides={ws.allGuides}
      newGuideDraft={ws.newGuideDraft}
      windingReport={ws.windingReport}
      onSetInspectorTab={ws.setInspectorTab}
      onConvertNodesType={ws.handleConvertNodesType}
      onBalanceHandles={() => ws.handleBalanceHandlesAction()}
      onDeleteSelectedNodes={ws.handleDeleteNodesAction}
      onAlignSelectedNodes={ws.handleAlignSelectedNodesAction}
      onUpdateSelectedNodeCoord={ws.handleUpdateSelectedNodeCoord}
      onResetTransform={ws.handleResetTransform}
      onReverseContour={ws.handleReverseContour}
      onAutoFixWinding={ws.handleAutoFixWinding}
      onAlignOutline={ws.handleAlignOutline}
      onTransformInputChange={ws.handleTransformInputChange}
      onMetricInputChange={ws.handleMetricInputChange}
      onSnapOutlineToBaselineAndLsb={ws.handleSnapOutlineToBaselineAndLsb}
      onUpdateGlyph={onUpdateGlyph}
      onApplySmartDotComponents={props.onApplySmartDotComponents}
      onRecordHistoryPoint={() => ws.recordHistoryPoint()}
      onOpenImportModal={(glyphId) => onOpenImportModal(glyphId)}
      onSetGlyphStatus={onSetGlyphStatus}
      onRemoveArtwork={onRemoveArtwork}
      onSetConfirmRemove={ws.setConfirmRemove}
      onSelectAnchorId={ws.setSelectedAnchorId}
      onSelectComponentId={ws.setSelectedComponentId}
      onSelectGlyph={props.onSelectGlyph}
      onSetPlacementAnchorClass={ws.setPlacementAnchorClass}
      onSetPreviewPartnerGlyphId={ws.setPreviewPartnerGlyphId}
      onToggleMasterSnap={ws.toggleMasterSnap}
      onUpdateSnapPreferences={onUpdateSnapPreferences}
      onToggleSnapTarget={ws.handleToggleSnapTarget}
      onMoveSnapPriority={ws.handleMoveSnapPriority}
      onSetNewGuideDraft={ws.setNewGuideDraft}
      onAddGuideManual={ws.handleAddGuideManual}
      onUpdateGuide={ws.handleUpdateGuide}
      onDeleteGuide={ws.handleDeleteGuide}
      onGeometryTransform={ws.handleGeometryTransform}
      onDuplicateSelection={ws.handleDuplicateSelection}
      onAddExtrema={ws.handleAddExtrema}
      onRoundCoordinates={ws.handleRoundCoordinates}
      onRetractHandles={ws.handleRetractHandles}
      onUnionContours={ws.handleUnionContours}
      onBooleanOp={ws.handleBooleanOp}
      simplifyActive={ws.simplifyActive}
      onToggleSimplify={ws.handleToggleSimplify}
      expandStrokeActive={ws.expandStrokeActive}
      onToggleExpandStroke={ws.handleToggleExpandStroke}
      showCurvatureComb={ws.showCurvatureComb}
      onToggleCurvatureComb={() => ws.setShowCurvatureComb((prev) => !prev)}
      curveDiagnostics={ws.curveDiagnostics}
      outlineTopologyStats={ws.outlineTopologyStats}
      lastUnionSummary={ws.lastUnionSummary}
      showDimensions={ws.showDimensions}
      showReferenceGhost={ws.showReferenceGhost}
      showContextPreview={ws.showContextPreview}
      showMarkCloud={ws.showMarkCloud}
      markCloudOverlay={ws.markCloudOverlay}
      stackedDiacritic={{ presetId: ws.stackedDiacriticPresetId, onSelectPreset: ws.setStackedDiacriticPresetId, preview: ws.stackedDiacriticPreview, isAutoDrag: ws.isAutoDragStackedPreview }}
      onSelectContourNodes={ws.handleSelectContourNodes}
      onUpdateContourMeta={ws.handleUpdateContourMeta}
      onSoloContour={ws.handleSoloContour}
      onBatchContourLayers={ws.handleBatchContourLayers}
      onReorderContour={ws.handleReorderContour}
      onMoveContourToIndex={ws.handleMoveContourToIndex}
      onGroupContours={ws.handleGroupContours}
      onUngroupContours={ws.handleUngroupContours}
      onReverseSingleContour={ws.handleReverseSingleContour}
      onDuplicateSingleContour={ws.handleDuplicateSingleContour}
      onDeleteSingleContour={ws.handleDeleteSingleContour}
      onCopyForegroundToBackground={ws.handleCopyForegroundToBackground}
      onSwapForegroundAndBackground={ws.handleSwapForegroundAndBackground}
      onClearBackgroundLayer={ws.handleClearBackgroundLayer}
      onToggleBackgroundVisible={ws.handleToggleBackgroundVisible}
      onSetBackgroundOpacity={ws.handleSetBackgroundOpacity}
      onUploadTracingImage={ws.handleUploadTracingImage}
      onUpdateTracingImage={ws.handleUpdateTracingImage}
      onResetTracingImagePlacement={ws.handleResetTracingImagePlacement}
      onClearTracingImage={ws.handleClearTracingImage}
      onToggleGrid={ws.toggleGrid}
      pixelsPerUnit={ws.viewport.pixelsPerUnit}
      onToggleDimensions={() => ws.setShowDimensions((prev) => !prev)}
      onToggleReferenceGhost={() => ws.setShowReferenceGhost((prev) => !prev)}
      onToggleContextPreview={() => ws.setShowContextPreview((prev) => !prev)}
      onToggleMarkCloud={() => ws.setShowMarkCloud((prev) => !prev)}
      pinnedRulers={ws.pinnedRulers}
      onTogglePinnedRulerVisible={ws.handleTogglePinnedRulerVisible}
      onDeletePinnedRuler={ws.handleDeletePinnedRuler}
      onClearAllPinnedRulers={ws.handleClearAllPinnedRulers}
      onConvertRulerToGuide={ws.handleConvertRulerToGuide}
      measurementCaliper={ws.measurementCaliper}
      caliperVisible={ws.caliperVisible}
      onToggleCaliperVisible={ws.toggleCaliperVisible}
      onClearCaliper={ws.clearCaliper}
      fontLiveSpines={ws.fontLiveSpines}
      selectedSpineId={ws.selectedSpineId}
      selectedWidthStopId={ws.selectedWidthStopId}
      onSelectSpineId={ws.setSelectedSpineId}
      onSelectWidthStopId={ws.setSelectedWidthStopId}
      onSelectWidthTool={() => ws.handleSelectTool('width')}
      onStartDrawLiveSpine={ws.handleStartDrawLiveSpine}
      onContinueLiveSpine={ws.handleContinueLiveSpine}
      onUpdateLiveSpine={ws.handleUpdateLiveSpine}
      onApplySpinePreset={ws.handleApplySpinePreset}
      onFlipSpineProfile={ws.handleFlipSpineProfile}
      onBakeLiveSpine={ws.handleBakeLiveSpine}
      onDeleteLiveSpine={ws.handleDeleteLiveSpine}
      onConvertOpenContourToLiveSpine={ws.handleConvertOpenContourToLiveSpine}
      onScaleProjectLiveSpinesWeight={props.onScaleProjectLiveSpinesWeight}
      onSyncProjectQalamStyle={props.onSyncProjectQalamStyle}
    />
  );

  return (
    <div
      data-testid="workspace-root"
      data-focus-mode={focusMode ? 'true' : 'false'}
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {!focusMode && (
        <WorkspaceToolRail
          glyph={glyph}
          effectiveTool={ws.effectiveTool}
          unitsPerEm={project.metrics.unitsPerEm}
          gridSpacing={project.snapPreferences.gridSpacing}
          gridSubdivisions={project.snapPreferences.gridSubdivisions}
          showGrid={project.snapPreferences.showGrid}
          snapEnabled={project.snapPreferences.enabled}
          altPressed={ws.altPressed}
          wireframeMode={ws.wireframeMode}
          showDimensions={ws.showDimensions}
          showCrosshair={ws.showCrosshair}
          showCurvatureComb={ws.showCurvatureComb}
          showReferenceGhost={ws.showReferenceGhost}
          showContextPreview={ws.showContextPreview}
          showMarkCloud={ws.showMarkCloud}
          contourCount={ws.outlineTopologyStats?.contourCount ?? 0}
          selectedNodeCount={ws.selectedNodeIds.length}
          hasWindingIssues={Boolean(ws.windingReport?.hasWindingIssues)}
          hasOverlapOrSelfIntersection={Boolean(ws.windingReport?.hasOverlapOrSelfIntersection)}
          simplifyActive={ws.simplifyActive}
          expandStrokeActive={ws.expandStrokeActive}
          penDrawMode={ws.penDrawMode}
          shapePrimitiveKind={ws.shapePrimitiveKind}
          activeSpine={
            ws.fontLiveSpines.find((s) => s.id === ws.selectedSpineId) ??
            ws.fontLiveSpines[0] ??
            null
          }
          zoomPercent={ws.zoomPercent}
          focusMode={focusMode}
          inspectorCollapsed={inspectorCollapsed}
          inspectorDrawerOpen={inspectorDrawerOpen}
          onToggleGrid={ws.toggleGrid}
          onApplyGridPreset={ws.applyGridSubdivisionPreset}
          onToggleSnap={ws.toggleMasterSnap}
          onToggleWireframe={() => ws.setWireframeMode((prev) => !prev)}
          onToggleDimensions={() => ws.setShowDimensions((prev) => !prev)}
          onToggleCrosshair={() => ws.setShowCrosshair((prev) => !prev)}
          onToggleCurvatureComb={() => ws.setShowCurvatureComb((prev) => !prev)}
          onToggleReferenceGhost={() => ws.setShowReferenceGhost((prev) => !prev)}
          onToggleContextPreview={() => ws.setShowContextPreview((prev) => !prev)}
          onToggleMarkCloud={() => ws.setShowMarkCloud((prev) => !prev)}
          onGeometryTransform={ws.handleGeometryTransform}
          onDuplicateSelection={ws.handleDuplicateSelection}
          onAlignOutline={ws.handleAlignOutline}
          onBooleanOp={ws.handleBooleanOp}
          onCleanUpPath={ws.handleCleanUpPath}
          onReverseContour={ws.handleReverseContour}
          onAutoFixWinding={ws.handleAutoFixWinding}
          onAddExtrema={ws.handleAddExtrema}
          onRoundCoordinates={ws.handleRoundCoordinates}
          onToggleSimplify={ws.handleToggleSimplify}
          onToggleExpandStroke={ws.handleToggleExpandStroke}
          onConvertNodesType={ws.handleConvertNodesType}
          onAlignSelectedNodes={ws.handleAlignSelectedNodesAction}
          onBalanceHandles={() => ws.handleBalanceHandlesAction()}
          onRetractHandles={ws.handleRetractHandles}
          onDeleteSelectedNodes={ws.handleDeleteNodesAction}
          onSetPenDrawMode={ws.setPenDrawMode}
          onSelectShapePrimitiveKind={ws.setShapePrimitiveKind}
          onUpdateLiveSpine={ws.handleUpdateLiveSpine}
          onFlipSpineProfile={ws.handleFlipSpineProfile}
          onContinueLiveSpine={ws.handleContinueLiveSpine}
          onToggleBackgroundVisible={ws.handleToggleBackgroundVisible}
          onCopyForegroundToBackground={ws.handleCopyForegroundToBackground}
          onSwapForegroundAndBackground={ws.handleSwapForegroundAndBackground}
          onSetGlyphStatus={onSetGlyphStatus}
          onZoomByFactor={ws.handleZoomByFactor}
          onFitGlyph={ws.handleFitGlyph}
          onFitWidth={ws.handleFitWidth}
          onZoomHundredPercent={ws.handleZoomHundredPercent}
          onOpenImportModal={(glyphId) => onOpenImportModal(glyphId)}
          onToggleFocusMode={() => setFocusMode((prev) => !prev)}
          onToggleInspectorCollapsed={() => setInspectorCollapsed((prev) => !prev)}
          onToggleInspectorDrawer={() => setInspectorDrawerOpen((prev) => !prev)}
          onGoToInventory={onGoToInventory}
        />
      )}

      <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="flex-1 min-h-0 flex overflow-hidden">
        {isDesktopLg ? (
          <SplitPaneContainer
            testId="workspace-inspector-split"
            storageKey="maharif-workspace-inspector-width"
            direction="horizontal"
            defaultPrimarySize={312}
            minPrimarySize={260}
            maxPrimarySize={440}
            primarySide="end"
            collapsible
            collapsed={focusMode || inspectorCollapsed}
            hideDivider={focusMode}
            onCollapsedChange={setInspectorCollapsed}
            collapseLabel={tr('Resize or collapse inspector', 'تغيير عرض أو طي المفتش')}
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            secondary={canvasViewportStack}
            primary={renderInspector('docked')}
          />
        ) : (
          canvasViewportStack
        )}

        {!isDesktopLg && !focusMode && inspectorDrawerOpen && (
          <div
            data-testid="workspace-inspector-drawer"
            className="fixed inset-0 z-40 flex justify-end"
          >
            <button
              type="button"
              aria-label={tr('Dismiss workspace inspector drawer', 'إغلاق لوحة المفتش')}
              onClick={() => setInspectorDrawerOpen(false)}
              className="flex-1 bg-black/60"
            />
            {renderInspector('drawer')}
          </div>
        )}
      </div>
    </div>
  );
}
