import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import type { LocalFontCompileOptions } from '../../domain/localFontCompiler';
import type { FontProject } from '../../domain/types';
import type { VariableFontCompileOptions } from '../../domain/variable/variableFontCompiler';
import { formatVariationSettingsCss } from '../../domain/variable/variableTransitionMath';
import { useUiLocale } from '../../i18n/uiLocale';
import type {
  LocalFontProofState,
  VariableFontProofState,
} from '../../services/localFontProof';
import type { LocalHarfBuzzShapeResult } from '../../services/localHarfBuzzShaper';
import { PreviewRtlSequenceStrip } from './proofSection/PreviewRtlSequenceStrip';
import {
  isVariableProofFormat,
  ProofFontMetaHeader,
  type PreviewProofFormat,
} from './proofSection/ProofFontMetaHeader';
import { ProofSpecimenAndHarfBuzz } from './proofSection/ProofSpecimenAndHarfBuzz';
import { ProofVariableAxisControls } from './proofSection/ProofVariableAxisControls';

export { isVariableProofFormat, PreviewRtlSequenceStrip, type PreviewProofFormat };

interface PreviewFontProofSectionProps {
  project: FontProject;
  sampleText: string;
  zoomHeightPx: number;
  proofFormat: PreviewProofFormat;
  buildingLocalFont: boolean;
  buildingVariableFont?: boolean;
  activeProof: LocalFontProofState | null;
  activeVariableProof?: VariableFontProofState | null;
  isProofStale: boolean;
  isVariableProofStale?: boolean;
  showSystemReference: boolean;
  fontFeatureSettings: string;
  liveCoords: Record<string, number>;
  showVariableWaterfall: boolean;
  shaped: ArabicShapingPreviewResult;
  harfBuzzResult: LocalHarfBuzzShapeResult | null;
  harfBuzzLoading: boolean;
  onSetProofFormat: (fmt: PreviewProofFormat) => void;
  onBuildLocalFontProof: (options?: LocalFontCompileOptions) => Promise<void>;
  onDownloadLocalOtf: (options?: LocalFontCompileOptions) => Promise<void>;
  onBuildVariableFontProof?: (options?: VariableFontCompileOptions) => Promise<void>;
  onDownloadVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onSyncVariableMasters?: () => void;
  onChangeLiveCoords: (coordsPatch: Record<string, number>) => void;
  onToggleVariableWaterfall: () => void;
  isTransitionPlaying?: boolean;
  onSetTransitionPlaying?: (playing: boolean) => void;
  onOpenGlyph: (glyphId: string) => void;
  omitTokenStrip?: boolean;
}

const DEFAULT_WATERFALL_WEIGHTS = [300, 400, 500, 600, 700, 800, 900] as const;

function buildWaterfallWeights(min: number, max: number): number[] {
  if (min === 300 && max === 900) return [...DEFAULT_WATERFALL_WEIGHTS];
  const steps = 7;
  const span = Math.max(1, max - min);
  const out: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    out.push(Math.round(min + (span * i) / (steps - 1)));
  }
  return out;
}

export function PreviewFontProofSection({
  project,
  sampleText,
  zoomHeightPx,
  proofFormat,
  buildingLocalFont,
  buildingVariableFont = false,
  activeProof,
  activeVariableProof = null,
  isProofStale,
  isVariableProofStale = false,
  showSystemReference,
  fontFeatureSettings,
  liveCoords,
  showVariableWaterfall,
  shaped,
  harfBuzzResult,
  harfBuzzLoading,
  onSetProofFormat,
  onBuildLocalFontProof,
  onDownloadLocalOtf,
  onBuildVariableFontProof,
  onDownloadVariableFont,
  onSyncVariableMasters,
  onChangeLiveCoords,
  onToggleVariableWaterfall,
  isTransitionPlaying = false,
  onSetTransitionPlaying,
  onOpenGlyph,
  omitTokenStrip = false,
}: PreviewFontProofSectionProps) {
  const { tr } = useUiLocale();

  const vfConfig = project.variableFont;
  const vfEnabled = Boolean(vfConfig?.enabled);
  const isVfMode = isVariableProofFormat(proofFormat);
  const axes = vfConfig?.axes ?? [];
  const primaryAxis = axes.find((a) => a.tag === 'wght') ?? axes[0];
  const axisTag = primaryAxis?.tag ?? 'wght';
  const weightMin = Math.round(primaryAxis?.minValue ?? 300);
  const weightMax = Math.round(primaryAxis?.maxValue ?? 900);

  const resolvedCoords: Record<string, number> = {};
  for (const axis of axes) {
    const raw = liveCoords[axis.tag] ?? axis.defaultValue;
    resolvedCoords[axis.tag] = Math.min(
      Math.round(axis.maxValue),
      Math.max(Math.round(axis.minValue), Math.round(raw)),
    );
  }
  if (axes.length === 0) {
    resolvedCoords[axisTag] = Math.min(
      weightMax,
      Math.max(weightMin, Math.round(liveCoords[axisTag] ?? 400)),
    );
  }

  const clampedWeight = resolvedCoords[axisTag] ?? 400;
  const waterfallWeights = buildWaterfallWeights(weightMin, weightMax);
  const buildVariationSettings = (overrides?: Record<string, number>): string =>
    formatVariationSettingsCss(axes, { ...resolvedCoords, ...overrides }, axisTag);
  const liveVariationSettingsCss = buildVariationSettings();
  const contrastAxis = axes.find((a) => a.tag === 'CNTR');
  const axesRangeSummary =
    axes.length > 0
      ? axes.map((a) => `${a.tag} ${Math.round(a.minValue)}–${Math.round(a.maxValue)}`).join(' · ')
      : `${axisTag} ${weightMin}–${weightMax}`;
  const liveCoordsSummary =
    axes.length > 0
      ? axes.map((a) => `${a.tag}=${resolvedCoords[a.tag]}`).join(' · ')
      : `${axisTag}=${clampedWeight}`;
  const secondaryCoordsSummary = axes
    .filter((a) => a.tag !== axisTag)
    .map((a) => `${a.tag} ${resolvedCoords[a.tag]}`)
    .join(' · ');

  const isBusy = isVfMode ? buildingVariableFont : buildingLocalFont;
  const currentLoaded = isVfMode
    ? Boolean(activeVariableProof?.loaded)
    : Boolean(activeProof?.loaded);
  const currentError = isVfMode ? activeVariableProof?.error : activeProof?.error;
  const currentStale = isVfMode ? isVariableProofStale : isProofStale;

  const formatButtons: readonly PreviewProofFormat[] = vfEnabled
    ? (['otf', 'ttf', 'woff', 'woff2', 'vf-ttf', 'vf-woff2'] as const)
    : (['otf', 'ttf', 'woff', 'woff2'] as const);

  const handlePreviewClick = () => {
    if (isVfMode) {
      if (onBuildVariableFontProof) {
        void onBuildVariableFontProof({ format: proofFormat });
      }
      return;
    }
    void onBuildLocalFontProof({ format: proofFormat });
  };

  const handleDownloadClick = () => {
    if (isVfMode) {
      if (onDownloadVariableFont) {
        void onDownloadVariableFont({ format: proofFormat });
      }
      return;
    }
    void onDownloadLocalOtf({ format: proofFormat });
  };

  return (
    <>
      <section
        data-testid="text-preview-fontface-proof"
        className="bg-surface-panel border border-white/[0.08] rounded-none overflow-hidden"
      >
        <ProofFontMetaHeader
          proofFormat={proofFormat}
          vfEnabled={vfEnabled}
          isVfMode={isVfMode}
          isBusy={isBusy}
          currentLoaded={currentLoaded}
          currentError={currentError}
          currentStale={currentStale}
          activeProof={activeProof}
          activeVariableProof={activeVariableProof}
          axesRangeSummary={axesRangeSummary}
          liveCoordsSummary={liveCoordsSummary}
          harfBuzzResult={harfBuzzResult}
          harfBuzzLoading={harfBuzzLoading}
          formatButtons={formatButtons}
          onSetProofFormat={onSetProofFormat}
          onSyncVariableMasters={onSyncVariableMasters}
          onPreviewClick={handlePreviewClick}
          onDownloadClick={handleDownloadClick}
        />

        {vfEnabled && (
          <ProofVariableAxisControls
            axes={axes}
            instances={vfConfig?.instances ?? []}
            resolvedCoords={resolvedCoords}
            isVfMode={isVfMode}
            showVariableWaterfall={showVariableWaterfall}
            isTransitionPlaying={isTransitionPlaying}
            onSetProofFormat={onSetProofFormat}
            onChangeLiveCoords={onChangeLiveCoords}
            onToggleVariableWaterfall={onToggleVariableWaterfall}
            onSetTransitionPlaying={onSetTransitionPlaying}
          />
        )}

        <ProofSpecimenAndHarfBuzz
          sampleText={sampleText}
          zoomHeightPx={zoomHeightPx}
          isVfMode={isVfMode}
          vfFormat={isVfMode ? proofFormat : 'vf-ttf'}
          buildingLocalFont={buildingLocalFont}
          buildingVariableFont={buildingVariableFont}
          activeProof={activeProof}
          activeVariableProof={activeVariableProof}
          fontFeatureSettings={fontFeatureSettings}
          axisTag={axisTag}
          clampedWeight={clampedWeight}
          resolvedCoords={resolvedCoords}
          liveVariationSettingsCss={liveVariationSettingsCss}
          liveCoordsSummary={liveCoordsSummary}
          secondaryCoordsSummary={secondaryCoordsSummary}
          waterfallWeights={waterfallWeights}
          showVariableWaterfall={showVariableWaterfall}
          contrastAxis={contrastAxis}
          harfBuzzResult={harfBuzzResult}
          buildVariationSettings={buildVariationSettings}
          onChangeLiveCoords={onChangeLiveCoords}
          onBuildVariableFontProof={onBuildVariableFontProof}
        />
      </section>

      {showSystemReference && (
        <section className="bg-surface-panel border border-white/[0.08] rounded-none px-5 py-4 flex items-center justify-between gap-4">
          <span className="text-[11px] text-ink-subtle shrink-0">
            {tr('System Font', 'خط النظام')}
          </span>
          <div
            dir="rtl"
            className="text-3xl font-arabic-specimen text-ink-primary leading-relaxed text-right flex-1"
          >
            {sampleText}
          </div>
        </section>
      )}

      {!omitTokenStrip && (
        <PreviewRtlSequenceStrip shaped={shaped} onOpenGlyph={onOpenGlyph} />
      )}
    </>
  );
}
