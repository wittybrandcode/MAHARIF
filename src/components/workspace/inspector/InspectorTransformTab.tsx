import { Suspense, useEffect, useMemo, useState } from 'react';
import {
  AlignBottomSimple,
  AlignCenterHorizontalSimple,
  AlignLeftSimple,
  AlignRightSimple,
  ArrowCounterClockwise,
  ArrowsLeftRight,
  CaretRight,
  Crosshair,
  LinkBreak,
  LinkSimple,
  SlidersHorizontal,
  UploadSimple,
} from '@phosphor-icons/react';
import type {
  ApplySmartDotsOptions,
  ApplySmartDotsResult,
} from '../../../domain/arabicSmartTools';
import {
  buildGlyphLookupMap,
  glyphHasComponents,
  glyphHasResolvedArtwork,
} from '../../../domain/componentResolver';
import type { EditableGlyphGraph, EditableNode, NodeType } from '../../../domain/nodeToolEngine';
import type { GlyphWindingReport } from '../../../domain/pathGeometry';
import type {
  BooleanOperationKind,
  CalligraphicNibSettings,
  CalligraphicPresetId,
  CurveDiagnosticsReport,
} from '../../../domain/proVectorTools';
import {
  canLinkGlyphMetric,
  formatMetricLinkExpression,
  type MetricLinkSide,
} from '../../../domain/metricsLinking';
import type {
  BoundingBox,
  FontProject,
  GlyphDefinition,
  GlyphStatus,
  LiveSpineStroke,
} from '../../../domain/types';
import type { SpinePresetId } from '../../../domain/vector/liveSpineEngine';
import type { ProjectLiveSpineStylePatch } from '../../../domain/vector/liveSpineSync';
import { resolveWorkspaceInspectorContext } from '../../../domain/workspaceContextModel';
import type { OutlineAlignmentCommand } from '../../../domain/workspaceEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { lazyWithRetry } from '../../../services/lazyWithRetry';
import { StudioTooltip } from '../../StudioTooltip';
import { NumericScrubberInput } from '../../ui/NumericScrubberInput';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioSelect } from '../../ui/StudioSelect';
import type { ActiveTool } from '../workspaceTypes';
import { InspectorComponentsSection } from './InspectorComponentsSection';
import { InspectorNodeActions } from './InspectorNodeActions';
import { InspectorQalamStrokePanel } from './InspectorQalamStrokePanel';
import { InspectorSecondaryAccordions } from './InspectorSecondaryAccordions';

const LiveSpineInspectorSection = lazyWithRetry(() =>
  import('./LiveSpineInspectorSection').then((m) => ({ default: m.LiveSpineInspectorSection })),
);

interface InspectorTransformTabProps {
  project: FontProject;
  glyph: GlyphDefinition;
  effectiveTool: ActiveTool;
  editableGraph: EditableGlyphGraph | null;
  isNodeEditingMode: boolean;
  selectedNodeIds: string[];
  selectedObjectIds: string[];
  totalNodesCount: number;
  singleSelectedNode: EditableNode | null;
  transformedBounds: BoundingBox | null;
  confirmRemove: boolean;
  windingReport: GlyphWindingReport | null;
  calligraphySettings: CalligraphicNibSettings;
  onSetCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  onApplyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
  penDrawMode: 'contour' | 'live_spine';
  onSetPenDrawMode: (mode: 'contour' | 'live_spine') => void;
  penSpineBaseWidth: number;
  onSetPenSpineBaseWidth: (width: number) => void;
  onOpenAnchorsTab: () => void;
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
  selectedComponentId: string | null;
  onSelectComponentId: (id: string | null) => void;
  onSelectGlyph: (glyphId: string) => void;
  onSnapOutlineToBaselineAndLsb: () => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onApplySmartDotComponents?: (options: ApplySmartDotsOptions) => ApplySmartDotsResult | null;
  onRecordHistoryPoint: () => void;
  onOpenImportModal: (glyphId: string) => void;
  onSetGlyphStatus: (glyphId: string, status: GlyphStatus) => void;
  onRemoveArtwork: (glyphId: string) => void;
  onSetConfirmRemove: (confirm: boolean) => void;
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

export function InspectorTransformTab(props: InspectorTransformTabProps) {
  const {
    project,
    glyph,
    effectiveTool,
    isNodeEditingMode,
    selectedNodeIds,
    selectedObjectIds,
    totalNodesCount,
    singleSelectedNode,
    transformedBounds,
    confirmRemove,
    windingReport,
    calligraphySettings,
    onSetCalligraphySettings,
    onApplyCalligraphyPreset,
    penDrawMode,
    onSetPenDrawMode,
    penSpineBaseWidth,
    onSetPenSpineBaseWidth,
    onOpenAnchorsTab,
    onConvertNodesType,
    onBalanceHandles,
    onDeleteSelectedNodes,
    onAlignSelectedNodes,
    onUpdateSelectedNodeCoord,
    onResetTransform,
    onReverseContour,
    onAutoFixWinding,
    onAlignOutline,
    onTransformInputChange,
    onMetricInputChange,
    selectedComponentId,
    onSelectComponentId,
    onSelectGlyph,
    onSnapOutlineToBaselineAndLsb,
    onUpdateGlyph,
    onRecordHistoryPoint,
    onOpenImportModal,
    onSetGlyphStatus,
    onRemoveArtwork,
    onSetConfirmRemove,
    onGeometryTransform,
    onDuplicateSelection,
    onAddExtrema,
    onRoundCoordinates,
    onRetractHandles,
    onUnionContours,
    onBooleanOp,
    simplifyActive,
    onToggleSimplify,
    expandStrokeActive,
    onToggleExpandStroke,
    showCurvatureComb,
    onToggleCurvatureComb,
    curveDiagnostics,
    outlineTopologyStats,
    lastUnionSummary,
  } = props;

  const { locale, tr } = useUiLocale();
  const [showAllOverride, setShowAllOverride] = useState(false);
  const [metricLinksOpen, setMetricLinksOpen] = useState(false);

  const contextPlan = useMemo(
    () =>
      resolveWorkspaceInspectorContext({
        effectiveTool,
        hasOutlineAsset: Boolean(glyph.asset),
        selectedNodeCount: selectedNodeIds.length,
        selectedObjectCount: selectedObjectIds.length,
        hasLiveSpines: props.fontLiveSpines.length > 0,
        showAllOverride,
      }),
    [
      effectiveTool,
      glyph.asset,
      props.fontLiveSpines.length,
      selectedNodeIds.length,
      selectedObjectIds.length,
      showAllOverride,
    ],
  );

  const [transformAccordionOpen, setTransformAccordionOpen] = useState(
    contextPlan.defaultTransformExpanded,
  );

  useEffect(() => {
    setTransformAccordionOpen(contextPlan.defaultTransformExpanded);
  }, [contextPlan.defaultTransformExpanded, isNodeEditingMode]);

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );
  const hasComponents = glyphHasComponents(glyph);
  const hasResolvedArtwork = glyphHasResolvedArtwork(glyph, glyphsById);
  const lsbLinkExpr = formatMetricLinkExpression(glyph.metrics.lsbLink, glyphsById);
  const rsbLinkExpr = formatMetricLinkExpression(glyph.metrics.rsbLink, glyphsById);
  const hasMetricLinks = Boolean(lsbLinkExpr || rsbLinkExpr);

  const linkCandidateGlyphs = useMemo(
    () =>
      [...project.glyphs].sort((a, b) => {
        const aDrawn = glyphHasResolvedArtwork(a, glyphsById) ? 0 : 1;
        const bDrawn = glyphHasResolvedArtwork(b, glyphsById) ? 0 : 1;
        if (aDrawn !== bDrawn) return aDrawn - bDrawn;
        return a.productionName.localeCompare(b.productionName);
      }),
    [glyphsById, project.glyphs],
  );

  const handleUpdateSideLink = (side: MetricLinkSide, sourceGlyphId: string) => {
    const linkField = side === 'lsb' ? 'lsbLink' : 'rsbLink';
    onRecordHistoryPoint();
    if (!sourceGlyphId) {
      onUpdateGlyph(glyph.id, {
        metrics: { ...glyph.metrics, [linkField]: null },
      });
      return;
    }
    if (!canLinkGlyphMetric(glyphsById, glyph.id, side, sourceGlyphId)) return;
    onUpdateGlyph(glyph.id, {
      metrics: {
        ...glyph.metrics,
        [linkField]: {
          sourceGlyphId,
          offset: glyph.metrics[linkField]?.offset ?? 0,
        },
      },
    });
  };

  const hasLiveSpinesOrOpenContours = useMemo(() => {
    if (props.fontLiveSpines.length > 0) return true;
    if (
      props.editableGraph?.contours.some(
        (c) => !c.closed && !c.layerMeta?.sourceSpineId && c.nodes.length >= 2,
      )
    ) {
      return true;
    }
    return false;
  }, [props.editableGraph, props.fontLiveSpines.length]);

  const m = project.metrics;

  return (
    <div data-testid="inspector-contextual-body" data-inspector-context={contextPlan.mode} className="space-y-3">
      {/* Contextual Mode Indicator + Quiet Expand-All Toggle */}
      <div
        data-testid="inspector-context-header"
        className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.06]"
      >
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-ink-secondary">
          <span
            aria-hidden="true"
            className="w-1.5 h-1.5 bg-accent-primary shrink-0"
          />
          <span>{tr(contextPlan.badgeEn, contextPlan.badgeAr)}</span>
        </span>
        <button
          type="button"
          data-testid="inspector-show-all-toggle"
          aria-pressed={showAllOverride}
          onClick={() => setShowAllOverride((prev) => !prev)}
          className={`inline-flex items-center gap-1 h-[20px] px-1.5 rounded-none text-[10px] transition-colors cursor-pointer ${
            showAllOverride
              ? 'bg-accent-primary/[0.14] border border-accent-primary/35 text-accent-soft font-medium'
              : 'text-ink-muted hover:text-ink-bright hover:bg-white/[0.05]'
          }`}
        >
          <SlidersHorizontal weight="regular" className="w-3 h-3 shrink-0" />
          <span>{showAllOverride ? tr('Focused', 'مركّز') : tr('All', 'الكل')}</span>
        </button>
      </div>

      {/* 1. STROKE / QALAM / LIVE SPINE CONTEXT */}
      {contextPlan.showStrokePanel && (
        <div className="space-y-3">
          {(effectiveTool === 'pen' || effectiveTool === 'calligraphy') && (
            <InspectorQalamStrokePanel
              effectiveTool={effectiveTool}
              calligraphySettings={calligraphySettings}
              onSetCalligraphySettings={onSetCalligraphySettings}
              onApplyCalligraphyPreset={onApplyCalligraphyPreset}
              penDrawMode={penDrawMode}
              onSetPenDrawMode={onSetPenDrawMode}
              penSpineBaseWidth={penSpineBaseWidth}
              onSetPenSpineBaseWidth={onSetPenSpineBaseWidth}
            />
          )}

          {(effectiveTool === 'width' || hasLiveSpinesOrOpenContours) && (
            <Suspense
              fallback={
                <div className="h-20 bg-surface-base border border-white/[0.06] rounded-none animate-pulse" />
              }
            >
              <LiveSpineInspectorSection
                project={project}
                effectiveTool={effectiveTool}
                editableGraph={props.editableGraph}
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
            </Suspense>
          )}
        </div>
      )}

      {/* 2. BEZIER NODE CONTEXT */}
      {contextPlan.showNodePanel && (
        <InspectorNodeActions
          selectedNodeIds={selectedNodeIds}
          totalNodesCount={totalNodesCount}
          singleSelectedNode={singleSelectedNode}
          onConvertNodesType={onConvertNodesType}
          onBalanceHandles={onBalanceHandles}
          onDeleteSelectedNodes={onDeleteSelectedNodes}
          onAlignSelectedNodes={onAlignSelectedNodes}
          onUpdateSelectedNodeCoord={onUpdateSelectedNodeCoord}
          onAddExtrema={onAddExtrema}
          onRoundCoordinates={onRoundCoordinates}
          onRetractHandles={onRetractHandles}
        />
      )}

      {contextPlan.mode === 'nodes' && !glyph.asset && (
        <div className="p-2.5 bg-surface-well border border-white/[0.07] text-[11px] text-ink-muted leading-relaxed">
          {tr(
            'Draw with Pen (P) or Arabic Qalam (Q), or import an SVG outline to edit Bezier nodes.',
            'ارسم بالقلم (P) أو القصبة العربية (Q) أو استورد مسار SVG لتعديل العقد.',
          )}
        </div>
      )}

      {/* 3. SELECTION TRANSFORM & ALIGNMENT (only when an object/shape is active or All override) */}
      {contextPlan.showTransformSection && (
        <div data-testid="inspector-transform-section" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="inspector-transform-toggle"
              onClick={() => setTransformAccordionOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-secondary hover:text-white cursor-pointer"
            >
              <CaretRight
                weight="fill"
                className={`w-3 h-3 text-accent-primary transition-transform ${
                  transformAccordionOpen ? 'rotate-90' : locale === 'ar' ? 'rotate-180' : ''
                }`}
              />
              <span>{tr('Transform & Alignment', 'التحويل والمحاذاة')}</span>
            </button>
            {glyph.asset && (
              <StudioTooltip label={tr('Reset Offset & Scale', 'إعادة ضبط الإزاحة والمقياس')} side="left">
                <button
                  type="button"
                  onClick={onResetTransform}
                  aria-label={tr('Reset Offset and Scale', 'إعادة ضبط الإزاحة والمقياس')}
                  className="studio-btn p-1 rounded-none cursor-pointer"
                >
                  <ArrowCounterClockwise weight="fill" className="w-3.5 h-3.5" />
                </button>
              </StudioTooltip>
            )}
          </div>

          {transformAccordionOpen &&
            (glyph.asset ? (
              <div className="space-y-2">
                <div
                  dir="ltr"
                  data-testid="workspace-align-strip"
                  className="studio-segmented flex w-full h-6"
                >
                  <StudioTooltip
                    label={tr(
                      `Align to Left Bearing (${m.defaultSideBearing}u)`,
                      `محاذاة إلى الهامش الأيسر (${m.defaultSideBearing}u)`,
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-align-lsb"
                      onClick={() => onAlignOutline('align_lsb')}
                      aria-label={tr('Align to Left Bearing', 'محاذاة إلى الهامش الأيسر')}
                      className="flex-1 h-full flex items-center justify-center bg-transparent text-ink-secondary hover:bg-line-subtle hover:text-white cursor-pointer"
                    >
                      <AlignLeftSimple weight="regular" className="w-[13px] h-[13px]" />
                    </button>
                  </StudioTooltip>
                  <StudioTooltip
                    label={tr(
                      'Center Horizontally in Advance Width',
                      'توسيط أفقي داخل عرض التقدم',
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-align-center"
                      onClick={() => onAlignOutline('center_horizontal')}
                      aria-label={tr('Center in Advance Width', 'توسيط في عرض التقدم')}
                      className="flex-1 h-full flex items-center justify-center bg-transparent text-ink-secondary hover:bg-line-subtle hover:text-white cursor-pointer"
                    >
                      <AlignCenterHorizontalSimple weight="regular" className="w-[13px] h-[13px]" />
                    </button>
                  </StudioTooltip>
                  <StudioTooltip
                    label={tr(
                      `Align to Right Bearing (${m.defaultSideBearing}u)`,
                      `محاذاة إلى الهامش الأيمن (${m.defaultSideBearing}u)`,
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-align-rsb"
                      onClick={() => onAlignOutline('align_rsb')}
                      aria-label={tr('Align to Right Bearing', 'محاذاة إلى الهامش الأيمن')}
                      className="flex-1 h-full flex items-center justify-center bg-transparent text-ink-secondary hover:bg-line-subtle hover:text-white cursor-pointer"
                    >
                      <AlignRightSimple weight="regular" className="w-[13px] h-[13px]" />
                    </button>
                  </StudioTooltip>
                  <StudioTooltip
                    label={tr(
                      `Balance LSB & RSB (${m.defaultSideBearing}u) & Fit AW`,
                      `موازنة الهوامش (${m.defaultSideBearing}u) وضبط العرض`,
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-align-balance"
                      onClick={() => onAlignOutline('balance_bearings')}
                      aria-label={tr('Balance Side Bearings', 'موازنة الهوامش الجانبية')}
                      className="flex-1 h-full flex items-center justify-center bg-transparent text-ink-secondary hover:bg-line-subtle hover:text-accent-primary cursor-pointer"
                    >
                      <ArrowsLeftRight weight="regular" className="w-[13px] h-[13px]" />
                    </button>
                  </StudioTooltip>
                  <StudioTooltip
                    label={tr('Snap Bottom to Baseline (0u)', 'محاذاة الأسفل لخط الأساس (0u)')}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-align-baseline"
                      onClick={() => onAlignOutline('snap_baseline')}
                      aria-label={tr('Snap Bottom to Baseline', 'محاذاة لخط الأساس')}
                      className="flex-1 h-full flex items-center justify-center bg-transparent text-ink-secondary hover:bg-line-subtle hover:text-white cursor-pointer"
                    >
                      <AlignBottomSimple weight="regular" className="w-[13px] h-[13px]" />
                    </button>
                  </StudioTooltip>
                  <StudioTooltip
                    label={tr(
                      `Fit Height to Arabic Body (${m.arabicBodyHeight}u)`,
                      `ملاءمة الارتفاع لجسم الحرف (${m.arabicBodyHeight}u)`,
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-align-body"
                      onClick={() => onAlignOutline('fit_arabic_body')}
                      aria-label={tr('Fit Arabic Body Height', 'ملاءمة ارتفاع جسم الحرف')}
                      className="h-full px-1.5 text-[10px] font-mono bg-transparent text-ink-secondary hover:bg-line-subtle hover:text-accent-primary cursor-pointer"
                    >
                      {tr('Body', 'الجسم')}
                    </button>
                  </StudioTooltip>
                  <StudioTooltip
                    label={tr(
                      `Fit Height to Ascender (${m.ascender}u)`,
                      `ملاءمة الارتفاع للصاعد (${m.ascender}u)`,
                    )}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid="workspace-align-ascender"
                      onClick={() => onAlignOutline('fit_ascender')}
                      aria-label={tr('Fit Ascender Height', 'ملاءمة ارتفاع الصاعد')}
                      className="h-full px-1.5 text-[10px] font-mono bg-transparent text-ink-secondary hover:bg-line-subtle hover:text-accent-primary cursor-pointer"
                    >
                      {tr('Asc', 'الصاعد')}
                    </button>
                  </StudioTooltip>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['offsetX', tr('Offset X', 'إزاحة X'), 'X', 1, 0],
                      ['offsetY', tr('Offset Y', 'إزاحة Y'), 'Y', 1, 0],
                      ['scaleX', tr('Scale X', 'مقياس X'), 'SX', 0.05, 2],
                      ['scaleY', tr('Scale Y', 'مقياس Y'), 'SY', 0.05, 2],
                    ] as const
                  ).map(([field, label, prefix, step, decimals]) => (
                    <NumericScrubberInput
                      key={field}
                      id={`ws-${field}`}
                      label={label}
                      prefix={prefix}
                      layout="inline"
                      size="xs"
                      step={step}
                      decimals={decimals}
                      value={glyph.metrics[field]}
                      onValueChange={(raw) => onTransformInputChange(field, raw)}
                    />
                  ))}
                </div>

                <label className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary cursor-pointer">
                  <span>{tr('Lock aspect (Shift)', 'قفل النسبة (Shift)')}</span>
                  <StudioCheckbox
                    checked={glyph.metrics.lockAspectRatio}
                    onChange={(e) => {
                      onRecordHistoryPoint();
                      onUpdateGlyph(glyph.id, {
                        metrics: {
                          ...glyph.metrics,
                          lockAspectRatio: e.target.checked,
                        },
                      });
                    }}
                  />
                </label>

                <StudioTooltip
                  label={tr(
                    `Align outline bottom to baseline & LSB (${m.defaultSideBearing}u)`,
                    `محاذاة أسفل الرسم لخط الأساس والهامش (${m.defaultSideBearing}u)`,
                  )}
                  side="left"
                >
                  <button
                    type="button"
                    onClick={onSnapOutlineToBaselineAndLsb}
                    className="studio-btn-elevated w-full h-6 text-[11px] font-semibold rounded-none cursor-pointer"
                  >
                    {tr(
                      `Snap Baseline & LSB (${m.defaultSideBearing}u)`,
                      `محاذاة للأساس والهامش (${m.defaultSideBearing}u)`,
                    )}
                  </button>
                </StudioTooltip>
              </div>
            ) : (
              <div className="py-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                <span>
                  {hasComponents
                    ? tr('Composite glyph (linked components)', 'حرف مركب (مكونات مرتبطة)')
                    : tr('Empty slot', 'خانة فارغة')}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenImportModal(glyph.id)}
                  className="studio-btn-active inline-flex items-center gap-1 px-2.5 h-6 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap"
                >
                  <UploadSimple weight="bold" className="w-3 h-3" />
                  {hasComponents ? tr('Import SVG', 'استيراد SVG') : tr('Import', 'استيراد')}
                </button>
              </div>
            ))}
        </div>
      )}

      {/* 4. GLYPH METRICS SUMMARY (Idle / Selection / All) */}
      {contextPlan.showHorizontalMetrics && (
        <div
          data-testid="inspector-idle-metrics-summary"
          className={`space-y-2.5 ${contextPlan.showTransformSection ? 'pt-3 border-t border-white/[0.07]' : ''}`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
              {tr('Horizontal Metrics', 'المقاييس الأفقية')}
            </h3>
            <div className="flex items-center gap-1">
              {!glyph.asset && !contextPlan.showTransformSection && (
                <button
                  type="button"
                  onClick={() => onOpenImportModal(glyph.id)}
                  className="studio-btn inline-flex items-center gap-1 h-[20px] px-1.5 text-[10px] text-accent-soft hover:text-ink-bright rounded-none cursor-pointer"
                >
                  <UploadSimple weight="bold" className="w-2.5 h-2.5" />
                  <span>{tr('Import SVG', 'استيراد')}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="workspace-metric-links-toggle"
                aria-expanded={metricLinksOpen || hasMetricLinks}
                onClick={() => setMetricLinksOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1 h-[20px] px-1.5 text-[10px] font-mono rounded-none border cursor-pointer ${
                  hasMetricLinks
                    ? 'bg-[#152431] border-status-info text-status-info'
                    : 'studio-btn text-ink-secondary hover:text-status-info'
                }`}
              >
                <LinkSimple weight="bold" className="w-2.5 h-2.5" />
                <span>{hasMetricLinks ? tr('Linked', 'مرتبط') : tr('Link', 'ربط')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['advanceWidth', tr('Width', 'العرض')],
                ['leftSideBearing', 'LSB'],
                ['rightSideBearing', 'RSB'],
              ] as const
            ).map(([field, label]) => (
              <NumericScrubberInput
                key={field}
                id={`ws-${field}`}
                label={label}
                layout="stacked"
                size="xs"
                step={field === 'advanceWidth' ? 10 : 5}
                min={field === 'advanceWidth' ? 0 : undefined}
                unit="u"
                value={glyph.metrics[field]}
                onValueChange={(raw) => onMetricInputChange(field, raw)}
              />
            ))}
          </div>

          {(metricLinksOpen || hasMetricLinks) && (
            <div
              data-testid="workspace-metric-links-panel"
              className="p-2 bg-surface-well border border-line-default space-y-1.5"
            >
              {(
                [
                  ['lsb', 'LSB', glyph.metrics.lsbLink ?? null, lsbLinkExpr],
                  ['rsb', 'RSB', glyph.metrics.rsbLink ?? null, rsbLinkExpr],
                ] as const
              ).map(([side, label, currentLink, expr]) => (
                <div key={side} className="flex items-center gap-1.5" dir="ltr">
                  <span className="w-7 text-[10px] font-mono font-bold text-status-info shrink-0">
                    {label}
                  </span>
                  <StudioSelect
                    size="2xs"
                    wrapperClassName="flex-1 min-w-0"
                    aria-label={tr(`Workspace ${label} link source`, `مرجع ربط ${label}`)}
                    value={currentLink?.sourceGlyphId ?? ''}
                    onChange={(e) => handleUpdateSideLink(side, e.target.value)}
                    className="w-full font-mono text-[10px]"
                  >
                    <option value="">{tr('Manual', 'يدوي')}</option>
                    {linkCandidateGlyphs.map((cand) => {
                      if (!canLinkGlyphMetric(glyphsById, glyph.id, side, cand.id)) return null;
                      return (
                        <option key={cand.id} value={cand.id}>
                          ={cand.productionName}
                        </option>
                      );
                    })}
                  </StudioSelect>
                  {expr && (
                    <button
                      type="button"
                      aria-label={tr(`Unlink ${label}`, `فك ربط ${label}`)}
                      onClick={() => handleUpdateSideLink(side, '')}
                      className="studio-btn w-[22px] h-[22px] flex items-center justify-center text-ink-secondary hover:text-status-danger rounded-none cursor-pointer shrink-0"
                    >
                      <LinkBreak weight="bold" className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {hasResolvedArtwork && (
            <div className="studio-segmented flex w-full h-6">
              {(
                [
                  ['imported', tr('Draft', 'مسودة')],
                  ['needs_review', tr('Review', 'مراجعة')],
                  ['ready', tr('Ready', 'جاهز')],
                ] as const
              ).map(([st, lbl]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onSetGlyphStatus(glyph.id, st)}
                  className={`flex-1 h-full text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    glyph.status === st
                      ? st === 'ready'
                        ? 'bg-accent-primary text-accent-ink'
                        : st === 'needs_review'
                          ? 'bg-status-warn-surface text-status-warn-soft'
                          : 'bg-line-subtle text-white'
                      : 'bg-transparent text-ink-secondary hover:text-white hover:bg-line-subtle'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. QUICK ANCHORS SUMMARY (Idle Overview Mode) */}
      {contextPlan.showQuickAnchorsSummary && (
        <div
          data-testid="inspector-quick-anchors-summary"
          className="px-2.5 py-2 bg-surface-well border border-white/[0.07] flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Crosshair weight="regular" className="w-3.5 h-3.5 text-accent-soft shrink-0" />
            <div className="min-w-0">
              <span className="text-[11px] font-medium text-ink-primary">
                {tr('Anchors', 'المرتكزات')}{' '}
                <span dir="ltr" className="font-mono text-ink-secondary tabular-nums">
                  ({glyph.anchors.length})
                </span>
              </span>
              {glyph.anchors.length > 0 && (
                <div dir="ltr" className="text-[10px] font-mono text-ink-muted truncate">
                  {glyph.anchors.map((a) => a.name).join(' · ')}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            data-testid="inspector-quick-anchors-open"
            onClick={onOpenAnchorsTab}
            className="studio-btn h-6 px-2 text-[10px] font-medium shrink-0 cursor-pointer"
          >
            {glyph.anchors.length > 0 ? tr('Edit', 'تعديل') : tr('Add', 'إضافة')}
          </button>
        </div>
      )}

      {/* 6. LINKED COMPONENTS (Idle / All) */}
      {contextPlan.showComponentsSection && (
        <InspectorComponentsSection
          project={project}
          glyph={glyph}
          selectedComponentId={selectedComponentId}
          onSelectComponentId={onSelectComponentId}
          onSelectGlyph={onSelectGlyph}
          onUpdateGlyph={onUpdateGlyph}
          onApplySmartDotComponents={props.onApplySmartDotComponents}
          onRecordHistoryPoint={onRecordHistoryPoint}
        />
      )}

      {/* 7. CONTEXTUAL SECONDARY DISCLOSURES (always collapsed by default) */}
      {(contextPlan.showGeometryAccordion ||
        contextPlan.showWindingAccordion ||
        contextPlan.showAssetAccordion) && (
        <InspectorSecondaryAccordions
          glyph={glyph}
          transformedBounds={transformedBounds}
          confirmRemove={confirmRemove}
          windingReport={windingReport}
          outlineTopologyStats={outlineTopologyStats}
          lastUnionSummary={lastUnionSummary}
          onReverseContour={onReverseContour}
          onAutoFixWinding={onAutoFixWinding}
          onUnionContours={onUnionContours}
          onBooleanOp={onBooleanOp}
          simplifyActive={simplifyActive}
          onToggleSimplify={onToggleSimplify}
          expandStrokeActive={expandStrokeActive}
          onToggleExpandStroke={onToggleExpandStroke}
          showCurvatureComb={showCurvatureComb}
          onToggleCurvatureComb={onToggleCurvatureComb}
          curveDiagnostics={curveDiagnostics}
          onUpdateGlyph={onUpdateGlyph}
          onOpenImportModal={onOpenImportModal}
          onRemoveArtwork={onRemoveArtwork}
          onSetConfirmRemove={onSetConfirmRemove}
          onGeometryTransform={onGeometryTransform}
          onDuplicateSelection={onDuplicateSelection}
          showGeometry={contextPlan.showGeometryAccordion}
          showWinding={contextPlan.showWindingAccordion}
          showAsset={contextPlan.showAssetAccordion}
        />
      )}
    </div>
  );
}
