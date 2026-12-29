import { CaretLeft, CaretRight, Eye } from '@phosphor-icons/react';
import type { ResolvedKerningTemplate } from '../../domain/kerningEngine';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';

interface KerningQuickNavBarProps {
  templates: ResolvedKerningTemplate[];
  rightName: string;
  leftName: string;
  totalPairsCount: number;
  onSelectTemplate: (tpl: ResolvedKerningTemplate) => void;
  onStepPair: (direction: 1 | -1) => void;
  onOpenPreview: () => void;
}

export function KerningQuickNavBar({
  templates,
  rightName,
  leftName,
  totalPairsCount,
  onSelectTemplate,
  onStepPair,
  onOpenPreview,
}: KerningQuickNavBarProps) {
  const { locale, tr } = useUiLocale();
  const isAr = locale === 'ar';
  const tunedTemplateCount = templates.filter(
    (t) => t.currentValue !== null && t.currentValue !== 0,
  ).length;

  return (
    <div
      data-testid="kerning-quick-nav-bar"
      className="px-4 py-2 border-b border-white/[0.07] bg-surface-well flex flex-wrap items-center justify-between gap-2 shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <h1 className="sr-only">{tr('Kerning', 'التقارب')}</h1>
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary whitespace-nowrap">
          {tr('Common Arabic Pairs', 'الأزواج العربية الشائعة')}
        </span>
        <span className="hidden md:inline text-[11px] font-mono tabular-nums text-ink-subtle whitespace-nowrap">
          · {tunedTemplateCount}/{templates.length} · {totalPairsCount} {tr('total', 'إجمالي')}
        </span>

        <div className="inline-flex items-center border border-white/[0.08] bg-surface-input ms-1 shrink-0">
          <StudioTooltip label={tr('Previous pair (Alt+↑)', 'الزوج السابق (Alt+↑)')} side="bottom">
            <button
              type="button"
              data-testid="kern-quick-prev"
              aria-label={tr('Previous kerning pair', 'زوج التقارب السابق')}
              onClick={() => onStepPair(-1)}
              className="w-6 h-6 flex items-center justify-center text-ink-secondary hover:text-ink-bright hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              {isAr ? (
                <CaretRight weight="bold" className="w-3 h-3" />
              ) : (
                <CaretLeft weight="bold" className="w-3 h-3" />
              )}
            </button>
          </StudioTooltip>
          <span className="w-px h-3.5 bg-white/[0.08]" aria-hidden="true" />
          <StudioTooltip label={tr('Next pair (Alt+↓ / Tab)', 'الزوج التالي (Alt+↓ / Tab)')} side="bottom">
            <button
              type="button"
              data-testid="kern-quick-next"
              aria-label={tr('Next kerning pair', 'زوج التقارب التالي')}
              onClick={() => onStepPair(1)}
              className="w-6 h-6 flex items-center justify-center text-ink-secondary hover:text-ink-bright hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              {isAr ? (
                <CaretLeft weight="bold" className="w-3 h-3" />
              ) : (
                <CaretRight weight="bold" className="w-3 h-3" />
              )}
            </button>
          </StudioTooltip>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {templates.map((tpl) => {
          const isSelected =
            rightName === tpl.rightGlyph.productionName &&
            leftName === tpl.leftGlyph.productionName;
          const tip = isAr
            ? `${tpl.template.labelArabic} — ${tpl.template.noteAr}`
            : `${tpl.template.labelLatin} — ${tpl.template.note}`;
          return (
            <StudioTooltip key={tpl.template.id} label={tip} side="bottom">
              <button
                type="button"
                data-testid={`kern-template-${tpl.template.id}`}
                aria-pressed={isSelected}
                onClick={() => onSelectTemplate(tpl)}
                className={`px-2 py-1 text-xs rounded-none border transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  isSelected ? 'studio-btn-active' : 'studio-btn'
                }`}
              >
                <span dir="rtl" className="font-arabic-specimen text-sm leading-none">
                  {tpl.template.labelArabicCompact}
                </span>
                {tpl.currentValue !== null && tpl.currentValue !== 0 && (
                  <span
                    dir="ltr"
                    className={`text-[10px] font-mono tabular-nums ${
                      isSelected ? 'text-accent-soft font-semibold' : 'text-accent-primary'
                    }`}
                  >
                    {tpl.currentValue > 0 ? `+${tpl.currentValue}` : tpl.currentValue}
                  </span>
                )}
              </button>
            </StudioTooltip>
          );
        })}

        <button
          type="button"
          data-testid="kerning-open-preview"
          onClick={onOpenPreview}
          className="studio-btn-primary ms-1 inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-none cursor-pointer whitespace-nowrap"
        >
          <Eye weight="fill" className="w-3.5 h-3.5" />
          <span>{tr('Preview', 'معاينة')}</span>
        </button>
      </div>
    </div>
  );
}
