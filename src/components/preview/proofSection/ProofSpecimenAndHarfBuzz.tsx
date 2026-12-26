import { Play } from '@phosphor-icons/react';
import type { VariationAxis } from '../../../domain/types';
import type {
  VariableFontCompileOptions,
  VariableFontFormat,
} from '../../../domain/variable/variableFontCompiler';
import { useUiLocale } from '../../../i18n/uiLocale';
import type {
  LocalFontProofState,
  VariableFontProofState,
} from '../../../services/localFontProof';
import type { LocalHarfBuzzShapeResult } from '../../../services/localHarfBuzzShaper';

interface ProofSpecimenAndHarfBuzzProps {
  sampleText: string;
  zoomHeightPx: number;
  isVfMode: boolean;
  vfFormat: VariableFontFormat;
  buildingLocalFont?: boolean;
  buildingVariableFont: boolean;
  activeProof: LocalFontProofState | null;
  activeVariableProof: VariableFontProofState | null;
  fontFeatureSettings: string;
  axisTag: string;
  clampedWeight: number;
  resolvedCoords: Record<string, number>;
  liveVariationSettingsCss: string;
  liveCoordsSummary: string;
  secondaryCoordsSummary: string;
  waterfallWeights: number[];
  showVariableWaterfall: boolean;
  contrastAxis: VariationAxis | undefined;
  harfBuzzResult: LocalHarfBuzzShapeResult | null;
  buildVariationSettings: (overrides?: Record<string, number>) => string;
  onChangeLiveCoords: (coordsPatch: Record<string, number>) => void;
  onBuildVariableFontProof?: (options?: VariableFontCompileOptions) => Promise<void>;
}

export function ProofSpecimenAndHarfBuzz({
  sampleText,
  zoomHeightPx,
  isVfMode,
  vfFormat,
  buildingLocalFont = false,
  buildingVariableFont,
  activeProof,
  activeVariableProof,
  fontFeatureSettings,
  axisTag,
  clampedWeight,
  resolvedCoords,
  liveVariationSettingsCss,
  liveCoordsSummary,
  secondaryCoordsSummary,
  waterfallWeights,
  showVariableWaterfall,
  contrastAxis,
  harfBuzzResult,
  buildVariationSettings,
  onChangeLiveCoords,
  onBuildVariableFontProof,
}: ProofSpecimenAndHarfBuzzProps) {
  const { tr } = useUiLocale();

  return (
    <div className="px-7 py-7 sm:px-9 sm:py-8 bg-surface-canvas">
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
              className="text-right text-ink-bright break-words select-text"
            >
              {sampleText}
            </div>

            {showVariableWaterfall && (
              <div
                data-testid="preview-variable-waterfall"
                className="pt-5 border-t border-white/[0.07] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-[10.5px] text-ink-subtle">
                  <span>
                    {tr(
                      'Live Variable Waterfall (7 simultaneous axis instances)',
                      'شلال الأوزان المتغير (7 سماكات متزامنة من نفس الملف)',
                    )}
                  </span>
                  <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                    {axisTag} {waterfallWeights[0]}–{waterfallWeights[waterfallWeights.length - 1]}
                    {secondaryCoordsSummary ? ` · ${secondaryCoordsSummary}` : ''}
                  </span>
                </div>
                <div className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-none bg-surface-base overflow-hidden">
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
                          className={`text-[11px] font-mono tabular-nums shrink-0 cursor-pointer hover:text-ink-bright transition-colors ${
                            isCurrent ? 'text-accent-soft font-semibold' : 'text-ink-subtle'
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
                          className="flex-1 text-right text-ink-bright break-words"
                        >
                          {sampleText}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {contrastAxis && (
                  <div
                    data-testid="preview-variable-contrast-ramp"
                    className="pt-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-ink-subtle">
                      <span>
                        {tr(
                          'Nib Contrast Ramp (CNTR comparison at current weight)',
                          'مقارنة تباين القلم (عند الوزن الحالي)',
                        )}
                      </span>
                      <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                        {axisTag} {clampedWeight} · CNTR 0 / 50 / 100
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {[
                        { val: Math.round(contrastAxis.minValue), label: tr('Monoline', 'أحادي السماكة') },
                        { val: Math.round((contrastAxis.minValue + contrastAxis.maxValue) * 0.5), label: tr('Balanced', 'متوازن') },
                        { val: Math.round(contrastAxis.maxValue), label: tr('Calligraphic', 'خطّي متباين') },
                      ].map((step) => {
                        const active = Math.abs((resolvedCoords.CNTR ?? contrastAxis.defaultValue) - step.val) <= 10;
                        return (
                          <button
                            key={step.val}
                            type="button"
                            onClick={() => onChangeLiveCoords({ CNTR: step.val })}
                            className={`p-3 rounded-none border text-start cursor-pointer transition-colors overflow-hidden ${
                              active
                                ? 'bg-white/[0.045] border-accent-primary/40'
                                : 'bg-surface-base border-white/[0.07] hover:bg-white/[0.025]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] mb-1.5">
                              <span className="text-ink-muted">{step.label}</span>
                              <span dir="ltr" className={`font-mono tabular-nums ${active ? 'text-accent-soft' : 'text-ink-subtle'}`}>
                                CNTR {step.val}
                              </span>
                            </div>
                            <div
                              dir="rtl"
                              style={{
                                fontFamily: `"${activeVariableProof.fontFamily}", sans-serif`,
                                fontSize: `${Math.max(22, Math.round(zoomHeightPx * 0.14))}px`,
                                lineHeight: 1.55,
                                fontWeight: clampedWeight,
                                fontVariationSettings: buildVariationSettings({ CNTR: step.val }),
                                fontFeatureSettings,
                                fontVariantLigatures: 'common-ligatures contextual',
                              }}
                              className="text-right text-ink-bright break-words"
                            >
                              {sampleText}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {harfBuzzResult && (
              <div
                data-testid="preview-harfbuzz-run"
                className="pt-4 border-t border-white/[0.07] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-subtle">
                  <span>
                    {tr(
                      'HarfBuzz Variable Shaping Output (Visual LTR Order)',
                      'مخرجات تشكيل HarfBuzz المتغير (الترتيب البصري)',
                    )}
                  </span>
                  <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                    {liveCoordsSummary} · {harfBuzzResult.glyphs.length} glyphs ·{' '}
                    {harfBuzzResult.totalAdvanceWidth}u
                  </span>
                </div>
                <div dir="ltr" className="flex flex-wrap gap-1.5">
                  {harfBuzzResult.glyphs.slice(0, 48).map((g, idx) => (
                    <span
                      key={`${g.glyphId}_${g.cluster}_${idx}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-well border border-white/[0.07] rounded-none text-[10px] font-mono tabular-nums text-ink-primary"
                    >
                      <span className="text-ink-primary">{g.glyphName}</span>
                      <span className="text-ink-subtle">{g.xAdvance}u</span>
                      {(g.xOffset !== 0 || g.yOffset !== 0) && (
                        <span className="text-accent-soft">
                          ({g.xOffset >= 0 ? `+${g.xOffset}` : g.xOffset},
                          {g.yOffset >= 0 ? `+${g.yOffset}` : g.yOffset})
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="text-[11px] font-mono text-ink-subtle flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
              <span dir="ltr">{activeVariableProof.result.filename}</span>
              <span dir="ltr" className="text-ink-muted">
                {activeVariableProof.result.tables.join(' · ')}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 py-2 text-xs text-ink-muted">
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
                onClick={() => void onBuildVariableFontProof({ format: vfFormat })}
                className="studio-btn-active inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap disabled:opacity-50"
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
            className="text-right text-ink-bright break-words select-text"
          >
            {sampleText}
          </div>

          {harfBuzzResult && (
            <div
              data-testid="preview-harfbuzz-run"
              className="pt-4 border-t border-white/[0.07] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-subtle">
                <span>
                  {tr(
                    'OpenType Shaping Output (Visual LTR Order)',
                    'مخرجات التشكيل الفعلي من جداول OpenType (الترتيب البصري)',
                  )}
                </span>
                {activeProof.result.outlinedCount > 0 ? (
                  <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                    {harfBuzzResult.glyphs.length} glyphs · {harfBuzzResult.totalAdvanceWidth}u
                  </span>
                ) : (
                  <span className="text-ink-muted">
                    {tr('0 outlined glyphs', '0 حروف مرسومة')}
                  </span>
                )}
              </div>
              {activeProof.result.outlinedCount > 0 ? (
                <div dir="ltr" className="flex flex-wrap gap-1.5">
                  {harfBuzzResult.glyphs.slice(0, 48).map((g, idx) => (
                    <span
                      key={`${g.glyphId}_${g.cluster}_${idx}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-well border border-white/[0.07] rounded-none text-[10px] font-mono tabular-nums text-ink-primary"
                    >
                      <span className="text-ink-primary">{g.glyphName}</span>
                      <span className="text-ink-subtle">{g.xAdvance}u</span>
                      {(g.xOffset !== 0 || g.yOffset !== 0) && (
                        <span className="text-accent-soft">
                          ({g.xOffset >= 0 ? `+${g.xOffset}` : g.xOffset},
                          {g.yOffset >= 0 ? `+${g.yOffset}` : g.yOffset})
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-ink-muted">
                  {tr(
                    'No outlined glyphs compiled yet — draw or import at least one glyph to inspect shaped runs.',
                    'لا توجد حروف مرسومة بعد — ارسم أو استورد حرفاً واحداً على الأقل لعرض مخرجات التشكيل.',
                  )}
                </p>
              )}
            </div>
          )}

          <div className="text-[11px] font-mono text-ink-subtle flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
            <span dir="ltr">{activeProof.result.filename}</span>
            <span dir="ltr" className="text-ink-muted">
              {activeProof.result.tables.join(' · ')}
            </span>
          </div>
        </div>
      ) : buildingLocalFont ? (
        <div
          data-testid="text-preview-fontface-loading"
          className="space-y-4 py-1"
          aria-busy="true"
          aria-live="polite"
        >
          <div
            style={{ height: `${Math.max(54, Math.round(zoomHeightPx * 0.36))}px` }}
            className="w-full flex flex-col justify-center gap-2.5"
          >
            <div className="h-7 w-3/4 ms-auto bg-white/[0.06] animate-pulse rounded-none" />
            <div className="h-3.5 w-2/5 ms-auto bg-white/[0.04] animate-pulse rounded-none" />
          </div>
          <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-ink-subtle">
            <span>
              {tr(
                'Compiling OpenType font tables for live browser proof…',
                'جارٍ تجميع جداول OpenType لمعاينة الخط الحية…',
              )}
            </span>
            <span dir="ltr" className="font-mono text-ink-muted">
              GSUB · GPOS · GDEF
            </span>
          </div>
        </div>
      ) : (
        <div
          style={{ minHeight: `${Math.max(54, Math.round(zoomHeightPx * 0.28))}px` }}
          className="flex items-center justify-between gap-3 text-xs text-ink-subtle py-2"
        >
          <span>
            {tr(
              'Click Preview to compile and render the real OpenType font here.',
              'اضغط «معاينة» لتجميع وعرض ملف الخط الحقيقي هنا.',
            )}
          </span>
        </div>
      )}
    </div>
  );
}
