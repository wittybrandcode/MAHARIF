import type { Dispatch, SetStateAction } from 'react';
import {
  buildDrawnGlyphPatch,
  buildEditableGraphFromGlyph,
  getSegmentEndpointNodeIds,
  selectNodesInMarquee,
  type EditableGlyphGraph,
} from '../../../domain/nodeToolEngine';
import {
  appendContourToGraph,
  buildShapeContour,
  sliceGraphWithLine,
} from '../../../domain/proVectorTools';
import type { FontProject, GlyphDefinition, Guide } from '../../../domain/types';
import type { WorkspaceSnapshot } from '../../../domain/workspaceEngine';
import { getActiveUiLocale } from '../../../i18n/uiLocale';
import type { DragInteraction, TransientGlyphOverlay } from '../workspaceTypes';

export interface DragCommitContext {
  dragState: DragInteraction;
  overlay: TransientGlyphOverlay | null;
  pendingProjectGuides: Guide[] | null;
  rawGlyph: GlyphDefinition | null;
  glyph: GlyphDefinition | null;
  project: FontProject;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onUpdateUserGuides: (guides: Guide[]) => void;
  setSelectedGuideId: Dispatch<SetStateAction<string | null>>;
  setMeasurementSegment: Dispatch<
    SetStateAction<{ p1: { x: number; y: number }; p2: { x: number; y: number } } | null>
  >;
  onAddPinnedRuler?: (p1: { x: number; y: number }, p2: { x: number; y: number }) => void;
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
}

export function commitDragMouseUp(ctx: DragCommitContext): void {
  const {
    dragState,
    overlay,
    pendingProjectGuides,
    rawGlyph,
    glyph,
    project,
    recordHistoryPoint,
    onUpdateGlyph,
    onUpdateUserGuides,
    setSelectedGuideId,
    setMeasurementSegment,
    onAddPinnedRuler,
    setSelectedNodeIds,
    setSelectedHandle,
  } = ctx;

  if (
    rawGlyph &&
    (dragState.kind === 'move_outline' ||
      dragState.kind === 'scale_outline' ||
      dragState.kind === 'move_advance_width' ||
      dragState.kind === 'move_lsb')
  ) {
    if (overlay?.metrics) {
      recordHistoryPoint(dragState.initialSnapshot);
      onUpdateGlyph(rawGlyph.id, { metrics: overlay.metrics }, true);
    }
  } else if (rawGlyph && dragState.kind === 'move_component') {
    if (overlay?.components) {
      recordHistoryPoint(dragState.initialSnapshot);
      onUpdateGlyph(
        rawGlyph.id,
        {
          components: overlay.components,
          metrics: overlay.metrics ?? rawGlyph.metrics,
        },
        true,
      );
    }
  } else if (rawGlyph && dragState.kind === 'move_tracing_image') {
    if (overlay?.backgroundLayer) {
      recordHistoryPoint(dragState.initialSnapshot);
      onUpdateGlyph(rawGlyph.id, { backgroundLayer: overlay.backgroundLayer }, true);
    }
  } else if (rawGlyph && dragState.kind === 'move_anchor') {
    if (overlay?.anchors) {
      recordHistoryPoint(dragState.initialSnapshot);
      onUpdateGlyph(rawGlyph.id, { anchors: overlay.anchors }, true);
    }
  } else if (rawGlyph && dragState.kind === 'move_guide') {
    if (dragState.scope === 'project' && pendingProjectGuides) {
      recordHistoryPoint(dragState.initialSnapshot);
      onUpdateUserGuides(pendingProjectGuides);
    } else if (dragState.scope === 'glyph' && overlay?.guides) {
      recordHistoryPoint(dragState.initialSnapshot);
      onUpdateGlyph(rawGlyph.id, { guides: overlay.guides }, true);
    }
  } else if (
    rawGlyph?.asset &&
    (dragState.kind === 'move_nodes' ||
      dragState.kind === 'move_handle' ||
      dragState.kind === 'drag_segment')
  ) {
    if (overlay?.normalizedPathData) {
      recordHistoryPoint(dragState.initialSnapshot);
      onUpdateGlyph(
        rawGlyph.id,
        {
          asset: {
            ...rawGlyph.asset,
            normalizedPathData: overlay.normalizedPathData,
            boundsInFontUnits: overlay.boundsInFontUnits ?? rawGlyph.asset.boundsInFontUnits,
            cornerNodeKeys:
              overlay.cornerNodeKeys !== undefined
                ? overlay.cornerNodeKeys.length > 0
                  ? overlay.cornerNodeKeys
                  : undefined
                : rawGlyph.asset.cornerNodeKeys,
            contourMetadata:
              overlay.contourMetadata !== undefined
                ? overlay.contourMetadata
                : rawGlyph.asset.contourMetadata,
          },
          metrics: overlay.metrics ?? rawGlyph.metrics,
        },
        true,
      );
      if (dragState.kind === 'move_handle') {
        setSelectedNodeIds([dragState.nodeId]);
        setSelectedHandle({ nodeId: dragState.nodeId, which: dragState.which });
      }
    } else if (
      dragState.kind === 'move_nodes' &&
      !dragState.hasMoved &&
      dragState.collapseOnClick
    ) {
      setSelectedNodeIds([dragState.primaryNodeId]);
      setSelectedHandle(null);
    } else if (dragState.kind === 'drag_segment' && !dragState.hasMoved) {
      const endpoints = getSegmentEndpointNodeIds(
        dragState.initialGraph,
        dragState.contourId,
        dragState.segmentIndex,
      );
      if (endpoints) {
        if (dragState.additive) {
          setSelectedNodeIds((prev) => Array.from(new Set([...prev, ...endpoints])));
        } else {
          setSelectedNodeIds(endpoints);
        }
        setSelectedHandle(null);
      }
    }
  } else if (dragState.kind === 'drag_new_guide' && dragState.insideCanvas) {
    recordHistoryPoint(dragState.initialSnapshot);
    const newGuide: Guide = {
      id: `guide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orientation: dragState.orientation,
      position: dragState.currentPosition,
      label: getActiveUiLocale() === 'ar' ? 'دليل' : 'Guide',
      locked: false,
      visible: true,
      scope: 'project',
    };
    onUpdateUserGuides([...project.userGuides, newGuide]);
    setSelectedGuideId(newGuide.id);
  } else if (dragState.kind === 'measure_caliper') {
    const dist = Math.hypot(dragState.p2.x - dragState.p1.x, dragState.p2.y - dragState.p1.y);
    if (dist > 2) {
      if (onAddPinnedRuler) {
        onAddPinnedRuler(dragState.p1, dragState.p2);
        setMeasurementSegment(null);
      } else {
        setMeasurementSegment({ p1: dragState.p1, p2: dragState.p2 });
      }
    } else {
      setMeasurementSegment(null);
    }
  } else if (dragState.kind === 'draw_shape' && glyph) {
    const dx = Math.abs(dragState.currentFontX - dragState.startFontX);
    const dy = Math.abs(dragState.currentFontY - dragState.startFontY);
    if (dx >= 3 || dy >= 3) {
      const baseGraph: EditableGlyphGraph = glyph.asset
        ? buildEditableGraphFromGlyph(glyph)
        : { contours: [], pathEntryCount: 0 };
      const shapeContour = buildShapeContour({
        kind: dragState.shapeKind,
        x1: dragState.startFontX,
        y1: dragState.startFontY,
        x2: dragState.currentFontX,
        y2: dragState.currentFontY,
        constrainSquare: dragState.constrainSquare,
        graph: baseGraph,
      });
      const nextGraph = appendContourToGraph(baseGraph, shapeContour);
      recordHistoryPoint();
      onUpdateGlyph(glyph.id, buildDrawnGlyphPatch(nextGraph, glyph), true);
      setSelectedNodeIds(shapeContour.nodes.map((n) => n.id));
    }
  } else if (dragState.kind === 'knife_cut' && glyph?.asset) {
    const baseGraph = buildEditableGraphFromGlyph(glyph);
    const res = sliceGraphWithLine(baseGraph, dragState.p1, dragState.p2);
    if (res.splitContourCount > 0) {
      recordHistoryPoint();
      onUpdateGlyph(glyph.id, buildDrawnGlyphPatch(res.graph, glyph), true);
      setSelectedNodeIds([]);
      setSelectedHandle(null);
    }
  } else if (dragState.kind === 'marquee_nodes' && glyph?.asset) {
    const spanX = Math.abs(dragState.currentFontX - dragState.startFontX);
    const spanY = Math.abs(dragState.currentFontY - dragState.startFontY);
    if (spanX > 3 || spanY > 3) {
      const graph = buildEditableGraphFromGlyph(glyph);
      const boxedIds = selectNodesInMarquee(
        graph,
        dragState.startFontX,
        dragState.startFontY,
        dragState.currentFontX,
        dragState.currentFontY,
      );
      if (dragState.additive) {
        setSelectedNodeIds((prev) => Array.from(new Set([...prev, ...boxedIds])));
      } else {
        setSelectedNodeIds(boxedIds);
      }
      setSelectedHandle(null);
    } else if (!dragState.additive) {
      setSelectedNodeIds([]);
      setSelectedHandle(null);
    }
  }
}
