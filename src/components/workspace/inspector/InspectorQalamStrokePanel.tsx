import { Feather, PenNib } from '@phosphor-icons/react';
import {
  CALLIGRAPHIC_NIB_PRESETS,
  type CalligraphicNibSettings,
  type CalligraphicPresetId,
} from '../../../domain/proVectorTools';
import type { SpineCapStyle } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioNumberInput } from '../../ui/StudioNumberInput';
import type { ActiveTool } from '../workspaceTypes';

interface InspectorQalamStrokePanelProps {
  effectiveTool: ActiveTool;
  calligraphySettings: CalligraphicNibSettings;
  onSetCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  onApplyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
  penDrawMode: 'contour' | 'live_spine';
  onSetPenDrawMode: (mode: 'contour' | 'live_spine') => void;
  penSpineBaseWidth: number;
  onSetPenSpineBaseWidth: (width: number) => void;
}

const TERMINAL_OPTIONS: ReadonlyArray<{
  value: SpineCapStyle;
  labelEn: string;
  labelAr: string;
}> = [
  { value: 'flat', labelEn: 'Flat', labelAr: 'مسطّح' },
  { value: 'chisel', labelEn: 'Chisel', labelAr: 'إزميل' },
  { value: 'taper', labelEn: 'Taper', labelAr: 'مدبّب' },
  { value: 'tarwis', labelEn: 'Tarwis', labelAr: 'ترويس' },
  { value: 'round', labelEn: 'Round', labelAr: 'دائري' },
];

/**
 * Focused stroke inspector shown when drawing with Pen (P) or Arabic Qalam (Q):
 * exposes only Nib Angle, Stroke Thickness, Contrast, and Start/End Terminals.
 */
export function InspectorQalamStrokePanel({
  effectiveTool,
  calligraphySettings,
  onSetCalligraphySettings,
  onApplyCalligraphyPreset,
  penDrawMode,
  onSetPenDrawMode,
  penSpineBaseWidth,
  onSetPenSpineBaseWidth,
}: InspectorQalamStrokePanelProps) {
  const { tr } = useUiLocale();
  const isPen = effectiveTool === 'pen';
  const showNibParams = !isPen || penDrawMode === 'live_spine';

  return (
    <div
      data-testid="inspector-qalam-stroke-panel"
      className="space-y-3 p-2.5 bg-surface-well border border-white/[0.08] rounded-none"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-bright">
          {isPen ? (
            <PenNib weight="duotone" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          ) : (
            <Feather weight="duotone" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          )}
          <span>
            {isPen
              ? tr('Pen Drawing Mode', 'وضع رسم القلم')
              : tr('Arabic Qalam Nib', 'خصائص القصبة العربية')}
          </span>
        </span>
        <span dir="ltr" className="text-[10px] font-mono text-ink-muted">
          {isPen ? 'P' : 'Q'}
        </span>
      </div>

      {isPen && (
        <div className="studio-segmented flex w-full h-6 p-[2px] gap-[2px]">
          <button
            type="button"
            data-testid="inspector-pen-mode-contour"
            aria-pressed={penDrawMode === 'contour'}
            onClick={() => onSetPenDrawMode('contour')}
            className={`flex-1 h-full rounded-none text-[10.5px] cursor-pointer transition-colors ${
              penDrawMode === 'contour'
                ? 'bg-surface-elevated text-ink-bright font-semibold'
                : 'bg-transparent text-ink-muted hover:text-ink-primary'
            }`}
          >
            {tr('Bezier Contour', 'مسار مغلق')}
          </button>
          <button
            type="button"
            data-testid="inspector-pen-mode-spine"
            aria-pressed={penDrawMode === 'live_spine'}
            onClick={() => onSetPenDrawMode('live_spine')}
            className={`flex-1 h-full rounded-none text-[10.5px] cursor-pointer transition-colors ${
              penDrawMode === 'live_spine'
                ? 'bg-surface-elevated text-ink-bright font-semibold'
                : 'bg-transparent text-ink-muted hover:text-ink-primary'
            }`}
          >
            {tr('Live Spine', 'سبلاين حي')}
          </button>
        </div>
      )}

      {showNibParams ? (
        <>
          {/* Script Presets */}
          {!isPen && (
            <div className="space-y-1">
              <span className="block text-[10px] text-ink-muted">
                {tr('Calligraphy Presets', 'إعدادات الخط السريعة')}
              </span>
              <div className="grid grid-cols-3 gap-1">
                {CALLIGRAPHIC_NIB_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`qalam-preset-${preset.id}`}
                    onClick={() => onApplyCalligraphyPreset(preset.id)}
                    className="studio-btn h-6 px-1.5 text-[10.5px] font-medium truncate cursor-pointer"
                  >
                    {tr(preset.labelEn, preset.labelAr)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Core 3 Calligraphic Controls: Angle, Width, Contrast */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className="space-y-1">
              <label htmlFor="ctx-qalam-angle" className="block text-[10px] text-ink-muted">
                {tr('Angle', 'الزاوية')}
              </label>
              <StudioNumberInput
                id="ctx-qalam-angle"
                data-testid="ctx-qalam-angle"
                size="2xs"
                min={0}
                max={180}
                step={1}
                unit="°"
                value={Math.round(calligraphySettings.angleDeg)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onSetCalligraphySettings({ angleDeg: ((v % 180) + 180) % 180 });
                  }
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ctx-qalam-width" className="block text-[10px] text-ink-muted">
                {tr('Width', 'السماكة')}
              </label>
              <StudioNumberInput
                id="ctx-qalam-width"
                data-testid="ctx-qalam-width"
                size="2xs"
                min={6}
                max={400}
                step={2}
                unit="u"
                value={Math.round(isPen ? penSpineBaseWidth : calligraphySettings.width)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  const clamped = Math.max(6, Math.min(400, v));
                  if (isPen) {
                    onSetPenSpineBaseWidth(clamped);
                  } else {
                    onSetCalligraphySettings({ width: clamped });
                  }
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ctx-qalam-contrast" className="block text-[10px] text-ink-muted">
                {tr('Contrast', 'التباين')}
              </label>
              <StudioNumberInput
                id="ctx-qalam-contrast"
                data-testid="ctx-qalam-contrast"
                size="2xs"
                min={5}
                max={100}
                step={5}
                unit="%"
                value={Math.round(calligraphySettings.contrast * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onSetCalligraphySettings({
                      contrast: Math.max(0.05, Math.min(1, v / 100)),
                    });
                  }
                }}
              />
            </div>
          </div>

          {/* Start & End Terminals */}
          {!isPen && (
            <div className="space-y-2 pt-1.5 border-t border-white/[0.06]">
              <div className="space-y-1">
                <span className="block text-[10px] text-ink-muted">
                  {tr('Start Terminal', 'بداية القلم')}
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {TERMINAL_OPTIONS.map((opt) => {
                    const active = (calligraphySettings.startCap ?? 'chisel') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSetCalligraphySettings({ startCap: opt.value })}
                        className={`h-6 px-1 text-[10px] rounded-none cursor-pointer transition-colors truncate ${
                          active
                            ? 'bg-accent-primary/[0.16] border border-accent-primary/40 text-accent-soft font-semibold'
                            : 'studio-btn text-ink-secondary hover:text-ink-bright'
                        }`}
                      >
                        {tr(opt.labelEn, opt.labelAr)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[10px] text-ink-muted">
                  {tr('End Terminal', 'نهاية القلم')}
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {TERMINAL_OPTIONS.map((opt) => {
                    const active = (calligraphySettings.endCap ?? 'taper') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSetCalligraphySettings({ endCap: opt.value })}
                        className={`h-6 px-1 text-[10px] rounded-none cursor-pointer transition-colors truncate ${
                          active
                            ? 'bg-accent-primary/[0.16] border border-accent-primary/40 text-accent-soft font-semibold'
                            : 'studio-btn text-ink-secondary hover:text-ink-bright'
                        }`}
                      >
                        {tr(opt.labelEn, opt.labelAr)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="text-[11px] text-ink-muted leading-relaxed">
          {tr(
            'Click to place sharp nodes, drag to pull cubic Bezier handles, and press Enter or click the start point to close the contour.',
            'انقر لوضع عقدة حادة، اسحب لشدّ أذرع بيزييه، واضغط Enter أو انقر على نقطة البداية لإغلاق المسار.',
          )}
        </p>
      )}
    </div>
  );
}
