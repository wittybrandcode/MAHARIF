import { LinkSimple, LockSimple, Sparkle } from '@phosphor-icons/react';
import type { computeHorizontalSpacingBands } from '../../domain/spacingRulerEngine';
import { useUiLocale } from '../../i18n/uiLocale';

type SpacingBands = NonNullable<ReturnType<typeof computeHorizontalSpacingBands>>;

export interface SpacingRulerInspectorProps {
  bands: SpacingBands;
  lsbLinkExpr: string | null;
  rsbLinkExpr: string | null;
  dependentCount: number;
  pointerFontPos: { x: number; y: number } | null;
  missingRecommendedCount: number;
  onAutoPlaceAnchors: () => void;
}

export function SpacingRulerInspector({
  bands,
  lsbLinkExpr,
  rsbLinkExpr,
  dependentCount,
  pointerFontPos,
  missingRecommendedCount,
  onAutoPlaceAnchors,
}: SpacingRulerInspectorProps) {
  const { tr } = useUiLocale();

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#171A20] border-t border-[#323741] text-[11px]">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <div
          dir="ltr"
          data-testid="spacing-telemetry-readout"
          className="inline-flex items-center gap-2 font-mono tabular-nums text-ink-primary"
        >
          <span>
            <span className="text-ink-subtle">AW</span>{' '}
            <strong className="text-status-info-soft">{bands.advanceWidth}u</strong>
          </span>
          <span className="text-line-default">·</span>
          <span>
            <span className="text-ink-subtle">LSB</span>{' '}
            <strong className={bands.isLsbNegative ? 'text-status-danger-soft' : 'text-accent-soft'}>
              {bands.lsb}u
            </strong>
          </span>
          <span className="text-line-default">·</span>
          <span>
            <span className="text-ink-subtle">Ink</span>{' '}
            <span>{bands.inkWidth}u</span>
          </span>
          <span className="text-line-default">·</span>
          <span>
            <span className="text-ink-subtle">RSB</span>{' '}
            <strong className={bands.isRsbNegative ? 'text-status-danger-soft' : 'text-status-info-soft'}>
              {bands.rsb}u
            </strong>
          </span>
        </div>

        {!bands.hasRealInk && (
          <span className="text-ink-subtle">
            · {tr('Ghost reference (slot empty)', 'مرجع إرشادي (الخانة غير مرسومة بعد)')}
          </span>
        )}

        {(lsbLinkExpr || rsbLinkExpr) && (
          <span className="inline-flex items-center gap-1 text-status-info">
            <LockSimple weight="bold" className="w-3 h-3" />
            <span dir="ltr" className="font-mono">
              {[lsbLinkExpr && `LSB ${lsbLinkExpr}`, rsbLinkExpr && `RSB ${rsbLinkExpr}`]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        )}

        {dependentCount > 0 && (
          <span
            data-testid="spacing-dependents-notice"
            className="inline-flex items-center gap-1 text-status-info"
          >
            <LinkSimple weight="bold" className="w-3 h-3" />
            <span>
              {tr(
                `Updates ${dependentCount} linked glyphs`,
                `يحدّث ${dependentCount} محرفاً تابعاً تلقائياً`,
              )}
            </span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        {pointerFontPos && (
          <span dir="ltr" className="hidden lg:inline font-mono tabular-nums text-ink-subtle">
            X {pointerFontPos.x}u · Y {pointerFontPos.y}u
          </span>
        )}
        <span dir="ltr" className="hidden sm:inline font-mono text-[10px] text-ink-dim">
          5u · Shift 10u · Alt 1u
        </span>
        {missingRecommendedCount > 0 && (
          <button
            type="button"
            data-testid="spacing-stage-auto-anchors"
            onClick={onAutoPlaceAnchors}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-[#253118] border border-accent-primary/60 text-accent-soft hover:bg-[#2F3F1F] rounded-none cursor-pointer"
          >
            <Sparkle weight="fill" className="w-3 h-3" />
            <span>
              {tr(
                `Auto-Place Anchors (+${missingRecommendedCount})`,
                `وضع المرتكزات تلقائياً (+${missingRecommendedCount})`,
              )}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
