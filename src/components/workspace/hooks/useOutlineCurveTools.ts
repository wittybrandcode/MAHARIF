import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  buildEditableGraphFromGlyph,
  type EditableGlyphGraph,
} from '../../../domain/nodeToolEngine';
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
import type { GlyphDefinition } from '../../../domain/types';

interface UseOutlineCurveToolsParams {
  glyph: GlyphDefinition | null;
  editableGraph: EditableGlyphGraph | null;
  selectedNodeIds: string[];
  showCurvatureComb: boolean;
  calligraphySettings: CalligraphicNibSettings;
  commitEditedGraph: (nextGraph: EditableGlyphGraph, immediate?: boolean) => void;
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
}

export function useOutlineCurveTools({
  glyph,
  editableGraph,
  selectedNodeIds,
  showCurvatureComb,
  calligraphySettings,
  commitEditedGraph,
  setSelectedNodeIds,
  setSelectedHandle,
  setShowNodes,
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
