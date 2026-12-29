import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LinkBreak, LinkSimple, PenNib, Scales, Sparkle, UsersThree } from '@phosphor-icons/react';
import {
  buildHorizontalMetricGlyphPatch,
  buildMissingRecommendedAnchors,
} from '../../domain/anchorEngine';
import { GLYPH_CATEGORY_LABELS } from '../../domain/arabicInventory';
import { glyphHasResolvedArtwork } from '../../domain/componentResolver';
import {
  buildAllArabicFamiliesLinkPatches,
  buildFamilyMetricLinkPatches,
  buildFamilyMetricUnlinkPatches,
  canLinkGlyphMetric,
  findArabicMetricFamilyMatch,
  formatMetricLinkExpression,
  type MetricLinkSide,
} from '../../domain/metricsLinking';
import type {
  Anchor,
  FontMetrics,
  GlyphCategory,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphMetrics,
} from '../../domain/types';
import { useVirtualWindow } from '../../hooks/useVirtualWindow';
import { localizeGlyphCategory, localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { GlyphOutlineThumb } from '../GlyphOutlineThumb';
import { StudioTooltip } from '../StudioTooltip';
import { StudioNumberInput } from '../ui/StudioNumberInput';
import { StudioSearchInput } from '../ui/StudioSearchInput';
import { StudioSelect } from '../ui/StudioSelect';
import { FamilyOpticalBalancePanel } from './FamilyOpticalBalancePanel';
import { SpacingRulerStage } from './SpacingRulerStage';

export type AnchorReadinessFilter =
  | 'all'
  | 'imported'
  | 'missing_anchors'
  | 'has_anchors'
  | 'linked_metrics';

const METRICS_TABLE_ROW_HEIGHT = 54;

interface GlyphAnchorsMatrixSectionProps {
  metrics: FontMetrics;
  allGlyphs: GlyphDefinition[];
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  totalGlyphs: number;
  stats: {
    importedCount: number;
    withAnchors: number;
    importedMissing: number;
    avgAdvance: number;
    linkedMetricsCount: number;
  };
  query: string;
  categoryFilter: GlyphCategory | 'all';
  readinessFilter: AnchorReadinessFilter;
  filteredRows: GlyphDefinition[];
  pendingBatchUpdatesCount: number;
  onSetQuery: (q: string) => void;
  onSetCategoryFilter: (cat: GlyphCategory | 'all') => void;
  onSetReadinessFilter: (filter: AnchorReadinessFilter) => void;
  onBatchAutoPlace: () => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>) => void;
  onBatchUpdateGlyphMetrics?: (
    updates: Array<{
      glyphId: string;
      metrics: GlyphMetrics;
      components?: GlyphComponentRef[];
    }>,
    toastMessage?: string,
    snapshotLabel?: string,
  ) => void;
  onOpenWorkspace: (glyphId: string) => void;
  anchorSuggestionsButton?: ReactNode;
  anchorSuggestionsPanel?: ReactNode;
}

export function GlyphAnchorsMatrixSection({
  metrics,
  allGlyphs,
  glyphsById,
  totalGlyphs,
  stats,
  query,
  categoryFilter,
  readinessFilter,
  filteredRows,
  pendingBatchUpdatesCount,
  onSetQuery,
  onSetCategoryFilter,
  onSetReadinessFilter,
  onBatchAutoPlace,
  onUpdateGlyph,
  onBatchUpdateGlyphMetrics,
  onOpenWorkspace,
  anchorSuggestionsButton,
  anchorSuggestionsPanel,
}: GlyphAnchorsMatrixSectionProps) {
  const { locale, tr, t } = useUiLocale();
  const [expandedLinkGlyphId, setExpandedLinkGlyphId] = useState<string | null>(null);
  const [selectedGlyphId, setSelectedGlyphId] = useState<string | null>(null);
  const [showOpticalBalance, setShowOpticalBalance] = useState(false);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);

  const activeGlyphIndex = useMemo(() => {
    if (filteredRows.length === 0) return -1;
    if (selectedGlyphId) {
      const idx = filteredRows.findIndex((g) => g.id === selectedGlyphId);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [filteredRows, selectedGlyphId]);

  const activeGlyph = activeGlyphIndex >= 0 ? filteredRows[activeGlyphIndex] : null;

  const handleSelectPrevGlyph = useCallback(() => {
    if (filteredRows.length <= 1) return;
    const prevIdx =
      activeGlyphIndex <= 0 ? filteredRows.length - 1 : activeGlyphIndex - 1;
    setSelectedGlyphId(filteredRows[prevIdx].id);
  }, [activeGlyphIndex, filteredRows]);

  const handleSelectNextGlyph = useCallback(() => {
    if (filteredRows.length <= 1) return;
    const nextIdx =
      activeGlyphIndex >= filteredRows.length - 1 ? 0 : activeGlyphIndex + 1;
    setSelectedGlyphId(filteredRows[nextIdx].id);
  }, [activeGlyphIndex, filteredRows]);

  // Global Alt+[ / Alt+] and safe ArrowUp/ArrowDown glyph stepping inside the metrics matrix
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      if (e.altKey) {
        if (e.code === 'BracketLeft') {
          e.preventDefault();
          handleSelectPrevGlyph();
        } else if (e.code === 'BracketRight') {
          e.preventDefault();
          handleSelectNextGlyph();
        }
        return;
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.getAttribute('role') === 'slider')
        ) {
          return;
        }
        e.preventDefault();
        if (e.key === 'ArrowUp') handleSelectPrevGlyph();
        else handleSelectNextGlyph();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectNextGlyph, handleSelectPrevGlyph]);

  const { range } = useVirtualWindow({
    scrollContainerRef: tableScrollRef,
    itemCount: filteredRows.length,
    rowHeight: METRICS_TABLE_ROW_HEIGHT,
    columnMode: 'fixed',
    fixedColumns: 1,
    overscanRows: 6,
    minVirtualizeCount: 60,
    resetKey: `${query}|${categoryFilter}|${readinessFilter}`,
  });

  const visibleRows = useMemo(
    () => filteredRows.slice(range.startIndex, range.endIndex),
    [filteredRows, range.endIndex, range.startIndex],
  );

  const sortedLinkCandidates = useMemo(() => {
    return [...allGlyphs].sort((a, b) => {
      const aDrawn = glyphHasResolvedArtwork(a, glyphsById) ? 0 : 1;
      const bDrawn = glyphHasResolvedArtwork(b, glyphsById) ? 0 : 1;
      if (aDrawn !== bDrawn) return aDrawn - bDrawn;
      return a.productionName.localeCompare(b.productionName);
    });
  }, [allGlyphs, glyphsById]);

  const handleSetSideLink = (
    glyph: GlyphDefinition,
    side: MetricLinkSide,
    sourceGlyphId: string,
    offset?: number,
  ) => {
    const linkField = side === 'lsb' ? 'lsbLink' : 'rsbLink';
    if (!sourceGlyphId) {
      onUpdateGlyph(glyph.id, {
        metrics: {
          ...glyph.metrics,
          [linkField]: null,
        },
      });
      return;
    }
    if (!canLinkGlyphMetric(glyphsById, glyph.id, side, sourceGlyphId)) return;
    const prevOffset = glyph.metrics[linkField]?.offset ?? 0;
    onUpdateGlyph(glyph.id, {
      metrics: {
        ...glyph.metrics,
        [linkField]: {
          sourceGlyphId,
          offset: offset !== undefined ? Math.round(offset) : prevOffset,
        },
      },
    });
  };

  const handleLinkArabicFamily = (masterGlyph: GlyphDefinition) => {
    const match = findArabicMetricFamilyMatch(masterGlyph, allGlyphs);
    if (!match) return;
    const patches = buildFamilyMetricLinkPatches(masterGlyph, allGlyphs, {
      lsb: true,
      rsb: true,
    });
    if (patches.length === 0) return;

    const sibNames = match.siblings.map((s) => s.productionName).join(', ');
    if (onBatchUpdateGlyphMetrics) {
      onBatchUpdateGlyphMetrics(
        patches,
        tr(
          `Linked LSB & RSB of ${sibNames} to ${masterGlyph.productionName}.`,
          `تم ربط \u2066LSB\u2069 و \u2066RSB\u2069 للحروف (${sibNames}) بالمرجع ${masterGlyph.productionName}.`,
        ),
      );
    } else {
      for (const patch of patches) {
        onUpdateGlyph(patch.glyphId, { metrics: patch.metrics });
      }
    }
  };

  const handleUnlinkArabicFamily = (masterGlyph: GlyphDefinition) => {
    const patches = buildFamilyMetricUnlinkPatches(masterGlyph, allGlyphs);
    if (patches.length === 0) return;
    if (onBatchUpdateGlyphMetrics) {
      onBatchUpdateGlyphMetrics(
        patches,
        tr(
          `Unlinked ${patches.length} sibling(s) from ${masterGlyph.productionName}.`,
          `تم فك ربط ${patches.length} حروف شقيقة عن ${masterGlyph.productionName}.`,
        ),
      );
    } else {
      for (const patch of patches) {
        onUpdateGlyph(patch.glyphId, { metrics: patch.metrics });
      }
    }
  };

  const pendingAllFamiliesLinkPatches = useMemo(
    () => buildAllArabicFamiliesLinkPatches(allGlyphs),
    [allGlyphs],
  );

  const handleLinkAllArabicFamilies = () => {
    if (pendingAllFamiliesLinkPatches.length === 0) return;
    if (onBatchUpdateGlyphMetrics) {
      onBatchUpdateGlyphMetrics(
        pendingAllFamiliesLinkPatches,
        tr(
          `Linked ${pendingAllFamiliesLinkPatches.length} Arabic family glyphs across all forms.`,
          `تم ربط مقاييس ${pendingAllFamiliesLinkPatches.length} حرفاً ضمن العائلات العربية المتشابهة.`,
        ),
      );
    } else {
      for (const patch of pendingAllFamiliesLinkPatches) {
        onUpdateGlyph(patch.glyphId, { metrics: patch.metrics });
      }
    }
  };

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-white/[0.06] border border-white/[0.08] rounded-none overflow-hidden">
        {[
          [tr('Outlined', 'مرسوم'), `${stats.importedCount} / ${totalGlyphs}`],
          [tr('With Anchors', 'بمرتكزات'), `${stats.withAnchors}`],
          [tr('Missing Anchors', 'ينقصها مرتكزات'), `${stats.importedMissing}`],
          [tr('Linked Metrics', 'مقاييس مرتبطة'), `${stats.linkedMetricsCount}`],
          [tr('Avg Advance', 'متوسط العرض'), `${stats.avgAdvance}u`],
        ].map(([lbl, val]) => (
          <div key={lbl} className="bg-surface-panel px-4 py-3">
            <div className="text-[11px] text-ink-subtle">{lbl}</div>
            <div className="text-[14px] font-mono font-semibold tabular-nums text-ink-bright mt-0.5">
              {val}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <StudioSearchInput
            wrapperClassName="w-56"
            value={query}
            onChange={(e) => onSetQuery(e.target.value)}
            placeholder={tr('Filter by name or Unicode…', 'بحث بالاسم أو Unicode…')}
            aria-label={tr('Filter glyph metrics and anchors table', 'تصفية جدول المقاييس والمرتكزات')}
          />

          <StudioSelect
            aria-label={tr('Filter by glyph category', 'تصفية حسب فئة الحرف')}
            value={categoryFilter}
            onChange={(e) => onSetCategoryFilter(e.target.value as GlyphCategory | 'all')}
            className="text-ink-primary"
          >
            <option value="all">{tr('All Categories', 'كل التصنيفات')}</option>
            {(Object.keys(GLYPH_CATEGORY_LABELS) as GlyphCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {localizeGlyphCategory(cat, locale)}
              </option>
            ))}
          </StudioSelect>

          <StudioSelect
            aria-label={tr('Filter by anchor readiness', 'تصفية حسب جاهزية المرتكزات')}
            value={readinessFilter}
            onChange={(e) => onSetReadinessFilter(e.target.value as AnchorReadinessFilter)}
            className="text-ink-primary"
          >
            <option value="all">{tr('All Slots', 'كل الخانات')}</option>
            <option value="imported">{tr('Outlined', 'المرسوم فقط')}</option>
            <option value="missing_anchors">{tr('Missing Anchors', 'ينقصها مرتكزات')}</option>
            <option value="has_anchors">{tr('Has Anchors', 'يمتلك مرتكزات')}</option>
            <option value="linked_metrics">{tr('Linked Metrics', 'مرتبطة المقاييس')}</option>
          </StudioSelect>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingAllFamiliesLinkPatches.length > 0 && (
            <button
              type="button"
              data-testid="batch-link-arabic-families"
              onClick={handleLinkAllArabicFamilies}
              className="studio-btn inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-none cursor-pointer whitespace-nowrap"
            >
              <LinkSimple weight="bold" className="w-3.5 h-3.5 text-status-info" />
              <span>
                {tr('Link Families', 'ربط العائلات')} ({pendingAllFamiliesLinkPatches.length})
              </span>
            </button>
          )}

          <button
            type="button"
            data-testid="toggle-family-optical-balance"
            aria-expanded={showOpticalBalance}
            onClick={() => setShowOpticalBalance((v) => !v)}
            className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-none cursor-pointer whitespace-nowrap ${
              showOpticalBalance ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Scales weight="bold" className="w-3.5 h-3.5" />
            <span>{tr('Optical Balance', 'موازنة بصرية')}</span>
          </button>

          {anchorSuggestionsButton}

          <button
            type="button"
            data-testid="batch-auto-place-anchors"
            disabled={pendingBatchUpdatesCount === 0}
            onClick={onBatchAutoPlace}
            className="studio-btn-primary inline-flex items-center gap-1.5 h-8 px-3 text-xs rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Sparkle weight="fill" className="w-3.5 h-3.5" />
            {tr('Auto-Place', 'وضع تلقائي')} ({pendingBatchUpdatesCount})
          </button>
        </div>
      </div>

      {anchorSuggestionsPanel}

      {showOpticalBalance && (
        <FamilyOpticalBalancePanel
          metrics={metrics}
          allGlyphs={allGlyphs}
          filteredRows={filteredRows}
          glyphsById={glyphsById}
          onSelectGlyph={(glyphId) => setSelectedGlyphId(glyphId)}
          onApplyBalance={(updates, toastMessage, snapshotLabel) => {
            if (onBatchUpdateGlyphMetrics) {
              onBatchUpdateGlyphMetrics(updates, toastMessage, snapshotLabel);
            } else {
              for (const u of updates) {
                onUpdateGlyph(u.glyphId, {
                  metrics: u.metrics,
                  ...(u.components ? { components: u.components } : {}),
                });
              }
            }
          }}
          onClose={() => setShowOpticalBalance(false)}
        />
      )}

      {activeGlyph && (
        <SpacingRulerStage
          metrics={metrics}
          activeGlyph={activeGlyph}
          allGlyphs={allGlyphs}
          glyphsById={glyphsById}
          activeIndex={activeGlyphIndex}
          totalFilteredCount={filteredRows.length}
          onSelectPrevGlyph={handleSelectPrevGlyph}
          onSelectNextGlyph={handleSelectNextGlyph}
          onSelectGlyph={(glyphId) => setSelectedGlyphId(glyphId)}
          onLinkArabicFamily={handleLinkArabicFamily}
          onUnlinkArabicFamily={handleUnlinkArabicFamily}
          onUpdateGlyph={onUpdateGlyph}
          onOpenWorkspace={onOpenWorkspace}
        />
      )}

      <div
        ref={tableScrollRef}
        data-testid="metrics-table-scroll"
        data-virtualized={range.virtualized ? 'true' : 'false'}
        data-total-count={filteredRows.length}
        data-rendered-count={visibleRows.length}
        className="bg-surface-panel border border-white/[0.08] rounded-none overflow-x-auto max-h-[540px] overflow-y-auto"
      >
        <table className="w-full text-start border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-surface-well border-b border-white/[0.07] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            <tr>
              <th className="py-2.5 px-3 text-start">{tr('Glyph', 'الحرف')}</th>
              <th className="py-2.5 px-3 text-start">{tr('Form', 'الشكل')}</th>
              <th className="py-2.5 px-3 text-end">{tr('Advance', 'العرض')}</th>
              <th className="py-2.5 px-3 text-end">LSB</th>
              <th className="py-2.5 px-3 text-end">RSB</th>
              <th className="py-2.5 px-3 text-start">{tr('Anchors', 'المرتكزات')}</th>
              <th className="py-2.5 px-3 text-end">{tr('Actions', 'إجراء')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {range.paddingTop > 0 && (
              <tr aria-hidden="true">
                <td colSpan={7} className="p-0 border-0" style={{ height: range.paddingTop }} />
              </tr>
            )}
            {visibleRows.map((glyph) => {
              const recommended: Anchor[] = buildMissingRecommendedAnchors(
                glyph,
                metrics,
                glyphsById,
              );
              const canAutoPlace = recommended.length > glyph.anchors.length;
              const lsbExpr = formatMetricLinkExpression(glyph.metrics.lsbLink, glyphsById);
              const rsbExpr = formatMetricLinkExpression(glyph.metrics.rsbLink, glyphsById);
              const hasAnyLink = Boolean(lsbExpr || rsbExpr);
              const isLinkEditorOpen = expandedLinkGlyphId === glyph.id;
              const isSelectedRow = activeGlyph?.id === glyph.id;
              const familyMatch = findArabicMetricFamilyMatch(glyph, allGlyphs);

              return (
                <Fragment key={glyph.id}>
                  <tr
                    data-testid={`metrics-row-${glyph.productionName}`}
                    data-selected={isSelectedRow ? 'true' : 'false'}
                    onClick={() => setSelectedGlyphId(glyph.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelectedRow
                        ? 'bg-accent-primary/[0.08] hover:bg-accent-primary/[0.11]'
                        : isLinkEditorOpen
                          ? 'bg-white/[0.04] hover:bg-white/[0.05]'
                          : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-none bg-surface-input border border-white/[0.07] flex items-center justify-center shrink-0 overflow-hidden">
                          {glyphHasResolvedArtwork(glyph, glyphsById) ? (
                            <GlyphOutlineThumb
                              glyph={glyph}
                              fontMetrics={metrics}
                              glyphsById={glyphsById}
                            />
                          ) : (
                            <span
                              className="text-sm font-arabic-specimen text-ink-dim"
                              dir="rtl"
                            >
                              {glyph.referenceDisplay}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div dir="ltr" className="font-mono text-ink-bright truncate text-start">
                            {glyph.productionName}
                          </div>
                          <div className="text-[11px] text-ink-subtle truncate">
                            {locale === 'ar' ? glyph.arabicName : glyph.transliteration}
                            {glyph.unicode ? ` · ${glyph.unicode}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-2 px-3 text-ink-secondary whitespace-nowrap">
                      {localizeGlyphForm(glyph.form, locale)}
                    </td>

                    <td className="py-1.5 px-3 text-end">
                      <StudioNumberInput
                        size="sm"
                        min={0}
                        step={10}
                        className="w-24"
                        data-testid={`metrics-aw-input-${glyph.productionName}`}
                        aria-label={tr(
                          `Advance width for ${glyph.productionName}`,
                          `عرض التقدم للحرف ${glyph.productionName}`,
                        )}
                        value={glyph.metrics.advanceWidth}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v)) return;
                          onUpdateGlyph(
                            glyph.id,
                            buildHorizontalMetricGlyphPatch(
                              glyph,
                              'advanceWidth',
                              v,
                              glyphsById,
                            ),
                          );
                        }}
                      />
                    </td>

                    <td className="py-1.5 px-3 text-end">
                      <div className="inline-flex flex-col items-end gap-0.5">
                        <StudioNumberInput
                          size="sm"
                          step={5}
                          className="w-24"
                          disabled={Boolean(lsbExpr)}
                          data-testid={`metrics-lsb-input-${glyph.productionName}`}
                          aria-label={tr(
                            `Left side bearing for ${glyph.productionName}`,
                            `الهامش الأيسر للحرف ${glyph.productionName}`,
                          )}
                          value={glyph.metrics.leftSideBearing}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (!Number.isFinite(v)) return;
                            onUpdateGlyph(
                              glyph.id,
                              buildHorizontalMetricGlyphPatch(
                                glyph,
                                'leftSideBearing',
                                v,
                                glyphsById,
                              ),
                            );
                          }}
                        />
                        {lsbExpr && (
                          <button
                            type="button"
                            dir="ltr"
                            data-testid={`metrics-lsb-link-badge-${glyph.productionName}`}
                            onClick={() =>
                              setExpandedLinkGlyphId(isLinkEditorOpen ? null : glyph.id)
                            }
                            className="text-[10px] font-mono text-status-info hover:underline cursor-pointer"
                          >
                            {lsbExpr}
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="py-1.5 px-3 text-end">
                      <div className="inline-flex flex-col items-end gap-0.5">
                        <StudioNumberInput
                          size="sm"
                          step={5}
                          className="w-24"
                          disabled={Boolean(rsbExpr)}
                          data-testid={`metrics-rsb-input-${glyph.productionName}`}
                          aria-label={tr(
                            `Right side bearing for ${glyph.productionName}`,
                            `الهامش الأيمن للحرف ${glyph.productionName}`,
                          )}
                          value={glyph.metrics.rightSideBearing}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (!Number.isFinite(v)) return;
                            onUpdateGlyph(
                              glyph.id,
                              buildHorizontalMetricGlyphPatch(
                                glyph,
                                'rightSideBearing',
                                v,
                                glyphsById,
                              ),
                            );
                          }}
                        />
                        {rsbExpr && (
                          <button
                            type="button"
                            dir="ltr"
                            data-testid={`metrics-rsb-link-badge-${glyph.productionName}`}
                            onClick={() =>
                              setExpandedLinkGlyphId(isLinkEditorOpen ? null : glyph.id)
                            }
                            className="text-[10px] font-mono text-status-info hover:underline cursor-pointer"
                          >
                            {rsbExpr}
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="py-2 px-3">
                      {glyph.anchors.length === 0 ? (
                        <span className="text-[11px] font-mono text-ink-dim">
                          {tr('None', 'لا يوجد')}
                        </span>
                      ) : (
                        <div
                          dir="ltr"
                          className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums text-ink-primary"
                        >
                          {glyph.anchors.map((anc) => (
                            <span key={anc.id} className="inline-flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-none shrink-0 bg-accent-primary" />
                              <span>{anc.name}</span>
                              <span className="text-ink-subtle">
                                ({anc.x},{anc.y})
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-3 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {familyMatch && (
                          <StudioTooltip
                            label={tr(
                              `Link siblings (${familyMatch.siblings.map((s) => s.productionName).join(', ')}) LSB & RSB to ${glyph.productionName}`,
                              `ربط هوامش الأخوات (${familyMatch.siblings.map((s) => s.productionName).join('، ')}) بالمرجع ${glyph.productionName}`,
                            )}
                            side={locale === 'ar' ? 'right' : 'left'}
                          >
                            <button
                              type="button"
                              data-testid={`metrics-link-family-${glyph.productionName}`}
                              aria-label={tr(
                                `Link Arabic family metrics to ${glyph.productionName}`,
                                `ربط مقاييس العائلة العربية بالمرجع ${glyph.productionName}`,
                              )}
                              onClick={() => handleLinkArabicFamily(glyph)}
                              className="studio-btn p-1.5 text-status-info hover:text-white rounded-none cursor-pointer"
                            >
                              <UsersThree weight="bold" className="w-3.5 h-3.5" />
                            </button>
                          </StudioTooltip>
                        )}

                        <StudioTooltip
                          label={tr(
                            'Link LSB / RSB to a reference glyph',
                            'ربط الهوامش الجانبية بحرف مرجعي',
                          )}
                          side={locale === 'ar' ? 'right' : 'left'}
                        >
                          <button
                            type="button"
                            data-testid={`metrics-link-toggle-${glyph.productionName}`}
                            aria-expanded={isLinkEditorOpen}
                            aria-label={tr(
                              `Link metrics for ${glyph.productionName}`,
                              `ربط المقاييس للحرف ${glyph.productionName}`,
                            )}
                            onClick={() =>
                              setExpandedLinkGlyphId(isLinkEditorOpen ? null : glyph.id)
                            }
                            className={`p-1.5 rounded-none cursor-pointer border transition-colors ${
                              hasAnyLink || isLinkEditorOpen
                                ? 'bg-status-info/[0.12] border-status-info/45 text-status-info-soft'
                                : 'studio-btn text-ink-secondary hover:text-status-info-soft'
                            }`}
                          >
                            <LinkSimple weight="bold" className="w-3.5 h-3.5" />
                          </button>
                        </StudioTooltip>

                        {canAutoPlace && (
                          <StudioTooltip
                            label={tr(
                              'Auto-place recommended Arabic anchors',
                              'إضافة المرتكزات العربية الموصى بها تلقائياً',
                            )}
                            side={locale === 'ar' ? 'right' : 'left'}
                          >
                            <button
                              type="button"
                              data-testid={`metrics-auto-anchor-${glyph.productionName}`}
                              aria-label={tr(
                                `Auto-place anchors for ${glyph.productionName}`,
                                `وضع المرتكزات تلقائياً للحرف ${glyph.productionName}`,
                              )}
                              onClick={() =>
                                onUpdateGlyph(glyph.id, { anchors: recommended })
                              }
                              className="studio-btn p-1.5 text-accent-soft rounded-none cursor-pointer"
                            >
                              <Sparkle weight="fill" className="w-3.5 h-3.5" />
                            </button>
                          </StudioTooltip>
                        )}

                        <StudioTooltip
                          label={t('common.openInWorkspace')}
                          side={locale === 'ar' ? 'right' : 'left'}
                        >
                          <button
                            type="button"
                            aria-label={tr(
                              `Open ${glyph.productionName} in Workspace`,
                              `فتح ${glyph.productionName} في مساحة الرسم`,
                            )}
                            onClick={() => onOpenWorkspace(glyph.id)}
                            className="studio-btn p-1.5 hover:text-ink-bright rounded-none cursor-pointer"
                          >
                            <PenNib weight="bold" className="w-3.5 h-3.5" />
                          </button>
                        </StudioTooltip>
                      </div>
                    </td>
                  </tr>

                  {isLinkEditorOpen && (
                    <tr
                      data-testid={`metrics-link-editor-${glyph.productionName}`}
                      className="bg-surface-base"
                    >
                      <td colSpan={7} className="px-4 py-2.5 border-t border-white/[0.06]">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-4">
                            {(
                              [
                                ['lsb', 'LSB', glyph.metrics.lsbLink ?? null],
                                ['rsb', 'RSB', glyph.metrics.rsbLink ?? null],
                              ] as const
                            ).map(([side, label, currentLink]) => (
                              <div key={side} className="flex items-center gap-1.5">
                                <span className="text-[11px] font-mono font-bold text-status-info">
                                  {label} =
                                </span>
                                <StudioSelect
                                  dir="ltr"
                                  data-testid={`metrics-link-${side}-select-${glyph.productionName}`}
                                  aria-label={tr(
                                    `${label} reference glyph for ${glyph.productionName}`,
                                    `الحرف المرجعي لـ ${label} للحرف ${glyph.productionName}`,
                                  )}
                                  value={currentLink?.sourceGlyphId ?? ''}
                                  onChange={(e) => handleSetSideLink(glyph, side, e.target.value)}
                                  className="w-40 font-mono text-[11px]"
                                >
                                  <option value="">{tr('Unlinked (Manual)', 'غير مرتبط (يدوي)')}</option>
                                  {sortedLinkCandidates.map((cand) => {
                                    if (!canLinkGlyphMetric(glyphsById, glyph.id, side, cand.id)) {
                                      return null;
                                    }
                                    return (
                                      <option key={cand.id} value={cand.id}>
                                        {cand.productionName} ({cand.referenceDisplay})
                                      </option>
                                    );
                                  })}
                                </StudioSelect>
                                {currentLink && (
                                  <>
                                    <span className="text-[11px] font-mono text-ink-muted">±</span>
                                    <StudioNumberInput
                                      size="sm"
                                      step={5}
                                      className="w-16"
                                      data-testid={`metrics-link-${side}-offset-${glyph.productionName}`}
                                      aria-label={tr(
                                        `${label} link offset for ${glyph.productionName}`,
                                        `إزاحة ربط ${label} للحرف ${glyph.productionName}`,
                                      )}
                                      value={currentLink.offset}
                                      onChange={(e) => {
                                        const v = Number(e.target.value);
                                        if (!Number.isFinite(v)) return;
                                        handleSetSideLink(
                                          glyph,
                                          side,
                                          currentLink.sourceGlyphId,
                                          v,
                                        );
                                      }}
                                    />
                                    <button
                                      type="button"
                                      data-testid={`metrics-link-${side}-unlink-${glyph.productionName}`}
                                      aria-label={tr(
                                        `Unlink ${label} for ${glyph.productionName}`,
                                        `فك ربط ${label} للحرف ${glyph.productionName}`,
                                      )}
                                      onClick={() => handleSetSideLink(glyph, side, '')}
                                      className="studio-btn p-1 text-ink-secondary hover:text-status-danger rounded-none cursor-pointer"
                                    >
                                      <LinkBreak weight="bold" className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => setExpandedLinkGlyphId(null)}
                            className="studio-btn px-2.5 py-1 text-[11px] rounded-none cursor-pointer"
                          >
                            {tr('Done', 'تم')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {range.paddingBottom > 0 && (
              <tr aria-hidden="true">
                <td colSpan={7} className="p-0 border-0" style={{ height: range.paddingBottom }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {filteredRows.length > 0 && (
        <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted tabular-nums">
          <span>
            {tr(
              `${filteredRows.length} of ${totalGlyphs} glyph slots`,
              `${filteredRows.length} من أصل ${totalGlyphs} خانة حرف`,
            )}
          </span>
        </div>
      )}
    </section>
  );
}
