import {
  CaretDown,
  CaretRight,
  Eye,
  EyeSlash,
  LineSegment,
  Lock,
  LockOpen,
  Ruler,
  Trash,
} from '@phosphor-icons/react';
import type { Guide, PinnedRuler } from '../../../../domain/types';
import {
  computeCaliperMeasurement,
  getAngledGuideAngleDeg,
  type CaliperMeasurement,
} from '../../../../domain/workspaceEngine';
import { useUiLocale } from '../../../../i18n/uiLocale';

interface LayerGuidesAndRulersSectionProps {
  allGuides: Guide[];
  pinnedRulers: PinnedRuler[];
  measurementCaliper: CaliperMeasurement | null;
  caliperVisible: boolean;
  guidesAndRulersCount: number;
  open: boolean;
  onToggleOpen: () => void;
  onUpdateGuide: (guide: Guide, patch: Partial<Guide>) => void;
  onDeleteGuide: (guide: Guide) => void;
  onToggleCaliperVisible: () => void;
  onClearCaliper: () => void;
  onTogglePinnedRulerVisible?: (rulerId: string) => void;
  onDeletePinnedRuler?: (rulerId: string) => void;
  onClearAllPinnedRulers?: () => void;
  onConvertRulerToGuide?: (
    ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
    mode?: 'auto' | 'horizontal' | 'vertical' | 'angled',
    scope?: 'project' | 'glyph',
  ) => void;
}

export function LayerGuidesAndRulersSection({
  allGuides,
  pinnedRulers,
  measurementCaliper,
  caliperVisible,
  guidesAndRulersCount,
  open,
  onToggleOpen,
  onUpdateGuide,
  onDeleteGuide,
  onToggleCaliperVisible,
  onClearCaliper,
  onTogglePinnedRulerVisible,
  onDeletePinnedRuler,
  onClearAllPinnedRulers,
  onConvertRulerToGuide,
}: LayerGuidesAndRulersSectionProps) {
  const { tr } = useUiLocale();

  return (
    <section
      data-testid="layers-section-guides"
      className="border border-line-default bg-surface-panel"
    >
      <div className="px-2 py-1.5 bg-surface-raised flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={onToggleOpen}
          className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-primary cursor-pointer min-w-0"
        >
          {open ? (
            <CaretDown weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
          ) : (
            <CaretRight weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
          )}
          <Ruler weight="fill" className="w-3.5 h-3.5 text-status-info shrink-0" />
          <span className="truncate">{tr('Guides & Rulers', 'المساطر والأدلة')}</span>
          <span className="font-mono text-[10px] text-ink-muted">({guidesAndRulersCount})</span>
        </button>
        {pinnedRulers.length >= 2 && onClearAllPinnedRulers && (
          <button
            type="button"
            data-testid="layers-clear-all-rulers"
            onClick={onClearAllPinnedRulers}
            className="px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer text-status-danger"
          >
            {tr('Clear rulers', 'مسح المساطر')}
          </button>
        )}
      </div>

      {open && (
        <div className="divide-y divide-line-subtle">
          {guidesAndRulersCount === 0 ? (
            <div className="px-2.5 py-2 text-[11px] text-ink-muted">
              {tr(
                'Drag from rulers for a guide, or use M to pin measurement rulers.',
                'اسحب من المسطرة لإضافة دليل، أو استخدم M لتثبيت مساطر قياس.',
              )}
            </div>
          ) : (
            <>
              {pinnedRulers.length > 0
                ? pinnedRulers.map((ruler, idx) => {
                    const m = computeCaliperMeasurement(ruler.p1, ruler.p2);
                    return (
                      <div
                        key={ruler.id}
                        data-testid={`layer-ruler-row-${idx}`}
                        data-ruler-id={ruler.id}
                        title={`D ${m.distance}u · ΔX ${m.dx} · ΔY ${m.dy} · ${m.angleDeg}°`}
                        className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                          !ruler.visible ? 'opacity-50' : 'bg-accent-primary/8'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Ruler weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
                          <span className="text-[11px] font-medium text-ink-primary truncate">
                            {ruler.label?.trim() || tr(`Ruler #${idx + 1}`, `مسطرة #${idx + 1}`)}
                          </span>
                          <span dir="ltr" className="text-[10px] font-mono text-accent-primary shrink-0">
                            {m.distance}u
                          </span>
                          <span dir="ltr" className="text-[10px] font-mono text-ink-muted shrink-0">
                            {m.angleDeg}°
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {onConvertRulerToGuide && (
                            <button
                              type="button"
                              data-testid={`layer-ruler-convert-${idx}`}
                              aria-label={tr(`Convert ruler ${idx + 1} to guide`, `تحويل المسطرة ${idx + 1} إلى دليل`)}
                              title={tr('Convert to Guide', 'تحويل إلى دليل')}
                              onClick={() => onConvertRulerToGuide(ruler, 'auto', 'glyph')}
                              className="p-1 text-status-info hover:text-white cursor-pointer"
                            >
                              <LineSegment className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onTogglePinnedRulerVisible && (
                            <button
                              type="button"
                              data-testid={`layer-ruler-visible-${idx}`}
                              aria-label={
                                ruler.visible
                                  ? tr(`Hide ruler ${idx + 1}`, `إخفاء المسطرة ${idx + 1}`)
                                  : tr(`Show ruler ${idx + 1}`, `إظهار المسطرة ${idx + 1}`)
                              }
                              title={ruler.visible ? tr('Hide ruler', 'إخفاء المسطرة') : tr('Show ruler', 'إظهار المسطرة')}
                              onClick={() => onTogglePinnedRulerVisible(ruler.id)}
                              className={`p-1 cursor-pointer ${
                                ruler.visible ? 'text-ink-secondary hover:text-white' : 'text-ink-dim'
                              }`}
                            >
                              {ruler.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                            </button>
                          )}
                          {onDeletePinnedRuler && (
                            <button
                              type="button"
                              data-testid={`layer-ruler-delete-${idx}`}
                              aria-label={tr(`Delete ruler ${idx + 1}`, `حذف المسطرة ${idx + 1}`)}
                              title={tr('Delete ruler', 'حذف المسطرة')}
                              onClick={() => onDeletePinnedRuler(ruler.id)}
                              className="p-1 text-ink-muted hover:text-status-danger cursor-pointer"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                : measurementCaliper && (
                    <div
                      data-testid="layer-ruler-row"
                      title={`D ${measurementCaliper.distance}u · ΔX ${measurementCaliper.dx} · ΔY ${measurementCaliper.dy} · ${measurementCaliper.angleDeg}°`}
                      className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                        !caliperVisible ? 'opacity-50' : 'bg-accent-primary/8'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Ruler weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
                        <span className="text-[11px] font-medium text-ink-primary truncate">
                          {tr('Ruler', 'مسطرة القياس')}
                        </span>
                        <span dir="ltr" className="text-[10px] font-mono text-accent-primary shrink-0">
                          {measurementCaliper.distance}u
                        </span>
                        <span dir="ltr" className="text-[10px] font-mono text-ink-muted shrink-0">
                          {measurementCaliper.angleDeg}°
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          data-testid="layer-ruler-visible"
                          aria-label={caliperVisible ? tr('Hide ruler', 'إخفاء المسطرة') : tr('Show ruler', 'إظهار المسطرة')}
                          title={caliperVisible ? tr('Hide ruler', 'إخفاء المسطرة') : tr('Show ruler', 'إظهار المسطرة')}
                          onClick={onToggleCaliperVisible}
                          className={`p-1 cursor-pointer ${
                            caliperVisible ? 'text-ink-secondary hover:text-white' : 'text-ink-dim'
                          }`}
                        >
                          {caliperVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          data-testid="layer-ruler-delete"
                          aria-label={tr('Delete ruler', 'حذف مسطرة القياس')}
                          title={tr('Delete ruler', 'حذف المسطرة')}
                          onClick={onClearCaliper}
                          className="p-1 text-ink-muted hover:text-status-danger cursor-pointer"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

              {allGuides.map((guide) => {
                const isAngled = guide.orientation === 'angled';
                const angleDeg = isAngled ? getAngledGuideAngleDeg(guide) : null;
                return (
                  <div
                    key={guide.id}
                    data-testid={`layer-guide-row-${guide.id}`}
                    data-guide-orientation={guide.orientation}
                    className={`px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                      !guide.visible ? 'opacity-50' : 'hover:bg-surface-raised'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        dir="ltr"
                        className="px-1 py-0.5 text-[9px] font-mono bg-surface-hover border border-line-default text-status-info shrink-0"
                      >
                        {isAngled
                          ? `∠${angleDeg}°`
                          : guide.orientation === 'horizontal'
                            ? 'H'
                            : 'V'}
                      </span>
                      <span className="text-[11px] text-ink-primary truncate">
                        {guide.label || tr('Guide', 'دليل')}
                      </span>
                      <span dir="ltr" className="text-[10px] font-mono text-ink-muted shrink-0">
                        {isAngled ? `${guide.position},${guide.originY ?? 0}` : `${guide.position}u`}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        aria-label={guide.visible ? tr('Hide guide', 'إخفاء الدليل') : tr('Show guide', 'إظهار الدليل')}
                        title={guide.visible ? tr('Hide', 'إخفاء') : tr('Show', 'إظهار')}
                        onClick={() => onUpdateGuide(guide, { visible: !guide.visible })}
                        className={`p-1 cursor-pointer ${
                          guide.visible ? 'text-ink-secondary hover:text-white' : 'text-ink-dim'
                        }`}
                      >
                        {guide.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        aria-label={guide.locked ? tr('Unlock guide', 'فتح الدليل') : tr('Lock guide', 'قفل الدليل')}
                        title={guide.locked ? tr('Unlock', 'فتح') : tr('Lock', 'قفل')}
                        onClick={() => onUpdateGuide(guide, { locked: !guide.locked })}
                        className={`p-1 cursor-pointer ${
                          guide.locked ? 'text-status-warn' : 'text-ink-dim hover:text-ink-primary'
                        }`}
                      >
                        {guide.locked ? (
                          <Lock weight="fill" className="w-3.5 h-3.5" />
                        ) : (
                          <LockOpen className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={tr('Delete guide', 'حذف الدليل')}
                        title={tr('Delete', 'حذف')}
                        onClick={() => onDeleteGuide(guide)}
                        className="p-1 text-ink-muted hover:text-status-danger cursor-pointer"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </section>
  );
}
