import { DownloadSimple, Play, Rows, SlidersHorizontal, Translate } from '@phosphor-icons/react';
import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import type { LocalFontCompileOptions, LocalFontFormat } from '../../domain/localFontCompiler';
import type { FontProject } from '../../domain/types';
import type {
  VariableFontCompileOptions,
  VariableFontFormat,
} from '../../domain/variable/variableFontCompiler';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import type {
  LocalFontProofState,
  VariableFontProofState,
} from '../../services/localFontProof';
import type { LocalHarfBuzzShapeResult } from '../../services/localHarfBuzzShaper';
import { StudioTooltip } from '../StudioTooltip';

export type PreviewProofFormat = LocalFontFormat | VariableFontFormat;

export function isVariableProofFormat(fmt: PreviewProofFormat): fmt is VariableFontFormat {
  return fmt === 'vf-ttf' || fmt === 'vf-woff2';
}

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
  onOpenGlyph: (glyphId: string) => void;
  omitTokenStrip?: boolean;
}

interface PreviewRtlSequenceStripProps {
  shaped: ArabicShapingPreviewResult;
  onOpenGlyph: (glyphId: string) => void;
  dockedInSplitPane?: boolean;
}

export function PreviewRtlSequenceStrip({
  shaped,
  onOpenGlyph,
  dockedInSplitPane = false,
}: PreviewRtlSequenceStripProps) {
  const { locale, tr } = useUiLocale();

  return (
    <section
      className={
        dockedInSplitPane
          ? 'h-full flex flex-col bg-[#14171D] px-4 py-2.5 overflow-hidden'
          : 'space-y-2'
      }
    >
      <div className="flex items-center justify-between gap-2 text-xs shrink-0 mb-2">
        <span className="font-medium text-[#DCE0E8] flex items-center gap-1.5">
          <Translate weight="regular" className="w-3.5 h-3.5 text-[#8E95A2]" />
          <span>{tr('RTL Sequence', 'تسلسل الحروف')}</span>
        </span>
        <span className="text-[11px] text-[#7C8596]">
          <span dir="ltr" className="font-mono tabular-nums text-[#A8B0BE]">
            {shaped.tokens.length}
          </span>{' '}
          {tr('tokens', 'وحدة')}
        </span>
      </div>

      <div
        data-testid="text-preview-token-strip"
        dir="rtl"
        className={`grid grid-cols-[repeat(auto-fill,minmax(94px,1fr))] gap-1.5 ${
          dockedInSplitPane ? 'flex-1 min-h-0 overflow-y-auto content-start pe-0.5' : ''
        }`}
      >
        {shaped.tokens.map((tok) => {
          const clickable = tok.glyph !== null;
          const cardTone = tok.kind === 'uncovered'
            ? 'border-[#EF4444]/35 bg-[#EF4444]/[0.07] hover:bg-[#EF4444]/[0.12]'
            : tok.isReady
              ? 'border-white/[0.08] bg-[#1A1E26] hover:bg-[#212630] hover:border-white/[0.15]'
              : tok.hasArtwork
                ? 'border-white/[0.07] bg-[#181C24] hover:bg-[#202530] hover:border-white/[0.14]'
                : 'border-white/[0.05] bg-[#14171D] hover:bg-[#1A1E26] hover:border-white/[0.12]';

          return (
            <StudioTooltip
              key={tok.id}
              disabled={!clickable}
              label={tr(
                `Open ${tok.expectedProductionName} in Workspace`,
                `فتح ${tok.expectedProductionName} في مساحة الرسم`,
              )}
            >
              <button
                type="button"
                disabled={!clickable}
                data-testid={`preview-token-card-${tok.expectedProductionName}`}
                onClick={() => {
                  if (tok.glyph) onOpenGlyph(tok.glyph.id);
                }}
                className={`relative w-full px-2 py-1.5 border rounded-[6px] text-center transition-colors ${cardTone} ${
                  clickable ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {tok.isReady && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 end-1.5 w-1.5 h-1.5 rounded-full bg-[#8CC63F]/80"
                  />
                )}
                <div className="font-arabic-specimen text-base text-[#F2F5FA] leading-tight">
                  {tok.sourceText === ' ' ? '␣' : tok.glyph?.referenceDisplay ?? tok.sourceText}
                </div>
                <div className="text-[10px] font-mono text-[#B8BEC9] truncate leading-tight mt-0.5" dir="ltr">
                  {tok.expectedProductionName}
                </div>
                <div className="text-[9px] text-[#7C8596] truncate leading-tight">
                  {tok.targetForm === 'uncovered'
                    ? tr('Uncovered', 'غير مشمول')
                    : tok.targetForm === 'whitespace'
                      ? tr('Space', 'مسافة')
                      : localizeGlyphForm(tok.targetForm, locale)}
                </div>
                {tok.attachedMarks.length > 0 && (
                  <div
                    className="text-[9px] font-mono text-[#A8DF5C] mt-1 pt-0.5 border-t border-white/[0.06] truncate"
                    dir="ltr"
                  >
                    {tok.attachedMarks
                      .map((m) => `+${m.glyph?.productionName ?? m.codePoint}`)
                      .join(' ')}
                  </div>
                )}
                {tok.kernToNext !== 0 && (
                  <div
                    className="text-[9px] font-mono tabular-nums text-[#E6C47A] mt-0.5 pt-0.5 border-t border-white/[0.06]"
                    dir="ltr"
                  >
                    kern {tok.kernToNext > 0 ? `+${tok.kernToNext}` : tok.kernToNext}u
                  </div>
                )}
              </button>
            </StudioTooltip>
          );
        })}
      </div>
    </section>
  );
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
  onOpenGlyph,
  omitTokenStrip = false,
}: PreviewFontProofSectionProps) {
  const { locale, tr } = useUiLocale();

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
  const buildVariationSettings = (overrides?: Record<string, number>): string => {
    const merged = { ...resolvedCoords, ...overrides };
    const orderedTags = axes.length > 0 ? axes.map((a) => a.tag) : [axisTag];
    return orderedTags.map((tag) => `"${tag}" ${merged[tag] ?? 0}`).join(', ');
  };
  const liveVariationSettingsCss = buildVariationSettings();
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

  const formatBadgeLabel = (fmt: PreviewProofFormat): string => {
    if (fmt === 'vf-ttf') return 'VF.TTF';
    if (fmt === 'vf-woff2') return 'VF.WOFF2';
    return `.${fmt.toUpperCase()}`;
  };

  return (
    <>
      <section
        data-testid="text-preview-fontface-proof"
        className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] overflow-hidden"
      >
        <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#181C24] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
            <span className="font-semibold text-[#F2F5FA]">
              {isVfMode
                ? tr('Live Variable Font Proof', 'المعاينة الحية للخط المتغير')
                : tr('Live Font Proof', 'المعاينة الحية')}
            </span>
            {isVfMode && activeVariableProof?.loaded ? (
              <span
                data-testid="text-preview-fontface-status"
                className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-[#A8B0BE]"
              >
                <span aria-hidden="true" className="text-white/20">·</span>
                <span dir="ltr" className="font-mono tabular-nums text-[#A8DF5C]">
                  {activeVariableProof.result.format.toUpperCase()}
                </span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {axesRangeSummary}
                </span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span>
                  <span dir="ltr" className="font-mono tabular-nums">
                    {activeVariableProof.result.variableGlyphCount}
                  </span>{' '}
                  {tr('var glyphs', 'حرف متغير')}
                </span>
                {currentStale && (
                  <>
                    <span aria-hidden="true" className="text-white/20">·</span>
                    <span className="text-[#E6C47A]">{tr('Stale', 'قديم')}</span>
                  </>
                )}
              </span>
            ) : !isVfMode && activeProof?.loaded ? (
              <span
                data-testid="text-preview-fontface-status"
                className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-[#A8B0BE]"
              >
                <span aria-hidden="true" className="text-white/20">·</span>
                <span dir="ltr" className="font-mono tabular-nums text-[#A8DF5C]">
                  {activeProof.result.format.toUpperCase()}
                </span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span>
                  <span dir="ltr" className="font-mono tabular-nums">
                    {activeProof.result.outlinedCount}
                  </span>{' '}
                  {tr('glyphs', 'حرف')}
                </span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {activeProof.result.gsubRulesCount} GSUB
                  {activeProof.result.hasGpos
                    ? ` · GPOS(${activeProof.result.gpos.features.join('/')})`
                    : ''}
                </span>
                {currentStale && (
                  <>
                    <span aria-hidden="true" className="text-white/20">·</span>
                    <span className="text-[#E6C47A]">{tr('Stale', 'قديم')}</span>
                  </>
                )}
              </span>
            ) : (
              <span
                data-testid="text-preview-fontface-status"
                className="text-[11px] text-[#7C8596]"
              >
                {currentError ? currentError : tr('Not loaded', 'لم يتم التحميل')}
              </span>
            )}
            <span aria-hidden="true" className="text-white/20">·</span>
            <span
              data-testid="preview-shaper-engine-indicator"
              className="text-[10.5px] text-[#7C8596]"
            >
              {currentLoaded ? (
                harfBuzzLoading ? (
                  <>
                    {tr('Shaper:', 'المحرك:')}{' '}
                    <span dir="ltr" className="font-mono text-[#A8B0BE]">
                      HarfBuzz WASM…
                    </span>
                  </>
                ) : (
                  <span dir="ltr" className="font-mono tabular-nums text-[#8E95A2]">
                    {harfBuzzResult ? harfBuzzResult.shaperVersion : 'HarfBuzz WASM'}
                    {isVfMode ? ` · ${liveCoordsSummary}` : ''}
                  </span>
                )
              ) : (
                tr('JS Preview', 'معاينة JS السريعة')
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              dir="ltr"
              className="inline-flex p-0.5 bg-[#111419] border border-white/[0.08] rounded-[6px] text-[10px] font-mono gap-0.5"
            >
              {formatButtons.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  data-testid={`preview-proof-format-${fmt}`}
                  onClick={() => onSetProofFormat(fmt)}
                  className={`px-2 py-0.5 rounded-[4px] cursor-pointer uppercase transition-colors whitespace-nowrap ${
                    proofFormat === fmt
                      ? 'bg-[#232833] text-[#F5F7FA] font-medium'
                      : 'text-[#8E95A2] hover:text-[#ECEFF4]'
                  }`}
                >
                  {formatBadgeLabel(fmt)}
                </button>
              ))}
            </div>

            {!vfEnabled && onSyncVariableMasters && (
              <button
                type="button"
                data-testid="preview-enable-vf-btn"
                onClick={() => {
                  onSyncVariableMasters();
                  onSetProofFormat('vf-ttf');
                }}
                className="studio-btn-active inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded-[5px] cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal weight="bold" className="w-3 h-3" />
                <span>{tr('Enable VF', 'تفعيل الخط المتغير')}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="text-preview-load-otf-btn"
              disabled={isBusy}
              onClick={handlePreviewClick}
              className="studio-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] rounded-[5px] cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Play weight="fill" className="w-3 h-3" />
              <span>
                {isBusy
                  ? tr('Building', 'جارٍ البناء')
                  : currentLoaded
                    ? tr('Reload', 'إعادة تحميل')
                    : tr('Preview', 'معاينة')}{' '}
                <span dir="ltr" className="font-mono">
                  {formatBadgeLabel(proofFormat)}
                  {isBusy ? '…' : ''}
                </span>
              </span>
            </button>

            <button
              type="button"
              data-testid="text-preview-download-otf-btn"
              disabled={isBusy}
              onClick={handleDownloadClick}
              className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-[5px] cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <DownloadSimple weight="bold" className="w-3 h-3 text-[#8E95A2]" />
              <span>
                {tr('Download', 'تنزيل')}{' '}
                <span dir="ltr" className="font-mono">
                  {formatBadgeLabel(proofFormat)}
                </span>
              </span>
            </button>
          </div>
        </div>

        {/* Live Multi-Axis Variable Sliders & Named Instance Presets */}
        {vfEnabled && (
          <div
            data-testid="preview-variable-axis-bar"
            className="px-4 py-3 border-b border-white/[0.06] bg-[#161920] space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 min-w-0 flex-1">
                {axes.map((axis) => {
                  const min = Math.round(axis.minValue);
                  const max = Math.round(axis.maxValue);
                  const val = resolvedCoords[axis.tag] ?? Math.round(axis.defaultValue);
                  const isWeight = axis.tag === 'wght';
                  return (
                    <div
                      key={axis.tag}
                      data-testid={`preview-variable-axis-control-${axis.tag}`}
                      className="flex items-center gap-3 min-w-[250px] flex-1 max-w-[400px]"
                    >
                      <div className="flex items-center gap-2 shrink-0">
                        <SlidersHorizontal weight="regular" className="w-3.5 h-3.5 text-[#7C8596]" />
                        <span className="text-[11.5px] font-medium text-[#DCE0E8] whitespace-nowrap">
                          {locale === 'ar' ? axis.nameAr : axis.nameEn}
                        </span>
                        <span
                          dir="ltr"
                          data-testid={
                            isWeight
                              ? 'preview-variable-weight-value'
                              : `preview-variable-value-${axis.tag}`
                          }
                          className="text-[11px] font-mono tabular-nums text-[#F2F5FA] bg-[#111419] border border-white/[0.08] rounded-[4px] px-2 py-0.5"
                        >
                          {axis.tag} {val}
                        </span>
                      </div>

                      <div dir="ltr" className="flex items-center gap-2 flex-1 min-w-[120px]">
                        <span className="text-[10px] font-mono tabular-nums text-[#7C8596]">
                          {min}
                        </span>
                        <input
                          type="range"
                          data-testid={
                            isWeight
                              ? 'preview-variable-weight-slider'
                              : `preview-variable-slider-${axis.tag}`
                          }
                          aria-label={
                            locale === 'ar'
                              ? `شريط ${axis.nameAr} (${axis.tag})`
                              : `${axis.nameEn} (${axis.tag}) slider`
                          }
                          min={min}
                          max={max}
                          step={1}
                          value={val}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            if (!isVfMode) {
                              onSetProofFormat('vf-ttf');
                            }
                            onChangeLiveCoords({ [axis.tag]: nextVal });
                          }}
                          className="studio-range flex-1 cursor-pointer"
                        />
                        <span className="text-[10px] font-mono tabular-nums text-[#7C8596]">
                          {max}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="preview-variable-waterfall-toggle"
                aria-pressed={showVariableWaterfall}
                onClick={() => {
                  if (!isVfMode) {
                    onSetProofFormat('vf-ttf');
                  }
                  onToggleVariableWaterfall();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-[5px] border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  showVariableWaterfall
                    ? 'bg-white/[0.11] border-white/[0.16] text-[#F5F7FA]'
                    : 'studio-btn text-[#B8BEC9]'
                }`}
              >
                <Rows weight={showVariableWaterfall ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
                <span>{tr('Variable Waterfall', 'شلال الأوزان المتغير')}</span>
              </button>
            </div>

            {vfConfig && vfConfig.instances.length > 0 && (
              <div
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.05]"
                aria-label={tr('Named variable instances', 'الأنماط المسماة')}
              >
                {vfConfig.instances.map((inst) => {
                  const isSelected = axes.every(
                    (axis) =>
                      resolvedCoords[axis.tag] ===
                      Math.round(inst.coordinates[axis.tag] ?? axis.defaultValue),
                  );
                  const compactBadge = axes
                    .map((axis) => Math.round(inst.coordinates[axis.tag] ?? axis.defaultValue))
                    .join('/');
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      data-testid={`preview-vf-instance-${inst.id}`}
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (!isVfMode) {
                          onSetProofFormat('vf-ttf');
                        }
                        const nextPatch: Record<string, number> = {};
                        for (const axis of axes) {
                          nextPatch[axis.tag] = Math.round(
                            inst.coordinates[axis.tag] ?? axis.defaultValue,
                          );
                        }
                        onChangeLiveCoords(nextPatch);
                      }}
                      className={`px-2 py-0.5 text-[10.5px] rounded-[5px] border cursor-pointer whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-[#8CC63F]/[0.15] border-[#8CC63F]/35 text-[#B5E472] font-medium'
                          : 'bg-[#111419]/60 border-white/[0.06] text-[#8E95A2] hover:bg-white/[0.05] hover:text-[#ECEFF4]'
                      }`}
                    >
                      <span>{locale === 'ar' ? inst.nameAr : inst.nameEn}</span>
                      <span dir="ltr" className="font-mono tabular-nums opacity-70 text-[10px]">
                        {compactBadge}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="px-7 py-7 sm:px-9 sm:py-8 bg-[#0F1115]">
          {isVfMode ? (
            activeVariableProof?.loaded ? (
              <div className="space-y-5">
                <div
                  data-testid="text-preview-fontface-specimen"
                  dir="rtl"
                  style={{
                    fontFamily: `"${activeVariableProof.fontFamily}", sans-serif`,
                    fontSize: `${Math.max(36, Math.round(zoomHeightPx * 0.24))}px`,
                    lineHeight: 1.55,
                    fontWeight: clampedWeight,
                    fontVariationSettings: liveVariationSettingsCss,
                    fontFeatureSettings,
                    fontVariantLigatures: 'common-ligatures contextual',
                  }}
                  className="text-right text-[#F5F7FA] break-words select-text"
                >
                  {sampleText}
                </div>

                {showVariableWaterfall && (
                  <div
                    data-testid="preview-variable-waterfall"
                    className="pt-5 border-t border-white/[0.07] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#7C8596]">
                      <span>
                        {tr(
                          'Live Variable Waterfall (7 simultaneous axis instances)',
                          'شلال الأوزان المتغير (7 سماكات متزامنة من نفس الملف)',
                        )}
                      </span>
                      <span dir="ltr" className="font-mono tabular-nums text-[#A8B0BE]">
                        {axisTag} {waterfallWeights[0]}–{waterfallWeights[waterfallWeights.length - 1]}
                        {secondaryCoordsSummary ? ` · ${secondaryCoordsSummary}` : ''}
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-[8px] bg-[#13161C] overflow-hidden">
                      {waterfallWeights.map((w) => {
                        const isCurrent = Math.abs(clampedWeight - w) <= 45;
                        return (
                          <div
                            key={w}
                            data-testid={`preview-vf-waterfall-row-${w}`}
                            className={`px-4 py-2.5 flex items-baseline justify-between gap-5 transition-colors ${
                              isCurrent ? 'bg-white/[0.035]' : 'hover:bg-white/[0.015]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onChangeLiveCoords({ [axisTag]: w })}
                              dir="ltr"
                              className={`text-[11px] font-mono tabular-nums shrink-0 cursor-pointer hover:text-[#F5F7FA] transition-colors ${
                                isCurrent ? 'text-[#A8DF5C] font-semibold' : 'text-[#7C8596]'
                              }`}
                            >
                              {axisTag} {w}
                            </button>
                            <div
                              dir="rtl"
                              style={{
                                fontFamily: `"${activeVariableProof.fontFamily}", sans-serif`,
                                fontSize: `${Math.max(24, Math.round(zoomHeightPx * 0.16))}px`,
                                lineHeight: 1.48,
                                fontWeight: w,
                                fontVariationSettings: buildVariationSettings({ [axisTag]: w }),
                                fontFeatureSettings,
                                fontVariantLigatures: 'common-ligatures contextual',
                              }}
                              className="flex-1 text-right text-[#F5F7FA] break-words"
                            >
                              {sampleText}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {harfBuzzResult && (
                  <div
                    data-testid="preview-harfbuzz-run"
                    className="pt-4 border-t border-white/[0.07] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#7C8596]">
                      <span>
                        {tr(
                          'HarfBuzz Variable Shaping Output (Visual LTR Order)',
                          'مخرجات تشكيل HarfBuzz المتغير (الترتيب البصري)',
                        )}
                      </span>
                      <span dir="ltr" className="font-mono tabular-nums text-[#A8B0BE]">
                        {liveCoordsSummary} · {harfBuzzResult.glyphs.length} glyphs ·{' '}
                        {harfBuzzResult.totalAdvanceWidth}u
                      </span>
                    </div>
                    <div dir="ltr" className="flex flex-wrap gap-1.5">
                      {harfBuzzResult.glyphs.slice(0, 48).map((g, idx) => (
                        <span
                          key={`${g.glyphId}_${g.cluster}_${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#171B22] border border-white/[0.07] rounded-[4px] text-[10px] font-mono tabular-nums text-[#DCE0E8]"
                        >
                          <span className="text-[#ECEFF4]">{g.glyphName}</span>
                          <span className="text-[#7C8596]">{g.xAdvance}u</span>
                          {(g.xOffset !== 0 || g.yOffset !== 0) && (
                            <span className="text-[#A8DF5C]">
                              ({g.xOffset >= 0 ? `+${g.xOffset}` : g.xOffset},
                              {g.yOffset >= 0 ? `+${g.yOffset}` : g.yOffset})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="text-[11px] font-mono text-[#7C8596] flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                  <span dir="ltr">{activeVariableProof.result.filename}</span>
                  <span dir="ltr" className="text-[#8E95A2]">
                    {activeVariableProof.result.tables.join(' · ')}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4 py-2 text-xs text-[#8E95A2]">
                <span>
                  {tr(
                    'Click Preview VF to compile and load the live OpenType 1.9 Variable Font into the browser and HarfBuzz WASM.',
                    'اضغط معاينة الخط المتغير لبناء وتحميل ملف OpenType 1.9 المتغير مباشرة في المتصفح ومحرك HarfBuzz.',
                  )}
                </span>
                {onBuildVariableFontProof && (
                  <button
                    type="button"
                    data-testid="preview-vf-inline-load-btn"
                    disabled={buildingVariableFont}
                    onClick={() => void onBuildVariableFontProof({ format: proofFormat })}
                    className="studio-btn-active inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] rounded-[5px] cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Play weight="fill" className="w-3 h-3" />
                    <span>
                      {buildingVariableFont
                        ? tr('Compiling Variable Font…', 'جارٍ بناء الخط المتغير…')
                        : tr('Load Live VF Proof', 'تحميل معاينة الخط المتغير')}
                    </span>
                  </button>
                )}
              </div>
            )
          ) : activeProof?.loaded ? (
            <div className="space-y-5">
              <div
                data-testid="text-preview-fontface-specimen"
                dir="rtl"
                style={{
                  fontFamily: `"${activeProof.fontFamily}", sans-serif`,
                  fontSize: `${Math.max(36, Math.round(zoomHeightPx * 0.24))}px`,
                  lineHeight: 1.55,
                  fontFeatureSettings,
                  fontVariantLigatures: 'common-ligatures contextual',
                }}
                className="text-right text-[#F5F7FA] break-words select-text"
              >
                {sampleText}
              </div>

              {harfBuzzResult && (
                <div
                  data-testid="preview-harfbuzz-run"
                  className="pt-4 border-t border-white/[0.07] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#7C8596]">
                    <span>
                      {tr(
                        'OpenType Shaping Output (Visual LTR Order)',
                        'مخرجات التشكيل الفعلي من جداول OpenType (الترتيب البصري)',
                      )}
                    </span>
                    {activeProof.result.outlinedCount > 0 ? (
                      <span dir="ltr" className="font-mono tabular-nums text-[#A8B0BE]">
                        {harfBuzzResult.glyphs.length} glyphs · {harfBuzzResult.totalAdvanceWidth}u
                      </span>
                    ) : (
                      <span className="text-[#8E95A2]">
                        {tr('0 outlined glyphs', '0 حروف مرسومة')}
                      </span>
                    )}
                  </div>
                  {activeProof.result.outlinedCount > 0 ? (
                    <div dir="ltr" className="flex flex-wrap gap-1.5">
                      {harfBuzzResult.glyphs.slice(0, 48).map((g, idx) => (
                        <span
                          key={`${g.glyphId}_${g.cluster}_${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#171B22] border border-white/[0.07] rounded-[4px] text-[10px] font-mono tabular-nums text-[#DCE0E8]"
                        >
                          <span className="text-[#ECEFF4]">{g.glyphName}</span>
                          <span className="text-[#7C8596]">{g.xAdvance}u</span>
                          {(g.xOffset !== 0 || g.yOffset !== 0) && (
                            <span className="text-[#A8DF5C]">
                              ({g.xOffset >= 0 ? `+${g.xOffset}` : g.xOffset},
                              {g.yOffset >= 0 ? `+${g.yOffset}` : g.yOffset})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#8E95A2]">
                      {tr(
                        'No outlined glyphs compiled yet — draw or import at least one glyph to inspect shaped runs.',
                        'لا توجد حروف مرسومة بعد — ارسم أو استورد حرفاً واحداً على الأقل لعرض مخرجات التشكيل.',
                      )}
                    </p>
                  )}
                </div>
              )}

              <div className="text-[11px] font-mono text-[#7C8596] flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                <span dir="ltr">{activeProof.result.filename}</span>
                <span dir="ltr" className="text-[#8E95A2]">
                  {activeProof.result.tables.join(' · ')}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#7C8596] py-2">
              {tr('Not loaded', 'لم يتم التحميل')}
            </div>
          )}
        </div>
      </section>

      {showSystemReference && (
        <section className="bg-[#1A1E26] border border-white/[0.08] rounded-[8px] px-5 py-4 flex items-center justify-between gap-4">
          <span className="text-[11px] text-[#7C8596] shrink-0">
            {tr('System Font', 'خط النظام')}
          </span>
          <div
            dir="rtl"
            className="text-3xl font-arabic-specimen text-[#ECEFF4] leading-relaxed text-right flex-1"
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
