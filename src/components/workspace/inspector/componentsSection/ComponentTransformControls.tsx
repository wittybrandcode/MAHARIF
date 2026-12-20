import {
  ArrowCounterClockwise,
  ArrowDown,
  ArrowSquareOut,
  ArrowUp,
  CaretRight,
  FlipHorizontal,
  FlipVertical,
  LinkBreak,
  Lock,
  LockOpen,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import type { ResolvedComponentLayer } from '../../../../domain/componentResolver';
import type { GlyphComponentRef, GlyphDefinition } from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { StudioTooltip } from '../../../StudioTooltip';
import { StudioNumberInput } from '../../../ui/StudioNumberInput';

interface ComponentTransformControlsProps {
  components: GlyphComponentRef[];
  glyphsById: Map<string, GlyphDefinition>;
  layerById: Map<string, ResolvedComponentLayer>;
  selectedComponentId: string | null;
  onSelectComponentId: (id: string | null) => void;
  onSelectGlyph: (glyphId: string) => void;
  onMoveOrder: (compId: string, delta: -1 | 1) => void;
  onUpdateComponent: (compId: string, patch: Partial<GlyphComponentRef>) => void;
  onRemoveComponent: (compId: string) => void;
  onDecompose: () => void;
}

export function ComponentTransformControls({
  components,
  glyphsById,
  layerById,
  selectedComponentId,
  onSelectComponentId,
  onSelectGlyph,
  onMoveOrder,
  onUpdateComponent,
  onRemoveComponent,
  onDecompose,
}: ComponentTransformControlsProps) {
  const { tr } = useUiLocale();

  const updateNumericField = (
    comp: GlyphComponentRef,
    field: 'offsetX' | 'offsetY' | 'scaleX' | 'scaleY' | 'rotationDeg',
    raw: string,
  ) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    if (field === 'scaleX' || field === 'scaleY') {
      const clampedSign = Math.abs(val) < 0.01 ? (val < 0 ? -0.05 : 0.05) : val;
      const bounded = Math.max(-20, Math.min(20, Number(clampedSign.toFixed(4))));
      onUpdateComponent(comp.id, { [field]: bounded });
      return;
    }
    if (field === 'rotationDeg') {
      onUpdateComponent(comp.id, {
        rotationDeg: Math.max(-360, Math.min(360, Number(val.toFixed(2)))),
      });
      return;
    }
    onUpdateComponent(comp.id, { [field]: Number(val.toFixed(2)) });
  };

  if (components.length === 0) {
    return (
      <p className="text-[11px] text-ink-muted leading-relaxed">
        {tr(
          'Link reusable glyph bodies or diacritic dots. Changes to source glyphs update linked dependents live.',
          'اربط أجسام الحروف أو النقاط المشتركة؛ أي تعديل في الأصل ينعكس فوراً على كل الحروف المرتبطة به.',
        )}
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {components.map((comp, idx) => {
        const src = glyphsById.get(comp.sourceGlyphId) ?? null;
        const layer = layerById.get(comp.id);
        const isSelected = selectedComponentId === comp.id;
        const hasWarning = Boolean(layer?.cycleBlocked || layer?.brokenSource);

        return (
          <div
            key={comp.id}
            data-testid={`component-row-${comp.id}`}
            data-source-name={src?.productionName ?? comp.sourceGlyphId}
            className={`rounded-none border transition-colors ${
              hasWarning
                ? 'bg-status-warn-surface border-status-warn-border'
                : isSelected
                  ? 'bg-accent-surface border-accent-primary'
                  : 'bg-surface-well border-line-default'
            }`}
          >
            <div className="px-2 py-1.5 flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => onSelectComponentId(isSelected ? null : comp.id)}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-start cursor-pointer"
              >
                <CaretRight
                  weight="fill"
                  className={`w-3 h-3 text-ink-muted shrink-0 transition-transform ${
                    isSelected ? 'rotate-90 text-accent-primary' : ''
                  }`}
                />
                <span dir="ltr" className="font-mono text-[11px] text-ink-primary truncate">
                  {src?.productionName ?? layer?.sourceProductionName ?? comp.sourceGlyphId}
                </span>
                {src && (
                  <span dir="rtl" className="font-arabic-specimen text-xs text-ink-muted shrink-0">
                    {src.referenceDisplay}
                  </span>
                )}
                {hasWarning && (
                  <Warning weight="fill" className="w-3 h-3 text-status-warn-soft shrink-0" />
                )}
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                {src && (
                  <StudioTooltip
                    label={tr(`Open source ${src.productionName}`, `فتح الأصل ${src.productionName}`)}
                    side="top"
                  >
                    <button
                      type="button"
                      data-testid={`component-jump-${src.productionName}`}
                      onClick={() => onSelectGlyph(src.id)}
                      aria-label={tr(
                        `Open source glyph ${src.productionName}`,
                        `فتح الحرف المصدري ${src.productionName}`,
                      )}
                      className="studio-btn p-1 hover:text-accent-primary rounded-none cursor-pointer"
                    >
                      <ArrowSquareOut weight="fill" className="w-3 h-3" />
                    </button>
                  </StudioTooltip>
                )}

                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => onMoveOrder(comp.id, -1)}
                  aria-label={tr('Move component up', 'نقل المكون لأعلى')}
                  className="studio-btn p-1 disabled:opacity-30 rounded-none cursor-pointer disabled:cursor-not-allowed"
                >
                  <ArrowUp weight="fill" className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === components.length - 1}
                  onClick={() => onMoveOrder(comp.id, 1)}
                  aria-label={tr('Move component down', 'نقل المكون لأسفل')}
                  className="studio-btn p-1 disabled:opacity-30 rounded-none cursor-pointer disabled:cursor-not-allowed"
                >
                  <ArrowDown weight="fill" className="w-3 h-3" />
                </button>

                <StudioTooltip
                  label={
                    comp.locked
                      ? tr('Unlock component position', 'فك قفل المكون')
                      : tr('Lock component position', 'قفل موضع المكون')
                  }
                  side="top"
                >
                  <button
                    type="button"
                    onClick={() => onUpdateComponent(comp.id, { locked: !comp.locked })}
                    aria-label={tr('Toggle component lock', 'تبديل قفل المكون')}
                    className={`studio-btn p-1 rounded-none cursor-pointer ${
                      comp.locked ? 'text-status-warn-soft' : ''
                    }`}
                  >
                    {comp.locked ? (
                      <Lock weight="fill" className="w-3 h-3" />
                    ) : (
                      <LockOpen weight="fill" className="w-3 h-3" />
                    )}
                  </button>
                </StudioTooltip>

                <StudioTooltip label={tr('Remove component link', 'إزالة ارتباط المكون')} side="top">
                  <button
                    type="button"
                    data-testid={`component-remove-${comp.id}`}
                    onClick={() => onRemoveComponent(comp.id)}
                    aria-label={tr('Remove component', 'حذف المكون')}
                    className="studio-btn p-1 hover:bg-status-danger-surface hover:text-status-danger-soft rounded-none cursor-pointer"
                  >
                    <Trash weight="fill" className="w-3 h-3" />
                  </button>
                </StudioTooltip>
              </div>
            </div>

            {isSelected && (
              <div className="px-2 pb-2 pt-1.5 border-t border-line-default space-y-2">
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="min-w-0">
                    <label
                      htmlFor={`comp-x-${comp.id}`}
                      className="block text-[10px] text-ink-muted mb-0.5 truncate"
                    >
                      X
                    </label>
                    <StudioNumberInput
                      id={`comp-x-${comp.id}`}
                      size="xs"
                      step={5}
                      disabled={comp.locked}
                      value={comp.offsetX}
                      className="w-full"
                      onChange={(e) => updateNumericField(comp, 'offsetX', e.target.value)}
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor={`comp-y-${comp.id}`}
                      className="block text-[10px] text-ink-muted mb-0.5 truncate"
                    >
                      Y
                    </label>
                    <StudioNumberInput
                      id={`comp-y-${comp.id}`}
                      size="xs"
                      step={5}
                      disabled={comp.locked}
                      value={comp.offsetY}
                      className="w-full"
                      onChange={(e) => updateNumericField(comp, 'offsetY', e.target.value)}
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor={`comp-rot-${comp.id}`}
                      className="block text-[10px] text-ink-muted mb-0.5 truncate"
                    >
                      {tr('Rot°', 'دور°')}
                    </label>
                    <StudioNumberInput
                      id={`comp-rot-${comp.id}`}
                      size="xs"
                      step={1}
                      disabled={comp.locked}
                      value={comp.rotationDeg}
                      className="w-full"
                      onChange={(e) => updateNumericField(comp, 'rotationDeg', e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <div className="min-w-0">
                    <label
                      htmlFor={`comp-sx-${comp.id}`}
                      className="block text-[10px] text-ink-muted mb-0.5 truncate"
                    >
                      Scale X
                    </label>
                    <StudioNumberInput
                      id={`comp-sx-${comp.id}`}
                      size="xs"
                      step={0.05}
                      disabled={comp.locked}
                      value={comp.scaleX}
                      className="w-full"
                      onChange={(e) => updateNumericField(comp, 'scaleX', e.target.value)}
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor={`comp-sy-${comp.id}`}
                      className="block text-[10px] text-ink-muted mb-0.5 truncate"
                    >
                      Scale Y
                    </label>
                    <StudioNumberInput
                      id={`comp-sy-${comp.id}`}
                      size="xs"
                      step={0.05}
                      disabled={comp.locked}
                      value={comp.scaleY}
                      className="w-full"
                      onChange={(e) => updateNumericField(comp, 'scaleY', e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1 pt-0.5">
                  <StudioTooltip label={tr('Mirror X', 'عكس أفقي')} side="top">
                    <button
                      type="button"
                      disabled={comp.locked}
                      onClick={() =>
                        onUpdateComponent(comp.id, {
                          scaleX: Number((-comp.scaleX).toFixed(4)),
                        })
                      }
                      aria-label={tr('Mirror component horizontally', 'عكس المكون أفقياً')}
                      className="studio-btn p-1.5 rounded-none disabled:opacity-40 cursor-pointer"
                    >
                      <FlipHorizontal weight="fill" className="w-3 h-3" />
                    </button>
                  </StudioTooltip>
                  <StudioTooltip label={tr('Mirror Y', 'عكس عمودي')} side="top">
                    <button
                      type="button"
                      disabled={comp.locked}
                      onClick={() =>
                        onUpdateComponent(comp.id, {
                          scaleY: Number((-comp.scaleY).toFixed(4)),
                        })
                      }
                      aria-label={tr('Mirror component vertically', 'عكس المكون عمودياً')}
                      className="studio-btn p-1.5 rounded-none disabled:opacity-40 cursor-pointer"
                    >
                      <FlipVertical weight="fill" className="w-3 h-3" />
                    </button>
                  </StudioTooltip>
                  <StudioTooltip label={tr('Reset component transform', 'إعادة ضبط المكون')} side="top">
                    <button
                      type="button"
                      disabled={comp.locked}
                      onClick={() =>
                        onUpdateComponent(comp.id, {
                          offsetX: 0,
                          offsetY: 0,
                          scaleX: 1,
                          scaleY: 1,
                          rotationDeg: 0,
                        })
                      }
                      aria-label={tr('Reset component transform', 'إعادة ضبط المكون')}
                      className="studio-btn p-1.5 rounded-none disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowCounterClockwise weight="fill" className="w-3 h-3" />
                    </button>
                  </StudioTooltip>
                </div>
              </div>
            )}
          </div>
        );
      })}

      <button
        type="button"
        data-testid="decompose-components-button"
        onClick={onDecompose}
        className="studio-btn-elevated w-full py-1.5 px-2.5 text-[11px] rounded-none inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <LinkBreak weight="fill" className="w-3.5 h-3.5 text-accent-primary" />
        <span>{tr('Decompose to Outlines', 'فك إلى مسارات مستقلة')}</span>
      </button>
    </div>
  );
}
