import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, X } from '@phosphor-icons/react';
import {
  computeWorkflowProgress,
  persistWorkflowBranchSelection,
  persistWorkflowCompletedSteps,
  readStoredWorkflowBranchSelection,
  readStoredWorkflowCompletedSteps,
  resolveWorkflowStages,
} from '../../domain/workflowGuide/workflowGuideEngine';
import { ORIGIN_PATH_CHOICES } from '../../domain/workflowGuide/workflowGuidePresets';
import type {
  GuideLaunchTarget,
  WorkflowBranchDimension,
  WorkflowBranchSelection,
  WorkflowOriginPath,
} from '../../domain/workflowGuide/workflowGuideTypes';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { useUiLocale } from '../../i18n/uiLocale';
import { WorkflowStageDetail } from './WorkflowStageDetail';
import { WorkflowTimelineRail } from './WorkflowTimelineRail';

interface WorkflowGuideModalProps {
  open: boolean;
  onClose: () => void;
  onLaunchTarget: (target: GuideLaunchTarget) => void;
}

/**
 * Interactive Arabic Font Design Workflow Guide for MAHARIF.
 * Clean, spacious two-pane layout with a single-row origin selector in the header,
 * minimal stage rail, and tabbed stage view (Steps / Tools & Shortcuts / Tips).
 */
export function WorkflowGuideModal({
  open,
  onClose,
  onLaunchTarget,
}: WorkflowGuideModalProps) {
  const { locale, tr } = useUiLocale();
  const isAr = locale === 'ar';
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const [branchSelection, setBranchSelection] = useState<WorkflowBranchSelection>(
    readStoredWorkflowBranchSelection,
  );
  const [completedStepIds, setCompletedStepIds] = useState<Set<string>>(
    readStoredWorkflowCompletedSteps,
  );
  const [activeStageId, setActiveStageId] = useState('stage-01-foundation');

  useModalFocusTrap(dialogRef, open, dialogRef);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  const stages = useMemo(
    () => resolveWorkflowStages(branchSelection),
    [branchSelection],
  );

  const progress = useMemo(
    () => computeWorkflowProgress(stages, completedStepIds),
    [stages, completedStepIds],
  );

  const activeStage = useMemo(
    () => stages.find((s) => s.id === activeStageId) ?? stages[0],
    [activeStageId, stages],
  );

  const activeStageIndex = useMemo(
    () => stages.findIndex((s) => s.id === activeStage.id),
    [activeStage.id, stages],
  );

  const handleSelectOrigin = useCallback((origin: WorkflowOriginPath) => {
    setBranchSelection((prev) => {
      const next: WorkflowBranchSelection = { ...prev, origin };
      persistWorkflowBranchSelection(next);
      return next;
    });
    setActiveStageId('stage-02-construction');
  }, []);

  const handleChangeBranch = useCallback(
    <K extends WorkflowBranchDimension>(
      key: K,
      value: WorkflowBranchSelection[K],
    ) => {
      setBranchSelection((prev) => {
        const next = { ...prev, [key]: value };
        persistWorkflowBranchSelection(next);
        return next;
      });
    },
    [],
  );

  const handleToggleStep = useCallback((stepId: string) => {
    setCompletedStepIds((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) {
        next.delete(stepId);
      } else {
        next.add(stepId);
      }
      persistWorkflowCompletedSteps(next);
      return next;
    });
  }, []);

  const handleResetProgress = useCallback(() => {
    const empty = new Set<string>();
    setCompletedStepIds(empty);
    persistWorkflowCompletedSteps(empty);
  }, []);

  const handleNavigateStage = useCallback(
    (delta: -1 | 1) => {
      const targetIndex = activeStageIndex + delta;
      if (targetIndex < 0 || targetIndex >= stages.length) return;
      setActiveStageId(stages[targetIndex].id);
    },
    [activeStageIndex, stages],
  );

  const handleLaunchFromGuide = useCallback(
    (target: GuideLaunchTarget) => {
      onClose();
      onLaunchTarget(target);
    },
    [onClose, onLaunchTarget],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="workflow-guide-modal-title"
        data-testid="workflow-guide-modal"
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-[1160px] h-[84vh] bg-surface-canvas border border-white/[0.12] rounded-none shadow-[0_28px_80px_rgba(0,0,0,0.68)] flex flex-col overflow-hidden focus:outline-none"
      >
        {/* Single Sleek Header: Title + Inline 4-Path Origin Selector + Close */}
        <header className="h-[56px] px-5 bg-surface-panel border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 bg-surface-well border border-accent-primary/40 flex items-center justify-center text-accent-primary shrink-0">
              <Compass weight="duotone" className="w-4 h-4" />
            </div>
            <h1
              id="workflow-guide-modal-title"
              className="text-[13.5px] font-semibold text-ink-bright truncate"
            >
              {tr('MAHARIF Workflow Guide', 'دليل مسار تصميم الخط في محارف')}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              role="group"
              aria-label={tr('Starting workflow path', 'مسار البداية')}
              data-testid="workflow-origin-switcher"
              className="flex items-center gap-2"
            >
              <span className="text-[11px] text-ink-subtle hidden lg:inline">
                {tr('Path:', 'المسار:')}
              </span>
              <div className="inline-flex p-0.5 bg-surface-input border border-white/[0.09] rounded-none gap-0.5">
                {ORIGIN_PATH_CHOICES.map((choice) => {
                  const active = branchSelection.origin === choice.value;
                  return (
                    <button
                      key={choice.value}
                      type="button"
                      data-testid={`workflow-origin-${choice.value}`}
                      aria-pressed={active}
                      onClick={() => handleSelectOrigin(choice.value)}
                      className={`h-7 px-2.5 text-[11.5px] rounded-none transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-1 focus-visible:outline-accent-primary ${
                        active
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

            <button
              type="button"
              data-testid="workflow-guide-close-btn"
              onClick={onClose}
              aria-label={tr('Close workflow guide', 'إغلاق دليل مسار التصميم')}
              className="w-8 h-8 studio-btn rounded-none flex items-center justify-center text-ink-secondary hover:text-ink-bright shrink-0 cursor-pointer"
            >
              <X weight="bold" className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Two-Pane Workbench */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <WorkflowTimelineRail
            stages={stages}
            activeStageId={activeStage.id}
            progress={progress}
            locale={locale}
            onSelectStage={setActiveStageId}
            onResetProgress={handleResetProgress}
          />

          <WorkflowStageDetail
            stage={activeStage}
            stageIndex={activeStageIndex}
            totalStages={stages.length}
            selection={branchSelection}
            completedStepIds={completedStepIds}
            locale={locale}
            onToggleStep={handleToggleStep}
            onChangeBranch={handleChangeBranch}
            onLaunchTarget={handleLaunchFromGuide}
            onNavigateStage={handleNavigateStage}
          />
        </div>
      </div>
    </div>
  );
}
