import { useEffect, useMemo, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowDown,
  ArrowSquareOut,
  ArrowUp,
  CaretRight,
  FlipHorizontal,
  FlipVertical,
  LinkBreak,
  Lock,
  LockOpen,
  Plus,
  PushPin,
  Sparkle,
  Stack,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import {
  detectSmartDotFamilyForGlyph,
  findSmartDotSpecForGlyph,
  SMART_DOT_FAMILIES,
  type ApplySmartDotsOptions,
  type ApplySmartDotsResult,
  type MasterDotKind,
  type SmartDotStyle,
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
import { GlyphOutlineThumb } from '../../GlyphOutlineThumb';
import { StudioTooltip } from '../../StudioTooltip';
import { StudioNumberInput } from '../../ui/StudioNumberInput';
import { StudioSearchInput } from '../../ui/StudioSearchInput';
import { StudioSelect } from '../../ui/StudioSelect';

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
  const { locale, tr } = useUiLocale();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [smartDotsOpen, setSmartDotsOpen] = useState(false);
  const detectedFamily = useMemo(() => detectSmartDotFamilyForGlyph(glyph), [glyph]);
  const activeGlyphDotSpec = useMemo(() => findSmartDotSpecForGlyph(glyph), [glyph]);
  const [smartFamilyId, setSmartFamilyId] = useState<string>(
    () => detectedFamily?.id ?? SMART_DOT_FAMILIES[0].id,
  );
  const [smartDotStyle, setSmartDotStyle] = useState<SmartDotStyle>('diamond');
  const [smartDotScope, setSmartDotScope] = useState<'family_all_forms' | 'current_glyph'>(
    'family_all_forms',
  );
  const [lastSmartDotSummary, setLastSmartDotSummary] = useState<{
    linkedCount: number;
    createdCount: number;
  } | null>(null);

  useEffect(() => {
    if (detectedFamily) {
      setSmartFamilyId(detectedFamily.id);
    }
  }, [detectedFamily]);

  const masterDotGlyphs = useMemo(() => {
    const kinds: MasterDotKind[] = ['nuqta1', 'nuqta2', 'nuqta3'];
    return kinds
      .map((kind) => project.glyphs.find((g) => g.productionName === kind) ?? null)
      .filter((g): g is GlyphDefinition => Boolean(g));
  }, [project.glyphs]);

  const selectedSmartFamily = useMemo(
    () => SMART_DOT_FAMILIES.find((f) => f.id === smartFamilyId) ?? SMART_DOT_FAMILIES[0],
    [smartFamilyId],
  );

  const canApplyCurrentGlyph = Boolean(
    activeGlyphDotSpec && activeGlyphDotSpec.family.id === selectedSmartFamily.id,
  );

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

  const candidateGlyphs = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return project.glyphs
      .filter((candidate) => {
        if (candidate.id === glyph.id) return false;
        const hasArt = glyphHasResolvedArtwork(candidate, glyphsById);
        if (!q) return hasArt;
        return (
          candidate.productionName.toLowerCase().includes(q) ||
          candidate.transliteration.toLowerCase().includes(q) ||
          candidate.arabicName.includes(q) ||
          candidate.baseChar.includes(q) ||
          (candidate.unicode?.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 48);
  }, [glyph.id, glyphsById, pickerQuery, project.glyphs]);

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

  const [quickPartMode, setQuickPartMode] = useState<'link' | 'copy'>('link');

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

  const updateNumericField = (
    comp: GlyphComponentRef,
    field: 'offsetX' | 'offsetY' | 'scaleX' | 'scaleY' | 'rotationDeg',
    raw: string,
  ) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    if (field === 'scaleX' || field === 'scaleY') {
      const clampedSign = Math.abs(val) < 0.01 ? (val < 0 ? -0.05 : 0.05) : val;
      const bounded = Math.max(-20, Math.min(20, Number(clampedSign.toFixed(4))));
      handleUpdateComponent(comp.id, { [field]: bounded });
      return;
    }
    if (field === 'rotationDeg') {
      handleUpdateComponent(comp.id, {
        rotationDeg: Math.max(-360, Math.min(360, Number(val.toFixed(2)))),
      });
      return;
    }
    handleUpdateComponent(comp.id, { [field]: Number(val.toFixed(2)) });
  };

  return (
    <div
      data-testid="inspector-components-section"
      className="space-y-2.5 pt-3 border-t border-[#3A3E47]"
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B8BEC9] min-w-0">
          <Stack weight="fill" className="w-3.5 h-3.5 text-[#8CC63F] shrink-0" />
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
              <Sparkle weight="fill" className="w-3 h-3 text-[#8CC63F]" />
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

      {/* Reusable Parts Quick-Insert Bar */}
      {(quickReusableParts.length > 0 || currentHasArt) && (
        <div
          data-testid="reusable-parts-quickbar"
          className="p-2 bg-[#16181D] border border-[#2F3440] space-y-1.5"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#8E95A2]">
              {tr('Quick Parts', 'أجزاء سريعة')}
            </span>
            <div className="flex items-center gap-1">
              <div
                className="inline-flex border border-[#343A46] bg-[#12151B]"
                role="group"
                aria-label={tr('Quick part insert mode', 'وضع إدراج القطعة السريعة')}
              >
                <button
                  type="button"
                  data-testid="quick-parts-mode-link"
                  aria-pressed={quickPartMode === 'link'}
                  onClick={() => setQuickPartMode('link')}
                  className={`px-1.5 py-0.5 text-[9px] font-semibold rounded-none cursor-pointer ${
                    quickPartMode === 'link'
                      ? 'bg-[#1E2B16] text-[#C8F08D]'
                      : 'text-[#8E95A2] hover:text-white'
                  }`}
                >
                  {tr('Link', 'ربط')}
                </button>
                <button
                  type="button"
                  data-testid="quick-parts-mode-copy"
                  aria-pressed={quickPartMode === 'copy'}
                  onClick={() => setQuickPartMode('copy')}
                  className={`px-1.5 py-0.5 text-[9px] font-semibold rounded-none cursor-pointer ${
                    quickPartMode === 'copy'
                      ? 'bg-[#1E2B16] text-[#C8F08D]'
                      : 'text-[#8E95A2] hover:text-white'
                  }`}
                >
                  {tr('Copy', 'نسخ')}
                </button>
              </div>
              {currentHasArt && (
                <button
                  type="button"
                  data-testid="reusable-parts-pin-current"
                  onClick={togglePinCurrentGlyph}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[9.5px] rounded-none cursor-pointer ${
                    isCurrentPinned ? 'studio-btn-active' : 'studio-chip text-[#A4ABB8] hover:text-white'
                  }`}
                >
                  <PushPin weight={isCurrentPinned ? 'fill' : 'regular'} className="w-2.5 h-2.5" />
                  <span>{isCurrentPinned ? tr('Pinned', 'مثبّت') : tr('Pin', 'تثبيت')}</span>
                </button>
              )}
            </div>
          </div>
          {quickReusableParts.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {quickReusableParts.map((part) => {
                const blocked =
                  quickPartMode === 'link' && detectComponentCycle(glyphsById, glyph.id, part.id);
                return (
                  <button
                    key={part.id}
                    type="button"
                    disabled={blocked}
                    data-testid={`quick-part-insert-${part.productionName}`}
                    onClick={() =>
                      quickPartMode === 'copy'
                        ? handleInsertDetachedCopy(part)
                        : handleAddComponent(part)
                    }
                    title={
                      quickPartMode === 'copy'
                        ? tr(
                            `Insert ${part.productionName} as detached editable outline copy`,
                            `إدراج ${part.productionName} كنسخة مسار مستقلة قابلة للتعديل`,
                          )
                        : tr(
                            `Insert ${part.productionName} as linked component`,
                            `إدراج ${part.productionName} كمكون مرتبط`,
                          )
                    }
                    className="studio-chip inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] text-[#DCE0E8] hover:border-[#8CC63F] hover:text-[#A3E052] disabled:opacity-35 rounded-none cursor-pointer"
                  >
                    <Plus weight="bold" className="w-2.5 h-2.5 text-[#8CC63F]" />
                    <span dir="rtl" className="font-arabic-specimen text-xs leading-none">
                      {part.referenceDisplay}
                    </span>
                    <span dir="ltr" className="font-mono text-[9.5px] text-[#9BA2B0]">
                      {part.productionName}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[10px] text-[#7D8593]">
              {tr(
                'Pin this glyph or draw dots/Hamza to insert them here in 1 click.',
                'ثبّت هذا الحرف أو ارسم النقاط والهمزة لإدراجها هنا بنقرة واحدة.',
              )}
            </p>
          )}
        </div>
      )}

      {smartDotsOpen && onApplySmartDotComponents && (
        <div
          data-testid="smart-dots-panel"
          className="p-2.5 bg-[#16181D] border border-[#4A6824] rounded-none space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold text-[#DCE0E8]">
              {tr('Arabic Rasm Dot Components', 'مكونات نقاط عائلات الرسم')}
            </span>
            <span dir="rtl" className="font-arabic-specimen text-xs text-[#8CC63F]">
              {selectedSmartFamily.sampleChars}
            </span>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="smart-dots-family-select"
              className="block text-[10px] text-[#8E95A2]"
            >
              {tr('Letter Family', 'عائلة الحروف')}
            </label>
            <StudioSelect
              id="smart-dots-family-select"
              data-testid="smart-dots-family-select"
              size="xs"
              wrapperClassName="w-full"
              value={smartFamilyId}
              onChange={(e) => setSmartFamilyId(e.target.value)}
            >
              {SMART_DOT_FAMILIES.map((fam) => (
                <option key={fam.id} value={fam.id}>
                  {locale === 'ar'
                    ? `${fam.labelAr}`
                    : `${fam.labelEn} (${fam.sampleChars})`}
                </option>
              ))}
            </StudioSelect>
          </div>

          <div className="space-y-1">
            <span className="block text-[10px] text-[#8E95A2]">
              {tr('Master Nuqta Style', 'شكل النقطة الأصلية')}
            </span>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['diamond', tr('Diamond ◇', 'معيّن ◇')],
                  ['round', tr('Round ●', 'دائري ●')],
                  ['square', tr('Square ■', 'مربع ■')],
                ] as const
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  data-testid={`smart-dots-style-${st}`}
                  onClick={() => setSmartDotStyle(st)}
                  className={`py-1 px-1 text-[10px] rounded-none cursor-pointer ${
                    smartDotStyle === st ? 'studio-btn-active' : 'studio-btn'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-[10px] text-[#8E95A2]">
              {tr('Apply Scope', 'نطاق التطبيق')}
            </span>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                data-testid="smart-dots-scope-family"
                onClick={() => setSmartDotScope('family_all_forms')}
                className={`py-1 px-1.5 text-[10px] rounded-none cursor-pointer ${
                  smartDotScope === 'family_all_forms' ? 'studio-btn-active' : 'studio-btn'
                }`}
              >
                {tr('Entire Family', 'العائلة كاملة')}
              </button>
              <button
                type="button"
                data-testid="smart-dots-scope-current"
                disabled={!canApplyCurrentGlyph}
                onClick={() => setSmartDotScope('current_glyph')}
                className={`py-1 px-1.5 text-[10px] rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  smartDotScope === 'current_glyph' && canApplyCurrentGlyph
                    ? 'studio-btn-active'
                    : 'studio-btn'
                }`}
              >
                {tr('Active Glyph', 'الحرف الحالي')}
              </button>
            </div>
          </div>

          <button
            type="button"
            data-testid="smart-dots-apply"
            onClick={() => {
              const effectiveScope =
                smartDotScope === 'current_glyph' && !canApplyCurrentGlyph
                  ? 'family_all_forms'
                  : smartDotScope;
              const res = onApplySmartDotComponents({
                familyId: selectedSmartFamily.id,
                scope: effectiveScope,
                activeGlyphId: glyph.id,
                style: smartDotStyle,
                regenerateMasters: false,
              });
              if (res) {
                setLastSmartDotSummary({
                  linkedCount: res.linkedGlyphIds.length,
                  createdCount: res.createdMasters.length,
                });
              }
            }}
            className="studio-btn-primary w-full py-1.5 px-2.5 text-[11px] font-semibold rounded-none inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkle weight="fill" className="w-3.5 h-3.5" />
            <span>
              {smartDotScope === 'current_glyph' && canApplyCurrentGlyph
                ? tr('Link Smart Dot to Active Glyph', 'ربط النقطة بالحرف الحالي')
                : tr('Apply Smart Dots to Family', 'تطبيق النقاط على العائلة')}
            </span>
          </button>

          {lastSmartDotSummary && (
            <div
              data-testid="smart-dots-result-banner"
              className="px-2 py-1 bg-[#1D2817] border border-[#4A6824] text-[10px] text-[#C7F08B] flex items-center justify-between gap-2"
            >
              <span>
                {tr(
                  `Linked ${lastSmartDotSummary.linkedCount} glyph(s)`,
                  `تم ربط ${lastSmartDotSummary.linkedCount} حرف`,
                )}
              </span>
              {lastSmartDotSummary.createdCount > 0 && (
                <span className="font-mono text-[#8CC63F]">
                  +{lastSmartDotSummary.createdCount} {tr('masters', 'أصل')}
                </span>
              )}
            </div>
          )}

          {masterDotGlyphs.length > 0 && (
            <div className="pt-1.5 border-t border-[#2E333D] space-y-1">
              <div className="text-[9.5px] uppercase tracking-wider text-[#8E95A2]">
                {tr('Edit Master Dots (Live Sync)', 'تعديل أصول النقاط (تحديث حي)')}
              </div>
              <div className="flex flex-wrap gap-1">
                {masterDotGlyphs.map((mGlyph) => (
                  <button
                    key={mGlyph.id}
                    type="button"
                    data-testid={`smart-dots-master-${mGlyph.productionName}`}
                    onClick={() => onSelectGlyph(mGlyph.id)}
                    className="studio-btn inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-mono hover:border-[#8CC63F] rounded-none cursor-pointer"
                  >
                    <span>{mGlyph.productionName}</span>
                    <ArrowSquareOut weight="fill" className="w-2.5 h-2.5 text-[#8CC63F]" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {pickerOpen && (
        <div
          data-testid="component-picker-panel"
          className="p-2 bg-[#16181D] border border-[#3A3E47] rounded-none space-y-2"
        >
          <StudioSearchInput
            size="sm"
            wrapperClassName="w-full"
            data-testid="component-picker-search"
            value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)}
            placeholder={tr('Search glyph or mark (beh, dot…)', 'بحث عن حرف أو نقطة (beh, feh…)')}
            aria-label={tr('Search source glyph component', 'البحث عن مكون حرف مصدري')}
          />

          <div className="max-h-48 overflow-y-auto divide-y divide-[#2B303A] border border-[#3A3E47] rounded-none bg-[#1B1E24]">
            {candidateGlyphs.length === 0 ? (
              <div className="py-4 px-2 text-center text-[11px] text-[#8E95A2]">
                {tr(
                  'Draw or import at least one base glyph or mark first.',
                  'ارسم أو استورد حرفاً أو علامة واحدة على الأقل أولاً.',
                )}
              </div>
            ) : (
              candidateGlyphs.map((candidate) => {
                const wouldCycle = detectComponentCycle(glyphsById, glyph.id, candidate.id);
                const hasArt = glyphHasResolvedArtwork(candidate, glyphsById);
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    data-testid={`component-candidate-${candidate.productionName}`}
                    disabled={wouldCycle || !hasArt}
                    onClick={() => handleAddComponent(candidate)}
                    className={`w-full px-2 py-1.5 flex items-center justify-between gap-2 text-start text-[11px] transition-colors ${
                      wouldCycle || !hasArt
                        ? 'opacity-45 cursor-not-allowed text-[#8E95A2]'
                        : 'hover:bg-[#2C3038] text-[#DCE0E8] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-none bg-[#14171C] border border-[#3A3E47] flex items-center justify-center shrink-0 overflow-hidden">
                        {hasArt ? (
                          <GlyphOutlineThumb
                            glyph={candidate}
                            fontMetrics={project.metrics}
                            glyphsById={glyphsById}
                            className="w-full h-full"
                          />
                        ) : (
                          <span dir="rtl" className="font-arabic-specimen text-xs text-[#6E7582]">
                            {candidate.referenceDisplay}
                          </span>
                        )}
                      </span>
                      <span dir="ltr" className="font-mono truncate">
                        {candidate.productionName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {wouldCycle ? (
                        <span className="text-[10px] font-mono text-[#E6C47A]">
                          {tr('Cycle', 'دائري')}
                        </span>
                      ) : !hasArt ? (
                        <span className="text-[10px] text-[#6E7582]">
                          {tr('Empty', 'فارغ')}
                        </span>
                      ) : (
                        <span dir="rtl" className="font-arabic-specimen text-xs text-[#8E95A2]">
                          {candidate.referenceDisplay}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {components.length === 0 ? (
        <p className="text-[11px] text-[#8E95A2] leading-relaxed">
          {tr(
            'Link reusable glyph bodies or diacritic dots. Changes to source glyphs update linked dependents live.',
            'اربط أجسام الحروف أو النقاط المشتركة؛ أي تعديل في الأصل ينعكس فوراً على كل الحروف المرتبطة به.',
          )}
        </p>
      ) : (
        <div className="space-y-1.5">
          {components.map((comp, idx) => {
            const src = glyphsById.get(comp.sourceGlyphId) ?? null;
            const layer = layerById.get(comp.id);
            const isSelected = selectedComponentId === comp.id;
            const hasWarning = Boolean(layer?.cycleBlocked || layer?.brokenSource);

            return (
              <div
                key={comp.id}
                data-testid={`component-row-${comp.id}`}
                data-source-name={src?.productionName ?? comp.sourceGlyphId}
                className={`rounded-none border transition-colors ${
                  hasWarning
                    ? 'bg-[#2C2618] border-[#6B5A2E]'
                    : isSelected
                      ? 'bg-[#1D2817] border-[#8CC63F]'
                      : 'bg-[#16181D] border-[#3A3E47]'
                }`}
              >
                <div className="px-2 py-1.5 flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectComponentId(isSelected ? null : comp.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-start cursor-pointer"
                  >
                    <CaretRight
                      weight="fill"
                      className={`w-3 h-3 text-[#8E95A2] shrink-0 transition-transform ${
                        isSelected ? 'rotate-90 text-[#8CC63F]' : ''
                      }`}
                    />
                    <span dir="ltr" className="font-mono text-[11px] text-[#DCE0E8] truncate">
                      {src?.productionName ?? layer?.sourceProductionName ?? comp.sourceGlyphId}
                    </span>
                    {src && (
                      <span dir="rtl" className="font-arabic-specimen text-xs text-[#8E95A2] shrink-0">
                        {src.referenceDisplay}
                      </span>
                    )}
                    {hasWarning && (
                      <Warning weight="fill" className="w-3 h-3 text-[#E6C47A] shrink-0" />
                    )}
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {src && (
                      <StudioTooltip
                        label={tr(`Open source ${src.productionName}`, `فتح الأصل ${src.productionName}`)}
                        side="top"
                      >
                        <button
                          type="button"
                          data-testid={`component-jump-${src.productionName}`}
                          onClick={() => onSelectGlyph(src.id)}
                          aria-label={tr(
                            `Open source glyph ${src.productionName}`,
                            `فتح الحرف المصدري ${src.productionName}`,
                          )}
                          className="studio-btn p-1 hover:text-[#8CC63F] rounded-none cursor-pointer"
                        >
                          <ArrowSquareOut weight="fill" className="w-3 h-3" />
                        </button>
                      </StudioTooltip>
                    )}

                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveOrder(comp.id, -1)}
                      aria-label={tr('Move component up', 'نقل المكون لأعلى')}
                      className="studio-btn p-1 disabled:opacity-30 rounded-none cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp weight="fill" className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === components.length - 1}
                      onClick={() => handleMoveOrder(comp.id, 1)}
                      aria-label={tr('Move component down', 'نقل المكون لأسفل')}
                      className="studio-btn p-1 disabled:opacity-30 rounded-none cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowDown weight="fill" className="w-3 h-3" />
                    </button>

                    <StudioTooltip
                      label={
                        comp.locked
                          ? tr('Unlock component position', 'فك قفل المكون')
                          : tr('Lock component position', 'قفل موضع المكون')
                      }
                      side="top"
                    >
                      <button
                        type="button"
                        onClick={() => handleUpdateComponent(comp.id, { locked: !comp.locked })}
                        aria-label={tr('Toggle component lock', 'تبديل قفل المكون')}
                        className={`studio-btn p-1 rounded-none cursor-pointer ${
                          comp.locked ? 'text-[#E6C47A]' : ''
                        }`}
                      >
                        {comp.locked ? (
                          <Lock weight="fill" className="w-3 h-3" />
                        ) : (
                          <LockOpen weight="fill" className="w-3 h-3" />
                        )}
                      </button>
                    </StudioTooltip>

                    <StudioTooltip label={tr('Remove component link', 'إزالة ارتباط المكون')} side="top">
                      <button
                        type="button"
                        data-testid={`component-remove-${comp.id}`}
                        onClick={() => handleRemoveComponent(comp.id)}
                        aria-label={tr('Remove component', 'حذف المكون')}
                        className="studio-btn p-1 hover:bg-[#522026] hover:text-[#FECACA] rounded-none cursor-pointer"
                      >
                        <Trash weight="fill" className="w-3 h-3" />
                      </button>
                    </StudioTooltip>
                  </div>
                </div>

                {isSelected && (
                  <div className="px-2 pb-2 pt-1.5 border-t border-[#3A3E47] space-y-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="min-w-0">
                        <label
                          htmlFor={`comp-x-${comp.id}`}
                          className="block text-[10px] text-[#8E95A2] mb-0.5 truncate"
                        >
                          X
                        </label>
                        <StudioNumberInput
                          id={`comp-x-${comp.id}`}
                          size="xs"
                          step={5}
                          disabled={comp.locked}
                          value={comp.offsetX}
                          className="w-full"
                          onChange={(e) => updateNumericField(comp, 'offsetX', e.target.value)}
                        />
                      </div>
                      <div className="min-w-0">
                        <label
                          htmlFor={`comp-y-${comp.id}`}
                          className="block text-[10px] text-[#8E95A2] mb-0.5 truncate"
                        >
                          Y
                        </label>
                        <StudioNumberInput
                          id={`comp-y-${comp.id}`}
                          size="xs"
                          step={5}
                          disabled={comp.locked}
                          value={comp.offsetY}
                          className="w-full"
                          onChange={(e) => updateNumericField(comp, 'offsetY', e.target.value)}
                        />
                      </div>
                      <div className="min-w-0">
                        <label
                          htmlFor={`comp-rot-${comp.id}`}
                          className="block text-[10px] text-[#8E95A2] mb-0.5 truncate"
                        >
                          {tr('Rot°', 'دور°')}
                        </label>
                        <StudioNumberInput
                          id={`comp-rot-${comp.id}`}
                          size="xs"
                          step={1}
                          disabled={comp.locked}
                          value={comp.rotationDeg}
                          className="w-full"
                          onChange={(e) => updateNumericField(comp, 'rotationDeg', e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="min-w-0">
                        <label
                          htmlFor={`comp-sx-${comp.id}`}
                          className="block text-[10px] text-[#8E95A2] mb-0.5 truncate"
                        >
                          Scale X
                        </label>
                        <StudioNumberInput
                          id={`comp-sx-${comp.id}`}
                          size="xs"
                          step={0.05}
                          disabled={comp.locked}
                          value={comp.scaleX}
                          className="w-full"
                          onChange={(e) => updateNumericField(comp, 'scaleX', e.target.value)}
                        />
                      </div>
                      <div className="min-w-0">
                        <label
                          htmlFor={`comp-sy-${comp.id}`}
                          className="block text-[10px] text-[#8E95A2] mb-0.5 truncate"
                        >
                          Scale Y
                        </label>
                        <StudioNumberInput
                          id={`comp-sy-${comp.id}`}
                          size="xs"
                          step={0.05}
                          disabled={comp.locked}
                          value={comp.scaleY}
                          className="w-full"
                          onChange={(e) => updateNumericField(comp, 'scaleY', e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1 pt-0.5">
                      <StudioTooltip label={tr('Mirror X', 'عكس أفقي')} side="top">
                        <button
                          type="button"
                          disabled={comp.locked}
                          onClick={() =>
                            handleUpdateComponent(comp.id, {
                              scaleX: Number((-comp.scaleX).toFixed(4)),
                            })
                          }
                          aria-label={tr('Mirror component horizontally', 'عكس المكون أفقياً')}
                          className="studio-btn p-1.5 rounded-none disabled:opacity-40 cursor-pointer"
                        >
                          <FlipHorizontal weight="fill" className="w-3 h-3" />
                        </button>
                      </StudioTooltip>
                      <StudioTooltip label={tr('Mirror Y', 'عكس عمودي')} side="top">
                        <button
                          type="button"
                          disabled={comp.locked}
                          onClick={() =>
                            handleUpdateComponent(comp.id, {
                              scaleY: Number((-comp.scaleY).toFixed(4)),
                            })
                          }
                          aria-label={tr('Mirror component vertically', 'عكس المكون عمودياً')}
                          className="studio-btn p-1.5 rounded-none disabled:opacity-40 cursor-pointer"
                        >
                          <FlipVertical weight="fill" className="w-3 h-3" />
                        </button>
                      </StudioTooltip>
                      <StudioTooltip label={tr('Reset component transform', 'إعادة ضبط المكون')} side="top">
                        <button
                          type="button"
                          disabled={comp.locked}
                          onClick={() =>
                            handleUpdateComponent(comp.id, {
                              offsetX: 0,
                              offsetY: 0,
                              scaleX: 1,
                              scaleY: 1,
                              rotationDeg: 0,
                            })
                          }
                          aria-label={tr('Reset component transform', 'إعادة ضبط المكون')}
                          className="studio-btn p-1.5 rounded-none disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowCounterClockwise weight="fill" className="w-3 h-3" />
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            data-testid="decompose-components-button"
            onClick={handleDecompose}
            className="studio-btn-elevated w-full py-1.5 px-2.5 text-[11px] rounded-none inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LinkBreak weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
            <span>{tr('Decompose to Outlines', 'فك إلى مسارات مستقلة')}</span>
          </button>
        </div>
      )}

      {dependents.length > 0 && (
        <div
          data-testid="component-used-in"
          className="pt-2 border-t border-[#3A3E47] space-y-1.5"
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8E95A2]">
            {tr(`Used in (${dependents.length})`, `مستخدم في (${dependents.length})`)}
          </div>
          <div className="flex flex-wrap gap-1">
            {dependents.map((dep) => (
              <button
                key={dep.id}
                type="button"
                data-testid={`component-dependent-${dep.productionName}`}
                onClick={() => onSelectGlyph(dep.id)}
                className="studio-btn inline-flex items-center gap-1 px-2 py-0.5 text-[11px] hover:border-[#8CC63F] rounded-none cursor-pointer"
              >
                <span dir="ltr" className="font-mono">
                  {dep.productionName}
                </span>
                <span dir="rtl" className="font-arabic-specimen text-xs text-[#8E95A2]">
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
