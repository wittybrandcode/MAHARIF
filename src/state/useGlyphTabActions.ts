import {
  useCallback,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  closeGlyphTab as closeGlyphTabHelper,
  closeOtherGlyphTabs as closeOtherGlyphTabsHelper,
  closeTabsToRight as closeTabsToRightHelper,
  cycleGlyphTab as cycleGlyphTabHelper,
  moveGlyphTabByOffset,
  openGlyphTab as openGlyphTabHelper,
  popClosedTabHistory,
  pushClosedTabHistory,
  reconcileGlyphTabs,
  reorderGlyphTab as reorderGlyphTabHelper,
} from '../domain/glyphTabs';
import type { FontProject, GlyphDefinition, NavigationSection } from '../domain/types';

interface UseGlyphTabActionsParams {
  activeProject: FontProject | null;
  selectedGlyph: GlyphDefinition | null;
  openTabsByProject: Record<string, string[]>;
  setOpenTabsByProject: (
    updater: (prev: Record<string, string[]>) => Record<string, string[]>,
  ) => void;
  setSelectedGlyphId: Dispatch<SetStateAction<string | null>>;
  setActiveSection: Dispatch<SetStateAction<NavigationSection>>;
}

export function useGlyphTabActions({
  activeProject,
  selectedGlyph,
  openTabsByProject,
  setOpenTabsByProject,
  setSelectedGlyphId,
  setActiveSection,
}: UseGlyphTabActionsParams) {
  const [closedTabsByProject, setClosedTabsByProject] = useState<Record<string, string[]>>({});

  const openGlyphIds = useMemo(() => {
    if (!activeProject) return [];
    const validIds = new Set(activeProject.glyphs.map((g) => g.id));
    const stored = openTabsByProject[activeProject.id];
    if (stored === undefined) {
      return activeProject.glyphs[0] ? [activeProject.glyphs[0].id] : [];
    }
    return reconcileGlyphTabs(stored, validIds);
  }, [activeProject, openTabsByProject]);

  const openGlyphTab = useCallback(
    (glyphId: string, activateWorkspace = true) => {
      if (!activeProject) return;
      const validIds = new Set(activeProject.glyphs.map((g) => g.id));
      if (!validIds.has(glyphId)) return;

      setOpenTabsByProject((prev) => {
        const base =
          prev[activeProject.id] === undefined
            ? activeProject.glyphs[0]
              ? [activeProject.glyphs[0].id]
              : []
            : reconcileGlyphTabs(prev[activeProject.id], validIds);
        return {
          ...prev,
          [activeProject.id]: openGlyphTabHelper(base, glyphId),
        };
      });

      if (activateWorkspace) {
        setSelectedGlyphId(glyphId);
        setActiveSection('workspace');
      }
    },
    [activeProject, setActiveSection, setOpenTabsByProject, setSelectedGlyphId],
  );

  const closeGlyphTab = useCallback(
    (glyphId: string) => {
      if (!activeProject) return;
      const validIds = new Set(activeProject.glyphs.map((g) => g.id));
      const base =
        openTabsByProject[activeProject.id] === undefined
          ? activeProject.glyphs[0]
            ? [activeProject.glyphs[0].id]
            : []
          : reconcileGlyphTabs(openTabsByProject[activeProject.id], validIds);
      const { nextTabIds, nextActiveId } = closeGlyphTabHelper(
        base,
        glyphId,
        selectedGlyph?.id ?? null,
      );
      setOpenTabsByProject((prev) => ({
        ...prev,
        [activeProject.id]: nextTabIds,
      }));
      if (base.includes(glyphId)) {
        setClosedTabsByProject((prev) => ({
          ...prev,
          [activeProject.id]: pushClosedTabHistory(prev[activeProject.id] ?? [], glyphId),
        }));
      }
      if (nextActiveId) {
        setSelectedGlyphId(nextActiveId);
      }
    },
    [activeProject, openTabsByProject, selectedGlyph, setOpenTabsByProject, setSelectedGlyphId],
  );

  const closeOtherGlyphTabs = useCallback(
    (keepGlyphId: string) => {
      if (!activeProject) return;
      const validIds = new Set(activeProject.glyphs.map((g) => g.id));
      const base = reconcileGlyphTabs(
        openTabsByProject[activeProject.id] ?? openGlyphIds,
        validIds,
      );
      const { nextTabIds, nextActiveId } = closeOtherGlyphTabsHelper(base, keepGlyphId);
      const removed = base.filter((id) => !nextTabIds.includes(id));
      setOpenTabsByProject((prev) => ({
        ...prev,
        [activeProject.id]: nextTabIds,
      }));
      if (removed.length > 0) {
        setClosedTabsByProject((prev) => ({
          ...prev,
          [activeProject.id]: pushClosedTabHistory(prev[activeProject.id] ?? [], removed),
        }));
      }
      if (nextActiveId) {
        setSelectedGlyphId(nextActiveId);
      }
    },
    [activeProject, openGlyphIds, openTabsByProject, setOpenTabsByProject, setSelectedGlyphId],
  );

  const closeTabsToRight = useCallback(
    (targetGlyphId: string) => {
      if (!activeProject) return;
      const validIds = new Set(activeProject.glyphs.map((g) => g.id));
      const base = reconcileGlyphTabs(
        openTabsByProject[activeProject.id] ?? openGlyphIds,
        validIds,
      );
      const { nextTabIds, nextActiveId } = closeTabsToRightHelper(
        base,
        targetGlyphId,
        selectedGlyph?.id ?? null,
      );
      const removed = base.filter((id) => !nextTabIds.includes(id));
      setOpenTabsByProject((prev) => ({
        ...prev,
        [activeProject.id]: nextTabIds,
      }));
      if (removed.length > 0) {
        setClosedTabsByProject((prev) => ({
          ...prev,
          [activeProject.id]: pushClosedTabHistory(prev[activeProject.id] ?? [], removed),
        }));
      }
      if (nextActiveId) {
        setSelectedGlyphId(nextActiveId);
      }
    },
    [
      activeProject,
      openGlyphIds,
      openTabsByProject,
      selectedGlyph,
      setOpenTabsByProject,
      setSelectedGlyphId,
    ],
  );

  const closeAllGlyphTabs = useCallback(() => {
    if (!activeProject) return;
    if (openGlyphIds.length > 0) {
      setClosedTabsByProject((prev) => ({
        ...prev,
        [activeProject.id]: pushClosedTabHistory(prev[activeProject.id] ?? [], openGlyphIds),
      }));
    }
    setOpenTabsByProject((prev) => ({
      ...prev,
      [activeProject.id]: [],
    }));
  }, [activeProject, openGlyphIds, setOpenTabsByProject]);

  const cycleOpenGlyphTab = useCallback(
    (delta: -1 | 1) => {
      if (!activeProject || openGlyphIds.length === 0) return;
      const nextId = cycleGlyphTabHelper(openGlyphIds, selectedGlyph?.id ?? null, delta);
      if (nextId) {
        setSelectedGlyphId(nextId);
        setActiveSection('workspace');
      }
    },
    [activeProject, openGlyphIds, selectedGlyph, setActiveSection, setSelectedGlyphId],
  );

  const reopenLastClosedTab = useCallback(() => {
    if (!activeProject) return;
    const validIds = new Set(activeProject.glyphs.map((g) => g.id));
    const { glyphId, nextClosedIds } = popClosedTabHistory(
      closedTabsByProject[activeProject.id] ?? [],
      validIds,
      openGlyphIds,
    );
    setClosedTabsByProject((prev) => ({
      ...prev,
      [activeProject.id]: nextClosedIds,
    }));
    if (glyphId) {
      openGlyphTab(glyphId, true);
    }
  }, [activeProject, closedTabsByProject, openGlyphIds, openGlyphTab]);

  const reorderGlyphTabs = useCallback(
    (sourceId: string, targetId: string) => {
      if (!activeProject) return;
      setOpenTabsByProject((prev) => {
        const base = prev[activeProject.id] ?? openGlyphIds;
        return {
          ...prev,
          [activeProject.id]: reorderGlyphTabHelper(base, sourceId, targetId),
        };
      });
    },
    [activeProject, openGlyphIds, setOpenTabsByProject],
  );

  const moveGlyphTab = useCallback(
    (glyphId: string, offset: -1 | 1) => {
      if (!activeProject) return;
      setOpenTabsByProject((prev) => {
        const base = prev[activeProject.id] ?? openGlyphIds;
        return {
          ...prev,
          [activeProject.id]: moveGlyphTabByOffset(base, glyphId, offset),
        };
      });
    },
    [activeProject, openGlyphIds, setOpenTabsByProject],
  );

  const openGlyphInSection = useCallback(
    (glyphId: string, section: NavigationSection = 'workspace') => {
      setSelectedGlyphId(glyphId);
      setActiveSection(section);
      if (section === 'workspace' && activeProject) {
        const validIds = new Set(activeProject.glyphs.map((g) => g.id));
        if (validIds.has(glyphId)) {
          setOpenTabsByProject((prev) => {
            const base =
              prev[activeProject.id] === undefined
                ? activeProject.glyphs[0]
                  ? [activeProject.glyphs[0].id]
                  : []
                : reconcileGlyphTabs(prev[activeProject.id], validIds);
            return {
              ...prev,
              [activeProject.id]: openGlyphTabHelper(base, glyphId),
            };
          });
        }
      }
    },
    [activeProject, setActiveSection, setOpenTabsByProject, setSelectedGlyphId],
  );

  const hasClosedTabs = useMemo(() => {
    if (!activeProject) return false;
    const validIds = new Set(activeProject.glyphs.map((g) => g.id));
    const openSet = new Set(openGlyphIds);
    const closed = closedTabsByProject[activeProject.id] ?? [];
    return closed.some((id) => validIds.has(id) && !openSet.has(id));
  }, [activeProject, closedTabsByProject, openGlyphIds]);

  return {
    openGlyphIds,
    hasClosedTabs,
    openGlyphTab,
    closeGlyphTab,
    closeOtherGlyphTabs,
    closeTabsToRight,
    closeAllGlyphTabs,
    cycleOpenGlyphTab,
    reopenLastClosedTab,
    reorderGlyphTabs,
    moveGlyphTab,
    openGlyphInSection,
  };
}
