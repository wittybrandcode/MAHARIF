import { DownloadSimple, Play, Translate } from '@phosphor-icons/react';
import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import type { LocalFontCompileOptions, LocalFontFormat } from '../../domain/localFontCompiler';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import type { LocalFontProofState } from '../../services/localFontProof';
import type { LocalHarfBuzzShapeResult } from '../../services/localHarfBuzzShaper';
import { StudioTooltip } from '../StudioTooltip';

interface PreviewFontProofSectionProps {
  sampleText: string;
  zoomHeightPx: number;
  proofFormat: LocalFontFormat;
  buildingLocalFont: boolean;
  activeProof: LocalFontProofState | null;
  isProofStale: boolean;
  showSystemReference: boolean;
  fontFeatureSettings: string;
  shaped: ArabicShapingPreviewResult;
  harfBuzzResult: LocalHarfBuzzShapeResult | null;
  harfBuzzLoading: boolean;
  onSetProofFormat: (fmt: LocalFontFormat) => void;
  onBuildLocalFontProof: (options?: LocalFontCompileOptions) => Promise<void>;
  onDownloadLocalOtf: (options?: LocalFontCompileOptions) => Promise<void>;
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
          ? 'h-full flex flex-col bg-[#1B1E24] px-4 py-2 overflow-hidden'
          : 'space-y-2'
      }
    >
      <div className="flex items-center justify-between gap-2 text-xs shrink-0 mb-1.5">
        <span className="font-semibold text-[#DCE0E8] flex items-center gap-1.5">
          <Translate weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
          <span>{tr('RTL Sequence', 'تسلسل الحروف')}</span>
        </span>
        <span className="text-[11px] text-[#8E95A2]">
          <span dir="ltr" className="font-mono tabular-nums">
            {shaped.tokens.length}
          </span>{' '}
          {tr('tokens', 'وحدة')}
        </span>
      </div>

      <div
        data-testid="text-preview-token-strip"
        dir="rtl"
        className={`grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-1.5 ${
          dockedInSplitPane ? 'flex-1 min-h-0 overflow-y-auto content-start pe-0.5' : ''
        }`}
      >
        {shaped.tokens.map((tok) => {
          const clickable = tok.glyph !== null;
          const borderClass = tok.isReady
            ? 'border-[#4A6B29] bg-[#1D2817]'
            : tok.hasArtwork
              ? 'border-[#59606F] bg-[#2C3038]'
              : tok.kind === 'uncovered'
                ? 'border-[#7F2D36] bg-[#522026]'
                : 'border-[#434853] bg-[#242830] hover:border-[#8CC63F]';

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
                className={`w-full px-1.5 py-1 border rounded-none text-center transition-colors ${borderClass} ${
                  clickable ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                <div className="font-arabic-specimen text-base text-[#DCE0E8] leading-tight">
                  {tok.sourceText === ' ' ? '␣' : tok.glyph?.referenceDisplay ?? tok.sourceText}
                </div>
                <div className="text-[10px] font-mono text-[#DCE0E8] truncate leading-tight" dir="ltr">
                  {tok.expectedProductionName}
                </div>
                <div className="text-[9px] text-[#8E95A2] truncate leading-tight">
                  {tok.targetForm === 'uncovered'
                    ? tr('Uncovered', 'غير مشمول')
                    : tok.targetForm === 'whitespace'
                      ? tr('Space', 'مسافة')
                      : localizeGlyphForm(tok.targetForm, locale)}
                </div>
                {tok.attachedMarks.length > 0 && (
                  <div
                    className="text-[9px] font-mono text-[#8CC63F] mt-0.5 pt-0.5 border-t border-[#3A3E47] truncate"
                    dir="ltr"
                  >
                    {tok.attachedMarks
                      .map((m) => `+${m.glyph?.productionName ?? m.codePoint}`)
                      .join(' ')}
                  </div>
                )}
                {tok.kernToNext !== 0 && (
                  <div
                    className="text-[9px] font-mono tabular-nums text-[#E6C47A] mt-0.5 pt-0.5 border-t border-[#3A3E47]"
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

export function PreviewFontProofSection({
  sampleText,
  zoomHeightPx,
  proofFormat,
  buildingLocalFont,
  activeProof,
  isProofStale,
  showSystemReference,
  fontFeatureSettings,
  shaped,
  harfBuzzResult,
  harfBuzzLoading,
  onSetProofFormat,
  onBuildLocalFontProof,
  onDownloadLocalOtf,
  onOpenGlyph,
  omitTokenStrip = false,
}: PreviewFontProofSectionProps) {
  const { tr } = useUiLocale();

  return (
    <>
      <section
        data-testid="text-preview-fontface-proof"
        className="bg-[#242830] border border-[#434853] rounded-none overflow-hidden"
      >
        <div className="px-3.5 py-2 border-b border-[#3A3E47] bg-[#2A2E37] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[#DCE0E8]">
              {tr('Live Font Proof', 'المعاينة الحية')}
            </span>
            {activeProof?.loaded ? (
              <span
                data-testid="text-preview-fontface-status"
                className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-[#8CC63F]"
              >
                <span dir="ltr" className="font-mono tabular-nums">
                  {activeProof.result.format.toUpperCase()}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <span dir="ltr" className="font-mono tabular-nums">
                    {activeProof.result.outlinedCount}
                  </span>{' '}
                  {tr('glyphs', 'حرف')}
                </span>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {activeProof.result.gsubRulesCount} GSUB
                  {activeProof.result.hasGpos
                    ? ` · GPOS(${activeProof.result.gpos.features.join('/')})`
                    : ''}
                </span>
                {isProofStale && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{tr('Stale', 'قديم')}</span>
                  </>
                )}
              </span>
            ) : (
              <span
                data-testid="text-preview-fontface-status"
                className="text-[11px] text-[#8E95A2]"
              >
                {activeProof?.error ? activeProof.error : tr('Not loaded', 'لم يتم التحميل')}
              </span>
            )}
            <span
              data-testid="preview-shaper-engine-indicator"
              className="text-[10px] px-1.5 py-0.5 rounded-none bg-[#1B1E24] border border-[#434853] text-[#B8BEC9]"
            >
              {activeProof?.loaded ? (
                harfBuzzLoading ? (
                  <>
                    {tr('Shaper:', 'المحرك:')}{' '}
                    <span dir="ltr" className="font-mono">
                      HarfBuzz WASM…
                    </span>
                  </>
                ) : (
                  <span dir="ltr" className="font-mono">
                    {harfBuzzResult ? harfBuzzResult.shaperVersion : 'HarfBuzz WASM'}
                  </span>
                )
              ) : (
                tr('Shaper: JS Preview', 'المحرك: معاينة JS السريعة')
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              dir="ltr"
              className="inline-flex p-0.5 bg-[#1B1E24] border border-[#434853] rounded-none text-[10px] font-mono gap-0.5"
            >
              {(['otf', 'ttf', 'woff', 'woff2'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  data-testid={`preview-proof-format-${fmt}`}
                  onClick={() => onSetProofFormat(fmt)}
                  className={`px-2 py-0.5 rounded-none cursor-pointer uppercase transition-colors ${
                    proofFormat === fmt
                      ? 'studio-btn-active'
                      : 'studio-btn text-[#B8BEC9]'
                  }`}
                >
                  .{fmt}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="text-preview-load-otf-btn"
              disabled={buildingLocalFont}
              onClick={() => void onBuildLocalFontProof({ format: proofFormat })}
              className="studio-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Play weight="fill" className="w-3 h-3" />
              <span>
                {buildingLocalFont
                  ? tr('Building', 'جارٍ البناء')
                  : activeProof?.loaded
                    ? tr('Reload', 'إعادة تحميل')
                    : tr('Preview', 'معاينة')}{' '}
                <span dir="ltr" className="font-mono">
                  .{proofFormat.toUpperCase()}
                  {buildingLocalFont ? '…' : ''}
                </span>
              </span>
            </button>

            <button
              type="button"
              data-testid="text-preview-download-otf-btn"
              disabled={buildingLocalFont}
              onClick={() => void onDownloadLocalOtf({ format: proofFormat })}
              className="studio-btn-elevated inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <DownloadSimple weight="fill" className="w-3 h-3" />
              <span>
                {tr('Download', 'تنزيل')}{' '}
                <span dir="ltr" className="font-mono">
                  .{proofFormat.toUpperCase()}
                </span>
              </span>
            </button>
          </div>
        </div>

        <div className="px-4 py-4 bg-[#1B1E24]">
          {activeProof?.loaded ? (
            <div className="space-y-3">
              <div
                data-testid="text-preview-fontface-specimen"
                dir="rtl"
                style={{
                  fontFamily: `"${activeProof.fontFamily}", sans-serif`,
                  fontSize: `${Math.max(36, Math.round(zoomHeightPx * 0.24))}px`,
                  lineHeight: 1.5,
                  fontFeatureSettings,
                  fontVariantLigatures: 'common-ligatures contextual',
                }}
                className="text-right text-[#F3F5F8] break-words select-text"
              >
                {sampleText}
              </div>

              {harfBuzzResult && (
                <div
                  data-testid="preview-harfbuzz-run"
                  className="pt-2.5 border-t border-[#3A3E47] space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#8E95A2]">
                    <span>
                      {tr(
                        'OpenType Shaping Output (Visual LTR Order)',
                        'مخرجات التشكيل الفعلي من جداول OpenType (الترتيب البصري)',
                      )}
                    </span>
                    {activeProof.result.outlinedCount > 0 ? (
                      <span dir="ltr" className="font-mono tabular-nums text-[#B8BEC9]">
                        {harfBuzzResult.glyphs.length} glyphs · {harfBuzzResult.totalAdvanceWidth}u
                      </span>
                    ) : (
                      <span className="text-[#B8BEC9]">
                        {tr('0 outlined glyphs', '0 حروف مرسومة')}
                      </span>
                    )}
                  </div>
                  {activeProof.result.outlinedCount > 0 ? (
                    <div dir="ltr" className="flex flex-wrap gap-1.5">
                      {harfBuzzResult.glyphs.slice(0, 48).map((g, idx) => (
                        <span
                          key={`${g.glyphId}_${g.cluster}_${idx}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#242830] border border-[#434853] rounded-none text-[10px] font-mono tabular-nums text-[#DCE0E8]"
                        >
                          <span className="text-[#8CC63F]">{g.glyphName}</span>
                          <span className="text-[#8E95A2]">{g.xAdvance}u</span>
                          {(g.xOffset !== 0 || g.yOffset !== 0) && (
                            <span className="text-[#B8BEC9]">
                              ({g.xOffset >= 0 ? `+${g.xOffset}` : g.xOffset},{g.yOffset >= 0 ? `+${g.yOffset}` : g.yOffset})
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

              <div className="text-[11px] font-mono text-[#8E95A2] flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#3A3E47]">
                <span>{activeProof.result.filename}</span>
                <span className="text-[#8CC63F]">
                  {activeProof.result.tables.join(' · ')}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#8E95A2]">
              {tr('Not loaded', 'لم يتم التحميل')}
            </div>
          )}
        </div>
      </section>

      {showSystemReference && (
        <section className="bg-[#242830] border border-[#434853] rounded-none px-4 py-3 flex items-center justify-between gap-4">
          <span className="text-[11px] text-[#8E95A2] shrink-0">
            {tr('System Font', 'خط النظام')}
          </span>
          <div
            dir="rtl"
            className="text-3xl font-arabic-specimen text-[#DCE0E8] leading-relaxed text-right flex-1"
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
