import { useCallback, useEffect, useMemo, useState, type MutableRefObject } from 'react';
import type { MetricsKerningSubTab } from '../components/MetricsKerningView';
import type { PreferencesModalTabId } from '../components/modals/StudioPreferencesModal';
import type { FontProject, NavigationSection } from '../domain/types';
import type { GuideLaunchTarget } from '../domain/workflowGuide/workflowGuideTypes';
import {
  resolveWelcomeTargetProject,
  shouldShowWelcomeOnStartup,
} from '../domain/welcomeScreenModel';
import { useStudioPreferences } from '../state/StudioPreferencesContext';
import type { StudioStoreInstance } from './useStudioGlobalShortcuts';

export interface SvgImportModalState {
  open: boolean;
  glyphId: string | null;
  initialFile: File | null;
}

export interface BatchImportModalState {
  open: boolean;
  initialFiles: File[];
}

export interface FontImportModalState {
  open: boolean;
  initialFile: File | null;
  mode?: 'new_project' | 'merge_latin';
}

interface UseStudioModalsControllerParams {
  skipWelcomeOnMount: boolean;
  storeRef: MutableRefObject<StudioStoreInstance>;
  projects: FontProject[];
  activeProject: FontProject | null;
  activeSection: NavigationSection;
  selectedGlyphId: string | null;
  setSelectedGlyphId: (glyphId: string | null) => void;
  loadSnapshotsForProject: (projectId: string) => Promise<unknown>;
}

/**
 * Centralizes modal/overlay open states, welcome-screen preferences,
 * and section/sub-tab navigation previously embedded in App.tsx.
 */
export function useStudioModalsController({
  skipWelcomeOnMount,
  storeRef,
  projects,
  activeProject,
  activeSection,
  selectedGlyphId,
  setSelectedGlyphId,
  loadSnapshotsForProject,
}: UseStudioModalsControllerParams) {
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [glyphPickerOpen, setGlyphPickerOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [workflowGuideOpen, setWorkflowGuideOpen] = useState(false);
  const [preferencesModalOpen, setPreferencesModalOpen] = useState(false);
  const [preferencesInitialSection, setPreferencesInitialSection] =
    useState<PreferencesModalTabId>('general');
  const { preferences, updatePreferences } = useStudioPreferences();

  const openPreferencesModal = useCallback((section: PreferencesModalTabId = 'general') => {
    setPreferencesInitialSection(section);
    setPreferencesModalOpen(true);
  }, []);

  const [importModalState, setImportModalState] = useState<SvgImportModalState>({
    open: false,
    glyphId: null,
    initialFile: null,
  });
  const [batchImportState, setBatchImportState] = useState<BatchImportModalState>({
    open: false,
    initialFiles: [],
  });
  const [fontImportState, setFontImportState] = useState<FontImportModalState>({
    open: false,
    initialFile: null,
    mode: 'new_project',
  });
  const [snapshotsModalProjectId, setSnapshotsModalProjectId] = useState<string | null>(null);
  const [metricsSubTab, setMetricsSubTab] = useState<MetricsKerningSubTab>('metrics');
  const [lastWorkspaceGlyphId, setLastWorkspaceGlyphId] = useState<string | null>(null);

  const showWelcomeOnStartup = preferences.general.showWelcomeOnStartup;
  const [welcomeOpen, setWelcomeOpen] = useState<boolean>(() =>
    skipWelcomeOnMount
      ? false
      : shouldShowWelcomeOnStartup({
          search: typeof window !== 'undefined' ? window.location.search : '',
          storedPreference: showWelcomeOnStartup ? 'true' : 'false',
        }),
  );

  useEffect(() => {
    setLastWorkspaceGlyphId(null);
  }, [activeProject?.id]);

  useEffect(() => {
    if (activeSection === 'workspace' && selectedGlyphId) {
      setLastWorkspaceGlyphId(selectedGlyphId);
    }
  }, [activeSection, selectedGlyphId]);

  const openSnapshotsModal = useCallback(
    (projectId: string) => {
      setSnapshotsModalProjectId(projectId);
      void loadSnapshotsForProject(projectId);
    },
    [loadSnapshotsForProject],
  );

  const openFontImportModal = useCallback(
    (initialFile: File | null = null, mode: 'new_project' | 'merge_latin' = 'new_project') => {
      setFontImportState({ open: true, initialFile, mode });
    },
    [],
  );

  const closeFontImportModal = useCallback(() => {
    setFontImportState({ open: false, initialFile: null, mode: 'new_project' });
  }, []);

  const openImportModal = useCallback(
    (glyphId: string, initialFile: File | null = null) => {
      setSelectedGlyphId(glyphId);
      setImportModalState({ open: true, glyphId, initialFile });
    },
    [setSelectedGlyphId],
  );

  const closeImportModal = useCallback(() => {
    setImportModalState({ open: false, glyphId: null, initialFile: null });
  }, []);

  const openBatchImportModal = useCallback((initialFiles: File[] = []) => {
    setBatchImportState({ open: true, initialFiles });
  }, []);

  const closeBatchImportModal = useCallback(() => {
    setBatchImportState({ open: false, initialFiles: [] });
  }, []);

  const handleToggleWelcomeOnStartup = useCallback(
    (next: boolean) => {
      updatePreferences({ general: { showWelcomeOnStartup: next } });
    },
    [updatePreferences],
  );

  const importTargetGlyph = useMemo(() => {
    if (!activeProject || !importModalState.glyphId) return null;
    return activeProject.glyphs.find((g) => g.id === importModalState.glyphId) ?? null;
  }, [activeProject, importModalState.glyphId]);

  const welcomeTargetProject = useMemo(
    () => resolveWelcomeTargetProject(projects, activeProject?.id ?? null),
    [activeProject?.id, projects],
  );

  const navigateToSection = useCallback(
    (section: NavigationSection) => {
      setWelcomeOpen(false);
      const s = storeRef.current;
      if (section === 'kerning') {
        setMetricsSubTab('kerning');
        s.setActiveSection('metrics');
        return;
      }
      if (section === 'metrics') {
        setMetricsSubTab('metrics');
        s.setActiveSection('metrics');
        return;
      }
      if (section === 'validation') {
        s.setActiveSection('build');
        return;
      }
      if (
        section === 'workspace' &&
        s.activeSection !== 'workspace' &&
        s.openGlyphIds.length === 0 &&
        s.selectedGlyph
      ) {
        s.openGlyphTab(s.selectedGlyph.id, true);
        return;
      }
      s.setActiveSection(section);
    },
    [storeRef],
  );

  const handleWelcomeLaunchSection = useCallback(
    (section: NavigationSection) => {
      setWelcomeOpen(false);
      if (section === 'projects') {
        storeRef.current.setActiveSection('projects');
        return;
      }
      if (!welcomeTargetProject) {
        setNewProjectOpen(true);
        return;
      }
      if (storeRef.current.activeProject?.id === welcomeTargetProject.id) {
        navigateToSection(section);
      } else {
        if (section === 'kerning') {
          setMetricsSubTab('kerning');
        } else if (section === 'metrics') {
          setMetricsSubTab('metrics');
        }
        void storeRef.current.openProject(
          welcomeTargetProject.id,
          section === 'kerning' ? 'metrics' : section,
        );
      }
    },
    [navigateToSection, storeRef, welcomeTargetProject],
  );

  const handleLaunchFromWorkflowGuide = useCallback(
    (target: GuideLaunchTarget) => {
      setWorkflowGuideOpen(false);
      switch (target) {
        case 'new_project':
          setWelcomeOpen(false);
          setNewProjectOpen(true);
          return;
        case 'import_font':
          setWelcomeOpen(false);
          openFontImportModal();
          return;
        case 'preferences_foundry':
          openPreferencesModal('foundry');
          return;
        case 'export_modal':
          setWelcomeOpen(false);
          if (!storeRef.current.activeProject && welcomeTargetProject) {
            void storeRef.current.openProject(welcomeTargetProject.id, 'workspace');
          }
          setExportModalOpen(true);
          return;
        case 'batch_svg':
          handleWelcomeLaunchSection('inventory');
          openBatchImportModal();
          return;
        case 'bridge':
        case 'workspace':
        case 'inventory':
        case 'metrics':
        case 'kerning':
        case 'preview':
        case 'build':
          handleWelcomeLaunchSection(target);
          return;
      }
    },
    [
      handleWelcomeLaunchSection,
      openBatchImportModal,
      openFontImportModal,
      openPreferencesModal,
      storeRef,
      welcomeTargetProject,
    ],
  );

  return {
    newProjectOpen,
    setNewProjectOpen,
    exportModalOpen,
    setExportModalOpen,
    glyphPickerOpen,
    setGlyphPickerOpen,
    shortcutsModalOpen,
    setShortcutsModalOpen,
    aboutModalOpen,
    setAboutModalOpen,
    workflowGuideOpen,
    setWorkflowGuideOpen,
    handleLaunchFromWorkflowGuide,
    preferencesModalOpen,
    setPreferencesModalOpen,
    preferencesInitialSection,
    openPreferencesModal,
    importModalState,
    importTargetGlyph,
    openImportModal,
    closeImportModal,
    batchImportState,
    openBatchImportModal,
    closeBatchImportModal,
    fontImportState,
    openFontImportModal,
    closeFontImportModal,
    snapshotsModalProjectId,
    setSnapshotsModalProjectId,
    openSnapshotsModal,
    metricsSubTab,
    setMetricsSubTab,
    lastWorkspaceGlyphId,
    setLastWorkspaceGlyphId,
    showWelcomeOnStartup,
    handleToggleWelcomeOnStartup,
    welcomeOpen,
    setWelcomeOpen,
    welcomeTargetProject,
    navigateToSection,
    handleWelcomeLaunchSection,
  };
}

export type StudioModalsController = ReturnType<typeof useStudioModalsController>;
