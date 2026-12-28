import type { NodeType } from '../../domain/nodeToolEngine';
import type { BooleanOperationKind, ShapePrimitiveKind } from '../../domain/proVectorTools';
import type { GlyphDefinition, LiveSpineStroke } from '../../domain/types';
import type { OutlineAlignmentCommand } from '../../domain/workspaceEngine';
import type { ActiveTool } from './workspaceTypes';
import {
  PenContextualControls,
  ShapesContextualControls,
  SpineContextualControls,
} from './contextualTools/ContextualModeBarGroups';
import { ContextualNodeOpsGroup } from './contextualTools/ContextualNodeOpsGroup';
import {
  BackgroundQuickToolGroup,
  PathHygieneToolGroup,
} from './contextualTools/ContextualPathHygieneGroups';
import {
  AlignToolGroup,
  BooleanToolGroup,
  TransformToolGroup,
} from './contextualTools/ContextualSharedGroups';

export interface WorkspaceContextualToolsProps {
  glyph: GlyphDefinition;
  effectiveTool: ActiveTool;
  contourCount: number;
  selectedNodeCount: number;
  hasWindingIssues: boolean;
  hasOverlapOrSelfIntersection: boolean;
  simplifyActive: boolean;
  expandStrokeActive: boolean;
  penDrawMode?: 'contour' | 'live_spine';
  shapePrimitiveKind?: ShapePrimitiveKind;
  activeSpine?: LiveSpineStroke | null;
  onGeometryTransform?: (
    options:
      | { kind: 'flip_h' }
      | { kind: 'flip_v' }
      | { kind: 'rotate'; angleDeg: number }
      | { kind: 'slant'; angleDeg: number },
  ) => void;
  onDuplicateSelection?: () => void;
  onAlignOutline?: (cmd: OutlineAlignmentCommand) => void;
  onBooleanOp?: (op: BooleanOperationKind) => void;
  onCleanUpPath?: () => void;
  onReverseContour?: () => void;
  onAutoFixWinding?: () => void;
  onAddExtrema?: () => void;
  onRoundCoordinates?: () => void;
  onToggleSimplify?: () => void;
  onToggleExpandStroke?: () => void;
  onConvertNodesType?: (targetType?: NodeType) => void;
  onAlignSelectedNodes?: (axis: 'x' | 'y') => void;
  onBalanceHandles?: () => void;
  onRetractHandles?: () => void;
  onDeleteSelectedNodes?: () => void;
  onSetPenDrawMode?: (mode: 'contour' | 'live_spine') => void;
  onSelectShapePrimitiveKind?: (kind: ShapePrimitiveKind) => void;
  onUpdateLiveSpine?: (updatedSpine: LiveSpineStroke) => void;
  onFlipSpineProfile?: (spineId: string) => void;
  onContinueLiveSpine?: (spineId: string) => void;
  onToggleBackgroundVisible?: () => void;
  onCopyForegroundToBackground?: () => void;
  onSwapForegroundAndBackground?: () => void;
}

export function WorkspaceContextualTools({
  glyph,
  effectiveTool,
  contourCount,
  selectedNodeCount,
  hasWindingIssues,
  hasOverlapOrSelfIntersection,
  simplifyActive,
  expandStrokeActive,
  penDrawMode = 'contour',
  shapePrimitiveKind = 'rect',
  activeSpine = null,
  onGeometryTransform,
  onDuplicateSelection,
  onAlignOutline,
  onBooleanOp,
  onCleanUpPath,
  onReverseContour,
  onAutoFixWinding,
  onAddExtrema,
  onRoundCoordinates,
  onToggleSimplify,
  onToggleExpandStroke,
  onConvertNodesType,
  onAlignSelectedNodes,
  onBalanceHandles,
  onRetractHandles,
  onDeleteSelectedNodes,
  onSetPenDrawMode,
  onSelectShapePrimitiveKind,
  onUpdateLiveSpine,
  onFlipSpineProfile,
  onContinueLiveSpine,
  onToggleBackgroundVisible,
  onCopyForegroundToBackground,
  onSwapForegroundAndBackground,
}: WorkspaceContextualToolsProps) {
  const hasAsset = Boolean(glyph.asset);
  const hasBackgroundPath = Boolean(glyph.backgroundLayer && glyph.backgroundLayer.pathData.length > 0);
  const hasBackgroundAny = Boolean(hasBackgroundPath || glyph.backgroundLayer?.tracingImage);
  const bgVisible = Boolean(glyph.backgroundLayer?.visible);

  const transformGroup = (
    <TransformToolGroup
      hasAsset={hasAsset}
      onGeometryTransform={onGeometryTransform}
      onDuplicateSelection={onDuplicateSelection}
    />
  );

  const alignGroup = <AlignToolGroup hasAsset={hasAsset} onAlignOutline={onAlignOutline} />;

  const booleanGroup = (
    <BooleanToolGroup
      hasAsset={hasAsset}
      contourCount={contourCount}
      hasOverlapOrSelfIntersection={hasOverlapOrSelfIntersection}
      onBooleanOp={onBooleanOp}
    />
  );

  const renderHygiene = (includeExpand = true, includeWindingFix = true) => (
    <PathHygieneToolGroup
      hasAsset={hasAsset}
      contourCount={contourCount}
      hasWindingIssues={hasWindingIssues}
      simplifyActive={simplifyActive}
      expandStrokeActive={expandStrokeActive}
      includeExpand={includeExpand}
      includeWindingFix={includeWindingFix}
      onCleanUpPath={onCleanUpPath}
      onReverseContour={onReverseContour}
      onAutoFixWinding={onAutoFixWinding}
      onAddExtrema={onAddExtrema}
      onRoundCoordinates={onRoundCoordinates}
      onToggleSimplify={onToggleSimplify}
      onToggleExpandStroke={onToggleExpandStroke}
    />
  );

  const bgGroup = (
    <BackgroundQuickToolGroup
      hasAsset={hasAsset}
      hasBackgroundPath={hasBackgroundPath}
      hasBackgroundAny={hasBackgroundAny}
      bgVisible={bgVisible}
      onToggleBackgroundVisible={onToggleBackgroundVisible}
      onCopyForegroundToBackground={onCopyForegroundToBackground}
      onSwapForegroundAndBackground={onSwapForegroundAndBackground}
    />
  );

  if (effectiveTool === 'nodes') {
    return (
      <div
        data-testid="workspace-toolbar-vector-ops"
        data-context-mode="nodes"
        className="flex items-center gap-1.5 shrink-0"
      >
        <ContextualNodeOpsGroup
          selectedNodeCount={selectedNodeCount}
          contourCount={contourCount}
          onConvertNodesType={onConvertNodesType}
          onAlignSelectedNodes={onAlignSelectedNodes}
          onBalanceHandles={onBalanceHandles}
          onRetractHandles={onRetractHandles}
          onDeleteSelectedNodes={onDeleteSelectedNodes}
        />
        {renderHygiene(true, true)}
        {bgGroup}
      </div>
    );
  }

  if (effectiveTool === 'width' || effectiveTool === 'calligraphy') {
    return (
      <div
        data-testid="workspace-toolbar-vector-ops"
        data-context-mode="spine"
        className="flex items-center gap-1.5 shrink-0"
      >
        <SpineContextualControls
          activeSpine={activeSpine}
          onUpdateLiveSpine={onUpdateLiveSpine}
          onFlipSpineProfile={onFlipSpineProfile}
          onContinueLiveSpine={onContinueLiveSpine}
        />
        {transformGroup}
        {alignGroup}
        {renderHygiene(true, false)}
        {bgGroup}
      </div>
    );
  }

  if (effectiveTool === 'pen') {
    return (
      <div
        data-testid="workspace-toolbar-vector-ops"
        data-context-mode="pen"
        className="flex items-center gap-1.5 shrink-0"
      >
        <PenContextualControls
          penDrawMode={penDrawMode}
          onSetPenDrawMode={onSetPenDrawMode}
        />
        {renderHygiene(true, true)}
        {alignGroup}
        {bgGroup}
      </div>
    );
  }

  if (effectiveTool === 'shapes') {
    return (
      <div
        data-testid="workspace-toolbar-vector-ops"
        data-context-mode="shapes"
        className="flex items-center gap-1.5 shrink-0"
      >
        <ShapesContextualControls
          shapePrimitiveKind={shapePrimitiveKind}
          onSelectShapePrimitiveKind={onSelectShapePrimitiveKind}
        />
        {booleanGroup}
        {alignGroup}
        {transformGroup}
        {bgGroup}
      </div>
    );
  }

  return (
    <div
      data-testid="workspace-toolbar-vector-ops"
      data-context-mode="default"
      className="flex items-center gap-1.5 shrink-0"
    >
      {transformGroup}
      {alignGroup}
      {booleanGroup}
      {renderHygiene(true, true)}
      {bgGroup}
    </div>
  );
}
