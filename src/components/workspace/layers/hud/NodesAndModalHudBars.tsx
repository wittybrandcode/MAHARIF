import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowsInLineHorizontal,
  BezierCurve,
  Check,
  Columns,
  Feather,
  Scales,
  Sparkle,
  X,
} from '@phosphor-icons/react';
import {
  CALLIGRAPHIC_NIB_PRESETS,
  type CalligraphicNibSettings,
  type CalligraphicPresetId,
  type ExpandGraphStrokesResult,
  type SimplifyGraphResult,
} from '../../../../domain/proVectorTools';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { StudioNumberInput } from '../../../ui/StudioNumberInput';

export interface NodesHudBarProps {
  selectedNodeIdsCount: number;
  liveSpinesCount: number;
  onToggleSelectedNodesType: () => void;
  onBalanceHandles: () => void;
  onRetractHandles: () => void;
  onAlignSelectedNodes: (axis: 'x' | 'y') => void;
  onDistributeSelectedNodes: () => void;
}

export function NodesHudBar({
  selectedNodeIdsCount,
  liveSpinesCount,
  onToggleSelectedNodesType,
  onBalanceHandles,
  onRetractHandles,
  onAlignSelectedNodes,
  onDistributeSelectedNodes,
}: NodesHudBarProps) {
  const { tr } = useUiLocale();

  return (
    <>
      {selectedNodeIdsCount >= 1 && (
        <>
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
          <span className="w-px h-3.5 bg-line-default mx-0.5 shrink-0" aria-hidden="true" />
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
        <span
          data-testid="nodes-live-spine-tip"
          className="px-1 text-[10px] text-status-info-soft whitespace-nowrap shrink-0"
        >
          {tr(
            'Live Spine: Dbl-click curve to add node · Dbl-click node: smooth/corner · Del: remove',
            'سبلاين حي: نقر مزدوج على الخط لإضافة نقطة · نقر مزدوج على العقدة: ناعم/زاوية · Del: حذف',
          )}
        </span>
      )}
    </>
  );
}

export interface SimplifyFloatingBarProps {
  hasContextToolbar: boolean;
  simplifyTolerance: number;
  simplifyPreview: SimplifyGraphResult | null;
  onSetSimplifyTolerance?: (tol: number) => void;
  onApplySimplify?: () => void;
  onCancelSimplify?: () => void;
}

export function SimplifyFloatingBar({
  hasContextToolbar,
  simplifyTolerance,
  simplifyPreview,
  onSetSimplifyTolerance,
  onApplySimplify,
  onCancelSimplify,
}: SimplifyFloatingBarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="workspace-simplify-bar"
      onMouseDown={(e) => e.stopPropagation()}
      className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-2.5 py-1.5 rounded-none bg-surface-panel border border-accent-primary/80 shadow-xl text-[11px] text-ink-primary whitespace-nowrap ${
        hasContextToolbar ? 'top-12' : 'top-3'
      }`}
    >
      <span className="inline-flex items-center gap-1 font-semibold text-accent-primary">
        <Sparkle weight="fill" className="w-3.5 h-3.5" />
        <span>{tr('Simplify', 'تبسيط')}</span>
      </span>
      <label className="inline-flex items-center gap-1.5 text-[10px] text-ink-secondary">
        <span>{tr('Tolerance', 'التسامح')}</span>
        <input
          type="range"
          dir="ltr"
          data-testid="simplify-tolerance-slider"
          aria-label={tr('Simplify tolerance in font units', 'تسامح التبسيط بوحدات الخط')}
          min={1}
          max={24}
          step={0.5}
          value={simplifyTolerance}
          onChange={(e) => onSetSimplifyTolerance?.(Number(e.target.value))}
          className="w-24 accent-accent-primary cursor-pointer"
        />
        <span dir="ltr" className="font-mono tabular-nums text-ink-primary w-8 text-center">
          {simplifyTolerance}u
        </span>
      </label>
      <span
        dir="ltr"
        data-testid="simplify-node-delta"
        className={`font-mono text-[10.5px] tabular-nums px-1.5 py-0.5 border rounded-none ${
          simplifyPreview?.changed
            ? 'bg-accent-surface border-accent-border text-accent-primary'
            : 'bg-surface-raised border-line-default text-ink-muted'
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
        className="p-1 rounded-none studio-btn hover:text-status-danger-soft cursor-pointer"
      >
        <X weight="bold" className="w-3 h-3" />
      </button>
    </div>
  );
}

export interface ExpandStrokeFloatingBarProps {
  hasContextToolbar: boolean;
  calligraphySettings: CalligraphicNibSettings;
  expandStrokePreview: ExpandGraphStrokesResult | null;
  onSetCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  onApplyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
  onApplyExpandStroke?: () => void;
  onCancelExpandStroke?: () => void;
}

export function ExpandStrokeFloatingBar({
  hasContextToolbar,
  calligraphySettings,
  expandStrokePreview,
  onSetCalligraphySettings,
  onApplyCalligraphyPreset,
  onApplyExpandStroke,
  onCancelExpandStroke,
}: ExpandStrokeFloatingBarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="workspace-expand-stroke-bar"
      onMouseDown={(e) => e.stopPropagation()}
      className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-none bg-surface-panel border border-status-warn/85 shadow-xl text-[11px] text-ink-primary whitespace-nowrap max-w-[96%] overflow-x-auto ${
        hasContextToolbar ? 'top-12' : 'top-3'
      }`}
    >
      <span className="inline-flex items-center gap-1 font-semibold text-status-warn shrink-0">
        <Feather weight="fill" className="w-3.5 h-3.5" />
        <span>{tr('Expand Stroke', 'توسيع الحد')}</span>
      </span>

      <div className="studio-segmented h-[22px] shrink-0">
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
              className={`h-full px-1.5 text-[10px] cursor-pointer shrink-0 transition-colors ${
                isActive
                  ? 'bg-accent-primary/20 text-accent-primary font-semibold'
                  : 'bg-transparent text-ink-secondary hover:bg-surface-elevated hover:text-white'
              }`}
            >
              {locale === 'ar' ? preset.labelAr : preset.labelEn}
            </button>
          );
        })}
      </div>

      <StudioNumberInput
        size="2xs"
        prefix="W"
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
        className="w-[70px] shrink-0"
      />

      <StudioNumberInput
        size="2xs"
        prefix="∠"
        unit="°"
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
        className="w-[72px] shrink-0"
      />

      <StudioNumberInput
        size="2xs"
        prefix="C"
        unit="%"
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
        className="w-[72px] shrink-0"
      />

      <span
        dir="ltr"
        data-testid="expand-stroke-delta"
        className={`font-mono text-[10px] tabular-nums px-1.5 py-0.5 border rounded-none shrink-0 ${
          expandStrokePreview?.changed
            ? 'bg-status-warn-surface border-status-warn-border text-status-warn'
            : 'bg-surface-raised border-line-default text-ink-muted'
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
        className="p-1 rounded-none studio-btn hover:text-status-danger-soft cursor-pointer shrink-0"
      >
        <X weight="bold" className="w-3 h-3" />
      </button>
    </div>
  );
}
