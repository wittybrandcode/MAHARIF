import {
  CaretDown,
  CaretLeft,
  CaretRight,
  Crosshair,
  PenNib,
  X,
} from '@phosphor-icons/react';
import {
  SPACING_STRING_PRESETS,
  type PreviewMarkPresetId,
  type SpacingStringPresetId,
} from '../../domain/spacingRulerEngine';
import type { GlyphDefinition } from '../../domain/types';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { StudioSegmentedControl } from '../ui/StudioSegmentedControl';
import {
  PREVIEW_MARK_BUTTONS,
  type StageZoomMode,
} from './spacingRulerStageHelpers';

export interface SpacingRulerToolbarProps {
  activeGlyph: GlyphDefinition;
  collapsed: boolean;
  onToggleCollapse: () => void;
  bandsSummary: { advanceWidth: number; lsb: number; rsb: number };
  activeIndex: number;
  totalFilteredCount: number;
  onSelectPrevGlyph: () => void;
  onSelectNextGlyph: () => void;
  onOpenWorkspace: (glyphId: string) => void;
  preset: SpacingStringPresetId;
  effectivePresetId: SpacingStringPresetId;
  onSelectPreset: (preset: SpacingStringPresetId) => void;
  customText: string;
  onChangeCustomText: (next: string) => void;
  showAnchors: boolean;
  anchorCount: number;
  onToggleAnchors: () => void;
  showMarkPreview: boolean;
  previewMarkId: PreviewMarkPresetId;
  onToggleMarkPreview: () => void;
  onSelectPreviewMark: (id: PreviewMarkPresetId) => void;
  zoomMode: StageZoomMode;
  onChangeZoomMode: (mode: StageZoomMode) => void;
}

export function SpacingRulerToolbar({
  activeGlyph,
  collapsed,
  onToggleCollapse,
  bandsSummary,
  activeIndex,
  totalFilteredCount,
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onOpenWorkspace,
  preset,
  effectivePresetId,
  onSelectPreset,
  customText,
  onChangeCustomText,
  showAnchors,
  anchorCount,
  onToggleAnchors,
  showMarkPreview,
  previewMarkId,
  onToggleMarkPreview,
  onSelectPreviewMark,
  zoomMode,
  onChangeZoomMode,
}: SpacingRulerToolbarProps) {
  const { locale, tr } = useUiLocale();

  return (
    <>
      {/* Top Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-surface-well border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="spacing-stage-collapse-toggle"
            aria-expanded={!collapsed}
            onClick={onToggleCollapse}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-bright hover:text-accent-soft cursor-pointer transition-colors"
          >
            {collapsed ? (
              locale === 'ar' ? (
                <CaretLeft weight="bold" className="w-3.5 h-3.5 text-ink-secondary" />
              ) : (
                <CaretRight weight="bold" className="w-3.5 h-3.5 text-ink-secondary" />
              )
            ) : (
              <CaretDown weight="bold" className="w-3.5 h-3.5 text-ink-secondary" />
            )}
            <span>
              {tr('Horizontal Spacing & Anchor Lab', 'مخبر الهوامش والمسطرة الأفقية')}
            </span>
          </button>

          <span className="text-white/[0.14]" aria-hidden="true">|</span>

          <div className="flex items-center gap-2 min-w-0">
            <span
              dir="ltr"
              data-testid="spacing-active-glyph-name"
              className="font-mono text-xs font-semibold text-accent-soft truncate"
            >
              {activeGlyph.productionName}
            </span>
            <span className="text-[11px] text-ink-secondary truncate hidden sm:inline">
              {locale === 'ar' ? activeGlyph.arabicName : activeGlyph.transliteration}
            </span>
            <span className="text-[11px] text-ink-subtle whitespace-nowrap">
              · {localizeGlyphForm(activeGlyph.form, locale)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {collapsed && (
            <div
              dir="ltr"
              className="hidden md:flex items-center gap-2 text-[11px] font-mono tabular-nums text-ink-secondary me-2"
            >
              <span>AW {bandsSummary.advanceWidth}u</span>
              <span>·</span>
              <span>LSB {bandsSummary.lsb}u</span>
              <span>·</span>
              <span>RSB {bandsSummary.rsb}u</span>
            </div>
          )}

          <div className="inline-flex items-center rounded-none border border-white/[0.08] bg-surface-input overflow-hidden">
            <StudioTooltip
              label={tr('Previous glyph (Alt+[)', 'الحرف السابق (Alt+[)')}
              side="bottom"
            >
              <button
                type="button"
                data-testid="spacing-prev-glyph"
                aria-label={tr('Select previous glyph', 'اختيار الحرف السابق')}
                disabled={totalFilteredCount <= 1}
                onClick={onSelectPrevGlyph}
                className="p-1 text-ink-secondary hover:text-white hover:bg-surface-elevated disabled:opacity-35 cursor-pointer transition-colors"
              >
                {locale === 'ar' ? (
                  <CaretRight weight="bold" className="w-3.5 h-3.5" />
                ) : (
                  <CaretLeft weight="bold" className="w-3.5 h-3.5" />
                )}
              </button>
            </StudioTooltip>
            <span
              dir="ltr"
              className="px-2 text-[10px] font-mono tabular-nums text-ink-subtle border-x border-white/[0.06]"
            >
              {activeIndex + 1}/{totalFilteredCount}
            </span>
            <StudioTooltip
              label={tr('Next glyph (Alt+])', 'الحرف التالي (Alt+])')}
              side="bottom"
            >
              <button
                type="button"
                data-testid="spacing-next-glyph"
                aria-label={tr('Select next glyph', 'اختيار الحرف التالي')}
                disabled={totalFilteredCount <= 1}
                onClick={onSelectNextGlyph}
                className="p-1 text-ink-secondary hover:text-white hover:bg-surface-elevated disabled:opacity-35 cursor-pointer transition-colors"
              >
                {locale === 'ar' ? (
                  <CaretLeft weight="bold" className="w-3.5 h-3.5" />
                ) : (
                  <CaretRight weight="bold" className="w-3.5 h-3.5" />
                )}
              </button>
            </StudioTooltip>
          </div>

          <StudioTooltip
            label={tr('Open active glyph in Vector Workspace', 'فتح الحرف الحالي في مساحة الرسم')}
            side="bottom"
          >
            <button
              type="button"
              aria-label={tr(
                `Open ${activeGlyph.productionName} in Workspace`,
                `فتح ${activeGlyph.productionName} في مساحة الرسم`,
              )}
              onClick={() => onOpenWorkspace(activeGlyph.id)}
              className="studio-btn p-1.5 text-ink-secondary hover:text-ink-bright rounded-none cursor-pointer"
            >
              <PenNib weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>
      </div>

      {/* Controls Strip: Arabic Spacing Strings + Custom Word + Anchors/Mark Preview + Zoom */}
      {!collapsed && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-surface-base border-b border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Auto / Preset Arabic Spacing Strings */}
            <div
              className="inline-flex items-center rounded-none border border-white/[0.07] bg-surface-input overflow-hidden"
              role="group"
              aria-label={tr('Arabic spacing strings', 'سلاسل الموازنة العربية')}
            >
              <button
                type="button"
                data-testid="spacing-preset-auto"
                aria-pressed={preset === 'auto'}
                onClick={() => onSelectPreset('auto')}
                className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer border-e border-white/[0.06] transition-colors ${
                  preset === 'auto'
                    ? 'bg-surface-elevated text-ink-bright'
                    : 'text-ink-secondary hover:text-ink-bright'
                }`}
              >
                {tr('Auto', 'تلقائي')}
              </button>
              {SPACING_STRING_PRESETS.map((opt) => {
                const isSelected = preset === opt.id;
                const isAutoMatch = preset === 'auto' && effectivePresetId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`spacing-preset-${opt.id}`}
                    aria-pressed={isSelected}
                    title={locale === 'ar' ? opt.labelAr : opt.labelEn}
                    onClick={() => onSelectPreset(opt.id)}
                    className={`px-2 py-1 text-[11px] font-arabic-specimen cursor-pointer border-e last:border-e-0 border-white/[0.06] transition-colors ${
                      isSelected
                        ? 'bg-accent-primary/[0.14] text-accent-soft font-semibold'
                        : isAutoMatch
                          ? 'text-ink-bright bg-white/[0.05]'
                          : 'text-ink-subtle hover:text-ink-bright'
                    }`}
                  >
                    {opt.sampleAr}
                  </button>
                );
              })}
            </div>

            {/* Quick Custom Context Input */}
            <div className="relative flex items-center">
              <input
                type="text"
                dir="rtl"
                data-testid="spacing-custom-context-input"
                aria-label={tr(
                  'Custom Arabic spacing word around active glyph',
                  'كلمة عربية مخصصة لاختبار الهوامش حول الحرف',
                )}
                value={customText}
                onChange={(e) => onChangeCustomText(e.target.value)}
                placeholder={tr('Custom word (e.g. نبن)…', 'كلمة مخصصة (مثل: نبن)…')}
                className="w-36 sm:w-44 bg-surface-input border border-white/[0.08] focus:border-accent-primary/60 focus:outline-none px-2.5 py-1 pe-6 text-[11px] font-arabic-specimen text-ink-bright placeholder:text-[#68707D] rounded-none"
              />
              {customText.length > 0 && (
                <button
                  type="button"
                  aria-label={tr('Clear custom word', 'مسح الكلمة المخصصة')}
                  onClick={() => onChangeCustomText('')}
                  className="absolute inset-y-0 end-1.5 flex items-center text-ink-subtle hover:text-white cursor-pointer"
                >
                  <X weight="bold" className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Anchors Layer Toggle */}
            <button
              type="button"
              data-testid="spacing-toggle-anchors"
              aria-pressed={showAnchors}
              onClick={onToggleAnchors}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border rounded-none cursor-pointer transition-colors ${
                showAnchors
                  ? 'bg-surface-elevated border-white/[0.16] text-ink-bright'
                  : 'bg-surface-input border-white/[0.07] text-ink-subtle hover:text-ink-primary'
              }`}
            >
              <Crosshair weight="bold" className="w-3 h-3" />
              <span>{tr('Anchors', 'المرتكزات')}</span>
              <span dir="ltr" className="font-mono text-[10px] opacity-80">
                ({anchorCount})
              </span>
            </button>

            {/* Mark Preview Toggle + Quick Diacritic Switcher */}
            <div className="inline-flex items-center rounded-none border border-white/[0.07] bg-surface-input overflow-hidden">
              <button
                type="button"
                data-testid="spacing-toggle-mark-preview"
                aria-pressed={showMarkPreview}
                onClick={onToggleMarkPreview}
                className={`px-2.5 py-1 text-[11px] cursor-pointer transition-colors ${
                  showMarkPreview
                    ? 'bg-surface-elevated text-ink-bright font-medium'
                    : 'text-ink-secondary hover:text-ink-bright'
                }`}
              >
                {tr('Mark Preview', 'معاينة التشكيل')}
              </button>
              {showMarkPreview &&
                PREVIEW_MARK_BUTTONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`spacing-mark-preset-${m.id}`}
                    aria-pressed={previewMarkId === m.id}
                    title={locale === 'ar' ? m.labelAr : m.labelEn}
                    onClick={() => onSelectPreviewMark(m.id)}
                    className={`px-2 py-1 text-xs font-arabic-specimen border-s border-white/[0.06] cursor-pointer transition-colors ${
                      previewMarkId === m.id
                        ? 'bg-accent-primary/[0.14] text-accent-soft'
                        : 'text-ink-secondary hover:text-white'
                    }`}
                  >
                    {m.sample}
                  </button>
                ))}
            </div>

            {/* Zoom Selector */}
            <StudioSegmentedControl
              dir="ltr"
              size="2xs"
              value={zoomMode}
              onChange={onChangeZoomMode}
              ariaLabel={tr('Stage zoom level', 'مستوى تكبير المسرح')}
              options={[
                { value: 'fit', label: tr('Fit', 'ملاءمة') },
                { value: '100', label: '100%' },
                { value: '150', label: '150%' },
              ]}
            />
          </div>
        </div>
      )}
    </>
  );
}
