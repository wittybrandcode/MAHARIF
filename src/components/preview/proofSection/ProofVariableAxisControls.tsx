import { Rows, SlidersHorizontal } from '@phosphor-icons/react';
import type { NamedVariationInstance, VariationAxis } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { VariableTransitionLab } from '../../variable/VariableTransitionLab';
import type { PreviewProofFormat } from './ProofFontMetaHeader';

interface ProofVariableAxisControlsProps {
  axes: VariationAxis[];
  instances: NamedVariationInstance[];
  resolvedCoords: Record<string, number>;
  isVfMode: boolean;
  showVariableWaterfall: boolean;
  isTransitionPlaying: boolean;
  onSetProofFormat: (fmt: PreviewProofFormat) => void;
  onChangeLiveCoords: (coordsPatch: Record<string, number>) => void;
  onToggleVariableWaterfall: () => void;
  onSetTransitionPlaying?: (playing: boolean) => void;
}

export function ProofVariableAxisControls({
  axes,
  instances,
  resolvedCoords,
  isVfMode,
  showVariableWaterfall,
  isTransitionPlaying,
  onSetProofFormat,
  onChangeLiveCoords,
  onToggleVariableWaterfall,
  onSetTransitionPlaying,
}: ProofVariableAxisControlsProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      data-testid="preview-variable-axis-bar"
      className="px-4 py-3 border-b border-white/[0.06] bg-surface-well space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 min-w-0 flex-1">
          {axes.map((axis) => {
            const min = Math.round(axis.minValue);
            const max = Math.round(axis.maxValue);
            const val = resolvedCoords[axis.tag] ?? Math.round(axis.defaultValue);
            const isWeight = axis.tag === 'wght';
            return (
              <div
                key={axis.tag}
                data-testid={`preview-variable-axis-control-${axis.tag}`}
                className="flex items-center gap-3 min-w-[250px] flex-1 max-w-[400px]"
              >
                <div className="flex items-center gap-2 shrink-0">
                  <SlidersHorizontal weight="regular" className="w-3.5 h-3.5 text-ink-subtle" />
                  <span className="text-[11.5px] font-medium text-ink-primary whitespace-nowrap">
                    {locale === 'ar' ? axis.nameAr : axis.nameEn}
                  </span>
                  <span
                    dir="ltr"
                    data-testid={
                      isWeight
                        ? 'preview-variable-weight-value'
                        : `preview-variable-value-${axis.tag}`
                    }
                    className="text-[11px] font-mono tabular-nums text-ink-bright bg-surface-input border border-white/[0.08] rounded-none px-2 py-0.5"
                  >
                    {axis.tag} {val}
                  </span>
                </div>

                <div dir="ltr" className="flex items-center gap-2 flex-1 min-w-[120px]">
                  <span className="text-[10px] font-mono tabular-nums text-ink-subtle">
                    {min}
                  </span>
                  <input
                    type="range"
                    dir="ltr"
                    data-testid={
                      isWeight
                        ? 'preview-variable-weight-slider'
                        : `preview-variable-slider-${axis.tag}`
                    }
                    aria-label={
                      locale === 'ar'
                        ? `شريط ${axis.nameAr} (${axis.tag})`
                        : `${axis.nameEn} (${axis.tag}) slider`
                    }
                    min={min}
                    max={max}
                    step={1}
                    value={val}
                    onChange={(e) => {
                      const nextVal = Number(e.target.value);
                      if (!isVfMode) {
                        onSetProofFormat('vf-ttf');
                      }
                      onChangeLiveCoords({ [axis.tag]: nextVal });
                    }}
                    className="studio-range flex-1 cursor-pointer"
                  />
                  <span className="text-[10px] font-mono tabular-nums text-ink-subtle">
                    {max}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="preview-variable-waterfall-toggle"
          aria-pressed={showVariableWaterfall}
          onClick={() => {
            if (!isVfMode) {
              onSetProofFormat('vf-ttf');
            }
            onToggleVariableWaterfall();
          }}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-none border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
            showVariableWaterfall
              ? 'bg-white/[0.11] border-white/[0.16] text-ink-bright'
              : 'studio-btn text-ink-secondary'
          }`}
        >
          <Rows weight={showVariableWaterfall ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
          <span>{tr('Variable Waterfall', 'شلال الأوزان المتغير')}</span>
        </button>
      </div>

      {instances.length > 0 && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.05]"
          aria-label={tr('Named variable instances', 'الأنماط المسماة')}
        >
          {instances.map((inst) => {
            const isSelected = axes.every(
              (axis) =>
                resolvedCoords[axis.tag] ===
                Math.round(inst.coordinates[axis.tag] ?? axis.defaultValue),
            );
            const compactBadge = axes
              .map((axis) => Math.round(inst.coordinates[axis.tag] ?? axis.defaultValue))
              .join('/');
            return (
              <button
                key={inst.id}
                type="button"
                data-testid={`preview-vf-instance-${inst.id}`}
                aria-pressed={isSelected}
                onClick={() => {
                  if (!isVfMode) {
                    onSetProofFormat('vf-ttf');
                  }
                  const nextPatch: Record<string, number> = {};
                  for (const axis of axes) {
                    nextPatch[axis.tag] = Math.round(
                      inst.coordinates[axis.tag] ?? axis.defaultValue,
                    );
                  }
                  onChangeLiveCoords(nextPatch);
                }}
                className={`px-2 py-0.5 text-[10.5px] rounded-none border cursor-pointer whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-accent-primary/[0.15] border-accent-primary/35 text-accent-soft font-medium'
                    : 'bg-surface-input/60 border-white/[0.06] text-ink-muted hover:bg-white/[0.05] hover:text-ink-primary'
                }`}
              >
                <span>{locale === 'ar' ? inst.nameAr : inst.nameEn}</span>
                <span dir="ltr" className="font-mono tabular-nums opacity-70 text-[10px]">
                  {compactBadge}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {onSetTransitionPlaying && (
        <VariableTransitionLab
          axes={axes}
          instances={instances}
          liveCoords={resolvedCoords}
          isPlaying={isTransitionPlaying}
          onSetPlaying={onSetTransitionPlaying}
          onEnsureVariableMode={() => {
            if (!isVfMode) {
              onSetProofFormat('vf-ttf');
            }
          }}
          onChangeLiveCoords={onChangeLiveCoords}
        />
      )}
    </div>
  );
}
