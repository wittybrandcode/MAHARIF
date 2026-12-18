import { useEffect, useMemo, useState } from 'react';
import {
  AlignBottomSimple,
  AlignCenterHorizontalSimple,
  AlignLeftSimple,
  AlignRightSimple,
  ArrowCounterClockwise,
  ArrowsLeftRight,
  CaretRight,
  LinkBreak,
  LinkSimple,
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
import type { OutlineAlignmentCommand } from '../../../domain/workspaceEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';
import { NumericScrubberInput } from '../../ui/NumericScrubberInput';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioSelect } from '../../ui/StudioSelect';
import type { ActiveTool } from '../workspaceTypes';
import { InspectorComponentsSection } from './InspectorComponentsSection';
import { InspectorNodeActions } from './InspectorNodeActions';
import { InspectorSecondaryAccordions } from './InspectorSecondaryAccordions';
import { LiveSpineInspectorSection } from './LiveSpineInspectorSection';

interface InspectorTransformTabProps {
  project: FontProject;
  glyph: GlyphDefinition;
  effectiveTool: ActiveTool;
  editableGraph: EditableGlyphGraph | null;
  isNodeEditingMode: boolean;
  selectedNodeIds: string[];
  totalNodesCount: number;
  singleSelectedNode: EditableNode | null;
  transformedBounds: BoundingBox | null;
  confirmRemove: boolean;
  windingReport: GlyphWindingReport | null;
  onConvertNodesType: (targetType?: NodeType) => void;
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
    isNodeEditingMode,
    selectedNodeIds,
    totalNodesCount,
    singleSelectedNode,
    transformedBounds,
    confirmRemove,
    windingReport,
    onConvertNodesType,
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
  const [transformAccordionOpen, setTransformAccordionOpen] = useState(!isNodeEditingMode);
  const [metricLinksOpen, setMetricLinksOpen] = useState(false);

  useEffect(() => {
    setTransformAccordionOpen(!isNodeEditingMode);
  }, [isNodeEditingMode]);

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

  const m = project.metrics;

  return (
    <>
      <LiveSpineInspectorSection
        project={project}
        effectiveTool={props.effectiveTool}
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

      {isNodeEditingMode && (
        <InspectorNodeActions
          selectedNodeIds={selectedNodeIds}
          totalNodesCount={totalNodesCount}
          singleSelectedNode={singleSelectedNode}
          onConvertNodesType={onConvertNodesType}
          onDeleteSelectedNodes={onDeleteSelectedNodes}
          onAlignSelectedNodes={onAlignSelectedNodes}
          onUpdateSelectedNodeCoord={onUpdateSelectedNodeCoord}
          onAddExtrema={onAddExtrema}
          onRoundCoordinates={onRoundCoordinates}
          onRetractHandles={onRetractHandles}
        />
      )}

      <div data-testid="inspector-transform-section" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="inspector-transform-toggle"
            onClick={() => setTransformAccordionOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B8BEC9] hover:text-white cursor-pointer"
          >
            <CaretRight
              weight="fill"
              className={`w-3 h-3 text-[#8CC63F] transition-transform ${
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
                    className="flex-1 h-full flex items-center justify-center bg-transparent text-[#B8BEC9] hover:bg-[#2F3440] hover:text-white cursor-pointer"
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
                    className="flex-1 h-full flex items-center justify-center bg-transparent text-[#B8BEC9] hover:bg-[#2F3440] hover:text-white cursor-pointer"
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
                    className="flex-1 h-full flex items-center justify-center bg-transparent text-[#B8BEC9] hover:bg-[#2F3440] hover:text-white cursor-pointer"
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
                    className="flex-1 h-full flex items-center justify-center bg-transparent text-[#B8BEC9] hover:bg-[#2F3440] hover:text-[#8CC63F] cursor-pointer"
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
                    className="flex-1 h-full flex items-center justify-center bg-transparent text-[#B8BEC9] hover:bg-[#2F3440] hover:text-white cursor-pointer"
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
                    className="h-full px-1.5 text-[10px] font-mono bg-transparent text-[#B8BEC9] hover:bg-[#2F3440] hover:text-[#8CC63F] cursor-pointer"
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
                    className="h-full px-1.5 text-[10px] font-mono bg-transparent text-[#B8BEC9] hover:bg-[#2F3440] hover:text-[#8CC63F] cursor-pointer"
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

              <label className="flex items-center justify-between gap-2 text-[11px] text-[#C7CDD8] cursor-pointer">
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
            <div className="py-1.5 flex items-center justify-between gap-2 text-[11px] text-[#8E95A2]">
              <span>
                {hasComponents
                  ? tr('Composite glyph (linked components)', 'حرف مركب (مكونات مرتبطة)')
                  : tr('Empty slot', 'خانة فارغة')}
              </span>
              <button
                type="button"
                onClick={() => onOpenImportModal(glyph.id)}
                className="studio-btn-active inline-flex items-center gap-1 px-2.5 h-6 text-[11px] font-medium rounded-[5px] cursor-pointer whitespace-nowrap"
              >
                <UploadSimple weight="bold" className="w-3 h-3" />
                {hasComponents ? tr('Import SVG', 'استيراد SVG') : tr('Import', 'استيراد')}
              </button>
            </div>
          ))}
      </div>

      <div className="space-y-2 pt-3 border-t border-white/[0.07]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[10px] font-semibold uppercase tracking-[0.07em] text-[#8E95A2]">
            {tr('Horizontal Metrics', 'المقاييس الأفقية')}
          </h3>
          <button
            type="button"
            data-testid="workspace-metric-links-toggle"
            aria-expanded={metricLinksOpen || hasMetricLinks}
            onClick={() => setMetricLinksOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1 h-[20px] px-1.5 text-[10px] font-mono rounded-none border cursor-pointer ${
              hasMetricLinks
                ? 'bg-[#152431] border-[#38BDF8] text-[#38BDF8]'
                : 'studio-btn text-[#9BA2B0] hover:text-[#38BDF8]'
            }`}
          >
            <LinkSimple weight="bold" className="w-2.5 h-2.5" />
            <span>{hasMetricLinks ? tr('Linked', 'مرتبط') : tr('Link', 'ربط')}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['advanceWidth', tr('Advance', 'العرض')],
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
            className="p-2 bg-[#16181D] border border-[#3A3E47] space-y-1.5"
          >
            {(
              [
                ['lsb', 'LSB', glyph.metrics.lsbLink ?? null, lsbLinkExpr],
                ['rsb', 'RSB', glyph.metrics.rsbLink ?? null, rsbLinkExpr],
              ] as const
            ).map(([side, label, currentLink, expr]) => (
              <div key={side} className="flex items-center gap-1.5" dir="ltr">
                <span className="w-7 text-[10px] font-mono font-bold text-[#38BDF8] shrink-0">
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
                    className="studio-btn w-[22px] h-[22px] flex items-center justify-center text-[#9BA2B0] hover:text-[#F87171] rounded-none cursor-pointer shrink-0"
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
                ['imported', tr('Imported', 'مستورد')],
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
                      ? 'bg-[#8CC63F] text-[#0E1706]'
                      : st === 'needs_review'
                        ? 'bg-[#2C2618] text-[#E6C47A]'
                        : 'bg-[#353A45] text-white'
                    : 'bg-transparent text-[#9BA2B0] hover:text-white hover:bg-[#2F3440]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}
      </div>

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
      />
    </>
  );
}
