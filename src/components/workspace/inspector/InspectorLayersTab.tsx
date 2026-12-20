import { useEffect, useState } from 'react';
import type { EditableGlyphGraph } from '../../../domain/nodeToolEngine';
import type {
  Anchor,
  ContourLayerMeta,
  FontProject,
  GlyphComponentRef,
  GlyphDefinition,
  Guide,
  PinnedRuler,
  TracingImageConfig,
} from '../../../domain/types';
import type { CaliperMeasurement } from '../../../domain/workspaceEngine';
import { LayerAnchorsAndComponentsSection } from './layersTab/LayerAnchorsAndComponentsSection';
import { LayerBackgroundAndDisplaySection } from './layersTab/LayerBackgroundAndDisplaySection';
import { LayerContoursSection } from './layersTab/LayerContoursSection';
import { LayerGuidesAndRulersSection } from './layersTab/LayerGuidesAndRulersSection';

export interface InspectorLayersTabProps {
  project: FontProject;
  glyph: GlyphDefinition;
  editableGraph: EditableGlyphGraph | null;
  selectedNodeIds: string[];
  selectedComponentId: string | null;
  selectedAnchorId: string | null;
  allGuides: Guide[];
  pinnedRulers?: PinnedRuler[];
  measurementCaliper: CaliperMeasurement | null;
  caliperVisible: boolean;
  showGrid: boolean;
  showDimensions: boolean;
  showReferenceGhost: boolean;
  showContextPreview: boolean;
  showMarkCloud?: boolean;
  onSelectContourNodes: (contourId: string, additive: boolean) => void;
  onUpdateContourMeta: (
    contourId: string,
    patch: Partial<Pick<ContourLayerMeta, 'name' | 'visible' | 'locked' | 'exportable'>>,
  ) => void;
  onSoloContour: (contourId: string) => void;
  onBatchContourLayers: (
    patch: Partial<Pick<ContourLayerMeta, 'visible' | 'locked' | 'exportable'>>,
  ) => void;
  onReorderContour: (contourId: string, direction: -1 | 1) => void;
  onMoveContourToIndex?: (sourceContourId: string, targetIndex: number) => void;
  onGroupContours?: (contourIds: string[], groupName?: string) => void;
  onUngroupContours?: (groupId: string) => void;
  onReverseSingleContour: (contourId: string) => void;
  onDuplicateSingleContour: (contourId: string) => void;
  onDeleteSingleContour: (contourId: string) => void;
  onCopyForegroundToBackground: () => void;
  onSwapForegroundAndBackground: () => void;
  onClearBackgroundLayer: () => void;
  onToggleBackgroundVisible: () => void;
  onSetBackgroundOpacity: (opacity: number) => void;
  onUploadTracingImage: (file: File) => Promise<void> | void;
  onUpdateTracingImage: (patch: Partial<TracingImageConfig>, immediate?: boolean) => void;
  onResetTracingImagePlacement: () => void;
  onClearTracingImage: () => void;
  onSelectComponentId: (id: string | null) => void;
  onSelectGlyph: (glyphId: string) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onRecordHistoryPoint: () => void;
  onSelectAnchorId: (id: string | null) => void;
  onUpdateGuide: (guide: Guide, patch: Partial<Guide>) => void;
  onDeleteGuide: (guide: Guide) => void;
  onToggleCaliperVisible: () => void;
  onClearCaliper: () => void;
  onTogglePinnedRulerVisible?: (rulerId: string) => void;
  onDeletePinnedRuler?: (rulerId: string) => void;
  onClearAllPinnedRulers?: () => void;
  onConvertRulerToGuide?: (
    ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
    mode?: 'auto' | 'horizontal' | 'vertical' | 'angled',
    scope?: 'project' | 'glyph',
  ) => void;
  onToggleGrid: () => void;
  onToggleDimensions: () => void;
  onToggleReferenceGhost: () => void;
  onToggleContextPreview: () => void;
  onToggleMarkCloud?: () => void;
}

export function InspectorLayersTab(props: InspectorLayersTabProps) {
  const {
    project,
    glyph,
    editableGraph,
    selectedNodeIds,
    selectedComponentId,
    selectedAnchorId,
    allGuides,
    pinnedRulers = [],
    measurementCaliper,
    caliperVisible,
    showGrid,
    showDimensions,
    showReferenceGhost,
    showContextPreview,
    showMarkCloud = false,
    onUpdateGlyph,
    onRecordHistoryPoint,
    onSelectAnchorId,
  } = props;

  const contours = editableGraph?.contours ?? [];
  const components = glyph.components ?? [];
  const anchors = glyph.anchors;
  const bg = glyph.backgroundLayer;
  const hasAnyBg = Boolean((bg && bg.pathData.length > 0) || bg?.tracingImage);
  const activeRulersCount = pinnedRulers.length > 0 ? pinnedRulers.length : measurementCaliper ? 1 : 0;
  const guidesAndRulersCount = allGuides.length + activeRulersCount;

  const [openContours, setOpenContours] = useState(true);
  const [openGuides, setOpenGuides] = useState(() => guidesAndRulersCount > 0);
  const [openAnchors, setOpenAnchors] = useState(() => anchors.length > 0);
  const [openComponents, setOpenComponents] = useState(() => components.length > 0);
  const [openBackground, setOpenBackground] = useState(() => hasAnyBg);
  const [openHelpers, setOpenHelpers] = useState(false);

  useEffect(() => {
    if (guidesAndRulersCount > 0) setOpenGuides(true);
  }, [guidesAndRulersCount]);

  useEffect(() => {
    if (hasAnyBg) setOpenBackground(true);
  }, [hasAnyBg]);

  const updateComponent = (compId: string, patch: Partial<GlyphComponentRef>) => {
    onRecordHistoryPoint();
    onUpdateGlyph(
      glyph.id,
      { components: components.map((c) => (c.id === compId ? { ...c, ...patch } : c)) },
      true,
    );
  };

  const updateAnchor = (anchorId: string, patch: Partial<Anchor>) => {
    onRecordHistoryPoint();
    onUpdateGlyph(
      glyph.id,
      { anchors: anchors.map((a) => (a.id === anchorId ? { ...a, ...patch } : a)) },
      true,
    );
  };

  const deleteAnchor = (anchorId: string) => {
    onRecordHistoryPoint();
    const remaining = anchors.filter((a) => a.id !== anchorId);
    onUpdateGlyph(glyph.id, { anchors: remaining }, true);
    if (selectedAnchorId === anchorId) {
      onSelectAnchorId(remaining[0]?.id ?? null);
    }
  };

  const toggleAllAnchorsVisible = () => {
    if (anchors.length === 0) return;
    onRecordHistoryPoint();
    const nextVis = !anchors.every((a) => a.visible !== false);
    onUpdateGlyph(glyph.id, { anchors: anchors.map((a) => ({ ...a, visible: nextVis })) }, true);
  };

  return (
    <div data-testid="workspace-layers-tab" className="space-y-2">
      <LayerContoursSection
        contours={contours}
        selectedNodeIds={selectedNodeIds}
        open={openContours}
        onToggleOpen={() => setOpenContours((prev) => !prev)}
        onSelectContourNodes={props.onSelectContourNodes}
        onUpdateContourMeta={props.onUpdateContourMeta}
        onSoloContour={props.onSoloContour}
        onBatchContourLayers={props.onBatchContourLayers}
        onReorderContour={props.onReorderContour}
        onMoveContourToIndex={props.onMoveContourToIndex}
        onGroupContours={props.onGroupContours}
        onUngroupContours={props.onUngroupContours}
        onReverseSingleContour={props.onReverseSingleContour}
        onDuplicateSingleContour={props.onDuplicateSingleContour}
        onDeleteSingleContour={props.onDeleteSingleContour}
      />

      <LayerGuidesAndRulersSection
        allGuides={allGuides}
        pinnedRulers={pinnedRulers}
        measurementCaliper={measurementCaliper}
        caliperVisible={caliperVisible}
        guidesAndRulersCount={guidesAndRulersCount}
        open={openGuides}
        onToggleOpen={() => setOpenGuides((prev) => !prev)}
        onUpdateGuide={props.onUpdateGuide}
        onDeleteGuide={props.onDeleteGuide}
        onToggleCaliperVisible={props.onToggleCaliperVisible}
        onClearCaliper={props.onClearCaliper}
        onTogglePinnedRulerVisible={props.onTogglePinnedRulerVisible}
        onDeletePinnedRuler={props.onDeletePinnedRuler}
        onClearAllPinnedRulers={props.onClearAllPinnedRulers}
        onConvertRulerToGuide={props.onConvertRulerToGuide}
      />

      <LayerAnchorsAndComponentsSection
        project={project}
        anchors={anchors}
        components={components}
        selectedAnchorId={selectedAnchorId}
        selectedComponentId={selectedComponentId}
        openAnchors={openAnchors}
        openComponents={openComponents}
        onToggleOpenAnchors={() => setOpenAnchors((prev) => !prev)}
        onToggleOpenComponents={() => setOpenComponents((prev) => !prev)}
        onSelectAnchorId={onSelectAnchorId}
        onUpdateAnchor={updateAnchor}
        onDeleteAnchor={deleteAnchor}
        onToggleAllAnchorsVisible={toggleAllAnchorsVisible}
        onSelectComponentId={props.onSelectComponentId}
        onUpdateComponent={updateComponent}
        onSelectGlyph={props.onSelectGlyph}
      />

      <LayerBackgroundAndDisplaySection
        glyph={glyph}
        openBackground={openBackground}
        openHelpers={openHelpers}
        showGrid={showGrid}
        showDimensions={showDimensions}
        showReferenceGhost={showReferenceGhost}
        showContextPreview={showContextPreview}
        showMarkCloud={showMarkCloud}
        onToggleOpenBackground={() => setOpenBackground((prev) => !prev)}
        onToggleOpenHelpers={() => setOpenHelpers((prev) => !prev)}
        onCopyForegroundToBackground={props.onCopyForegroundToBackground}
        onSwapForegroundAndBackground={props.onSwapForegroundAndBackground}
        onClearBackgroundLayer={props.onClearBackgroundLayer}
        onToggleBackgroundVisible={props.onToggleBackgroundVisible}
        onSetBackgroundOpacity={props.onSetBackgroundOpacity}
        onUploadTracingImage={props.onUploadTracingImage}
        onUpdateTracingImage={props.onUpdateTracingImage}
        onResetTracingImagePlacement={props.onResetTracingImagePlacement}
        onClearTracingImage={props.onClearTracingImage}
        onToggleGrid={props.onToggleGrid}
        onToggleDimensions={props.onToggleDimensions}
        onToggleReferenceGhost={props.onToggleReferenceGhost}
        onToggleContextPreview={props.onToggleContextPreview}
        onToggleMarkCloud={props.onToggleMarkCloud}
      />
    </div>
  );
}
