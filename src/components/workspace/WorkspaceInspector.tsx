import { Suspense } from 'react';
import { X } from '@phosphor-icons/react';
import type { MarkAttachmentPreview } from '../../domain/anchorEngine';
import type {
  ApplySmartDotsOptions,
  ApplySmartDotsResult,
  MarkCloudResult,
} from '../../domain/arabicSmartTools';
import type {
  StackedDiacriticPresetId,
  StackedDiacriticPreviewResult,
} from '../../domain/stackedDiacriticPreview';
import type { EditableGlyphGraph, EditableNode, NodeType } from '../../domain/nodeToolEngine';
import type { GlyphWindingReport } from '../../domain/pathGeometry';
import type {
  BooleanOperationKind,
  CalligraphicNibSettings,
  CalligraphicPresetId,
  CurveDiagnosticsReport,
} from '../../domain/proVectorTools';
import type {
  AnchorClass,
  BoundingBox,
  ContourLayerMeta,
  FontProject,
  GlyphDefinition,
  GlyphStatus,
  Guide,
  LiveSpineStroke,
  PinnedRuler,
  TracingImageConfig,
} from '../../domain/types';
import type { SpinePresetId } from '../../domain/vector/liveSpineEngine';
import type { ProjectLiveSpineStylePatch } from '../../domain/vector/liveSpineSync';
import type { CaliperMeasurement, OutlineAlignmentCommand } from '../../domain/workspaceEngine';
import { useUiLocale } from '../../i18n/uiLocale';
import { lazyWithRetry } from '../../services/lazyWithRetry';
import { InspectorTransformTab } from './inspector/InspectorTransformTab';
import type { ActiveTool, GuideDraft, InspectorTab } from './workspaceTypes';

const InspectorLayersTab = lazyWithRetry(() =>
  import('./inspector/InspectorLayersTab').then((m) => ({ default: m.InspectorLayersTab })),
);
const InspectorAnchorsTab = lazyWithRetry(() =>
  import('./inspector/InspectorAnchorsTab').then((m) => ({ default: m.InspectorAnchorsTab })),
);
const InspectorGuidesSnapTab = lazyWithRetry(() =>
  import('./inspector/InspectorGuidesSnapTab').then((m) => ({
    default: m.InspectorGuidesSnapTab,
  })),
);

function InspectorTabSkeleton() {
  return (
    <div data-testid="inspector-tab-skeleton" className="space-y-2.5 animate-pulse">
      <div className="h-6 bg-surface-well border border-white/[0.06] rounded-none" />
      <div className="h-24 bg-surface-well border border-white/[0.06] rounded-none" />
      <div className="h-16 bg-surface-well border border-white/[0.06] rounded-none" />
    </div>
  );
}

interface WorkspaceInspectorProps {
  variant?: 'docked' | 'drawer';
  onCloseDrawer?: () => void;
  project: FontProject;
  glyph: GlyphDefinition;
  inspectorTab: InspectorTab;
  effectiveTool: ActiveTool;
  pixelsPerUnit?: number;
  editableGraph: EditableGlyphGraph | null;
  selectedNodeIds: string[];
  selectedObjectIds: string[];
  transformedBounds: BoundingBox | null;
  confirmRemove: boolean;
  selectedAnchorId: string | null;
  selectedComponentId: string | null;
  placementAnchorClass: AnchorClass;
  previewPartnerGlyphId: string;
  previewPartnerGlyph: GlyphDefinition | null;
  previewPartnerCandidates: GlyphDefinition[];
  markAttachmentPreview: MarkAttachmentPreview | null;
  isMarkGlyph: boolean;
  allGuides: Guide[];
  newGuideDraft: GuideDraft;
  windingReport: GlyphWindingReport | null;
  calligraphySettings: CalligraphicNibSettings;
  onSetCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  onApplyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
  penDrawMode: 'contour' | 'live_spine';
  onSetPenDrawMode: (mode: 'contour' | 'live_spine') => void;
  penSpineBaseWidth: number;
  onSetPenSpineBaseWidth: (width: number) => void;
  onSetInspectorTab: (tab: InspectorTab) => void;
  onConvertNodesType: (targetType?: NodeType) => void;
  onBalanceHandles?: () => void;
  onDeleteSelectedNodes: () => void;
  onAlignSelectedNodes: (axis: 'x' | 'y') => void;
  onUpdateSelectedNodeCoord: (axis: 'x' | 'y', raw: string) => void;
  onResetTransform: () => void;
  onReverseContour: () => void;
  onAutoFixWinding: () => void;
  onAlignOutline: (cmd: OutlineAlignmentCommand) => void;
  onTransformInputChange: (field: 'offsetX' | 'offsetY' | 'scaleX' | 'scaleY', raw: string) => void;
  onMetricInputChange: (
    field: 'advanceWidth' | 'leftSideBearing' | 'rightSideBearing',
    raw: string,
  ) => void;
  onSnapOutlineToBaselineAndLsb: () => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onApplySmartDotComponents?: (options: ApplySmartDotsOptions) => ApplySmartDotsResult | null;
  onRecordHistoryPoint: () => void;
  onOpenImportModal: (glyphId: string) => void;
  onSetGlyphStatus: (glyphId: string, status: GlyphStatus) => void;
  onRemoveArtwork: (glyphId: string) => void;
  onSetConfirmRemove: (confirm: boolean) => void;
  onSelectAnchorId: (id: string | null) => void;
  onSelectComponentId: (id: string | null) => void;
  onSelectGlyph: (glyphId: string) => void;
  onSetPlacementAnchorClass: (cls: AnchorClass) => void;
  onSetPreviewPartnerGlyphId: (id: string) => void;
  onToggleMasterSnap: () => void;
  onUpdateSnapPreferences: (snapPreferences: FontProject['snapPreferences']) => void;
  onToggleSnapTarget: (target: keyof FontProject['snapPreferences']['targets']) => void;
  onMoveSnapPriority: (idx: number, direction: -1 | 1) => void;
  onSetNewGuideDraft: (updater: (prev: GuideDraft) => GuideDraft) => void;
  onAddGuideManual: () => void;
  onUpdateGuide: (guide: Guide, patch: Partial<Guide>) => void;
  onDeleteGuide: (guide: Guide) => void;
  onGeometryTransform: (
    options:
      | { kind: 'flip_h' }
      | { kind: 'flip_v' }
      | { kind: 'rotate'; angleDeg: number }
      | { kind: 'slant'; angleDeg: number },
  ) => void;
  onDuplicateSelection: () => void;
  onAddExtrema: () => void;
  onRoundCoordinates: () => void;
  onRetractHandles: () => void;
  onUnionContours?: () => void;
  onBooleanOp?: (op: BooleanOperationKind) => void;
  simplifyActive?: boolean;
  onToggleSimplify?: () => void;
  expandStrokeActive?: boolean;
  onToggleExpandStroke?: () => void;
  showCurvatureComb?: boolean;
  onToggleCurvatureComb?: () => void;
  curveDiagnostics?: CurveDiagnosticsReport | null;
  outlineTopologyStats?: { contourCount: number; nodeCount: number };
  lastUnionSummary?: {
    operation?: BooleanOperationKind;
    beforeContours: number;
    afterContours: number;
    beforeNodes: number;
    afterNodes: number;
    intersectionCount: number;
  } | null;
  showDimensions: boolean;
  showReferenceGhost: boolean;
  showContextPreview: boolean;
  showMarkCloud?: boolean;
  markCloudOverlay?: MarkCloudResult | null;
  stackedDiacritic?: {
    presetId: StackedDiacriticPresetId;
    onSelectPreset: (id: StackedDiacriticPresetId) => void;
    preview: StackedDiacriticPreviewResult | null;
    isAutoDrag: boolean;
  };
  onSelectContourNodes: (contourId: string, additive: boolean) => void;
  onUpdateContourMeta: (
    contourId: string,
    patch: Partial<Pick<ContourLayerMeta, 'name' | 'visible' | 'locked' | 'exportable'>>,
  ) => void;
  onSoloContour: (contourId: string) => void;
  onBatchContourLayers: (
    patch: Partial<Pick<ContourLayerMeta, 'visible' | 'locked' | 'exportable'>>,
  ) => void;
  onReorderContour: (contourId: string, direction: -1 | 1) => void;
  onMoveContourToIndex?: (sourceContourId: string, targetIndex: number) => void;
  onGroupContours?: (contourIds: string[], groupName?: string) => void;
  onUngroupContours?: (groupId: string) => void;
  onReverseSingleContour: (contourId: string) => void;
  onDuplicateSingleContour: (contourId: string) => void;
  onDeleteSingleContour: (contourId: string) => void;
  onCopyForegroundToBackground: () => void;
  onSwapForegroundAndBackground: () => void;
  onClearBackgroundLayer: () => void;
  onToggleBackgroundVisible: () => void;
  onSetBackgroundOpacity: (opacity: number) => void;
  onUploadTracingImage: (file: File) => Promise<void> | void;
  onUpdateTracingImage: (patch: Partial<TracingImageConfig>, immediate?: boolean) => void;
  onResetTracingImagePlacement: () => void;
  onClearTracingImage: () => void;
  onToggleGrid: () => void;
  onToggleDimensions: () => void;
  onToggleReferenceGhost: () => void;
  onToggleContextPreview: () => void;
  onToggleMarkCloud?: () => void;
  pinnedRulers?: PinnedRuler[];
  onTogglePinnedRulerVisible?: (rulerId: string) => void;
  onDeletePinnedRuler?: (rulerId: string) => void;
  onClearAllPinnedRulers?: () => void;
  onConvertRulerToGuide?: (
    ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
    mode?: 'auto' | 'horizontal' | 'vertical' | 'angled',
    scope?: 'project' | 'glyph',
  ) => void;
  measurementCaliper: CaliperMeasurement | null;
  caliperVisible: boolean;
  onToggleCaliperVisible: () => void;
  onClearCaliper: () => void;
  fontLiveSpines: LiveSpineStroke[];
  selectedSpineId: string | null;
  selectedWidthStopId: string | null;
  onSelectSpineId: (id: string | null) => void;
  onSelectWidthStopId: (id: string | null) => void;
  onSelectWidthTool: () => void;
  onStartDrawLiveSpine?: () => void;
  onContinueLiveSpine?: (spineId: string) => void;
  onUpdateLiveSpine: (updatedSpine: LiveSpineStroke) => void;
  onApplySpinePreset: (spineId: string, presetId: SpinePresetId) => void;
  onFlipSpineProfile: (spineId: string) => void;
  onBakeLiveSpine: (spineId: string) => void;
  onDeleteLiveSpine: (spineId: string) => void;
  onConvertOpenContourToLiveSpine: (contourId: string) => void;
  onScaleProjectLiveSpinesWeight?: (
    multiplier: number,
  ) => { updatedGlyphCount: number; updatedSpineCount: number } | null;
  onSyncProjectQalamStyle?: (
    stylePatch: ProjectLiveSpineStylePatch,
  ) => { updatedGlyphCount: number; updatedSpineCount: number } | null;
}

export function WorkspaceInspector(props: WorkspaceInspectorProps) {
  const {
    variant = 'docked',
    onCloseDrawer,
    project,
    glyph,
    inspectorTab,
    effectiveTool,
    editableGraph,
    selectedNodeIds,
    transformedBounds,
    confirmRemove,
    selectedAnchorId,
    placementAnchorClass,
    previewPartnerGlyphId,
    previewPartnerGlyph,
    previewPartnerCandidates,
    markAttachmentPreview,
    isMarkGlyph,
    allGuides,
    newGuideDraft,
    windingReport,
    onSetInspectorTab,
  } = props;

  const { locale, tr } = useUiLocale();

  const isNodeEditingMode = Boolean(
    glyph.asset && (effectiveTool === 'nodes' || selectedNodeIds.length > 0),
  );
  const totalNodesCount = editableGraph
    ? editableGraph.contours.reduce((acc, c) => acc + c.nodes.length, 0)
    : 0;
  let singleSelectedNode: EditableNode | null = null;
  if (editableGraph && selectedNodeIds.length === 1) {
    const targetId = selectedNodeIds[0];
    for (const c of editableGraph.contours) {
      const found = c.nodes.find((n) => n.id === targetId);
      if (found) {
        singleSelectedNode = found;
        break;
      }
    }
  }

  const statusText =
    glyph.status === 'ready'
      ? tr('Ready', 'جاهز')
      : glyph.status === 'needs_review'
        ? tr('Review', 'مراجعة')
        : glyph.status === 'imported'
          ? tr('Imported', 'مستورد')
          : glyph.status === 'invalid'
            ? tr('Invalid', 'غير صالح')
            : tr('Empty', 'فارغ');

  const statusToneClass =
    glyph.status === 'ready'
      ? 'text-accent-primary'
      : glyph.status === 'needs_review'
        ? 'text-ink-secondary'
        : glyph.status === 'invalid'
          ? 'text-status-danger'
          : glyph.status === 'imported'
            ? 'text-ink-primary'
            : 'text-ink-muted';

  return (
    <aside
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      aria-label={
        variant === 'drawer'
          ? tr('Glyph workspace inspector drawer', 'لوحة مفتش مساحة الرسم')
          : tr('Glyph workspace inspector', 'مفتش مساحة الرسم')
      }
      className={
        variant === 'drawer'
          ? 'w-[330px] max-w-[90vw] h-full border-s border-white/[0.08] bg-surface-panel flex flex-col overflow-hidden text-xs shadow-2xl'
          : 'w-full h-full bg-surface-panel flex flex-col overflow-hidden text-xs'
      }
    >
      {variant === 'drawer' && onCloseDrawer && (
        <div className="px-3 py-2 border-b border-white/[0.07] bg-surface-well flex items-center justify-between shrink-0">
          <span className="text-xs font-semibold text-ink-primary">
            {tr('Inspector', 'المفتش')} ·{' '}
            <span dir="ltr" className="font-mono text-ink-secondary">
              {glyph.productionName}
            </span>
          </span>
          <button
            type="button"
            data-testid="workspace-inspector-drawer-close"
            aria-label={tr('Close inspector drawer', 'إغلاق لوحة المفتش')}
            onClick={onCloseDrawer}
            className="p-1 studio-btn cursor-pointer"
          >
            <X weight="bold" className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="px-2.5 pt-2 pb-2 border-b border-white/[0.07] bg-surface-panel shrink-0">
        <div className="flex w-full h-[26px] p-[2px] bg-surface-input border border-white/[0.07] rounded-none gap-[2px]">
          <button
            type="button"
            data-testid="workspace-tab-layers"
            onClick={() => onSetInspectorTab('layers')}
            className={`flex-1 min-w-0 h-full px-1 rounded-none text-[10.5px] cursor-pointer truncate transition-all duration-150 ${
              inspectorTab === 'layers'
                ? 'bg-surface-raised text-ink-bright font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.28)]'
                : 'bg-transparent text-ink-muted font-medium hover:text-ink-primary hover:bg-white/[0.04]'
            }`}
          >
            {tr('Layers', 'الطبقات')}
          </button>
          <button
            type="button"
            data-testid="workspace-tab-transform"
            onClick={() => onSetInspectorTab('transform')}
            className={`flex-1 min-w-0 h-full px-1 rounded-none text-[10.5px] cursor-pointer truncate transition-all duration-150 ${
              inspectorTab === 'transform'
                ? 'bg-surface-raised text-ink-bright font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.28)]'
                : 'bg-transparent text-ink-muted font-medium hover:text-ink-primary hover:bg-white/[0.04]'
            }`}
          >
            {tr('Transform', 'التحويل')}
          </button>
          <button
            type="button"
            data-testid="workspace-tab-anchors"
            onClick={() => onSetInspectorTab('anchors')}
            className={`flex-1 min-w-0 h-full px-1 rounded-none text-[10.5px] cursor-pointer truncate transition-all duration-150 ${
              inspectorTab === 'anchors'
                ? 'bg-surface-raised text-ink-bright font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.28)]'
                : 'bg-transparent text-ink-muted font-medium hover:text-ink-primary hover:bg-white/[0.04]'
            }`}
          >
            {tr('Anchors', 'المرتكزات')} ({glyph.anchors.length})
          </button>
          <button
            type="button"
            data-testid="workspace-tab-guides-snap"
            onClick={() => onSetInspectorTab('guides_snap')}
            className={`flex-1 min-w-0 h-full px-1 rounded-none text-[10.5px] cursor-pointer truncate transition-all duration-150 ${
              inspectorTab === 'guides_snap'
                ? 'bg-surface-raised text-ink-bright font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.28)]'
                : 'bg-transparent text-ink-muted font-medium hover:text-ink-primary hover:bg-white/[0.04]'
            }`}
          >
            {tr('Guides', 'الإرشاد')}
          </button>
        </div>
      </div>

      <div
        data-testid="workspace-inspector-summary"
        className="px-3 py-2 border-b border-white/[0.07] bg-surface-well shrink-0 space-y-1"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-baseline gap-1.5">
            <span dir="ltr" className="font-mono text-[11.5px] font-semibold text-ink-primary truncate">
              {glyph.productionName}
            </span>
            <span dir="ltr" className="text-[10px] font-mono text-ink-subtle shrink-0">
              {glyph.unicode ?? glyph.openTypeFeature ?? 'GSUB'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[10px] font-medium whitespace-nowrap ${statusToneClass}`}>
              {statusText}
            </span>
            <span className="text-[15px] leading-none font-arabic-specimen text-ink-primary" dir="rtl">
              {glyph.referenceDisplay}
            </span>
          </div>
        </div>
        <div
          className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-ink-muted"
          dir="ltr"
        >
          <span>AW <strong className="text-ink-secondary font-medium">{glyph.metrics.advanceWidth}</strong></span>
          <span>LSB <strong className="text-ink-secondary font-medium">{glyph.metrics.leftSideBearing}</strong></span>
          <span>RSB <strong className="text-ink-secondary font-medium">{glyph.metrics.rightSideBearing}</strong></span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
        <Suspense fallback={<InspectorTabSkeleton />}>
        {inspectorTab === 'layers' ? (
          <InspectorLayersTab
            project={project}
            glyph={glyph}
            editableGraph={editableGraph}
            selectedNodeIds={selectedNodeIds}
            selectedComponentId={props.selectedComponentId}
            selectedAnchorId={selectedAnchorId}
            allGuides={allGuides}
            pinnedRulers={props.pinnedRulers}
            showGrid={project.snapPreferences.showGrid}
            showDimensions={props.showDimensions}
            showReferenceGhost={props.showReferenceGhost}
            showContextPreview={props.showContextPreview}
            showMarkCloud={props.showMarkCloud}
            onSelectContourNodes={props.onSelectContourNodes}
            onUpdateContourMeta={props.onUpdateContourMeta}
            onSoloContour={props.onSoloContour}
            onBatchContourLayers={props.onBatchContourLayers}
            onReorderContour={props.onReorderContour}
            onMoveContourToIndex={props.onMoveContourToIndex}
            onGroupContours={props.onGroupContours}
            onUngroupContours={props.onUngroupContours}
            onReverseSingleContour={props.onReverseSingleContour}
            onDuplicateSingleContour={props.onDuplicateSingleContour}
            onDeleteSingleContour={props.onDeleteSingleContour}
            onCopyForegroundToBackground={props.onCopyForegroundToBackground}
            onSwapForegroundAndBackground={props.onSwapForegroundAndBackground}
            onClearBackgroundLayer={props.onClearBackgroundLayer}
            onToggleBackgroundVisible={props.onToggleBackgroundVisible}
            onSetBackgroundOpacity={props.onSetBackgroundOpacity}
            onUploadTracingImage={props.onUploadTracingImage}
            onUpdateTracingImage={props.onUpdateTracingImage}
            onResetTracingImagePlacement={props.onResetTracingImagePlacement}
            onClearTracingImage={props.onClearTracingImage}
            onSelectComponentId={props.onSelectComponentId}
            onSelectGlyph={props.onSelectGlyph}
            onUpdateGlyph={props.onUpdateGlyph}
            onRecordHistoryPoint={props.onRecordHistoryPoint}
            onSelectAnchorId={props.onSelectAnchorId}
            onUpdateGuide={props.onUpdateGuide}
            onDeleteGuide={props.onDeleteGuide}
            onToggleGrid={props.onToggleGrid}
            onToggleDimensions={props.onToggleDimensions}
            onToggleReferenceGhost={props.onToggleReferenceGhost}
            onToggleContextPreview={props.onToggleContextPreview}
            onToggleMarkCloud={props.onToggleMarkCloud}
            onTogglePinnedRulerVisible={props.onTogglePinnedRulerVisible}
            onDeletePinnedRuler={props.onDeletePinnedRuler}
            onClearAllPinnedRulers={props.onClearAllPinnedRulers}
            onConvertRulerToGuide={props.onConvertRulerToGuide}
            measurementCaliper={props.measurementCaliper}
            caliperVisible={props.caliperVisible}
            onToggleCaliperVisible={props.onToggleCaliperVisible}
            onClearCaliper={props.onClearCaliper}
          />
        ) : inspectorTab === 'transform' ? (
          <InspectorTransformTab
            project={project}
            glyph={glyph}
            effectiveTool={effectiveTool}
            editableGraph={editableGraph}
            isNodeEditingMode={isNodeEditingMode}
            selectedNodeIds={selectedNodeIds}
            selectedObjectIds={props.selectedObjectIds}
            totalNodesCount={totalNodesCount}
            singleSelectedNode={singleSelectedNode}
            transformedBounds={transformedBounds}
            confirmRemove={confirmRemove}
            windingReport={windingReport}
            calligraphySettings={props.calligraphySettings}
            onSetCalligraphySettings={props.onSetCalligraphySettings}
            onApplyCalligraphyPreset={props.onApplyCalligraphyPreset}
            penDrawMode={props.penDrawMode}
            onSetPenDrawMode={props.onSetPenDrawMode}
            penSpineBaseWidth={props.penSpineBaseWidth}
            onSetPenSpineBaseWidth={props.onSetPenSpineBaseWidth}
            onOpenAnchorsTab={() => onSetInspectorTab('anchors')}
            onConvertNodesType={props.onConvertNodesType}
            onBalanceHandles={props.onBalanceHandles}
            onDeleteSelectedNodes={props.onDeleteSelectedNodes}
            onAlignSelectedNodes={props.onAlignSelectedNodes}
            onUpdateSelectedNodeCoord={props.onUpdateSelectedNodeCoord}
            onResetTransform={props.onResetTransform}
            onReverseContour={props.onReverseContour}
            onAutoFixWinding={props.onAutoFixWinding}
            onAlignOutline={props.onAlignOutline}
            onTransformInputChange={props.onTransformInputChange}
            onMetricInputChange={props.onMetricInputChange}
            selectedComponentId={props.selectedComponentId}
            onSelectComponentId={props.onSelectComponentId}
            onSelectGlyph={props.onSelectGlyph}
            onSnapOutlineToBaselineAndLsb={props.onSnapOutlineToBaselineAndLsb}
            onUpdateGlyph={props.onUpdateGlyph}
            onApplySmartDotComponents={props.onApplySmartDotComponents}
            onRecordHistoryPoint={props.onRecordHistoryPoint}
            onOpenImportModal={props.onOpenImportModal}
            onSetGlyphStatus={props.onSetGlyphStatus}
            onRemoveArtwork={props.onRemoveArtwork}
            onSetConfirmRemove={props.onSetConfirmRemove}
            onGeometryTransform={props.onGeometryTransform}
            onDuplicateSelection={props.onDuplicateSelection}
            onAddExtrema={props.onAddExtrema}
            onRoundCoordinates={props.onRoundCoordinates}
            onRetractHandles={props.onRetractHandles}
            onUnionContours={props.onUnionContours}
            onBooleanOp={props.onBooleanOp}
            simplifyActive={props.simplifyActive}
            onToggleSimplify={props.onToggleSimplify}
            expandStrokeActive={props.expandStrokeActive}
            onToggleExpandStroke={props.onToggleExpandStroke}
            showCurvatureComb={props.showCurvatureComb}
            onToggleCurvatureComb={props.onToggleCurvatureComb}
            curveDiagnostics={props.curveDiagnostics}
            outlineTopologyStats={props.outlineTopologyStats}
            lastUnionSummary={props.lastUnionSummary}
            fontLiveSpines={props.fontLiveSpines}
            selectedSpineId={props.selectedSpineId}
            selectedWidthStopId={props.selectedWidthStopId}
            onSelectSpineId={props.onSelectSpineId}
            onSelectWidthStopId={props.onSelectWidthStopId}
            onSelectWidthTool={props.onSelectWidthTool}
            onStartDrawLiveSpine={props.onStartDrawLiveSpine}
            onContinueLiveSpine={props.onContinueLiveSpine}
            onUpdateLiveSpine={props.onUpdateLiveSpine}
            onApplySpinePreset={props.onApplySpinePreset}
            onFlipSpineProfile={props.onFlipSpineProfile}
            onBakeLiveSpine={props.onBakeLiveSpine}
            onDeleteLiveSpine={props.onDeleteLiveSpine}
            onConvertOpenContourToLiveSpine={props.onConvertOpenContourToLiveSpine}
            onScaleProjectLiveSpinesWeight={props.onScaleProjectLiveSpinesWeight}
            onSyncProjectQalamStyle={props.onSyncProjectQalamStyle}
          />
        ) : inspectorTab === 'anchors' ? (
          <InspectorAnchorsTab
            project={project}
            glyph={glyph}
            selectedAnchorId={selectedAnchorId}
            placementAnchorClass={placementAnchorClass}
            previewPartnerGlyphId={previewPartnerGlyphId}
            previewPartnerGlyph={previewPartnerGlyph}
            previewPartnerCandidates={previewPartnerCandidates}
            markAttachmentPreview={markAttachmentPreview}
            showMarkCloud={props.showMarkCloud}
            markCloudOverlay={props.markCloudOverlay}
            onToggleMarkCloud={props.onToggleMarkCloud}
            stackedDiacritic={props.stackedDiacritic}
            isMarkGlyph={isMarkGlyph}
            onUpdateGlyph={props.onUpdateGlyph}
            onRecordHistoryPoint={props.onRecordHistoryPoint}
            onSelectAnchorId={props.onSelectAnchorId}
            onSetPlacementAnchorClass={props.onSetPlacementAnchorClass}
            onSetPreviewPartnerGlyphId={props.onSetPreviewPartnerGlyphId}
          />
        ) : (
          <InspectorGuidesSnapTab
            project={project}
            allGuides={allGuides}
            newGuideDraft={newGuideDraft}
            pixelsPerUnit={props.pixelsPerUnit}
            onToggleMasterSnap={props.onToggleMasterSnap}
            onUpdateSnapPreferences={props.onUpdateSnapPreferences}
            onToggleSnapTarget={props.onToggleSnapTarget}
            onMoveSnapPriority={props.onMoveSnapPriority}
            onSetNewGuideDraft={props.onSetNewGuideDraft}
            onAddGuideManual={props.onAddGuideManual}
            onUpdateGuide={props.onUpdateGuide}
            onDeleteGuide={props.onDeleteGuide}
          />
        )}
        </Suspense>
      </div>
    </aside>
  );
}
