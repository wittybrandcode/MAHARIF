import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalFontCompileOptions } from '../domain/localFontCompiler';
import type { FontProject, NavigationSection, ProjectSnapshotReason } from '../domain/types';
import type { VariableFontCompileOptions } from '../domain/variable/variableFontCompiler';
import type { WebfontKitOptions } from '../domain/webfontKit';
import { getActiveUiLocale } from '../i18n/uiLocale';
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
 * Webfont Kit ZIP export, and blob URL cleanup on unmount.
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

  useEffect(() => {
    return () => {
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
      if (!activeProject || buildingLocalFont) return;
      setBuildingLocalFont(true);
      try {
        const { buildAndLoadLocalFontProof, downloadCompiledFont } = await import(
          '../services/localFontProof'
        );
        const next = await buildAndLoadLocalFontProof(
          activeProject,
          latestProofRef.current,
          options?.compileOptions,
        );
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
        setBuildingLocalFont(false);
      }
    },
    [activeProject, buildingLocalFont, createSnapshot, notify, setActiveSection],
  );

  const handleBuildVariableProof = useCallback(
    async (options?: {
      download?: boolean;
      openPreview?: boolean;
      compileOptions?: VariableFontCompileOptions;
    }) => {
      if (!activeProject || buildingVariableFont) return;
      setBuildingVariableFont(true);
      try {
        const { buildAndLoadVariableFontProof, downloadVariableFont } = await import(
          '../services/localFontProof'
        );
        const next = await buildAndLoadVariableFontProof(
          activeProject,
          latestVariableProofRef.current,
          options?.compileOptions,
        );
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
        setBuildingVariableFont(false);
      }
    },
    [activeProject, buildingVariableFont, createSnapshot, notify, setActiveSection],
  );

  const handleExportWebfontKit = useCallback(
    async (options?: WebfontKitOptions) => {
      if (!activeProject || buildingLocalFont) return;
      setBuildingLocalFont(true);
      try {
        const [{ buildWebfontKitInWorker }, { downloadWebfontKit }] = await Promise.all([
          import('../services/fontCompilerWorkerClient'),
          import('../services/localFontProof'),
        ]);
        const kit = await buildWebfontKitInWorker(activeProject, options);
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
        setBuildingLocalFont(false);
      }
    },
    [activeProject, buildingLocalFont, createSnapshot, notify],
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
