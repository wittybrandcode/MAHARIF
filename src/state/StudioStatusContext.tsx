import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export interface WorkspaceLiveStatus {
  glyphName: string | null;
  cursorPos: { x: number; y: number } | null;
  zoomPercent: number | null;
  snapEnabled: boolean | null;
  showGrid: boolean | null;
  activeTool: string | null;
  contourCount: number | null;
  nodeCount: number | null;
  anchorCount: number | null;
  onToggleSnap?: () => void;
  onToggleGrid?: () => void;
  onFitGlyph?: () => void;
}

export type WorkspaceStatusMeta = Omit<WorkspaceLiveStatus, 'cursorPos'>;

const EMPTY_WORKSPACE_STATUS_META: WorkspaceStatusMeta = {
  glyphName: null,
  zoomPercent: null,
  snapEnabled: null,
  showGrid: null,
  activeTool: null,
  contourCount: null,
  nodeCount: null,
  anchorCount: null,
};

interface StudioStatusActions {
  setWorkspaceStatus: (next: WorkspaceLiveStatus) => void;
  setWorkspaceStatusMeta: (next: WorkspaceStatusMeta) => void;
  setCursorPos: (pos: { x: number; y: number } | null) => void;
  clearWorkspaceStatus: () => void;
}

const NOOP_ACTIONS: StudioStatusActions = {
  setWorkspaceStatus: () => {},
  setWorkspaceStatusMeta: () => {},
  setCursorPos: () => {},
  clearWorkspaceStatus: () => {},
};

const StudioStatusActionsContext = createContext<StudioStatusActions>(NOOP_ACTIONS);
const StudioStatusMetaContext = createContext<WorkspaceStatusMeta>(EMPTY_WORKSPACE_STATUS_META);
const StudioCursorPosContext = createContext<{ x: number; y: number } | null>(null);

export function StudioStatusProvider({ children }: { children: ReactNode }) {
  const [statusMeta, setStatusMeta] = useState<WorkspaceStatusMeta>(EMPTY_WORKSPACE_STATUS_META);
  const [cursorPos, setCursorPosState] = useState<{ x: number; y: number } | null>(null);

  const setWorkspaceStatusMeta = useCallback((next: WorkspaceStatusMeta) => {
    setStatusMeta((prev) => {
      if (
        prev.glyphName === next.glyphName &&
        prev.zoomPercent === next.zoomPercent &&
        prev.snapEnabled === next.snapEnabled &&
        prev.showGrid === next.showGrid &&
        prev.activeTool === next.activeTool &&
        prev.contourCount === next.contourCount &&
        prev.nodeCount === next.nodeCount &&
        prev.anchorCount === next.anchorCount &&
        prev.onToggleSnap === next.onToggleSnap &&
        prev.onToggleGrid === next.onToggleGrid &&
        prev.onFitGlyph === next.onFitGlyph
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const setCursorPos = useCallback((pos: { x: number; y: number } | null) => {
    setCursorPosState((prev) => {
      if (prev === null && pos === null) return prev;
      if (
        prev &&
        pos &&
        Math.round(prev.x) === Math.round(pos.x) &&
        Math.round(prev.y) === Math.round(pos.y)
      ) {
        return prev;
      }
      return pos;
    });
  }, []);

  const setWorkspaceStatus = useCallback(
    (next: WorkspaceLiveStatus) => {
      const { cursorPos: nextCursor, ...meta } = next;
      setWorkspaceStatusMeta(meta);
      setCursorPos(nextCursor);
    },
    [setCursorPos, setWorkspaceStatusMeta],
  );

  const clearWorkspaceStatus = useCallback(() => {
    setStatusMeta(EMPTY_WORKSPACE_STATUS_META);
    setCursorPosState(null);
  }, []);

  const actions = useMemo<StudioStatusActions>(
    () => ({
      setWorkspaceStatus,
      setWorkspaceStatusMeta,
      setCursorPos,
      clearWorkspaceStatus,
    }),
    [clearWorkspaceStatus, setCursorPos, setWorkspaceStatus, setWorkspaceStatusMeta],
  );

  return (
    <StudioStatusActionsContext.Provider value={actions}>
      <StudioStatusMetaContext.Provider value={statusMeta}>
        <StudioCursorPosContext.Provider value={cursorPos}>
          {children}
        </StudioCursorPosContext.Provider>
      </StudioStatusMetaContext.Provider>
    </StudioStatusActionsContext.Provider>
  );
}

/**
 * Subscribe ONLY to stable status setters — never triggers consumer re-renders when
 * coordinates or workspace metrics change.
 */
export function useStudioStatusActions(): StudioStatusActions {
  return useContext(StudioStatusActionsContext);
}

export function useStudioStatusMeta(): WorkspaceStatusMeta {
  return useContext(StudioStatusMetaContext);
}

export function useStudioCursorPos(): { x: number; y: number } | null {
  return useContext(StudioCursorPosContext);
}

export function useStudioStatus() {
  const statusMeta = useContext(StudioStatusMetaContext);
  const cursorPos = useContext(StudioCursorPosContext);
  const actions = useContext(StudioStatusActionsContext);
  const workspaceStatus = useMemo<WorkspaceLiveStatus>(
    () => ({ ...statusMeta, cursorPos }),
    [cursorPos, statusMeta],
  );
  return {
    workspaceStatus,
    ...actions,
  };
}
