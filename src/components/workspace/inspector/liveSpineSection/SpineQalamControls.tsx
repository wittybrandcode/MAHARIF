import { Eye, EyeSlash, Lock, LockOpen, PenNib } from '@phosphor-icons/react';
import type { LiveSpineStroke, SpineWidthMode } from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { StudioNumberInput } from '../../../ui/StudioNumberInput';

interface SpineQalamControlsProps {
  activeSpine: LiveSpineStroke;
  onContinueLiveSpine?: (spineId: string) => void;
  onPatchActiveSpine: (updater: (draft: LiveSpineStroke) => void) => void;
}

export function SpineQalamControls({
  activeSpine,
  onContinueLiveSpine,
  onPatchActiveSpine,
}: SpineQalamControlsProps) {
  const { tr } = useUiLocale();

  return (
    <>
      {/* Non-destructive status badge + Continue Spine button */}
      <div className="flex items-center justify-between gap-1.5 pb-2 border-b border-white/[0.06]">
        <span
          data-testid="live-spine-non-destructive-badge"
          className="inline-flex items-center gap-1.5 text-[10px] font-medium text-ink-secondary"
        >
          <span className="w-1.5 h-1.5 rounded-none bg-accent-primary shrink-0" />
          <span>{tr('Live · Auto-expands on Export', 'حي · يُصدَّر تلقائياً بدون Bake')}</span>
        </span>
        {!activeSpine.closed && onContinueLiveSpine && (
          <button
            type="button"
            data-testid="live-spine-continue"
            onClick={() => onContinueLiveSpine(activeSpine.id)}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 studio-chip text-[9.5px] font-medium text-ink-secondary hover:text-white cursor-pointer shrink-0"
          >
            <PenNib weight="regular" className="w-2.5 h-2.5 text-ink-secondary" />
            <span>{tr('Continue', 'متابعة')}</span>
          </button>
        )}
      </div>

      {/* Mode toggle + visibility / lock */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="studio-segmented flex flex-1 h-6 p-[2px] gap-[2px]">
          {(
            [
              ['perpendicular', tr('Geometric', 'هندسي')],
              ['calligraphic', tr('Qalam', 'قلم خطي')],
            ] as Array<[SpineWidthMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              data-testid={`live-spine-mode-${mode}`}
              aria-pressed={activeSpine.mode === mode}
              onClick={() =>
                onPatchActiveSpine((draft) => {
                  draft.mode = mode;
                })
              }
              className={`flex-1 h-full rounded-none text-[10.5px] cursor-pointer transition-colors ${
                activeSpine.mode === mode
                  ? 'bg-surface-raised text-ink-bright font-semibold'
                  : 'bg-transparent text-ink-muted font-medium hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="studio-segmented h-6 p-[2px] gap-[1px] shrink-0">
          <button
            type="button"
            aria-label={tr('Toggle spine visibility', 'إظهار/إخفاء السبلاين')}
            onClick={() =>
              onPatchActiveSpine((draft) => {
                draft.visible = !draft.visible;
              })
            }
            className="w-6 h-full rounded-none flex items-center justify-center bg-transparent text-ink-secondary hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            {activeSpine.visible ? (
              <Eye weight="fill" className="w-3.5 h-3.5 text-accent-primary" />
            ) : (
              <EyeSlash weight="regular" className="w-3.5 h-3.5 text-ink-dim" />
            )}
          </button>
          <button
            type="button"
            aria-label={tr('Toggle spine lock', 'قفل/فتح السبلاين')}
            onClick={() =>
              onPatchActiveSpine((draft) => {
                draft.locked = !draft.locked;
              })
            }
            className="w-6 h-full rounded-none flex items-center justify-center bg-transparent text-ink-secondary hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            {activeSpine.locked ? (
              <Lock weight="fill" className="w-3.5 h-3.5 text-status-warn" />
            ) : (
              <LockOpen weight="regular" className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Base Width / Angle / Contrast */}
      <div className="grid grid-cols-3 gap-1.5">
        <div className="space-y-0.5">
          <span className="block text-[9.5px] text-ink-muted">{tr('Base W', 'العرض')}</span>
          <StudioNumberInput
            size="2xs"
            data-testid="live-spine-base-width"
            aria-label={tr('Base Width', 'العرض الأساسي')}
            min={4}
            max={400}
            step={2}
            unit="u"
            value={Math.round(activeSpine.baseWidth)}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v) || v < 2) return;
              const clamped = Math.max(4, Math.min(400, v));
              const ratio = activeSpine.baseWidth > 0 ? clamped / activeSpine.baseWidth : 1;
              onPatchActiveSpine((draft) => {
                draft.baseWidth = clamped;
                draft.widthStops = draft.widthStops.map((st) => ({
                  ...st,
                  widthLeft: Math.round(st.widthLeft * ratio * 10) / 10,
                  widthRight: Math.round(st.widthRight * ratio * 10) / 10,
                }));
              });
            }}
          />
        </div>

        <div className="space-y-0.5">
          <span className="block text-[9.5px] text-ink-muted">{tr('Angle °', 'الزاوية °')}</span>
          <StudioNumberInput
            size="2xs"
            data-testid="live-spine-angle"
            aria-label={tr('Nib Angle', 'زاوية القلم')}
            disabled={activeSpine.mode !== 'calligraphic'}
            min={0}
            max={180}
            step={1}
            unit="°"
            value={Math.round(activeSpine.baseAngleDeg)}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v)) return;
              onPatchActiveSpine((draft) => {
                draft.baseAngleDeg = ((v % 180) + 180) % 180;
              });
            }}
          />
        </div>

        <div className="space-y-0.5">
          <span className="block text-[9.5px] text-ink-muted">{tr('Contrast %', 'التباين %')}</span>
          <StudioNumberInput
            size="2xs"
            data-testid="live-spine-contrast"
            aria-label={tr('Contrast percent', 'نسبة التباين')}
            disabled={activeSpine.mode !== 'calligraphic'}
            min={5}
            max={100}
            step={5}
            unit="%"
            value={Math.round(activeSpine.baseContrast * 100)}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v)) return;
              onPatchActiveSpine((draft) => {
                draft.baseContrast = Math.max(0.05, Math.min(1, v / 100));
              });
            }}
          />
        </div>
      </div>
    </>
  );
}
