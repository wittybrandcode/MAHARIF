import React from 'react';
import {
  FileCode,
  FileSvg,
  GridFour,
  SlidersHorizontal,
  Stack,
} from '@phosphor-icons/react';
import {
  computeBridgeArtboardSpec,
  computeGlyphArtboardWidth,
  computeIllustratorDocChunks,
  resolveMasterGlyphData,
} from '../../domain/bridge/bridgeMath';
import { selectGlyphsForBridge } from '../../domain/bridge/bridgeSelection';
import type {
  BridgeFormat,
  BridgeKitOptions,
  BridgeLayoutDensity,
  BridgeScope,
} from '../../domain/bridge/bridgeTypes';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import type { FontProject, GlyphCategory } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

export interface BridgeConfigSidebarProps {
  project: FontProject;
  format: BridgeFormat;
  onFormatChange: (format: BridgeFormat) => void;
  options: BridgeKitOptions;
  onOptionsChange: (patch: Partial<BridgeKitOptions>) => void;
  scopeCounts: Record<Exclude<BridgeScope, 'custom'>, number>;
  onOpenCustomPicker?: () => void;
}

const CATEGORY_OPTIONS: Array<{ value: GlyphCategory; en: string; ar: string }> = [
  { value: 'arabic_letters', en: 'Arabic Letters', ar: 'الحروف العربية' },
  { value: 'hamza_forms', en: 'Hamza & Alif Forms', ar: 'الهمزات والألفات' },
  { value: 'diacritics', en: 'Diacritics & Marks', ar: 'التشكيل والحركات' },
  { value: 'ligatures', en: 'Ligatures', ar: 'التراكيب واللام ألف' },
  { value: 'numerals', en: 'Numerals', ar: 'الأرقام' },
  { value: 'punctuation', en: 'Punctuation', ar: 'علامات الترقيم' },
  { value: 'alternates', en: 'Alternates', ar: 'البدائل' },
  { value: 'ornaments', en: 'Ornaments & Borders', ar: 'الزخارف والفواصل' },
  { value: 'symbols', en: 'Arabic Symbols', ar: 'الرموز الطباعية والمالية' },
];

export const BridgeConfigSidebar: React.FC<BridgeConfigSidebarProps> = ({
  project,
  format,
  onFormatChange,
  options,
  onOptionsChange,
  scopeCounts,
  onOpenCustomPicker,
}) => {
  const { locale } = useUiLocale();
  const isArabic = locale === 'ar';
  const vfMasters = project.variableFont?.enabled ? project.variableFont.masters : [];
  const upm = project.metrics.unitsPerEm;
  const activeDensity: BridgeLayoutDensity = options.layoutDensity ?? 'balanced';

  const fullInventoryDocCount = React.useMemo(() => {
    const spec = computeBridgeArtboardSpec(project.metrics);
    const glyphsById = buildGlyphLookupMap(project.glyphs);
    const allGlyphs = selectGlyphsForBridge(project, { scope: 'full_inventory' });
    const widths = allGlyphs.map((g) => {
      const resolved = resolveMasterGlyphData(project, g, options.masterId, glyphsById);
      return computeGlyphArtboardWidth(resolved.advanceWidth, spec);
    });
    return computeIllustratorDocChunks(
      widths,
      spec.height,
      options.gridColumns,
      options.artboardGapPt,
      1000,
      options.includeRulersAndBearings !== false,
      upm,
      activeDensity,
    ).docChunks;
  }, [
    project,
    options.masterId,
    options.gridColumns,
    options.artboardGapPt,
    options.includeRulersAndBearings,
    upm,
    activeDensity,
  ]);

  const fullInventoryHintEn =
    fullInventoryDocCount === 1
      ? `All glyphs packed into 1 Illustrator doc (${upm} UPM)`
      : `Auto-packed across ${fullInventoryDocCount} Illustrator docs (${upm} UPM)`;
  const fullInventoryHintAr =
    fullInventoryDocCount === 1
      ? `جميع المحارف في ملف Illustrator واحد (${upm} UPM)`
      : `تُقسّم تلقائياً إلى ${fullInventoryDocCount} ملفات متتابعة (${upm} UPM)`;

  const customCount = options.customGlyphIds?.length ?? 0;

  const scopeItems: Array<{
    id: BridgeScope;
    en: string;
    ar: string;
    hintEn: string;
    hintAr: string;
    count: number;
  }> = [
    {
      id: 'roots_18',
      en: '18 Core Arabic Roots',
      ar: '18 جذراً عربياً أساسياً',
      hintEn: 'Fastest start; dotted siblings auto-derive on sync',
      hintAr: 'أسرع بداية؛ تُشتق الحروف المنقوطة تلقائياً عند المزامنة',
      count: scopeCounts.roots_18,
    },
    {
      id: 'drawn_only',
      en: 'Drawn Glyphs (Round-Trip)',
      ar: 'الحروف المرسومة فقط (تحرير متبادل)',
      hintEn: 'Refine existing outlines in Illustrator & sync back',
      hintAr: 'عدّل الحروف المرسومة في Illustrator وأعد مزامنتها',
      count: scopeCounts.drawn_only,
    },
    {
      id: 'full_inventory',
      en: 'Full Font Inventory',
      ar: 'كامل محارف المشروع',
      hintEn: fullInventoryHintEn,
      hintAr: fullInventoryHintAr,
      count: scopeCounts.full_inventory,
    },
    {
      id: 'category',
      en: 'By Glyph Category',
      ar: 'حسب تصنيف المحارف',
      hintEn: 'Isolate diacritics, numerals, or ligatures',
      hintAr: 'عزل التشكيل أو الأرقام أو التراكيب في كراسة مستقلة',
      count: scopeCounts.category,
    },
    {
      id: 'custom',
      en: 'Custom Selection',
      ar: 'تحديد مخصّص',
      hintEn: 'Pick exact glyphs or a single Arabic family',
      hintAr: 'اختر محارف بعينها أو عائلة حرف واحد فقط',
      count: customCount,
    },
  ];

  return (
    <aside
      className="w-full lg:w-[292px] shrink-0 bg-surface-well border-b lg:border-b-0 lg:border-e border-white/[0.06] flex flex-col overflow-y-auto"
      aria-label={isArabic ? 'إعدادات كراسة الجسر' : 'Bridge kit configuration'}
    >
      {/* Format Selector */}
      <div className="p-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 mb-3">
          <SlidersHorizontal size={14} weight="bold" className="text-ink-secondary" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            {isArabic ? 'صيغة الجسر' : 'Bridge Format'}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => onFormatChange('illustrator_jsx_kit')}
            className={`text-start p-2.5 rounded-none border transition-colors cursor-pointer ${
              format === 'illustrator_jsx_kit'
                ? 'bg-surface-panel border-accent-primary/60 text-ink-bright'
                : 'bg-surface-input border-white/[0.06] text-ink-secondary hover:border-white/[0.12] hover:text-ink-primary'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[12px] font-semibold">
                <FileCode
                  size={15}
                  weight="duotone"
                  className={format === 'illustrator_jsx_kit' ? 'text-accent-primary' : 'text-ink-muted'}
                />
                {isArabic ? 'حزمة Illustrator (.jsx)' : 'Illustrator Kit (.jsx)'}
              </span>
              <span className="text-[10px] font-mono text-accent-primary">1:1 ES3</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-subtle">
              {isArabic
                ? 'ألواح منفصلة لكل حرف + طبقات مقفلة + سكريبت تصدير مباشر.'
                : 'Dedicated artboards, locked metric guides & 1-click export script.'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onFormatChange('universal_svg_sheet')}
            className={`text-start p-2.5 rounded-none border transition-colors cursor-pointer ${
              format === 'universal_svg_sheet'
                ? 'bg-surface-panel border-accent-primary/60 text-ink-bright'
                : 'bg-surface-input border-white/[0.06] text-ink-secondary hover:border-white/[0.12] hover:text-ink-primary'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[12px] font-semibold">
                <FileSvg
                  size={15}
                  weight="duotone"
                  className={format === 'universal_svg_sheet' ? 'text-accent-primary' : 'text-ink-muted'}
                />
                {isArabic ? 'لوحة SVG الشاملة (بدون سكريبت)' : 'Universal SVG Sheet'}
              </span>
              <span className="text-[10px] font-mono text-ink-muted">SVG</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-subtle">
              {isArabic ? (
                <>
                  تفتح مباشرة في <bdi dir="ltr">Illustrator</bdi> و <bdi dir="ltr">Figma</bdi> و{' '}
                  <bdi dir="ltr">Affinity</bdi> و <bdi dir="ltr">Inkscape</bdi> بدون سكريبت.
                </>
              ) : (
                'Scriptless sheet compatible with Illustrator, Figma, Affinity & Inkscape.'
              )}
            </p>
          </button>
        </div>
      </div>

      {/* Scope Selection */}
      <div className="p-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 mb-3">
          <GridFour size={14} weight="bold" className="text-ink-secondary" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            {isArabic ? 'نطاق المحارف' : 'Glyph Scope'}
          </h2>
        </div>

        <div className="space-y-1.5">
          {scopeItems.map((item) => {
            const active = options.scope === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`bridge-scope-${item.id}`}
                onClick={() => {
                  onOptionsChange({ scope: item.id });
                  if (item.id === 'custom' && customCount === 0 && onOpenCustomPicker) {
                    onOpenCustomPicker();
                  }
                }}
                className={`w-full text-start px-2.5 py-2 rounded-none border transition-colors cursor-pointer ${
                  active
                    ? 'bg-surface-elevated border-white/[0.14] text-ink-bright'
                    : 'bg-transparent border-transparent text-ink-secondary hover:bg-white/[0.03] hover:text-ink-primary'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium truncate">
                    {isArabic ? item.ar : item.en}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
                    {item.count}
                  </span>
                </div>
                <p className="mt-0.5 text-[10.5px] text-[#737C8C] leading-snug">
                  {isArabic ? item.hintAr : item.hintEn}
                </p>
              </button>
            );
          })}
        </div>

        {options.scope === 'category' && (
          <div className="mt-3">
            <label className="block text-[11px] text-ink-muted mb-1">
              {isArabic ? 'اختر التصنيف' : 'Category'}
            </label>
            <select
              value={options.category ?? 'arabic_letters'}
              onChange={(e) => onOptionsChange({ category: e.target.value as GlyphCategory })}
              className="w-full h-8 px-2.5 rounded-none bg-surface-input border border-white/[0.08] text-[12px] text-ink-bright focus:outline-none focus:border-accent-primary/60"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-surface-well">
                  {isArabic ? opt.ar : opt.en}
                </option>
              ))}
            </select>
          </div>
        )}

        {options.scope === 'custom' && (
          <div className="mt-3 p-2.5 rounded-none bg-surface-input border border-white/[0.07] space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-ink-secondary">
                {isArabic
                  ? `${customCount} محرفاً محدداً`
                  : `${customCount} glyph(s) picked`}
              </span>
              {customCount > 0 && (
                <button
                  type="button"
                  onClick={() => onOptionsChange({ customGlyphIds: [] })}
                  className="text-ink-subtle hover:text-ink-bright underline cursor-pointer"
                >
                  {isArabic ? 'مسح' : 'Clear'}
                </button>
              )}
            </div>
            <button
              type="button"
              data-testid="bridge-open-custom-picker"
              onClick={onOpenCustomPicker}
              className="w-full h-7 px-2.5 rounded-none bg-surface-elevated hover:bg-[#2B313F] border border-accent-primary/40 text-[11.5px] font-medium text-ink-bright transition-colors cursor-pointer"
            >
              {isArabic ? 'استعراض وتحديد المحارف...' : 'Browse & Pick Glyphs...'}
            </button>
          </div>
        )}
      </div>

      {/* Variable Font Master (if enabled) */}
      {vfMasters.length > 0 && (
        <div className="p-4 border-b border-white/[0.06]">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary mb-2">
            {isArabic ? 'ماستر الخط المتغير' : 'Variable Master Target'}
          </label>
          <select
            value={options.masterId ?? ''}
            onChange={(e) => onOptionsChange({ masterId: e.target.value || null })}
            className="w-full h-8 px-2.5 rounded-none bg-surface-input border border-white/[0.08] text-[12px] text-ink-bright focus:outline-none focus:border-accent-primary/60"
          >
            <option value="" className="bg-surface-well">
              {isArabic ? 'الماستر الافتراضي (Regular)' : 'Default Master (Regular)'}
            </option>
            {vfMasters
              .filter((m) => !m.isDefault)
              .map((master) => (
                <option key={master.id} value={master.id} className="bg-surface-well">
                  {isArabic ? master.nameAr || master.nameEn : master.nameEn}
                </option>
              ))}
          </select>
        </div>
      )}

      {/* Layer & Layout Options */}
      <div className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Stack size={14} weight="bold" className="text-ink-secondary" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            {isArabic ? 'الطبقات وتخطيط الشبكة' : 'Layers & Grid'}
          </h2>
        </div>

        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={options.includeExistingOutlines}
            onChange={(e) => onOptionsChange({ includeExistingOutlines: e.target.checked })}
            className="mt-0.5 accent-accent-primary rounded-none"
          />
          <span className="text-[12px] text-ink-primary leading-snug">
            {isArabic ? 'تضمين الرسوم الحالية (Round-Trip)' : 'Embed existing outlines (Round-Trip)'}
          </span>
        </label>

        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={options.includeAnchorLayer}
            onChange={(e) => onOptionsChange({ includeAnchorLayer: e.target.checked })}
            className="mt-0.5 accent-accent-primary rounded-none"
          />
          <span className="text-[12px] text-ink-primary leading-snug">
            {isArabic ? 'إنشاء طبقة المرتكزات (_ANCHORS)' : 'Include GPOS _ANCHORS layer'}
          </span>
        </label>

        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={options.includeGuideLabels}
            onChange={(e) => onOptionsChange({ includeGuideLabels: e.target.checked })}
            className="mt-0.5 accent-accent-primary rounded-none"
          />
          <span className="text-[12px] text-ink-primary leading-snug">
            {isArabic ? 'إظهار خطوط المقاييس والتسميات' : 'Show metric guides & labels'}
          </span>
        </label>

        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={options.includeRulersAndBearings !== false}
            onChange={(e) => onOptionsChange({ includeRulersAndBearings: e.target.checked })}
            className="mt-0.5 accent-accent-primary rounded-none"
          />
          <span className="text-[12px] text-ink-primary leading-snug">
            {isArabic
              ? 'المساطر (X/Y)، الهوامش (LSB/RSB) وبطاقة كل محرف'
              : 'X/Y rulers, LSB/RSB borders & glyph specs'}
          </span>
        </label>

        {format === 'illustrator_jsx_kit' && (
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={options.includeSnapGuides !== false}
              onChange={(e) => onOptionsChange({ includeSnapGuides: e.target.checked })}
              className="mt-0.5 accent-accent-primary rounded-none"
            />
            <span className="text-[12px] text-ink-primary leading-snug">
              {isArabic
                ? 'طبقة أدلة مغناطيسية (_MAHARIF_SNAP)'
                : 'Native magnetic snap guides (_MAHARIF_SNAP)'}
            </span>
          </label>
        )}

        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={Boolean(options.includeDraftingGrid)}
            onChange={(e) => onOptionsChange({ includeDraftingGrid: e.target.checked })}
            className="mt-0.5 accent-accent-primary rounded-none"
          />
          <span className="text-[12px] text-ink-primary leading-snug">
            {isArabic ? 'شبكة قياس داخلية (كل ١٠٠ وحدة)' : 'Interior 100u drafting grid'}
          </span>
        </label>

        <div className="pt-2 border-t border-white/[0.05] space-y-2">
          <label className="block text-[11px] font-medium text-ink-secondary">
            {isArabic ? 'كثافة التراص في الكراسة' : 'Packing Density'}
          </label>
          <div
            className="grid grid-cols-3 gap-1 p-0.5 rounded-none bg-surface-input border border-white/[0.07]"
            role="radiogroup"
            aria-label={isArabic ? 'كثافة التراص في الكراسة' : 'Workbook packing density'}
          >
            {(
              [
                { id: 'compact', en: 'Compact', ar: 'مضغوط' },
                { id: 'balanced', en: 'Balanced', ar: 'متوازن' },
                { id: 'spacious', en: 'Spacious', ar: 'واسع' },
              ] as const
            ).map((preset) => {
              const selected = activeDensity === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`bridge-density-${preset.id}`}
                  onClick={() => onOptionsChange({ layoutDensity: preset.id })}
                  className={`h-7 rounded-none text-[11px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-surface-elevated text-ink-bright border border-accent-primary/40'
                      : 'text-ink-muted hover:text-ink-primary border border-transparent'
                  }`}
                >
                  {isArabic ? preset.ar : preset.en}
                </button>
              );
            })}
          </div>
          <p className="text-[10.5px] text-[#737C8C] leading-snug">
            {isArabic
              ? 'يُرتّب الصفوف تلقائياً من اليمين إلى اليسار حسب عرض كل محرف.'
              : 'Auto-packs variable-width glyphs RTL inside Illustrator bounds.'}
          </p>
        </div>
      </div>
    </aside>
  );
};
