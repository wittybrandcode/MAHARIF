import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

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

const EMPTY_WORKSPACE_STATUS: WorkspaceLiveStatus = {
  glyphName: null,
  cursorPos: null,
  zoomPercent: null,
  snapEnabled: null,
  showGrid: null,
  activeTool: null,
  contourCount: null,
  nodeCount: null,
  anchorCount: null,
};

interface StudioStatusContextValue {
  workspaceStatus: WorkspaceLiveStatus;
  setWorkspaceStatus: (next: WorkspaceLiveStatus) => void;
  clearWorkspaceStatus: () => void;
}

const StudioStatusContext = createContext<StudioStatusContextValue>({
  workspaceStatus: EMPTY_WORKSPACE_STATUS,
  setWorkspaceStatus: () => {},
  clearWorkspaceStatus: () => {},
});

export function StudioStatusProvider({ children }: { children: ReactNode }) {
  const [workspaceStatus, setWorkspaceStatusState] =
    useState<WorkspaceLiveStatus>(EMPTY_WORKSPACE_STATUS);

  const setWorkspaceStatus = useCallback((next: WorkspaceLiveStatus) => {
    setWorkspaceStatusState(next);
  }, []);

  const clearWorkspaceStatus = useCallback(() => {
    setWorkspaceStatusState(EMPTY_WORKSPACE_STATUS);
  }, []);

  return (
    <StudioStatusContext.Provider
      value={{ workspaceStatus, setWorkspaceStatus, clearWorkspaceStatus }}
    >
      {children}
    </StudioStatusContext.Provider>
  );
}

export function useStudioStatus() {
  return useContext(StudioStatusContext);
}
