import { ArrowLeft, ArrowRight, LinkBreak, LinkSimple, LockSimple } from '@phosphor-icons/react';
import type { ArabicMetricFamilyContext } from '../../domain/metricsLinking';
import type { GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

export interface SpacingLinkedFamilyBarProps {
  familyContext: ArabicMetricFamilyContext | null;
  onSelectGlyph?: (glyphId: string) => void;
  onLinkArabicFamily?: (masterGlyph: GlyphDefinition) => void;
  onUnlinkArabicFamily?: (masterGlyph: GlyphDefinition) => void;
}

/**
 * Visual Arabic Linked Metrics chain bar inside SpacingRulerStage.
 * Shows the rasm master and dotted siblings (e.g. ب ← ت ث) with live link state
 * and a 1-click Link / Unlink toggle that propagates LSB & RSB automatically.
 */
export function SpacingLinkedFamilyBar({
  familyContext,
  onSelectGlyph,
  onLinkArabicFamily,
  onUnlinkArabicFamily,
}: SpacingLinkedFamilyBarProps) {
  const { locale, tr } = useUiLocale();
  const isArabic = locale === 'ar';

  if (!familyContext) return null;

  const { family, masterGlyph, members, unlinkedCount, linkedCount } = familyContext;
  const allLinked = unlinkedCount === 0;
  const ChainArrow = isArabic ? ArrowLeft : ArrowRight;

  return (
    <div
      data-testid="spacing-linked-family-bar"
      data-family-id={family.id}
      data-all-linked={allLinked ? 'true' : 'false'}
      className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-surface-well border-t border-white/[0.06] text-[11px]"
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="inline-flex items-center gap-1.5 text-ink-secondary font-medium shrink-0">
          <LinkSimple
            weight="bold"
            className={`w-3.5 h-3.5 ${allLinked ? 'text-status-info' : 'text-accent-primary'}`}
          />
          <span>{tr('Linked Metrics', 'ربط المقاييس')}</span>
        </span>

        <span className="text-white/[0.14]" aria-hidden="true">
          |
        </span>

        {/* Visual Family Member Chain: Master -> Sibling 1 -> Sibling 2 */}
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label={isArabic ? family.labelAr : family.labelEn}
        >
          {members.map((member, index) => {
            const glyph = member.glyph;
            const displayChar = glyph.referenceDisplay || glyph.baseChar;
            return (
              <div key={glyph.id} className="inline-flex items-center gap-1">
                {index > 0 && (
                  <ChainArrow
                    weight="bold"
                    className={`w-3 h-3 shrink-0 ${
                      member.isFullyLinked ? 'text-status-info' : 'text-ink-muted/60'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <button
                  type="button"
                  data-testid={`linked-family-member-${glyph.productionName}`}
                  onClick={() => onSelectGlyph?.(glyph.id)}
                  title={
                    member.isMaster
                      ? tr(
                          `Master reference: ${glyph.productionName} (LSB ${glyph.metrics.leftSideBearing}u, RSB ${glyph.metrics.rightSideBearing}u)`,
                          `الحرف المرجعي: ${glyph.productionName} (LSB ${glyph.metrics.leftSideBearing}u, RSB ${glyph.metrics.rightSideBearing}u)`,
                        )
                      : member.isFullyLinked
                        ? tr(
                            `Linked to ${masterGlyph.productionName} (LSB & RSB synced)`,
                            `مرتبط بالمرجع ${masterGlyph.productionName} (مزامنة LSB و RSB)`,
                          )
                        : tr(
                            `Independent metrics — click Link Family to sync with ${masterGlyph.productionName}`,
                            `مقاييس مستقلة — انقر ربط العائلة للمزامنة مع ${masterGlyph.productionName}`,
                          )
                  }
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-none border transition-colors cursor-pointer ${
                    member.isActive
                      ? 'bg-surface-elevated border-accent-primary text-ink-bright'
                      : member.isMaster
                        ? 'bg-surface-input border-white/[0.12] text-ink-primary hover:border-white/[0.24]'
                        : member.isFullyLinked
                          ? 'bg-status-info/10 border-status-info/40 text-status-info-soft hover:border-status-info/70'
                          : 'bg-surface-input border-white/[0.07] text-ink-secondary hover:text-ink-bright hover:border-white/[0.18]'
                  }`}
                >
                  <span
                    dir="rtl"
                    className="font-arabic-specimen text-xs leading-none"
                    aria-hidden="true"
                  >
                    {displayChar}
                  </span>
                  <span dir="ltr" className="font-mono text-[10.5px]">
                    {glyph.productionName}
                  </span>
                  {member.isMaster ? (
                    <span className="text-[9.5px] font-medium text-accent-soft">
                      {tr('Master', 'مرجع')}
                    </span>
                  ) : member.isFullyLinked ? (
                    <LockSimple weight="bold" className="w-2.5 h-2.5 text-status-info" />
                  ) : null}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 1-Click Family Link / Unlink Action */}
      <div className="flex items-center gap-2 shrink-0">
        {!allLinked && onLinkArabicFamily ? (
          <button
            type="button"
            data-testid="spacing-link-family-btn"
            onClick={() => onLinkArabicFamily(masterGlyph)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-accent-surface border border-accent-primary/60 text-accent-soft hover:bg-accent-primary/20 rounded-none cursor-pointer transition-colors whitespace-nowrap"
          >
            <LinkSimple weight="bold" className="w-3 h-3" />
            <span>
              {tr(
                `Link Family (${unlinkedCount})`,
                `ربط العائلة بنقرة (${unlinkedCount})`,
              )}
            </span>
          </button>
        ) : (
          <div className="inline-flex items-center gap-2">
            <span className="text-[11px] text-status-info-soft whitespace-nowrap">
              {tr(
                `Family synced (${linkedCount})`,
                `العائلة متزامنة (${linkedCount})`,
              )}
            </span>
            {onUnlinkArabicFamily && (
              <button
                type="button"
                data-testid="spacing-unlink-family-btn"
                onClick={() => onUnlinkArabicFamily(masterGlyph)}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] text-ink-secondary hover:text-ink-bright bg-surface-input border border-white/[0.08] hover:border-white/[0.2] rounded-none cursor-pointer transition-colors whitespace-nowrap"
              >
                <LinkBreak weight="bold" className="w-3 h-3" />
                <span>{tr('Unlink', 'فك الربط')}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
