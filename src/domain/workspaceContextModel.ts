export type WorkspaceToolId =
  | 'select'
  | 'pan'
  | 'anchor'
  | 'nodes'
  | 'measure'
  | 'pen'
  | 'shapes'
  | 'knife'
  | 'calligraphy'
  | 'width';

export type WorkspaceToolGroupKey = 'select' | 'draw' | 'edit' | 'measure';

export interface WorkspaceToolSpec {
  id: WorkspaceToolId;
  group: WorkspaceToolGroupKey;
  shortcut: string;
  labelEn: string;
  labelAr: string;
  testId?: string;
}

export const WORKSPACE_TOOL_GROUPS: ReadonlyArray<{
  key: WorkspaceToolGroupKey;
  labelEn: string;
  labelAr: string;
}> = [
  { key: 'select', labelEn: 'Select', labelAr: 'تحديد' },
  { key: 'draw', labelEn: 'Draw', labelAr: 'رسم' },
  { key: 'edit', labelEn: 'Edit', labelAr: 'تعديل' },
  { key: 'measure', labelEn: 'Measure & Pan', labelAr: 'قياس وتحريك' },
];

/**
 * Logical 4-stage CAD tool dock ordering:
 * Select (V) → Draw (P, Q, R) → Edit (N, W, K) → Measure & Navigate (A, M, H).
 */
export const WORKSPACE_TOOL_DOCK_SPEC: ReadonlyArray<WorkspaceToolSpec> = [
  {
    id: 'select',
    group: 'select',
    shortcut: 'V',
    labelEn: 'Select & Transform',
    labelAr: 'تحديد وتحويل',
    testId: 'workspace-tool-select',
  },
  {
    id: 'pen',
    group: 'draw',
    shortcut: 'P',
    labelEn: 'Pen Bezier Tool',
    labelAr: 'أداة القلم (بيزييه)',
    testId: 'workspace-tool-pen',
  },
  {
    id: 'calligraphy',
    group: 'draw',
    shortcut: 'Q',
    labelEn: 'Arabic Qalam Nib',
    labelAr: 'قلم الخط العربي (القصبة)',
    testId: 'workspace-tool-calligraphy',
  },
  {
    id: 'shapes',
    group: 'draw',
    shortcut: 'R',
    labelEn: 'Shapes & Nuqta',
    labelAr: 'أشكال هندسية ونقطة عربية',
    testId: 'workspace-tool-shapes',
  },
  {
    id: 'nodes',
    group: 'edit',
    shortcut: 'N',
    labelEn: 'Direct Nodes (Bezier)',
    labelAr: 'محرر العقد والمنحنيات',
    testId: 'workspace-toggle-nodes',
  },
  {
    id: 'width',
    group: 'edit',
    shortcut: 'W',
    labelEn: 'Variable Width (Live Spine)',
    labelAr: 'السماكة المتغيرة (السبلاين الحي)',
    testId: 'workspace-tool-width',
  },
  {
    id: 'knife',
    group: 'edit',
    shortcut: 'K',
    labelEn: 'Knife Slice Tool',
    labelAr: 'أداة السكين لقص المسارات',
    testId: 'workspace-tool-knife',
  },
  {
    id: 'anchor',
    group: 'measure',
    shortcut: 'A',
    labelEn: 'Anchors Placement',
    labelAr: 'مرتكزات التشكيل والربط',
    testId: 'workspace-tool-anchor',
  },
  {
    id: 'measure',
    group: 'measure',
    shortcut: 'M',
    labelEn: 'Caliper Measure',
    labelAr: 'أداة قياس المسافات',
    testId: 'workspace-tool-measure',
  },
  {
    id: 'pan',
    group: 'measure',
    shortcut: 'H',
    labelEn: 'Pan Canvas (Space)',
    labelAr: 'تحريك لوحة الرسم (Space)',
    testId: 'workspace-tool-pan',
  },
];

export type InspectorContextMode = 'stroke' | 'nodes' | 'selection' | 'metrics';

export interface ResolveInspectorContextInput {
  effectiveTool: WorkspaceToolId;
  hasOutlineAsset: boolean;
  selectedNodeCount: number;
  selectedObjectCount: number;
  hasLiveSpines: boolean;
  showAllOverride?: boolean;
}

export interface InspectorContextPlan {
  mode: InspectorContextMode;
  badgeEn: string;
  badgeAr: string;
  showStrokePanel: boolean;
  showNodePanel: boolean;
  showTransformSection: boolean;
  defaultTransformExpanded: boolean;
  showHorizontalMetrics: boolean;
  showQuickAnchorsSummary: boolean;
  showComponentsSection: boolean;
  showGeometryAccordion: boolean;
  showWindingAccordion: boolean;
  showAssetAccordion: boolean;
  /** True when non-contextual sections are intentionally tucked away to reduce cognitive load. */
  isFiltered: boolean;
}

/**
 * Resolves the smart contextual visibility plan for the Workspace Inspector.
 * Guarantees >= 40% reduction in simultaneous visible controls by surfacing only
 * properties tied to the active drawing tool or current canvas selection.
 */
export function resolveWorkspaceInspectorContext(
  input: ResolveInspectorContextInput,
): InspectorContextPlan {
  const {
    effectiveTool,
    hasOutlineAsset,
    selectedNodeCount,
    selectedObjectCount,
    hasLiveSpines,
    showAllOverride = false,
  } = input;

  let mode: InspectorContextMode = 'metrics';
  if (effectiveTool === 'pen' || effectiveTool === 'calligraphy' || effectiveTool === 'width') {
    mode = 'stroke';
  } else if (effectiveTool === 'nodes' || selectedNodeCount > 0) {
    mode = 'nodes';
  } else if (
    effectiveTool === 'shapes' ||
    effectiveTool === 'knife' ||
    selectedObjectCount > 0
  ) {
    mode = 'selection';
  }

  if (showAllOverride) {
    return {
      mode,
      badgeEn: 'All Controls',
      badgeAr: 'كل الخصائص',
      showStrokePanel: mode === 'stroke' || hasLiveSpines,
      showNodePanel: hasOutlineAsset && (mode === 'nodes' || selectedNodeCount > 0),
      showTransformSection: true,
      defaultTransformExpanded: mode !== 'nodes',
      showHorizontalMetrics: true,
      showQuickAnchorsSummary: true,
      showComponentsSection: true,
      showGeometryAccordion: hasOutlineAsset,
      showWindingAccordion: hasOutlineAsset,
      showAssetAccordion: true,
      isFiltered: false,
    };
  }

  if (mode === 'stroke') {
    return {
      mode: 'stroke',
      badgeEn:
        effectiveTool === 'calligraphy'
          ? 'Qalam Nib'
          : effectiveTool === 'width'
            ? 'Live Spine'
            : 'Pen & Spine',
      badgeAr:
        effectiveTool === 'calligraphy'
          ? 'خصائص القصبة'
          : effectiveTool === 'width'
            ? 'السبلاين الحي'
            : 'القلم والسبلاين',
      showStrokePanel: true,
      showNodePanel: false,
      showTransformSection: false,
      defaultTransformExpanded: false,
      showHorizontalMetrics: false,
      showQuickAnchorsSummary: false,
      showComponentsSection: false,
      showGeometryAccordion: false,
      showWindingAccordion: false,
      showAssetAccordion: false,
      isFiltered: true,
    };
  }

  if (mode === 'nodes') {
    return {
      mode: 'nodes',
      badgeEn: 'Bezier Nodes',
      badgeAr: 'خصائص العقد',
      showStrokePanel: false,
      showNodePanel: hasOutlineAsset,
      showTransformSection: false,
      defaultTransformExpanded: false,
      showHorizontalMetrics: false,
      showQuickAnchorsSummary: false,
      showComponentsSection: false,
      // Keep Geometry accordion mounted (closed by default) for direct node geometry transforms
      showGeometryAccordion: hasOutlineAsset,
      showWindingAccordion: false,
      showAssetAccordion: false,
      isFiltered: true,
    };
  }

  if (mode === 'selection') {
    return {
      mode: 'selection',
      badgeEn:
        effectiveTool === 'shapes'
          ? 'Shapes & Path'
          : effectiveTool === 'knife'
            ? 'Knife Slice'
            : 'Selection Transform',
      badgeAr:
        effectiveTool === 'shapes'
          ? 'الأشكال والمسارات'
          : effectiveTool === 'knife'
            ? 'قص المسارات'
            : 'تحويل العنصر المحدّد',
      showStrokePanel: hasLiveSpines && selectedObjectCount > 0,
      showNodePanel: false,
      showTransformSection: true,
      defaultTransformExpanded: true,
      showHorizontalMetrics: true,
      showQuickAnchorsSummary: false,
      showComponentsSection: false,
      showGeometryAccordion: hasOutlineAsset,
      showWindingAccordion: hasOutlineAsset,
      showAssetAccordion: false,
      isFiltered: true,
    };
  }

  // Idle / Overview mode (nothing selected): calm Glyph Metrics + Quick Anchors + compact Components
  return {
    mode: 'metrics',
    badgeEn: 'Glyph Metrics',
    badgeAr: 'ملخص المقاييس',
    showStrokePanel: false,
    showNodePanel: false,
    showTransformSection: false,
    defaultTransformExpanded: false,
    showHorizontalMetrics: true,
    showQuickAnchorsSummary: true,
    showComponentsSection: true,
    showGeometryAccordion: false,
    showWindingAccordion: hasOutlineAsset,
    showAssetAccordion: true,
    isFiltered: true,
  };
}

/**
 * Determines whether pressing Tab should toggle Workspace Focus / Zen Mode.
 * Preserves Tab node cycling in Direct Nodes mode when an outline asset is present,
 * and never intercepts Tab while typing inside a form input or when modifiers are held.
 */
export function shouldToggleFocusModeOnTab(params: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isTyping: boolean;
  effectiveTool: WorkspaceToolId;
  hasOutlineAsset: boolean;
}): boolean {
  if (params.key !== 'Tab') return false;
  if (params.isTyping) return false;
  if (params.ctrlKey || params.metaKey || params.altKey || params.shiftKey) return false;
  if (params.effectiveTool === 'nodes' && params.hasOutlineAsset) return false;
  return true;
}
