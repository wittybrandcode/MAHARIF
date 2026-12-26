import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getCachedCompiledLocalFormats,
  setCachedCompiledLocalFormats,
} from '../../domain/compiledMatrixCache';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import { applyFoundryProfileToProject } from '../../domain/foundryProfiles';
import type {
  LocalFontCompileOptions,
  LocalFontCompileResult,
  LocalFontFormat,
} from '../../domain/localFontCompiler';
import { computeProjectProgress } from '../../domain/projectFactory';
import type { BuildJob, FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { downloadCommercialSpecimenHtml } from '../../services/commercialSpecimenDownload';
import {
  compileFormatMatrixInWorker,
  isAbortError,
} from '../../services/fontCompilerWorkerClient';
import type { LocalFontProofState } from '../../services/localFontProof';
import {
  shapeTextWithLocalHarfBuzz,
  type LocalHarfBuzzShapeResult,
} from '../../services/localHarfBuzzShaper';
import { useStudioPreferences } from '../../state/StudioPreferencesContext';
import { useRemoteFontEngineController } from './useRemoteFontEngineController';

export function formatExportBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface UseBuildExportControllerParams {
  project: FontProject;
  localFontProof: LocalFontProofState | null;
  onUpsertBuildJob: (job: BuildJob) => void;
  onNotify: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

export function useBuildExportController({
  project,
  localFontProof,
  onUpsertBuildJob,
  onNotify,
}: UseBuildExportControllerParams) {
  const { locale, tr } = useUiLocale();
  const { preferences } = useStudioPreferences();

  const [selectedFoundryProfileId, setSelectedFoundryProfileId] = useState<string>('');
  const selectedFoundryProfile = useMemo(
    () =>
      selectedFoundryProfileId
        ? preferences.foundry.profiles.find((p) => p.id === selectedFoundryProfileId) ?? null
        : null,
    [preferences.foundry.profiles, selectedFoundryProfileId],
  );

  const [localFormat, setLocalFormat] = useState<LocalFontFormat>(
    () => preferences.export.defaultFormat,
  );
  const [includeGpos, setIncludeGpos] = useState(true);
  const [includeLegacyKern, setIncludeLegacyKern] = useState(true);
  const [includeEmptySlots, setIncludeEmptySlots] = useState(false);
  const [inlineProofText, setInlineProofText] = useState(
    () =>
      preferences.preview.defaultSampleText.trim() ||
      'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ، لا إله إلا الله',
  );
  const removeOverlapsOnExport = project.exportConfig?.removeOverlapsOnExport ?? true;
  const enableScreenHinting = project.exportConfig?.enableScreenHinting ?? true;

  const [harfBuzzResult, setHarfBuzzResult] = useState<LocalHarfBuzzShapeResult | null>(null);
  const [harfBuzzLoading, setHarfBuzzLoading] = useState(false);

  const remote = useRemoteFontEngineController({
    project,
    onUpsertBuildJob,
    onNotify,
  });

  const localCompileOptions = useMemo<LocalFontCompileOptions>(
    () => ({
      format: localFormat,
      includeGdef: true,
      includeGpos,
      includeLegacyKern,
      includeEmptySlots,
      removeOverlapsOnExport,
      enableScreenHinting,
      foundryProfile: selectedFoundryProfile,
    }),
    [
      localFormat,
      includeGpos,
      includeLegacyKern,
      includeEmptySlots,
      removeOverlapsOnExport,
      enableScreenHinting,
      selectedFoundryProfile,
    ],
  );

  const matrixBaseOptions = useMemo(
    () => ({
      includeGdef: true,
      includeGpos,
      includeLegacyKern,
      includeEmptySlots,
      removeOverlapsOnExport,
      enableScreenHinting,
      foundryProfile: selectedFoundryProfile,
    }),
    [
      includeEmptySlots,
      includeGpos,
      includeLegacyKern,
      removeOverlapsOnExport,
      enableScreenHinting,
      selectedFoundryProfile,
    ],
  );

  const [formatMatrix, setFormatMatrix] = useState<{
    otf: LocalFontCompileResult | null;
    ttf: LocalFontCompileResult | null;
    woff: LocalFontCompileResult | null;
    woff2: LocalFontCompileResult | null;
  }>(() => {
    const cached = getCachedCompiledLocalFormats(project, matrixBaseOptions);
    return cached ?? { otf: null, ttf: null, woff: null, woff2: null };
  });

  useEffect(() => {
    const cached = getCachedCompiledLocalFormats(project, matrixBaseOptions);
    if (cached) {
      setFormatMatrix(cached);
      return;
    }

    const controller = new AbortController();
    setFormatMatrix({ otf: null, ttf: null, woff: null, woff2: null });

    compileFormatMatrixInWorker(project, matrixBaseOptions, {
      signal: controller.signal,
      onFormatReady: (format, result) => {
        if (controller.signal.aborted) return;
        setFormatMatrix((prev) => ({ ...prev, [format]: result }));
      },
    })
      .then((complete) => {
        if (controller.signal.aborted) return;
        setCachedCompiledLocalFormats(project, matrixBaseOptions, complete);
        setFormatMatrix(complete);
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        console.error('[BuildExportView] Failed to compile format matrix:', err);
      });

    return () => {
      controller.abort();
    };
  }, [matrixBaseOptions, project]);

  const activeCompiledBinary =
    formatMatrix[localFormat] ??
    formatMatrix.otf ??
    formatMatrix.ttf ??
    formatMatrix.woff ??
    formatMatrix.woff2;

  useEffect(() => {
    if (!activeCompiledBinary || !inlineProofText.trim()) {
      setHarfBuzzResult(null);
      setHarfBuzzLoading(false);
      return;
    }

    let cancelled = false;
    setHarfBuzzLoading(true);
    const timer = window.setTimeout(() => {
      shapeTextWithLocalHarfBuzz(activeCompiledBinary.bytes, inlineProofText)
        .then((res) => {
          if (!cancelled) {
            setHarfBuzzResult(res);
            setHarfBuzzLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setHarfBuzzResult(null);
            setHarfBuzzLoading(false);
          }
        });
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeCompiledBinary, inlineProofText]);

  const progress = useMemo(() => computeProjectProgress(project), [project]);
  const outlinedGlyphCount = useMemo(() => {
    const glyphsById = buildGlyphLookupMap(project.glyphs);
    return project.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById)).length;
  }, [project.glyphs]);
  const liveSpineGlyphCount = useMemo(
    () => project.glyphs.filter((g) => (g.asset?.liveSpines?.length ?? 0) > 0).length,
    [project.glyphs],
  );
  const activeProofForProject =
    localFontProof && localFontProof.projectId === project.id ? localFontProof : null;
  const isLocalProofStale =
    activeProofForProject !== null && activeProofForProject.builtForUpdatedAt !== project.updatedAt;

  const handleDownloadCommercialSpecimen = useCallback(() => {
    const effectiveProject = selectedFoundryProfile
      ? applyFoundryProfileToProject(project, selectedFoundryProfile)
      : project;
    const filename = downloadCommercialSpecimenHtml(effectiveProject, {
      locale,
      woff2Bytes: formatMatrix.woff2?.bytes,
      ttfBytes: formatMatrix.ttf?.bytes,
    });
    onNotify(
      'success',
      tr(
        `Exported print-ready commercial specimen (${filename}). Open & print to save PDF.`,
        `تم تصدير العينة الطباعية التجارية (${filename}). افتحها واختر طباعة لحفظها بصيغة PDF.`,
      ),
    );
  }, [
    formatMatrix.ttf?.bytes,
    formatMatrix.woff2?.bytes,
    locale,
    onNotify,
    project,
    selectedFoundryProfile,
    tr,
  ]);

  return {
    selectedFoundryProfileId,
    setSelectedFoundryProfileId,
    selectedFoundryProfile,
    localFormat,
    setLocalFormat,
    includeGpos,
    setIncludeGpos,
    includeLegacyKern,
    setIncludeLegacyKern,
    includeEmptySlots,
    setIncludeEmptySlots,
    removeOverlapsOnExport,
    enableScreenHinting,
    inlineProofText,
    setInlineProofText,
    localCompileOptions,
    formatMatrix,
    activeCompiledBinary,
    harfBuzzResult,
    harfBuzzLoading,
    progress,
    outlinedGlyphCount,
    liveSpineGlyphCount,
    activeProofForProject,
    isLocalProofStale,
    ...remote,
    handleDownloadCommercialSpecimen,
  };
}
