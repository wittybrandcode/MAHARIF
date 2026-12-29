import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Sparkle } from '@phosphor-icons/react';
import {
  buildMissingRecommendedAnchors,
  getRecommendedAnchorClasses,
} from '../domain/anchorEngine';
import { buildAnchorSuggestionPlan } from '../domain/anchorSuggestionEngine';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../domain/componentResolver';
import { createDefaultFontMetrics } from '../domain/fontUnits';
import { FontMetricsSchema } from '../domain/schemas';
import type {
  Anchor,
  FontMetrics,
  FontProject,
  GlyphCategory,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphMetrics,
} from '../domain/types';
import { useUiLocale } from '../i18n/uiLocale';
import { AutoAnchorSuggestionsPanel } from './metrics/AutoAnchorSuggestionsPanel';
import { GlobalMetricsEditorCard } from './metrics/GlobalMetricsEditorCard';
import {
  GlyphAnchorsMatrixSection,
  type AnchorReadinessFilter,
} from './metrics/GlyphAnchorsMatrixSection';

interface MetricsAnchorsViewProps {
  project: FontProject;
  onSaveMetrics: (metrics: FontMetrics) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>) => void;
  onBatchUpdateGlyphAnchors: (updates: Array<{ glyphId: string; anchors: Anchor[] }>) => void;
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
}

export function MetricsAnchorsView({
  project,
  onSaveMetrics,
  onUpdateGlyph,
  onBatchUpdateGlyphAnchors,
  onBatchUpdateGlyphMetrics,
  onOpenWorkspace,
}: MetricsAnchorsViewProps) {
  const { locale, tr } = useUiLocale();
  const [draftMetrics, setDraftMetrics] = useState<FontMetrics>(project.metrics);
  const [metricErrors, setMetricErrors] = useState<Record<string, string>>({});

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<GlyphCategory | 'all'>('all');
  const [readinessFilter, setReadinessFilter] = useState<AnchorReadinessFilter>('all');
  const [showAnchorSuggestions, setShowAnchorSuggestions] = useState(false);

  useEffect(() => {
    setDraftMetrics(project.metrics);
    setMetricErrors({});
  }, [project.id, project.metrics]);

  const metricsDirty = useMemo(
    () => JSON.stringify(draftMetrics) !== JSON.stringify(project.metrics),
    [draftMetrics, project.metrics],
  );

  const handleMetricFieldChange = (
    field: keyof Omit<FontMetrics, 'unitsPerEm'>,
    raw: string,
  ) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    setDraftMetrics((prev) => ({ ...prev, [field]: Math.round(val) }));
  };

  const handleGlobalMetricsSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = FontMetricsSchema.safeParse(draftMetrics);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!errs[key]) errs[key] = issue.message;
      }
      setMetricErrors(errs);
      return;
    }
    setMetricErrors({});
    onSaveMetrics(parsed.data);
  };

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const importedGlyphs = useMemo(
    () => project.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById)),
    [glyphsById, project.glyphs],
  );

  const pendingBatchUpdates = useMemo(() => {
    const pool = importedGlyphs.length > 0 ? importedGlyphs : project.glyphs;
    const updates: Array<{ glyphId: string; anchors: Anchor[] }> = [];
    for (const g of pool) {
      const recommended = buildMissingRecommendedAnchors(g, project.metrics, glyphsById);
      if (recommended.length > g.anchors.length) {
        updates.push({ glyphId: g.id, anchors: recommended });
      }
    }
    return updates;
  }, [glyphsById, importedGlyphs, project.glyphs, project.metrics]);

  const anchorSuggestionCount = useMemo(
    () =>
      buildAnchorSuggestionPlan(project, {
        outlinedOnly: false,
        includeCursive: false,
      }).totalGlyphsMissing,
    [project],
  );

  const stats = useMemo(() => {
    const withAnchors = project.glyphs.filter((g) => g.anchors.length > 0).length;
    const importedMissing = importedGlyphs.filter(
      (g) =>
        getRecommendedAnchorClasses(g).length > 0 &&
        buildMissingRecommendedAnchors(g, project.metrics, glyphsById).length > g.anchors.length,
    ).length;
    const linkedMetricsCount = project.glyphs.filter(
      (g) => Boolean(g.metrics.lsbLink || g.metrics.rsbLink),
    ).length;
    const avgAdvance =
      project.glyphs.length > 0
        ? Math.round(
            project.glyphs.reduce((sum, g) => sum + g.metrics.advanceWidth, 0) /
              project.glyphs.length,
          )
        : 0;
    return {
      importedCount: importedGlyphs.length,
      withAnchors,
      importedMissing,
      avgAdvance,
      linkedMetricsCount,
    };
  }, [glyphsById, importedGlyphs, project.glyphs, project.metrics]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return project.glyphs.filter((g) => {
      if (categoryFilter !== 'all' && g.category !== categoryFilter) return false;
      if (readinessFilter === 'imported' && !glyphHasResolvedArtwork(g, glyphsById)) return false;
      if (readinessFilter === 'has_anchors' && g.anchors.length === 0) return false;
      if (readinessFilter === 'linked_metrics' && !g.metrics.lsbLink && !g.metrics.rsbLink) {
        return false;
      }
      if (readinessFilter === 'missing_anchors') {
        const needsAnchors =
          getRecommendedAnchorClasses(g).length > 0 &&
          buildMissingRecommendedAnchors(g, project.metrics, glyphsById).length > g.anchors.length;
        if (!needsAnchors) return false;
      }
      if (!q) return true;
      return (
        g.productionName.toLowerCase().includes(q) ||
        g.transliteration.toLowerCase().includes(q) ||
        g.arabicName.includes(q) ||
        (g.unicode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [categoryFilter, glyphsById, project.glyphs, project.metrics, query, readinessFilter]);

  return (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="flex-1 overflow-y-auto px-5 py-4 bg-surface-base">
      <div className="w-full space-y-4">
        <h1 className="sr-only">
          {tr('Metrics & Anchors', 'المقاييس والمرتكزات')}
        </h1>

        <GlobalMetricsEditorCard
          draftMetrics={draftMetrics}
          glyphs={project.glyphs}
          metricErrors={metricErrors}
          metricsDirty={metricsDirty}
          onFieldChange={handleMetricFieldChange}
          onApplyPresetMetrics={(nextMetrics) => {
            setDraftMetrics(nextMetrics);
            setMetricErrors({});
          }}
          onResetDefaults={() => {
            setDraftMetrics(createDefaultFontMetrics(draftMetrics.unitsPerEm));
            setMetricErrors({});
          }}
          onSubmit={handleGlobalMetricsSubmit}
        />

        <GlyphAnchorsMatrixSection
          metrics={project.metrics}
          allGlyphs={project.glyphs}
          glyphsById={glyphsById}
          totalGlyphs={project.glyphs.length}
          stats={stats}
          query={query}
          categoryFilter={categoryFilter}
          readinessFilter={readinessFilter}
          filteredRows={filteredRows}
          pendingBatchUpdatesCount={pendingBatchUpdates.length}
          onSetQuery={setQuery}
          onSetCategoryFilter={setCategoryFilter}
          onSetReadinessFilter={setReadinessFilter}
          onBatchAutoPlace={() => onBatchUpdateGlyphAnchors(pendingBatchUpdates)}
          onUpdateGlyph={onUpdateGlyph}
          onBatchUpdateGlyphMetrics={onBatchUpdateGlyphMetrics}
          onOpenWorkspace={onOpenWorkspace}
          anchorSuggestionsButton={
            <button
              type="button"
              data-testid="toggle-auto-anchor-suggestions"
              aria-expanded={showAnchorSuggestions}
              onClick={() => setShowAnchorSuggestions((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-none cursor-pointer whitespace-nowrap ${
                showAnchorSuggestions ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <Sparkle weight="bold" className="w-3.5 h-3.5 text-accent-primary" />
              <span>
                {tr('Suggest Anchors', 'اقتراح المرتكزات')}
                {anchorSuggestionCount > 0 ? ` (${anchorSuggestionCount})` : ''}
              </span>
            </button>
          }
          anchorSuggestionsPanel={
            showAnchorSuggestions ? (
              <AutoAnchorSuggestionsPanel
                project={project}
                onApplySingle={(glyphId, anchors) => onUpdateGlyph(glyphId, { anchors })}
                onApplyBatch={onBatchUpdateGlyphAnchors}
                onOpenWorkspace={onOpenWorkspace}
                onClose={() => setShowAnchorSuggestions(false)}
              />
            ) : null
          }
        />
      </div>
    </div>
  );
}
