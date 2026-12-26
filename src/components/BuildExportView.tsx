import { useMediaQuery } from '../hooks/useMediaQuery';
import { formatErrorCount } from '../i18n/arabicFormatting';
import { useUiLocale } from '../i18n/uiLocale';
import type { BuildExportViewProps } from './export/buildExportTypes';
import { BuildValidationCard } from './export/BuildValidationCard';
import { LocalFontExportPanel } from './export/LocalFontExportPanel';
import { RemoteFontEnginePanel } from './export/RemoteFontEnginePanel';
import { formatExportBytes, useBuildExportController } from './export/useBuildExportController';
import { useBuildValidationPanelState } from './export/useBuildValidationPanelState';
import { WeightFamilyGeneratorCard } from './export/WeightFamilyGeneratorCard';
import { SplitPaneContainer } from './ui/SplitPaneContainer';
import { VariableFontSetupPanel } from './variable/VariableFontSetupPanel';

export function BuildExportView(props: BuildExportViewProps) {
  const { project, localFontProof, buildingLocalFont, buildingVariableFont = false } = props;
  const { locale, tr } = useUiLocale();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');

  const ctrl = useBuildExportController({
    project,
    localFontProof,
    onUpsertBuildJob: props.onUpsertBuildJob,
    onNotify: props.onNotify,
  });

  const validation = useBuildValidationPanelState({
    project,
    localFormat: ctrl.localFormat,
    activeCompiledBinary: ctrl.activeCompiledBinary,
    onUpdateValidationConfig: props.onUpdateValidationConfig,
    onBatchAutoFix: props.onBatchAutoFix,
    onUndoBatchAutoFix: props.onUndoBatchAutoFix,
    onNotify: props.onNotify,
  });

  const canSubmitBuild =
    ctrl.serviceAvailable &&
    validation.blockingErrors === 0 &&
    ctrl.selectedFormats.length > 0 &&
    !ctrl.submittingBuild &&
    ctrl.activePollingJobId === null;

  const primaryCompilerColumn = (
    <div className="min-w-0 xl:h-full xl:overflow-y-auto p-4 space-y-4 bg-surface-base">
      <LocalFontExportPanel
        project={project}
        outlinedGlyphCount={ctrl.outlinedGlyphCount}
        totalGlyphCount={project.glyphs.length}
        blockingErrors={validation.blockingErrors}
        localFormat={ctrl.localFormat}
        includeGpos={ctrl.includeGpos}
        includeLegacyKern={ctrl.includeLegacyKern}
        includeEmptySlots={ctrl.includeEmptySlots}
        removeOverlapsOnExport={ctrl.removeOverlapsOnExport}
        enableScreenHinting={ctrl.enableScreenHinting}
        inlineProofText={ctrl.inlineProofText}
        buildingLocalFont={buildingLocalFont}
        activeProofForProject={ctrl.activeProofForProject}
        isLocalProofStale={ctrl.isLocalProofStale}
        formatMatrix={ctrl.formatMatrix}
        localCompileOptions={ctrl.localCompileOptions}
        harfBuzzResult={ctrl.harfBuzzResult}
        harfBuzzLoading={ctrl.harfBuzzLoading}
        isRemoteServerConnected={ctrl.isConnected}
        formatBytes={formatExportBytes}
        onSetLocalFormat={ctrl.setLocalFormat}
        onSetIncludeGpos={ctrl.setIncludeGpos}
        onSetIncludeLegacyKern={ctrl.setIncludeLegacyKern}
        onSetIncludeEmptySlots={ctrl.setIncludeEmptySlots}
        onSetRemoveOverlapsOnExport={(next) =>
          props.onUpdateExportConfig({
            removeOverlapsOnExport: next,
            enableScreenHinting: ctrl.enableScreenHinting,
          })
        }
        onSetEnableScreenHinting={(next) =>
          props.onUpdateExportConfig({
            removeOverlapsOnExport: ctrl.removeOverlapsOnExport,
            enableScreenHinting: next,
          })
        }
        onSetInlineProofText={ctrl.setInlineProofText}
        selectedFoundryProfileId={ctrl.selectedFoundryProfileId}
        onSetSelectedFoundryProfileId={ctrl.setSelectedFoundryProfileId}
        onBuildAndDownloadLocalFont={props.onBuildAndDownloadLocalFont}
        onBuildAndPreviewLocalFont={props.onBuildAndPreviewLocalFont}
        onExportWebfontKit={props.onExportWebfontKit}
        onExportProjectArchive={props.onExportProjectArchive}
        onExportUfoPackage={props.onExportUfoPackage}
        onExportCommercialSpecimen={ctrl.handleDownloadCommercialSpecimen}
      />

      <VariableFontSetupPanel
        project={project}
        staticWoff2Bytes={ctrl.formatMatrix.woff2?.bytes.byteLength ?? null}
        buildingVariableFont={buildingVariableFont}
        formatBytes={formatExportBytes}
        onSyncVariableMasters={props.onSyncVariableMasters}
        onToggleContrastAxis={props.onToggleContrastAxis}
        onToggleWidthAxis={props.onToggleWidthAxis}
        onToggleKashidaAxis={props.onToggleKashidaAxis}
        onUpdateVariableFontConfig={props.onUpdateVariableFontConfig}
        onBuildAndPreviewVariableFont={props.onBuildAndPreviewVariableFont}
        onDownloadVariableFont={
          props.onDownloadVariableFont
            ? (opts) =>
                props.onDownloadVariableFont!({
                  ...opts,
                  foundryProfile: ctrl.selectedFoundryProfile,
                })
            : undefined
        }
        onOpenGlyph={props.onOpenGlyph}
        onNotify={props.onNotify}
      />

      {props.onCreateWeightVariant && (
        <WeightFamilyGeneratorCard
          liveSpineGlyphCount={ctrl.liveSpineGlyphCount}
          onCreateWeightVariant={props.onCreateWeightVariant}
        />
      )}
    </div>
  );

  const secondaryValidationColumn = (
    <div className="min-w-0 xl:h-full xl:overflow-y-auto p-4 space-y-4 bg-surface-well border-t border-white/[0.07] xl:border-t-0">
      <BuildValidationCard
        readiness={validation.readiness}
        mutedKeys={validation.activeValidationConfig.mutedKeys}
        severityFilter={validation.severityFilter}
        validationExpanded={validation.showValidationDetails}
        lastAutoFixReport={validation.lastAutoFixReport}
        binarySmokeReport={validation.binarySmokeReport}
        binarySmokeRunning={validation.binarySmokeRunning}
        canRunBinarySmoke={Boolean(ctrl.activeCompiledBinary)}
        onRerunBinarySmoke={validation.rerunBinarySmoke}
        onSelectProfile={props.onUpdateValidationConfig ? validation.handleSelectProfile : undefined}
        onMuteKey={props.onUpdateValidationConfig ? validation.handleMuteKey : undefined}
        onUnmuteKey={props.onUpdateValidationConfig ? validation.handleUnmuteKey : undefined}
        onUnmuteAll={props.onUpdateValidationConfig ? validation.handleUnmuteAll : undefined}
        onApplyTargetedFix={props.onApplyTargetedFix}
        onExportReport={validation.handleExportQaReport}
        onBatchAutoFix={props.onBatchAutoFix ? validation.handleRunBatchAutoFix : undefined}
        canUndoAutoFix={Boolean(props.canUndoBatchAutoFix)}
        onUndoBatchAutoFix={props.onUndoBatchAutoFix ? validation.handleUndoBatchAutoFix : undefined}
        onDismissAutoFixReport={() => validation.setLastAutoFixReport(null)}
        onSelectFilter={(nextFilter) => {
          validation.setSeverityFilter(nextFilter);
          validation.setShowValidationDetails(true);
        }}
        onToggleExpanded={() => validation.setShowValidationDetails((prev) => !prev)}
        onNavigate={props.onNavigate}
        onOpenGlyph={props.onOpenGlyph}
      />

      <RemoteFontEnginePanel
        shouldShowServerSection={ctrl.shouldShowServerSection}
        showAdvancedServer={ctrl.showAdvancedServer}
        isEngineConfigured={ctrl.isEngineConfigured}
        isConnected={ctrl.isConnected}
        isMockMode={ctrl.isMockMode}
        checkingStatus={ctrl.checkingStatus}
        requiredReady={ctrl.progress.requiredReady}
        requiredTotal={ctrl.progress.requiredTotal}
        blockingErrors={validation.blockingErrors}
        formatOtf={ctrl.formatOtf}
        formatTtf={ctrl.formatTtf}
        canSubmitBuild={canSubmitBuild}
        submittingBuild={ctrl.submittingBuild}
        activePollingJobId={ctrl.activePollingJobId}
        validatingRemote={ctrl.validatingRemote}
        remoteError={ctrl.remoteError}
        remoteValidation={ctrl.remoteValidation}
        realArtifacts={ctrl.realArtifacts}
        selectedArtifactId={ctrl.selectedArtifactId}
        shapeTestText={ctrl.shapeTestText}
        runningShapeTest={ctrl.runningShapeTest}
        shapeTestError={ctrl.shapeTestError}
        shapeTestResult={ctrl.shapeTestResult}
        buildJobs={project.buildJobs}
        onSetShowAdvancedServer={ctrl.setShowAdvancedServer}
        onRefreshStatus={() => void ctrl.refreshStatus()}
        onSetFormatOtf={ctrl.setFormatOtf}
        onSetFormatTtf={ctrl.setFormatTtf}
        onSubmitBuild={() => void ctrl.handleSubmitBuild()}
        onRunRemoteValidation={() => void ctrl.handleRunRemoteValidation()}
        onSetSelectedArtifactId={ctrl.setSelectedArtifactId}
        onSetShapeTestText={ctrl.setShapeTestText}
        onRunShapeTest={() => void ctrl.handleRunShapeTest()}
      />
    </div>
  );

  return (
    <div
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-surface-base"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className="shrink-0 px-5 py-2.5 bg-surface-well border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3 min-w-0">
          <h1 className="text-[13.5px] font-semibold tracking-[-0.01em] text-ink-bright whitespace-nowrap">
            {tr('Build & Export', 'البناء والتصدير')}
          </h1>
          <p className="text-[11px] text-ink-subtle flex flex-wrap items-center gap-x-1.5">
            <span dir="ltr" className="font-mono tabular-nums">
              {project.metadata.familyName} {project.metadata.styleName} · v{project.metadata.version} ·{' '}
              {project.metrics.unitsPerEm} UPM
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                {ctrl.outlinedGlyphCount}/{project.glyphs.length}
              </span>{' '}
              {tr('drawn', 'مرسوم')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => validation.setShowValidationDetails(true)}
            className={`text-[11px] font-medium cursor-pointer hover:underline ${
              validation.blockingErrors > 0 ? 'text-status-warn-soft' : 'text-accent-soft'
            }`}
          >
            {validation.blockingErrors > 0
              ? formatErrorCount(validation.blockingErrors, locale, 'validation')
              : tr('Validation ready', 'الفحص مكتمل')}
          </button>

          <button
            type="button"
            onClick={() => props.onNavigate('settings')}
            className="studio-btn h-[26px] px-2.5 text-[11px] font-medium rounded-none transition-colors cursor-pointer whitespace-nowrap"
          >
            {tr('Font Info & Metadata', 'بيانات الخط')}
          </button>
        </div>
      </div>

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
