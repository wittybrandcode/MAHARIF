import { Circle, Diamond, PenNib, Square, Swap } from '@phosphor-icons/react';
import type { ShapePrimitiveKind } from '../../../domain/proVectorTools';
import type { LiveSpineStroke, SpineWidthMode } from '../../../domain/types';
import { cloneLiveSpineStroke } from '../../../domain/vector/liveSpineEngine';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';
import { segIconBtn, segTextBtn } from './ContextualSharedGroups';

export function SpineContextualControls({
  activeSpine,
  onUpdateLiveSpine,
  onFlipSpineProfile,
  onContinueLiveSpine,
}: {
  activeSpine: LiveSpineStroke | null;
  onUpdateLiveSpine?: (updatedSpine: LiveSpineStroke) => void;
  onFlipSpineProfile?: (spineId: string) => void;
  onContinueLiveSpine?: (spineId: string) => void;
}) {
  const { tr } = useUiLocale();
  if (!activeSpine) return null;

  const applySpineMode = (mode: SpineWidthMode) => {
    if (!onUpdateLiveSpine) return;
    const draft = cloneLiveSpineStroke(activeSpine);
    draft.mode = mode;
    onUpdateLiveSpine(draft);
  };

  return (
    <>
      {onUpdateLiveSpine && (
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

      {(onFlipSpineProfile || onContinueLiveSpine) && (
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
    </>
  );
}

export function PenContextualControls({
  penDrawMode,
  onSetPenDrawMode,
}: {
  penDrawMode: 'contour' | 'live_spine';
  onSetPenDrawMode?: (mode: 'contour' | 'live_spine') => void;
}) {
  const { tr } = useUiLocale();
  if (!onSetPenDrawMode) return null;

  return (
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
  );
}

export function ShapesContextualControls({
  shapePrimitiveKind,
  onSelectShapePrimitiveKind,
}: {
  shapePrimitiveKind: ShapePrimitiveKind;
  onSelectShapePrimitiveKind?: (kind: ShapePrimitiveKind) => void;
}) {
  const { tr } = useUiLocale();
  if (!onSelectShapePrimitiveKind) return null;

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
  );
}
