import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal } from '@phosphor-icons/react';
import type { BatchAutoFixReport } from '../domain/batchAutoFix';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../domain/componentResolver';
import type { LocalFontCompileOptions, LocalFontCompileResult, LocalFontFormat } from '../domain/localFontCompiler';
import { computeProjectProgress } from '../domain/projectFactory';
import { WEIGHT_VARIANT_PRESETS } from '../domain/vector/liveSpineSync';
import type {
  BuildArtifact,
  BuildJob,
  FontProject,
  NavigationSection,
  ProjectExportConfig,
  ProjectValidationConfig,
  ValidationFixActionId,
  ValidationProfileId,
  ValidationSeverity,
} from '../domain/types';
import {
  buildValidationReportJson,
  buildValidationReportMarkdown,
  evaluateProjectReadiness,
  runBinaryAndHarfBuzzSmokeAudit,
  type BinarySmokeReport,
  type TargetedValidationFixResult,
} from '../domain/validation';
import {
  getCachedCompiledLocalFormats,
  setCachedCompiledLocalFormats,
} from '../domain/compiledMatrixCache';
import type { WebfontKitOptions } from '../domain/webfontKit';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { formatErrorCount } from '../i18n/arabicFormatting';
import { useUiLocale } from '../i18n/uiLocale';
import {
  compileFormatMatrixInWorker,
  isAbortError,
} from '../services/fontCompilerWorkerClient';
import type { LocalFontProofState } from '../services/localFontProof';
import {
  shapeTextWithLocalHarfBuzz,
  type LocalHarfBuzzShapeResult,
} from '../services/localHarfBuzzShaper';
import {
  FontEngineClientError,
  fontEngineClient,
  type FontEngineServiceStatus,
  type RemoteValidationResponse,
  type ShapeTestResponse,
} from '../services/fontEngineClient';
import { BuildValidationCard } from './export/BuildValidationCard';
import { LocalFontExportPanel } from './export/LocalFontExportPanel';
import { RemoteFontEnginePanel } from './export/RemoteFontEnginePanel';
import { SplitPaneContainer } from './ui/SplitPaneContainer';
import { VariableFontSetupPanel } from './variable/VariableFontSetupPanel';
import type { VariableFontCompileOptions } from '../domain/variable/variableFontCompiler';

interface BuildExportViewProps {
  project: FontProject;
  localFontProof: LocalFontProofState | null;
  buildingLocalFont: boolean;
  buildingVariableFont?: boolean;
  onUpdateExportConfig: (exportConfig: ProjectExportConfig) => void;
  onUpdateValidationConfig?: (validationConfig: ProjectValidationConfig) => void;
  onBuildAndDownloadLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onBuildAndPreviewLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onSyncVariableMasters?: () => void;
  onToggleContrastAxis?: (enable: boolean) => void;
  onBuildAndPreviewVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onDownloadVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onExportWebfontKit: (options?: WebfontKitOptions) => Promise<void>;
  onExportProjectArchive: () => void;
  onNavigate: (section: NavigationSection) => void;
  onOpenGlyph: (glyphId: string) => void;
  onBatchAutoFix?: () => BatchAutoFixReport | null;
  onApplyTargetedFix?: (
    fixAction: ValidationFixActionId,
    targetGlyphIds?: string[],
  ) => TargetedValidationFixResult | null;
  onCreateWeightVariant?: (options: {
    styleName: string;
    weightMultiplier: number;
    openAfterCreate?: boolean;
  }) => Promise<FontProject | null>;
  onUpsertBuildJob: (job: BuildJob) => void;
  onNotify: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

const HARFBUZZ_TEST_PHRASES = ['بسم الله الرحمن الرحيم'];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BuildExportView({
  project,
  localFontProof,
  buildingLocalFont,
  buildingVariableFont = false,
  onUpdateExportConfig,
  onUpdateValidationConfig,
  onBuildAndDownloadLocalFont,
  onBuildAndPreviewLocalFont,
  onSyncVariableMasters,
  onToggleContrastAxis,
  onBuildAndPreviewVariableFont,
  onDownloadVariableFont,
  onExportWebfontKit,
  onExportProjectArchive,
  onNavigate,
  onOpenGlyph,
  onBatchAutoFix,
  onApplyTargetedFix,
  onCreateWeightVariant,
  onUpsertBuildJob,
  onNotify,
}: BuildExportViewProps) {
  const { locale, tr } = useUiLocale();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');
  const [creatingWeightId, setCreatingWeightId] = useState<string | null>(null);
  const [openVariantAfterCreate, setOpenVariantAfterCreate] = useState(false);
  const [serviceStatus, setServiceStatus] = useState<FontEngineServiceStatus | null>(null);
  const [lastAutoFixReport, setLastAutoFixReport] = useState<BatchAutoFixReport | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [showAdvancedServer, setShowAdvancedServer] = useState(false);

  const [severityFilter, setSeverityFilter] = useState<'all' | ValidationSeverity>('all');
  const [showValidationDetails, setShowValidationDetails] = useState(true);

  const [localFormat, setLocalFormat] = useState<LocalFontFormat>('otf');
  const [includeGpos, setIncludeGpos] = useState(true);
  const [includeLegacyKern, setIncludeLegacyKern] = useState(true);
  const [includeEmptySlots, setIncludeEmptySlots] = useState(false);
  const [inlineProofText, setInlineProofText] = useState('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ، لا إله إلا الله');

  const removeOverlapsOnExport = project.exportConfig?.removeOverlapsOnExport ?? true;

  const [formatOtf, setFormatOtf] = useState(true);
  const [formatTtf, setFormatTtf] = useState(true);

  const [submittingBuild, setSubmittingBuild] = useState(false);
  const [activePollingJobId, setActivePollingJobId] = useState<string | null>(null);

  const localCompileOptions = useMemo<LocalFontCompileOptions>(
    () => ({
      format: localFormat,
      includeGdef: true,
      includeGpos,
      includeLegacyKern,
      includeEmptySlots,
      removeOverlapsOnExport,
    }),
    [localFormat, includeGpos, includeLegacyKern, includeEmptySlots, removeOverlapsOnExport],
  );

  const [validatingRemote, setValidatingRemote] = useState(false);
  const [remoteValidation, setRemoteValidation] = useState<RemoteValidationResponse | null>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  const [shapeTestText, setShapeTestText] = useState(HARFBUZZ_TEST_PHRASES[0]);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>('');
  const [runningShapeTest, setRunningShapeTest] = useState(false);
  const [shapeTestResult, setShapeTestResult] = useState<ShapeTestResponse | null>(null);
  const [shapeTestError, setShapeTestError] = useState<string | null>(null);
  const [harfBuzzResult, setHarfBuzzResult] = useState<LocalHarfBuzzShapeResult | null>(null);
  const [harfBuzzLoading, setHarfBuzzLoading] = useState(false);
  const [binarySmokeReport, setBinarySmokeReport] = useState<BinarySmokeReport | null>(null);
  const [binarySmokeRunning, setBinarySmokeRunning] = useState(false);
  const [smokeRunNonce, setSmokeRunNonce] = useState(0);

  const progress = useMemo(() => computeProjectProgress(project), [project]);
  const activeValidationConfig: ProjectValidationConfig = useMemo(
    () =>
      project.validationConfig ?? {
        profile: 'webfont',
        mutedKeys: [],
      },
    [project.validationConfig],
  );
  const readiness = useMemo(
    () =>
      evaluateProjectReadiness(project, {
        locale,
        profile: activeValidationConfig.profile,
        mutedKeys: activeValidationConfig.mutedKeys,
        binarySmokeReport,
      }),
    [activeValidationConfig.mutedKeys, activeValidationConfig.profile, binarySmokeReport, locale, project],
  );
  const blockingErrors = readiness.counts.error;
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
    activeProofForProject !== null &&
    activeProofForProject.builtForUpdatedAt !== project.updatedAt;

  const matrixBaseOptions = useMemo(
    () => ({
      includeGdef: true,
      includeGpos,
      includeLegacyKern,
      includeEmptySlots,
      removeOverlapsOnExport,
    }),
    [includeEmptySlots, includeGpos, includeLegacyKern, removeOverlapsOnExport],
  );

  const [asyncFormatMatrix, setAsyncFormatMatrix] = useState<{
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
      setAsyncFormatMatrix(cached);
      return;
    }

    const controller = new AbortController();
    setAsyncFormatMatrix({ otf: null, ttf: null, woff: null, woff2: null });

    compileFormatMatrixInWorker(project, matrixBaseOptions, {
      signal: controller.signal,
      onFormatReady: (format, result) => {
        if (controller.signal.aborted) return;
        setAsyncFormatMatrix((prev) => ({ ...prev, [format]: result }));
      },
    })
      .then((complete) => {
        if (controller.signal.aborted) return;
        setCachedCompiledLocalFormats(project, matrixBaseOptions, complete);
        setAsyncFormatMatrix(complete);
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        console.error('[BuildExportView] Failed to compile format matrix:', err);
      });

    return () => {
      controller.abort();
    };
  }, [matrixBaseOptions, project]);

  const formatMatrix = asyncFormatMatrix;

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

  // Automated Post-Compile SFNT + HarfBuzz Smoke Gate
  useEffect(() => {
    if (!activeCompiledBinary) {
      setBinarySmokeReport(null);
      setBinarySmokeRunning(false);
      return;
    }

    let cancelled = false;
    setBinarySmokeRunning(true);
    const formatLabel = localFormat.toUpperCase();
    const timer = window.setTimeout(() => {
      runBinaryAndHarfBuzzSmokeAudit(
        activeCompiledBinary.bytes,
        project,
        (bytes, text) => shapeTextWithLocalHarfBuzz(bytes, text),
        { locale, formatLabel },
      )
        .then((report) => {
          if (!cancelled) {
            setBinarySmokeReport(report);
            setBinarySmokeRunning(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setBinarySmokeRunning(false);
          }
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeCompiledBinary, localFormat, locale, project, smokeRunNonce]);

  const handleSelectProfile = useCallback(
    (nextProfile: ValidationProfileId) => {
      if (!onUpdateValidationConfig) return;
      onUpdateValidationConfig({
        ...activeValidationConfig,
        profile: nextProfile,
      });
    },
    [activeValidationConfig, onUpdateValidationConfig],
  );

  const handleMuteKey = useCallback(
    (key: string) => {
      if (!onUpdateValidationConfig) return;
      if (activeValidationConfig.mutedKeys.includes(key)) return;
      onUpdateValidationConfig({
        ...activeValidationConfig,
        mutedKeys: [...activeValidationConfig.mutedKeys, key],
      });
    },
    [activeValidationConfig, onUpdateValidationConfig],
  );

  const handleUnmuteKey = useCallback(
    (key: string) => {
      if (!onUpdateValidationConfig) return;
      onUpdateValidationConfig({
        ...activeValidationConfig,
        mutedKeys: activeValidationConfig.mutedKeys.filter((k) => k !== key),
      });
    },
    [activeValidationConfig, onUpdateValidationConfig],
  );

  const handleUnmuteAll = useCallback(() => {
    if (!onUpdateValidationConfig) return;
    onUpdateValidationConfig({
      ...activeValidationConfig,
      mutedKeys: [],
    });
  }, [activeValidationConfig, onUpdateValidationConfig]);

  const handleExportQaReport = useCallback(
    (format: 'json' | 'md') => {
      const content =
        format === 'json'
          ? buildValidationReportJson(project, readiness, binarySmokeReport)
          : buildValidationReportMarkdown(project, readiness, binarySmokeReport, locale);
      const mime = format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8';
      const slug = (project.metadata.familyName || 'maharif-font')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const filename = `${slug || 'maharif-font'}-qa-report.${format}`;
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify(
        'success',
        tr(
          `Exported QA readiness report (${filename}).`,
          `تم تصدير تقرير فحص الجاهزية (${filename}).`,
        ),
      );
    },
    [binarySmokeReport, locale, onNotify, project, readiness, tr],
  );

  const selectedFormats = useMemo<Array<'otf' | 'ttf'>>(() => {
    const out: Array<'otf' | 'ttf'> = [];
    if (formatOtf) out.push('otf');
    if (formatTtf) out.push('ttf');
    return out;
  }, [formatOtf, formatTtf]);

  const realArtifacts = useMemo<BuildArtifact[]>(() => {
    const collected: BuildArtifact[] = [];
    for (const job of project.buildJobs) {
      if (job.status === 'completed' && !job.isMock) {
        for (const art of job.artifacts) {
          collected.push(art);
        }
      }
    }
    return collected;
  }, [project.buildJobs]);

  useEffect(() => {
    if (!selectedArtifactId && realArtifacts.length > 0) {
      setSelectedArtifactId(realArtifacts[0].id);
    }
  }, [realArtifacts, selectedArtifactId]);

  const refreshStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const next = await fontEngineClient.getServiceStatus();
      setServiceStatus(next);
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const pollTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!activePollingJobId) return;

    let cancelled = false;
    const pollOnce = async () => {
      try {
        const latest = await fontEngineClient.getBuildJob(activePollingJobId);
        if (cancelled) return;
        onUpsertBuildJob(latest);

        if (
          latest.status === 'completed' ||
          latest.status === 'failed' ||
          latest.status === 'unavailable'
        ) {
          setActivePollingJobId(null);
          if (latest.status === 'completed' && !latest.isMock && latest.artifacts.length > 0) {
            onNotify(
              'success',
              tr(
                `Compiled ${latest.artifacts.length} artifact${latest.artifacts.length === 1 ? '' : 's'}.`,
                `تم بناء ${latest.artifacts.length} مخرجات.`,
              ),
            );
          } else if (latest.isMock) {
            onNotify('warning', tr('Dry-run completed.', 'اكتمل التشغيل التجريبي.'));
          } else if (latest.status === 'failed') {
            onNotify('error', latest.message || tr('Build failed.', 'فشل البناء.'));
          }
          return;
        }

        pollTimerRef.current = window.setTimeout(() => {
          void pollOnce();
        }, 450);
      } catch (err) {
        if (cancelled) return;
        setActivePollingJobId(null);
        const msg =
          err instanceof Error
            ? err.message
            : tr('Lost connection while polling build job.', 'انقطع الاتصال أثناء متابعة عملية البناء.');
        onNotify('error', msg);
      }
    };

    pollTimerRef.current = window.setTimeout(() => {
      void pollOnce();
    }, 350);

    return () => {
      cancelled = true;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, [activePollingJobId, onNotify, onUpsertBuildJob, tr]);

  const handleRunRemoteValidation = async () => {
    setValidatingRemote(true);
    setRemoteError(null);
    try {
      const result = await fontEngineClient.validateProjectRemote(project);
      setRemoteValidation(result);
      onNotify(
        result.valid ? 'success' : 'warning',
        tr(`${result.issues.length} findings`, `${result.issues.length} ملاحظات`),
      );
    } catch (err) {
      const msg =
        err instanceof FontEngineClientError || err instanceof Error
          ? err.message
          : tr('Engine validation unavailable.', 'فحص المحرك غير متاح.');
      setRemoteError(msg);
      setRemoteValidation(null);
    } finally {
      setValidatingRemote(false);
    }
  };

  const handleSubmitBuild = async () => {
    if (selectedFormats.length === 0) return;
    setSubmittingBuild(true);
    try {
      const job = await fontEngineClient.submitBuildJob(project, selectedFormats);
      onUpsertBuildJob(job);
      if (
        job.status === 'queued' ||
        job.status === 'validating' ||
        job.status === 'compiling' ||
        job.status === 'shaping_test'
      ) {
        setActivePollingJobId(job.id);
      }
    } catch (err) {
      const msg =
        err instanceof FontEngineClientError || err instanceof Error
          ? err.message
          : tr('Build rejected.', 'تم رفض عملية البناء.');
      onNotify('error', msg);
    } finally {
      setSubmittingBuild(false);
    }
  };

  const handleRunShapeTest = async () => {
    if (!selectedArtifactId) return;
    setRunningShapeTest(true);
    setShapeTestError(null);
    try {
      const result = await fontEngineClient.shapeTest({
        artifactId: selectedArtifactId,
        text: shapeTestText,
        script: 'arab',
        direction: 'rtl',
      });
      setShapeTestResult(result);
    } catch (err) {
      const msg =
        err instanceof FontEngineClientError || err instanceof Error
          ? err.message
          : tr('Shape test failed.', 'فشل اختبار الربط.');
      setShapeTestError(msg);
      setShapeTestResult(null);
    } finally {
      setRunningShapeTest(false);
    }
  };

  const serviceAvailable = serviceStatus?.available === true;
  const isMockMode = serviceStatus?.mode === 'mock_ui_dev';
  const isConnected = serviceStatus?.mode === 'connected';
  const buildBlockedByValidation = blockingErrors > 0;
  const canSubmitBuild =
    serviceAvailable &&
    !buildBlockedByValidation &&
    selectedFormats.length > 0 &&
    !submittingBuild &&
    activePollingJobId === null;

  const isEngineConfigured = isConnected || isMockMode;
  const shouldShowServerSection = isEngineConfigured || showAdvancedServer;
  const validationExpanded = showValidationDetails;

  const primaryCompilerColumn = (
    <div className="min-w-0 xl:h-full xl:overflow-y-auto p-4 space-y-4 bg-[#14171D]">
      <LocalFontExportPanel
        project={project}
        outlinedGlyphCount={outlinedGlyphCount}
        totalGlyphCount={project.glyphs.length}
        blockingErrors={blockingErrors}
        localFormat={localFormat}
        includeGpos={includeGpos}
        includeLegacyKern={includeLegacyKern}
        includeEmptySlots={includeEmptySlots}
        removeOverlapsOnExport={removeOverlapsOnExport}
        inlineProofText={inlineProofText}
        buildingLocalFont={buildingLocalFont}
        activeProofForProject={activeProofForProject}
        isLocalProofStale={isLocalProofStale}
        formatMatrix={formatMatrix}
        localCompileOptions={localCompileOptions}
        harfBuzzResult={harfBuzzResult}
        harfBuzzLoading={harfBuzzLoading}
        isRemoteServerConnected={isConnected}
        formatBytes={formatBytes}
        onSetLocalFormat={setLocalFormat}
        onSetIncludeGpos={setIncludeGpos}
        onSetIncludeLegacyKern={setIncludeLegacyKern}
        onSetIncludeEmptySlots={setIncludeEmptySlots}
        onSetRemoveOverlapsOnExport={(next) =>
          onUpdateExportConfig({ removeOverlapsOnExport: next })
        }
        onSetInlineProofText={setInlineProofText}
        onBuildAndDownloadLocalFont={onBuildAndDownloadLocalFont}
        onBuildAndPreviewLocalFont={onBuildAndPreviewLocalFont}
        onExportWebfontKit={onExportWebfontKit}
        onExportProjectArchive={onExportProjectArchive}
      />

      <VariableFontSetupPanel
        project={project}
        staticWoff2Bytes={formatMatrix.woff2?.bytes.byteLength ?? null}
        buildingVariableFont={buildingVariableFont}
        formatBytes={formatBytes}
        onSyncVariableMasters={onSyncVariableMasters}
        onToggleContrastAxis={onToggleContrastAxis}
        onBuildAndPreviewVariableFont={onBuildAndPreviewVariableFont}
        onDownloadVariableFont={onDownloadVariableFont}
      />

      {/* Weight Family Generator from Live Variable Spines */}
      {onCreateWeightVariant && (
        <section
          data-testid="build-weight-family-generator"
          className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal weight="bold" className="w-4 h-4 text-[#A8B0BE] shrink-0" />
              <div>
                <h2 className="text-[12.5px] font-semibold text-[#F5F7FA]">
                  {tr('Weight Family Generator (Live Spines)', 'مولّد أوزان العائلة (من السبلاين الحي)')}
                </h2>
                <p className="text-[11px] text-[#7D8594] mt-0.5">
                  {liveSpineGlyphCount > 0
                    ? tr(
                        `Clone this project into new Light, Medium, Bold, or Black weights with auto-rebalanced spacing (${liveSpineGlyphCount} live-spine glyphs).`,
                        `أنشئ أوزان خفيف، متوسط، عريض، أو سميك بنقرة واحدة مع ضبط تلقائي للمسافات (${liveSpineGlyphCount} حرفاً بالسبلاين الحي).`,
                      )
                    : tr(
                        'Draw strokes with the Live Variable Spine tool to generate Light/Bold weight variants in 1 click.',
                        'ارسم الحروف بأداة السبلاين الحي المتغير لتتمكن من توليد أوزان خفيف وعريض تلقائياً بنقرة واحدة.',
                      )}
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#A8B0BE] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={openVariantAfterCreate}
                onChange={(e) => setOpenVariantAfterCreate(e.target.checked)}
                className="accent-[#8CC63F]"
              />
              <span>{tr('Open immediately', 'فتح الوزن فوراً')}</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {WEIGHT_VARIANT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`generate-weight-${preset.id}`}
                disabled={liveSpineGlyphCount === 0 || creatingWeightId !== null}
                onClick={async () => {
                  setCreatingWeightId(preset.id);
                  try {
                    await onCreateWeightVariant({
                      styleName: preset.styleName,
                      weightMultiplier: preset.multiplier,
                      openAfterCreate: openVariantAfterCreate,
                    });
                  } finally {
                    setCreatingWeightId(null);
                  }
                }}
                className="bg-[#14171D] border border-white/[0.07] hover:border-white/[0.18] hover:bg-[#1E232D] py-2.5 px-3 text-start flex flex-col gap-0.5 rounded-[6px] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="text-xs font-semibold text-[#F5F7FA]">
                  {creatingWeightId === preset.id
                    ? tr('Creating…', 'جارٍ الإنشاء…')
                    : locale === 'ar'
                      ? preset.labelAr
                      : preset.styleName}
                </span>
                <span dir="ltr" className="text-[10.5px] font-mono text-[#A8B0BE] tabular-nums">
                  ×{preset.multiplier}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );

  const secondaryValidationColumn = (
    <div className="min-w-0 xl:h-full xl:overflow-y-auto p-4 space-y-4 bg-[#161920] border-t border-white/[0.07] xl:border-t-0">
      <BuildValidationCard
        readiness={readiness}
        mutedKeys={activeValidationConfig.mutedKeys}
        severityFilter={severityFilter}
        validationExpanded={validationExpanded}
        lastAutoFixReport={lastAutoFixReport}
        binarySmokeReport={binarySmokeReport}
        binarySmokeRunning={binarySmokeRunning}
        canRunBinarySmoke={Boolean(activeCompiledBinary)}
        onRerunBinarySmoke={() => setSmokeRunNonce((n) => n + 1)}
        onSelectProfile={onUpdateValidationConfig ? handleSelectProfile : undefined}
        onMuteKey={onUpdateValidationConfig ? handleMuteKey : undefined}
        onUnmuteKey={onUpdateValidationConfig ? handleUnmuteKey : undefined}
        onUnmuteAll={onUpdateValidationConfig ? handleUnmuteAll : undefined}
        onApplyTargetedFix={onApplyTargetedFix}
        onExportReport={handleExportQaReport}
        onBatchAutoFix={
          onBatchAutoFix
            ? () => {
                const report = onBatchAutoFix();
                if (report) {
                  setLastAutoFixReport(report);
                }
              }
            : undefined
        }
        onDismissAutoFixReport={() => setLastAutoFixReport(null)}
        onSelectFilter={(nextFilter) => {
          setSeverityFilter(nextFilter);
          setShowValidationDetails(true);
        }}
        onToggleExpanded={() => setShowValidationDetails((prev) => !prev)}
        onNavigate={onNavigate}
        onOpenGlyph={onOpenGlyph}
      />

      <RemoteFontEnginePanel
        shouldShowServerSection={shouldShowServerSection}
        showAdvancedServer={showAdvancedServer}
        isEngineConfigured={isEngineConfigured}
        isConnected={isConnected}
        isMockMode={isMockMode}
        checkingStatus={checkingStatus}
        requiredReady={progress.requiredReady}
        requiredTotal={progress.requiredTotal}
        blockingErrors={blockingErrors}
        formatOtf={formatOtf}
        formatTtf={formatTtf}
        canSubmitBuild={canSubmitBuild}
        submittingBuild={submittingBuild}
        activePollingJobId={activePollingJobId}
        validatingRemote={validatingRemote}
        remoteError={remoteError}
        remoteValidation={remoteValidation}
        realArtifacts={realArtifacts}
        selectedArtifactId={selectedArtifactId}
        shapeTestText={shapeTestText}
        runningShapeTest={runningShapeTest}
        shapeTestError={shapeTestError}
        shapeTestResult={shapeTestResult}
        buildJobs={project.buildJobs}
        onSetShowAdvancedServer={setShowAdvancedServer}
        onRefreshStatus={() => void refreshStatus()}
        onSetFormatOtf={setFormatOtf}
        onSetFormatTtf={setFormatTtf}
        onSubmitBuild={() => void handleSubmitBuild()}
        onRunRemoteValidation={() => void handleRunRemoteValidation()}
        onSetSelectedArtifactId={setSelectedArtifactId}
        onSetShapeTestText={setShapeTestText}
        onRunShapeTest={() => void handleRunShapeTest()}
      />
    </div>
  );

  return (
    <div
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#14171D]"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      {/* Slim Desktop Console Header */}
      <div className="shrink-0 px-5 py-2.5 bg-[#171B22] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3 min-w-0">
          <h1 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#F5F7FA] whitespace-nowrap">
            {tr('Build & Export', 'البناء والتصدير')}
          </h1>
          <p className="text-[11px] text-[#7D8594] flex flex-wrap items-center gap-x-1.5">
            <span dir="ltr" className="font-mono tabular-nums">
              {project.metadata.familyName} {project.metadata.styleName} · v{project.metadata.version} ·{' '}
              {project.metrics.unitsPerEm} UPM
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span dir="ltr" className="font-mono tabular-nums text-[#A8B0BE]">
                {outlinedGlyphCount}/{project.glyphs.length}
              </span>{' '}
              {tr('drawn', 'مرسوم')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => setShowValidationDetails(true)}
            className={`text-[11px] font-medium cursor-pointer hover:underline ${
              blockingErrors > 0 ? 'text-[#F2C97D]' : 'text-[#A8DC63]'
            }`}
          >
            {blockingErrors > 0
              ? formatErrorCount(blockingErrors, locale, 'validation')
              : tr('Validation ready', 'الفحص مكتمل')}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="studio-btn h-[26px] px-2.5 text-[11px] font-medium rounded-[5px] transition-colors cursor-pointer whitespace-nowrap"
          >
            {tr('Font Info & Metadata', 'بيانات الخط')}
          </button>
        </div>
      </div>

      {/* Edge-to-Edge 2-Column Desktop Build Console */}
      {isDesktopXl ? (
        <SplitPaneContainer
          storageKey="maharif-split-build-console"
          testId="split-build-console"
          direction="horizontal"
          primarySide="end"
          defaultPrimarySize={460}
          minPrimarySize={340}
          maxPrimarySize={680}
          collapsible
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          secondary={primaryCompilerColumn}
          primary={secondaryValidationColumn}
        />
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto">
          {primaryCompilerColumn}
          {secondaryValidationColumn}
        </div>
      )}
    </div>
  );
}
