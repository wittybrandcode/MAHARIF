import { ArrowsLeftRight } from '@phosphor-icons/react';
import type { GlyphDefinition, KerningClass } from '../../../domain/types';
import { localizeGlyphForm, useUiLocale, type UiLocale } from '../../../i18n/uiLocale';
import { StudioTooltip } from '../../StudioTooltip';
import { StudioSelect } from '../../ui/StudioSelect';

function getGlyphLabel(glyph: GlyphDefinition, locale: UiLocale): string {
  const form = localizeGlyphForm(glyph.form, locale);
  const name = locale === 'ar' ? glyph.arabicName : glyph.transliteration;
  return `${glyph.productionName} · ${glyph.referenceDisplay} (${name} - ${form})`;
}

interface KerningPairSelectorBarProps {
  classes: KerningClass[];
  importedGlyphs: GlyphDefinition[];
  emptyGlyphs: GlyphDefinition[];
  rightName: string;
  leftName: string;
  onSelectLeftName: (nextLeft: string) => void;
  onSelectRightName: (nextRight: string) => void;
  onSwapPair: () => void;
}

export function KerningPairSelectorBar({
  classes,
  importedGlyphs,
  emptyGlyphs,
  rightName,
  leftName,
  onSelectLeftName,
  onSelectRightName,
  onSwapPair,
}: KerningPairSelectorBarProps) {
  const { locale, tr } = useUiLocale();

  const renderSelectOptions = () => (
    <>
      {classes.length > 0 && (
        <optgroup label={tr('Kerning Classes', 'فئات التقارب')}>
          {classes.map((cls) => (
            <option key={cls.id} value={cls.name}>
              {cls.name} ({cls.members.length} {tr('glyphs', 'حرف')})
            </option>
          ))}
        </optgroup>
      )}
      {importedGlyphs.length > 0 && (
        <optgroup label={tr('Imported Outlines', 'المسارات المستوردة')}>
          {importedGlyphs.map((g) => (
            <option key={g.id} value={g.productionName}>
              {getGlyphLabel(g, locale)}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup
        label={
          importedGlyphs.length > 0
            ? tr('Other Inventory Slots', 'بقية خانات المخزون')
            : tr('All Glyph Slots', 'جميع خانات الحروف')
        }
      >
        {emptyGlyphs.map((g) => (
          <option key={g.id} value={g.productionName}>
            {getGlyphLabel(g, locale)}
          </option>
        ))}
      </optgroup>
    </>
  );

  return (
    <div
      dir="ltr"
      data-testid="kerning-pair-selector-bar"
      className="w-full max-w-4xl mx-auto bg-surface-panel border border-white/[0.08] rounded-none p-3 flex flex-wrap items-center gap-3"
    >
      <div className="flex-1 min-w-[200px]">
        <label
          htmlFor="kern-left-select"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="block text-[10px] font-semibold uppercase tracking-wider text-accent-soft mb-1"
        >
          {tr('Left (2nd RTL)', 'اليسار (الثاني RTL)')}
        </label>
        <StudioSelect
          id="kern-left-select"
          dir="ltr"
          wrapperClassName="w-full"
          data-testid="kern-left-select"
          value={leftName}
          onChange={(e) => onSelectLeftName(e.target.value)}
          className="font-mono"
        >
          {renderSelectOptions()}
        </StudioSelect>
      </div>

      <div className="pt-4">
        <StudioTooltip label={tr('Swap Right and Left glyphs', 'تبديل الحرفين اليميني واليساري')} side="top">
          <button
            type="button"
            data-testid="kern-swap-pair"
            aria-label={tr('Swap pair order', 'تبديل ترتيب الزوج')}
            onClick={onSwapPair}
            className="studio-btn p-2 rounded-none cursor-pointer"
          >
            <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />
          </button>
        </StudioTooltip>
      </div>

      <div className="flex-1 min-w-[200px]">
        <label
          htmlFor="kern-right-select"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="block text-[10px] font-semibold uppercase tracking-wider text-ink-secondary mb-1"
        >
          {tr('Right (1st RTL)', 'اليمين (الأول RTL)')}
        </label>
        <StudioSelect
          id="kern-right-select"
          dir="ltr"
          wrapperClassName="w-full"
          data-testid="kern-right-select"
          value={rightName}
          onChange={(e) => onSelectRightName(e.target.value)}
          className="font-mono"
        >
          {renderSelectOptions()}
        </StudioSelect>
      </div>
    </div>
  );
}
