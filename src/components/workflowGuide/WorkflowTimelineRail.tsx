import { ArrowCounterClockwise, Check } from '@phosphor-icons/react';
import type {
  WorkflowProgressSummary,
  WorkflowStageSpec,
} from '../../domain/workflowGuide/workflowGuideTypes';

interface WorkflowTimelineRailProps {
  stages: readonly WorkflowStageSpec[];
  activeStageId: string;
  progress: WorkflowProgressSummary;
  locale: 'ar' | 'en';
  onSelectStage: (stageId: string) => void;
  onResetProgress: () => void;
}

export function WorkflowTimelineRail({
  stages,
  activeStageId,
  progress,
  locale,
  onSelectStage,
  onResetProgress,
}: WorkflowTimelineRailProps) {
  const isAr = locale === 'ar';

  return (
    <aside
      aria-label={isAr ? 'مراحل مسار تصميم الخط' : 'Font design workflow stages'}
      className="w-[232px] shrink-0 bg-surface-panel border-e border-white/[0.08] flex flex-col min-h-0"
    >
      {/* Airy Single-Row Stage List */}
      <nav className="flex-1 overflow-y-auto py-2">
        {stages.map((stage) => {
          const isActive = stage.id === activeStageId;
          const stats = progress.stageCompletion[stage.id] ?? {
            completed: 0,
            total: stage.checklist.length,
            isDone: false,
          };

          return (
            <button
              key={stage.id}
              type="button"
              data-testid={`workflow-stage-tab-${stage.number}`}
              aria-current={isActive ? 'step' : undefined}
              onClick={() => onSelectStage(stage.id)}
              className={`w-full text-start px-4 py-3.5 flex items-center gap-3 transition-colors cursor-pointer rounded-none border-s-2 focus-visible:outline-1 focus-visible:outline-accent-primary ${
                isActive
                  ? 'bg-surface-elevated/90 border-accent-primary text-ink-bright'
                  : 'bg-transparent border-transparent text-ink-secondary hover:bg-white/[0.03] hover:text-ink-primary'
              }`}
            >
              <span
                dir="ltr"
                className={`w-6 h-6 shrink-0 flex items-center justify-center font-mono text-[11px] font-semibold tabular-nums border ${
                  stats.isDone
                    ? 'bg-accent-primary text-accent-ink border-accent-primary'
                    : isActive
                      ? 'bg-surface-base text-accent-primary border-accent-primary/70'
                      : 'bg-surface-base text-ink-subtle border-white/[0.1]'
                }`}
              >
                {stats.isDone ? <Check weight="bold" className="w-3.5 h-3.5" /> : stage.number}
              </span>

              <span
                className={`flex-1 min-w-0 text-[12.5px] truncate ${
                  isActive ? 'font-semibold text-ink-bright' : 'font-medium text-ink-primary'
                }`}
              >
                {isAr ? stage.navLabel.ar : stage.navLabel.en}
              </span>

              {stats.completed > 0 && !stats.isDone && (
                <span
                  dir="ltr"
                  className="text-[10px] font-mono tabular-nums text-accent-soft shrink-0"
                >
                  {stats.completed}/{stats.total}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Subtle Bottom Progress Footer */}
      <div className="px-4 py-3 border-t border-white/[0.07] bg-surface-well/40 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-ink-muted">
            {isAr ? 'الإنجاز' : 'Progress'}
          </span>
          <div className="flex items-center gap-2">
            <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
              {progress.completedSteps}/{progress.totalSteps}
            </span>
            {progress.completedSteps > 0 && (
              <button
                type="button"
                onClick={onResetProgress}
                title={isAr ? 'تصفير علامات الإنجاز' : 'Reset checklist progress'}
                aria-label={isAr ? 'تصفير علامات الإنجاز' : 'Reset checklist progress'}
                className="text-ink-subtle hover:text-ink-bright cursor-pointer transition-colors"
              >
                <ArrowCounterClockwise weight="regular" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className="h-[2px] w-full bg-white/[0.08] overflow-hidden">
          <div
            className="h-full bg-accent-primary transition-all duration-200"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </div>
    </aside>
  );
}
