/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlyphTabBar } from './components/GlyphTabBar';
import type { MetricsKerningSubTab } from './components/MetricsKerningView';
import { ProjectsDashboard } from './components/ProjectsDashboard';
import { StudioAppModals } from './components/StudioAppModals';
import { StudioContextMenu } from './components/StudioContextMenu';
import { StudioShell } from './components/StudioShell';
import {
  GLOBAL_CONTEXT_MENU_TEST_ID,
  useGlobalAppContextMenu,
} from './components/useGlobalAppContextMenu';
import { isTypingTarget, resolveShortcutKey } from './domain/domUtils';
import { stepGlyphInProject } from './domain/glyphTabs';
import type { LocalFontCompileOptions } from './domain/localFontCompiler';
import type { NavigationSection } from './domain/types';
import { validateProject } from './domain/validation';
import type { WebfontKitOptions } from './domain/webfontKit';
import { PwaStatusBar } from './components/pwa/PwaStatusBar';
import { getActiveUiLocale, UiLocaleProvider, useUiLocale } from './i18n/uiLocale';
import type { LocalFontProofState } from './services/localFontProof';
import {
  classifyLaunchedFileKind,
  registerLaunchQueueHandler,
} from './services/pwaLaunchHandler';
import { usePwaRegistration } from './services/usePwaRegistration';
import { StudioStatusProvider } from './state/StudioStatusContext';
import { useStudioStore } from './state/useStudioStore';

const GlyphInventoryView = lazy(() =>
  import('./components/GlyphInventoryView').then((m) => ({ default: m.GlyphInventoryView })),
);
const GlyphWorkspaceView = lazy(() =>
  import('./components/GlyphWorkspaceView').then((m) => ({ default: m.GlyphWorkspaceView })),
);
const MetricsKerningView = lazy(() =>
  import('./components/MetricsKerningView').then((m) => ({ default: m.MetricsKerningView })),
);
const TextPreviewView = lazy(() =>
  import('./components/TextPreviewView').then((m) => ({ default: m.TextPreviewView })),
);
const BuildExportView = lazy(() =>
  import('./components/BuildExportView').then((m) => ({ default: m.BuildExportView })),
);
const ProjectSettingsView = lazy(() =>
  import('./components/ProjectSettingsView').then((m) => ({ default: m.ProjectSettingsView })),
);
const GlyphPickerModal = lazy(() =>
  import('./components/GlyphPickerModal').then((m) => ({ default: m.GlyphPickerModal })),
);

function StudioApp() {
  const { locale, setLocale, tr } = useUiLocale();
  const store = useStudioStore();
  const { updateAvailable, applyUpdate, dismissUpdate } = usePwaRegistration();
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [glyphPickerOpen, setGlyphPickerOpen] = useState(false);
  const [localFontProof, setLocalFontProof] = useState<LocalFontProofState | null>(null);
  const [buildingLocalFont, setBuildingLocalFont] = useState(false);
  const [importModalState, setImportModalState] = useState<{
    open: boolean;
    glyphId: string | null;
    initialFile: File | null;
  }>({ open: false, glyphId: null, initialFile: null });
  const [batchImportState, setBatchImportState] = useState<{
    open: boolean;
    initialFiles: File[];
  }>({ open: false, initialFiles: [] });
  const [fontImportState, setFontImportState] = useState<{
    open: boolean;
    initialFile: File | null;
  }>({ open: false, initialFile: null });
  const [snapshotsModalProjectId, setSnapshotsModalProjectId] = useState<string | null>(null);
  const [metricsSubTab, setMetricsSubTab] = useState<MetricsKerningSubTab>('metrics');
  const [lastWorkspaceGlyphId, setLastWorkspaceGlyphId] = useState<string | null>(null);

  useEffect(() => {
    setLastWorkspaceGlyphId(null);
  }, [store.activeProject?.id]);

  useEffect(() => {
    if (store.activeSection === 'workspace' && store.selectedGlyph?.id) {
      setLastWorkspaceGlyphId(store.selectedGlyph.id);
    }
  }, [store.activeSection, store.selectedGlyph?.id]);

  const openSnapshotsModal = (projectId: string) => {
    setSnapshotsModalProjectId(projectId);
    void store.loadSnapshotsForProject(projectId);
  };

  const openFontImportModal = (initialFile: File | null = null) => {
    setFontImportState({ open: true, initialFile });
  };

  const closeFontImportModal = () => {
    setFontImportState({ open: false, initialFile: null });
  };

  const openImportModal = (glyphId: string, initialFile: File | null = null) => {
    store.setSelectedGlyphId(glyphId);
    setImportModalState({ open: true, glyphId, initialFile });
  };

  const closeImportModal = () => {
    setImportModalState({ open: false, glyphId: null, initialFile: null });
  };

  const openBatchImportModal = (initialFiles: File[] = []) => {
    setBatchImportState({ open: true, initialFiles });
  };

  const closeBatchImportModal = () => {
    setBatchImportState({ open: false, initialFiles: [] });
  };

  const latestProofRef = useRef<LocalFontProofState | null>(null);
  latestProofRef.current = localFontProof;

  useEffect(() => {
    return () => {
      if (latestProofRef.current) {
        const proofToUnload = latestProofRef.current;
        void import('./services/localFontProof').then(({ unloadLocalFontProof }) =>
          unloadLocalFontProof(proofToUnload),
        );
      }
    };
  }, []);

  const handleBuildLocalProof = async (options?: {
    download?: boolean;
    openPreview?: boolean;
    compileOptions?: LocalFontCompileOptions;
  }) => {
    const project = store.activeProject;
    if (!project || buildingLocalFont) return;
    setBuildingLocalFont(true);
    try {
      const { buildAndLoadLocalFontProof, downloadCompiledFont } = await import(
        './services/localFontProof'
      );
      const next = await buildAndLoadLocalFontProof(
        project,
        localFontProof,
        options?.compileOptions,
      );
      setLocalFontProof(next);
      if (options?.download) {
        downloadCompiledFont(next.result);
      }
      if (options?.openPreview) {
        store.setActiveSection('preview');
      }
      const ar = getActiveUiLocale() === 'ar';
      if (next.error) {
        store.notify(
          'warning',
          ar
            ? `تم بناء ${next.result.filename}، لكن معاينة @font-face أبلغت عن: ${next.error}`
            : `Built ${next.result.filename}, but @font-face reported: ${next.error}`,
        );
      } else {
        const gposTag = next.result.hasGpos
          ? `, GPOS (${next.result.gpos.features.join('/')})`
          : '';
        store.notify(
          'success',
          options?.download
            ? ar
              ? `تم تصدير ${next.result.filename} (${next.result.outlinedCount} محرفاً، ${next.result.gsubRulesCount} GSUB${gposTag}).`
              : `Exported ${next.result.filename} (${next.result.outlinedCount} glyphs, ${next.result.gsubRulesCount} GSUB${gposTag}).`
            : ar
              ? `تم تحميل ${next.result.filename} في معاينة @font-face المباشرة${gposTag}.`
              : `Loaded ${next.result.filename} into live @font-face proof${gposTag}.`,
        );
      }
    } catch (err) {
      const ar = getActiveUiLocale() === 'ar';
      store.notify(
        'error',
        err instanceof Error
          ? err.message
          : ar
            ? 'تعذر بناء ملف الخط المحلي.'
            : 'Failed to compile local font binary.',
      );
    } finally {
      setBuildingLocalFont(false);
    }
  };

  const handleExportWebfontKit = async (options?: WebfontKitOptions) => {
    const project = store.activeProject;
    if (!project || buildingLocalFont) return;
    setBuildingLocalFont(true);
    try {
      const [{ buildWebfontKitInWorker }, { downloadWebfontKit }] = await Promise.all([
        import('./services/fontCompilerWorkerClient'),
        import('./services/localFontProof'),
      ]);
      const kit = await buildWebfontKitInWorker(project, options);
      downloadWebfontKit(kit.zipBytes, kit.filename);
      const ar = getActiveUiLocale() === 'ar';
      store.notify(
        'success',
        ar
          ? `تم تصدير حزمة خطوط الويب ${kit.filename} (.woff2, .woff, .ttf, .otf, stylesheet.css, specimen.html).`
          : `Exported Webfont Kit ${kit.filename} (.woff2, .woff, .ttf, .otf, stylesheet.css, specimen.html).`,
      );
    } catch (err) {
      const ar = getActiveUiLocale() === 'ar';
      store.notify(
        'error',
        err instanceof Error
          ? err.message
          : ar
            ? 'تعذر إنشاء أرشيف حزمة خطوط الويب.'
            : 'Failed to build Webfont Kit archive.',
      );
    } finally {
      setBuildingLocalFont(false);
    }
  };

  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    return registerLaunchQueueHandler(async (files) => {
      const first = files[0];
      if (!first) return;
      const route = classifyLaunchedFileKind(first.name);
      if (route === 'mft') {
        try {
          const buf = await first.arrayBuffer();
          const res = await storeRef.current.importProjectArchive(buf);
          const ar = getActiveUiLocale() === 'ar';
          if (res.ok) {
            storeRef.current.notify(
              'success',
              ar ? `تم فتح مشروع ${first.name}.` : `Opened project archive ${first.name}.`,
            );
          } else if (res.error) {
            storeRef.current.notify('error', res.error);
          }
        } catch {
          const ar = getActiveUiLocale() === 'ar';
          storeRef.current.notify(
            'error',
            ar ? 'تعذر فتح ملف المشروع المحدد.' : 'Failed to open launched project file.',
          );
        }
        return;
      }
      if (route === 'font_binary') {
        openFontImportModal(first);
      }
    });
  }, []);

  const hasActiveStudioProject = Boolean(store.activeProject) && store.activeSection !== 'projects';

  useEffect(() => {
    if (!hasActiveStudioProject) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const lower = resolveShortcutKey(e);
      const s = storeRef.current;

      // Quick Glyph Tab Picker (Ctrl/Cmd + K)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && lower === 'k') {
        e.preventDefault();
        setGlyphPickerOpen((prev) => !prev);
        return;
      }

      // Close Active Glyph Tab (Alt + W)
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && lower === 'w') {
        if (s.selectedGlyph && s.openGlyphIds.includes(s.selectedGlyph.id)) {
          e.preventDefault();
          s.closeGlyphTab(s.selectedGlyph.id);
        }
        return;
      }

      // Reopen Last Closed Glyph Tab (Ctrl/Cmd+Shift+T or Alt+Shift+T)
      if ((e.ctrlKey || e.metaKey || e.altKey) && e.shiftKey && lower === 't') {
        e.preventDefault();
        s.reopenLastClosedTab();
        return;
      }

      // Cycle Open Glyph Tabs (Ctrl+Tab / Ctrl+Shift+Tab or Alt+PageUp / Alt+PageDown)
      if (
        (e.ctrlKey && !e.altKey && e.key === 'Tab') ||
        (e.altKey && !e.ctrlKey && (e.key === 'PageDown' || e.key === 'PageUp'))
      ) {
        e.preventDefault();
        const delta: -1 | 1 = e.key === 'PageUp' || e.shiftKey ? -1 : 1;
        s.cycleOpenGlyphTab(delta);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasActiveStudioProject]);

  const importTargetGlyph = useMemo(() => {
    if (!store.activeProject || !importModalState.glyphId) return null;
    return store.activeProject.glyphs.find((g) => g.id === importModalState.glyphId) ?? null;
  }, [store.activeProject, importModalState.glyphId]);

  const validationErrorCount = useMemo(() => {
    if (!store.activeProject) return 0;
    return validateProject(store.activeProject).filter((i) => i.severity === 'error').length;
  }, [store.activeProject]);

  const navigateToSection = useCallback(
    (section: NavigationSection) => {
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
    [],
  );

  const globalContextMenu = useGlobalAppContextMenu({
    activeProject: store.activeProject,
    activeSection: store.activeSection,
    selectedGlyph: store.selectedGlyph,
    lastWorkspaceGlyphId,
    openGlyphIds: store.openGlyphIds,
    canReopenClosedTab: store.hasClosedTabs,
    validationErrorCount,
    onNavigateSection: navigateToSection,
    onOpenWorkspaceGlyph: (glyphId) => {
      setLastWorkspaceGlyphId(glyphId);
      store.openGlyphTab(glyphId, true);
    },
    onReopenLastClosedTab: store.reopenLastClosedTab,
    onOpenCommandPalette: () => setGlyphPickerOpen(true),
    onOpenExportModal: () => setExportModalOpen(true),
    onExportArchive: () => void store.exportProjectArchive(),
    onOpenNewProject: () => setNewProjectOpen(true),
    onToggleLocale: () => setLocale(locale === 'ar' ? 'en' : 'ar'),
  });

  const renderContent = () => {
    if (store.isLoading) {
      return (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="text-xs font-medium text-[#8C93A0]">
            {tr('Loading projects…', 'جارٍ تحميل المشاريع…')}
          </div>
        </div>
      );
    }

    if (store.activeSection === 'projects' || !store.activeProject) {
      return (
        <ProjectsDashboard
          projects={store.projects}
          activeProjectId={store.activeProject?.id ?? null}
          storageBackend={store.storageBackend}
          recoveredCorruptedCount={store.recoveredCorruptedCount}
          onOpenProject={(id) => void store.openProject(id, 'inventory')}
          onCreateNew={() => setNewProjectOpen(true)}
          onOpenFontImport={openFontImportModal}
          onOpenSnapshots={(project) => openSnapshotsModal(project.id)}
          onRenameProject={store.renameProject}
          onDuplicateProject={store.duplicateProject}
          onToggleArchive={store.toggleArchiveProject}
          onDeleteProject={store.deleteProject}
          onExportArchive={(project) => void store.exportProjectArchive(project)}
          onImportArchive={store.importProjectArchive}
        />
      );
    }

    const project = store.activeProject;

    switch (store.activeSection) {
      case 'inventory':
        return (
          <GlyphInventoryView
            project={project}
            selectedGlyphId={store.selectedGlyph?.id ?? null}
            onSelectGlyph={store.setSelectedGlyphId}
            onOpenWorkspace={(glyphId) => store.openGlyphInSection(glyphId, 'workspace')}
            onAddToTabs={(glyphId) => store.openGlyphTab(glyphId, false)}
            onUpdateGlyph={store.updateGlyphSlot}
            onOpenImportModal={openImportModal}
            onOpenBatchImportModal={openBatchImportModal}
            onRemoveArtwork={store.removeGlyphArtwork}
            onSetGlyphStatus={store.setGlyphStatus}
          />
        );
      case 'workspace':
        return (
          <GlyphWorkspaceView
            project={project}
            selectedGlyph={store.selectedGlyph}
            hasOpenTabs={store.openGlyphIds.length > 0}
            onSelectGlyph={(glyphId) => store.openGlyphTab(glyphId, true)}
            onReopenGlyph={(glyphId) => store.openGlyphTab(glyphId, true)}
            onUpdateGlyph={store.updateGlyphSlot}
            onApplySmartDotComponents={store.applySmartDotComponents}
            onScaleProjectLiveSpinesWeight={store.scaleProjectLiveSpinesWeight}
            onUpdateUserGuides={store.updateUserGuides}
            onUpdateSnapPreferences={store.updateSnapPreferences}
            onApplyWorkspaceSnapshot={store.applyWorkspaceSnapshot}
            getGlyphHistory={store.getGlyphWorkspaceHistory}
            onPushGlyphHistory={store.pushGlyphWorkspaceHistory}
            onUndoGlyphHistory={store.undoGlyphWorkspace}
            onRedoGlyphHistory={store.redoGlyphWorkspace}
            onOpenImportModal={openImportModal}
            onRemoveArtwork={store.removeGlyphArtwork}
            onSetGlyphStatus={store.setGlyphStatus}
            onGoToInventory={() => store.setActiveSection('inventory')}
          />
        );
      case 'metrics':
      case 'kerning':
        return (
          <MetricsKerningView
            project={project}
            activeTab={store.activeSection === 'kerning' ? 'kerning' : metricsSubTab}
            onSelectTab={(tab) => {
              setMetricsSubTab(tab);
              if (store.activeSection === 'kerning') {
                store.setActiveSection('metrics');
              }
            }}
            onSaveMetrics={store.updateProjectMetrics}
            onUpdateGlyph={store.updateGlyphSlot}
            onBatchUpdateGlyphAnchors={store.batchUpdateGlyphAnchors}
            onBatchUpdateGlyphMetrics={store.batchUpdateGlyphMetrics}
            onUpdateKerningPairs={store.updateKerningPairs}
            onUpdateKerningClasses={store.updateKerningClasses}
            onOpenWorkspace={(glyphId) => store.openGlyphInSection(glyphId, 'workspace')}
            onGoToSettings={() => store.setActiveSection('settings')}
            onOpenPreview={() => store.setActiveSection('preview')}
          />
        );
      case 'shaping':
      case 'preview':
        return (
          <TextPreviewView
            project={project}
            localFontProof={localFontProof}
            buildingLocalFont={buildingLocalFont}
            initialShapingOpen={store.activeSection === 'shaping'}
            onBuildLocalFontProof={(compileOptions) => handleBuildLocalProof({ compileOptions })}
            onDownloadLocalOtf={(compileOptions) =>
              handleBuildLocalProof({ download: true, compileOptions })
            }
            onOpenGlyph={(glyphId) => store.openGlyphInSection(glyphId, 'workspace')}
            onUpdateShaping={store.updateShapingConfig}
            onAddCustomGlyphSlot={store.addCustomGlyphSlot}
            onOpenKerning={() => {
              setMetricsSubTab('kerning');
              store.setActiveSection('metrics');
            }}
          />
        );
      case 'validation':
      case 'build':
        return (
          <BuildExportView
            project={project}
            localFontProof={localFontProof}
            buildingLocalFont={buildingLocalFont}
            onUpdateExportConfig={store.updateExportConfig}
            onBuildAndDownloadLocalFont={(compileOptions) =>
              handleBuildLocalProof({ download: true, compileOptions })
            }
            onBuildAndPreviewLocalFont={(compileOptions) =>
              handleBuildLocalProof({ openPreview: true, compileOptions })
            }
            onExportWebfontKit={(kitOptions) => handleExportWebfontKit(kitOptions)}
            onExportProjectArchive={() => void store.exportProjectArchive()}
            onNavigate={(section) => {
              if (section === 'kerning') {
                setMetricsSubTab('kerning');
                store.setActiveSection('metrics');
                return;
              }
              store.setActiveSection(section);
            }}
            onOpenGlyph={(glyphId) => store.openGlyphInSection(glyphId, 'workspace')}
            onBatchAutoFix={store.batchAutoFixProject}
            onUpsertBuildJob={store.upsertBuildJob}
            onNotify={store.notify}
          />
        );
      case 'settings':
        return (
          <ProjectSettingsView
            project={project}
            snapshots={store.snapshotsByProject[project.id] ?? []}
            onSaveMetadata={store.updateProjectMetadata}
            onSaveCoverage={store.updateProjectCoverage}
            onUpdateExportConfig={store.updateExportConfig}
            onOpenMetrics={() => {
              setMetricsSubTab('metrics');
              store.setActiveSection('metrics');
            }}
            onCreateSnapshot={(label) => store.createSnapshot(label, project.id, 'manual')}
            onOpenSnapshots={() => openSnapshotsModal(project.id)}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      <StudioShell
        activeSection={store.activeSection}
        onSelectSection={navigateToSection}
        activeProject={store.activeProject}
        saveState={store.saveState}
        validationErrorCount={validationErrorCount}
        onOpenNewProject={() => setNewProjectOpen(true)}
        onOpenExportModal={() => setExportModalOpen(true)}
        onExportArchive={() => void store.exportProjectArchive()}
        onOpenCommandPalette={() => setGlyphPickerOpen(true)}
        topTabsBar={
          store.activeProject && store.activeSection !== 'projects' ? (
            <GlyphTabBar
              project={store.activeProject}
              openGlyphIds={store.openGlyphIds}
              modifiedGlyphIds={store.modifiedGlyphIds}
              activeGlyphId={store.selectedGlyph?.id ?? null}
              activeSection={store.activeSection}
              pickerOpen={glyphPickerOpen}
              onPickerOpenChange={setGlyphPickerOpen}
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
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="text-xs font-medium text-[#8C93A0]">
                {tr('Loading workspace view…', 'جارٍ تحميل الواجهة…')}
              </div>
            </div>
          }
        >
          {renderContent()}
        </Suspense>
      </StudioShell>

      <StudioAppModals
        activeProject={store.activeProject}
        projects={store.projects}
        newProjectOpen={newProjectOpen}
        onCloseNewProject={() => setNewProjectOpen(false)}
        onCreateProject={store.createProject}
        fontImportState={fontImportState}
        onCloseFontImport={closeFontImportModal}
        onImportCompiledFont={store.importCompiledFontProject}
        importModalState={importModalState}
        importTargetGlyph={importTargetGlyph}
        onCloseImportModal={closeImportModal}
        onAcceptSvgImport={store.importGlyphSvg}
        batchImportState={batchImportState}
        onCloseBatchImport={closeBatchImportModal}
        onAcceptBatchImport={store.batchImportGlyphSvgs}
        snapshotsModalProjectId={snapshotsModalProjectId}
        snapshotsByProject={store.snapshotsByProject}
        snapshotsLoading={store.snapshotsLoading}
        onCloseSnapshotsModal={() => setSnapshotsModalProjectId(null)}
        onCreateSnapshot={(label, projId) => store.createSnapshot(label, projId, 'manual')}
        onRestoreSnapshot={(snapId, backup) => store.restoreSnapshot(snapId, backup)}
        onDeleteSnapshot={(snapId, projId) => store.deleteSnapshot(snapId, projId)}
        exportModalOpen={exportModalOpen}
        buildingLocalFont={buildingLocalFont}
        onCloseExportModal={() => setExportModalOpen(false)}
        onUpdateExportConfig={store.updateExportConfig}
        onDownloadLocalFont={(compileOptions) =>
          handleBuildLocalProof({ download: true, compileOptions })
        }
        onExportWebfontKit={(kitOptions) => handleExportWebfontKit(kitOptions)}
        onExportProjectArchive={() => void store.exportProjectArchive()}
        onOpenBuildWorkspace={() => store.setActiveSection('build')}
        toast={store.toast}
        onDismissToast={store.dismissToast}
      />

      {glyphPickerOpen && store.activeProject && (
        <Suspense fallback={null}>
          <GlyphPickerModal
            open
            project={store.activeProject}
            openGlyphIds={store.openGlyphIds}
            activeGlyphId={store.selectedGlyph?.id ?? null}
            onSelectGlyph={(glyphId) => store.openGlyphTab(glyphId, true)}
            onNavigateSection={navigateToSection}
            onOpenExportModal={() => setExportModalOpen(true)}
            onOpenNewProject={() => setNewProjectOpen(true)}
            onExportArchive={() => void store.exportProjectArchive()}
            onToggleLocale={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
            onClose={() => setGlyphPickerOpen(false)}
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

      <PwaStatusBar
        updateAvailable={updateAvailable}
        onApplyUpdate={applyUpdate}
        onDismissUpdate={dismissUpdate}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UiLocaleProvider>
        <StudioStatusProvider>
          <StudioApp />
        </StudioStatusProvider>
      </UiLocaleProvider>
    </ErrorBoundary>
  );
}
