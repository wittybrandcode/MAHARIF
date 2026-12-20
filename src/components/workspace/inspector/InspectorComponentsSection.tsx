import { useEffect, useMemo, useState } from 'react';
import { Plus, Sparkle, Stack } from '@phosphor-icons/react';
import type {
  ApplySmartDotsOptions,
  ApplySmartDotsResult,
} from '../../../domain/arabicSmartTools';
import {
  appendDetachedGlyphCopyToPatch,
  buildGlyphLookupMap,
  computeCompositeBounds,
  createComponentRefId,
  decomposeGlyphComponentsToPatch,
  detectComponentCycle,
  findComponentDependents,
  glyphHasResolvedArtwork,
  resolveGlyphComposite,
} from '../../../domain/componentResolver';
import type { FontProject, GlyphComponentRef, GlyphDefinition } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { ComponentLinkPickerModal } from './componentsSection/ComponentLinkPickerModal';
import { ComponentTransformControls } from './componentsSection/ComponentTransformControls';
import { QuickReusablePartsBar } from './componentsSection/QuickReusablePartsBar';
import { SmartDotShortcutsCard } from './componentsSection/SmartDotShortcutsCard';

const COMMON_PART_NAMES = [
  'nuqta1',
  'nuqta2',
  'nuqta3',
  'hamza',
  'maddahAbove',
  'fatha',
  'kasra',
  'damma',
  'shadda',
  'sukun',
  'tatweel',
];

interface InspectorComponentsSectionProps {
  project: FontProject;
  glyph: GlyphDefinition;
  selectedComponentId: string | null;
  onSelectComponentId: (id: string | null) => void;
  onSelectGlyph: (glyphId: string) => void;
  onUpdateGlyph: (
    glyphId: string,
    patch: Partial<GlyphDefinition>,
    immediate?: boolean,
  ) => void;
  onApplySmartDotComponents?: (options: ApplySmartDotsOptions) => ApplySmartDotsResult | null;
  onRecordHistoryPoint: () => void;
}

export function InspectorComponentsSection({
  project,
  glyph,
  selectedComponentId,
  onSelectComponentId,
  onSelectGlyph,
  onUpdateGlyph,
  onApplySmartDotComponents,
  onRecordHistoryPoint,
}: InspectorComponentsSectionProps) {
  const { tr } = useUiLocale();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [smartDotsOpen, setSmartDotsOpen] = useState(false);
  const [quickPartMode, setQuickPartMode] = useState<'link' | 'copy'>('link');

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const components = useMemo(
    () => [...(glyph.components ?? [])].sort((a, b) => a.order - b.order),
    [glyph.components],
  );

  const composite = useMemo(
    () => resolveGlyphComposite(glyph, glyphsById),
    [glyph, glyphsById],
  );

  const layerById = useMemo(
    () => new Map(composite.layers.map((l) => [l.componentId, l])),
    [composite.layers],
  );

  const dependents = useMemo(
    () => findComponentDependents(project.glyphs, glyph.id),
    [glyph.id, project.glyphs],
  );

  const pinnedStorageKey = `maharif-pinned-parts-${project.id}`;
  const [pinnedPartIds, setPinnedPartIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(pinnedStorageKey);
      if (!raw) return project.pinnedPartIds ?? [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string')
        : (project.pinnedPartIds ?? []);
    } catch {
      return project.pinnedPartIds ?? [];
    }
  });

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(pinnedStorageKey);
      if (!raw) {
        setPinnedPartIds(project.pinnedPartIds ?? []);
        return;
      }
      const parsed = JSON.parse(raw);
      setPinnedPartIds(
        Array.isArray(parsed)
          ? parsed.filter((id): id is string => typeof id === 'string')
          : (project.pinnedPartIds ?? []),
      );
    } catch {
      setPinnedPartIds(project.pinnedPartIds ?? []);
    }
  }, [pinnedStorageKey, project.pinnedPartIds]);

  const togglePinCurrentGlyph = () => {
    setPinnedPartIds((prev) => {
      const exists = prev.includes(glyph.id);
      const next = exists ? prev.filter((id) => id !== glyph.id) : [glyph.id, ...prev].slice(0, 14);
      try {
        window.localStorage.setItem(pinnedStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const isCurrentPinned = pinnedPartIds.includes(glyph.id);
  const currentHasArt = glyphHasResolvedArtwork(glyph, glyphsById);

  const quickReusableParts = useMemo(() => {
    const seen = new Set<string>();
    const out: GlyphDefinition[] = [];
    for (const id of pinnedPartIds) {
      const g = glyphsById.get(id);
      if (g && g.id !== glyph.id && glyphHasResolvedArtwork(g, glyphsById) && !seen.has(g.id)) {
        seen.add(g.id);
        out.push(g);
      }
    }
    for (const name of COMMON_PART_NAMES) {
      const g = project.glyphs.find((item) => item.productionName === name);
      if (g && g.id !== glyph.id && glyphHasResolvedArtwork(g, glyphsById) && !seen.has(g.id)) {
        seen.add(g.id);
        out.push(g);
      }
    }
    return out.slice(0, 12);
  }, [glyph.id, glyphsById, pinnedPartIds, project.glyphs]);

  const commitComponents = (nextComponents: GlyphComponentRef[]) => {
    onRecordHistoryPoint();
    const normalized = nextComponents.map((comp, idx) => ({
      ...comp,
      order: idx,
    }));
    const nextCompositeBounds = computeCompositeBounds(
      { ...glyph, components: normalized },
      glyphsById,
    );
    const patch: Partial<GlyphDefinition> = {
      components: normalized,
    };
    if (nextCompositeBounds && glyph.status === 'empty' && normalized.length > 0) {
      patch.status = 'imported';
    }
    onUpdateGlyph(glyph.id, patch, true);
  };

  const handleAddComponent = (sourceGlyph: GlyphDefinition) => {
    if (detectComponentCycle(glyphsById, glyph.id, sourceGlyph.id)) {
      return;
    }
    const newComp: GlyphComponentRef = {
      id: createComponentRefId(),
      sourceGlyphId: sourceGlyph.id,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      order: components.length,
      locked: false,
    };
    commitComponents([...components, newComp]);
    onSelectComponentId(newComp.id);
    setPickerOpen(false);
    setPickerQuery('');
  };

  const handleInsertDetachedCopy = (sourceGlyph: GlyphDefinition) => {
    const patch = appendDetachedGlyphCopyToPatch(glyph, sourceGlyph, glyphsById);
    if (!patch) return;
    onRecordHistoryPoint();
    onUpdateGlyph(glyph.id, patch, true);
  };

  const handleUpdateComponent = (
    compId: string,
    patch: Partial<GlyphComponentRef>,
  ) => {
    const next = components.map((c) => (c.id === compId ? { ...c, ...patch } : c));
    commitComponents(next);
  };

  const handleMoveOrder = (compId: string, delta: -1 | 1) => {
    const idx = components.findIndex((c) => c.id === compId);
    if (idx === -1) return;
    const swapIdx = idx + delta;
    if (swapIdx < 0 || swapIdx >= components.length) return;
    const next = [...components];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    commitComponents(next);
  };

  const handleRemoveComponent = (compId: string) => {
    const next = components.filter((c) => c.id !== compId);
    commitComponents(next);
    if (selectedComponentId === compId) {
      onSelectComponentId(next[0]?.id ?? null);
    }
  };

  const handleDecompose = () => {
    const patch = decomposeGlyphComponentsToPatch(glyph, glyphsById);
    if (!patch) return;
    onRecordHistoryPoint();
    onUpdateGlyph(glyph.id, patch, true);
    onSelectComponentId(null);
  };

  return (
    <div
      data-testid="inspector-components-section"
      className="space-y-2.5 pt-3 border-t border-line-default"
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-secondary min-w-0">
          <Stack weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          <span className="truncate">
            {tr('Components', 'المكونات')} ({components.length})
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onApplySmartDotComponents && (
            <button
              type="button"
              data-testid="smart-dots-toggle"
              aria-expanded={smartDotsOpen}
              onClick={() => {
                setSmartDotsOpen((prev) => !prev);
                setPickerOpen(false);
              }}
              className={`inline-flex items-center gap-1 px-1.5 py-1 text-[10.5px] font-semibold rounded-none cursor-pointer ${
                smartDotsOpen ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <Sparkle weight="fill" className="w-3 h-3 text-accent-primary" />
              <span>{tr('Smart Dots', 'نقاط ذكية')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="add-component-button"
            onClick={() => {
              setPickerOpen((prev) => !prev);
              setSmartDotsOpen(false);
            }}
            className={`inline-flex items-center gap-1 px-1.5 py-1 text-[10.5px] font-semibold rounded-none cursor-pointer ${
              pickerOpen ? 'studio-btn-active' : 'studio-btn'
            }`}
          >
            <Plus weight="fill" className="w-3 h-3" />
            <span>{tr('Add', 'إضافة')}</span>
          </button>
        </div>
      </div>

      <QuickReusablePartsBar
        glyphId={glyph.id}
        glyphsById={glyphsById}
        quickReusableParts={quickReusableParts}
        quickPartMode={quickPartMode}
        currentHasArt={currentHasArt}
        isCurrentPinned={isCurrentPinned}
        onSetQuickPartMode={setQuickPartMode}
        onTogglePinCurrentGlyph={togglePinCurrentGlyph}
        onInsertLink={handleAddComponent}
        onInsertCopy={handleInsertDetachedCopy}
      />

      {smartDotsOpen && onApplySmartDotComponents && (
        <SmartDotShortcutsCard
          project={project}
          glyph={glyph}
          onSelectGlyph={onSelectGlyph}
          onApplySmartDotComponents={onApplySmartDotComponents}
        />
      )}

      {pickerOpen && (
        <ComponentLinkPickerModal
          project={project}
          glyphId={glyph.id}
          glyphsById={glyphsById}
          pickerQuery={pickerQuery}
          onChangePickerQuery={setPickerQuery}
          onAddComponent={handleAddComponent}
        />
      )}

      <ComponentTransformControls
        components={components}
        glyphsById={glyphsById}
        layerById={layerById}
        selectedComponentId={selectedComponentId}
        onSelectComponentId={onSelectComponentId}
        onSelectGlyph={onSelectGlyph}
        onMoveOrder={handleMoveOrder}
        onUpdateComponent={handleUpdateComponent}
        onRemoveComponent={handleRemoveComponent}
        onDecompose={handleDecompose}
      />

      {dependents.length > 0 && (
        <div
          data-testid="component-used-in"
          className="pt-2 border-t border-line-default space-y-1.5"
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            {tr(`Used in (${dependents.length})`, `مستخدم في (${dependents.length})`)}
          </div>
          <div className="flex flex-wrap gap-1">
            {dependents.map((dep) => (
              <button
                key={dep.id}
                type="button"
                data-testid={`component-dependent-${dep.productionName}`}
                onClick={() => onSelectGlyph(dep.id)}
                className="studio-btn inline-flex items-center gap-1 px-2 py-0.5 text-[11px] hover:border-accent-primary rounded-none cursor-pointer"
              >
                <span dir="ltr" className="font-mono">
                  {dep.productionName}
                </span>
                <span dir="rtl" className="font-arabic-specimen text-xs text-ink-muted">
                  {dep.referenceDisplay}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
