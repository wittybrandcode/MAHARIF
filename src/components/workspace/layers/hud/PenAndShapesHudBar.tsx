import {
  ArrowUUpLeft,
  ArrowsOutLineHorizontal,
  Check,
  Circle,
  Diamond,
  Square,
  X,
} from '@phosphor-icons/react';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { StudioNumberInput } from '../../../ui/StudioNumberInput';
import type { PenDraftPoint, ShapePrimitiveKind } from '../../workspaceTypes';

export interface ShapesHudBarProps {
  shapePrimitiveKind: ShapePrimitiveKind;
  onSelectShapePrimitiveKind: (kind: ShapePrimitiveKind) => void;
}

export function ShapesHudBar({
  shapePrimitiveKind,
  onSelectShapePrimitiveKind,
}: ShapesHudBarProps) {
  const { tr } = useUiLocale();

  return (
    <>
      {(
        [
          ['rect', Square, tr('Rect', 'مستطيل')],
          ['ellipse', Circle, tr('Circle', 'دائرة')],
          ['diamond', Diamond, tr('Nuqta ◇', 'نقطة ◇')],
        ] as const
      ).map(([kind, Icon, label]) => (
        <button
          key={kind}
          type="button"
          data-testid={`shape-kind-${kind}`}
          onClick={() => onSelectShapePrimitiveKind(kind)}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-none cursor-pointer whitespace-nowrap shrink-0 ${
            shapePrimitiveKind === kind ? 'studio-btn-active' : 'studio-btn'
          }`}
        >
          <Icon weight="fill" className="w-3 h-3" />
          <span>{label}</span>
        </button>
      ))}
    </>
  );
}

export interface PenHudBarProps {
  penDraftPoints: PenDraftPoint[];
  penDrawMode: 'contour' | 'live_spine';
  onSetPenDrawMode?: (mode: 'contour' | 'live_spine') => void;
  penSpineBaseWidth: number;
  onSetPenSpineBaseWidth?: (width: number) => void;
  continuingSpineId: string | null;
  onCommitPenDraft: (closed: boolean) => void;
  onCommitPenAsLiveSpine?: (closed?: boolean) => void;
  onPopPenPoint: () => void;
  onCancelPenDraft: () => void;
}

export function PenHudBar({
  penDraftPoints,
  penDrawMode,
  onSetPenDrawMode,
  penSpineBaseWidth,
  onSetPenSpineBaseWidth,
  continuingSpineId,
  onCommitPenDraft,
  onCommitPenAsLiveSpine,
  onPopPenPoint,
  onCancelPenDraft,
}: PenHudBarProps) {
  const { tr } = useUiLocale();

  return (
    <>
      {onSetPenDrawMode && (
        <div className="inline-flex items-center border border-line-default bg-surface-well shrink-0">
          <button
            type="button"
            data-testid="pen-mode-contour"
            aria-pressed={penDrawMode === 'contour'}
            onClick={() => onSetPenDrawMode('contour')}
            className={`px-2 py-0.5 text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
              penDrawMode === 'contour'
                ? 'bg-[#2C3A1F] text-[#A3E635]'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            {tr('Fill Path', 'محيط')}
          </button>
          <button
            type="button"
            data-testid="pen-mode-live-spine"
            aria-pressed={penDrawMode === 'live_spine'}
            onClick={() => onSetPenDrawMode('live_spine')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
              penDrawMode === 'live_spine'
                ? 'bg-status-info-surface text-status-info'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <ArrowsOutLineHorizontal weight="bold" className="w-3 h-3" />
            <span>{tr('Live Spine', 'سبلاين حي')}</span>
          </button>
        </div>
      )}

      {penDrawMode === 'live_spine' && continuingSpineId && (
        <span
          data-testid="pen-continuing-spine-badge"
          className="px-1.5 py-0.5 bg-status-info-surface border border-status-info/70 text-[10px] font-semibold text-status-info-soft whitespace-nowrap shrink-0"
        >
          {tr('Continuing Spine', 'متابعة السبلاين')}
        </span>
      )}

      {penDrawMode === 'live_spine' && onSetPenSpineBaseWidth && (
        <StudioNumberInput
          size="2xs"
          prefix="W"
          data-testid="pen-spine-width-input"
          aria-label={tr('Live spine base width', 'سماكة السبلاين الأساسية')}
          min={4}
          max={400}
          step={2}
          value={Math.round(penSpineBaseWidth)}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) {
              onSetPenSpineBaseWidth(Math.max(4, Math.min(400, v)));
            }
          }}
          className="w-[74px] shrink-0 border-status-info/55"
        />
      )}

      <span className="px-1.5 font-mono text-[10px] text-accent-primary whitespace-nowrap shrink-0">
        {penDraftPoints.length} {tr('pts', 'نقطة')}
      </span>

      {penDrawMode === 'live_spine' ? (
        <>
          {penDraftPoints.length >= 2 && onCommitPenAsLiveSpine && (
            <button
              type="button"
              data-testid="pen-commit-live-spine"
              onClick={() => onCommitPenAsLiveSpine(false)}
              title={tr(
                'Commit path as a live variable-width parametric spine (Enter)',
                'اعتماد المسار كسبلاين حي متغير السماكة (Enter)',
              )}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none bg-status-info-surface border border-status-info text-status-info-soft hover:bg-status-info-surface font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Check weight="bold" className="w-3 h-3 text-status-info" />
              <span>
                {continuingSpineId
                  ? tr('Update Spine', 'تحديث السبلاين')
                  : tr('Finish Spine', 'إنهاء السبلاين')}
              </span>
            </button>
          )}
          {penDraftPoints.length >= 3 && onCommitPenAsLiveSpine && (
            <button
              type="button"
              data-testid="pen-commit-closed-spine"
              onClick={() => onCommitPenAsLiveSpine(true)}
              className="px-2 py-0.5 rounded-none studio-btn-elevated cursor-pointer whitespace-nowrap shrink-0"
            >
              {tr('Closed Loop', 'حلقة مغلقة')}
            </button>
          )}
          {penDraftPoints.length < 2 && (
            <span className="text-[10px] text-ink-muted px-1">
              {tr(
                'Click to add points · Drag for curves · Enter / Dbl-click to finish',
                'انقر لإضافة نقاط · اسحب للمنحنيات · Enter أو نقر مزدوج للإنهاء',
              )}
            </span>
          )}
        </>
      ) : (
        <>
          {penDraftPoints.length >= 3 && (
            <button
              type="button"
              data-testid="pen-commit-close"
              onClick={() => onCommitPenDraft(true)}
              className="px-2 py-0.5 rounded-none studio-btn-primary cursor-pointer whitespace-nowrap shrink-0"
            >
              {tr('Close', 'إغلاق')}
            </button>
          )}
          {penDraftPoints.length >= 2 && (
            <>
              {onCommitPenAsLiveSpine && (
                <button
                  type="button"
                  data-testid="pen-commit-live-spine"
                  onClick={() => onCommitPenAsLiveSpine(false)}
                  title={tr(
                    'Commit path as a live variable-width parametric spine',
                    'اعتماد المسار كسبلاين حي متغير السماكة',
                  )}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none bg-status-info-surface border border-status-info text-status-info-soft hover:bg-status-info-surface font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowsOutLineHorizontal weight="bold" className="w-3 h-3 text-status-info" />
                  <span>{tr('Live Spine', 'سبلاين حي')}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="pen-commit-open"
                onClick={() => onCommitPenDraft(false)}
                className="px-2 py-0.5 rounded-none studio-btn-elevated cursor-pointer whitespace-nowrap shrink-0"
              >
                {tr('Open', 'مفتوح')}
              </button>
            </>
          )}
        </>
      )}

      {penDraftPoints.length > 0 && (
        <>
          <button
            type="button"
            data-testid="pen-undo-point"
            onClick={onPopPenPoint}
            title={tr('Undo Point', 'تراجع نقطة')}
            aria-label={tr('Undo Point', 'تراجع نقطة')}
            className="p-1 rounded-none studio-btn cursor-pointer shrink-0"
          >
            <ArrowUUpLeft weight="fill" className="w-3 h-3" />
          </button>
          <button
            type="button"
            data-testid="pen-cancel-draft"
            onClick={onCancelPenDraft}
            title={tr('Cancel', 'إلغاء')}
            aria-label={tr('Cancel', 'إلغاء')}
            className="p-1 rounded-none studio-btn-danger cursor-pointer shrink-0"
          >
            <X weight="fill" className="w-3 h-3" />
          </button>
        </>
      )}
    </>
  );
}
