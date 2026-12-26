import {
  ARCHITECTURE_MODE_CHOICES,
  DRAWING_STYLE_CHOICES,
  EXPORT_TARGET_CHOICES,
  ORIGIN_PATH_CHOICES,
} from '../../domain/workflowGuide/workflowGuidePresets';
import type {
  WorkflowBranchChoice,
  WorkflowBranchDimension,
  WorkflowBranchSelection,
} from '../../domain/workflowGuide/workflowGuideTypes';

interface WorkflowBranchSwitcherProps {
  dimensions: readonly WorkflowBranchDimension[];
  selection: WorkflowBranchSelection;
  locale: 'ar' | 'en';
  onChange: <K extends WorkflowBranchDimension>(
    key: K,
    value: WorkflowBranchSelection[K],
  ) => void;
}

function getDimensionMeta(
  dim: WorkflowBranchDimension,
  locale: 'ar' | 'en',
): {
  label: string;
  choices: readonly WorkflowBranchChoice[];
} {
  const isAr = locale === 'ar';
  switch (dim) {
    case 'origin':
      return {
        label: isAr ? 'مصدر المحارف:' : 'Glyph Source:',
        choices: ORIGIN_PATH_CHOICES,
      };
    case 'drawingStyle':
      return {
        label: isAr ? 'أسلوب الرسم:' : 'Drawing Engine:',
        choices: DRAWING_STYLE_CHOICES,
      };
    case 'architecture':
      return {
        label: isAr ? 'بنية الخط:' : 'Architecture:',
        choices: ARCHITECTURE_MODE_CHOICES,
      };
    case 'exportTarget':
      return {
        label: isAr ? 'صيغة الإخراج:' : 'Release Target:',
        choices: EXPORT_TARGET_CHOICES,
      };
  }
}

export function WorkflowBranchSwitcher({
  dimensions,
  selection,
  locale,
  onChange,
}: WorkflowBranchSwitcherProps) {
  const isAr = locale === 'ar';

  return (
    <div className="space-y-2">
      {dimensions.map((dim) => {
        const meta = getDimensionMeta(dim, locale);
        const currentValue = selection[dim];

        return (
          <div
            key={dim}
            data-testid={`workflow-branch-${dim}`}
            className="px-3.5 py-2 bg-surface-panel border border-white/[0.08] flex flex-wrap items-center gap-3"
          >
            <span className="text-[11.5px] font-medium text-ink-muted shrink-0">
              {meta.label}
            </span>
            <div className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5">
              {meta.choices.map((choice) => {
                const selected = choice.value === currentValue;
                return (
                  <button
                    key={choice.value}
                    type="button"
                    data-testid={`workflow-choice-${dim}-${choice.value}`}
                    aria-pressed={selected}
                    onClick={() =>
                      onChange(
                        dim,
                        choice.value as WorkflowBranchSelection[typeof dim],
                      )
                    }
                    className={`h-7 px-3 text-xs rounded-none transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-1 focus-visible:outline-accent-primary ${
                      selected
                        ? 'bg-surface-elevated text-accent-soft font-semibold shadow-[inset_0_-1.5px_0_var(--color-accent-primary)]'
                        : 'text-ink-muted hover:text-ink-bright'
                    }`}
                  >
                    {isAr ? choice.label.ar : choice.label.en}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
