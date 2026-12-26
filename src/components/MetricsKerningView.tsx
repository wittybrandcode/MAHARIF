import { ArrowsLeftRight, Ruler, SlidersHorizontal } from '@phosphor-icons/react';
import type {
  Anchor,
  FontMetrics,
  FontProject,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphMetrics,
  KerningClass,
  KerningPair,
} from '../domain/types';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioTooltip } from './StudioTooltip';
import { KerningEditorView } from './KerningEditorView';
import { MetricsAnchorsView } from './MetricsAnchorsView';

export type MetricsKerningSubTab = 'metrics' | 'kerning';

interface MetricsKerningViewProps {
  project: FontProject;
  activeTab: MetricsKerningSubTab;
  onSelectTab: (tab: MetricsKerningSubTab) => void;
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
  onGoToSettings: () => void;
  onUpdateKerningPairs: (
    pairs: KerningPair[],
    immediate?: boolean,
    batchOptions?: { snapshotLabel?: string; toastMessage?: string },
  ) => void;
  onUpdateKerningClasses: (classes: KerningClass[], immediate?: boolean) => void;
  onOpenPreview: () => void;
}

export function MetricsKerningView({
  project,
  activeTab,
  onSelectTab,
  onSaveMetrics,
  onUpdateGlyph,
  onBatchUpdateGlyphAnchors,
  onBatchUpdateGlyphMetrics,
  onOpenWorkspace,
  onGoToSettings,
  onUpdateKerningPairs,
  onUpdateKerningClasses,
  onOpenPreview,
}: MetricsKerningViewProps) {
  const { locale, tr } = useUiLocale();

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-surface-base"
    >
      <div className="h-[40px] shrink-0 px-4 bg-surface-well border-b border-white/[0.07] flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={tr('Metrics & Kerning views', 'أقسام المقاييس والتقارب')}
          className="inline-flex p-0.5 bg-surface-input border border-white/[0.07] rounded-none gap-0.5"
        >
          <button
            type="button"
            role="tab"
            data-testid="metrics-tab-anchors"
            aria-selected={activeTab === 'metrics'}
            onClick={() => onSelectTab('metrics')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'metrics'
                ? 'bg-surface-elevated text-ink-bright shadow-sm'
                : 'text-ink-secondary hover:text-ink-bright'
            }`}
          >
            <Ruler weight="bold" className="w-3.5 h-3.5" />
            <span>{tr('Metrics & Anchors', 'المقاييس والمرتكزات')}</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="metrics-tab-kerning"
            aria-selected={activeTab === 'kerning'}
            onClick={() => onSelectTab('kerning')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'kerning'
                ? 'bg-surface-elevated text-ink-bright shadow-sm'
                : 'text-ink-secondary hover:text-ink-bright'
            }`}
          >
            <ArrowsLeftRight weight="bold" className="w-3.5 h-3.5" />
            <span>
              {tr('Kerning', 'التقارب')} ({project.kerningPairs.length})
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-ink-subtle">
            <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
              {project.metrics.unitsPerEm} UPM
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                {project.glyphs.length}
              </span>{' '}
              {tr('slots', 'خانة')}
            </span>
          </span>
          <StudioTooltip
            label={tr('Project Settings', 'إعدادات المشروع')}
            side={locale === 'ar' ? 'right' : 'left'}
          >
            <button
              type="button"
              onClick={onGoToSettings}
              aria-label={tr('Project Settings', 'إعدادات المشروع')}
              className="studio-btn p-1.5 rounded-none cursor-pointer shrink-0"
            >
              <SlidersHorizontal weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>
      </div>

      {activeTab === 'metrics' ? (
        <MetricsAnchorsView
          project={project}
          onSaveMetrics={onSaveMetrics}
          onUpdateGlyph={onUpdateGlyph}
          onBatchUpdateGlyphAnchors={onBatchUpdateGlyphAnchors}
          onBatchUpdateGlyphMetrics={onBatchUpdateGlyphMetrics}
          onOpenWorkspace={onOpenWorkspace}
        />
      ) : (
        <KerningEditorView
          project={project}
          onUpdateKerningPairs={onUpdateKerningPairs}
          onUpdateKerningClasses={onUpdateKerningClasses}
          onOpenGlyph={onOpenWorkspace}
          onOpenPreview={onOpenPreview}
        />
      )}
    </div>
  );
}
