import React, { useMemo, useState } from 'react';
import { Check, MagnifyingGlass, X } from '@phosphor-icons/react';
import {
  computeBridgeArtboardSpec,
  resolveMasterGlyphData,
} from '../../domain/bridge/bridgeMath';
import { getAvailableArabicFamilyPresets } from '../../domain/bridge/bridgeSelection';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { ResolvedPathsLayer } from '../preview/primitives';
import { StudioModal } from '../ui/StudioModal';

export interface BridgeCustomGlyphPickerProps {
  open: boolean;
  project: FontProject;
  masterId: string | null;
  selectedGlyphIds: string[];
  onChangeSelectedIds: (nextIds: string[]) => void;
  onClose: () => void;
}

type PickerFilter = 'all' | 'drawn' | 'empty';

export const BridgeCustomGlyphPicker: React.FC<BridgeCustomGlyphPickerProps> = ({
  open,
  project,
  masterId,
  selectedGlyphIds,
  onChangeSelectedIds,
  onClose,
}) => {
  const { locale } = useUiLocale();
  const isArabic = locale === 'ar';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PickerFilter>('all');

  const glyphsById = useMemo(() => buildGlyphLookupMap(project.glyphs), [project.glyphs]);
  const spec = useMemo(() => computeBridgeArtboardSpec(project.metrics), [project.metrics]);
  const familyPresets = useMemo(() => getAvailableArabicFamilyPresets(project), [project]);
  const selectedSet = useMemo(() => new Set(selectedGlyphIds), [selectedGlyphIds]);

  const { drawnCount, emptyCount } = useMemo(() => {
    let drawn = 0;
    for (const g of project.glyphs) {
      if (glyphHasResolvedArtwork(g, glyphsById)) drawn += 1;
    }
    return { drawnCount: drawn, emptyCount: project.glyphs.length - drawn };
  }, [project.glyphs, glyphsById]);

  const filteredGlyphs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return project.glyphs.filter((g) => {
      const hasArt = glyphHasResolvedArtwork(g, glyphsById);
      if (filter === 'drawn' && !hasArt) return false;
      if (filter === 'empty' && hasArt) return false;
      if (!q) return true;
      return (
        g.productionName.toLowerCase().includes(q) ||
        g.arabicName.includes(q) ||
        g.transliteration.toLowerCase().includes(q) ||
        g.referenceDisplay.includes(q)
      );
    });
  }, [project.glyphs, glyphsById, filter, query]);

  if (!open) return null;

  const toggleGlyph = (id: string) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChangeSelectedIds(Array.from(next));
  };

  const toggleFamilyPreset = (glyphIds: string[]) => {
    const allSelected = glyphIds.every((id) => selectedSet.has(id));
    const next = new Set(selectedSet);
    if (allSelected) {
      for (const id of glyphIds) next.delete(id);
    } else {
      for (const id of glyphIds) next.add(id);
    }
    onChangeSelectedIds(Array.from(next));
  };

  const selectFiltered = () => {
    const next = new Set(selectedSet);
    for (const g of filteredGlyphs) next.add(g.id);
    onChangeSelectedIds(Array.from(next));
  };

  const clearAll = () => onChangeSelectedIds([]);

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      dir={isArabic ? 'rtl' : 'ltr'}
      ariaLabel={isArabic ? 'منتقي المحارف المخصّص' : 'Custom glyph picker'}
      testId="bridge-custom-picker-dialog"
      overlayClassName="bg-black/70 backdrop-blur-none"
      panelClassName="max-w-[920px] max-h-[84vh] rounded-none bg-surface-base border-white/[0.1] shadow-2xl"
      header={
        <div className="shrink-0 px-5 py-3.5 bg-surface-well border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[14.5px] font-semibold text-ink-bright">
              {isArabic ? 'تحديد محارف مخصّص للكراسة' : 'Custom Glyph Selection'}
            </h2>
            <p className="mt-0.5 text-[11.5px] text-ink-muted">
              {isArabic
                ? 'اختر حروفاً بعينها أو عائلة عربية كاملة لتوليد كراسة مصغّرة سريعة.'
                : 'Pick individual glyphs or an entire Arabic letter family for a compact workbook.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isArabic ? 'إغلاق المنتقي' : 'Close picker'}
            className="w-8 h-8 rounded-none hover:bg-white/[0.06] text-ink-secondary hover:text-ink-bright inline-flex items-center justify-center cursor-pointer"
          >
            <X size={16} weight="bold" />
          </button>
        </div>
      }
    >

        {/* Search, Filter Tabs & Bulk Controls */}
        <div className="shrink-0 px-5 py-3 border-b border-white/[0.06] bg-surface-input/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <div className="relative flex-1 max-w-[280px]">
                <MagnifyingGlass
                  size={13}
                  className="absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-dim pointer-events-none"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  data-testid="bridge-picker-search"
                  placeholder={isArabic ? 'ابحث بالاسم أو الحرف...' : 'Search name or glyph...'}
                  className="h-8 w-full ps-7 pe-2.5 rounded-none bg-surface-well border border-white/[0.08] text-[12px] text-ink-bright placeholder:text-[#636C7C] focus:outline-none focus:border-accent-primary/60"
                />
              </div>

              <div
                className="inline-flex items-center p-0.5 rounded-none bg-surface-well border border-white/[0.07]"
                role="tablist"
                aria-label={isArabic ? 'تصفية حالة المحارف' : 'Filter glyph status'}
              >
                {(
                  [
                    { id: 'all', en: `All (${project.glyphs.length})`, ar: `الكل (${project.glyphs.length})` },
                    { id: 'drawn', en: `Drawn (${drawnCount})`, ar: `مرسوم (${drawnCount})` },
                    { id: 'empty', en: `Empty (${emptyCount})`, ar: `فارغ (${emptyCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab.id}
                    data-testid={`bridge-picker-filter-${tab.id}`}
                    onClick={() => setFilter(tab.id)}
                    className={`h-7 px-2.5 rounded-none text-[11px] font-medium transition-colors cursor-pointer ${
                      filter === tab.id
                        ? 'bg-surface-elevated text-ink-bright'
                        : 'text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    {isArabic ? tab.ar : tab.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11.5px]">
              <button
                type="button"
                onClick={selectFiltered}
                data-testid="bridge-picker-select-filtered"
                className="h-7 px-2.5 rounded-none bg-surface-panel hover:bg-surface-elevated border border-white/[0.08] text-ink-primary cursor-pointer"
              >
                {isArabic ? 'تحديد النتائج' : 'Select Filtered'}
              </button>
              <button
                type="button"
                onClick={clearAll}
                data-testid="bridge-picker-clear"
                className="h-7 px-2.5 rounded-none bg-transparent hover:bg-white/[0.04] border border-white/[0.08] text-ink-secondary hover:text-ink-bright cursor-pointer"
              >
                {isArabic ? 'مسح الكل' : 'Clear'}
              </button>
            </div>
          </div>

          {/* Quick Arabic Family Selector Row */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] font-medium text-ink-subtle shrink-0 me-1">
              {isArabic ? 'العائلات:' : 'Families:'}
            </span>
            {familyPresets.map((fam) => {
              const allOn = fam.glyphIds.every((id) => selectedSet.has(id));
              const someOn = !allOn && fam.glyphIds.some((id) => selectedSet.has(id));
              return (
                <button
                  key={fam.rootKey}
                  type="button"
                  data-testid={`bridge-picker-family-${fam.rootKey}`}
                  onClick={() => toggleFamilyPreset(fam.glyphIds)}
                  title={`${isArabic ? fam.labelAr : fam.labelEn} (${fam.glyphIds.length})`}
                  className={`h-7 px-2 rounded-none border text-[11px] inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                    allOn
                      ? 'bg-accent-primary/20 border-accent-primary/70 text-ink-bright'
                      : someOn
                        ? 'bg-surface-elevated border-accent-primary/35 text-ink-primary'
                        : 'bg-surface-well border-white/[0.06] text-ink-secondary hover:border-white/[0.15] hover:text-ink-bright'
                  }`}
                >
                  <span className="text-[13px] leading-none">{fam.sampleChar}</span>
                  <span className="font-mono text-[10px] opacity-80">{fam.rootKey}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Glyph Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-surface-canvas">
          {filteredGlyphs.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-[12.5px] text-ink-subtle">
              {isArabic ? 'لا توجد محارف مطابقة للبحث الحالي.' : 'No glyphs match the current filter.'}
            </div>
          ) : (
            <div
              dir="rtl"
              className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5"
            >
              {filteredGlyphs.map((glyph) => {
                const checked = selectedSet.has(glyph.id);
                const resolved = resolveMasterGlyphData(project, glyph, masterId, glyphsById);
                const viewW = Math.max(spec.minWidth, Math.round(resolved.advanceWidth));

                return (
                  <button
                    key={glyph.id}
                    type="button"
                    aria-pressed={checked}
                    data-testid={`bridge-picker-glyph-${glyph.productionName}`}
                    onClick={() => toggleGlyph(glyph.id)}
                    className={`relative rounded-none border p-2 text-start flex flex-col gap-1.5 transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#1B2219] border-accent-primary/80'
                        : 'bg-surface-base border-white/[0.06] hover:border-white/[0.16]'
                    }`}
                  >
                    <div
                      dir="ltr"
                      className="flex items-center justify-between gap-1 text-[9.5px] font-mono"
                    >
                      <span className="truncate text-ink-secondary">{glyph.productionName}</span>
                      <span
                        className={`w-4 h-4 rounded-none shrink-0 inline-flex items-center justify-center border ${
                          checked
                            ? 'bg-accent-primary border-accent-primary text-surface-canvas'
                            : 'border-white/[0.18] bg-surface-canvas'
                        }`}
                      >
                        {checked && <Check size={10} weight="bold" />}
                      </span>
                    </div>

                    <div className="h-[52px] flex items-center justify-center bg-surface-canvas rounded-none border border-white/[0.04]">
                      <svg
                        viewBox={`0 0 ${viewW} ${spec.height}`}
                        className="w-full h-full p-1"
                        preserveAspectRatio="xMidYMid meet"
                      >
                        <line
                          x1={0}
                          y1={spec.baselineFromTop}
                          x2={viewW}
                          y2={spec.baselineFromTop}
                          stroke={checked ? '#8CC63F' : '#323A4A'}
                          strokeOpacity={0.5}
                          strokeWidth={10}
                        />
                        {resolved.paths.length > 0 ? (
                          <ResolvedPathsLayer
                            paths={resolved.paths}
                            fillRule={glyph.asset?.fillRule ?? 'nonzero'}
                            artboardBaselineFromTop={spec.baselineFromTop}
                            fill="#F4F6FA"
                          />
                        ) : (
                          <text
                            x={viewW / 2}
                            y={Math.round(spec.baselineFromTop - spec.arabicBodyHeight * 0.06)}
                            textAnchor="middle"
                            fill="#9AA5B8"
                            fontSize={Math.round(spec.height * 0.46)}
                            fontFamily="sans-serif"
                          >
                            {glyph.referenceDisplay}
                          </text>
                        )}
                      </svg>
                    </div>

                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="truncate text-ink-secondary">{glyph.arabicName}</span>
                      <span dir="ltr" className="font-mono text-[9px] text-ink-dim shrink-0">
                        {glyph.form === 'isolated'
                          ? 'ISO'
                          : glyph.form === 'initial'
                            ? 'INI'
                            : glyph.form === 'medial'
                              ? 'MED'
                              : glyph.form === 'final'
                                ? 'FIN'
                                : glyph.form === 'mark'
                                  ? 'MRK'
                                  : 'LIG'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 py-3 bg-surface-well border-t border-white/[0.06] flex items-center justify-between gap-3">
          <span className="text-[12px] font-mono tabular-nums text-ink-secondary">
            {isArabic
              ? `المحدد: ${selectedGlyphIds.length} محرفاً`
              : `Selected: ${selectedGlyphIds.length} glyph(s)`}
          </span>
          <button
            type="button"
            onClick={onClose}
            data-testid="bridge-picker-done"
            className="h-8 px-4 rounded-none bg-accent-primary hover:bg-accent-hover text-surface-canvas text-[12px] font-semibold cursor-pointer"
          >
            {isArabic ? `اعتماد التحديد (${selectedGlyphIds.length})` : `Apply (${selectedGlyphIds.length})`}
          </button>
        </div>
    </StudioModal>
  );
};
