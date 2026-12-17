import { lazy, Suspense } from 'react';
import { X } from '@phosphor-icons/react';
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
import type { WebfontKitOptions } from '../domain/webfontKit';
import { useUiLocale } from '../i18n/uiLocale';
import type { StudioToast } from '../state/useStudioStore';

const BatchImportModal = lazy(() =>
  import('./BatchImportModal').then((m) => ({ default: m.BatchImportModal })),
);
const ExportFontModal = lazy(() =>
  import('./ExportFontModal').then((m) => ({ default: m.ExportFontModal })),
);
const FontImportModal = lazy(() =>
  import('./FontImportModal').then((m) => ({ default: m.FontImportModal })),
);
const NewProjectModal = lazy(() =>
  import('./NewProjectModal').then((m) => ({ default: m.NewProjectModal })),
);
const ProjectSnapshotsModal = lazy(() =>
  import('./ProjectSnapshotsModal').then((m) => ({ default: m.ProjectSnapshotsModal })),
);
const SvgImportModal = lazy(() =>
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
  onCloseExportModal: () => void;
  onUpdateExportConfig: (exportConfig: ProjectExportConfig) => void;
  onDownloadLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onExportWebfontKit: (options?: WebfontKitOptions) => Promise<void>;
  onExportProjectArchive: () => void;
  onOpenBuildWorkspace: () => void;
  toast: StudioToast | null;
  onDismissToast: () => void;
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
  onCloseExportModal,
  onUpdateExportConfig,
  onDownloadLocalFont,
  onExportWebfontKit,
  onExportProjectArchive,
  onOpenBuildWorkspace,
  toast,
  onDismissToast,
}: StudioAppModalsProps) {
  const { locale, tr } = useUiLocale();

  return (
    <>
      {newProjectOpen && (
        <Suspense fallback={null}>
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
        <Suspense fallback={null}>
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
        <Suspense fallback={null}>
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
        <Suspense fallback={null}>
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
        <Suspense fallback={null}>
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
        <Suspense fallback={null}>
          <ExportFontModal
            open
            project={activeProject}
            buildingLocalFont={buildingLocalFont}
            onClose={onCloseExportModal}
            onUpdateExportConfig={onUpdateExportConfig}
            onDownloadLocalFont={onDownloadLocalFont}
            onExportWebfontKit={onExportWebfontKit}
            onExportProjectArchive={onExportProjectArchive}
            onOpenBuildWorkspace={onOpenBuildWorkspace}
          />
        </Suspense>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-md px-4 py-2.5 rounded-none border shadow-2xl text-xs flex items-center gap-3 ${
            toast.tone === 'error'
              ? 'bg-[#522026] border-[#7F2D36] text-[#FECACA]'
              : toast.tone === 'warning'
                ? 'bg-[#2C2618] border-[#6B5A2E] text-[#E6C47A]'
                : toast.tone === 'success'
                  ? 'bg-[#1D2817] border-[#4A6B29] text-[#D9F99D]'
                  : 'bg-[#242830] border-[#494F5C] text-[#DCE0E8]'
          }`}
        >
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              data-testid="toast-action-btn"
              onClick={() => {
                toast.action?.onClick();
              }}
              className="px-2 py-1 text-[11px] font-semibold bg-[#10141A] border border-[#8CC63F] text-[#C8F08D] hover:bg-[#1E2B16] hover:text-white rounded-none whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            onClick={onDismissToast}
            aria-label={tr('Dismiss notification', 'إغلاق الإشعار')}
            className="studio-btn p-1 rounded-none cursor-pointer"
          >
            <X weight="fill" className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
