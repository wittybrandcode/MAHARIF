import {
  AlignBottomSimple,
  AlignCenterHorizontalSimple,
  AlignCenterVerticalSimple,
  AlignLeftSimple,
  AlignRightSimple,
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowsOutLineHorizontal,
  BezierCurve,
  Circle,
  Copy,
  CrosshairSimple,
  Diamond,
  Exclude,
  Feather,
  FlipHorizontal,
  FlipVertical,
  Ghost,
  Hash,
  Intersect,
  LineSegments,
  PenNib,
  Repeat,
  Scales,
  Square,
  Subtract,
  Swap,
  Trash,
  Unite,
  Wrench,
} from '@phosphor-icons/react';
import type { NodeType } from '../../domain/nodeToolEngine';
import type { BooleanOperationKind, ShapePrimitiveKind } from '../../domain/proVectorTools';
import type { GlyphDefinition, LiveSpineStroke, SpineWidthMode } from '../../domain/types';
import { cloneLiveSpineStroke } from '../../domain/vector/liveSpineEngine';
import type { OutlineAlignmentCommand } from '../../domain/workspaceEngine';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import type { ActiveTool } from './workspaceTypes';

export interface WorkspaceContextualToolsProps {
  glyph: GlyphDefinition;
  effectiveTool: ActiveTool;
  contourCount: number;
  selectedNodeCount: number;
  hasWindingIssues: boolean;
  hasOverlapOrSelfIntersection: boolean;
  simplifyActive: boolean;
  expandStrokeActive: boolean;
  penDrawMode?: 'contour' | 'live_spine';
  shapePrimitiveKind?: ShapePrimitiveKind;
  activeSpine?: LiveSpineStroke | null;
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
}

export function WorkspaceContextualTools({
  glyph,
  effectiveTool,
  contourCount,
  selectedNodeCount,
  hasWindingIssues,
  hasOverlapOrSelfIntersection,
  simplifyActive,
  expandStrokeActive,
  penDrawMode = 'contour',
  shapePrimitiveKind = 'rect',
  activeSpine = null,
  onGeometryTransform,
  onDuplicateSelection,
  onAlignOutline,
  onBooleanOp,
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
}: WorkspaceContextualToolsProps) {
  const { tr } = useUiLocale();
  const hasAsset = Boolean(glyph.asset);
  const hasBackgroundPath = Boolean(glyph.backgroundLayer && glyph.backgroundLayer.pathData.length > 0);
  const hasBackgroundAny = Boolean(
    hasBackgroundPath || glyph.backgroundLayer?.tracingImage,
  );
  const bgVisible = Boolean(glyph.backgroundLayer?.visible);

  const segIconBtn = (active: boolean) =>
    `w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent ${
      active
        ? 'bg-[#1E2B16] text-[#9BE048] shadow-[inset_0_-1.5px_0_#8CC63F]'
        : 'bg-transparent text-[#9FA6B4] hover:bg-[#2B303B] hover:text-white disabled:hover:text-[#9FA6B4]'
    }`;

  const segTextBtn = (active: boolean) =>
    `h-full px-2 shrink-0 flex items-center justify-center text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
      active
        ? 'bg-[#1E2B16] text-[#A3E052] font-semibold shadow-[inset_0_-1.5px_0_#8CC63F]'
        : 'bg-transparent text-[#9FA6B4] hover:bg-[#2B303B] hover:text-white'
    }`;

  const renderTransformGroup = () => {
    if (!onGeometryTransform && !onDuplicateSelection) return null;
    return (
      <div
        dir="ltr"
        role="group"
        aria-label={tr('Quick geometry transforms', 'تحويلات هندسية سريعة')}
        className="studio-segmented h-[22px] shrink-0"
      >
        {onGeometryTransform && (
          <>
            <StudioTooltip label={tr('Flip Horizontal', 'قلب أفقي')} side="bottom">
              <button
                type="button"
                data-testid="toolbar-flip-h"
                disabled={!hasAsset}
                onClick={() => onGeometryTransform({ kind: 'flip_h' })}
                aria-label={tr('Flip Horizontal', 'قلب أفقي')}
                className={segIconBtn(false)}
              >
                <FlipHorizontal weight="regular" className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>

            <StudioTooltip label={tr('Flip Vertical', 'قلب عمودي')} side="bottom">
              <button
                type="button"
                data-testid="toolbar-flip-v"
                disabled={!hasAsset}
                onClick={() => onGeometryTransform({ kind: 'flip_v' })}
                aria-label={tr('Flip Vertical', 'قلب عمودي')}
                className={segIconBtn(false)}
              >
                <FlipVertical weight="regular" className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>

            <StudioTooltip label={tr('Rotate 90° CCW', 'تدوير 90° عكس الساعة')} side="bottom">
              <button
                type="button"
                data-testid="toolbar-rotate-ccw"
                disabled={!hasAsset}
                onClick={() => onGeometryTransform({ kind: 'rotate', angleDeg: 90 })}
                aria-label={tr('Rotate 90 CCW', 'تدوير 90 عكس الساعة')}
                className={segIconBtn(false)}
              >
                <ArrowCounterClockwise weight="regular" className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>

            <StudioTooltip label={tr('Rotate 90° CW', 'تدوير 90° مع الساعة')} side="bottom">
              <button
                type="button"
                data-testid="toolbar-rotate-cw"
                disabled={!hasAsset}
                onClick={() => onGeometryTransform({ kind: 'rotate', angleDeg: -90 })}
                aria-label={tr('Rotate 90 CW', 'تدوير 90 مع الساعة')}
                className={segIconBtn(false)}
              >
                <ArrowClockwise weight="regular" className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>
          </>
        )}

        {onDuplicateSelection && (
          <StudioTooltip
            label={tr('Duplicate Contour / Selection', 'تكرار المسار أو التحديد')}
            shortcut="Ctrl+D"
            side="bottom"
          >
            <button
              type="button"
              data-testid="toolbar-duplicate"
              disabled={!hasAsset}
              onClick={onDuplicateSelection}
              aria-label={tr('Duplicate Contour', 'تكرار المسار')}
              className={segIconBtn(false)}
            >
              <Copy weight="regular" className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        )}
      </div>
    );
  };

  const renderAlignGroup = () => {
    if (!onAlignOutline) return null;
    return (
      <div
        dir="ltr"
        role="group"
        data-testid="workspace-toolbar-align"
        aria-label={tr('Quick outline alignment', 'محاذاة سريعة للمسار')}
        className="studio-segmented h-[22px] shrink-0"
      >
        <StudioTooltip label={tr('Align to Left Bearing (LSB)', 'محاذاة إلى الهامش الأيسر (LSB)')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-align-lsb"
            disabled={!hasAsset}
            onClick={() => onAlignOutline('align_lsb')}
            aria-label={tr('Align to Left Bearing', 'محاذاة إلى الهامش الأيسر')}
            className={segIconBtn(false)}
          >
            <AlignLeftSimple weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Center Horizontally in Advance Width', 'توسيط أفقي داخل عرض التقدم')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-align-center"
            disabled={!hasAsset}
            onClick={() => onAlignOutline('center_horizontal')}
            aria-label={tr('Center Horizontally', 'توسيط أفقي')}
            className={segIconBtn(false)}
          >
            <AlignCenterHorizontalSimple weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Align to Right Bearing (RSB)', 'محاذاة إلى الهامش الأيمن (RSB)')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-align-rsb"
            disabled={!hasAsset}
            onClick={() => onAlignOutline('align_rsb')}
            aria-label={tr('Align to Right Bearing', 'محاذاة إلى الهامش الأيمن')}
            className={segIconBtn(false)}
          >
            <AlignRightSimple weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Balance Sidebearings & Fit AW', 'موازنة الهوامش وضبط عرض التقدم')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-align-balance"
            disabled={!hasAsset}
            onClick={() => onAlignOutline('balance_bearings')}
            aria-label={tr('Balance Sidebearings', 'موازنة الهوامش')}
            className={segIconBtn(false)}
          >
            <ArrowsOutLineHorizontal weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Snap Bottom to Baseline (0u)', 'إلصاق أسفل الحرف بخط الأساس (0u)')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-align-baseline"
            disabled={!hasAsset}
            onClick={() => onAlignOutline('snap_baseline')}
            aria-label={tr('Snap to Baseline', 'محاذاة لخط الأساس')}
            className={segIconBtn(false)}
          >
            <AlignBottomSimple weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>
      </div>
    );
  };

  const renderBooleanGroup = () => {
    if (!onBooleanOp) return null;
    return (
      <div
        dir="ltr"
        role="group"
        aria-label={tr('Boolean operations', 'العمليات البولينية')}
        className="studio-segmented h-[22px] shrink-0"
      >
        <StudioTooltip
          label={tr('Union — Merge overlapping contours', 'دمج — توحيد المسارات المتداخلة وفك التقاطعات')}
          shortcut="Shift+U"
          side="bottom"
        >
          <button
            type="button"
            data-testid="toolbar-boolean-union"
            disabled={!hasAsset || contourCount === 0}
            onClick={() => onBooleanOp('union')}
            aria-label={tr('Union Contours', 'دمج المسارات')}
            className={
              hasOverlapOrSelfIntersection && hasAsset && contourCount > 0
                ? 'w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer bg-[#2C2618] text-[#E6C47A] hover:bg-[#3A321F] hover:text-[#F6DCA0]'
                : segIconBtn(false)
            }
          >
            <Unite
              weight={hasOverlapOrSelfIntersection ? 'fill' : 'regular'}
              className="w-[13px] h-[13px]"
            />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Subtract — Cut top contour out of base', 'طرح — قص المسار العلوي من الأساسي')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-boolean-subtract"
            disabled={!hasAsset || contourCount < 2}
            onClick={() => onBooleanOp('subtract')}
            aria-label={tr('Subtract Contours', 'طرح المسارات')}
            className={segIconBtn(false)}
          >
            <Subtract weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Intersect — Keep shared overlap only', 'تقاطع — الإبقاء على منطقة التقاطع المشتركة')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-boolean-intersect"
            disabled={!hasAsset || contourCount < 2}
            onClick={() => onBooleanOp('intersect')}
            aria-label={tr('Intersect Contours', 'تقاطع المسارات')}
            className={segIconBtn(false)}
          >
            <Intersect weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>

        <StudioTooltip label={tr('Exclude (XOR) — Punch out overlaps', 'استبعاد (XOR) — تفريغ مناطق التداخل')} side="bottom">
          <button
            type="button"
            data-testid="toolbar-boolean-exclude"
            disabled={!hasAsset || contourCount === 0}
            onClick={() => onBooleanOp('exclude')}
            aria-label={tr('Exclude Contours', 'استبعاد التداخل')}
            className={segIconBtn(false)}
          >
            <Exclude weight="regular" className="w-[13px] h-[13px]" />
          </button>
        </StudioTooltip>
      </div>
    );
  };

  const renderPathHygieneGroup = (includeExpand = true, includeWindingFix = true) => {
    const hasAny =
      onReverseContour ||
      (includeWindingFix && onAutoFixWinding) ||
      onAddExtrema ||
      onRoundCoordinates ||
      onToggleSimplify ||
      (includeExpand && onToggleExpandStroke);
    if (!hasAny) return null;

    return (
      <div
        dir="ltr"
        role="group"
        aria-label={tr('Path hygiene and winding tools', 'أدوات تنظيف المسار والاتجاه')}
        className="studio-segmented h-[22px] shrink-0"
      >
        {onAddExtrema && (
          <StudioTooltip
            label={tr('Add Extrema Nodes (+Extremes)', 'إضافة نقاط الأطراف (+Extremes)')}
            side="bottom"
          >
            <button
              type="button"
              data-testid="toolbar-add-extrema"
              disabled={!hasAsset || contourCount === 0}
              onClick={onAddExtrema}
              aria-label={tr('Add Extrema Nodes', 'إضافة نقاط الأطراف')}
              className={segIconBtn(false)}
            >
              <CrosshairSimple weight="regular" className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        )}

        {onRoundCoordinates && (
          <StudioTooltip
            label={tr('Round Coordinates to Integers', 'تقريب الإحداثيات لأعداد صحيحة')}
            side="bottom"
          >
            <button
              type="button"
              data-testid="toolbar-round-coords"
              disabled={!hasAsset || contourCount === 0}
              onClick={onRoundCoordinates}
              aria-label={tr('Round Coordinates', 'تقريب الإحداثيات')}
              className={segIconBtn(false)}
            >
              <Hash weight="regular" className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        )}

        {onReverseContour && (
          <StudioTooltip label={tr('Reverse Contour Direction', 'عكس اتجاه المسار')} side="bottom">
            <button
              type="button"
              data-testid="toolbar-reverse-contour"
              disabled={!hasAsset || contourCount === 0}
              onClick={onReverseContour}
              aria-label={tr('Reverse Contour', 'عكس اتجاه المسار')}
              className={segIconBtn(false)}
            >
              <Repeat weight="regular" className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        )}

        {includeWindingFix && onAutoFixWinding && (
          <StudioTooltip label={tr('Auto-Fix Contour Winding', 'إصلاح اتجاه المسارات تلقائيًا')} side="bottom">
            <button
              type="button"
              data-testid="toolbar-autofix-winding"
              disabled={!hasAsset || !hasWindingIssues}
              onClick={onAutoFixWinding}
              aria-label={tr('Auto-Fix Winding', 'إصلاح اتجاه المسار')}
              className={
                hasWindingIssues && hasAsset
                  ? 'w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer bg-[#2C2618] text-[#E6C47A] hover:bg-[#3A321F] hover:text-[#F6DCA0]'
                  : segIconBtn(false)
              }
            >
              <Wrench weight={hasWindingIssues ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        )}

        {onToggleSimplify && (
          <StudioTooltip label={tr('Simplify Path — Reduce redundant nodes', 'تبسيط المسار — تقليل العقد الزائدة')} side="bottom">
            <button
              type="button"
              data-testid="toolbar-simplify"
              disabled={!hasAsset}
              aria-pressed={simplifyActive}
              onClick={onToggleSimplify}
              aria-label={tr('Simplify Path', 'تبسيط المسار')}
              className={segIconBtn(simplifyActive)}
            >
              <BezierCurve weight={simplifyActive ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        )}

        {includeExpand && onToggleExpandStroke && (
          <StudioTooltip label={tr('Expand Stroke (Qalam)', 'تحويل الحد لمسار مغلق (قلم)')} side="bottom">
            <button
              type="button"
              data-testid="toolbar-expand-stroke"
              disabled={!hasAsset}
              aria-pressed={expandStrokeActive}
              onClick={onToggleExpandStroke}
              aria-label={tr('Expand Stroke (Qalam)', 'تحويل الحد لمسار مغلق')}
              className={segIconBtn(expandStrokeActive)}
            >
              <Feather
                weight={expandStrokeActive ? 'fill' : 'regular'}
                className={`w-[13px] h-[13px] ${
                  expandStrokeActive ? 'text-current' : hasAsset ? 'text-[#FBBF24]' : ''
                }`}
              />
            </button>
          </StudioTooltip>
        )}
      </div>
    );
  };

  const renderBackgroundQuickGroup = () => {
    if (!onToggleBackgroundVisible && !onCopyForegroundToBackground && !onSwapForegroundAndBackground) {
      return null;
    }
    return (
      <div
        dir="ltr"
        role="group"
        data-testid="workspace-toolbar-bg"
        aria-label={tr('Background layer quick actions', 'إجراءات طبقة الخلفية السريعة')}
        className="studio-segmented h-[22px] shrink-0"
      >
        {onToggleBackgroundVisible && (
          <StudioTooltip
            label={
              hasBackgroundAny
                ? tr('Toggle Background Layer Visibility', 'إظهار/إخفاء طبقة الخلفية')
                : tr('Background Layer (Copy foreground first)', 'طبقة الخلفية (انسخ المسار أولًا)')
            }
            side="bottom"
          >
            <button
              type="button"
              data-testid="toolbar-bg-toggle"
              disabled={!hasBackgroundAny}
              aria-pressed={hasBackgroundAny && bgVisible}
              onClick={onToggleBackgroundVisible}
              aria-label={tr('Toggle Background Layer', 'تبديل طبقة الخلفية')}
              className={segIconBtn(hasBackgroundAny && bgVisible)}
            >
              <Ghost
                weight={hasBackgroundAny && bgVisible ? 'fill' : 'regular'}
                className="w-[13px] h-[13px]"
              />
            </button>
          </StudioTooltip>
        )}

        {(onSwapForegroundAndBackground || onCopyForegroundToBackground) && (
          <StudioTooltip
            label={
              hasBackgroundPath
                ? tr('Swap Foreground ↔ Background', 'تبديل الأمامية مع الخلفية')
                : tr('Copy Foreground to Background Layer', 'نسخ المسار الحالي لطبقة الخلفية')
            }
            side="bottom"
          >
            <button
              type="button"
              data-testid="toolbar-bg-copy-swap"
              disabled={!hasAsset && !hasBackgroundPath}
              onClick={() => {
                if (hasBackgroundPath && onSwapForegroundAndBackground) {
                  onSwapForegroundAndBackground();
                } else if (hasAsset && onCopyForegroundToBackground) {
                  onCopyForegroundToBackground();
                }
              }}
              aria-label={
                hasBackgroundPath
                  ? tr('Swap Foreground and Background', 'تبديل الأمامية والخلفية')
                  : tr('Copy Foreground to Background', 'نسخ المسار للخلفية')
              }
              className={segIconBtn(false)}
            >
              <Swap weight="regular" className="w-[13px] h-[13px]" />
            </button>
          </StudioTooltip>
        )}
      </div>
    );
  };

  // --- CONTEXTUAL MODE 1: NODE EDITOR (N) ---
  if (effectiveTool === 'nodes') {
    return (
      <div
        data-testid="workspace-toolbar-vector-ops"
        data-context-mode="nodes"
        className="flex items-center gap-1.5 shrink-0"
      >
        <div
          dir="ltr"
          role="group"
          data-testid="workspace-toolbar-node-ops"
          aria-label={tr('Direct node operations', 'عمليات العقد المباشرة')}
          className="studio-segmented h-[22px] shrink-0"
        >
          {onConvertNodesType && (
            <>
              <StudioTooltip label={tr('Convert Selected Nodes to Smooth', 'تحويل العقد المحددة إلى ناعم')} side="bottom">
                <button
                  type="button"
                  data-testid="toolbar-node-smooth"
                  disabled={selectedNodeCount === 0}
                  onClick={() => onConvertNodesType('smooth')}
                  aria-label={tr('Smooth Node', 'عقدة ناعمة')}
                  className={segIconBtn(false)}
                >
                  <Circle weight="regular" className="w-[12px] h-[12px]" />
                </button>
              </StudioTooltip>

              <StudioTooltip label={tr('Convert Selected Nodes to Corner', 'تحويل العقد المحددة إلى زاوية')} side="bottom">
                <button
                  type="button"
                  data-testid="toolbar-node-corner"
                  disabled={selectedNodeCount === 0}
                  onClick={() => onConvertNodesType('corner')}
                  aria-label={tr('Corner Node', 'عقدة زاوية')}
                  className={segIconBtn(false)}
                >
                  <Square weight="regular" className="w-[12px] h-[12px]" />
                </button>
              </StudioTooltip>
            </>
          )}

          {onAlignSelectedNodes && (
            <>
              <StudioTooltip label={tr('Align Selected Nodes Vertically (X)', 'محاذاة العقد المحددة عموديًا (X)')} side="bottom">
                <button
                  type="button"
                  data-testid="toolbar-node-align-x"
                  disabled={selectedNodeCount < 2}
                  onClick={() => onAlignSelectedNodes('x')}
                  aria-label={tr('Align Nodes Vertically', 'محاذاة العقد عموديًا')}
                  className={segIconBtn(false)}
                >
                  <AlignCenterHorizontalSimple weight="regular" className="w-[13px] h-[13px]" />
                </button>
              </StudioTooltip>

              <StudioTooltip label={tr('Align Selected Nodes Horizontally (Y)', 'محاذاة العقد المحددة أفقيًا (Y)')} side="bottom">
                <button
                  type="button"
                  data-testid="toolbar-node-align-y"
                  disabled={selectedNodeCount < 2}
                  onClick={() => onAlignSelectedNodes('y')}
                  aria-label={tr('Align Nodes Horizontally', 'محاذاة العقد أفقيًا')}
                  className={segIconBtn(false)}
                >
                  <AlignCenterVerticalSimple weight="regular" className="w-[13px] h-[13px]" />
                </button>
              </StudioTooltip>
            </>
          )}

          {onBalanceHandles && (
            <StudioTooltip label={tr('Balance Curve Handles', 'موازنة أذرع المنحنى')} side="bottom">
              <button
                type="button"
                data-testid="toolbar-node-balance"
                disabled={selectedNodeCount === 0}
                onClick={onBalanceHandles}
                aria-label={tr('Balance Handles', 'موازنة الأذرع')}
                className={segIconBtn(false)}
              >
                <Scales weight="regular" className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>
          )}

          {onRetractHandles && (
            <StudioTooltip label={tr('Retract Handles to Corner', 'سحب الأذرع للداخل')} side="bottom">
              <button
                type="button"
                data-testid="toolbar-node-retract"
                disabled={selectedNodeCount === 0}
                onClick={onRetractHandles}
                aria-label={tr('Retract Handles', 'سحب الأذرع')}
                className={segIconBtn(false)}
              >
                <LineSegments weight="regular" className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>
          )}

          {onDeleteSelectedNodes && (
            <StudioTooltip label={tr('Delete Selected Nodes', 'حذف العقد المحددة')} shortcut="Del" side="bottom">
              <button
                type="button"
                data-testid="toolbar-node-delete"
                disabled={selectedNodeCount === 0}
                onClick={onDeleteSelectedNodes}
                aria-label={tr('Delete Selected Nodes', 'حذف العقد المحددة')}
                className="w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer bg-transparent text-[#B8BEC9] hover:bg-[#522026] hover:text-[#FECACA] disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#B8BEC9]"
              >
                <Trash weight="regular" className="w-[13px] h-[13px]" />
              </button>
            </StudioTooltip>
          )}
        </div>

        {renderPathHygieneGroup(true, true)}
        {renderBackgroundQuickGroup()}
      </div>
    );
  }

  // --- CONTEXTUAL MODE 2: WIDTH TOOL (W) & CALLIGRAPHIC NIB (Q) ---
  if (effectiveTool === 'width' || effectiveTool === 'calligraphy') {
    const applySpineMode = (mode: SpineWidthMode) => {
      if (!activeSpine || !onUpdateLiveSpine) return;
      const draft = cloneLiveSpineStroke(activeSpine);
      draft.mode = mode;
      onUpdateLiveSpine(draft);
    };

    return (
      <div
        data-testid="workspace-toolbar-vector-ops"
        data-context-mode="spine"
        className="flex items-center gap-1.5 shrink-0"
      >
        {activeSpine && onUpdateLiveSpine && (
          <div
            role="group"
            data-testid="workspace-toolbar-spine-mode"
            aria-label={tr('Live spine stroke mode', 'نمط السبلاين الحي')}
            className="studio-segmented h-[22px] shrink-0"
          >
            <button
              type="button"
              data-testid="toolbar-spine-mode-perpendicular"
              aria-pressed={activeSpine.mode === 'perpendicular'}
              onClick={() => applySpineMode('perpendicular')}
              className={segTextBtn(activeSpine.mode === 'perpendicular')}
            >
              {tr('Geometric', 'هندسي')}
            </button>
            <button
              type="button"
              data-testid="toolbar-spine-mode-calligraphic"
              aria-pressed={activeSpine.mode === 'calligraphic'}
              onClick={() => applySpineMode('calligraphic')}
              className={segTextBtn(activeSpine.mode === 'calligraphic')}
            >
              {tr('Qalam', 'قلم خطي')}
            </button>
          </div>
        )}

        {activeSpine && (onFlipSpineProfile || onContinueLiveSpine) && (
          <div
            dir="ltr"
            role="group"
            aria-label={tr('Live spine quick actions', 'إجراءات السبلاين السريعة')}
            className="studio-segmented h-[22px] shrink-0"
          >
            {onFlipSpineProfile && (
              <StudioTooltip label={tr('Flip Spine Width Profile', 'عكس منحنى سماكة السبلاين')} side="bottom">
                <button
                  type="button"
                  data-testid="toolbar-spine-flip-profile"
                  onClick={() => onFlipSpineProfile(activeSpine.id)}
                  aria-label={tr('Flip Spine Profile', 'عكس بروفايل السبلاين')}
                  className={segIconBtn(false)}
                >
                  <Swap weight="regular" className="w-[13px] h-[13px]" />
                </button>
              </StudioTooltip>
            )}
            {onContinueLiveSpine && (
              <StudioTooltip label={tr('Continue Drawing Active Spine', 'متابعة رسم السبلاين النشط')} side="bottom">
                <button
                  type="button"
                  data-testid="toolbar-spine-continue"
                  disabled={activeSpine.closed}
                  onClick={() => onContinueLiveSpine(activeSpine.id)}
                  aria-label={tr('Continue Live Spine', 'متابعة السبلاين')}
                  className={segIconBtn(false)}
                >
                  <PenNib weight="regular" className="w-[13px] h-[13px]" />
                </button>
              </StudioTooltip>
            )}
          </div>
        )}

        {renderTransformGroup()}
        {renderAlignGroup()}
        {renderPathHygieneGroup(true, false)}
        {renderBackgroundQuickGroup()}
      </div>
    );
  }

  // --- CONTEXTUAL MODE 3: PEN TOOL (P) ---
  if (effectiveTool === 'pen') {
    return (
      <div
        data-testid="workspace-toolbar-vector-ops"
        data-context-mode="pen"
        className="flex items-center gap-1.5 shrink-0"
      >
        {onSetPenDrawMode && (
          <div
            role="group"
            data-testid="workspace-toolbar-pen-mode"
            aria-label={tr('Pen drawing mode', 'نمط الرسم بالقلم')}
            className="studio-segmented h-[22px] shrink-0"
          >
            <button
              type="button"
              data-testid="toolbar-pen-mode-contour"
              aria-pressed={penDrawMode === 'contour'}
              onClick={() => onSetPenDrawMode('contour')}
              className={segTextBtn(penDrawMode === 'contour')}
            >
              {tr('Outline', 'مسار')}
            </button>
            <button
              type="button"
              data-testid="toolbar-pen-mode-live-spine"
              aria-pressed={penDrawMode === 'live_spine'}
              onClick={() => onSetPenDrawMode('live_spine')}
              className={segTextBtn(penDrawMode === 'live_spine')}
            >
              {tr('Live Spine', 'سبلاين حي')}
            </button>
          </div>
        )}

        {renderPathHygieneGroup(true, true)}
        {renderAlignGroup()}
        {renderBackgroundQuickGroup()}
      </div>
    );
  }

  // --- CONTEXTUAL MODE 4: SHAPES & NUQTA (R) ---
  if (effectiveTool === 'shapes') {
    const shapeOptions: Array<{
      kind: ShapePrimitiveKind;
      label: string;
      icon: typeof Square;
    }> = [
      { kind: 'rect', label: tr('Rectangle', 'مستطيل'), icon: Square },
      { kind: 'ellipse', label: tr('Ellipse / Round Dot', 'دائرة / نقطة مستديرة'), icon: Circle },
      { kind: 'diamond', label: tr('Calligraphic Diamond Nuqta', 'نقطة خطية معينية'), icon: Diamond },
    ];

    return (
      <div
        data-testid="workspace-toolbar-vector-ops"
        data-context-mode="shapes"
        className="flex items-center gap-1.5 shrink-0"
      >
        {onSelectShapePrimitiveKind && (
          <div
            dir="ltr"
            role="group"
            data-testid="workspace-toolbar-shape-kind"
            aria-label={tr('Shape primitive', 'نوع الشكل الهندسي')}
            className="studio-segmented h-[22px] shrink-0"
          >
            {shapeOptions.map(({ kind, label, icon: Icon }) => {
              const active = shapePrimitiveKind === kind;
              return (
                <StudioTooltip key={kind} label={label} side="bottom">
                  <button
                    type="button"
                    data-testid={`toolbar-shape-${kind}`}
                    aria-pressed={active}
                    onClick={() => onSelectShapePrimitiveKind(kind)}
                    aria-label={label}
                    className={segIconBtn(active)}
                  >
                    <Icon weight={active ? 'fill' : 'regular'} className="w-[13px] h-[13px]" />
                  </button>
                </StudioTooltip>
              );
            })}
          </div>
        )}

        {renderBooleanGroup()}
        {renderAlignGroup()}
        {renderTransformGroup()}
        {renderBackgroundQuickGroup()}
      </div>
    );
  }

  // --- DEFAULT MODE (SELECT / TRANSFORM / KNIFE / ANCHOR / MEASURE / PAN) ---
  return (
    <div
      data-testid="workspace-toolbar-vector-ops"
      data-context-mode="default"
      className="flex items-center gap-1.5 shrink-0"
    >
      {renderTransformGroup()}
      {renderAlignGroup()}
      {renderBooleanGroup()}
      {renderPathHygieneGroup(true, true)}
      {renderBackgroundQuickGroup()}
    </div>
  );
}
