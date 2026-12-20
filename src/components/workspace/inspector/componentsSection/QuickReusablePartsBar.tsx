import { Plus, PushPin } from '@phosphor-icons/react';
import { detectComponentCycle } from '../../../../domain/componentResolver';
import type { GlyphDefinition } from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';

interface QuickReusablePartsBarProps {
  glyphId: string;
  glyphsById: Map<string, GlyphDefinition>;
  quickReusableParts: GlyphDefinition[];
  quickPartMode: 'link' | 'copy';
  currentHasArt: boolean;
  isCurrentPinned: boolean;
  onSetQuickPartMode: (mode: 'link' | 'copy') => void;
  onTogglePinCurrentGlyph: () => void;
  onInsertLink: (part: GlyphDefinition) => void;
  onInsertCopy: (part: GlyphDefinition) => void;
}

export function QuickReusablePartsBar({
  glyphId,
  glyphsById,
  quickReusableParts,
  quickPartMode,
  currentHasArt,
  isCurrentPinned,
  onSetQuickPartMode,
  onTogglePinCurrentGlyph,
  onInsertLink,
  onInsertCopy,
}: QuickReusablePartsBarProps) {
  const { tr } = useUiLocale();

  if (quickReusableParts.length === 0 && !currentHasArt) return null;

  return (
    <div
      data-testid="reusable-parts-quickbar"
      className="p-2 bg-surface-well border border-line-subtle space-y-1.5"
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[9.5px] font-bold uppercase tracking-wider text-ink-muted">
          {tr('Quick Parts', 'أجزاء سريعة')}
        </span>
        <div className="flex items-center gap-1">
          <div
            className="inline-flex border border-line-subtle bg-surface-input"
            role="group"
            aria-label={tr('Quick part insert mode', 'وضع إدراج القطعة السريعة')}
          >
            <button
              type="button"
              data-testid="quick-parts-mode-link"
              aria-pressed={quickPartMode === 'link'}
              onClick={() => onSetQuickPartMode('link')}
              className={`px-1.5 py-0.5 text-[9px] font-semibold rounded-none cursor-pointer ${
                quickPartMode === 'link'
                  ? 'bg-accent-surface text-accent-bright'
                  : 'text-ink-muted hover:text-white'
              }`}
            >
              {tr('Link', 'ربط')}
            </button>
            <button
              type="button"
              data-testid="quick-parts-mode-copy"
              aria-pressed={quickPartMode === 'copy'}
              onClick={() => onSetQuickPartMode('copy')}
              className={`px-1.5 py-0.5 text-[9px] font-semibold rounded-none cursor-pointer ${
                quickPartMode === 'copy'
                  ? 'bg-accent-surface text-accent-bright'
                  : 'text-ink-muted hover:text-white'
              }`}
            >
              {tr('Copy', 'نسخ')}
            </button>
          </div>
          {currentHasArt && (
            <button
              type="button"
              data-testid="reusable-parts-pin-current"
              onClick={onTogglePinCurrentGlyph}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[9.5px] rounded-none cursor-pointer ${
                isCurrentPinned ? 'studio-btn-active' : 'studio-chip text-ink-secondary hover:text-white'
              }`}
            >
              <PushPin weight={isCurrentPinned ? 'fill' : 'regular'} className="w-2.5 h-2.5" />
              <span>{isCurrentPinned ? tr('Pinned', 'مثبّت') : tr('Pin', 'تثبيت')}</span>
            </button>
          )}
        </div>
      </div>

      {quickReusableParts.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {quickReusableParts.map((part) => {
            const blocked =
              quickPartMode === 'link' && detectComponentCycle(glyphsById, glyphId, part.id);
            return (
              <button
                key={part.id}
                type="button"
                disabled={blocked}
                data-testid={`quick-part-insert-${part.productionName}`}
                onClick={() => (quickPartMode === 'copy' ? onInsertCopy(part) : onInsertLink(part))}
                title={
                  quickPartMode === 'copy'
                    ? tr(
                        `Insert ${part.productionName} as detached editable outline copy`,
                        `إدراج ${part.productionName} كنسخة مسار مستقلة قابلة للتعديل`,
                      )
                    : tr(
                        `Insert ${part.productionName} as linked component`,
                        `إدراج ${part.productionName} كمكون مرتبط`,
                      )
                }
                className="studio-chip inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] text-ink-primary hover:border-accent-primary hover:text-accent-soft disabled:opacity-35 rounded-none cursor-pointer"
              >
                <Plus weight="bold" className="w-2.5 h-2.5 text-accent-primary" />
                <span dir="rtl" className="font-arabic-specimen text-xs leading-none">
                  {part.referenceDisplay}
                </span>
                <span dir="ltr" className="font-mono text-[9.5px] text-ink-secondary">
                  {part.productionName}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-[10px] text-ink-subtle">
          {tr(
            'Pin this glyph or draw dots/Hamza to insert them here in 1 click.',
            'ثبّت هذا الحرف أو ارسم النقاط والهمزة لإدراجها هنا بنقرة واحدة.',
          )}
        </p>
      )}
    </div>
  );
}
