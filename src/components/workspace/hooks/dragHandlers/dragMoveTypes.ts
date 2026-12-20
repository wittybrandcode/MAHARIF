import type { Dispatch, SetStateAction } from 'react';
import type { Point2D } from '../../../../domain/nodeToolEngine';
import type { CalligraphicNibSettings, PenDraftPoint } from '../../../../domain/proVectorTools';
import type { FontProject, GlyphDefinition, Guide } from '../../../../domain/types';
import type { SnapResult, WorkspaceViewport } from '../../../../domain/workspaceEngine';
import type { DragInteraction, TransientGlyphOverlay } from '../../workspaceTypes';

export interface DragMoveContext {
  e: MouseEvent;
  dragState: DragInteraction;
  rawGlyph: GlyphDefinition;
  glyph: GlyphDefinition;
  project: FontProject;
  viewport: WorkspaceViewport;
  projectGuides: Guide[];
  fp: { x: number; y: number };
  inside: boolean;
  bypassSnap: boolean;
  spacePressed?: boolean;
  penAnchorRef?: { current: Point2D | null };
  penLastFpRef?: { current: Point2D | null };
  calligraphySettings?: CalligraphicNibSettings;
  setViewport: Dispatch<SetStateAction<WorkspaceViewport>>;
  setActiveSnapX: Dispatch<SetStateAction<SnapResult | null>>;
  setActiveSnapY: Dispatch<SetStateAction<SnapResult | null>>;
  setActiveAngledSnapGuideId?: Dispatch<SetStateAction<string | null>>;
  setDragState: Dispatch<SetStateAction<DragInteraction | null>>;
  setPenDraftPoints: Dispatch<SetStateAction<PenDraftPoint[]>>;
  applyTransientGlyphOverlay: (overlay: TransientGlyphOverlay) => void;
  applyTransientProjectGuides: (guides: Guide[]) => void;
}
