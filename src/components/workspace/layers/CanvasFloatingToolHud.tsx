import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowUUpLeft,
  ArrowsInLineHorizontal,
  ArrowsOutLineHorizontal,
  BezierCurve,
  Check,
  Circle,
  Columns,
  Copy,
  Diamond,
  Feather,
  FlipHorizontal,
  FlipVertical,
  PenNib,
  Plus,
  Scales,
  Scissors,
  Sparkle,
  Square,
  Trash,
  X,
} from '@phosphor-icons/react';
import type {
  LiveJoiningDiagnostics,
  MarkCloudResult,
} from '../../../domain/arabicSmartTools';
import type { EditableGlyphGraph } from '../../../domain/nodeToolEngine';
import {
  CALLIGRAPHIC_NIB_PRESETS,
  type CalligraphicNibSettings,
  type CalligraphicPresetId,
  type ExpandGraphStrokesResult,
  type SimplifyGraphResult,
} from '../../../domain/proVectorTools';
import type { GlyphDefinition } from '../../../domain/types';
import type {
  CaliperMeasurement,
  SnapResult,
  WorkspaceViewport,
} from '../../../domain/workspaceEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { computeTransientDragBadgeModel } from '../hooks/dragReadoutModel';
import type {
  ActiveTool,
  DragInteraction,
  PenDraftPoint,
  ShapePrimitiveKind,
} from '../workspaceTypes';

interface CanvasFloatingToolHudProps {
  glyph: GlyphDefinition;
  viewport: WorkspaceViewport;
  canvasSize: { width: number; height: number };
  editableGraph: EditableGlyphGraph | null;
  effectiveTool: ActiveTool;
  dragState: DragInteraction | null;
  isDraggingSvg: boolean;
  shapePrimitiveKind: ShapePrimitiveKind;
  penDraftPoints: PenDraftPoint[];
  selectedNodeIdsCount: number;
  knifeIntersectionsCount: number;
  activeSnapX: SnapResult | null;
  activeSnapY: SnapResult | null;
  pointerFontPos: { x: number; y: number } | null;
  activeCaliper: CaliperMeasurement | null;
  altPressed: boolean;
  shiftPressed: boolean;
  onSelectShapePrimitiveKind: (kind: ShapePrimitiveKind) => void;
  onCommitPenDraft: (closed: boolean) => void;
  onPopPenPoint: () => void;
  onCancelPenDraft: () => void;
  onAddExtrema: () => void;
  onRoundCoordinates: () => void;
  onRetractHandles: () => void;
  onToggleSelectedNodesType: () => void;
  onBalanceHandles: () => void;
  onAlignSelectedNodes: (axis: 'x' | 'y') => void;
  onDistributeSelectedNodes: () => void;
  simplifyActive?: boolean;
  simplifyTolerance?: number;
  simplifyPreview?: SimplifyGraphResult | null;
  onToggleSimplify?: () => void;
  onSetSimplifyTolerance?: (tol: number) => void;
  onApplySimplify?: () => void;
  onCancelSimplify?: () => void;
  calligraphySettings: CalligraphicNibSettings;
  onSetCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  onApplyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
  onCommitCalligraphyDraft: (expand: boolean) => void;
  expandStrokeActive?: boolean;
  expandStrokePreview?: ExpandGraphStrokesResult | null;
  onToggleExpandStroke?: () => void;
  onApplyExpandStroke?: () => void;
  onCancelExpandStroke?: () => void;
  showMarkCloud?: boolean;
  markCloudOverlay?: MarkCloudResult | null;
  showContextPreview?: boolean;
  joiningDiagnostics?: LiveJoiningDiagnostics | null;
  penDrawMode?: 'contour' | 'live_spine';
  onSetPenDrawMode?: (mode: 'contour' | 'live_spine') => void;
  penSpineBaseWidth?: number;
  onSetPenSpineBaseWidth?: (width: number) => void;
  continuingSpineId?: string | null;
  onCommitPenAsLiveSpine?: (closed?: boolean) => void;
  onCommitCalligraphyAsLiveSpine?: () => void;
  liveSpinesCount?: number;
  selectedSpineMode?: 'perpendicular' | 'calligraphic' | null;
  selectedSpineClosed?: boolean;
  onStartDrawLiveSpine?: () => void;
  onContinueSelectedSpine?: () => void;
  firstOpenContourId?: string | null;
  onConvertOpenContourToLiveSpine?: (contourId: string) => void;
  selectedObjectIdsCount?: number;
  selectionHasLiveSpine?: boolean;
  onDuplicateSelectedObjects?: () => void;
  onDeleteSelectedObjects?: () => void;
  onFlipSelectedObjects?: (axis: 'horizontal' | 'vertical') => void;
  onAlignSelectedObjects?: (
    alignment: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom',
  ) => void;
  onEditSelectedObjectNodes?: () => void;
  onActivateWidthToolFromSelection?: () => void;
}

export function CanvasFloatingToolHud({
  glyph,
  viewport,
  canvasSize,
  editableGraph,
  effectiveTool,
  dragState,
  isDraggingSvg,
  shapePrimitiveKind,
  penDraftPoints,
  selectedNodeIdsCount,
  knifeIntersectionsCount,
  activeSnapX,
  activeSnapY,
  pointerFontPos: _pointerFontPos,
  activeCaliper,
  altPressed,
  shiftPressed,
  onSelectShapePrimitiveKind,
  onCommitPenDraft,
  onPopPenPoint,
  onCancelPenDraft,
  onAddExtrema,
  onRoundCoordinates,
  onRetractHandles,
  onToggleSelectedNodesType,
  onBalanceHandles,
  onAlignSelectedNodes,
  onDistributeSelectedNodes,
  simplifyActive = false,
  simplifyTolerance = 4,
  simplifyPreview = null,
  onToggleSimplify,
  onSetSimplifyTolerance,
  onApplySimplify,
  onCancelSimplify,
  calligraphySettings,
  onSetCalligraphySettings,
  onApplyCalligraphyPreset,
  onCommitCalligraphyDraft: _onCommitCalligraphyDraft,
  expandStrokeActive = false,
  expandStrokePreview = null,
  onToggleExpandStroke,
  onApplyExpandStroke,
  onCancelExpandStroke,
  showMarkCloud = false,
  markCloudOverlay = null,
  showContextPreview = false,
  joiningDiagnostics = null,
  penDrawMode = 'contour',
  onSetPenDrawMode,
  penSpineBaseWidth = 72,
  onSetPenSpineBaseWidth,
  continuingSpineId = null,
  onCommitPenAsLiveSpine,
  onCommitCalligraphyAsLiveSpine: _onCommitCalligraphyAsLiveSpine,
  liveSpinesCount = 0,
  selectedSpineMode = null,
  selectedSpineClosed = false,
  onStartDrawLiveSpine,
  onContinueSelectedSpine,
  firstOpenContourId = null,
  onConvertOpenContourToLiveSpine,
  selectedObjectIdsCount = 0,
  selectionHasLiveSpine = false,
  onDuplicateSelectedObjects,
  onDeleteSelectedObjects,
  onFlipSelectedObjects,
  onAlignSelectedObjects,
  onEditSelectedObjectNodes,
  onActivateWidthToolFromSelection,
}: CanvasFloatingToolHudProps) {
  const { locale, tr } = useUiLocale();
  const hasContextToolbar =
    (effectiveTool === 'select' && selectedObjectIdsCount > 0) ||
    effectiveTool === 'shapes' ||
    effectiveTool === 'pen' ||
    effectiveTool === 'width' ||
    (effectiveTool === 'calligraphy' && (!expandStrokeActive || penDraftPoints.length > 0)) ||
    effectiveTool === 'knife' ||
    (effectiveTool === 'nodes' && Boolean(glyph.asset));

  const transientBadge = computeTransientDragBadgeModel({
    dragState,
    editableGraph,
    penDraftPoints,
    viewport,
    canvasSize,
  });

  return (
    <>
      {isDraggingSvg && (
        <div className="absolute inset-4 z-20 border-2 border-[#8CC63F] bg-[#1D2817]/90 rounded-none flex items-center justify-center pointer-events-none">
          <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="text-center space-y-1">
            <div className="text-sm font-semibold text-[#8CC63F]">
              {tr('Drop SVG outline or PNG/JPG tracing image into', 'أفلت ملف SVG أو صورة شفّ PNG/JPG في')}{' '}
              <span dir="ltr" className="font-mono text-[#DCE0E8]">
                {glyph.productionName}
              </span>
            </div>
            <div className="text-xs text-[#B8BEC9]">
              {tr(
                'SVG opens vector import · PNG/JPG/WebP loads into Background Tracing Layer',
                'ملفات SVG للاستيراد المتجه · وصور PNG/JPG/WebP تُحمَّل في طبقة الشفّ الخلفية',
              )}
            </div>
          </div>
        </div>
      )}

      {hasContextToolbar && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          data-testid="workspace-context-toolbar"
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-2 py-1 rounded-none bg-[#242830] border border-[#494F5C] shadow-lg text-[11px] text-[#DCE0E8] whitespace-nowrap max-w-[96%] overflow-x-auto"
        >
          {effectiveTool === 'select' && selectedObjectIdsCount > 0 && (
            <div data-testid="select-objects-toolbar" className="inline-flex items-center gap-1">
              <span
                data-testid="select-objects-count"
                className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#8CC63F] bg-[#16181D] border border-[#3B4A28]"
              >
                {selectedObjectIdsCount} {tr('selected', 'محدد')}
              </span>
              {onDuplicateSelectedObjects && (
                <button
                  type="button"
                  data-testid="select-action-duplicate"
                  aria-label={tr('Duplicate selected (Ctrl+D)', 'استنساخ المحدد (Ctrl+D)')}
                  title={tr('Duplicate (Ctrl+D or Ctrl+Drag)', 'استنساخ (Ctrl+D أو Ctrl+سحب)')}
                  onClick={onDuplicateSelectedObjects}
                  className="inline-flex items-center gap-1 px-2 py-0.5 studio-btn rounded-none cursor-pointer"
                >
                  <Copy weight="fill" className="w-3 h-3" />
                  <span>{tr('Clone', 'استنساخ')}</span>
                </button>
              )}
              {onFlipSelectedObjects && (
                <>
                  <button
                    type="button"
                    data-testid="select-action-flip-h"
                    aria-label={tr('Flip Horizontal', 'قلب أفقي')}
                    title={tr('Flip Horizontal', 'قلب أفقي')}
                    onClick={() => onFlipSelectedObjects('horizontal')}
                    className="inline-flex items-center px-1.5 py-0.5 studio-btn rounded-none cursor-pointer"
                  >
                    <FlipHorizontal weight="fill" className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="select-action-flip-v"
                    aria-label={tr('Flip Vertical', 'قلب عمودي')}
                    title={tr('Flip Vertical', 'قلب عمودي')}
                    onClick={() => onFlipSelectedObjects('vertical')}
                    className="inline-flex items-center px-1.5 py-0.5 studio-btn rounded-none cursor-pointer"
                  >
                    <FlipVertical weight="fill" className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {selectedObjectIdsCount >= 2 && onAlignSelectedObjects && (
                <>
                  <span className="w-px h-3.5 bg-[#3D424D] mx-0.5" />
                  <button
                    type="button"
                    data-testid="select-action-align-cx"
                    aria-label={tr('Align Centers Horizontal', 'توسيط أفقي')}
                    title={tr('Align Centers Horizontal', 'توسيط أفقي')}
                    onClick={() => onAlignSelectedObjects('centerX')}
                    className="inline-flex items-center px-1.5 py-0.5 studio-btn rounded-none cursor-pointer"
                  >
                    <AlignCenterHorizontal weight="fill" className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="select-action-align-cy"
                    aria-label={tr('Align Centers Vertical', 'توسيط عمودي')}
                    title={tr('Align Centers Vertical', 'توسيط عمودي')}
                    onClick={() => onAlignSelectedObjects('centerY')}
                    className="inline-flex items-center px-1.5 py-0.5 studio-btn rounded-none cursor-pointer"
                  >
                    <AlignCenterVertical weight="fill" className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <span className="w-px h-3.5 bg-[#3D424D] mx-0.5" />
              {onEditSelectedObjectNodes && (
                <button
                  type="button"
                  data-testid="select-action-edit-nodes"
                  onClick={onEditSelectedObjectNodes}
                  className="inline-flex items-center gap-1 px-2 py-0.5 studio-btn rounded-none cursor-pointer"
                >
                  <BezierCurve weight="fill" className="w-3 h-3 text-[#8CC63F]" />
                  <span>{tr('Nodes', 'العقد')}</span>
                </button>
              )}
              {selectionHasLiveSpine && onActivateWidthToolFromSelection && (
                <button
                  type="button"
                  data-testid="select-action-width-tool"
                  onClick={onActivateWidthToolFromSelection}
                  className="inline-flex items-center gap-1 px-2 py-0.5 studio-btn rounded-none cursor-pointer"
                >
                  <ArrowsOutLineHorizontal weight="bold" className="w-3 h-3 text-[#38BDF8]" />
                  <span>{tr('Width', 'السُمك')}</span>
                </button>
              )}
              {onDeleteSelectedObjects && (
                <button
                  type="button"
                  data-testid="select-action-delete"
                  aria-label={tr('Delete selected (Del)', 'حذف المحدد (Del)')}
                  title={tr('Delete (Del)', 'حذف (Del)')}
                  onClick={onDeleteSelectedObjects}
                  className="inline-flex items-center gap-1 px-2 py-0.5 studio-btn hover:border-red-500/60 hover:text-red-300 rounded-none cursor-pointer"
                >
                  <Trash weight="fill" className="w-3 h-3" />
                  <span>{tr('Delete', 'حذف')}</span>
                </button>
              )}
              <span className="hidden lg:inline-block px-1.5 text-[10px] text-[#8E95A2] border-s border-[#3D424D] ms-0.5">
                {tr('Ctrl+Drag: Clone · Shift: Axis · Dbl-click: Nodes', 'Ctrl+سحب: استنساخ · Shift: محور · نقرتين: عقد')}
              </span>
            </div>
          )}

          {effectiveTool === 'shapes' &&
            (
              [
                ['rect', Square, tr('Rect', 'مستطيل')],
                ['ellipse', Circle, tr('Circle', 'دائرة')],
                ['diamond', Diamond, tr('Nuqta ◇', 'نقطة ◇')],
              ] as const
            ).map(([kind, Icon, label]) => (
              <button
                key={kind}
                type="button"
                data-testid={`shape-kind-${kind}`}
                onClick={() => onSelectShapePrimitiveKind(kind)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-none cursor-pointer whitespace-nowrap shrink-0 ${
                  shapePrimitiveKind === kind ? 'studio-btn-active' : 'studio-btn'
                }`}
              >
                <Icon weight="fill" className="w-3 h-3" />
                <span>{label}</span>
              </button>
            ))}

          {effectiveTool === 'pen' && (
            <>
              {onSetPenDrawMode && (
                <div className="inline-flex items-center border border-[#434853] bg-[#16181D] shrink-0">
                  <button
                    type="button"
                    data-testid="pen-mode-contour"
                    aria-pressed={penDrawMode === 'contour'}
                    onClick={() => onSetPenDrawMode('contour')}
                    className={`px-2 py-0.5 text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                      penDrawMode === 'contour'
                        ? 'bg-[#2C3A1F] text-[#A3E635]'
                        : 'text-[#9BA2B0] hover:text-[#DCE0E8]'
                    }`}
                  >
                    {tr('Fill Path', 'محيط')}
                  </button>
                  <button
                    type="button"
                    data-testid="pen-mode-live-spine"
                    aria-pressed={penDrawMode === 'live_spine'}
                    onClick={() => onSetPenDrawMode('live_spine')}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                      penDrawMode === 'live_spine'
                        ? 'bg-[#162733] text-[#38BDF8]'
                        : 'text-[#9BA2B0] hover:text-[#DCE0E8]'
                    }`}
                  >
                    <ArrowsOutLineHorizontal weight="bold" className="w-3 h-3" />
                    <span>{tr('Live Spine', 'سبلاين حي')}</span>
                  </button>
                </div>
              )}

              {penDrawMode === 'live_spine' && continuingSpineId && (
                <span
                  data-testid="pen-continuing-spine-badge"
                  className="px-1.5 py-0.5 bg-[#162733] border border-[#38BDF8]/70 text-[10px] font-semibold text-[#BAE6FD] whitespace-nowrap shrink-0"
                >
                  {tr('Continuing Spine', 'متابعة السبلاين')}
                </span>
              )}

              {penDrawMode === 'live_spine' && onSetPenSpineBaseWidth && (
                <label className="inline-flex items-center gap-1 text-[10px] text-[#BAE6FD] shrink-0">
                  <span>{tr('W', 'سماكة')}</span>
                  <input
                    type="number"
                    dir="ltr"
                    data-testid="pen-spine-width-input"
                    aria-label={tr('Live spine base width', 'سماكة السبلاين الأساسية')}
                    min={4}
                    max={400}
                    step={2}
                    value={Math.round(penSpineBaseWidth)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) {
                        onSetPenSpineBaseWidth(Math.max(4, Math.min(400, v)));
                      }
                    }}
                    className="w-12 px-1 py-0.5 bg-[#16181D] border border-[#38BDF8]/60 font-mono text-[10.5px] text-[#DCE0E8] text-center focus:outline-none focus:border-[#38BDF8]"
                  />
                </label>
              )}

              <span className="px-1.5 font-mono text-[10px] text-[#8CC63F] whitespace-nowrap shrink-0">
                {penDraftPoints.length} {tr('pts', 'نقطة')}
              </span>

              {penDrawMode === 'live_spine' ? (
                <>
                  {penDraftPoints.length >= 2 && onCommitPenAsLiveSpine && (
                    <button
                      type="button"
                      data-testid="pen-commit-live-spine"
                      onClick={() => onCommitPenAsLiveSpine(false)}
                      title={tr(
                        'Commit path as a live variable-width parametric spine (Enter)',
                        'اعتماد المسار كسبلاين حي متغير السماكة (Enter)',
                      )}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none bg-[#162733] border border-[#38BDF8] text-[#BAE6FD] hover:bg-[#1E3647] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Check weight="bold" className="w-3 h-3 text-[#38BDF8]" />
                      <span>
                        {continuingSpineId
                          ? tr('Update Spine', 'تحديث السبلاين')
                          : tr('Finish Spine', 'إنهاء السبلاين')}
                      </span>
                    </button>
                  )}
                  {penDraftPoints.length >= 3 && onCommitPenAsLiveSpine && (
                    <button
                      type="button"
                      data-testid="pen-commit-closed-spine"
                      onClick={() => onCommitPenAsLiveSpine(true)}
                      className="px-2 py-0.5 rounded-none studio-btn-elevated cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {tr('Closed Loop', 'حلقة مغلقة')}
                    </button>
                  )}
                  {penDraftPoints.length < 2 && (
                    <span className="text-[10px] text-[#8E95A2] px-1">
                      {tr(
                        'Click to add points · Drag for curves · Enter / Dbl-click to finish',
                        'انقر لإضافة نقاط · اسحب للمنحنيات · Enter أو نقر مزدوج للإنهاء',
                      )}
                    </span>
                  )}
                </>
              ) : (
                <>
                  {penDraftPoints.length >= 3 && (
                    <button
                      type="button"
                      data-testid="pen-commit-close"
                      onClick={() => onCommitPenDraft(true)}
                      className="px-2 py-0.5 rounded-none studio-btn-primary cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {tr('Close', 'إغلاق')}
                    </button>
                  )}
                  {penDraftPoints.length >= 2 && (
                    <>
                      {onCommitPenAsLiveSpine && (
                        <button
                          type="button"
                          data-testid="pen-commit-live-spine"
                          onClick={() => onCommitPenAsLiveSpine(false)}
                          title={tr(
                            'Commit path as a live variable-width parametric spine',
                            'اعتماد المسار كسبلاين حي متغير السماكة',
                          )}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none bg-[#162733] border border-[#38BDF8] text-[#BAE6FD] hover:bg-[#1E3647] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <ArrowsOutLineHorizontal weight="bold" className="w-3 h-3 text-[#38BDF8]" />
                          <span>{tr('Live Spine', 'سبلاين حي')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="pen-commit-open"
                        onClick={() => onCommitPenDraft(false)}
                        className="px-2 py-0.5 rounded-none studio-btn-elevated cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {tr('Open', 'مفتوح')}
                      </button>
                    </>
                  )}
                </>
              )}

              {penDraftPoints.length > 0 && (
                <>
                  <button
                    type="button"
                    data-testid="pen-undo-point"
                    onClick={onPopPenPoint}
                    title={tr('Undo Point', 'تراجع نقطة')}
                    aria-label={tr('Undo Point', 'تراجع نقطة')}
                    className="p-1 rounded-none studio-btn cursor-pointer shrink-0"
                  >
                    <ArrowUUpLeft weight="fill" className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    data-testid="pen-cancel-draft"
                    onClick={onCancelPenDraft}
                    title={tr('Cancel', 'إلغاء')}
                    aria-label={tr('Cancel', 'إلغاء')}
                    className="p-1 rounded-none studio-btn-danger cursor-pointer shrink-0"
                  >
                    <X weight="fill" className="w-3 h-3" />
                  </button>
                </>
              )}
            </>
          )}

          {effectiveTool === 'calligraphy' && (
            <>
              <span className="inline-flex items-center gap-1 px-1 text-[#FBBF24] font-semibold shrink-0">
                <Feather weight="fill" className="w-3.5 h-3.5" />
                <span>{tr('Freehand Qalam', 'ريشة حرة')}</span>
              </span>

              <div className="inline-flex items-center gap-0.5 shrink-0">
                {CALLIGRAPHIC_NIB_PRESETS.map((preset) => {
                  const isActive =
                    Math.abs(calligraphySettings.width - preset.settings.width) < 1 &&
                    Math.abs(calligraphySettings.angleDeg - preset.settings.angleDeg) < 1 &&
                    Math.abs(calligraphySettings.contrast - preset.settings.contrast) < 0.02;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`calligraphy-preset-${preset.id}`}
                      onClick={() => onApplyCalligraphyPreset(preset.id)}
                      className={`px-1.5 py-0.5 rounded-none text-[10px] cursor-pointer shrink-0 ${
                        isActive ? 'studio-btn-active' : 'studio-btn'
                      }`}
                    >
                      {locale === 'ar' ? preset.labelAr : preset.labelEn}
                    </button>
                  );
                })}
              </div>

              <span className="w-px h-3.5 bg-[#494F5C] mx-0.5 shrink-0" aria-hidden="true" />

              <label className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0">
                <span>{tr('W', 'عرض')}</span>
                <input
                  type="number"
                  dir="ltr"
                  data-testid="calligraphy-width-input"
                  aria-label={tr('Nib width in font units', 'عرض سن القلم بوحدات الخط')}
                  min={6}
                  max={400}
                  step={2}
                  value={Math.round(calligraphySettings.width)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) onSetCalligraphySettings({ width: v });
                  }}
                  className="w-11 px-1 py-0.5 bg-[#16181D] border border-[#434853] font-mono text-[10.5px] text-[#DCE0E8] text-center focus:outline-none focus:border-[#8CC63F]"
                />
              </label>

              <label className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0">
                <span>∠</span>
                <input
                  type="number"
                  dir="ltr"
                  data-testid="calligraphy-angle-input"
                  aria-label={tr('Nib angle in degrees', 'زاوية القلم بالدرجات')}
                  min={0}
                  max={180}
                  step={1}
                  value={Math.round(calligraphySettings.angleDeg)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) onSetCalligraphySettings({ angleDeg: v });
                  }}
                  className="w-10 px-1 py-0.5 bg-[#16181D] border border-[#434853] font-mono text-[10.5px] text-[#DCE0E8] text-center focus:outline-none focus:border-[#8CC63F]"
                />
              </label>

              <label className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0">
                <span>{tr('C', 'تباين')}</span>
                <input
                  type="number"
                  dir="ltr"
                  data-testid="calligraphy-contrast-input"
                  aria-label={tr('Nib contrast ratio', 'نسبة التباين بين السميك والدقيق')}
                  min={5}
                  max={100}
                  step={5}
                  value={Math.round(calligraphySettings.contrast * 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) onSetCalligraphySettings({ contrast: v / 100 });
                  }}
                  className="w-10 px-1 py-0.5 bg-[#16181D] border border-[#434853] font-mono text-[10.5px] text-[#DCE0E8] text-center focus:outline-none focus:border-[#8CC63F]"
                />
              </label>

              <label
                className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0"
                title={tr('Freehand stroke smoothing (0–100%)', 'درجة تنعيم الخط الحر (0–100%)')}
              >
                <span>{tr('Smooth', 'نعومة')}</span>
                <input
                  type="number"
                  dir="ltr"
                  data-testid="calligraphy-smoothness-input"
                  aria-label={tr('Freehand smoothing percent', 'نسبة التنعيم')}
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round((calligraphySettings.smoothness ?? 0.55) * 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) onSetCalligraphySettings({ smoothness: Math.max(0, Math.min(100, v)) / 100 });
                  }}
                  className="w-10 px-1 py-0.5 bg-[#16181D] border border-[#434853] font-mono text-[10.5px] text-[#DCE0E8] text-center focus:outline-none focus:border-[#8CC63F]"
                />
              </label>

              <span className="w-px h-3.5 bg-[#494F5C] mx-0.5 shrink-0" aria-hidden="true" />

              <label className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0">
                <span>{tr('Start', 'بداية')}</span>
                <select
                  data-testid="calligraphy-start-cap-select"
                  aria-label={tr('Qalam start terminal style', 'نهاية البداية للريشة')}
                  value={calligraphySettings.startCap ?? 'chisel'}
                  onChange={(e) =>
                    onSetCalligraphySettings({
                      startCap: e.target.value as import('../../../domain/types').SpineCapStyle,
                    })
                  }
                  className="px-1 py-0.5 bg-[#16181D] border border-[#434853] text-[10px] text-[#DCE0E8] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
                >
                  <option value="chisel">{tr('Chisel', 'قطّة قلم')}</option>
                  <option value="tarwis">{tr('Tarwis', 'ترويس')}</option>
                  <option value="taper">{tr('Taper', 'سحبة')}</option>
                  <option value="teardrop">{tr('Teardrop', 'دمعة')}</option>
                  <option value="round">{tr('Round', 'دائري')}</option>
                  <option value="flat">{tr('Flat', 'مسطح')}</option>
                </select>
              </label>

              <label className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0">
                <span>{tr('End', 'نهاية')}</span>
                <select
                  data-testid="calligraphy-end-cap-select"
                  aria-label={tr('Qalam end terminal style', 'نهاية الطرف للريشة')}
                  value={calligraphySettings.endCap ?? 'taper'}
                  onChange={(e) =>
                    onSetCalligraphySettings({
                      endCap: e.target.value as import('../../../domain/types').SpineCapStyle,
                    })
                  }
                  className="px-1 py-0.5 bg-[#16181D] border border-[#434853] text-[10px] text-[#DCE0E8] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
                >
                  <option value="taper">{tr('Taper', 'سحبة')}</option>
                  <option value="chisel">{tr('Chisel', 'قطّة قلم')}</option>
                  <option value="tarwis">{tr('Tarwis', 'ترويس')}</option>
                  <option value="teardrop">{tr('Teardrop', 'دمعة')}</option>
                  <option value="round">{tr('Round', 'دائري')}</option>
                  <option value="flat">{tr('Flat', 'مسطح')}</option>
                </select>
              </label>

              <span className="px-1.5 py-0.5 bg-[#162733] border border-[#38BDF8]/60 font-mono text-[9.5px] text-[#BAE6FD] whitespace-nowrap shrink-0">
                {tr('Live Spine', 'سبلاين حي')}
              </span>
            </>
          )}

          {effectiveTool === 'width' && (
            <div className="inline-flex items-center gap-2 px-1 py-0.5 text-[#DCE0E8] whitespace-nowrap">
              <span className="inline-flex items-center gap-1 text-[#38BDF8] font-semibold shrink-0">
                <ArrowsOutLineHorizontal weight="bold" className="w-3.5 h-3.5" />
                <span>{tr('Width & Terminals', 'السماكة والنهايات')}</span>
              </span>
              {liveSpinesCount > 0 ? (
                <>
                  <span className="text-[10px] text-[#B8BEC9]">
                    {tr(
                      'Click spine: +stop · Drag amber ends: cut angle / taper · Shift: snap',
                      'انقر السبلاين: +سماكة · اسحب مقابض النهايات البرتقالية: زاوية القطّة / السحبة · Shift: تثبيت',
                    )}
                  </span>
                  {selectedSpineMode && (
                    <span className="px-1.5 py-0.5 bg-[#16181D] border border-[#434853] font-mono text-[9.5px] text-[#8CC63F]">
                      {selectedSpineMode === 'calligraphic'
                        ? tr('Qalam', 'قلم')
                        : tr('Geometric', 'هندسي')}
                    </span>
                  )}
                  {!selectedSpineClosed && onContinueSelectedSpine && (
                    <button
                      type="button"
                      data-testid="width-hud-continue-spine"
                      onClick={onContinueSelectedSpine}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none studio-btn-elevated text-[10px] font-semibold text-[#BAE6FD] cursor-pointer shrink-0"
                    >
                      <PenNib weight="fill" className="w-3 h-3 text-[#38BDF8]" />
                      <span>{tr('Continue', 'متابعة الرسم')}</span>
                    </button>
                  )}
                  {onStartDrawLiveSpine && (
                    <button
                      type="button"
                      data-testid="width-hud-start-draw-spine"
                      onClick={onStartDrawLiveSpine}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none bg-[#162733] border border-[#38BDF8] text-[#BAE6FD] hover:bg-[#1E3647] text-[10px] font-semibold cursor-pointer shrink-0"
                    >
                      <Plus weight="bold" className="w-3 h-3 text-[#38BDF8]" />
                      <span>{tr('New Spine', 'سبلاين جديد')}</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <span className="text-[10px] text-[#9BA2B0]">
                    {tr('No live spine in this glyph yet', 'لا يوجد سبلاين حي في هذا الحرف بعد')}
                  </span>
                  {onStartDrawLiveSpine && (
                    <button
                      type="button"
                      data-testid="width-hud-start-draw-spine"
                      onClick={onStartDrawLiveSpine}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-none bg-[#162733] border border-[#38BDF8] text-[#BAE6FD] hover:bg-[#1E3647] text-[10.5px] font-semibold cursor-pointer shrink-0"
                    >
                      <PenNib weight="fill" className="w-3 h-3 text-[#38BDF8]" />
                      <span>{tr('Draw Live Spine', 'ارسم سبلاين حي')}</span>
                    </button>
                  )}
                  {firstOpenContourId && onConvertOpenContourToLiveSpine && (
                    <button
                      type="button"
                      data-testid="width-hud-convert-open"
                      onClick={() => onConvertOpenContourToLiveSpine(firstOpenContourId)}
                      className="px-2 py-0.5 rounded-none studio-btn-primary text-[10px] font-semibold cursor-pointer shrink-0"
                    >
                      {tr('Convert Open Path', 'تحويل المسار المفتوح')}
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {effectiveTool === 'knife' && (
            <div className="inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[#DCE0E8] whitespace-nowrap">
              <Scissors weight="fill" className="w-3 h-3 text-[#8CC63F]" />
              <span>{tr('Drag across outline to slice', 'اسحب عبر المسار للقص')}</span>
              {dragState?.kind === 'knife_cut' && knifeIntersectionsCount > 0 && (
                <span
                  data-testid="knife-cut-count"
                  className="font-mono tabular-nums text-[#8CC63F]"
                >
                  · {knifeIntersectionsCount} {tr('cuts', 'تقاطع')}
                </span>
              )}
            </div>
          )}

          {effectiveTool === 'nodes' && glyph.asset && (
            <>
              <button
                type="button"
                data-testid="canvas-node-extrema"
                onClick={onAddExtrema}
                className="px-2 py-0.5 rounded-none studio-btn cursor-pointer whitespace-nowrap shrink-0"
              >
                {tr('+Extremes', '+أطراف')}
              </button>
              <button
                type="button"
                data-testid="canvas-node-round"
                onClick={onRoundCoordinates}
                className="px-2 py-0.5 rounded-none studio-btn cursor-pointer whitespace-nowrap shrink-0"
              >
                {tr('Round', 'تقريب')}
              </button>
              {onToggleSimplify && (
                <button
                  type="button"
                  data-testid="canvas-node-simplify"
                  onClick={onToggleSimplify}
                  aria-pressed={simplifyActive}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-none cursor-pointer whitespace-nowrap shrink-0 ${
                    simplifyActive ? 'studio-btn-active' : 'studio-btn'
                  }`}
                >
                  <Sparkle weight="fill" className="w-3 h-3" />
                  <span>{tr('Simplify', 'تبسيط')}</span>
                </button>
              )}
              {onToggleExpandStroke && (
                <button
                  type="button"
                  data-testid="canvas-node-expand-stroke"
                  onClick={onToggleExpandStroke}
                  aria-pressed={expandStrokeActive}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-none cursor-pointer whitespace-nowrap shrink-0 ${
                    expandStrokeActive ? 'studio-btn-active' : 'studio-btn'
                  }`}
                >
                  <Feather weight="fill" className="w-3 h-3" />
                  <span>{tr('Expand', 'توسيع الحد')}</span>
                </button>
              )}

              {selectedNodeIdsCount >= 1 && (
                <>
                  <span className="w-px h-3.5 bg-[#494F5C] mx-0.5 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    data-testid="canvas-node-toggle-type"
                    onClick={onToggleSelectedNodesType}
                    title={tr('Toggle Smooth / Corner', 'تبديل ناعم / زاوية')}
                    aria-label={tr('Toggle Smooth / Corner', 'تبديل ناعم / زاوية')}
                    className="p-1 rounded-none studio-btn cursor-pointer shrink-0"
                  >
                    <BezierCurve weight="fill" className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="canvas-node-balance"
                    onClick={onBalanceHandles}
                    title={tr('Balance Handles', 'موازنة الأذرع')}
                    aria-label={tr('Balance Handles', 'موازنة الأذرع')}
                    className="p-1 rounded-none studio-btn cursor-pointer shrink-0"
                  >
                    <Scales weight="fill" className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="canvas-node-retract"
                    onClick={onRetractHandles}
                    title={tr('Retract Handles', 'سحب الأذرع')}
                    aria-label={tr('Retract Handles', 'سحب الأذرع')}
                    className="p-1 rounded-none studio-btn cursor-pointer shrink-0"
                  >
                    <ArrowsInLineHorizontal weight="fill" className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {selectedNodeIdsCount >= 2 && (
                <>
                  <span className="w-px h-3.5 bg-[#494F5C] mx-0.5 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    data-testid="canvas-node-align-y"
                    onClick={() => onAlignSelectedNodes('y')}
                    title={tr('Align Horizontal (Y)', 'محاذاة أفقية (Y)')}
                    aria-label={tr('Align Horizontal (Y)', 'محاذاة أفقية (Y)')}
                    className="p-1 rounded-none studio-btn cursor-pointer shrink-0"
                  >
                    <AlignCenterVertical weight="fill" className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="canvas-node-align-x"
                    onClick={() => onAlignSelectedNodes('x')}
                    title={tr('Align Vertical (X)', 'محاذاة عمودية (X)')}
                    aria-label={tr('Align Vertical (X)', 'محاذاة عمودية (X)')}
                    className="p-1 rounded-none studio-btn cursor-pointer shrink-0"
                  >
                    <AlignCenterHorizontal weight="fill" className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="canvas-node-distribute"
                    disabled={selectedNodeIdsCount < 3}
                    onClick={onDistributeSelectedNodes}
                    title={tr('Distribute Evenly (3+ nodes)', 'توزيع متساوٍ (3 عقد فأكثر)')}
                    aria-label={tr('Distribute Evenly (3+ nodes)', 'توزيع متساوٍ (3 عقد فأكثر)')}
                    className="p-1 rounded-none studio-btn disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                  >
                    <Columns weight="fill" className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {liveSpinesCount > 0 && selectedNodeIdsCount === 0 && (
                <>
                  <span className="w-px h-3.5 bg-[#494F5C] mx-0.5 shrink-0" aria-hidden="true" />
                  <span
                    data-testid="nodes-live-spine-tip"
                    className="px-1 text-[10px] text-[#38BDF8] whitespace-nowrap shrink-0"
                  >
                    {tr(
                      'Live Spine: Dbl-click curve to add node · Dbl-click node: smooth/corner · Del: remove',
                      'سبلاين حي: نقر مزدوج على الخط لإضافة نقطة · نقر مزدوج على العقدة: ناعم/زاوية · Del: حذف',
                    )}
                  </span>
                </>
              )}
            </>
          )}
        </div>
      )}

      {simplifyActive && glyph.asset && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          data-testid="workspace-simplify-bar"
          onMouseDown={(e) => e.stopPropagation()}
          className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-2.5 py-1.5 rounded-none bg-[#1B1E24] border border-[#8CC63F]/80 shadow-xl text-[11px] text-[#DCE0E8] whitespace-nowrap ${
            hasContextToolbar ? 'top-12' : 'top-3'
          }`}
        >
          <span className="inline-flex items-center gap-1 font-semibold text-[#8CC63F]">
            <Sparkle weight="fill" className="w-3.5 h-3.5" />
            <span>{tr('Simplify', 'تبسيط')}</span>
          </span>
          <label className="inline-flex items-center gap-1.5 text-[10px] text-[#B8BEC9]">
            <span>{tr('Tolerance', 'التسامح')}</span>
            <input
              type="range"
              data-testid="simplify-tolerance-slider"
              aria-label={tr('Simplify tolerance in font units', 'تسامح التبسيط بوحدات الخط')}
              min={1}
              max={24}
              step={0.5}
              value={simplifyTolerance}
              onChange={(e) => onSetSimplifyTolerance?.(Number(e.target.value))}
              className="w-24 accent-[#8CC63F] cursor-pointer"
            />
            <span dir="ltr" className="font-mono tabular-nums text-[#DCE0E8] w-8 text-center">
              {simplifyTolerance}u
            </span>
          </label>
          <span
            dir="ltr"
            data-testid="simplify-node-delta"
            className={`font-mono text-[10.5px] tabular-nums px-1.5 py-0.5 border rounded-none ${
              simplifyPreview?.changed
                ? 'bg-[#1D2817] border-[#4A6824] text-[#8CC63F]'
                : 'bg-[#242830] border-[#3A3E47] text-[#8E95A2]'
            }`}
          >
            {simplifyPreview
              ? `${simplifyPreview.beforeNodeCount} → ${simplifyPreview.afterNodeCount}n`
              : '—'}
          </span>
          <button
            type="button"
            data-testid="simplify-apply"
            disabled={!simplifyPreview?.changed}
            onClick={onApplySimplify}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none studio-btn-primary text-[10.5px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Check weight="bold" className="w-3 h-3" />
            <span>{tr('Apply', 'تطبيق')}</span>
          </button>
          <button
            type="button"
            data-testid="simplify-cancel"
            onClick={onCancelSimplify}
            aria-label={tr('Cancel Simplify', 'إلغاء التبسيط')}
            className="p-1 rounded-none studio-btn hover:text-[#FECACA] cursor-pointer"
          >
            <X weight="bold" className="w-3 h-3" />
          </button>
        </div>
      )}

      {expandStrokeActive && glyph.asset && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          data-testid="workspace-expand-stroke-bar"
          onMouseDown={(e) => e.stopPropagation()}
          className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-none bg-[#1B1E24] border border-[#FBBF24]/85 shadow-xl text-[11px] text-[#DCE0E8] whitespace-nowrap max-w-[96%] overflow-x-auto ${
            hasContextToolbar ? 'top-12' : 'top-3'
          }`}
        >
          <span className="inline-flex items-center gap-1 font-semibold text-[#FBBF24] shrink-0">
            <Feather weight="fill" className="w-3.5 h-3.5" />
            <span>{tr('Expand Stroke', 'توسيع الحد')}</span>
          </span>

          <div className="inline-flex items-center gap-0.5 shrink-0">
            {CALLIGRAPHIC_NIB_PRESETS.map((preset) => {
              const isActive =
                Math.abs(calligraphySettings.width - preset.settings.width) < 1 &&
                Math.abs(calligraphySettings.angleDeg - preset.settings.angleDeg) < 1 &&
                Math.abs(calligraphySettings.contrast - preset.settings.contrast) < 0.02;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`expand-stroke-preset-${preset.id}`}
                  onClick={() => onApplyCalligraphyPreset(preset.id)}
                  className={`px-1.5 py-0.5 rounded-none text-[10px] cursor-pointer shrink-0 ${
                    isActive ? 'studio-btn-active' : 'studio-btn'
                  }`}
                >
                  {locale === 'ar' ? preset.labelAr : preset.labelEn}
                </button>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0">
            <span>{tr('W', 'عرض')}</span>
            <input
              type="number"
              dir="ltr"
              data-testid="expand-stroke-width"
              aria-label={tr('Expand stroke width', 'عرض التوسيع بوحدات الخط')}
              min={6}
              max={400}
              step={2}
              value={Math.round(calligraphySettings.width)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onSetCalligraphySettings({ width: v });
              }}
              className="w-12 px-1 py-0.5 bg-[#16181D] border border-[#434853] font-mono text-[10.5px] text-[#DCE0E8] text-center focus:outline-none focus:border-[#FBBF24]"
            />
          </label>

          <label className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0">
            <span>∠</span>
            <input
              type="number"
              dir="ltr"
              data-testid="expand-stroke-angle"
              aria-label={tr('Expand stroke nib angle', 'زاوية القلم للتوسيع')}
              min={0}
              max={180}
              step={1}
              value={Math.round(calligraphySettings.angleDeg)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onSetCalligraphySettings({ angleDeg: v });
              }}
              className="w-11 px-1 py-0.5 bg-[#16181D] border border-[#434853] font-mono text-[10.5px] text-[#DCE0E8] text-center focus:outline-none focus:border-[#FBBF24]"
            />
          </label>

          <label className="inline-flex items-center gap-1 text-[10px] text-[#B8BEC9] shrink-0">
            <span>{tr('C', 'تباين')}</span>
            <input
              type="number"
              dir="ltr"
              data-testid="expand-stroke-contrast"
              aria-label={tr('Expand stroke contrast percentage', 'نسبة تباين التوسيع')}
              min={5}
              max={100}
              step={5}
              value={Math.round(calligraphySettings.contrast * 100)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onSetCalligraphySettings({ contrast: v / 100 });
              }}
              className="w-11 px-1 py-0.5 bg-[#16181D] border border-[#434853] font-mono text-[10.5px] text-[#DCE0E8] text-center focus:outline-none focus:border-[#FBBF24]"
            />
            <span className="font-mono text-[9.5px] text-[#8E95A2]">%</span>
          </label>

          <span
            dir="ltr"
            data-testid="expand-stroke-delta"
            className={`font-mono text-[10px] tabular-nums px-1.5 py-0.5 border rounded-none shrink-0 ${
              expandStrokePreview?.changed
                ? 'bg-[#2C2618] border-[#6B5A2E] text-[#FBBF24]'
                : 'bg-[#242830] border-[#3A3E47] text-[#8E95A2]'
            }`}
          >
            {expandStrokePreview?.changed
              ? `${expandStrokePreview.expandedCount}→${expandStrokePreview.createdContours}c`
              : '—'}
          </span>

          <button
            type="button"
            data-testid="expand-stroke-apply"
            disabled={!expandStrokePreview?.changed}
            onClick={onApplyExpandStroke}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none studio-btn-primary text-[10.5px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <Check weight="bold" className="w-3 h-3" />
            <span>{tr('Apply', 'تطبيق')}</span>
          </button>
          <button
            type="button"
            data-testid="expand-stroke-cancel"
            onClick={onCancelExpandStroke}
            aria-label={tr('Cancel Expand Stroke', 'إلغاء توسيع الحد')}
            className="p-1 rounded-none studio-btn hover:text-[#FECACA] cursor-pointer shrink-0"
          >
            <X weight="bold" className="w-3 h-3" />
          </button>
        </div>
      )}

      {transientBadge && (
        <div
          dir="ltr"
          data-testid="transient-drag-badge"
          style={{ left: `${transientBadge.screenX}px`, top: `${transientBadge.screenY}px` }}
          className="absolute z-30 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-none bg-[#16181D] border border-[#8CC63F]/85 text-[11px] font-mono tabular-nums text-[#DCE0E8] shadow-lg pointer-events-none whitespace-nowrap"
        >
          <span>{transientBadge.primaryText}</span>
          {transientBadge.kind === 'handle' && transientBadge.axisAligned && (
            <span
              data-testid="transient-drag-ortho-flag"
              className="text-[#8CC63F] font-bold"
              title="Orthogonal (0° / 90°)"
            >
              ⊥
            </span>
          )}
          {transientBadge.kind === 'handle' && !transientBadge.axisAligned && transientBadge.diagonal45 && (
            <span className="text-[#8CC63F]" title="45° Diagonal">
              ◇
            </span>
          )}
        </div>
      )}

      {(activeSnapX?.snapped || activeSnapY?.snapped) && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          data-testid="workspace-snap-badge"
          className={`absolute right-3 px-2.5 py-1 rounded-none bg-[#1D2817] border border-[#8CC63F] text-[11px] font-mono text-[#8CC63F] pointer-events-none shadow-lg ${
            hasContextToolbar ? 'top-12' : 'top-3'
          }`}
        >
          {tr('Snap:', 'التقاط:')}{' '}
          <span dir="ltr" className="text-[#DCE0E8]">
            {[activeSnapX?.label, activeSnapY?.label].filter(Boolean).join(' · ')}
          </span>
        </div>
      )}

      {(activeCaliper || altPressed || (shiftPressed && dragState?.kind === 'scale_outline')) && (
        <div
          dir="ltr"
          className="absolute bottom-3 left-3 px-2.5 py-1 rounded-none bg-[#242830] border border-[#434853] text-[11px] font-mono tabular-nums text-[#B8BEC9] flex items-center gap-3 pointer-events-none"
        >
          {activeCaliper && (
            <span className="text-[#8CC63F]">D {activeCaliper.distance}u</span>
          )}
          {altPressed && (
            <span className="text-[#DCE0E8]">{tr('Alt: Snap Bypassed', 'Alt: تجاوز الالتقاط')}</span>
          )}
          {shiftPressed && dragState?.kind === 'scale_outline' && (
            <span className="text-[#8CC63F]">{tr('Shift: Aspect Toggle', 'Shift: تبديل تقييد النسبة')}</span>
          )}
        </div>
      )}

      {((showMarkCloud && markCloudOverlay?.applicable) ||
        (showContextPreview && joiningDiagnostics?.applicable)) && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-1 pointer-events-none"
        >
          {showMarkCloud && markCloudOverlay?.applicable && (
            <div
              data-testid="workspace-mark-cloud-hud"
              data-collisions={markCloudOverlay.collisionCount}
              className={`px-2 py-1 rounded-none border text-[10.5px] font-mono tabular-nums shadow-md flex items-center gap-2 ${
                markCloudOverlay.collisionCount > 0
                  ? 'bg-[#3B1519]/95 border-[#F87171] text-[#FECACA]'
                  : markCloudOverlay.tightCount > 0
                    ? 'bg-[#332512]/95 border-[#FBBF24] text-[#FDE68A]'
                    : 'bg-[#17232B]/95 border-[#38BDF8] text-[#BAE6FD]'
              }`}
            >
              <span className="font-sans font-semibold">
                {tr('Mark Cloud', 'تشكيل جماعي')}
              </span>
              <span dir="ltr">
                {markCloudOverlay.collisionCount > 0
                  ? `${markCloudOverlay.collisionCount} ${tr('collision', 'تصادم')}${markCloudOverlay.minClearance !== null ? ` (${markCloudOverlay.minClearance}u)` : ''}`
                  : `${markCloudOverlay.items.length} ${tr('clear', 'سليم')}${markCloudOverlay.minClearance !== null ? ` (+${markCloudOverlay.minClearance}u)` : ''}`}
              </span>
            </div>
          )}

          {showContextPreview && joiningDiagnostics?.applicable && (
            <div
              data-testid="workspace-joining-hud"
              data-joining-status={joiningDiagnostics.overallStatus}
              className={`px-2 py-1 rounded-none border text-[10.5px] font-mono tabular-nums shadow-md flex items-center gap-2 ${
                joiningDiagnostics.overallStatus === 'gap'
                  ? 'bg-[#3B1519]/95 border-[#F87171] text-[#FECACA]'
                  : joiningDiagnostics.overallStatus === 'step_mismatch'
                    ? 'bg-[#332512]/95 border-[#FBBF24] text-[#FDE68A]'
                    : joiningDiagnostics.overallStatus === 'ok'
                      ? 'bg-[#1D2817]/95 border-[#8CC63F] text-[#C7F08B]'
                      : 'bg-[#242830]/95 border-[#434853] text-[#B8BEC9]'
              }`}
            >
              <span className="font-sans font-semibold">
                {tr('Joining', 'الوصل')}
              </span>
              <span dir="ltr">
                {[
                  joiningDiagnostics.rightSeam
                    ? `R:${joiningDiagnostics.rightSeam.status === 'ok' ? '✓' : joiningDiagnostics.rightSeam.status === 'gap' ? `${joiningDiagnostics.rightSeam.overlapUnits}u` : joiningDiagnostics.rightSeam.status === 'step_mismatch' ? `Δ${joiningDiagnostics.rightSeam.verticalStepDelta}u` : '—'}`
                    : null,
                  joiningDiagnostics.leftSeam
                    ? `L:${joiningDiagnostics.leftSeam.status === 'ok' ? '✓' : joiningDiagnostics.leftSeam.status === 'gap' ? `${joiningDiagnostics.leftSeam.overlapUnits}u` : joiningDiagnostics.leftSeam.status === 'step_mismatch' ? `Δ${joiningDiagnostics.leftSeam.verticalStepDelta}u` : '—'}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

