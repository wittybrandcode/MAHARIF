import {
  AlignBottomSimple,
  AlignCenterHorizontalSimple,
  AlignLeftSimple,
  AlignRightSimple,
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowsOutLineHorizontal,
  Copy,
  Exclude,
  FlipHorizontal,
  FlipVertical,
  Intersect,
  Subtract,
  Unite,
} from '@phosphor-icons/react';
import type { BooleanOperationKind } from '../../../domain/proVectorTools';
import type { OutlineAlignmentCommand } from '../../../domain/workspaceEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';

export const segIconBtn = (active: boolean) =>
  `w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent ${
    active
      ? 'bg-accent-surface text-accent-hover shadow-[inset_0_-1.5px_0_#8CC63F]'
      : 'bg-transparent text-ink-secondary hover:bg-surface-hover hover:text-white disabled:hover:text-ink-secondary'
  }`;

export const segTextBtn = (active: boolean) =>
  `h-full px-2 shrink-0 flex items-center justify-center text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
    active
      ? 'bg-accent-surface text-accent-soft font-semibold shadow-[inset_0_-1.5px_0_#8CC63F]'
      : 'bg-transparent text-ink-secondary hover:bg-surface-hover hover:text-white'
  }`;

export function TransformToolGroup({
  hasAsset,
  onGeometryTransform,
  onDuplicateSelection,
}: {
  hasAsset: boolean;
  onGeometryTransform?: (
    options:
      | { kind: 'flip_h' }
      | { kind: 'flip_v' }
      | { kind: 'rotate'; angleDeg: number }
      | { kind: 'slant'; angleDeg: number },
  ) => void;
  onDuplicateSelection?: () => void;
}) {
  const { tr } = useUiLocale();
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
}

export function AlignToolGroup({
  hasAsset,
  onAlignOutline,
}: {
  hasAsset: boolean;
  onAlignOutline?: (cmd: OutlineAlignmentCommand) => void;
}) {
  const { tr } = useUiLocale();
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
}

export function BooleanToolGroup({
  hasAsset,
  contourCount,
  hasOverlapOrSelfIntersection,
  onBooleanOp,
}: {
  hasAsset: boolean;
  contourCount: number;
  hasOverlapOrSelfIntersection: boolean;
  onBooleanOp?: (op: BooleanOperationKind) => void;
}) {
  const { tr } = useUiLocale();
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
              ? 'w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer bg-status-warn-surface text-status-warn-soft hover:bg-status-warn-surface hover:text-status-warn-soft'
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
}
