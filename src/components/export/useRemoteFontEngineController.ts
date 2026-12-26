import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BuildArtifact, BuildJob, FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import {
  FontEngineClientError,
  fontEngineClient,
  type FontEngineServiceStatus,
  type RemoteValidationResponse,
  type ShapeTestResponse,
} from '../../services/fontEngineClient';

const HARFBUZZ_TEST_PHRASES = ['بسم الله الرحمن الرحيم'];

interface UseRemoteFontEngineControllerParams {
  project: FontProject;
  onUpsertBuildJob: (job: BuildJob) => void;
  onNotify: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

export function useRemoteFontEngineController({
  project,
  onUpsertBuildJob,
  onNotify,
}: UseRemoteFontEngineControllerParams) {
  const { tr } = useUiLocale();
  const [serviceStatus, setServiceStatus] = useState<FontEngineServiceStatus | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [showAdvancedServer, setShowAdvancedServer] = useState(false);

  const [formatOtf, setFormatOtf] = useState(true);
  const [formatTtf, setFormatTtf] = useState(true);
  const [submittingBuild, setSubmittingBuild] = useState(false);
  const [activePollingJobId, setActivePollingJobId] = useState<string | null>(null);

  const [validatingRemote, setValidatingRemote] = useState(false);
  const [remoteValidation, setRemoteValidation] = useState<RemoteValidationResponse | null>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  const [shapeTestText, setShapeTestText] = useState(HARFBUZZ_TEST_PHRASES[0]);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>('');
  const [runningShapeTest, setRunningShapeTest] = useState(false);
  const [shapeTestResult, setShapeTestResult] = useState<ShapeTestResponse | null>(null);
  const [shapeTestError, setShapeTestError] = useState<string | null>(null);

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
        for (const art of job.artifacts) collected.push(art);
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

        pollTimerRef.current = window.setTimeout(() => void pollOnce(), 450);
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

    pollTimerRef.current = window.setTimeout(() => void pollOnce(), 350);

    return () => {
      cancelled = true;
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    };
  }, [activePollingJobId, onNotify, onUpsertBuildJob, tr]);

  const handleRunRemoteValidation = useCallback(async () => {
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
  }, [onNotify, project, tr]);

  const handleSubmitBuild = useCallback(async () => {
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
  }, [onNotify, onUpsertBuildJob, project, selectedFormats, tr]);

  const handleRunShapeTest = useCallback(async () => {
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
  }, [selectedArtifactId, shapeTestText, tr]);

  const serviceAvailable = serviceStatus?.available === true;
  const isMockMode = serviceStatus?.mode === 'mock_ui_dev';
  const isConnected = serviceStatus?.mode === 'connected';
  const isEngineConfigured = isConnected || isMockMode;

  return {
    showAdvancedServer,
    setShowAdvancedServer,
    checkingStatus,
    formatOtf,
    setFormatOtf,
    formatTtf,
    setFormatTtf,
    selectedFormats,
    submittingBuild,
    activePollingJobId,
    validatingRemote,
    remoteValidation,
    remoteError,
    realArtifacts,
    selectedArtifactId,
    setSelectedArtifactId,
    shapeTestText,
    setShapeTestText,
    runningShapeTest,
    shapeTestResult,
    shapeTestError,
    serviceAvailable,
    isMockMode,
    isConnected,
    isEngineConfigured,
    shouldShowServerSection: isEngineConfigured || showAdvancedServer,
    refreshStatus,
    handleRunRemoteValidation,
    handleSubmitBuild,
    handleRunShapeTest,
  };
}
