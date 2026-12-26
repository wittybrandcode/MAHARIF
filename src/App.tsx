/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, Suspense, useCallback, useDeferredValue, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlyphTabBar } from './components/GlyphTabBar';
import { PwaStatusBar } from './components/pwa/PwaStatusBar';
import { StudioActiveWorkspaceRouter } from './components/StudioActiveWorkspaceRouter';
import { StudioAppModals } from './components/StudioAppModals';
import { StudioContextMenu } from './components/StudioContextMenu';
import { StudioShell } from './components/StudioShell';
import {
  GLOBAL_CONTEXT_MENU_TEST_ID,
  useGlobalAppContextMenu,
} from './components/useGlobalAppContextMenu';
import { StudioModalLoadingFallback } from './components/ui/StudioSkeleton';
import { WelcomeScreen } from './components/WelcomeScreen';
import { stepGlyphInProject } from './domain/glyphTabs';
import { useDesktopUpdater } from './hooks/useDesktopUpdater';
import { useStudioGlobalShortcuts } from './hooks/useStudioGlobalShortcuts';
import { useStudioModalsController } from './hooks/useStudioModalsController';
import { useStudioProofController } from './hooks/useStudioProofController';
import { UiLocaleProvider, useUiLocale } from './i18n/uiLocale';
import { lazyWithRetry } from './services/lazyWithRetry';
import { usePwaRegistration } from './services/usePwaRegistration';
import {
  StudioPreferencesProvider,
  useStudioPreferences,
} from './state/StudioPreferencesContext';
import { StudioStatusProvider } from './state/StudioStatusContext';
import { useStudioStore } from './state/useStudioStore';

const GlyphPickerModal = lazyWithRetry(() =>
  import('./components/GlyphPickerModal').then((m) => ({ default: m.GlyphPickerModal })),
);
const KeyboardShortcutsModal = lazyWithRetry(() =>
  import('./components/modals/KeyboardShortcutsModal').then((m) => ({
    default: m.KeyboardShortcutsModal,
  })),
);
const AboutReleaseModal = lazyWithRetry(() =>
  import('./components/modals/AboutReleaseModal').then((m) => ({
    default: m.AboutReleaseModal,
  })),
);
const StudioPreferencesModal = lazyWithRetry(() =>
  import('./components/modals/StudioPreferencesModal').then((m) => ({
    default: m.StudioPreferencesModal,
  })),
);
const WorkflowGuideModal = lazyWithRetry(() =>
  import('./components/workflowGuide/WorkflowGuideModal').then((m) => ({
    default: m.WorkflowGuideModal,
  })),
);
const DesktopUpdateModal = lazyWithRetry(() =>
  import('./components/modals/DesktopUpdateModal').then((m) => ({
    default: m.DesktopUpdateModal,
  })),
);

function StudioApp({
  skipWelcomeOnMount = false,
  skipBootPreloader = false,
}: {
  skipWelcomeOnMount?: boolean;
  skipBootPreloader?: boolean;
}) {
  const { locale, setLocale, tr } = useUiLocale();
  const store = useStudioStore();
  const modalFallback = (
    <StudioModalLoadingFallback
      label={tr('Loading dialog…', 'جارٍ تحميل النافذة…')}
      delayMs={120}
    />
  );
  const storeRef = useRef(store);
  storeRef.current = store;

  const { preferences, updatePreferences } = useStudioPreferences();
  const { updateAvailable, applyUpdate, dismissUpdate } = usePwaRegistration();

  const handleBeforeDesktopUpdate = useCallback(async () => {
    const active = storeRef.current.activeProject;
    if (active) {
      await storeRef.current.createSnapshot(
        `Pre-update backup (${new Date().toISOString().slice(0, 10)})`,
        active.id,
        'auto_before_restore',
      );
    }
  }, []);

  const desktopUpdate = useDesktopUpdater({
    autoCheckOnStartup: preferences.advanced.autoCheckDesktopUpdates,
    channel: preferences.advanced.desktopUpdateChannel,
    onBeforeInstall: handleBeforeDesktopUpdate,
  });

  const modals = useStudioModalsController({
    skipWelcomeOnMount,
    storeRef,
    projects: store.projects,
    activeProject: store.activeProject,
    activeSection: store.activeSection,
    selectedGlyphId: store.selectedGlyph?.id ?? null,
    setSelectedGlyphId: store.setSelectedGlyphId,
    loadSnapshotsForProject: store.loadSnapshotsForProject,
  });

  const proof = useStudioProofController({
    activeProject: store.activeProject,
    setActiveSection: store.setActiveSection,
    notify: store.notify,
    createSnapshot: store.createSnapshot,
  });

  const hasActiveStudioProject = Boolean(store.activeProject) && store.activeSection !== 'projects';

  useStudioGlobalShortcuts({
    storeRef,
    hasActiveStudioProject,
    glyphPickerOpen: modals.glyphPickerOpen,
    setGlyphPickerOpen: modals.setGlyphPickerOpen,
    shortcutsModalOpen: modals.shortcutsModalOpen,
    setShortcutsModalOpen: modals.setShortcutsModalOpen,
    preferencesModalOpen: modals.preferencesModalOpen,
    setPreferencesModalOpen: modals.setPreferencesModalOpen,
    openFontImportModal: modals.openFontImportModal,
  });

  const deferredProjectForBadge = useDeferredValue(store.activeProject);
  const [validationErrorCount, setValidationErrorCount] = useState(0);

  useEffect(() => {
    if (modals.welcomeOpen || !deferredProjectForBadge) {
      if (!deferredProjectForBadge) setValidationErrorCount(0);
      return;
    }
    let cancelled = false;
    void import('./domain/validation/readinessEngine').then(({ evaluateProjectReadiness }) => {
      if (cancelled) return;
      const report = evaluateProjectReadiness(deferredProjectForBadge);
      setValidationErrorCount(
        report.activeIssues.filter((i) => i.severity === 'error').length,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [deferredProjectForBadge, modals.welcomeOpen]);

  const globalContextMenu = useGlobalAppContextMenu({
    activeProject: store.activeProject,
    activeSection: store.activeSection,
    selectedGlyph: store.selectedGlyph,
    lastWorkspaceGlyphId: modals.lastWorkspaceGlyphId,
    openGlyphIds: store.openGlyphIds,
    canReopenClosedTab: store.hasClosedTabs,
    validationErrorCount,
    onNavigateSection: modals.navigateToSection,
    onOpenWorkspaceGlyph: (glyphId) => {
      modals.setWelcomeOpen(false);
      modals.setLastWorkspaceGlyphId(glyphId);
      store.openGlyphTab(glyphId, true);
    },
    onReopenLastClosedTab: store.reopenLastClosedTab,
    onOpenCommandPalette: () => {
      modals.setWelcomeOpen(false);
      modals.setGlyphPickerOpen(true);
    },
    onOpenExportModal: () => {
      modals.setWelcomeOpen(false);
      modals.setExportModalOpen(true);
    },
    onExportArchive: () => void store.exportProjectArchive(),
    onOpenNewProject: () => {
      modals.setWelcomeOpen(false);
      modals.setNewProjectOpen(true);
    },
    onOpenWelcome: () => modals.setWelcomeOpen(true),
    onOpenPreferences: () => modals.openPreferencesModal('general'),
    onToggleLocale: () => setLocale(locale === 'ar' ? 'en' : 'ar'),
  });

  return (
    <>
      <StudioShell
        activeSection={store.activeSection}
        onSelectSection={modals.navigateToSection}
        activeProject={store.activeProject}
        saveState={store.saveState}
        validationErrorCount={validationErrorCount}
        onOpenNewProject={() => modals.setNewProjectOpen(true)}
        onOpenExportModal={() => modals.setExportModalOpen(true)}
        onExportArchive={() => void store.exportProjectArchive()}
        onOpenCommandPalette={() => modals.setGlyphPickerOpen(true)}
        onOpenWelcome={() => modals.setWelcomeOpen(true)}
        onOpenShortcuts={() => modals.setShortcutsModalOpen(true)}
        onOpenWorkflowGuide={() => modals.setWorkflowGuideOpen(true)}
        onOpenPreferences={() => modals.openPreferencesModal('general')}
        onOpenStorageManager={() => modals.openPreferencesModal('storage')}
        onOpenAbout={() => modals.setAboutModalOpen(true)}
        desktopUpdateVersion={
          desktopUpdate.showStatusBarBadge ? (desktopUpdate.state.update?.version ?? null) : null
        }
        desktopUpdateDownloading={desktopUpdate.state.phase === 'downloading'}
        onOpenDesktopUpdate={() => desktopUpdate.setModalOpen(true)}
        topTabsBar={
          store.activeProject && store.activeSection !== 'projects' ? (
            <GlyphTabBar
              project={store.activeProject}
              openGlyphIds={store.openGlyphIds}
              modifiedGlyphIds={store.modifiedGlyphIds}
              activeGlyphId={store.selectedGlyph?.id ?? null}
              activeSection={store.activeSection}
              pickerOpen={modals.glyphPickerOpen}
              onPickerOpenChange={modals.setGlyphPickerOpen}
              onActivateTab={(glyphId) => store.openGlyphTab(glyphId, true)}
              onOpenGlyphTab={(glyphId) => store.openGlyphTab(glyphId, true)}
              onCloseTab={store.closeGlyphTab}
              onCloseOtherTabs={store.closeOtherGlyphTabs}
              onCloseTabsToRight={store.closeTabsToRight}
              onCloseAllTabs={store.closeAllGlyphTabs}
              onReorderTabs={store.reorderGlyphTabs}
              onMoveTab={store.moveGlyphTab}
              onStepGlyph={(delta) => {
                if (!store.activeProject) return;
                const nextId = stepGlyphInProject(
                  store.activeProject.glyphs,
                  store.selectedGlyph?.id ?? null,
                  delta,
                );
                if (nextId) {
                  store.openGlyphTab(nextId, store.activeSection === 'workspace');
                }
              }}
            />
          ) : null
        }
      >
        {!modals.welcomeOpen && (
          <StudioActiveWorkspaceRouter store={store} modals={modals} proof={proof} />
        )}
      </StudioShell>

      <StudioAppModals
        activeProject={store.activeProject}
        projects={store.projects}
        newProjectOpen={modals.newProjectOpen}
        onCloseNewProject={() => modals.setNewProjectOpen(false)}
        onCreateProject={store.createProject}
        fontImportState={modals.fontImportState}
        onCloseFontImport={modals.closeFontImportModal}
        onImportCompiledFont={store.importCompiledFontProject}
        onMergeLatinCompanion={store.mergeLatinCompanionIntoActiveProject}
        importModalState={modals.importModalState}
        importTargetGlyph={modals.importTargetGlyph}
        onCloseImportModal={modals.closeImportModal}
        onAcceptSvgImport={store.importGlyphSvg}
        batchImportState={modals.batchImportState}
        onCloseBatchImport={modals.closeBatchImportModal}
        onAcceptBatchImport={store.batchImportGlyphSvgs}
        snapshotsModalProjectId={modals.snapshotsModalProjectId}
        snapshotsByProject={store.snapshotsByProject}
        snapshotsLoading={store.snapshotsLoading}
        onCloseSnapshotsModal={() => modals.setSnapshotsModalProjectId(null)}
        onCreateSnapshot={(label, projId) => store.createSnapshot(label, projId, 'manual')}
        onRestoreSnapshot={(snapId, backup) => store.restoreSnapshot(snapId, backup)}
        onDeleteSnapshot={(snapId, projId) => store.deleteSnapshot(snapId, projId)}
        exportModalOpen={modals.exportModalOpen}
        buildingLocalFont={proof.buildingLocalFont}
        buildingVariableFont={proof.buildingVariableFont}
        onCloseExportModal={() => modals.setExportModalOpen(false)}
        onUpdateExportConfig={store.updateExportConfig}
        onDownloadLocalFont={(compileOptions) =>
          proof.handleBuildLocalProof({ download: true, compileOptions })
        }
        onDownloadVariableFont={(compileOptions) =>
          proof.handleBuildVariableProof({ download: true, compileOptions })
        }
        onSyncVariableMasters={() => store.syncVariableFontMasters()}
        onExportWebfontKit={(kitOptions) => proof.handleExportWebfontKit(kitOptions)}
        onExportProjectArchive={() => void store.exportProjectArchive()}
        onExportUfoPackage={() => void store.exportProjectUfo()}
        onOpenBuildWorkspace={() => store.setActiveSection('build')}
        toast={store.toast}
        toasts={store.toasts}
        onDismissToast={store.dismissToast}
      />

      {modals.glyphPickerOpen && store.activeProject && (
        <Suspense fallback={modalFallback}>
          <GlyphPickerModal
            open
            project={store.activeProject}
            openGlyphIds={store.openGlyphIds}
            activeGlyphId={store.selectedGlyph?.id ?? null}
            onSelectGlyph={(glyphId) => store.openGlyphTab(glyphId, true)}
            onNavigateSection={modals.navigateToSection}
            onOpenExportModal={() => modals.setExportModalOpen(true)}
            onOpenNewProject={() => modals.setNewProjectOpen(true)}
            onExportArchive={() => void store.exportProjectArchive()}
            onToggleLocale={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
            onOpenPreferences={() => modals.openPreferencesModal('general')}
            onClose={() => modals.setGlyphPickerOpen(false)}
          />
        </Suspense>
      )}

      <StudioContextMenu
        open={globalContextMenu.open}
        clientX={globalContextMenu.clientX}
        clientY={globalContextMenu.clientY}
        entries={globalContextMenu.entries}
        onClose={globalContextMenu.closeMenu}
        testId={GLOBAL_CONTEXT_MENU_TEST_ID}
      />

      {modals.welcomeOpen && (
        <WelcomeScreen
          targetProject={modals.welcomeTargetProject}
          projectCount={store.projects.length}
          isLoadingProjects={store.isLoading}
          skipBootPreloader={skipBootPreloader}
          showOnStartup={modals.showWelcomeOnStartup}
          onToggleShowOnStartup={modals.handleToggleWelcomeOnStartup}
          onDismiss={() => modals.setWelcomeOpen(false)}
          onLaunchSection={modals.handleWelcomeLaunchSection}
          onCreateNewProject={() => {
            modals.setWelcomeOpen(false);
            modals.setNewProjectOpen(true);
          }}
          onImportFont={() => {
            modals.setWelcomeOpen(false);
            modals.openFontImportModal();
          }}
          onOpenSampleProject={() => {
            modals.setWelcomeOpen(false);
            void store.openSampleDemoProject('workspace');
          }}
          onOpenWorkflowGuide={() => modals.setWorkflowGuideOpen(true)}
          onOpenAbout={() => modals.setAboutModalOpen(true)}
          onOpenShortcuts={() => modals.setShortcutsModalOpen(true)}
        />
      )}

      {modals.shortcutsModalOpen && (
        <Suspense fallback={modalFallback}>
          <KeyboardShortcutsModal open onClose={() => modals.setShortcutsModalOpen(false)} />
        </Suspense>
      )}

      {modals.aboutModalOpen && (
        <Suspense fallback={modalFallback}>
          <AboutReleaseModal
            open
            onClose={() => modals.setAboutModalOpen(false)}
            onOpenShortcuts={() => modals.setShortcutsModalOpen(true)}
            desktopUpdateState={desktopUpdate.state}
            onCheckForUpdates={() => {
              void desktopUpdate.checkNow();
            }}
            onOpenDesktopUpdateModal={() => desktopUpdate.setModalOpen(true)}
          />
        </Suspense>
      )}

      {desktopUpdate.modalOpen && (
        <Suspense fallback={modalFallback}>
          <DesktopUpdateModal
            open
            state={desktopUpdate.state}
            autoCheckEnabled={preferences.advanced.autoCheckDesktopUpdates}
            onToggleAutoCheck={(enabled) =>
              updatePreferences({ advanced: { autoCheckDesktopUpdates: enabled } })
            }
            onClose={() => desktopUpdate.setModalOpen(false)}
            onInstallNow={() => {
              void desktopUpdate.installNow();
            }}
            onSkipVersion={desktopUpdate.skipVersion}
          />
        </Suspense>
      )}

      {modals.preferencesModalOpen && (
        <Suspense fallback={modalFallback}>
          <StudioPreferencesModal
            open
            initialSection={modals.preferencesInitialSection}
            storageActions={store.storageActions}
            onClose={() => modals.setPreferencesModalOpen(false)}
          />
        </Suspense>
      )}

      {modals.workflowGuideOpen && (
        <Suspense fallback={modalFallback}>
          <WorkflowGuideModal
            open
            onClose={() => modals.setWorkflowGuideOpen(false)}
            onLaunchTarget={modals.handleLaunchFromWorkflowGuide}
          />
        </Suspense>
      )}

      <PwaStatusBar
        updateAvailable={updateAvailable}
        onApplyUpdate={applyUpdate}
        onDismissUpdate={dismissUpdate}
      />
    </>
  );
}

export default function App({
  skipBootPreloader = false,
  skipWelcomeOnMount = false,
}: {
  skipBootPreloader?: boolean;
  skipWelcomeOnMount?: boolean;
} = {}) {
  const [safeResetCount, setSafeResetCount] = useState(0);
  const handleSafeReset = useCallback(() => {
    setSafeResetCount((count) => count + 1);
  }, []);

  return (
    <ErrorBoundary onSafeReset={handleSafeReset}>
      <UiLocaleProvider>
        <StudioPreferencesProvider>
          <StudioStatusProvider>
            <StudioApp
              skipWelcomeOnMount={skipWelcomeOnMount || safeResetCount > 0}
              skipBootPreloader={skipBootPreloader}
            />
          </StudioStatusProvider>
        </StudioPreferencesProvider>
      </UiLocaleProvider>
    </ErrorBoundary>
  );
}
