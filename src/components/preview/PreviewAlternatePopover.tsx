import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, PenNib, Sparkle, X } from '@phosphor-icons/react';
import { glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';

interface PreviewAlternatePopoverProps {
  project: FontProject;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  baseGlyph: GlyphDefinition;
  activeGlyph: GlyphDefinition;
  alternates: GlyphDefinition[];
  anchorCenterX: number;
  anchorTopY: number;
  anchorBottomY: number;
  onSelectGlyph: (glyph: GlyphDefinition) => void;
  onOpenGlyphInWorkspace: (glyphId: string) => void;
  onClose: () => void;
}

const POPOVER_WIDTH_PX = 368;
const VIEWPORT_MARGIN_PX = 12;
const ANCHOR_GAP_PX = 8;

export function PreviewAlternatePopover({
  project,
  glyphsById,
  baseGlyph,
  activeGlyph,
  alternates,
  anchorCenterX,
  anchorTopY,
  anchorBottomY,
  onSelectGlyph,
  onOpenGlyphInWorkspace,
  onClose,
}: PreviewAlternatePopoverProps) {
  const { locale, tr } = useUiLocale();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState(236);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (popoverRef.current && target && !popoverRef.current.contains(target)) {
        onClose();
      }
    };
    const handleResize = () => onClose();
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const h = el.getBoundingClientRect().height;
    if (h > 0 && Math.abs(h - measuredHeight) > 1) {
      setMeasuredHeight(h);
    }
  }, [alternates.length, measuredHeight]);

  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;

  const effectiveWidth = Math.min(POPOVER_WIDTH_PX, Math.max(260, viewportWidth - VIEWPORT_MARGIN_PX * 2));
  const rawLeft = anchorCenterX - effectiveWidth / 2;
  const clampedLeft = Math.max(
    VIEWPORT_MARGIN_PX,
    Math.min(rawLeft, Math.max(VIEWPORT_MARGIN_PX, viewportWidth - effectiveWidth - VIEWPORT_MARGIN_PX)),
  );

  const belowTop = anchorBottomY + ANCHOR_GAP_PX;
  const fitsBelow = belowTop + measuredHeight <= viewportHeight - VIEWPORT_MARGIN_PX;
  const aboveTop = anchorTopY - measuredHeight - ANCHOR_GAP_PX;
  const preferredTop = fitsBelow
    ? belowTop
    : aboveTop >= VIEWPORT_MARGIN_PX
      ? aboveTop
      : Math.max(VIEWPORT_MARGIN_PX, viewportHeight - measuredHeight - VIEWPORT_MARGIN_PX);

  const choices: Array<{ glyph: GlyphDefinition; isBase: boolean; tagLabel: string }> = [
    {
      glyph: baseGlyph,
      isBase: true,
      tagLabel: tr('base', 'أساسي'),
    },
    ...alternates.map((alt) => ({
      glyph: alt,
      isBase: false,
      tagLabel: alt.openTypeFeature ?? 'salt',
    })),
  ];

  const baseTitle = locale === 'ar' ? baseGlyph.arabicName : baseGlyph.transliteration;

  const content = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={tr('Stylistic alternates picker', 'اختيار البدائل الأسلوبية للحرف')}
      data-testid="preview-alternate-popover"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      style={{
        left: `${Math.round(clampedLeft)}px`,
        top: `${Math.round(preferredTop)}px`,
        width: `${Math.round(effectiveWidth)}px`,
      }}
      className="fixed z-[80] bg-surface-panel border border-line-strong rounded-none shadow-2xl"
    >
      {/* Header */}
      <div className="px-3 py-2 bg-surface-well border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5">
          <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          <span className="text-[11.5px] font-semibold text-ink-bright truncate">
            {baseTitle}
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span className="text-[10.5px] text-ink-muted shrink-0">
            {localizeGlyphForm(baseGlyph.form, locale)}
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span className="text-[10.5px] font-mono tabular-nums text-accent-soft shrink-0">
            {alternates.length} {tr('alt', 'بدائل')}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={tr('Close alternates picker', 'إغلاق قائمة البدائل')}
          data-testid="preview-alternate-popover-close"
          className="studio-btn p-1 rounded-none cursor-pointer shrink-0"
        >
          <X weight="bold" className="w-3 h-3" />
        </button>
      </div>

      {/* Choice Grid (Base + All Linked Alternates) */}
      <div className="p-2.5 grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-[248px] overflow-y-auto">
        {choices.map((item) => {
          const isSelected = item.glyph.id === activeGlyph.id;
          const hasArtwork = glyphHasResolvedArtwork(item.glyph, glyphsById);
          return (
            <button
              key={item.glyph.id}
              type="button"
              data-testid={`preview-alternate-option-${item.glyph.productionName}`}
              aria-pressed={isSelected}
              onClick={() => onSelectGlyph(item.glyph)}
              title={item.glyph.productionName}
              className={`group relative flex flex-col items-stretch text-start p-1.5 rounded-none border transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-accent-primary/10 border-accent-primary text-ink-bright'
                  : 'bg-surface-canvas border-white/[0.08] text-ink-secondary hover:border-white/[0.22] hover:text-ink-primary'
              }`}
            >
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 end-1 w-3.5 h-3.5 bg-accent-primary text-[#0E1116] flex items-center justify-center"
                >
                  <Check weight="bold" className="w-2.5 h-2.5" />
                </span>
              )}
              <div className="h-12 w-full flex items-center justify-center overflow-hidden">
                {hasArtwork ? (
                  <GlyphOutlineThumb
                    glyph={item.glyph}
                    fontMetrics={project.metrics}
                    glyphsById={glyphsById}
                    className="w-full h-full p-0.5"
                  />
                ) : (
                  <span
                    dir="rtl"
                    className="font-arabic-specimen text-xl text-ink-muted leading-none"
                  >
                    {item.glyph.referenceDisplay || item.glyph.baseChar}
                  </span>
                )}
              </div>
              <div className="mt-1 pt-1 border-t border-white/[0.06] flex flex-col gap-0.5">
                <span
                  dir="ltr"
                  className={`text-[9.5px] font-mono leading-tight truncate ${
                    isSelected ? 'text-accent-primary font-semibold' : 'text-ink-subtle'
                  }`}
                >
                  {item.tagLabel}
                </span>
                <span
                  dir="ltr"
                  className="text-[9px] font-mono leading-tight text-ink-muted truncate"
                >
                  {item.glyph.productionName}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer: Active Glyph Name + Direct Open in Workspace */}
      <div className="px-3 py-2 bg-surface-well border-t border-white/[0.08] flex items-center justify-between gap-2">
        <span dir="ltr" className="font-mono text-[10.5px] text-ink-secondary truncate min-w-0">
          {activeGlyph.productionName}
        </span>
        <button
          type="button"
          data-testid="preview-alternate-open-workspace-btn"
          onClick={() => {
            onClose();
            onOpenGlyphInWorkspace(activeGlyph.id);
          }}
          className="studio-btn-elevated inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap shrink-0"
        >
          <PenNib weight="fill" className="w-3.5 h-3.5 text-accent-primary" />
          <span>{tr('Open in Workspace', 'فتح في مساحة الرسم')}</span>
        </button>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
