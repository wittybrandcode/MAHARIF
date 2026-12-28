import {
  BezierCurve,
  Broom,
  CrosshairSimple,
  Feather,
  Ghost,
  Hash,
  Repeat,
  Swap,
  Wrench,
} from '@phosphor-icons/react';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';
import { segIconBtn } from './ContextualSharedGroups';

export function PathHygieneToolGroup({
  hasAsset,
  contourCount,
  hasWindingIssues,
  simplifyActive,
  expandStrokeActive,
  includeExpand = true,
  includeWindingFix = true,
  onCleanUpPath,
  onReverseContour,
  onAutoFixWinding,
  onAddExtrema,
  onRoundCoordinates,
  onToggleSimplify,
  onToggleExpandStroke,
}: {
  hasAsset: boolean;
  contourCount: number;
  hasWindingIssues: boolean;
  simplifyActive: boolean;
  expandStrokeActive: boolean;
  includeExpand?: boolean;
  includeWindingFix?: boolean;
  onCleanUpPath?: () => void;
  onReverseContour?: () => void;
  onAutoFixWinding?: () => void;
  onAddExtrema?: () => void;
  onRoundCoordinates?: () => void;
  onToggleSimplify?: () => void;
  onToggleExpandStroke?: () => void;
}) {
  const { tr } = useUiLocale();
  const hasAny =
    onCleanUpPath ||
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
      {onCleanUpPath && (
        <StudioTooltip
          label={tr(
            'Clean Up Path — Remove duplicate nodes, zero handles & fix winding',
            'تنظيف المسار — إزالة النقاط المكررة والمقابض الصفرية وإصلاح الالتفاف',
          )}
          side="bottom"
        >
          <button
            type="button"
            data-testid="toolbar-clean-up-path"
            disabled={!hasAsset || contourCount === 0}
            onClick={onCleanUpPath}
            aria-label={tr('Clean Up Path', 'تنظيف المسار')}
            className={segIconBtn(false)}
          >
            <Broom
              weight="regular"
              className={`w-[13px] h-[13px] ${hasAsset && contourCount > 0 ? 'text-accent-primary' : ''}`}
            />
          </button>
        </StudioTooltip>
      )}

      {onAddExtrema && (
        <StudioTooltip label={tr('Add Extrema Nodes (+Extremes)', 'إضافة نقاط الأطراف (+Extremes)')} side="bottom">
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
        <StudioTooltip label={tr('Round Coordinates to Integers', 'تقريب الإحداثيات لأعداد صحيحة')} side="bottom">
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
                ? 'w-[22px] h-full shrink-0 flex items-center justify-center transition-colors cursor-pointer bg-status-warn-surface text-status-warn-soft hover:bg-status-warn-surface hover:text-status-warn-soft'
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
                expandStrokeActive ? 'text-current' : hasAsset ? 'text-status-warn' : ''
              }`}
            />
          </button>
        </StudioTooltip>
      )}
    </div>
  );
}

export function BackgroundQuickToolGroup({
  hasAsset,
  hasBackgroundPath,
  hasBackgroundAny,
  bgVisible,
  onToggleBackgroundVisible,
  onCopyForegroundToBackground,
  onSwapForegroundAndBackground,
}: {
  hasAsset: boolean;
  hasBackgroundPath: boolean;
  hasBackgroundAny: boolean;
  bgVisible: boolean;
  onToggleBackgroundVisible?: () => void;
  onCopyForegroundToBackground?: () => void;
  onSwapForegroundAndBackground?: () => void;
}) {
  const { tr } = useUiLocale();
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
}
