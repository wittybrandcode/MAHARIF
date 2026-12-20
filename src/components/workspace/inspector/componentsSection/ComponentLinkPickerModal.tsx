import { useMemo } from 'react';
import {
  detectComponentCycle,
  glyphHasResolvedArtwork,
} from '../../../../domain/componentResolver';
import type { FontProject, GlyphDefinition } from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../../../GlyphOutlineThumb';
import { StudioSearchInput } from '../../../ui/StudioSearchInput';

interface ComponentLinkPickerModalProps {
  project: FontProject;
  glyphId: string;
  glyphsById: Map<string, GlyphDefinition>;
  pickerQuery: string;
  onChangePickerQuery: (query: string) => void;
  onAddComponent: (sourceGlyph: GlyphDefinition) => void;
}

export function ComponentLinkPickerModal({
  project,
  glyphId,
  glyphsById,
  pickerQuery,
  onChangePickerQuery,
  onAddComponent,
}: ComponentLinkPickerModalProps) {
  const { tr } = useUiLocale();

  const candidateGlyphs = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return project.glyphs
      .filter((candidate) => {
        if (candidate.id === glyphId) return false;
        const hasArt = glyphHasResolvedArtwork(candidate, glyphsById);
        if (!q) return hasArt;
        return (
          candidate.productionName.toLowerCase().includes(q) ||
          candidate.transliteration.toLowerCase().includes(q) ||
          candidate.arabicName.includes(q) ||
          candidate.baseChar.includes(q) ||
          (candidate.unicode?.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 48);
  }, [glyphId, glyphsById, pickerQuery, project.glyphs]);

  return (
    <div
      data-testid="component-picker-panel"
      className="p-2 bg-surface-well border border-line-default rounded-none space-y-2"
    >
      <StudioSearchInput
        size="sm"
        wrapperClassName="w-full"
        data-testid="component-picker-search"
        value={pickerQuery}
        onChange={(e) => onChangePickerQuery(e.target.value)}
        placeholder={tr('Search glyph or mark (beh, dot…)', 'بحث عن حرف أو نقطة (beh, feh…)')}
        aria-label={tr('Search source glyph component', 'البحث عن مكون حرف مصدري')}
      />

      <div className="max-h-48 overflow-y-auto divide-y divide-surface-hover border border-line-default rounded-none bg-surface-panel">
        {candidateGlyphs.length === 0 ? (
          <div className="py-4 px-2 text-center text-[11px] text-ink-muted">
            {tr(
              'Draw or import at least one base glyph or mark first.',
              'ارسم أو استورد حرفاً أو علامة واحدة على الأقل أولاً.',
            )}
          </div>
        ) : (
          candidateGlyphs.map((candidate) => {
            const wouldCycle = detectComponentCycle(glyphsById, glyphId, candidate.id);
            const hasArt = glyphHasResolvedArtwork(candidate, glyphsById);
            return (
              <button
                key={candidate.id}
                type="button"
                data-testid={`component-candidate-${candidate.productionName}`}
                disabled={wouldCycle || !hasArt}
                onClick={() => onAddComponent(candidate)}
                className={`w-full px-2 py-1.5 flex items-center justify-between gap-2 text-start text-[11px] transition-colors ${
                  wouldCycle || !hasArt
                    ? 'opacity-45 cursor-not-allowed text-ink-muted'
                    : 'hover:bg-surface-hover text-ink-primary cursor-pointer'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-none bg-surface-base border border-line-default flex items-center justify-center shrink-0 overflow-hidden">
                    {hasArt ? (
                      <GlyphOutlineThumb
                        glyph={candidate}
                        fontMetrics={project.metrics}
                        glyphsById={glyphsById}
                        className="w-full h-full"
                      />
                    ) : (
                      <span dir="rtl" className="font-arabic-specimen text-xs text-ink-dim">
                        {candidate.referenceDisplay}
                      </span>
                    )}
                  </span>
                  <span dir="ltr" className="font-mono truncate">
                    {candidate.productionName}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {wouldCycle ? (
                    <span className="text-[10px] font-mono text-status-warn-soft">
                      {tr('Cycle', 'دائري')}
                    </span>
                  ) : !hasArt ? (
                    <span className="text-[10px] text-ink-dim">{tr('Empty', 'فارغ')}</span>
                  ) : (
                    <span dir="rtl" className="font-arabic-specimen text-xs text-ink-muted">
                      {candidate.referenceDisplay}
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
