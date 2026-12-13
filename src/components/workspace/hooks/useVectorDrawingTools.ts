import { useState, type Dispatch, type SetStateAction } from 'react';
import {
  buildEditableGraphFromGlyph,
  type EditableGlyphGraph,
} from '../../../domain/nodeToolEngine';
import {
  appendContourToGraph,
  createContourFromPenPoints,
  expandPenDraftToContours,
  type CalligraphicNibSettings,
  type CalligraphicPresetId,
  type PenDraftPoint,
  type ShapePrimitiveKind,
} from '../../../domain/proVectorTools';
import type { GlyphDefinition } from '../../../domain/types';
import type { ActiveTool } from '../workspaceTypes';

interface UseVectorDrawingToolsParams {
  glyph: GlyphDefinition | null;
  effectiveTool: ActiveTool;
  calligraphySettings: CalligraphicNibSettings;
  setCalligraphySettings: (patch: Partial<CalligraphicNibSettings>) => void;
  applyCalligraphyPreset: (presetId: CalligraphicPresetId) => void;
  commitEditedGraph: (nextGraph: EditableGlyphGraph, immediate?: boolean) => void;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
}

export function useVectorDrawingTools({
  glyph,
  effectiveTool,
  calligraphySettings,
  setCalligraphySettings,
  applyCalligraphyPreset,
  commitEditedGraph,
  setShowNodes,
}: UseVectorDrawingToolsParams) {
  const [shapePrimitiveKind, setShapePrimitiveKind] = useState<ShapePrimitiveKind>('diamond');
  const [penDraftPoints, setPenDraftPoints] = useState<PenDraftPoint[]>([]);

  const handleCommitPenDraft = (closed = true) => {
    if (!glyph || penDraftPoints.length < (closed ? 3 : 2)) return;
    const baseGraph: EditableGlyphGraph = glyph.asset
      ? buildEditableGraphFromGlyph(glyph)
      : { contours: [], pathEntryCount: 0 };
    const contour = createContourFromPenPoints(penDraftPoints, closed, baseGraph);
    if (!contour) return;
    commitEditedGraph(appendContourToGraph(baseGraph, contour), true);
    setPenDraftPoints([]);
    setShowNodes(true);
  };

  const handleCommitCalligraphyDraft = (expand = true) => {
    if (!glyph || penDraftPoints.length < 2) return;
    const baseGraph: EditableGlyphGraph = glyph.asset
      ? buildEditableGraphFromGlyph(glyph)
      : { contours: [], pathEntryCount: 0 };

    if (!expand) {
      const openContour = createContourFromPenPoints(penDraftPoints, false, baseGraph);
      if (!openContour) return;
      commitEditedGraph(appendContourToGraph(baseGraph, openContour), true);
      setPenDraftPoints([]);
      setShowNodes(true);
      return;
    }

    const expandedContours = expandPenDraftToContours(
      penDraftPoints,
      calligraphySettings,
      baseGraph,
      false,
    );
    if (expandedContours.length === 0) return;
    let nextGraph = baseGraph;
    for (const c of expandedContours) {
      nextGraph = appendContourToGraph(nextGraph, c);
    }
    commitEditedGraph(nextGraph, true);
    setPenDraftPoints([]);
    setShowNodes(true);
  };

  const handlePopPenPoint = () => {
    setPenDraftPoints((prev) => prev.slice(0, -1));
  };

  const handleCancelPenDraft = () => {
    setPenDraftPoints([]);
  };

  const handleCanvasDoubleClick = () => {
    if (!glyph) return;
    if (effectiveTool === 'calligraphy' && penDraftPoints.length >= 2) {
      let pts = penDraftPoints;
      if (pts.length >= 3) {
        const last = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        if (Math.hypot(last.x - prev.x, last.y - prev.y) < 3) {
          pts = pts.slice(0, -1);
        }
      }
      if (pts.length < 2) return;
      const baseGraph: EditableGlyphGraph = glyph.asset
        ? buildEditableGraphFromGlyph(glyph)
        : { contours: [], pathEntryCount: 0 };
      const expandedContours = expandPenDraftToContours(
        pts,
        calligraphySettings,
        baseGraph,
        false,
      );
      if (expandedContours.length > 0) {
        let nextGraph = baseGraph;
        for (const c of expandedContours) {
          nextGraph = appendContourToGraph(nextGraph, c);
        }
        commitEditedGraph(nextGraph, true);
        setPenDraftPoints([]);
        setShowNodes(true);
      }
      return;
    }

    if (effectiveTool === 'pen' && penDraftPoints.length >= 3) {
      let pts = penDraftPoints;
      if (pts.length >= 4) {
        const last = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        if (Math.hypot(last.x - prev.x, last.y - prev.y) < 3) {
          pts = pts.slice(0, -1);
        }
      }
      const baseGraph: EditableGlyphGraph = glyph.asset
        ? buildEditableGraphFromGlyph(glyph)
        : { contours: [], pathEntryCount: 0 };
      const contour = createContourFromPenPoints(pts, true, baseGraph);
      if (contour) {
        commitEditedGraph(appendContourToGraph(baseGraph, contour), true);
        setPenDraftPoints([]);
        setShowNodes(true);
      }
    }
  };

  return {
    shapePrimitiveKind,
    setShapePrimitiveKind,
    penDraftPoints,
    setPenDraftPoints,
    calligraphySettings,
    setCalligraphySettings,
    applyCalligraphyPreset,
    handleCommitPenDraft,
    handleCommitCalligraphyDraft,
    handlePopPenPoint,
    handleCancelPenDraft,
    handleCanvasDoubleClick,
  };
}
