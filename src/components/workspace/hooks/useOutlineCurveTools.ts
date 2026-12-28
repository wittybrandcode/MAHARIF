import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  buildDrawnGlyphPatch,
  buildEditableGraphFromGlyph,
  type EditableGlyphGraph,
} from '../../../domain/nodeToolEngine';
import {
  analyzeGlyphWinding,
  autoFixGlyphWinding,
} from '../../../domain/pathGeometry';
import {
  applyBooleanOpToGraph,
  computeGraphCurvatureComb,
  detectGraphCurveDiagnostics,
  expandGraphStrokes,
  simplifyGraphContours,
  type BooleanOperationKind,
  type CalligraphicNibSettings,
  type CurvatureCombSegment,
  type CurveDiagnosticsReport,
  type ExpandGraphStrokesResult,
  type SimplifyGraphResult,
} from '../../../domain/proVectorTools';
import {
  cleanUpEditableGlyphGraph,
  formatPathCleanupSummary,
} from '../../../domain/vector/pathCleanupEngine';
import type { GlyphDefinition } from '../../../domain/types';
import type { WorkspaceSnapshot } from '../../../domain/workspaceEngine';

interface UseOutlineCurveToolsParams {
  glyph: GlyphDefinition | null;
  editableGraph: EditableGlyphGraph | null;
  selectedNodeIds: string[];
  showCurvatureComb: boolean;
  calligraphySettings: CalligraphicNibSettings;
  commitEditedGraph: (nextGraph: EditableGlyphGraph, immediate?: boolean) => void;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onUpdateGlyph: (
    glyphId: string,
    patch: Partial<GlyphDefinition>,
    immediate?: boolean,
  ) => void;
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
  tr: (en: string, ar: string) => string;
  onNotify?: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

export function useOutlineCurveTools({
  glyph,
  editableGraph,
  selectedNodeIds,
  showCurvatureComb,
  calligraphySettings,
  commitEditedGraph,
  recordHistoryPoint,
  onUpdateGlyph,
  setSelectedNodeIds,
  setSelectedHandle,
  setShowNodes,
  tr,
  onNotify,
}: UseOutlineCurveToolsParams) {
  const [unionSummaryState, setUnionSummaryState] = useState<{
    glyphId: string;
    operation: BooleanOperationKind;
    beforeContours: number;
    afterContours: number;
    beforeNodes: number;
    afterNodes: number;
    intersectionCount: number;
  } | null>(null);
  const [simplifySession, setSimplifySession] = useState<{
    active: boolean;
    tolerance: number;
  }>({ active: false, tolerance: 4 });
  const [expandStrokeActive, setExpandStrokeActive] = useState(false);

  const lastUnionSummary =
    glyph && unionSummaryState && unionSummaryState.glyphId === glyph.id
      ? unionSummaryState
      : null;

  const handleBooleanOp = (operation: BooleanOperationKind) => {
    if (!glyph?.asset || glyph.asset.normalizedPathData.length === 0) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const res = applyBooleanOpToGraph(baseGraph, operation, {
      targetNodeIds: selectedNodeIds,
    });
    if (!res.changed) return;
    commitEditedGraph(res.graph, true);
    setSelectedNodeIds([]);
    setSelectedHandle(null);
    setUnionSummaryState({
      glyphId: glyph.id,
      operation,
      beforeContours: res.beforeContourCount,
      afterContours: res.afterContourCount,
      beforeNodes: res.beforeNodeCount,
      afterNodes: res.afterNodeCount,
      intersectionCount: res.intersectionCount,
    });
  };

  const handleUnionContours = () => {
    handleBooleanOp('union');
  };

  const handleCleanUpPath = () => {
    if (!glyph?.asset || glyph.asset.normalizedPathData.length === 0) return;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    const cleanup = cleanUpEditableGlyphGraph(baseGraph);
    const nextPatch = cleanup.changed ? buildDrawnGlyphPatch(cleanup.graph, glyph) : null;
    const candidatePathData = nextPatch?.asset?.normalizedPathData ?? glyph.asset.normalizedPathData;
    const residualWinding = analyzeGlyphWinding(candidatePathData);

    if (residualWinding.hasWindingIssues) {
      const { fixedPathData, changedCount } = autoFixGlyphWinding(candidatePathData);
      if (changedCount > 0) {
        recordHistoryPoint();
        onUpdateGlyph(
          glyph.id,
          {
            ...(nextPatch ?? {}),
            asset: {
              ...(nextPatch?.asset ?? glyph.asset),
              normalizedPathData: fixedPathData,
            },
          },
          true,
        );
        if (cleanup.removedDuplicateNodes > 0) {
          setSelectedNodeIds([]);
          setSelectedHandle(null);
        }
        onNotify?.(
          'success',
          formatPathCleanupSummary(
            {
              ...cleanup,
              reversedContours: cleanup.reversedContours + changedCount,
              changed: true,
            },
            tr,
          ),
        );
        return;
      }
    }

    if (cleanup.changed) {
      commitEditedGraph(cleanup.graph, true);
      if (cleanup.removedDuplicateNodes > 0) {
        setSelectedNodeIds([]);
        setSelectedHandle(null);
      }
      onNotify?.('success', formatPathCleanupSummary(cleanup, tr));
    } else {
      onNotify?.('neutral', formatPathCleanupSummary(cleanup, tr));
    }
  };

  const handleFixPathHygiene = () => {
    if (!glyph?.asset || glyph.asset.normalizedPathData.length === 0) return;
    const report = analyzeGlyphWinding(glyph.asset.normalizedPathData);
    if (report.hasOverlapOrSelfIntersection) {
      const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
      const unionRes = applyBooleanOpToGraph(baseGraph, 'union');
      if (unionRes.changed) {
        const cleaned = cleanUpEditableGlyphGraph(unionRes.graph);
        const finalGraph = cleaned.changed ? cleaned.graph : unionRes.graph;
        const patch = buildDrawnGlyphPatch(finalGraph, glyph);
        const pathData = patch.asset?.normalizedPathData ?? glyph.asset.normalizedPathData;
        const windingAfter = analyzeGlyphWinding(pathData);
        const fixedPathData = windingAfter.hasWindingIssues
          ? autoFixGlyphWinding(pathData).fixedPathData
          : pathData;
        recordHistoryPoint();
        onUpdateGlyph(
          glyph.id,
          {
            ...patch,
            asset: {
              ...(patch.asset ?? glyph.asset),
              normalizedPathData: fixedPathData,
            },
          },
          true,
        );
        setSelectedNodeIds([]);
        setSelectedHandle(null);
        onNotify?.(
          'success',
          tr('Resolved overlap and cleaned path', 'تم حل التداخل وتنظيف المسار'),
        );
        return;
      }
    }
    handleCleanUpPath();
  };

  const simplifyPreview = useMemo<SimplifyGraphResult | null>(() => {
    if (!simplifySession.active || !glyph?.asset) return null;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    return simplifyGraphContours(baseGraph, {
      tolerance: simplifySession.tolerance,
      targetNodeIds: selectedNodeIds,
    });
  }, [editableGraph, glyph, selectedNodeIds, simplifySession.active, simplifySession.tolerance]);

  const handleToggleSimplify = () => {
    if (!glyph?.asset) return;
    setExpandStrokeActive(false);
    setSimplifySession((prev) => ({ ...prev, active: !prev.active }));
  };

  const handleSetSimplifyTolerance = (tolerance: number) => {
    const clamped = Math.max(1, Math.min(24, Number(tolerance.toFixed(1))));
    setSimplifySession((prev) => ({ ...prev, tolerance: clamped }));
  };

  const handleApplySimplify = () => {
    if (!simplifyPreview || !glyph?.asset) {
      setSimplifySession((prev) => ({ ...prev, active: false }));
      return;
    }
    if (simplifyPreview.changed) {
      commitEditedGraph(simplifyPreview.graph, true);
      setSelectedNodeIds([]);
      setSelectedHandle(null);
    }
    setSimplifySession((prev) => ({ ...prev, active: false }));
  };

  const handleCancelSimplify = () => {
    setSimplifySession((prev) => ({ ...prev, active: false }));
  };

  const expandStrokePreview = useMemo<ExpandGraphStrokesResult | null>(() => {
    if (!expandStrokeActive || !glyph?.asset) return null;
    const baseGraph = editableGraph ?? buildEditableGraphFromGlyph(glyph);
    return expandGraphStrokes(baseGraph, calligraphySettings, selectedNodeIds);
  }, [calligraphySettings, editableGraph, expandStrokeActive, glyph, selectedNodeIds]);

  const handleToggleExpandStroke = () => {
    if (!glyph?.asset) return;
    setSimplifySession((prev) => ({ ...prev, active: false }));
    setExpandStrokeActive((prev) => !prev);
  };

  const handleApplyExpandStroke = () => {
    if (!expandStrokePreview || !glyph?.asset) {
      setExpandStrokeActive(false);
      return;
    }
    if (expandStrokePreview.changed) {
      commitEditedGraph(expandStrokePreview.graph, true);
      setSelectedNodeIds([]);
      setSelectedHandle(null);
      setShowNodes(true);
    }
    setExpandStrokeActive(false);
  };

  const handleCancelExpandStroke = () => {
    setExpandStrokeActive(false);
  };

  const curvatureCombSegments = useMemo<CurvatureCombSegment[]>(() => {
    if (!showCurvatureComb || !editableGraph) return [];
    return computeGraphCurvatureComb(editableGraph);
  }, [editableGraph, showCurvatureComb]);

  const curveDiagnostics = useMemo<CurveDiagnosticsReport | null>(() => {
    if (!showCurvatureComb || !editableGraph) return null;
    return detectGraphCurveDiagnostics(editableGraph);
  }, [editableGraph, showCurvatureComb]);

  return {
    lastUnionSummary,
    handleUnionContours,
    handleBooleanOp,
    handleCleanUpPath,
    handleFixPathHygiene,
    simplifyActive: simplifySession.active,
    simplifyTolerance: simplifySession.tolerance,
    simplifyPreview,
    handleToggleSimplify,
    handleSetSimplifyTolerance,
    handleApplySimplify,
    handleCancelSimplify,
    expandStrokeActive,
    expandStrokePreview,
    handleToggleExpandStroke,
    handleApplyExpandStroke,
    handleCancelExpandStroke,
    curvatureCombSegments,
    curveDiagnostics,
  };
}
