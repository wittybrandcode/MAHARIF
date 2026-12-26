import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CALLIGRAPHIC_NIB_PRESETS,
  DEFAULT_CALLIGRAPHIC_NIB,
  normalizeNibSettings,
  type CalligraphicNibSettings,
  type CalligraphicPresetId,
} from '../../../domain/proVectorTools';
import type { GlyphDefinition } from '../../../domain/types';
import { getCurrentStudioPreferences } from '../../../state/StudioPreferencesContext';
import type { ActiveTool, InspectorTab } from '../workspaceTypes';

export function useWorkspaceToolAndViewState(rawGlyph: GlyphDefinition | null) {
  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [spacePressed, setSpacePressed] = useState(false);
  const effectiveTool: ActiveTool = spacePressed ? 'pan' : activeTool;
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('transform');
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(
    rawGlyph?.components?.[0]?.id ?? null,
  );
  const [showReferenceGhost, setShowReferenceGhost] = useState(true);
  const [showNodes, setShowNodes] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [showCurvatureComb, setShowCurvatureComb] = useState(false);
  const [showContextPreview, setShowContextPreview] = useState(
    () => getCurrentStudioPreferences().canvas.defaultShowContextualNeighbors,
  );
  const [showMarkCloud, setShowMarkCloud] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [calligraphySettings, setCalligraphySettingsState] = useState<CalligraphicNibSettings>(
    DEFAULT_CALLIGRAPHIC_NIB,
  );

  const setCalligraphySettings = useCallback((patch: Partial<CalligraphicNibSettings>) => {
    setCalligraphySettingsState((prev) => normalizeNibSettings({ ...prev, ...patch }));
  }, []);

  const applyCalligraphyPreset = useCallback((presetId: CalligraphicPresetId) => {
    const found = CALLIGRAPHIC_NIB_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setCalligraphySettingsState({ ...found.settings });
    }
  }, []);

  const prevActiveToolRef = useRef<ActiveTool>(activeTool);
  useEffect(() => {
    if (prevActiveToolRef.current !== activeTool) {
      prevActiveToolRef.current = activeTool;
      if (activeTool === 'anchor') {
        setInspectorTab('anchors');
      } else if (activeTool === 'nodes' || activeTool === 'width') {
        setInspectorTab((prev) => (prev === 'layers' ? 'layers' : 'transform'));
      }
    }
  }, [activeTool]);

  const [selectedSpineId, setSelectedSpineId] = useState<string | null>(
    rawGlyph?.asset?.liveSpines?.[0]?.id ?? null,
  );
  const [selectedWidthStopId, setSelectedWidthStopId] = useState<string | null>(
    rawGlyph?.asset?.liveSpines?.[0]?.widthStops?.[0]?.id ?? null,
  );
  const [selectedSpineNode, setSelectedSpineNode] = useState<{
    spineId: string;
    nodeId: string;
  } | null>(null);
  const [selectedObjectIds, setSelectedObjectIds] = useState<string[]>([]);
  const [hoveredObjectId, setHoveredObjectId] = useState<string | null>(null);
  const [penDrawMode, setPenDrawMode] = useState<'contour' | 'live_spine'>('contour');
  const [penSpineBaseWidth, setPenSpineBaseWidth] = useState<number>(72);
  const [continuingSpineId, setContinuingSpineId] = useState<string | null>(null);
  const [stopPopover, setStopPopover] = useState<{
    spineId: string;
    stopId: string;
    screenX: number;
    screenY: number;
  } | null>(null);

  const handleSelectTool = useCallback((tool: ActiveTool) => {
    setActiveTool(tool);
    if (tool === 'width') {
      setInspectorTab('transform');
    } else if (tool === 'anchor') {
      setInspectorTab('anchors');
    }
  }, []);

  const resetSelectionForGlyphSwitch = useCallback((nextRawGlyph: GlyphDefinition) => {
    setConfirmRemove(false);
    setSelectedComponentId(nextRawGlyph.components?.[0]?.id ?? null);
    setSelectedSpineId(nextRawGlyph.asset?.liveSpines?.[0]?.id ?? null);
    setSelectedWidthStopId(nextRawGlyph.asset?.liveSpines?.[0]?.widthStops?.[0]?.id ?? null);
    setSelectedSpineNode(null);
    setSelectedObjectIds([]);
    setHoveredObjectId(null);
    setContinuingSpineId(null);
    setStopPopover(null);
  }, []);

  return {
    activeTool,
    setActiveTool,
    spacePressed,
    setSpacePressed,
    effectiveTool,
    inspectorTab,
    setInspectorTab,
    selectedComponentId,
    setSelectedComponentId,
    showReferenceGhost,
    setShowReferenceGhost,
    showNodes,
    setShowNodes,
    showDimensions,
    setShowDimensions,
    wireframeMode,
    setWireframeMode,
    showCrosshair,
    setShowCrosshair,
    showCurvatureComb,
    setShowCurvatureComb,
    showContextPreview,
    setShowContextPreview,
    showMarkCloud,
    setShowMarkCloud,
    confirmRemove,
    setConfirmRemove,
    calligraphySettings,
    setCalligraphySettings,
    applyCalligraphyPreset,
    selectedSpineId,
    setSelectedSpineId,
    selectedWidthStopId,
    setSelectedWidthStopId,
    selectedSpineNode,
    setSelectedSpineNode,
    selectedObjectIds,
    setSelectedObjectIds,
    hoveredObjectId,
    setHoveredObjectId,
    penDrawMode,
    setPenDrawMode,
    penSpineBaseWidth,
    setPenSpineBaseWidth,
    continuingSpineId,
    setContinuingSpineId,
    stopPopover,
    setStopPopover,
    handleSelectTool,
    resetSelectionForGlyphSwitch,
  };
}
