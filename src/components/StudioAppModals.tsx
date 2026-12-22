import { Suspense } from 'react';
import type { LatinCompanionMergeResult } from '../domain/fontImport/latinCompanionMerger';
import type { LocalFontCompileOptions } from '../domain/localFontCompiler';
import type { NewProjectInput } from '../domain/schemas';
import type { SvgImportAnalysis } from '../domain/svgImporter';
import type {
  FontProject,
  GlyphDefinition,
  ProjectExportConfig,
  ProjectSnapshot,
} from '../domain/types';
import type { VariableFontCompileOptions } from '../domain/variable/variableFontCompiler';
import type { WebfontKitOptions } from '../domain/webfontKit';
import { useUiLocale } from '../i18n/uiLocale';
import { lazyWithRetry } from '../services/lazyWithRetry';
import type { StudioToast } from '../state/useStudioStore';
import { StudioModalLoadingFallback } from './ui/StudioSkeleton';
import { StudioToastStack } from './ui/StudioToast';

const BatchImportModal = lazyWithRetry(() =>
  import('./BatchImportModal').then((m) => ({ default: m.BatchImportModal })),
);
const ExportFontModal = lazyWithRetry(() =>
  import('./ExportFontModal').then((m) => ({ default: m.ExportFontModal })),
);
const FontImportModal = lazyWithRetry(() =>
  import('./FontImportModal').then((m) => ({ default: m.FontImportModal })),
);
const NewProjectModal = lazyWithRetry(() =>
  import('./NewProjectModal').then((m) => ({ default: m.NewProjectModal })),
);
const ProjectSnapshotsModal = lazyWithRetry(() =>
  import('./ProjectSnapshotsModal').then((m) => ({ default: m.ProjectSnapshotsModal })),
);
const SvgImportModal = lazyWithRetry(() =>
  import('./SvgImportModal').then((m) => ({ default: m.SvgImportModal })),
);

interface StudioAppModalsProps {
  activeProject: FontProject | null;
  projects: FontProject[];
  newProjectOpen: boolean;
  onCloseNewProject: () => void;
  onCreateProject: (input: NewProjectInput) => Promise<FontProject>;
  fontImportState: { open: boolean; initialFile: File | null; mode?: 'new_project' | 'merge_latin' };
  onCloseFontImport: () => void;
  onImportCompiledFont: (project: FontProject) => Promise<FontProject>;
  onMergeLatinCompanion: (result: LatinCompanionMergeResult) => void;
  importModalState: { open: boolean; glyphId: string | null; initialFile: File | null };
  importTargetGlyph: GlyphDefinition | null;
  onCloseImportModal: () => void;
  onAcceptSvgImport: (
    glyphId: string,
    analysis: SvgImportAnalysis,
    filename: string,
    preserveExistingMetrics: boolean,
  ) => void;
  batchImportState: { open: boolean; initialFiles: File[] };
  onCloseBatchImport: () => void;
  onAcceptBatchImport: (
    entries: Array<{ glyphId: string; analysis: SvgImportAnalysis; filename: string }>,
    preserveExistingMetrics: boolean,
  ) => void;
  snapshotsModalProjectId: string | null;
  snapshotsByProject: Record<string, ProjectSnapshot[]>;
  snapshotsLoading: boolean;
  onCloseSnapshotsModal: () => void;
  onCreateSnapshot: (label: string, projectId: string) => Promise<ProjectSnapshot | null>;
  onRestoreSnapshot: (snapshotId: string, createBackup?: boolean) => Promise<boolean>;
  onDeleteSnapshot: (snapshotId: string, projectId: string) => Promise<void>;
  exportModalOpen: boolean;
  buildingLocalFont: boolean;
  buildingVariableFont?: boolean;
  onCloseExportModal: () => void;
  onUpdateExportConfig: (exportConfig: ProjectExportConfig) => void;
  onDownloadLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onDownloadVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onSyncVariableMasters?: () => void;
  onExportWebfontKit: (options?: WebfontKitOptions) => Promise<void>;
  onExportProjectArchive: () => void;
  onExportUfoPackage?: () => void;
  onOpenBuildWorkspace: () => void;
  toast: StudioToast | null;
  toasts?: readonly StudioToast[];
  onDismissToast: (id?: string) => void;
}

export function StudioAppModals({
  activeProject,
  projects,
  newProjectOpen,
  onCloseNewProject,
  onCreateProject,
  fontImportState,
  onCloseFontImport,
  onImportCompiledFont,
  onMergeLatinCompanion,
  importModalState,
  importTargetGlyph,
  onCloseImportModal,
  onAcceptSvgImport,
  batchImportState,
  onCloseBatchImport,
  onAcceptBatchImport,
  snapshotsModalProjectId,
  snapshotsByProject,
  snapshotsLoading,
  onCloseSnapshotsModal,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  exportModalOpen,
  buildingLocalFont,
  buildingVariableFont = false,
  onCloseExportModal,
  onUpdateExportConfig,
  onDownloadLocalFont,
  onDownloadVariableFont,
  onSyncVariableMasters,
  onExportWebfontKit,
  onExportProjectArchive,
  onExportUfoPackage,
  onOpenBuildWorkspace,
  toast,
  toasts,
  onDismissToast,
}: StudioAppModalsProps) {
  const { locale, tr } = useUiLocale();

  const modalFallback = (
    <StudioModalLoadingFallback
      label={tr('Loading dialog…', 'جارٍ تحميل النافذة…')}
      delayMs={120}
    />
  );

  return (
    <>
      {newProjectOpen && (
        <Suspense fallback={modalFallback}>
          <NewProjectModal
            open
            onClose={onCloseNewProject}
            onCreate={async (input) => {
              await onCreateProject(input);
            }}
          />
        </Suspense>
      )}

      {fontImportState.open && (
        <Suspense fallback={modalFallback}>
          <FontImportModal
            open
            activeProject={activeProject}
            initialMode={fontImportState.mode ?? 'new_project'}
            initialFile={fontImportState.initialFile}
            onClose={onCloseFontImport}
            onCreateProject={async (project) => {
              await onImportCompiledFont(project);
            }}
            onMergeLatinCompanion={(result) => {
              onMergeLatinCompanion(result);
            }}
          />
        </Suspense>
      )}

      {activeProject && importModalState.open && (
        <Suspense fallback={modalFallback}>
          <SvgImportModal
            open
            targetGlyph={importTargetGlyph}
            fontMetrics={activeProject.metrics}
            initialFile={importModalState.initialFile}
            onClose={onCloseImportModal}
            onAccept={onAcceptSvgImport}
          />
        </Suspense>
      )}

      {activeProject && batchImportState.open && (
        <Suspense fallback={modalFallback}>
          <BatchImportModal
            open
            glyphs={activeProject.glyphs}
            fontMetrics={activeProject.metrics}
            initialFiles={batchImportState.initialFiles}
            onClose={onCloseBatchImport}
            onAcceptBatch={onAcceptBatchImport}
          />
        </Suspense>
      )}

      {snapshotsModalProjectId !== null && (
        <Suspense fallback={modalFallback}>
          <ProjectSnapshotsModal
            open
            project={projects.find((p) => p.id === snapshotsModalProjectId) ?? null}
            snapshots={snapshotsByProject[snapshotsModalProjectId] ?? []}
            loading={snapshotsLoading}
            onClose={onCloseSnapshotsModal}
            onCreateSnapshot={(label, projId) => onCreateSnapshot(label, projId)}
            onRestoreSnapshot={(snapId, backup) => onRestoreSnapshot(snapId, backup)}
            onDeleteSnapshot={(snapId, projId) => onDeleteSnapshot(snapId, projId)}
          />
        </Suspense>
      )}

      {activeProject && exportModalOpen && (
        <Suspense fallback={modalFallback}>
          <ExportFontModal
            open
            project={activeProject}
            buildingLocalFont={buildingLocalFont}
            buildingVariableFont={buildingVariableFont}
            onClose={onCloseExportModal}
            onUpdateExportConfig={onUpdateExportConfig}
            onDownloadLocalFont={onDownloadLocalFont}
            onDownloadVariableFont={onDownloadVariableFont}
            onSyncVariableMasters={onSyncVariableMasters}
            onExportWebfontKit={onExportWebfontKit}
            onExportProjectArchive={onExportProjectArchive}
            onExportUfoPackage={onExportUfoPackage}
            onOpenBuildWorkspace={onOpenBuildWorkspace}
          />
        </Suspense>
      )}

      <StudioToastStack
        toasts={toasts ?? (toast ? [toast] : [])}
        onDismiss={(id) => onDismissToast(id)}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        dismissLabel={tr('Dismiss notification', 'إغلاق الإشعار')}
      />
    </>
  );
}
