import {
  ArrowsClockwise,
  ArrowsLeftRight,
  ArrowsOutSimple,
  Columns,
  CornersIn,
  CornersOut,
  Eye,
  EyeSlash,
  GridFour,
  Magnet,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  SidebarSimple,
  Sparkle,
  SquaresFour,
  Stack,
  Target,
  UploadSimple,
  WaveSine,
} from '@phosphor-icons/react';
import {
  buildGridSubdivisionPreset,
  GRID_SUBDIVISION_PRESETS,
  resolveIntegerGridMetrics,
  type GridSubdivisionPreset,
} from '../../domain/fontUnits';
import type { NodeType } from '../../domain/nodeToolEngine';
import type { BooleanOperationKind, ShapePrimitiveKind } from '../../domain/proVectorTools';
import type {
  GlyphDefinition,
  GlyphStatus,
  LiveSpineStroke,
  UnitsPerEm,
} from '../../domain/types';
import type { OutlineAlignmentCommand } from '../../domain/workspaceEngine';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { WorkspaceContextualTools } from './WorkspaceContextualTools';
import type { ActiveTool } from './workspaceTypes';

interface WorkspaceToolRailProps {
  glyph: GlyphDefinition;
  effectiveTool: ActiveTool;
  unitsPerEm?: UnitsPerEm;
  gridSpacing?: number;
  gridSubdivisions?: number;
  showGrid: boolean;
  snapEnabled: boolean;
  altPressed: boolean;
  wireframeMode: boolean;
  showDimensions: boolean;
  showCrosshair: boolean;
  showCurvatureComb: boolean;
  showReferenceGhost: boolean;
  showContextPreview: boolean;
  showMarkCloud?: boolean;
  contourCount?: number;
  selectedNodeCount?: number;
  hasWindingIssues?: boolean;
  hasOverlapOrSelfIntersection?: boolean;
  simplifyActive?: boolean;
  expandStrokeActive?: boolean;
  penDrawMode?: 'contour' | 'live_spine';
  shapePrimitiveKind?: ShapePrimitiveKind;
  activeSpine?: LiveSpineStroke | null;
  zoomPercent: number;
  focusMode?: boolean;
  inspectorCollapsed?: boolean;
  inspectorDrawerOpen?: boolean;
  onToggleGrid: () => void;
  onApplyGridPreset?: (preset: GridSubdivisionPreset) => void;
  onToggleSnap: () => void;
  onToggleWireframe: () => void;
  onToggleDimensions: () => void;
  onToggleCrosshair: () => void;
  onToggleCurvatureComb: () => void;
  onToggleReferenceGhost: () => void;
  onToggleContextPreview: () => void;
  onToggleMarkCloud?: () => void;
  onGeometryTransform?: (
    options:
      | { kind: 'flip_h' }
      | { kind: 'flip_v' }
      | { kind: 'rotate'; angleDeg: number }
      | { kind: 'slant'; angleDeg: number },
  ) => void;
  onDuplicateSelection?: () => void;
  onAlignOutline?: (cmd: OutlineAlignmentCommand) => void;
  onBooleanOp?: (op: BooleanOperationKind) => void;
  onCleanUpPath?: () => void;
  onReverseContour?: () => void;
  onAutoFixWinding?: () => void;
  onAddExtrema?: () => void;
  onRoundCoordinates?: () => void;
  onToggleSimplify?: () => void;
  onToggleExpandStroke?: () => void;
  onConvertNodesType?: (targetType?: NodeType) => void;
  onAlignSelectedNodes?: (axis: 'x' | 'y') => void;
  onBalanceHandles?: () => void;
  onRetractHandles?: () => void;
  onDeleteSelectedNodes?: () => void;
  onSetPenDrawMode?: (mode: 'contour' | 'live_spine') => void;
  onSelectShapePrimitiveKind?: (kind: ShapePrimitiveKind) => void;
  onUpdateLiveSpine?: (updatedSpine: LiveSpineStroke) => void;
  onFlipSpineProfile?: (spineId: string) => void;
  onContinueLiveSpine?: (spineId: string) => void;
  onToggleBackgroundVisible?: () => void;
  onCopyForegroundToBackground?: () => void;
  onSwapForegroundAndBackground?: () => void;
  onSetGlyphStatus?: (glyphId: string, status: GlyphStatus) => void;
  onZoomByFactor: (factor: number) => void;
  onFitGlyph: () => void;
  onFitWidth: () => void;
  onZoomHundredPercent: () => void;
  onOpenImportModal: (glyphId: string) => void;
  onToggleFocusMode?: () => void;
  onToggleInspectorCollapsed?: () => void;
  onToggleInspectorDrawer?: () => void;
  onGoToInventory: () => void;
}

const STATUS_CYCLE: GlyphStatus[] = ['imported', 'needs_review', 'ready'];

export function WorkspaceToolRail({
  glyph,
  effectiveTool,
  unitsPerEm = 1000,
  gridSpacing = 120,
  gridSubdivisions = 6,
  showGrid,
  snapEnabled,
  altPressed,
  wireframeMode,
  showDimensions,
  showCrosshair,
  showCurvatureComb,
  showReferenceGhost,
  showContextPreview,
  showMarkCloud = false,
  contourCount = 0,
  selectedNodeCount = 0,
  hasWindingIssues = false,
  hasOverlapOrSelfIntersection = false,
  simplifyActive = false,
  expandStrokeActive = false,
  penDrawMode = 'contour',
  shapePrimitiveKind = 'rect',
  activeSpine = null,
  zoomPercent,
  focusMode = false,
  inspectorCollapsed = false,
  inspectorDrawerOpen = false,
  onToggleGrid,
  onApplyGridPreset,
  onToggleSnap,
  onToggleWireframe,
  onToggleDimensions,
  onToggleCrosshair,
  onToggleCurvatureComb,
  onToggleReferenceGhost,
  onToggleContextPreview,
  onToggleMarkCloud,
  onGeometryTransform,
  onDuplicateSelection,
  onAlignOutline,
  onBooleanOp,
  onCleanUpPath,
  onReverseContour,
  onAutoFixWinding,
  onAddExtrema,
  onRoundCoordinates,
  onToggleSimplify,
  onToggleExpandStroke,
  onConvertNodesType,
  onAlignSelectedNodes,
  onBalanceHandles,
  onRetractHandles,
  onDeleteSelectedNodes,
  onSetPenDrawMode,
  onSelectShapePrimitiveKind,
  onUpdateLiveSpine,
  onFlipSpineProfile,
  onContinueLiveSpine,
  onToggleBackgroundVisible,
  onCopyForegroundToBackground,
  onSwapForegroundAndBackground,
  onSetGlyphStatus,
  onZoomByFactor,
  onFitGlyph,
  onFitWidth,
  onZoomHundredPercent,
  onOpenImportModal,
  onToggleFocusMode,
  onToggleInspectorCollapsed,
  onToggleInspectorDrawer,
  onGoToInventory,
}: WorkspaceToolRailProps) {
  const { locale, tr } = useUiLocale();
  const resolvedGrid = resolveIntegerGridMetrics(gridSpacing, gridSubdivisions);
  const hasAnyArtwork = Boolean(glyph.asset || (glyph.components?.length ?? 0) > 0);
  const hasContextualCluster = Boolean(
    onGeometryTransform ||
      onDuplicateSelection ||
      onAlignOutline ||
      onBooleanOp ||
      onCleanUpPath ||
      onReverseContour ||
      onAutoFixWinding ||
      onAddExtrema ||
      onRoundCoordinates ||
      onToggleSimplify ||
      onToggleExpandStroke ||
      onConvertNodesType ||
      onToggleBackgroundVisible,
  );

  const toolLabel = (() => {
    switch (effectiveTool) {
      case 'nodes':
        return tr('Nodes (N)', 'العقد (N)');
      case 'pen':
        return tr('Pen (P)', 'القلم (P)');
      case 'calligraphy':
        return tr('Qalam (Q)', 'قلم خطي (Q)');
      case 'width':
        return tr('Width (W)', 'السماكة (W)');
      case 'shapes':
        return tr('Shapes (R)', 'الأشكال (R)');
      case 'knife':
        return tr('Knife (K)', 'السكين (K)');
      case 'anchor':
        return tr('Anchors (A)', 'المرتكزات (A)');
      case 'measure':
        return tr('Measure (M)', 'القياس (M)');
      case 'pan':
        return tr('Pan (H)', 'التحريك (H)');
      case 'select':
      default:
        return tr('Select (V)', 'التحديد (V)');
    }
  })();

  const statusMeta = (() => {
    switch (glyph.status) {
      case 'ready':
        return {
          label: tr('Ready', 'جاهز'),
          dotClass: 'bg-accent-primary',
          chipClass: 'bg-accent-primary/[0.12] border-accent-primary/35 text-accent-soft hover:bg-accent-primary/[0.18]',
        };
      case 'needs_review':
        return {
          label: tr('Review', 'مراجعة'),
          dotClass: 'bg-status-warn',
          chipClass: 'bg-status-warn/[0.12] border-status-warn/35 text-status-warn-soft hover:bg-status-warn/[0.18]',
        };
      case 'invalid':
        return {
          label: tr('Invalid', 'خلل'),
          dotClass: 'bg-status-danger',
          chipClass: 'bg-status-danger/[0.12] border-status-danger/35 text-status-danger-soft hover:bg-status-danger/[0.18]',
        };
      case 'imported':
      default:
        return {
          label: tr('Draft', 'مسودة'),
          dotClass: 'bg-[#94A3B8]',
          chipClass: 'bg-surface-panel border-white/[0.09] text-ink-secondary hover:bg-surface-raised hover:text-white',
        };
    }
  })();

  const handleCycleStatus = () => {
    if (!onSetGlyphStatus || !hasAnyArtwork) return;
    const currentIdx = STATUS_CYCLE.indexOf(glyph.status);
    const nextStatus = STATUS_CYCLE[(currentIdx + 1) % STATUS_CYCLE.length];
    onSetGlyphStatus(glyph.id, nextStatus);
  };

  const segIconBtn = (active: boolean) =>
    `w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent ${
      active
        ? 'bg-white/[0.11] text-ink-bright'
        : 'bg-transparent text-ink-muted hover:bg-white/[0.06] hover:text-white disabled:hover:text-ink-muted'
    }`;

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      aria-label={tr('Workspace context options bar', 'شريط خيارات مساحة الرسم السياقي')}
      data-testid="workspace-tool-bar"
      className="h-[30px] shrink-0 bg-surface-well border-b border-white/[0.07] px-2 2xl:px-2.5 flex items-center justify-between gap-1.5 2xl:gap-2 select-none overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* Left/Start Cluster: Compact Active Tool Pill + Grid/Snap + Display Overlays */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="hidden 2xl:inline-flex items-center px-2 h-[22px] bg-surface-input border border-white/[0.08] rounded-none text-[10.5px] font-medium text-ink-secondary whitespace-nowrap">
          {toolLabel}
        </span>

        {/* Group 1: Grid + Subdivision Presets + Snapping */}
        <div className="studio-segmented h-[22px] shrink-0">
          <StudioTooltip label={tr('Toggle Grid', 'إظهار/إخفاء الشبكة')} shortcut="G" side="bottom">
            <button
              type="button"
              onClick={onToggleGrid}
              aria-label="Toggle Grid"
              aria-pressed={showGrid}
              className={segIconBtn(showGrid)}
            >
              <GridFour weight={showGrid ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>

          {onApplyGridPreset && (
            <div
              dir="ltr"
              role="group"
              data-testid="toolbar-grid-presets"
              aria-label={tr('Grid subdivision presets', 'تقسيمات الشبكة السريعة')}
              className="h-full flex items-stretch border-s border-white/[0.07] divide-x divide-white/[0.06] bg-transparent"
            >
              {GRID_SUBDIVISION_PRESETS.map((preset) => {
                const presetMetrics = buildGridSubdivisionPreset(
                  preset,
                  unitsPerEm,
                  resolvedGrid.majorStep,
                );
                const isActive = showGrid && resolvedGrid.subdivisions === preset;
                return (
                  <StudioTooltip
                    key={preset}
                    label={tr(
                      `Grid ${preset}×${preset} · ${presetMetrics.minorStep}u cell (${presetMetrics.majorStep}u major)`,
                      `شبكة ${preset}×${preset} · ${presetMetrics.minorStep}u للمربع (${presetMetrics.majorStep}u رئيسي)`,
                    )}
                    side="bottom"
                  >
                    <button
                      type="button"
                      data-testid={`toolbar-grid-preset-${preset}`}
                      aria-pressed={isActive}
                      aria-label={tr(
                        `Grid ${preset} subdivisions (${presetMetrics.minorStep}u cell)`,
                        `شبكة ${preset} تقسيمات (${presetMetrics.minorStep}u للمربع)`,
                      )}
                      onClick={() => onApplyGridPreset(preset)}
                      className={`h-full min-w-[20px] px-1 text-[10px] font-mono tabular-nums transition-colors cursor-pointer flex items-center justify-center ${
                        isActive
                          ? 'bg-white/[0.11] text-ink-bright font-semibold'
                          : 'text-ink-muted hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  </StudioTooltip>
                );
              })}
            </div>
          )}

          <StudioTooltip label={tr('Toggle Snapping (Alt bypasses)', 'تفعيل الالتقاط (Alt للتجاوز)')} shortcut="S" side="bottom">
            <button
              type="button"
              onClick={onToggleSnap}
              aria-label="Toggle Snapping"
              aria-pressed={snapEnabled}
              className={`${segIconBtn(snapEnabled && !altPressed)} border-s border-white/[0.07]`}
            >
              <Magnet weight={snapEnabled && !altPressed ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        </div>

        {/* Group 2: Display & Arabic Diagnostics Overlays */}
        <div className="studio-segmented h-[22px] shrink-0">
          <StudioTooltip label={tr('Wireframe Contour Mode', 'وضع الخطوط الهيكلية Wireframe')} shortcut="Shift+W" side="bottom">
            <button
              type="button"
              data-testid="workspace-toggle-wireframe"
              onClick={onToggleWireframe}
              aria-label="Toggle Wireframe Mode"
              aria-pressed={wireframeMode}
              className={segIconBtn(wireframeMode)}
            >
              <Stack weight={wireframeMode ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>

          <StudioTooltip label={tr('LSB / Width / RSB Dimension Brackets', 'عرض أبعاد LSB / Width / RSB')} shortcut="D" side="bottom">
            <button
              type="button"
              data-testid="workspace-toggle-dimensions"
              onClick={onToggleDimensions}
              aria-label="Toggle Metric Dimension Brackets"
              aria-pressed={showDimensions}
              className={segIconBtn(showDimensions)}
            >
              <ArrowsLeftRight weight={showDimensions ? 'bold' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>

          <StudioTooltip label={tr('Canvas Pointer Crosshair', 'مؤشر التقاطع Crosshair')} shortcut="C" side="bottom">
            <button
              type="button"
              data-testid="workspace-toggle-crosshair"
              onClick={onToggleCrosshair}
              aria-label="Toggle Canvas Crosshair"
              aria-pressed={showCrosshair}
              className={segIconBtn(showCrosshair)}
            >
              <Target weight={showCrosshair ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>

          <StudioTooltip
            label={tr('Curvature Comb & Curve Diagnostics', 'مشط الانحناء وتشخيص المنحنيات')}
            shortcut="Shift+C"
            side="bottom"
          >
            <button
              type="button"
              data-testid="workspace-toggle-curvature"
              onClick={onToggleCurvatureComb}
              aria-label={tr('Toggle Curvature Comb', 'تبديل مشط الانحناء')}
              aria-pressed={showCurvatureComb}
              className={segIconBtn(showCurvatureComb)}
            >
              <WaveSine weight={showCurvatureComb ? 'bold' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>

          <StudioTooltip label={tr('Arabic Reference Ghost', 'المرجع العربي الشفاف')} side="bottom">
            <button
              type="button"
              onClick={onToggleReferenceGhost}
              aria-label={tr('Toggle Arabic Reference Ghost', 'تبديل المرجع العربي الشفاف')}
              aria-pressed={showReferenceGhost}
              className={segIconBtn(showReferenceGhost)}
            >
              {showReferenceGhost ? (
                <Eye weight="fill" className="w-[13px] h-[13px]" />
              ) : (
                <EyeSlash weight="regular" className="w-[13px] h-[13px]" />
              )}
            </button>
          </StudioTooltip>

          <StudioTooltip
            label={tr('Arabic Joining Context & Seam Check', 'معاينة سياق الربط وفحص الوصلات')}
            shortcut="J"
            side="bottom"
          >
            <button
              type="button"
              data-testid="workspace-toggle-context"
              onClick={onToggleContextPreview}
              aria-label={tr('Toggle Arabic Joining Context Preview', 'تبديل معاينة سياق الربط العربي')}
              aria-pressed={showContextPreview}
              className={segIconBtn(showContextPreview)}
            >
              <Columns weight={showContextPreview ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>

          {onToggleMarkCloud && (
            <StudioTooltip
              label={tr('Mark Cloud Overlay & Collision Check', 'معاينة التشكيل الجماعي وفحص التصادم')}
              shortcut="Shift+M"
              side="bottom"
            >
              <button
                type="button"
                data-testid="workspace-toggle-mark-cloud"
                onClick={onToggleMarkCloud}
                aria-label={tr('Toggle Mark Cloud Overlay', 'تبديل معاينة التشكيل الجماعي')}
                aria-pressed={showMarkCloud}
                className={segIconBtn(showMarkCloud)}
              >
                <Sparkle weight={showMarkCloud ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>
          )}
        </div>
      </div>

      {/* Center Cluster: Smart Contextual Vector, Node, Spine, Align, Hygiene & Background Tools */}
      {hasContextualCluster && (
        <WorkspaceContextualTools
          glyph={glyph}
          effectiveTool={effectiveTool}
          contourCount={contourCount}
          selectedNodeCount={selectedNodeCount}
          hasWindingIssues={hasWindingIssues}
          hasOverlapOrSelfIntersection={hasOverlapOrSelfIntersection}
          simplifyActive={simplifyActive}
          expandStrokeActive={expandStrokeActive}
          penDrawMode={penDrawMode}
          shapePrimitiveKind={shapePrimitiveKind}
          activeSpine={activeSpine}
          onGeometryTransform={onGeometryTransform}
          onDuplicateSelection={onDuplicateSelection}
          onAlignOutline={onAlignOutline}
          onBooleanOp={onBooleanOp}
          onCleanUpPath={onCleanUpPath}
          onReverseContour={onReverseContour}
          onAutoFixWinding={onAutoFixWinding}
          onAddExtrema={onAddExtrema}
          onRoundCoordinates={onRoundCoordinates}
          onToggleSimplify={onToggleSimplify}
          onToggleExpandStroke={onToggleExpandStroke}
          onConvertNodesType={onConvertNodesType}
          onAlignSelectedNodes={onAlignSelectedNodes}
          onBalanceHandles={onBalanceHandles}
          onRetractHandles={onRetractHandles}
          onDeleteSelectedNodes={onDeleteSelectedNodes}
          onSetPenDrawMode={onSetPenDrawMode}
          onSelectShapePrimitiveKind={onSelectShapePrimitiveKind}
          onUpdateLiveSpine={onUpdateLiveSpine}
          onFlipSpineProfile={onFlipSpineProfile}
          onContinueLiveSpine={onContinueLiveSpine}
          onToggleBackgroundVisible={onToggleBackgroundVisible}
          onCopyForegroundToBackground={onCopyForegroundToBackground}
          onSwapForegroundAndBackground={onSwapForegroundAndBackground}
        />
      )}

      {/* Right/End Cluster: Quick Status Switcher, Zoom Strip, Replace SVG, Inspector & Inventory */}
      <div className="flex items-center gap-1.5 shrink-0">
        {onSetGlyphStatus && hasAnyArtwork && (
          <StudioTooltip
            label={tr(
              'Click to cycle glyph status (Draft → Review → Ready)',
              'اضغط لتبديل حالة الحرف (مسودة ← مراجعة ← جاهز)',
            )}
            side="bottom"
          >
            <button
              type="button"
              data-testid="toolbar-glyph-status"
              data-status={glyph.status}
              onClick={handleCycleStatus}
              aria-label={tr(`Glyph status: ${statusMeta.label}`, `حالة الحرف: ${statusMeta.label}`)}
              className={`h-[22px] inline-flex items-center gap-1.5 px-2 border rounded-none text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${statusMeta.chipClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-none shrink-0 ${statusMeta.dotClass}`} />
              <span>{statusMeta.label}</span>
            </button>
          </StudioTooltip>
        )}

        <div
          dir="ltr"
          className="h-[22px] inline-flex items-stretch bg-surface-input border border-white/[0.08] divide-x divide-white/[0.06] rounded-none overflow-hidden shrink-0"
        >
          <StudioTooltip label={tr('Zoom Out', 'تصغير')} shortcut="-" side="bottom">
            <button
              type="button"
              onClick={() => onZoomByFactor(0.8)}
              aria-label={tr('Zoom out', 'تصغير')}
              className="h-full px-1.5 bg-transparent text-ink-secondary hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer"
            >
              <MagnifyingGlassMinus weight="regular" className="w-3 h-3" />
            </button>
          </StudioTooltip>
          <span
            data-testid="workspace-zoom-readout"
            className="px-1.5 text-[10.5px] font-mono tabular-nums text-ink-primary min-w-[38px] inline-flex items-center justify-center"
          >
            {zoomPercent}%
          </span>
          <StudioTooltip label={tr('Zoom In', 'تكبير')} shortcut="+" side="bottom">
            <button
              type="button"
              onClick={() => onZoomByFactor(1.25)}
              aria-label={tr('Zoom in', 'تكبير')}
              className="h-full px-1.5 bg-transparent text-ink-secondary hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer"
            >
              <MagnifyingGlassPlus weight="regular" className="w-3 h-3" />
            </button>
          </StudioTooltip>
          <StudioTooltip label={tr('Fit Glyph', 'ملاءمة الحرف')} shortcut="0" side="bottom">
            <button
              type="button"
              onClick={onFitGlyph}
              aria-label={tr('Fit glyph', 'ملاءمة الحرف')}
              className="h-full w-[22px] flex items-center justify-center bg-transparent text-ink-secondary hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer"
            >
              <ArrowsOutSimple weight="regular" className="w-3 h-3" />
            </button>
          </StudioTooltip>
          <StudioTooltip label={tr('Fit Advance Width', 'ملاءمة عرض التقدم')} side="bottom">
            <button
              type="button"
              onClick={onFitWidth}
              dir="ltr"
              className="h-full px-1.5 text-[10px] font-mono bg-transparent text-ink-secondary hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer whitespace-nowrap hidden 2xl:inline-flex items-center"
            >
              AW
            </button>
          </StudioTooltip>
          <StudioTooltip label={tr('100% Scale', 'مقياس 100%')} shortcut="1" side="bottom">
            <button
              type="button"
              onClick={onZoomHundredPercent}
              dir="ltr"
              className="h-full px-1.5 text-[10px] font-mono bg-transparent text-ink-secondary hover:bg-white/[0.07] hover:text-white transition-colors cursor-pointer whitespace-nowrap inline-flex items-center"
            >
              1:1
            </button>
          </StudioTooltip>
        </div>

        <StudioTooltip
          label={glyph.asset ? tr('Replace SVG Outline', 'استبدال رسم SVG') : tr('Import SVG Outline', 'استيراد رسم SVG')}
          side="bottom"
        >
          <button
            type="button"
            onClick={() => onOpenImportModal(glyph.id)}
            aria-label={glyph.asset ? tr('Replace SVG', 'استبدال SVG') : tr('Import SVG', 'استيراد SVG')}
            className="h-[22px] inline-flex items-center gap-1 px-1.5 2xl:px-2 text-[10.5px] font-medium studio-btn cursor-pointer whitespace-nowrap shrink-0"
          >
            {glyph.asset ? (
              <ArrowsClockwise weight="regular" className="w-3 h-3 text-ink-muted" />
            ) : (
              <UploadSimple weight="bold" className="w-3 h-3 text-accent-primary" />
            )}
            <span className="hidden 2xl:inline">
              {glyph.asset ? tr('Replace', 'استبدال') : tr('Import', 'استيراد')}
            </span>
          </button>
        </StudioTooltip>

        <div className="studio-segmented h-[22px] shrink-0">
          {onToggleFocusMode && (
            <StudioTooltip
              label={tr('Focus / Zen Mode (hide sidebars)', 'وضع التركيز الكامل (إخفاء الألواح)')}
              shortcut="Tab"
              side="bottom"
            >
              <button
                type="button"
                data-testid="workspace-focus-mode-toggle"
                aria-pressed={focusMode}
                aria-label={tr('Toggle Focus Mode', 'تبديل وضع التركيز')}
                onClick={onToggleFocusMode}
                className={segIconBtn(focusMode)}
              >
                {focusMode ? (
                  <CornersIn weight="bold" className="w-[13px] h-[13px]" />
                ) : (
                  <CornersOut weight="regular" className="w-[13px] h-[13px]" />
                )}
              </button>
            </StudioTooltip>
          )}

          {onToggleInspectorCollapsed && (
            <StudioTooltip label={tr('Toggle Inspector Panel', 'إظهار/إخفاء لوحة المفتش')} shortcut="Ctrl+\" side="bottom">
              <button
                type="button"
                data-testid="workspace-inspector-collapse-toggle"
                aria-pressed={!inspectorCollapsed}
                aria-label={tr('Toggle inspector panel', 'تبديل لوحة المفتش')}
                onClick={onToggleInspectorCollapsed}
                className={`hidden lg:flex ${segIconBtn(!inspectorCollapsed)}`}
              >
                <SidebarSimple weight={!inspectorCollapsed ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>
          )}

          {onToggleInspectorDrawer && (
            <StudioTooltip label={tr('Toggle Inspector Drawer', 'فتح/إغلاق لوحة المفتش')} side="bottom">
              <button
                type="button"
                data-testid="workspace-inspector-drawer-toggle"
                aria-expanded={inspectorDrawerOpen}
                aria-label={tr('Inspector', 'المفتش')}
                onClick={onToggleInspectorDrawer}
                className={`lg:hidden flex ${segIconBtn(inspectorDrawerOpen)}`}
              >
                <SidebarSimple weight={inspectorDrawerOpen ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>
          )}

          <StudioTooltip label={tr('Back to Glyph Inventory', 'العودة إلى مخزون الحروف')} side="bottom">
            <button
              type="button"
              onClick={onGoToInventory}
              aria-label={tr('Inventory', 'المخزون')}
              className="w-[22px] h-full flex items-center justify-center bg-transparent text-ink-secondary hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <SquaresFour weight="regular" className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        </div>
      </div>
    </div>
  );
}
