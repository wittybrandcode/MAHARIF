import type { Dispatch, SetStateAction } from 'react';
import {
  serializeGraphToGlyphAssetUpdate,
  type EditableGlyphGraph,
} from '../../../../domain/nodeToolEngine';
import type { PenDraftPoint } from '../../../../domain/proVectorTools';
import type { FontProject, GlyphDefinition } from '../../../../domain/types';
import type { WorkspaceSnapshot } from '../../../../domain/workspaceEngine';
import type { ActiveTool, InspectorTab } from '../../workspaceTypes';

export interface UseWorkspaceKeyboardShortcutsParams {
  project: FontProject;
  glyph: GlyphDefinition | null;
  activeTool: ActiveTool;
  setActiveTool: Dispatch<SetStateAction<ActiveTool>>;
  setSpacePressed: Dispatch<SetStateAction<boolean>>;
  inspectorTab: InspectorTab;
  setInspectorTab: Dispatch<SetStateAction<InspectorTab>>;
  selectedAnchorId: string | null;
  setSelectedAnchorId: Dispatch<SetStateAction<string | null>>;
  selectedNodeIds: string[];
  setSelectedNodeIds: Dispatch<SetStateAction<string[]>>;
  selectedHandle: { nodeId: string; which: 'in' | 'out' } | null;
  setSelectedHandle: Dispatch<SetStateAction<{ nodeId: string; which: 'in' | 'out' } | null>>;
  penDraftPoints: PenDraftPoint[];
  setPenDraftPoints: Dispatch<SetStateAction<PenDraftPoint[]>>;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
  setShowDimensions: Dispatch<SetStateAction<boolean>>;
  setWireframeMode: Dispatch<SetStateAction<boolean>>;
  setShowCrosshair: Dispatch<SetStateAction<boolean>>;
  setShowCurvatureComb?: Dispatch<SetStateAction<boolean>>;
  setShowContextPreview: Dispatch<SetStateAction<boolean>>;
  setShowMarkCloud?: Dispatch<SetStateAction<boolean>>;
  measurementSegment?: { p1: { x: number; y: number }; p2: { x: number; y: number } } | null;
  setMeasurementSegment: Dispatch<
    SetStateAction<{ p1: { x: number; y: number }; p2: { x: number; y: number } } | null>
  >;
  onDeletePinnedRuler?: (rulerId: string) => void;
  onClearDrag: () => void;
  onClearContextMenu: () => void;
  onCancelSimplify?: () => void;
  onCancelExpandStroke?: () => void;
  handleCommitCalligraphyDraft?: (expand?: boolean) => void;
  handleUndo: () => void;
  handleRedo: () => void;
  handleZoomByFactor: (factor: number) => void;
  handleFitGlyph: () => void;
  handleZoomHundredPercent: () => void;
  toggleGrid: () => void;
  toggleMasterSnap: () => void;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onSelectGlyph: (glyphId: string) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  handleUnionContours?: () => void;
  penDrawMode?: 'contour' | 'live_spine';
  onCommitPenAsLiveSpine?: (closed?: boolean) => void;
  onCommitCalligraphyAsLiveSpine?: () => void;
  selectedWidthStopId?: string | null;
  onDeleteSelectedWidthStop?: () => void;
  selectedSpineNode?: { spineId: string; nodeId: string } | null;
  onDeleteSelectedSpineNode?: () => void;
  onToggleSelectedSpineNodeType?: () => void;
  selectedObjectIds?: string[];
  setSelectedObjectIds?: Dispatch<SetStateAction<string[]>>;
  onSelectAllObjects?: () => void;
  onDuplicateSelectedObjects?: () => void;
  onCutSelectedObjects?: () => void;
  onCopySelectedObjects?: () => void;
  onPasteClipboardObjects?: () => void;
  onPasteClipboardObjectsInPlace?: () => void;
  onDeleteSelectedObjects?: () => void;
  onNudgeSelectedObjects?: (dx: number, dy: number) => void;
}

export interface WorkspaceKeyboardEventLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: EventTarget | null;
  preventDefault: () => void;
}

export interface WorkspaceKeyHandlerContext extends UseWorkspaceKeyboardShortcutsParams {
  setAltPressed: Dispatch<SetStateAction<boolean>>;
  setShiftPressed: Dispatch<SetStateAction<boolean>>;
}

/** Single-key tool switching map (when no Ctrl/Cmd/Alt modifier is pressed). */
export const SIMPLE_TOOL_SHORTCUTS: Readonly<Record<string, ActiveTool>> = {
  v: 'select',
  h: 'pan',
  p: 'pen',
  q: 'calligraphy',
  r: 'shapes',
  k: 'knife',
};

/** Single-key relative zoom factors (when no Ctrl/Cmd/Alt modifier is pressed). */
export const ZOOM_SHORTCUT_FACTORS: Readonly<Record<string, number>> = {
  '=': 1.25,
  '+': 1.25,
  '-': 0.8,
};

export function buildSerializedGraphGlyphPatch(
  nextGraph: EditableGlyphGraph,
  glyph: GlyphDefinition,
  includeContourMetadata = false,
): Partial<GlyphDefinition> | null {
  if (!glyph.asset) return null;
  const update = serializeGraphToGlyphAssetUpdate(nextGraph, glyph);
  return {
    asset: {
      ...glyph.asset,
      normalizedPathData: update.normalizedPathData,
      boundsInFontUnits: update.boundsInFontUnits,
      cornerNodeKeys: update.cornerNodeKeys.length > 0 ? update.cornerNodeKeys : undefined,
      ...(includeContourMetadata ? { contourMetadata: update.contourMetadata } : {}),
    },
    metrics: update.metrics,
  };
}
