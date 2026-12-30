import { useCallback, useEffect, useRef, useState } from 'react';
import { LatestCompileCoordinator } from '../domain/compileCoordinator';
import type { LocalFontCompileOptions } from '../domain/localFontCompiler';
import type { FontProject, NavigationSection, ProjectSnapshotReason } from '../domain/types';
import type { VariableFontCompileOptions } from '../domain/variable/variableFontCompiler';
import type { WebfontKitOptions } from '../domain/webfontKit';
import { getActiveUiLocale } from '../i18n/uiLocale';
import { isAbortError } from '../services/fontCompilerWorkerClient';
import type {
  LocalFontProofState,
  VariableFontProofState,
} from '../services/localFontProof';
import { getCurrentStudioPreferences } from '../state/StudioPreferencesContext';
import type { StudioToast } from '../state/storeUtils';

interface UseStudioProofControllerParams {
  activeProject: FontProject | null;
  setActiveSection: (section: NavigationSection) => void;
  notify: (tone: StudioToast['tone'], message: string) => void;
  createSnapshot?: (
    label: string,
    projectIdOverride?: string,
    reason?: ProjectSnapshotReason,
  ) => Promise<unknown>;
}

/**
 * Manages live @font-face static proof compilation, Variable Font proof compilation,
 * Webfont Kit ZIP export, latest-wins cancellation of stale builds, and FontFace cleanup.
 */
export function useStudioProofController({
  activeProject,
  setActiveSection,
  notify,
  createSnapshot,
}: UseStudioProofControllerParams) {
  const [localFontProof, setLocalFontProof] = useState<LocalFontProofState | null>(null);
  const [buildingLocalFont, setBuildingLocalFont] = useState(false);
  const [variableFontProof, setVariableFontProof] = useState<VariableFontProofState | null>(null);
  const [buildingVariableFont, setBuildingVariableFont] = useState(false);

  const latestProofRef = useRef<LocalFontProofState | null>(null);
  latestProofRef.current = localFontProof;
  const latestVariableProofRef = useRef<VariableFontProofState | null>(null);
  latestVariableProofRef.current = variableFontProof;

  const localCoordinatorRef = useRef(new LatestCompileCoordinator());
  const variableCoordinatorRef = useRef(new LatestCompileCoordinator());
  const localBuildIsDownloadRef = useRef(false);
  const variableBuildIsDownloadRef = useRef(false);
  const prevProjectIdRef = useRef<string | null>(activeProject?.id ?? null);
  const prevProjectUpdatedAtRef = useRef<string | null>(activeProject?.updatedAt ?? null);

  // Cancel stale in-flight proof builds when switching projects, and release old project's FontFaces
  useEffect(() => {
    const nextProjectId = activeProject?.id ?? null;
    if (prevProjectIdRef.current !== nextProjectId) {
      prevProjectIdRef.current = nextProjectId;
      prevProjectUpdatedAtRef.current = activeProject?.updatedAt ?? null;

      if (localCoordinatorRef.current.cancel()) {
        setBuildingLocalFont(false);
      }
      if (variableCoordinatorRef.current.cancel()) {
        setBuildingVariableFont(false);
      }

      const staleStatic =
        latestProofRef.current && latestProofRef.current.projectId !== nextProjectId
          ? latestProofRef.current
          : null;
      const staleVf =
        latestVariableProofRef.current && latestVariableProofRef.current.projectId !== nextProjectId
          ? latestVariableProofRef.current
          : null;

      if (staleStatic) setLocalFontProof(null);
      if (staleVf) setVariableFontProof(null);
      if (staleStatic || staleVf) {
        void import('../services/localFontProof').then(
          ({ unloadLocalFontProof, unloadVariableFontProof }) => {
            if (staleStatic) unloadLocalFontProof(staleStatic);
            if (staleVf) unloadVariableFontProof(staleVf);
          },
        );
      }
      return;
    }

    // If the user keeps editing while a non-download live proof compile is running,
    // abort the stale compile smoothly so CPU/memory are freed immediately.
    const nextUpdatedAt = activeProject?.updatedAt ?? null;
    if (prevProjectUpdatedAtRef.current !== nextUpdatedAt) {
      prevProjectUpdatedAtRef.current = nextUpdatedAt;
      if (localCoordinatorRef.current.isRunning() && !localBuildIsDownloadRef.current) {
        localCoordinatorRef.current.cancel();
        setBuildingLocalFont(false);
      }
      if (variableCoordinatorRef.current.isRunning() && !variableBuildIsDownloadRef.current) {
        variableCoordinatorRef.current.cancel();
        setBuildingVariableFont(false);
      }
    }
  }, [activeProject?.id, activeProject?.updatedAt]);

  useEffect(() => {
    const localCoord = localCoordinatorRef.current;
    const vfCoord = variableCoordinatorRef.current;
    return () => {
      localCoord.cancel();
      vfCoord.cancel();
      const staticToUnload = latestProofRef.current;
      const vfToUnload = latestVariableProofRef.current;
      if (staticToUnload || vfToUnload) {
        void import('../services/localFontProof').then(
          ({ unloadLocalFontProof, unloadVariableFontProof }) => {
            if (staticToUnload) unloadLocalFontProof(staticToUnload);
            if (vfToUnload) unloadVariableFontProof(vfToUnload);
          },
        );
      }
    };
  }, []);

  const handleBuildLocalProof = useCallback(
    async (options?: {
      download?: boolean;
      openPreview?: boolean;
      compileOptions?: LocalFontCompileOptions;
    }) => {
      if (!activeProject) return;
      const run = localCoordinatorRef.current.beginRun();
      localBuildIsDownloadRef.current = Boolean(options?.download);
      setBuildingLocalFont(true);
      try {
        const { buildAndLoadLocalFontProof, downloadCompiledFont, unloadLocalFontProof } =
          await import('../services/localFontProof');
        if (!run.isCurrent()) return;
        const next = await buildAndLoadLocalFontProof(
          activeProject,
          latestProofRef.current,
          options?.compileOptions,
          run.signal,
        );
        if (!run.isCurrent()) {
          unloadLocalFontProof(next);
          return;
        }
        setLocalFontProof(next);
        if (options?.download && createSnapshot && getCurrentStudioPreferences().persistence.autoSnapshotBeforeExport) {
          const ar = getActiveUiLocale() === 'ar';
          void createSnapshot(
            ar ? `قبل تصدير ${next.result.filename}` : `Before exporting ${next.result.filename}`,
            activeProject.id,
            'auto_before_batch',
          ).catch(() => {});
        }
        if (options?.download) {
          downloadCompiledFont(next.result);
        }
        if (options?.openPreview) {
          setActiveSection('preview');
        }
        const ar = getActiveUiLocale() === 'ar';
        if (next.error) {
          notify(
            'warning',
            ar
              ? `تم بناء ${next.result.filename}، لكن معاينة @font-face أبلغت عن: ${next.error}`
              : `Built ${next.result.filename}, but @font-face reported: ${next.error}`,
          );
        } else {
          const gposTag = next.result.hasGpos
            ? `, GPOS (${next.result.gpos.features.join('/')})`
            : '';
          notify(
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
        if (isAbortError(err) || !run.isCurrent()) return;
        const ar = getActiveUiLocale() === 'ar';
        notify(
          'error',
          err instanceof Error
            ? err.message
            : ar
              ? 'تعذر بناء ملف الخط المحلي.'
              : 'Failed to compile local font binary.',
        );
      } finally {
        if (localCoordinatorRef.current.finish(run.runId)) {
          localBuildIsDownloadRef.current = false;
          setBuildingLocalFont(false);
        }
      }
    },
    [activeProject, createSnapshot, notify, setActiveSection],
  );

  const handleBuildVariableProof = useCallback(
    async (options?: {
      download?: boolean;
      openPreview?: boolean;
      compileOptions?: VariableFontCompileOptions;
    }) => {
      if (!activeProject) return;
      const run = variableCoordinatorRef.current.beginRun();
      variableBuildIsDownloadRef.current = Boolean(options?.download);
      setBuildingVariableFont(true);
      try {
        const { buildAndLoadVariableFontProof, downloadVariableFont, unloadVariableFontProof } =
          await import('../services/localFontProof');
        if (!run.isCurrent()) return;
        const next = await buildAndLoadVariableFontProof(
          activeProject,
          latestVariableProofRef.current,
          options?.compileOptions,
          run.signal,
        );
        if (!run.isCurrent()) {
          unloadVariableFontProof(next);
          return;
        }
        setVariableFontProof(next);
        if (options?.download && createSnapshot && getCurrentStudioPreferences().persistence.autoSnapshotBeforeExport) {
          const ar = getActiveUiLocale() === 'ar';
          void createSnapshot(
            ar ? `قبل تصدير ${next.result.filename}` : `Before exporting ${next.result.filename}`,
            activeProject.id,
            'auto_before_batch',
          ).catch(() => {});
        }
        if (options?.download) {
          downloadVariableFont(next.result);
        }
        if (options?.openPreview) {
          setActiveSection('preview');
        }
        const ar = getActiveUiLocale() === 'ar';
        if (next.error) {
          notify(
            'warning',
            ar
              ? `تم بناء ${next.result.filename}، لكن معاينة الخط المتغير أبلغت عن: ${next.error}`
              : `Built ${next.result.filename}, but Variable Font proof reported: ${next.error}`,
          );
        } else {
          const vfAxes = activeProject.variableFont?.axes ?? [];
          const axesSummary =
            vfAxes.length > 0
              ? vfAxes.map((a) => `${a.tag} ${a.minValue}–${a.maxValue}`).join(' · ')
              : `${next.weightMin}–${next.weightMax}`;
          notify(
            'success',
            options?.download
              ? ar
                ? `تم تصدير الخط المتغير ${next.result.filename} (${next.result.variableGlyphCount} حرفاً متغيراً).`
                : `Exported Variable Font ${next.result.filename} (${next.result.variableGlyphCount} variable glyphs).`
              : ar
                ? `تم تحميل الخط المتغير ${next.result.filename} في المعاينة الحية (${axesSummary}).`
                : `Loaded Variable Font ${next.result.filename} into live preview (${axesSummary}).`,
          );
        }
      } catch (err) {
        if (isAbortError(err) || !run.isCurrent()) return;
        const ar = getActiveUiLocale() === 'ar';
        notify(
          'error',
          err instanceof Error
            ? err.message
            : ar
              ? 'تعذر بناء ملف الخط المتغير.'
              : 'Failed to compile Variable Font binary.',
        );
      } finally {
        if (variableCoordinatorRef.current.finish(run.runId)) {
          variableBuildIsDownloadRef.current = false;
          setBuildingVariableFont(false);
        }
      }
    },
    [activeProject, createSnapshot, notify, setActiveSection],
  );

  const handleExportWebfontKit = useCallback(
    async (options?: WebfontKitOptions) => {
      if (!activeProject) return;
      const run = localCoordinatorRef.current.beginRun();
      localBuildIsDownloadRef.current = true;
      setBuildingLocalFont(true);
      try {
        const [{ buildWebfontKitInWorker }, { downloadWebfontKit }] = await Promise.all([
          import('../services/fontCompilerWorkerClient'),
          import('../services/localFontProof'),
        ]);
        if (!run.isCurrent()) return;
        const kit = await buildWebfontKitInWorker(activeProject, options, run.signal);
        if (!run.isCurrent()) return;
        if (createSnapshot && getCurrentStudioPreferences().persistence.autoSnapshotBeforeExport) {
          const ar = getActiveUiLocale() === 'ar';
          void createSnapshot(
            ar ? `قبل تصدير حزمة ${kit.filename}` : `Before exporting ${kit.filename}`,
            activeProject.id,
            'auto_before_batch',
          ).catch(() => {});
        }
        downloadWebfontKit(kit.zipBytes, kit.filename);
        const ar = getActiveUiLocale() === 'ar';
        notify(
          'success',
          ar
            ? `تم تصدير حزمة خطوط الويب ${kit.filename} (.woff2, .woff, .ttf, .otf, stylesheet.css, specimen.html).`
            : `Exported Webfont Kit ${kit.filename} (.woff2, .woff, .ttf, .otf, stylesheet.css, specimen.html).`,
        );
      } catch (err) {
        if (isAbortError(err) || !run.isCurrent()) return;
        const ar = getActiveUiLocale() === 'ar';
        notify(
          'error',
          err instanceof Error
            ? err.message
            : ar
              ? 'تعذر إنشاء أرشيف حزمة خطوط الويب.'
              : 'Failed to build Webfont Kit archive.',
        );
      } finally {
        if (localCoordinatorRef.current.finish(run.runId)) {
          localBuildIsDownloadRef.current = false;
          setBuildingLocalFont(false);
        }
      }
    },
    [activeProject, createSnapshot, notify],
  );

  return {
    localFontProof,
    buildingLocalFont,
    variableFontProof,
    buildingVariableFont,
    handleBuildLocalProof,
    handleBuildVariableProof,
    handleExportWebfontKit,
  };
}

export type StudioProofController = ReturnType<typeof useStudioProofController>;
