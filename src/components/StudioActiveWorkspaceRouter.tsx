import { Suspense } from 'react';
import type { StudioStoreInstance } from '../hooks/useStudioGlobalShortcuts';
import type { StudioModalsController } from '../hooks/useStudioModalsController';
import type { StudioProofController } from '../hooks/useStudioProofController';
import { useUiLocale } from '../i18n/uiLocale';
import { lazyWithRetry } from '../services/lazyWithRetry';
import { StudioViewSkeleton } from './ui/StudioSkeleton';

const ProjectsDashboard = lazyWithRetry(() =>
  import('./ProjectsDashboard').then((m) => ({ default: m.ProjectsDashboard })),
);
const GlyphInventoryView = lazyWithRetry(() =>
  import('./GlyphInventoryView').then((m) => ({ default: m.GlyphInventoryView })),
);
const GlyphWorkspaceView = lazyWithRetry(() =>
  import('./GlyphWorkspaceView').then((m) => ({ default: m.GlyphWorkspaceView })),
);
const BridgeWorkspaceView = lazyWithRetry(() =>
  import('./BridgeWorkspaceView').then((m) => ({ default: m.BridgeWorkspaceView })),
);
const MetricsKerningView = lazyWithRetry(() =>
  import('./MetricsKerningView').then((m) => ({ default: m.MetricsKerningView })),
);
const TextPreviewView = lazyWithRetry(() =>
  import('./TextPreviewView').then((m) => ({ default: m.TextPreviewView })),
);
const BuildExportView = lazyWithRetry(() =>
  import('./BuildExportView').then((m) => ({ default: m.BuildExportView })),
);
const ProjectSettingsView = lazyWithRetry(() =>
  import('./ProjectSettingsView').then((m) => ({ default: m.ProjectSettingsView })),
);

interface StudioActiveWorkspaceRouterProps {
  store: StudioStoreInstance;
  modals: StudioModalsController;
  proof: StudioProofController;
}

/**
 * Routes the active studio section (Dashboard, Inventory, Workspace, Bridge,
 * Metrics/Kerning, Shaping & Preview, Build & Export, Settings) with lazy-loaded
 * section bundles and cleanly grouped controller props (Wave 3).
 */
export function StudioActiveWorkspaceRouter({
  store,
  modals,
  proof,
}: StudioActiveWorkspaceRouterProps) {
  const { tr } = useUiLocale();

  const renderSection = () => {
    if (store.isLoading) {
      return (
        <StudioViewSkeleton
          variant="projects"
          label={tr('Loading projects…', 'جارٍ تحميل المشاريع…')}
          delayMs={0}
        />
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
          onCreateNew={() => modals.setNewProjectOpen(true)}
          onOpenSampleProject={() => void store.openSampleDemoProject('workspace')}
          onOpenFontImport={modals.openFontImportModal}
          onOpenSnapshots={(project) => modals.openSnapshotsModal(project.id)}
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
            onOpenImportModal={modals.openImportModal}
            onOpenBatchImportModal={modals.openBatchImportModal}
            onOpenFontImport={modals.openFontImportModal}
            onRemoveArtwork={store.removeGlyphArtwork}
            onSetGlyphStatus={store.setGlyphStatus}
            onGenerateArabicSiblings={store.generateArabicSiblings}
            onBatchAutoFix={store.batchAutoFixProject}
            onOpenMergeLatinModal={() => modals.openFontImportModal(null, 'merge_latin')}
            onInsertOrnamentTemplates={store.insertOrnamentTemplates}
            onAddCustomGlyphSlot={store.addCustomGlyphSlot}
            onRemoveCustomGlyphSlot={store.removeCustomGlyphSlot}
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
            onUpdateGlyph={(glyphId, patch, immediate) =>
              store.updateGlyphSlot(glyphId, patch, immediate, false)
            }
            onApplySmartDotComponents={store.applySmartDotComponents}
            onScaleProjectLiveSpinesWeight={store.scaleProjectLiveSpinesWeight}
            onSyncProjectQalamStyle={store.syncProjectQalamStyle}
            onUpdateUserGuides={(guides) => store.updateUserGuides(guides, false)}
            onUpdateSnapPreferences={store.updateSnapPreferences}
            onApplyWorkspaceSnapshot={store.applyWorkspaceSnapshot}
            getGlyphHistory={store.getGlyphWorkspaceHistory}
            onPushGlyphHistory={store.pushGlyphWorkspaceHistory}
            onUndoGlyphHistory={store.undoGlyphWorkspace}
            onRedoGlyphHistory={store.redoGlyphWorkspace}
            onOpenImportModal={modals.openImportModal}
            onOpenBatchImportModal={modals.openBatchImportModal}
            onOpenFontImport={modals.openFontImportModal}
            onRemoveArtwork={store.removeGlyphArtwork}
            onSetGlyphStatus={store.setGlyphStatus}
            onSelectVariableMaster={store.setActiveVariableMaster}
            onSyncVariableMasters={() => store.syncVariableFontMasters()}
            onNotify={store.notify}
            onGoToInventory={() => store.setActiveSection('inventory')}
          />
        );
      case 'bridge':
        return (
          <BridgeWorkspaceView
            project={project}
            onApplySyncedProject={(nextProject, summary) =>
              void store.applyBridgeSync(nextProject, summary)
            }
            onOpenSnapshots={() => modals.openSnapshotsModal(project.id)}
            onNotify={store.notify}
          />
        );
      case 'metrics':
      case 'kerning':
        return (
          <MetricsKerningView
            project={project}
            activeTab={store.activeSection === 'kerning' ? 'kerning' : modals.metricsSubTab}
            onSelectTab={(tab) => {
              modals.setMetricsSubTab(tab);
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
            localFontProof={proof.localFontProof}
            variableFontProof={proof.variableFontProof}
            buildingLocalFont={proof.buildingLocalFont}
            buildingVariableFont={proof.buildingVariableFont}
            initialShapingOpen={store.activeSection === 'shaping'}
            onBuildLocalFontProof={(compileOptions) =>
              proof.handleBuildLocalProof({ compileOptions })
            }
            onDownloadLocalOtf={(compileOptions) =>
              proof.handleBuildLocalProof({ download: true, compileOptions })
            }
            onBuildVariableFontProof={(compileOptions) =>
              proof.handleBuildVariableProof({ compileOptions })
            }
            onDownloadVariableFont={(compileOptions) =>
              proof.handleBuildVariableProof({ download: true, compileOptions })
            }
            onSyncVariableMasters={() => store.syncVariableFontMasters()}
            onSetVariablePreviewCoords={store.setVariablePreviewCoordinates}
            onOpenGlyph={(glyphId) => store.openGlyphInSection(glyphId, 'workspace')}
            onUpdateShaping={store.updateShapingConfig}
            onAddCustomGlyphSlot={store.addCustomGlyphSlot}
            onOpenKerning={() => {
              modals.setMetricsSubTab('kerning');
              store.setActiveSection('metrics');
            }}
          />
        );
      case 'validation':
      case 'build':
        return (
          <BuildExportView
            project={project}
            localFontProof={proof.localFontProof}
            buildingLocalFont={proof.buildingLocalFont}
            buildingVariableFont={proof.buildingVariableFont}
            onUpdateExportConfig={store.updateExportConfig}
            onUpdateValidationConfig={store.updateValidationConfig}
            onBuildAndDownloadLocalFont={(compileOptions) =>
              proof.handleBuildLocalProof({ download: true, compileOptions })
            }
            onBuildAndPreviewLocalFont={(compileOptions) =>
              proof.handleBuildLocalProof({ openPreview: true, compileOptions })
            }
            onSyncVariableMasters={() => store.syncVariableFontMasters()}
            onToggleContrastAxis={(enable) =>
              store.syncVariableFontMasters({ enableContrastAxis: enable })
            }
            onToggleWidthAxis={(enable) =>
              store.syncVariableFontMasters({ enableWidthAxis: enable })
            }
            onToggleKashidaAxis={(enable) =>
              store.syncVariableFontMasters({ enableKashidaAxis: enable })
            }
            onUpdateVariableFontConfig={(next) => store.updateVariableFontConfig(next)}
            onBuildAndPreviewVariableFont={(compileOptions) =>
              proof.handleBuildVariableProof({ openPreview: true, compileOptions })
            }
            onDownloadVariableFont={(compileOptions) =>
              proof.handleBuildVariableProof({ download: true, compileOptions })
            }
            onExportWebfontKit={(kitOptions) => proof.handleExportWebfontKit(kitOptions)}
            onExportProjectArchive={() => void store.exportProjectArchive()}
            onExportUfoPackage={() => void store.exportProjectUfo()}
            onNavigate={(section) => {
              if (section === 'kerning') {
                modals.setMetricsSubTab('kerning');
                store.setActiveSection('metrics');
                return;
              }
              store.setActiveSection(section);
            }}
            onOpenGlyph={(glyphId) => store.openGlyphInSection(glyphId, 'workspace')}
            onBatchAutoFix={store.batchAutoFixProject}
            canUndoBatchAutoFix={store.canUndoBatchAutoFix}
            onUndoBatchAutoFix={store.undoLastBatchAutoFix}
            onApplyTargetedFix={store.applyTargetedValidationFix}
            onCreateWeightVariant={store.createWeightVariant}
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
              modals.setMetricsSubTab('metrics');
              store.setActiveSection('metrics');
            }}
            onCreateSnapshot={(label) => store.createSnapshot(label, project.id, 'manual')}
            onOpenSnapshots={() => modals.openSnapshotsModal(project.id)}
          />
        );
      default:
        return null;
    }
  };

  return (
    <Suspense
      fallback={
        <StudioViewSkeleton
          variant={store.activeSection}
          label={tr('Loading workspace view…', 'جارٍ تحميل الواجهة…')}
          delayMs={120}
        />
      }
    >
      {renderSection()}
    </Suspense>
  );
}
