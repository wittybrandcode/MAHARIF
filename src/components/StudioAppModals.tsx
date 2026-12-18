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
import type { VariableFontCompileOptions } from '../domain/variable/variableFontCompiler';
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
  buildingVariableFont?: boolean;
  onCloseExportModal: () => void;
  onUpdateExportConfig: (exportConfig: ProjectExportConfig) => void;
  onDownloadLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onDownloadVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onSyncVariableMasters?: () => void;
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
  buildingVariableFont = false,
  onCloseExportModal,
  onUpdateExportConfig,
  onDownloadLocalFont,
  onDownloadVariableFont,
  onSyncVariableMasters,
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
            buildingVariableFont={buildingVariableFont}
            onClose={onCloseExportModal}
            onUpdateExportConfig={onUpdateExportConfig}
            onDownloadLocalFont={onDownloadLocalFont}
            onDownloadVariableFont={onDownloadVariableFont}
            onSyncVariableMasters={onSyncVariableMasters}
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
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-md px-3.5 py-2.5 rounded-[10px] border backdrop-blur-md shadow-[0_16px_48px_rgba(0,0,0,0.55)] text-xs flex items-center gap-3 ${
            toast.tone === 'error'
              ? 'bg-[#28161A]/95 border-[#F87171]/35 text-[#FECACA]'
              : toast.tone === 'warning'
                ? 'bg-[#241E14]/95 border-[#F59E0B]/35 text-[#FDE68A]'
                : toast.tone === 'success'
                  ? 'bg-[#172116]/95 border-[#8CC63F]/35 text-[#E4F7C5]'
                  : 'bg-[#1A1E26]/95 border-white/[0.12] text-[#E5E9F0]'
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
              className="px-2.5 py-1 text-[11px] font-semibold bg-[#10141A]/90 border border-[#8CC63F]/50 text-[#C8F08D] hover:bg-[#1E2B16] hover:text-white rounded-[5px] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            onClick={onDismissToast}
            aria-label={tr('Dismiss notification', 'إغلاق الإشعار')}
            className="studio-btn p-1 rounded-[5px] cursor-pointer"
          >
            <X weight="regular" className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
