import { Translate } from '@phosphor-icons/react';
import type { ArabicShapingPreviewResult } from '../../../domain/arabicShapingEngine';
import { localizeGlyphForm, useUiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';

export interface PreviewRtlSequenceStripProps {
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
          ? 'h-full flex flex-col bg-surface-base px-4 py-2.5 overflow-hidden'
          : 'space-y-2'
      }
    >
      <div className="flex items-center justify-between gap-2 text-xs shrink-0 mb-2">
        <span className="font-medium text-ink-primary flex items-center gap-1.5">
          <Translate weight="regular" className="w-3.5 h-3.5 text-ink-muted" />
          <span>{tr('RTL Sequence', 'تسلسل الحروف')}</span>
        </span>
        <span className="text-[11px] text-ink-subtle">
          <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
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
            ? 'border-status-danger/35 bg-status-danger/[0.07] hover:bg-status-danger/[0.12]'
            : tok.isReady
              ? 'border-white/[0.08] bg-surface-panel hover:bg-surface-elevated hover:border-white/[0.15]'
              : tok.hasArtwork
                ? 'border-white/[0.07] bg-surface-well hover:bg-surface-elevated hover:border-white/[0.14]'
                : 'border-white/[0.05] bg-surface-base hover:bg-surface-panel hover:border-white/[0.12]';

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
                className={`relative w-full min-h-[62px] flex flex-col items-center justify-center px-2 py-1.5 border rounded-none text-center transition-colors ${cardTone} ${
                  clickable ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {tok.isReady && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 end-1.5 w-1.5 h-1.5 rounded-none bg-accent-primary/80"
                  />
                )}
                <div className="font-arabic-specimen text-base text-ink-bright leading-tight">
                  {tok.sourceText === ' ' ? '␣' : tok.glyph?.referenceDisplay ?? tok.sourceText}
                </div>
                <div className="text-[10px] font-mono text-ink-secondary truncate leading-tight mt-0.5" dir="ltr">
                  {tok.expectedProductionName}
                </div>
                <div className="text-[9px] text-ink-subtle truncate leading-tight">
                  {tok.targetForm === 'uncovered'
                    ? tr('Uncovered', 'غير مشمول')
                    : tok.targetForm === 'whitespace'
                      ? tr('Space', 'مسافة')
                      : localizeGlyphForm(tok.targetForm, locale)}
                </div>
                {tok.attachedMarks.length > 0 && (
                  <div
                    className="text-[9px] font-mono text-accent-soft mt-1 pt-0.5 border-t border-white/[0.06] truncate"
                    dir="ltr"
                  >
                    {tok.attachedMarks
                      .map((m) => `+${m.glyph?.productionName ?? m.codePoint}`)
                      .join(' ')}
                  </div>
                )}
                {tok.kernToNext !== 0 && (
                  <div
                    className="text-[9px] font-mono tabular-nums text-status-warn-soft mt-0.5 pt-0.5 border-t border-white/[0.06]"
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
