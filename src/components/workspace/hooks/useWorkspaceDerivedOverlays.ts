import { useMemo } from 'react';
import {
  computeLiveJoiningDiagnostics,
  computeMarkCloudOverlay,
} from '../../../domain/arabicSmartTools';
import type { EditableGlyphGraph } from '../../../domain/nodeToolEngine';
import { findLineGraphIntersections, type PenDraftPoint } from '../../../domain/proVectorTools';
import {
  computeStackedDiacriticPreview,
  resolveAutoDragDiacriticPreset,
  type StackedDiacriticPresetId,
} from '../../../domain/stackedDiacriticPreview';
import type { FontProject, GlyphDefinition, Guide } from '../../../domain/types';
import { computeCaliperMeasurement, type WorkspaceViewport } from '../../../domain/workspaceEngine';
import type { ActiveTool, DragInteraction } from '../workspaceTypes';
import { getTrackedAxisFontValues } from './useWorkspaceViewport';

interface UseWorkspaceDerivedOverlaysParams {
  project: FontProject;
  glyph: GlyphDefinition | null;
  effectiveTool: ActiveTool;
  dragState: DragInteraction | null;
  editableGraph: EditableGlyphGraph | null;
  penDraftPoints: PenDraftPoint[];
  pointerFontPos: { x: number; y: number } | null;
  viewport: WorkspaceViewport;
  allGuides: Guide[];
  measurementSegment: { p1: { x: number; y: number }; p2: { x: number; y: number } } | null;
  showMarkCloud: boolean;
  stackedDiacriticPresetId: StackedDiacriticPresetId;
  showContextPreview: boolean;
  contextualNeighbors: {
    rightNeighbor: GlyphDefinition | null;
    leftNeighbor: GlyphDefinition | null;
  };
}

export function useWorkspaceDerivedOverlays({
  project,
  glyph,
  effectiveTool,
  dragState,
  editableGraph,
  penDraftPoints,
  pointerFontPos,
  viewport,
  allGuides,
  measurementSegment,
  showMarkCloud,
  stackedDiacriticPresetId,
  showContextPreview,
  contextualNeighbors,
}: UseWorkspaceDerivedOverlaysParams) {
  const knifePreviewIntersections = useMemo(() => {
    if (!dragState || dragState.kind !== 'knife_cut' || !editableGraph) {
      return [];
    }
    return findLineGraphIntersections(editableGraph, dragState.p1, dragState.p2);
  }, [dragState, editableGraph]);

  const penHoveredStartPoint = useMemo(() => {
    if (effectiveTool !== 'pen' || penDraftPoints.length < 3 || !pointerFontPos) {
      return false;
    }
    const first = penDraftPoints[0];
    const distPx =
      Math.hypot(pointerFontPos.x - first.x, pointerFontPos.y - first.y) * viewport.pixelsPerUnit;
    return distPx <= 12;
  }, [effectiveTool, penDraftPoints, pointerFontPos, viewport.pixelsPerUnit]);

  const measurementCaliper = measurementSegment
    ? computeCaliperMeasurement(measurementSegment.p1, measurementSegment.p2)
    : null;
  // Active caliper renders only during live Measure drag; persisted rulers come from glyph.pinnedRulers
  const activeCaliperRaw =
    dragState?.kind === 'measure_caliper' ? { p1: dragState.p1, p2: dragState.p2 } : null;
  const activeCaliper = activeCaliperRaw
    ? computeCaliperMeasurement(activeCaliperRaw.p1, activeCaliperRaw.p2)
    : null;

  const { trackedFontX, trackedFontY } = getTrackedAxisFontValues(
    dragState,
    allGuides,
    glyph,
    pointerFontPos,
  );

  const markCloudOverlay = useMemo(() => {
    if (!glyph || !showMarkCloud) return null;
    return computeMarkCloudOverlay(glyph, project);
  }, [glyph, project, showMarkCloud]);

  const draggedAnchor =
    dragState?.kind === 'move_anchor' && glyph
      ? glyph.anchors.find((a) => a.id === dragState.anchorId) ?? null
      : null;

  const isAutoDragStackedPreview = Boolean(
    draggedAnchor &&
      stackedDiacriticPresetId === 'off' &&
      (draggedAnchor.anchorClass === 'top' ||
        draggedAnchor.anchorClass === 'bottom' ||
        draggedAnchor.anchorClass === 'mark_top' ||
        draggedAnchor.anchorClass === 'mark_bottom'),
  );

  const effectiveStackedPreset: StackedDiacriticPresetId = isAutoDragStackedPreview
    ? resolveAutoDragDiacriticPreset(draggedAnchor?.anchorClass)
    : stackedDiacriticPresetId;

  const stackedDiacriticPreview = useMemo(() => {
    if (!glyph || effectiveStackedPreset === 'off') return null;
    return computeStackedDiacriticPreview(glyph, project, effectiveStackedPreset);
  }, [effectiveStackedPreset, glyph, project]);

  const joiningDiagnostics = useMemo(() => {
    if (!glyph || !showContextPreview) return null;
    return computeLiveJoiningDiagnostics(glyph, project, contextualNeighbors);
  }, [contextualNeighbors, glyph, project, showContextPreview]);

  return {
    knifePreviewIntersections,
    penHoveredStartPoint,
    measurementCaliper,
    activeCaliper,
    trackedFontX,
    trackedFontY,
    markCloudOverlay,
    stackedDiacriticPreview,
    isAutoDragStackedPreview,
    joiningDiagnostics,
  };
}
