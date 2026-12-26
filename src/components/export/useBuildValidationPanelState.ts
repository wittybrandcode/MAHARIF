import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BatchAutoFixReport } from '../../domain/batchAutoFix';
import type { LocalFontCompileResult, LocalFontFormat } from '../../domain/localFontCompiler';
import type {
  FontProject,
  ProjectValidationConfig,
  ValidationProfileId,
  ValidationSeverity,
} from '../../domain/types';
import {
  buildValidationReportJson,
  buildValidationReportMarkdown,
  evaluateProjectReadiness,
  runBinaryAndHarfBuzzSmokeAudit,
  type BinarySmokeReport,
} from '../../domain/validation';
import { useUiLocale } from '../../i18n/uiLocale';
import { downloadTextFile } from '../../services/fileDownloadService';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';

interface UseBuildValidationPanelStateParams {
  project: FontProject;
  localFormat: LocalFontFormat;
  activeCompiledBinary: LocalFontCompileResult | null;
  onUpdateValidationConfig?: (validationConfig: ProjectValidationConfig) => void;
  onBatchAutoFix?: () => BatchAutoFixReport | null;
  onUndoBatchAutoFix?: () => boolean;
  onNotify: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

export function useBuildValidationPanelState({
  project,
  localFormat,
  activeCompiledBinary,
  onUpdateValidationConfig,
  onBatchAutoFix,
  onUndoBatchAutoFix,
  onNotify,
}: UseBuildValidationPanelStateParams) {
  const { locale, tr } = useUiLocale();
  const [severityFilter, setSeverityFilter] = useState<'all' | ValidationSeverity>('all');
  const [showValidationDetails, setShowValidationDetails] = useState(true);
  const [lastAutoFixReport, setLastAutoFixReport] = useState<BatchAutoFixReport | null>(null);
  const [binarySmokeReport, setBinarySmokeReport] = useState<BinarySmokeReport | null>(null);
  const [binarySmokeRunning, setBinarySmokeRunning] = useState(false);
  const [smokeRunNonce, setSmokeRunNonce] = useState(0);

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
      onUpdateValidationConfig({ ...activeValidationConfig, profile: nextProfile });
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
    onUpdateValidationConfig({ ...activeValidationConfig, mutedKeys: [] });
  }, [activeValidationConfig, onUpdateValidationConfig]);

  const handleExportQaReport = useCallback(
    (format: 'json' | 'md') => {
      const content =
        format === 'json'
          ? buildValidationReportJson(project, readiness, binarySmokeReport)
          : buildValidationReportMarkdown(project, readiness, binarySmokeReport, locale);
      const mime =
        format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8';
      const slug = (project.metadata.familyName || 'maharif-font')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const filename = `${slug || 'maharif-font'}-qa-report.${format}`;
      downloadTextFile(content, filename, mime);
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

  useEffect(() => {
    setLastAutoFixReport(null);
  }, [project.id]);

  const handleRunBatchAutoFix = useCallback(() => {
    if (!onBatchAutoFix) return;
    const report = onBatchAutoFix();
    if (report) setLastAutoFixReport(report);
  }, [onBatchAutoFix]);

  const handleUndoBatchAutoFix = useCallback(() => {
    if (!onUndoBatchAutoFix) return;
    const restored = onUndoBatchAutoFix();
    if (restored) setLastAutoFixReport(null);
  }, [onUndoBatchAutoFix]);

  return {
    activeValidationConfig,
    readiness,
    blockingErrors: readiness.counts.error,
    severityFilter,
    setSeverityFilter,
    showValidationDetails,
    setShowValidationDetails,
    lastAutoFixReport,
    setLastAutoFixReport,
    binarySmokeReport,
    binarySmokeRunning,
    rerunBinarySmoke: () => setSmokeRunNonce((n) => n + 1),
    handleSelectProfile,
    handleMuteKey,
    handleUnmuteKey,
    handleUnmuteAll,
    handleExportQaReport,
    handleRunBatchAutoFix,
    handleUndoBatchAutoFix,
  };
}
