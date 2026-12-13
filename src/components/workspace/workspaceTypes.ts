import type { EditableGlyphGraph } from '../../domain/nodeToolEngine';
import type { PenDraftPoint, ShapePrimitiveKind } from '../../domain/proVectorTools';
import type {
  FontMetrics,
  GlyphDefinition,
  GlyphMetrics,
  GlyphStatus,
  Guide,
  PinnedRuler,
  SnapPreferences,
} from '../../domain/types';
import type {
  ScaleHandle,
  WorkspaceHistoryState,
  WorkspaceSnapshot,
} from '../../domain/workspaceEngine';

import type {
  ApplySmartDotsOptions,
  ApplySmartDotsResult,
} from '../../domain/arabicSmartTools';

export interface GlyphWorkspaceViewProps {
  project: import('../../domain/types').FontProject;
  selectedGlyph: GlyphDefinition | null;
  onSelectGlyph: (glyphId: string) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onApplySmartDotComponents?: (options: ApplySmartDotsOptions) => ApplySmartDotsResult | null;
  onUpdateUserGuides: (userGuides: Guide[]) => void;
  onUpdateSnapPreferences: (snapPreferences: SnapPreferences) => void;
  onApplyWorkspaceSnapshot: (snapshot: WorkspaceSnapshot) => void;
  getGlyphHistory?: (glyphId: string) => WorkspaceHistoryState;
  onPushGlyphHistory?: (glyphId: string, snapshot: WorkspaceSnapshot) => void;
  onUndoGlyphHistory?: (glyphId: string, currentSnapshot: WorkspaceSnapshot) => boolean;
  onRedoGlyphHistory?: (glyphId: string, currentSnapshot: WorkspaceSnapshot) => boolean;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  onRemoveArtwork: (glyphId: string) => void;
  onSetGlyphStatus: (glyphId: string, status: GlyphStatus) => void;
  onGoToInventory: () => void;
  hasOpenTabs?: boolean;
  onReopenGlyph?: (glyphId: string) => void;
}

export type ActiveTool =
  | 'select'
  | 'nodes'
  | 'pen'
  | 'calligraphy'
  | 'shapes'
  | 'knife'
  | 'pan'
  | 'anchor'
  | 'measure';
export type InspectorTab = 'layers' | 'transform' | 'anchors' | 'guides_snap';
export type { PenDraftPoint, ShapePrimitiveKind };
export type { CalligraphicNibSettings } from '../../domain/proVectorTools';

export type WorkspaceContextTarget =
  | { kind: 'ruler'; orientation: 'horizontal' | 'vertical'; fontPosition: number }
  | { kind: 'ruler_corner' }
  | { kind: 'guide'; guide: Guide }
  | { kind: 'anchor'; anchorId: string }
  | { kind: 'node'; nodeId: string; contourId: string }
  | { kind: 'segment'; contourId: string; segmentIndex: number; t: number; point: { x: number; y: number } }
  | { kind: 'outline' }
  | { kind: 'advance_width' }
  | { kind: 'lsb' }
  | {
      kind: 'caliper';
      rulerId?: string;
      p1?: { x: number; y: number };
      p2?: { x: number; y: number };
      midpoint: { x: number; y: number };
    }
  | { kind: 'canvas'; fontPos: { x: number; y: number } };

export type DragInteraction =
  | {
      kind: 'pan';
      startClientX: number;
      startClientY: number;
      initialOriginX: number;
      initialOriginY: number;
    }
  | {
      kind: 'move_outline';
      startFontX: number;
      startFontY: number;
      initialMetrics: GlyphMetrics;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
    }
  | {
      kind: 'move_component';
      componentId: string;
      startFontX: number;
      startFontY: number;
      initialOffsetX: number;
      initialOffsetY: number;
      initialComponents: import('../../domain/types').GlyphComponentRef[];
      initialMetrics: GlyphMetrics;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
    }
  | {
      kind: 'scale_outline';
      handle: ScaleHandle;
      initialMetrics: GlyphMetrics;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
    }
  | {
      kind: 'move_nodes';
      startFontX: number;
      startFontY: number;
      initialGraph: EditableGlyphGraph;
      initialSnapshot: WorkspaceSnapshot;
      selectedNodeIds: string[];
      primaryNodeId: string;
      hasMoved: boolean;
      collapseOnClick?: boolean;
    }
  | {
      kind: 'move_handle';
      nodeId: string;
      which: 'in' | 'out';
      initialGraph: EditableGlyphGraph;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
      startFontX?: number;
      startFontY?: number;
      initialHandleX?: number;
      initialHandleY?: number;
      pullOutAuto?: boolean;
    }
  | {
      kind: 'drag_segment';
      contourId: string;
      segmentIndex: number;
      t: number;
      startFontX: number;
      startFontY: number;
      initialGraph: EditableGlyphGraph;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
      additive?: boolean;
    }
  | {
      kind: 'marquee_nodes';
      startFontX: number;
      startFontY: number;
      currentFontX: number;
      currentFontY: number;
      additive: boolean;
    }
  | {
      kind: 'move_advance_width';
      initialMetrics: GlyphMetrics;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
    }
  | {
      kind: 'move_lsb';
      initialMetrics: GlyphMetrics;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
    }
  | {
      kind: 'move_guide';
      guideId: string;
      scope: 'project' | 'glyph';
      orientation: 'horizontal' | 'vertical' | 'angled';
      startFontX?: number;
      startFontY?: number;
      initialPosition?: number;
      initialOriginY?: number;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
    }
  | {
      kind: 'drag_new_guide';
      orientation: 'horizontal' | 'vertical';
      initialSnapshot: WorkspaceSnapshot;
      currentPosition: number;
      insideCanvas: boolean;
    }
  | {
      kind: 'move_anchor';
      anchorId: string;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
    }
  | {
      kind: 'measure_caliper';
      p1: { x: number; y: number };
      p2: { x: number; y: number };
    }
  | {
      kind: 'draw_shape';
      shapeKind: ShapePrimitiveKind;
      startFontX: number;
      startFontY: number;
      currentFontX: number;
      currentFontY: number;
      constrainSquare: boolean;
    }
  | {
      kind: 'knife_cut';
      p1: { x: number; y: number };
      p2: { x: number; y: number };
    }
  | {
      kind: 'pen_pull_handle';
      pointIndex: number;
      anchorX: number;
      anchorY: number;
      dragged: boolean;
    }
  | {
      kind: 'move_tracing_image';
      startFontX: number;
      startFontY: number;
      initialX: number;
      initialY: number;
      initialSnapshot: WorkspaceSnapshot;
      hasMoved: boolean;
    };

export interface GuideDraft {
  orientation: 'horizontal' | 'vertical' | 'angled';
  position: string;
  originY?: string;
  angleDeg?: string;
  scope: 'project' | 'glyph';
  label: string;
}

export interface TransientGlyphOverlay {
  glyphId: string;
  metrics?: GlyphMetrics;
  components?: import('../../domain/types').GlyphComponentRef[];
  normalizedPathData?: string[];
  boundsInFontUnits?: NonNullable<GlyphDefinition['asset']>['boundsInFontUnits'];
  cornerNodeKeys?: string[];
  contourMetadata?: import('../../domain/types').ContourLayerMeta[];
  backgroundLayer?: import('../../domain/types').GlyphBackgroundLayer;
  anchors?: import('../../domain/types').Anchor[];
  guides?: Guide[];
  pinnedRulers?: PinnedRuler[];
}

export interface MetricReferenceLine {
  key: string;
  label: string;
  y: number;
  color: string;
  dash: string;
  align: 'left' | 'right';
}

export const SCALE_HANDLE_CURSORS: Record<ScaleHandle, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
};

export const RULER_TOP_HEIGHT = 28;
export const RULER_LEFT_WIDTH = 44;

export function buildMetricReferenceLines(m: FontMetrics): MetricReferenceLine[] {
  return [
    { key: 'topMarkTop', label: `Top Mark (${m.topMarkZoneTop})`, y: m.topMarkZoneTop, color: '#8E95A2', dash: '4 4', align: 'right' },
    { key: 'ascender', label: `Ascender (${m.ascender})`, y: m.ascender, color: '#B8BEC9', dash: '', align: 'left' },
    { key: 'capHeight', label: `Cap (${m.capHeight})`, y: m.capHeight, color: '#6E7685', dash: '3 4', align: 'right' },
    { key: 'arabicBody', label: `Arabic Body (${m.arabicBodyHeight})`, y: m.arabicBodyHeight, color: '#8CC63F', dash: '6 4', align: 'left' },
    { key: 'xHeight', label: `x-Height (${m.xHeight})`, y: m.xHeight, color: '#6E7685', dash: '3 4', align: 'right' },
    { key: 'baseline', label: `Baseline (${m.baseline})`, y: m.baseline, color: '#DCE0E8', dash: '', align: 'left' },
    { key: 'descender', label: `Descender (${m.descender})`, y: m.descender, color: '#C9A24D', dash: '', align: 'left' },
    { key: 'bottomMarkBottom', label: `Bottom Mark (${m.bottomMarkZoneBottom})`, y: m.bottomMarkZoneBottom, color: '#8E95A2', dash: '4 4', align: 'right' },
  ];
}
