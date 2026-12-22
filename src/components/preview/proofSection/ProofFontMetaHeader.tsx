import { DownloadSimple, Play, SlidersHorizontal } from '@phosphor-icons/react';
import type { LocalFontFormat } from '../../../domain/localFontCompiler';
import type { VariableFontFormat } from '../../../domain/variable/variableFontCompiler';
import { useUiLocale } from '../../../i18n/uiLocale';
import type {
  LocalFontProofState,
  VariableFontProofState,
} from '../../../services/localFontProof';
import type { LocalHarfBuzzShapeResult } from '../../../services/localHarfBuzzShaper';

export type PreviewProofFormat = LocalFontFormat | VariableFontFormat;

export function isVariableProofFormat(fmt: PreviewProofFormat): fmt is VariableFontFormat {
  return fmt === 'vf-ttf' || fmt === 'vf-woff2';
}

export function formatProofBadgeLabel(fmt: PreviewProofFormat): string {
  if (fmt === 'vf-ttf') return 'VF.TTF';
  if (fmt === 'vf-woff2') return 'VF.WOFF2';
  return `.${fmt.toUpperCase()}`;
}

interface ProofFontMetaHeaderProps {
  proofFormat: PreviewProofFormat;
  vfEnabled: boolean;
  isVfMode: boolean;
  isBusy: boolean;
  currentLoaded: boolean;
  currentError: string | null | undefined;
  currentStale: boolean;
  activeProof: LocalFontProofState | null;
  activeVariableProof: VariableFontProofState | null;
  axesRangeSummary: string;
  liveCoordsSummary: string;
  harfBuzzResult: LocalHarfBuzzShapeResult | null;
  harfBuzzLoading: boolean;
  formatButtons: readonly PreviewProofFormat[];
  onSetProofFormat: (fmt: PreviewProofFormat) => void;
  onSyncVariableMasters?: () => void;
  onPreviewClick: () => void;
  onDownloadClick: () => void;
}

export function ProofFontMetaHeader({
  proofFormat,
  vfEnabled,
  isVfMode,
  isBusy,
  currentLoaded,
  currentError,
  currentStale,
  activeProof,
  activeVariableProof,
  axesRangeSummary,
  liveCoordsSummary,
  harfBuzzResult,
  harfBuzzLoading,
  formatButtons,
  onSetProofFormat,
  onSyncVariableMasters,
  onPreviewClick,
  onDownloadClick,
}: ProofFontMetaHeaderProps) {
  const { tr, t } = useUiLocale();

  return (
    <div className="px-4 py-2.5 border-b border-white/[0.06] bg-surface-well flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
        <span className="font-semibold text-ink-bright">
          {isVfMode
            ? tr('Live Variable Font Proof', 'المعاينة الحية للخط المتغير')
            : tr('Live Font Proof', 'المعاينة الحية')}
        </span>
        {isVfMode && activeVariableProof?.loaded ? (
          <span
            data-testid="text-preview-fontface-status"
            className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-ink-secondary"
          >
            <span aria-hidden="true" className="text-white/20">·</span>
            <span dir="ltr" className="font-mono tabular-nums text-accent-soft">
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
                <span className="text-status-warn-soft">{tr('Stale', 'قديم')}</span>
              </>
            )}
          </span>
        ) : !isVfMode && activeProof?.loaded ? (
          <span
            data-testid="text-preview-fontface-status"
            className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-ink-secondary"
          >
            <span aria-hidden="true" className="text-white/20">·</span>
            <span dir="ltr" className="font-mono tabular-nums text-accent-soft">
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
                <span className="text-status-warn-soft">{tr('Stale', 'قديم')}</span>
              </>
            )}
          </span>
        ) : (
          <span
            data-testid="text-preview-fontface-status"
            className="text-[11px] text-ink-subtle"
          >
            {currentError ? currentError : tr('Not loaded', 'لم يتم التحميل')}
          </span>
        )}
        <span aria-hidden="true" className="text-white/20">·</span>
        <span
          data-testid="preview-shaper-engine-indicator"
          className="text-[10.5px] text-ink-subtle"
        >
          {currentLoaded ? (
            harfBuzzLoading ? (
              <>
                {tr('Shaper:', 'المحرك:')}{' '}
                <span dir="ltr" className="font-mono text-ink-secondary">
                  HarfBuzz WASM…
                </span>
              </>
            ) : (
              <span dir="ltr" className="font-mono tabular-nums text-ink-muted">
                {harfBuzzResult ? harfBuzzResult.shaperVersion : 'HarfBuzz WASM'}
                {isVfMode ? ` · ${liveCoordsSummary}` : ''}
              </span>
            )
          ) : (
            tr('JS Preview', 'المعاينة السريعة (JS)')
          )}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          dir="ltr"
          className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none text-[10px] font-mono gap-0.5"
        >
          {formatButtons.map((fmt) => (
            <button
              key={fmt}
              type="button"
              data-testid={`preview-proof-format-${fmt}`}
              onClick={() => onSetProofFormat(fmt)}
              className={`px-2 py-0.5 rounded-none cursor-pointer uppercase transition-colors whitespace-nowrap ${
                proofFormat === fmt
                  ? 'bg-surface-elevated text-ink-bright font-medium'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              {formatProofBadgeLabel(fmt)}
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
            className="studio-btn-active inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal weight="bold" className="w-3 h-3" />
            <span>{tr('Enable VF', 'تفعيل الخط المتغير')}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="text-preview-load-otf-btn"
          disabled={isBusy}
          onClick={onPreviewClick}
          className="studio-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap disabled:opacity-50"
        >
          <Play weight="fill" className="w-3 h-3" />
          <span>
            {isBusy
              ? tr('Building', 'جارٍ البناء')
              : currentLoaded
                ? tr('Reload', 'إعادة تحميل')
                : t('common.preview')}{' '}
            <span dir="ltr" className="font-mono">
              {formatProofBadgeLabel(proofFormat)}
              {isBusy ? '…' : ''}
            </span>
          </span>
        </button>

        <button
          type="button"
          data-testid="text-preview-download-otf-btn"
          disabled={isBusy}
          onClick={onDownloadClick}
          className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap disabled:opacity-50"
        >
          <DownloadSimple weight="bold" className="w-3 h-3 text-ink-muted" />
          <span>
            {t('common.download')}{' '}
            <span dir="ltr" className="font-mono">
              {formatProofBadgeLabel(proofFormat)}
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}
