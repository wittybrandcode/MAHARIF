import {
  buildWorkflowStage01Foundation,
  buildWorkflowStage02Construction,
  buildWorkflowStage03ArabicSystem,
  buildWorkflowStage04Anchors,
  buildWorkflowStage05MetricsAndArchitecture,
  buildWorkflowStage06Preview,
  buildWorkflowStage07Export,
  DEFAULT_WORKFLOW_BRANCH_SELECTION,
  WORKFLOW_PRESET_TRACKS,
} from './workflowGuideData';
import type {
  WorkflowArchitectureMode,
  WorkflowBranchSelection,
  WorkflowDrawingStyle,
  WorkflowExportTarget,
  WorkflowOriginPath,
  WorkflowPresetTrackId,
  WorkflowProgressSummary,
  WorkflowStageSpec,
} from './workflowGuideTypes';

export const WORKFLOW_GUIDE_PROGRESS_STORAGE_KEY = 'maharif_workflow_guide_completed_steps_v1';
export const WORKFLOW_GUIDE_BRANCH_STORAGE_KEY = 'maharif_workflow_guide_branch_v1';

const VALID_ORIGINS: ReadonlySet<WorkflowOriginPath> = new Set([
  'draw_in_studio',
  'illustrator_bridge',
  'import_svg',
  'import_font',
]);
const VALID_DRAWING_STYLES: ReadonlySet<WorkflowDrawingStyle> = new Set([
  'live_spine',
  'qalam_brush',
  'bezier_nodes',
]);
const VALID_ARCH_MODES: ReadonlySet<WorkflowArchitectureMode> = new Set([
  'static_font',
  'variable_font',
]);
const VALID_EXPORT_TARGETS: ReadonlySet<WorkflowExportTarget> = new Set([
  'desktop_otf_ttf',
  'web_kit_woff2',
  'source_ufo_mft',
]);

/**
 * Resolves the complete 7-stage Arabic font design pipeline adapted to the designer's
 * chosen origin path, drawing engine, font architecture, and export delivery target.
 */
export function resolveWorkflowStages(
  selection: WorkflowBranchSelection,
): WorkflowStageSpec[] {
  return [
    buildWorkflowStage01Foundation(),
    buildWorkflowStage02Construction(selection),
    buildWorkflowStage03ArabicSystem(),
    buildWorkflowStage04Anchors(),
    buildWorkflowStage05MetricsAndArchitecture(selection),
    buildWorkflowStage06Preview(),
    buildWorkflowStage07Export(selection),
  ];
}

export function matchWorkflowPresetTrack(
  selection: WorkflowBranchSelection,
): WorkflowPresetTrackId | null {
  for (const preset of WORKFLOW_PRESET_TRACKS) {
    const s = preset.selection;
    const drawingMatches =
      selection.origin !== 'draw_in_studio' || s.drawingStyle === selection.drawingStyle;
    if (
      s.origin === selection.origin &&
      drawingMatches &&
      s.architecture === selection.architecture &&
      s.exportTarget === selection.exportTarget
    ) {
      return preset.id;
    }
  }
  return null;
}

export function sanitizeWorkflowBranchSelection(raw: unknown): WorkflowBranchSelection {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_WORKFLOW_BRANCH_SELECTION };
  }
  const obj = raw as Record<string, unknown>;
  return {
    origin: VALID_ORIGINS.has(obj.origin as WorkflowOriginPath)
      ? (obj.origin as WorkflowOriginPath)
      : DEFAULT_WORKFLOW_BRANCH_SELECTION.origin,
    drawingStyle: VALID_DRAWING_STYLES.has(obj.drawingStyle as WorkflowDrawingStyle)
      ? (obj.drawingStyle as WorkflowDrawingStyle)
      : DEFAULT_WORKFLOW_BRANCH_SELECTION.drawingStyle,
    architecture: VALID_ARCH_MODES.has(obj.architecture as WorkflowArchitectureMode)
      ? (obj.architecture as WorkflowArchitectureMode)
      : DEFAULT_WORKFLOW_BRANCH_SELECTION.architecture,
    exportTarget: VALID_EXPORT_TARGETS.has(obj.exportTarget as WorkflowExportTarget)
      ? (obj.exportTarget as WorkflowExportTarget)
      : DEFAULT_WORKFLOW_BRANCH_SELECTION.exportTarget,
  };
}

export function computeWorkflowProgress(
  stages: readonly WorkflowStageSpec[],
  completedStepIds: ReadonlySet<string>,
): WorkflowProgressSummary {
  let completedSteps = 0;
  let totalSteps = 0;
  const stageCompletion: WorkflowProgressSummary['stageCompletion'] = {};

  for (const stage of stages) {
    const stageTotal = stage.checklist.length;
    let stageCompleted = 0;
    for (const step of stage.checklist) {
      if (completedStepIds.has(step.id)) {
        stageCompleted += 1;
      }
    }
    totalSteps += stageTotal;
    completedSteps += stageCompleted;
    stageCompletion[stage.id] = {
      completed: stageCompleted,
      total: stageTotal,
      isDone: stageTotal > 0 && stageCompleted === stageTotal,
    };
  }

  const percent = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  return { completedSteps, totalSteps, percent, stageCompletion };
}

export function searchWorkflowStages(
  stages: readonly WorkflowStageSpec[],
  rawQuery: string,
): WorkflowStageSpec[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [...stages];

  return stages.filter((stage) => {
    const haystack = [
      stage.number,
      stage.navLabel.en,
      stage.navLabel.ar,
      stage.title.en,
      stage.title.ar,
      stage.subtitle.en,
      stage.subtitle.ar,
      ...stage.checklist.flatMap((c) => [c.title.en, c.title.ar, c.detail.en, c.detail.ar]),
      ...stage.tools.flatMap((t) => [
        t.name.en,
        t.name.ar,
        t.purpose.en,
        t.purpose.ar,
        t.shortcut ?? '',
      ]),
      ...stage.proTips.flatMap((p) => [p.en, p.ar]),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });
}

export function readStoredWorkflowCompletedSteps(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(WORKFLOW_GUIDE_PROGRESS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function persistWorkflowCompletedSteps(stepIds: ReadonlySet<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      WORKFLOW_GUIDE_PROGRESS_STORAGE_KEY,
      JSON.stringify(Array.from(stepIds)),
    );
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function readStoredWorkflowBranchSelection(): WorkflowBranchSelection {
  if (typeof window === 'undefined') return { ...DEFAULT_WORKFLOW_BRANCH_SELECTION };
  try {
    const raw = window.localStorage.getItem(WORKFLOW_GUIDE_BRANCH_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WORKFLOW_BRANCH_SELECTION };
    return sanitizeWorkflowBranchSelection(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_WORKFLOW_BRANCH_SELECTION };
  }
}

export function persistWorkflowBranchSelection(selection: WorkflowBranchSelection): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      WORKFLOW_GUIDE_BRANCH_STORAGE_KEY,
      JSON.stringify(selection),
    );
  } catch {
    // Ignore storage access errors in restricted environments
  }
}
