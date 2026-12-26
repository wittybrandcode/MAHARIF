export type WorkflowOriginPath =
  | 'draw_in_studio'
  | 'illustrator_bridge'
  | 'import_svg'
  | 'import_font';

export type WorkflowDrawingStyle = 'live_spine' | 'qalam_brush' | 'bezier_nodes';

export type WorkflowArchitectureMode = 'static_font' | 'variable_font';

export type WorkflowExportTarget =
  | 'desktop_otf_ttf'
  | 'web_kit_woff2'
  | 'source_ufo_mft';

export interface WorkflowBranchSelection {
  origin: WorkflowOriginPath;
  drawingStyle: WorkflowDrawingStyle;
  architecture: WorkflowArchitectureMode;
  exportTarget: WorkflowExportTarget;
}

export type WorkflowBranchDimension = keyof WorkflowBranchSelection;

export type WorkflowPresetTrackId =
  | 'scratch_calligraphic'
  | 'illustrator_bridge_sync'
  | 'svg_vector_pipeline'
  | 'refine_existing_font';

export interface BilingualCopy {
  en: string;
  ar: string;
}

export interface WorkflowPresetTrack {
  id: WorkflowPresetTrackId;
  title: BilingualCopy;
  subtitle: BilingualCopy;
  selection: WorkflowBranchSelection;
}

export interface WorkflowBranchChoice<TValue extends string = string> {
  value: TValue;
  label: BilingualCopy;
  summary: BilingualCopy;
}

export type WorkflowDiagramKind =
  | 'foundation_metrics'
  | 'draw_live_spine'
  | 'draw_qalam'
  | 'draw_bezier'
  | 'illustrator_bridge'
  | 'import_svg_pipeline'
  | 'import_font_binary'
  | 'arabic_joining_components'
  | 'gpos_anchors'
  | 'metrics_kerning'
  | 'variable_masters'
  | 'harfbuzz_preview'
  | 'commercial_export';

export type GuideLaunchTarget =
  | 'new_project'
  | 'import_font'
  | 'batch_svg'
  | 'bridge'
  | 'workspace'
  | 'inventory'
  | 'metrics'
  | 'kerning'
  | 'preview'
  | 'build'
  | 'export_modal'
  | 'preferences_foundry';

export interface WorkflowChecklistStep {
  id: string;
  title: BilingualCopy;
  detail: BilingualCopy;
}

export interface WorkflowToolRef {
  name: BilingualCopy;
  shortcut?: string;
  location: BilingualCopy;
  purpose: BilingualCopy;
}

export interface WorkflowStageSpec {
  id: string;
  number: string;
  navLabel: BilingualCopy;
  title: BilingualCopy;
  subtitle: BilingualCopy;
  diagram: WorkflowDiagramKind;
  branchDimensions?: readonly WorkflowBranchDimension[];
  checklist: readonly WorkflowChecklistStep[];
  tools: readonly WorkflowToolRef[];
  proTips: readonly BilingualCopy[];
  pitfalls: readonly BilingualCopy[];
  launchTarget: GuideLaunchTarget;
  launchLabel: BilingualCopy;
  secondaryLaunchTarget?: GuideLaunchTarget;
  secondaryLaunchLabel?: BilingualCopy;
}

export interface WorkflowProgressSummary {
  completedSteps: number;
  totalSteps: number;
  percent: number;
  stageCompletion: Record<string, { completed: number; total: number; isDone: boolean }>;
}
