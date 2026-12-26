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
  normalizeNibSettings,
  sliceGraphWithLine,
  type CalligraphicNibSettings,
} from '../../../domain/proVectorTools';
import type { FontProject, GlyphDefinition, Guide, LiveSpineStroke } from '../../../domain/types';
import { createLiveSpineFromFreehandSamples } from '../../../domain/vector/freehandSpineFitter';
import { syncGlyphAssetLiveSpines } from '../../../domain/vector/liveSpineSync';
import {
  makeSpineObjectId,
  scaleCanvasObjects,
  selectObjectsInMarquee,
  type CanvasSelectableObject,
} from '../../../domain/vector/canvasObjectSelection';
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
  canvasObjects?: CanvasSelectableObject[];
  fontLiveSpines?: LiveSpineStroke[];
  calligraphySettings?: CalligraphicNibSettings;
  setSelectedObjectIds?: Dispatch<SetStateAction<string[]>>;
  setSelectedSpineId?: Dispatch<SetStateAction<string | null>>;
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
    canvasObjects = [],
    fontLiveSpines = [],
    calligraphySettings,
    setSelectedObjectIds,
    setSelectedSpineId,
  } = ctx;

  if (
    rawGlyph &&
    (dragState.kind === 'move_outline' ||
      dragState.kind === 'scale_outline' ||
      dragState.kind === 'move_advance_width' ||
      dragState.kind === 'move_lsb' ||
      dragState.kind === 'move_rsb')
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
      const fullGraph = buildEditableGraphFromGlyph(glyph);
      const manualGraph: EditableGlyphGraph = {
        contours: fullGraph.contours.filter((c) => !c.layerMeta?.sourceSpineId),
        pathEntryCount: fullGraph.pathEntryCount,
      };
      const boxedIds = selectNodesInMarquee(
        manualGraph,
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
  } else if (
    rawGlyph &&
    (dragState.kind === 'drag_spine_width' ||
      dragState.kind === 'drag_spine_stop_slide' ||
      dragState.kind === 'drag_spine_node' ||
      dragState.kind === 'drag_spine_handle' ||
      dragState.kind === 'drag_spine_terminal')
  ) {
    if (overlay?.fontLiveSpines) {
      recordHistoryPoint(dragState.initialSnapshot);
      const patch = syncGlyphAssetLiveSpines(rawGlyph, overlay.fontLiveSpines);
      onUpdateGlyph(rawGlyph.id, patch, true);
    }
  } else if (rawGlyph && dragState.kind === 'freehand_qalam' && calligraphySettings) {
    const samples = dragState.samples;
    if (samples.length >= 2) {
      let pathLen = 0;
      for (let i = 1; i < samples.length; i += 1) {
        pathLen += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
      }
      if (pathLen >= 4) {
        const norm = normalizeNibSettings(calligraphySettings);
        const newSpine = createLiveSpineFromFreehandSamples(samples, {
          width: norm.width,
          angleDeg: norm.angleDeg,
          contrast: norm.contrast,
          smoothness: norm.smoothness,
          startCap: norm.startCap,
          endCap: norm.endCap,
          startCapConfig: norm.startCapConfig,
          endCapConfig: norm.endCapConfig,
          velocityTaper: norm.velocityTaper,
          name: `Qalam ${fontLiveSpines.length + 1}`,
        });
        if (newSpine) {
          const nextSpines = [...fontLiveSpines, newSpine];
          recordHistoryPoint(dragState.initialSnapshot);
          const patch = syncGlyphAssetLiveSpines(rawGlyph, nextSpines);
          onUpdateGlyph(rawGlyph.id, patch, true);
          if (setSelectedSpineId) {
            setSelectedSpineId(newSpine.id);
          }
          if (setSelectedObjectIds) {
            setSelectedObjectIds([makeSpineObjectId(newSpine.id)]);
          }
        }
      }
    }
  } else if (rawGlyph && dragState.kind === 'move_objects') {
    if (dragState.hasMoved && overlay?.objectMutationPatch) {
      recordHistoryPoint(dragState.initialSnapshot);
      onUpdateGlyph(rawGlyph.id, overlay.objectMutationPatch, true);
      if (overlay.pendingSelectedObjectIds && setSelectedObjectIds) {
        setSelectedObjectIds(overlay.pendingSelectedObjectIds);
        const firstSpineObj = overlay.pendingSelectedObjectIds.find((id) => id.startsWith('spine:'));
        if (firstSpineObj && setSelectedSpineId) {
          setSelectedSpineId(firstSpineObj.slice('spine:'.length));
        }
      }
    } else if (!dragState.hasMoved && dragState.collapseOnClick && setSelectedObjectIds) {
      setSelectedObjectIds([dragState.clickedObjectId]);
      if (dragState.clickedObjectId.startsWith('spine:') && setSelectedSpineId) {
        setSelectedSpineId(dragState.clickedObjectId.slice('spine:'.length));
      }
    }
  } else if (rawGlyph && dragState.kind === 'scale_objects') {
    if (dragState.hasMoved) {
      const hasLiveSpine = dragState.selectedObjectIds.some((id) => id.startsWith('spine:'));
      const finalPatch = hasLiveSpine
        ? scaleCanvasObjects({
            rawGlyph,
            baseGraph: dragState.initialGraph,
            baseSpines: dragState.initialSpines,
            selectedObjectIds: new Set(dragState.selectedObjectIds),
            handle: dragState.handle,
            initialBounds: dragState.initialBounds,
            pointerFontX: dragState.lastPointerFontX,
            pointerFontY: dragState.lastPointerFontY,
            aspectLocked: dragState.lastAspectLocked,
            resyncLiveSpines: true,
          })
        : null;
      const patchToCommit = finalPatch?.patch ?? overlay?.objectMutationPatch;
      if (patchToCommit) {
        recordHistoryPoint(dragState.initialSnapshot);
        onUpdateGlyph(rawGlyph.id, patchToCommit, true);
        const nextIds = finalPatch?.resultObjectIds ?? overlay?.pendingSelectedObjectIds;
        if (nextIds && setSelectedObjectIds) {
          setSelectedObjectIds(nextIds);
        }
      }
    }
  } else if (dragState.kind === 'marquee_objects' && setSelectedObjectIds) {
    const spanX = Math.abs(dragState.currentFontX - dragState.startFontX);
    const spanY = Math.abs(dragState.currentFontY - dragState.startFontY);
    if (spanX > 3 || spanY > 3) {
      const boxedIds = selectObjectsInMarquee(
        canvasObjects,
        dragState.startFontX,
        dragState.startFontY,
        dragState.currentFontX,
        dragState.currentFontY,
      );
      if (dragState.additive) {
        setSelectedObjectIds((prev) => Array.from(new Set([...prev, ...boxedIds])));
      } else {
        setSelectedObjectIds(boxedIds);
      }
      const firstSpine = boxedIds.find((id) => id.startsWith('spine:'));
      if (firstSpine && setSelectedSpineId) {
        setSelectedSpineId(firstSpine.slice('spine:'.length));
      }
    } else if (!dragState.additive) {
      setSelectedObjectIds([]);
    }
  }
}
