import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Lightbulb,
  ListChecks,
  Warning,
  Wrench,
} from '@phosphor-icons/react';
import type {
  GuideLaunchTarget,
  WorkflowBranchDimension,
  WorkflowBranchSelection,
  WorkflowStageSpec,
} from '../../domain/workflowGuide/workflowGuideTypes';
import { WorkflowBranchSwitcher } from './WorkflowBranchSwitcher';
import { WorkflowStageDiagram } from './WorkflowStageDiagram';

type StageDetailTab = 'steps' | 'tools' | 'tips';

interface WorkflowStageDetailProps {
  stage: WorkflowStageSpec;
  stageIndex: number;
  totalStages: number;
  selection: WorkflowBranchSelection;
  completedStepIds: ReadonlySet<string>;
  locale: 'ar' | 'en';
  onToggleStep: (stepId: string) => void;
  onChangeBranch: <K extends WorkflowBranchDimension>(
    key: K,
    value: WorkflowBranchSelection[K],
  ) => void;
  onLaunchTarget: (target: GuideLaunchTarget) => void;
  onNavigateStage: (delta: -1 | 1) => void;
}

export function WorkflowStageDetail({
  stage,
  stageIndex,
  totalStages,
  selection,
  completedStepIds,
  locale,
  onToggleStep,
  onChangeBranch,
  onLaunchTarget,
  onNavigateStage,
}: WorkflowStageDetailProps) {
  const isAr = locale === 'ar';
  const PrevIcon = isAr ? ArrowRight : ArrowLeft;
  const NextIcon = isAr ? ArrowLeft : ArrowRight;
  const [activeTab, setActiveTab] = useState<StageDetailTab>('steps');

  useEffect(() => {
    setActiveTab('steps');
  }, [stage.id]);

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-surface-base">
      {/* Breathable Scrollable Canvas */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[840px] mx-auto w-full px-8 py-6 space-y-5">
          {/* Clean Stage Header */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1">
              <h2
                data-testid="workflow-stage-title"
                className="text-[17px] font-semibold text-ink-bright leading-snug"
              >
                {isAr ? stage.title.ar : stage.title.en}
              </h2>
              <p className="text-xs text-ink-muted leading-relaxed">
                {isAr ? stage.subtitle.ar : stage.subtitle.en}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {stage.secondaryLaunchTarget && stage.secondaryLaunchLabel && (
                <button
                  type="button"
                  data-testid="workflow-stage-secondary-launch"
                  onClick={() => onLaunchTarget(stage.secondaryLaunchTarget!)}
                  className="h-8 px-3 inline-flex items-center gap-1.5 text-xs studio-btn rounded-none whitespace-nowrap cursor-pointer"
                >
                  <span>
                    {isAr ? stage.secondaryLaunchLabel.ar : stage.secondaryLaunchLabel.en}
                  </span>
                </button>
              )}
              <button
                type="button"
                data-testid="workflow-stage-primary-launch"
                onClick={() => onLaunchTarget(stage.launchTarget)}
                className="h-8 px-3.5 inline-flex items-center gap-1.5 text-xs studio-btn-primary rounded-none whitespace-nowrap cursor-pointer"
              >
                <span>{isAr ? stage.launchLabel.ar : stage.launchLabel.en}</span>
                <ArrowUpRight weight="bold" className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>

          {/* Optional Compact Branch Switcher */}
          {stage.branchDimensions && stage.branchDimensions.length > 0 && (
            <WorkflowBranchSwitcher
              dimensions={stage.branchDimensions}
              selection={selection}
              locale={locale}
              onChange={onChangeBranch}
            />
          )}

          {/* Clean Hairline Inner Tab Bar — Keeps Every View Calm & Above-the-Fold */}
          <div
            role="tablist"
            aria-label={isAr ? 'أقسام المرحلة' : 'Stage sections'}
            className="flex items-center gap-6 border-b border-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              data-testid="workflow-inner-tab-steps"
              aria-selected={activeTab === 'steps'}
              onClick={() => setActiveTab('steps')}
              className={`pb-2.5 -mb-px inline-flex items-center gap-2 text-xs border-b-2 transition-colors cursor-pointer ${
                activeTab === 'steps'
                  ? 'border-accent-primary text-ink-bright font-semibold'
                  : 'border-transparent text-ink-muted hover:text-ink-primary'
              }`}
            >
              <ListChecks weight="regular" className="w-3.5 h-3.5" />
              <span>{isAr ? 'خطوات المسار' : 'Steps & Blueprint'}</span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="workflow-inner-tab-tools"
              aria-selected={activeTab === 'tools'}
              onClick={() => setActiveTab('tools')}
              className={`pb-2.5 -mb-px inline-flex items-center gap-2 text-xs border-b-2 transition-colors cursor-pointer ${
                activeTab === 'tools'
                  ? 'border-accent-primary text-ink-bright font-semibold'
                  : 'border-transparent text-ink-muted hover:text-ink-primary'
              }`}
            >
              <Wrench weight="regular" className="w-3.5 h-3.5" />
              <span>{isAr ? 'الأدوات والاختصارات' : 'Tools & Shortcuts'}</span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="workflow-inner-tab-tips"
              aria-selected={activeTab === 'tips'}
              onClick={() => setActiveTab('tips')}
              className={`pb-2.5 -mb-px inline-flex items-center gap-2 text-xs border-b-2 transition-colors cursor-pointer ${
                activeTab === 'tips'
                  ? 'border-accent-primary text-ink-bright font-semibold'
                  : 'border-transparent text-ink-muted hover:text-ink-primary'
              }`}
            >
              <Lightbulb weight="regular" className="w-3.5 h-3.5" />
              <span>{isAr ? 'نصائح وتنبيهات' : 'Tips & Pitfalls'}</span>
            </button>
          </div>

          {/* Tab 1: Blueprint Diagram + Interactive Actionable Checklist */}
          {activeTab === 'steps' && (
            <div className="space-y-5">
              <WorkflowStageDiagram kind={stage.diagram} locale={locale} />

              <div className="border border-white/[0.08] bg-surface-panel divide-y divide-white/[0.06]">
                {stage.checklist.map((step, idx) => {
                  const checked = completedStepIds.has(step.id);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      data-testid={`workflow-check-${step.id}`}
                      aria-pressed={checked}
                      onClick={() => onToggleStep(step.id)}
                      className="w-full text-start px-4 py-3.5 flex items-start gap-3.5 hover:bg-white/[0.025] transition-colors cursor-pointer focus-visible:outline-1 focus-visible:outline-accent-primary"
                    >
                      <span
                        className={`w-4 h-4 mt-0.5 shrink-0 border flex items-center justify-center transition-colors ${
                          checked
                            ? 'bg-accent-primary border-accent-primary text-accent-ink'
                            : 'bg-surface-base border-white/[0.22] text-transparent'
                        }`}
                      >
                        <Check weight="bold" className="w-3 h-3" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 text-[12.5px] font-semibold">
                          <span
                            dir="ltr"
                            className="font-mono text-[10.5px] tabular-nums text-ink-subtle shrink-0"
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span
                            className={
                              checked
                                ? 'text-ink-muted line-through'
                                : 'text-ink-bright'
                            }
                          >
                            {isAr ? step.title.ar : step.title.en}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted leading-relaxed">
                          {isAr ? step.detail.ar : step.detail.en}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 2: Verified MAHARIF Tools & Keyboard Shortcuts */}
          {activeTab === 'tools' && (
            <div
              data-testid="workflow-tools-panel"
              className="border border-white/[0.08] bg-surface-panel divide-y divide-white/[0.06]"
            >
              {stage.tools.map((tool) => (
                <div key={tool.name.en} className="px-5 py-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-ink-bright">
                      {isAr ? tool.name.ar : tool.name.en}
                    </span>
                    <div className="flex items-center gap-2.5 text-[11px] text-ink-subtle shrink-0">
                      <span>{isAr ? tool.location.ar : tool.location.en}</span>
                      {tool.shortcut && (
                        <>
                          <span aria-hidden="true" className="text-white/20">·</span>
                          <kbd
                            dir="ltr"
                            className="px-1.5 py-0.5 bg-surface-base border border-white/[0.1] font-mono text-[11px] text-accent-soft font-semibold"
                          >
                            {tool.shortcut}
                          </kbd>
                        </>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {isAr ? tool.purpose.ar : tool.purpose.en}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Tab 3: Craft Pro Tips & Common Pitfalls */}
          {activeTab === 'tips' && (
            <div
              data-testid="workflow-tips-panel"
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              <section className="border border-white/[0.08] bg-surface-panel p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-accent-soft">
                  <Lightbulb weight="regular" className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'نصائح مهنية' : 'Type-Design Pro Tips'}</span>
                </div>
                <ul className="space-y-2.5 text-xs text-ink-secondary leading-relaxed">
                  {stage.proTips.map((tip) => (
                    <li key={tip.en} className="flex items-start gap-2.5">
                      <span aria-hidden="true" className="text-accent-primary mt-0.5">—</span>
                      <span>{isAr ? tip.ar : tip.en}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="border border-white/[0.08] bg-surface-panel p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-status-warn-soft">
                  <Warning weight="regular" className="w-4 h-4 shrink-0" />
                  <span>{isAr ? 'أخطاء شائعة تجنّبها' : 'Common Pitfalls to Avoid'}</span>
                </div>
                <ul className="space-y-2.5 text-xs text-ink-muted leading-relaxed">
                  {stage.pitfalls.map((item) => (
                    <li key={item.en} className="flex items-start gap-2.5">
                      <span aria-hidden="true" className="text-status-warn mt-0.5">!</span>
                      <span>{isAr ? item.ar : item.en}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Minimal Stage Pagination Footer */}
      <div className="h-[48px] px-8 bg-surface-panel border-t border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          data-testid="workflow-prev-stage-btn"
          disabled={stageIndex <= 0}
          onClick={() => onNavigateStage(-1)}
          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs studio-btn rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <PrevIcon weight="bold" className="w-3.5 h-3.5 shrink-0" />
          <span>{isAr ? 'المرحلة السابقة' : 'Previous'}</span>
        </button>

        <span dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-muted">
          {stageIndex + 1} / {totalStages}
        </span>

        <button
          type="button"
          data-testid="workflow-next-stage-btn"
          disabled={stageIndex >= totalStages - 1}
          onClick={() => onNavigateStage(1)}
          className="h-8 px-3.5 inline-flex items-center gap-1.5 text-xs studio-btn-elevated rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span>{isAr ? 'المرحلة التالية' : 'Next Stage'}</span>
          <NextIcon weight="bold" className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>
    </div>
  );
}
