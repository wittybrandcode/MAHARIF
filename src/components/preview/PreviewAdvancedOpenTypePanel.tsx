import { useMemo, useState } from 'react';
import { ArrowSquareOut, Plus, Sparkle, Trash } from '@phosphor-icons/react';
import { resolveArabicTextToLigaturePlan } from '../../domain/arabicLigatureHelper';
import { KASHIDA_CHAR, insertKashidaIntoArabicText, stripKashidaFromText } from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap, computeCompositeBounds, glyphHasResolvedArtwork } from '../../domain/componentResolver';
import type {
  ContextualShapingRule,
  CustomLigatureRule,
  FontProject,
  GlyphDefinition,
  GlyphForm,
  OpenTypeFeatureTag,
  ShapingConfig,
  StylisticSetTag,
} from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioSelect } from '../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_BASE } from '../ui/studioFieldClasses';

export type AddCustomGlyphSlotFn = (input: {
  productionName: string;
  kind: 'ligature' | 'alternate';
  openTypeFeature: OpenTypeFeatureTag;
  baseChar?: string;
  arabicName?: string;
  transliteration?: string;
  form?: GlyphForm;
  componentSourceNames?: string[];
}) => GlyphDefinition | null;

interface PreviewAdvancedOpenTypePanelProps {
  project: FontProject;
  sampleText: string;
  onUpdateShaping: (config: ShapingConfig) => void;
  onOpenGlyph: (glyphId: string) => void;
  onAddCustomGlyphSlot?: AddCustomGlyphSlotFn;
  onApplySampleText?: (text: string) => void;
  onEnablePreviewFeature?: (tag: OpenTypeFeatureTag) => void;
}

const STYLISTIC_SETS: readonly StylisticSetTag[] = ['ss01', 'ss02', 'ss03', 'ss04', 'ss05'];
const CONTEXTUAL_FEATURES: ReadonlyArray<'calt' | StylisticSetTag> = [
  'calt',
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
];
const LIGATURE_FEATURES: ReadonlyArray<'dlig' | 'liga' | 'rlig'> = ['dlig', 'liga', 'rlig'];

function parseGlyphNameList(raw: string): string[] {
  return raw
    .split(/[\s,+]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function PreviewAdvancedOpenTypePanel({
  project,
  sampleText,
  onUpdateShaping,
  onOpenGlyph,
  onAddCustomGlyphSlot,
  onApplySampleText,
  onEnablePreviewFeature,
}: PreviewAdvancedOpenTypePanelProps) {
  const { tr } = useUiLocale();
  const sc = project.shapingConfig;

  const glyphByName = useMemo(
    () => new Map(project.glyphs.map((g) => [g.productionName, g])),
    [project.glyphs],
  );
  const glyphsById = useMemo(() => buildGlyphLookupMap(project.glyphs), [project.glyphs]);

  // Contextual Rule Builder State
  const [ctxFeature, setCtxFeature] = useState<'calt' | StylisticSetTag>('calt');
  const [ctxBacktrack, setCtxBacktrack] = useState('');
  const [ctxTarget, setCtxTarget] = useState('beh.init');
  const [ctxLookahead, setCtxLookahead] = useState('hah.medi');
  const [ctxReplacement, setCtxReplacement] = useState('');
  const [ctxError, setCtxError] = useState<string | null>(null);

  // Multi-Glyph Ligature Builder State
  const [quickArabicLigText, setQuickArabicLigText] = useState('لم');
  const [ligFeature, setLigFeature] = useState<'dlig' | 'liga' | 'rlig'>('liga');
  const [ligComponentsRaw, setLigComponentsRaw] = useState('lam.init + lam.medi + heh.fina');
  const [ligReplacement, setLigReplacement] = useState('allah');
  const [ligError, setLigError] = useState<string | null>(null);

  const quickArabicPlan = useMemo(
    () => resolveArabicTextToLigaturePlan(quickArabicLigText, project),
    [quickArabicLigText, project],
  );

  const tatweelSlot = useMemo(
    () => project.glyphs.find((g) => g.productionName === 'tatweel' || g.unicode === 'U+0640') ?? null,
    [project.glyphs],
  );
  const tatweelBounds = useMemo(
    () => (tatweelSlot && glyphHasResolvedArtwork(tatweelSlot, glyphsById) ? computeCompositeBounds(tatweelSlot, glyphsById) : null),
    [glyphsById, tatweelSlot],
  );
  const tatweelTolerance = Math.max(40, Math.round(project.metrics.unitsPerEm * 0.08));
  const tatweelBaselineAligned = Boolean(
    tatweelBounds &&
      tatweelBounds.minY <= project.metrics.baseline + tatweelTolerance &&
      tatweelBounds.maxY >= project.metrics.baseline - tatweelTolerance,
  );

  const handleCreateAlternateSlot = () => {
    if (!onAddCustomGlyphSlot) return;
    const targetName = ctxTarget.trim();
    const targetSlot = glyphByName.get(targetName);
    const desiredName =
      ctxReplacement.trim() || (targetName ? `${targetName}.${ctxFeature}` : `alt.${ctxFeature}`);
    const created = onAddCustomGlyphSlot({
      productionName: desiredName,
      kind: 'alternate',
      openTypeFeature: ctxFeature,
      baseChar: targetSlot?.baseChar ?? '',
      form: targetSlot?.form ?? 'isolated',
      componentSourceNames: targetSlot ? [targetSlot.productionName] : undefined,
    });
    if (created) {
      setCtxReplacement(created.productionName);
      setCtxError(null);
    }
  };

  const handleAddContextualRule = () => {
    const targetName = ctxTarget.trim();
    const replacementName = ctxReplacement.trim();
    if (!targetName || !replacementName) {
      setCtxError(
        tr(
          'Specify both target and replacement glyph names.',
          'حدد اسم الحرف المستهدف واسم الحرف البديل.',
        ),
      );
      return;
    }
    const backtrack = parseGlyphNameList(ctxBacktrack).slice(0, 4);
    const lookahead = parseGlyphNameList(ctxLookahead).slice(0, 4);

    if (!glyphByName.has(targetName) || !glyphByName.has(replacementName)) {
      setCtxError(
        tr(
          'Target and replacement glyphs must exist in the inventory (use + New Alternate to create one).',
          'يجب أن يكون المستهدف والبديل موجودين في المخزون (استخدم + بديل جديد لإنشائه).',
        ),
      );
      return;
    }

    const nextRule: ContextualShapingRule = {
      id: `ctx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      featureTag: ctxFeature,
      backtrack,
      targetGlyphName: targetName,
      lookahead,
      replacementGlyphName: replacementName,
      enabled: true,
    };

    onUpdateShaping({
      ...sc,
      enableContextualAlternates:
        ctxFeature === 'calt' ? true : (sc.enableContextualAlternates ?? true),
      contextualRules: [...(sc.contextualRules ?? []), nextRule],
    });
    onEnablePreviewFeature?.(ctxFeature);
    setCtxError(null);
  };

  const handleCreateLigatureSlot = () => {
    if (!onAddCustomGlyphSlot) return;
    const comps = parseGlyphNameList(ligComponentsRaw).slice(0, 4);
    const desiredName =
      ligReplacement.trim() ||
      (comps.length >= 2 ? comps.map((c) => c.split('.')[0]).join('_') : 'custom_lig');
    const created = onAddCustomGlyphSlot({
      productionName: desiredName,
      kind: 'ligature',
      openTypeFeature: ligFeature,
      componentSourceNames: comps,
    });
    if (created) {
      setLigReplacement(created.productionName);
      setLigError(null);
    }
  };

  const handleAddLigatureRule = () => {
    const comps = parseGlyphNameList(ligComponentsRaw);
    const replacementName = ligReplacement.trim();
    if (comps.length < 2 || comps.length > 4) {
      setLigError(
        tr(
          'Enter between 2 and 4 component glyph names separated by + or spaces.',
          'أدخل من 2 إلى 4 أسماء مكونات مفصولة بـ + أو مسافة.',
        ),
      );
      return;
    }
    if (!replacementName) {
      setLigError(tr('Specify target ligature glyph name.', 'حدد اسم خانة التركيب الناتج.'));
      return;
    }
    const missingComps = comps.filter((name) => !glyphByName.has(name));
    if (missingComps.length > 0 || !glyphByName.has(replacementName)) {
      setLigError(
        tr(
          'All components and the target ligature glyph must exist in inventory.',
          'يجب أن تتوفر جميع المكونات وخانة التركيب الناتجة في المخزون.',
        ),
      );
      return;
    }

    const nextRule: CustomLigatureRule = {
      id: `lig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      featureTag: ligFeature,
      components: comps,
      replacementGlyphName: replacementName,
      enabled: true,
    };

    onUpdateShaping({
      ...sc,
      enableDiscretionaryLigatures:
        ligFeature === 'dlig' ? true : (sc.enableDiscretionaryLigatures ?? true),
      customLigatures: [...(sc.customLigatures ?? []), nextRule],
    });
    onEnablePreviewFeature?.(ligFeature);
    setLigError(null);
  };

  const handleQuickCreateArabicLigature = () => {
    if (!quickArabicPlan.ok) {
      setLigError(tr(quickArabicPlan.errorEn ?? 'Invalid Arabic text.', quickArabicPlan.errorAr ?? 'نص عربي غير صالح.'));
      return;
    }

    const comps = quickArabicPlan.componentGlyphNames;
    let targetName = quickArabicPlan.suggestedProductionName;
    let createdGlyphId: string | null = null;

    if (onAddCustomGlyphSlot) {
      const created = onAddCustomGlyphSlot({
        productionName: targetName,
        kind: 'ligature',
        openTypeFeature: ligFeature,
        baseChar: quickArabicPlan.arabicInput,
        arabicName: `تركيبة ${quickArabicPlan.arabicInput}`,
        transliteration: targetName.replace(/\.liga$/, ''),
        componentSourceNames: comps,
      });
      if (created) {
        targetName = created.productionName;
        createdGlyphId = created.id;
      }
    }

    const existingRules = sc.customLigatures ?? [];
    const compKey = comps.join('+');
    const alreadyExists = existingRules.some(
      (r) =>
        r.featureTag === ligFeature &&
        r.components.join('+') === compKey &&
        r.replacementGlyphName === targetName,
    );

    const nextRules = alreadyExists
      ? existingRules.map((r) =>
          r.featureTag === ligFeature &&
          r.components.join('+') === compKey &&
          r.replacementGlyphName === targetName
            ? { ...r, enabled: true }
            : r,
        )
      : [
          ...existingRules,
          {
            id: `lig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            featureTag: ligFeature,
            components: comps,
            replacementGlyphName: targetName,
            enabled: true,
          } satisfies CustomLigatureRule,
        ];

    onUpdateShaping({
      ...sc,
      enableDiscretionaryLigatures:
        ligFeature === 'dlig' ? true : (sc.enableDiscretionaryLigatures ?? true),
      customLigatures: nextRules,
    });
    onEnablePreviewFeature?.(ligFeature);
    setLigComponentsRaw(comps.join(' + '));
    setLigReplacement(targetName);
    setLigError(null);
    if (createdGlyphId) {
      onOpenGlyph(createdGlyphId);
    }
  };

  const contextualRules = sc.contextualRules ?? [];
  const customLigatures = sc.customLigatures ?? [];

  return (
    <div data-testid="advanced-opentype-panel" className="@container space-y-4 min-w-0">
      <datalist id="maharif-glyph-production-names">
        {project.glyphs.map((g) => (
          <option key={g.id} value={g.productionName}>
            {g.arabicName} ({g.transliteration})
          </option>
        ))}
      </datalist>

      {/* Master Advanced GSUB switches */}
      <div className="flex flex-wrap items-center gap-5 px-3 py-2 bg-surface-panel border border-line-default rounded-none">
        <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
          <StudioCheckbox
            checked={sc.enableContextualAlternates ?? true}
            onChange={(e) =>
              onUpdateShaping({ ...sc, enableContextualAlternates: e.target.checked })
            }
          />
          <span dir="ltr" className="font-mono text-accent-primary">calt</span>
          <span>{tr('Contextual Alternates', 'البدائل السياقية')}</span>
        </label>

        <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
          <StudioCheckbox
            checked={sc.enableDiscretionaryLigatures ?? true}
            onChange={(e) =>
              onUpdateShaping({ ...sc, enableDiscretionaryLigatures: e.target.checked })
            }
          />
          <span dir="ltr" className="font-mono text-accent-primary">dlig</span>
          <span>{tr('Discretionary Ligatures', 'التراكيب الاختيارية')}</span>
        </label>
      </div>

      <div className="grid grid-cols-1 @[760px]:grid-cols-2 gap-4">
        {/* 1. Contextual Rules Builder (LookupType 6) */}
        <section className="min-w-0 bg-surface-panel border border-line-default rounded-none p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-ink-primary">
                {tr('Contextual Substitution Rules (LookupType 6)', 'قواعد الاستبدال السياقي (LookupType 6)')}
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                {tr(
                  'Trigger alternate glyphs based on preceding (backtrack) or following (lookahead) context while ignoring Tashkeel marks.',
                  'تفعيل بدائل الحروف حسب السياق السابق أو اللاحق مع تجاهل الحركات التشكيلية تلقائياً.',
                )}
              </p>
            </div>
            <span dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
              {contextualRules.length}
            </span>
          </div>

          <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-2">
            <label className="space-y-1 text-[11px] text-ink-secondary">
              <span>{tr('OpenType Feature', 'ميزة OpenType')}</span>
              <StudioSelect
                dir="ltr"
                size="sm"
                wrapperClassName="w-full"
                data-testid="ctx-rule-feature-select"
                value={ctxFeature}
                onChange={(e) => setCtxFeature(e.target.value as 'calt' | StylisticSetTag)}
                className="font-mono"
              >
                {CONTEXTUAL_FEATURES.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                    {tag !== 'calt' && sc.stylisticSetLabels?.[tag]
                      ? ` — ${sc.stylisticSetLabels[tag]}`
                      : ''}
                  </option>
                ))}
              </StudioSelect>
            </label>

            <label className="space-y-1 text-[11px] text-ink-muted">
              <span>{tr('Preceding (Backtrack)', 'الحرف السابق')}</span>
              <input
                type="text"
                dir="ltr"
                list="maharif-glyph-production-names"
                data-testid="ctx-rule-backtrack-input"
                value={ctxBacktrack}
                onChange={(e) => setCtxBacktrack(e.target.value)}
                placeholder={tr('optional, e.g. alef', 'اختياري، مثل alef')}
                className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>

            <label className="space-y-1 text-[11px] text-ink-muted">
              <span>{tr('Target Glyph', 'الحرف المستهدف')}</span>
              <input
                type="text"
                dir="ltr"
                list="maharif-glyph-production-names"
                data-testid="ctx-rule-target-input"
                value={ctxTarget}
                onChange={(e) => setCtxTarget(e.target.value)}
                placeholder="beh.init"
                className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>

            <label className="space-y-1 text-[11px] text-ink-muted">
              <span>{tr('Following (Lookahead)', 'الحرف التالي')}</span>
              <input
                type="text"
                dir="ltr"
                list="maharif-glyph-production-names"
                data-testid="ctx-rule-lookahead-input"
                value={ctxLookahead}
                onChange={(e) => setCtxLookahead(e.target.value)}
                placeholder={tr('optional, e.g. hah.medi', 'اختياري، مثل hah.medi')}
                className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>

            <div className="@[420px]:col-span-2 flex flex-wrap items-end gap-2">
              <label className="flex-1 min-w-[140px] space-y-1 text-[11px] text-ink-muted">
                <span>{tr('Replacement Alternate Glyph', 'الحرف البديل الناتج')}</span>
                <input
                  type="text"
                  dir="ltr"
                  list="maharif-glyph-production-names"
                  data-testid="ctx-rule-replacement-input"
                  value={ctxReplacement}
                  onChange={(e) => setCtxReplacement(e.target.value)}
                  placeholder="beh.init.alt"
                  className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
                />
              </label>

              {onAddCustomGlyphSlot && (
                <button
                  type="button"
                  data-testid="ctx-create-alternate-btn"
                  onClick={handleCreateAlternateSlot}
                  className="studio-btn-elevated px-2.5 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
                >
                  + {tr('Create Alternate', 'إنشاء بديل')}
                </button>
              )}

              <button
                type="button"
                data-testid="ctx-add-rule-btn"
                onClick={handleAddContextualRule}
                className="studio-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
              >
                <Plus weight="fill" className="w-3.5 h-3.5" />
                <span>{tr('Add Rule', 'إضافة قاعدة')}</span>
              </button>
            </div>
          </div>

          {ctxError && (
            <p className="text-[11px] text-status-warn-soft">{ctxError}</p>
          )}

          <div className="divide-y divide-line-default border border-line-default rounded-none bg-surface-well">
            {contextualRules.length === 0 ? (
              <div className="px-3 py-2.5 text-[11px] text-ink-muted">
                {tr('No contextual rules defined yet.', 'لا توجد قواعد سياقية مضافة بعد.')}
              </div>
            ) : (
              contextualRules.map((rule) => {
                const replSlot = glyphByName.get(rule.replacementGlyphName);
                return (
                  <div
                    key={rule.id}
                    data-testid={`ctx-rule-item-${rule.id}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <label className="inline-flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                      <StudioCheckbox
                        checked={rule.enabled}
                        onChange={(e) =>
                          onUpdateShaping({
                            ...sc,
                            contextualRules: contextualRules.map((r) =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r,
                            ),
                          })
                        }
                      />
                      <span dir="ltr" className="font-mono text-[10px] text-accent-primary shrink-0">
                        {rule.featureTag}
                      </span>
                      <span dir="ltr" className="font-mono text-[11px] text-ink-primary truncate">
                        {rule.backtrack.length > 0 ? `[${rule.backtrack.join(' ')}] ` : ''}
                        {rule.targetGlyphName}
                        {rule.lookahead.length > 0 ? ` [${rule.lookahead.join(' ')}]` : ''} →{' '}
                        <span className="text-accent-primary">{rule.replacementGlyphName}</span>
                      </span>
                    </label>
                    <div className="flex items-center gap-1 shrink-0">
                      {replSlot && (
                        <button
                          type="button"
                          onClick={() => onOpenGlyph(replSlot.id)}
                          aria-label={tr('Open replacement in Workspace', 'فتح البديل في مساحة الرسم')}
                          className="studio-btn p-1 rounded-none cursor-pointer"
                        >
                          <ArrowSquareOut weight="fill" className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateShaping({
                            ...sc,
                            contextualRules: contextualRules.filter((r) => r.id !== rule.id),
                          })
                        }
                        aria-label={tr('Remove rule', 'حذف القاعدة')}
                        className="studio-btn-danger p-1 rounded-none cursor-pointer"
                      >
                        <Trash weight="fill" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* 2. Multi-Glyph Ligature Builder (LookupType 4, 2-4 glyphs) */}
        <section className="min-w-0 bg-surface-panel border border-line-default rounded-none p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-ink-primary">
                {tr('Multi-Glyph Ligatures (2–4 Glyphs)', 'التراكيب المتعددة (2–4 حروف)')}
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                {tr(
                  'Combine 2 to 4 sequential forms (longest matches first, e.g. lam.init + lam.medi + heh.fina → allah).',
                  'دمج 2 إلى 4 أشكال متتالية (الأطول أولاً، مثل lam.init + lam.medi + heh.fina ← allah).',
                )}
              </p>
            </div>
            <span dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
              {customLigatures.length}
            </span>
          </div>

          {/* Visual Quick Arabic Ligature Strip */}
          <div
            data-testid="quick-arabic-ligature-builder"
            className="p-2.5 bg-surface-well border border-[#3B4C28] space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-accent-bright">
                <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-primary" />
                <span>{tr('Quick Arabic Ligature (Type Arabic)', 'تركيبة سريعة بالكتابة العربية')}</span>
              </span>
              {quickArabicPlan.ok && (
                <span dir="ltr" className="font-mono text-[10px] text-ink-secondary truncate">
                  {quickArabicPlan.componentGlyphNames.join(' + ')} →{' '}
                  <span className="text-accent-primary">{quickArabicPlan.suggestedProductionName}</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                dir="rtl"
                data-testid="quick-arabic-ligature-input"
                value={quickArabicLigText}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuickArabicLigText(val);
                  const plan = resolveArabicTextToLigaturePlan(val, project);
                  if (plan.ok) {
                    setLigComponentsRaw(plan.componentGlyphNames.join(' + '));
                    setLigReplacement(plan.suggestedProductionName);
                  }
                }}
                placeholder={tr('Type 2–4 Arabic letters (e.g. لم, لله)', 'اكتب 2–4 حروف عربية (مثل: لم، لله، صلى)')}
                className={`flex-1 min-w-[140px] px-2.5 py-1 text-right text-base font-arabic-specimen ${STUDIO_TEXT_INPUT_BASE}`}
              />
              <button
                type="button"
                data-testid="quick-arabic-ligature-create-btn"
                disabled={!quickArabicPlan.ok}
                onClick={handleQuickCreateArabicLigature}
                className="studio-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] rounded-none cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <Sparkle weight="fill" className="w-3.5 h-3.5" />
                <span>{tr('Create & Draw Ligature', 'إنشاء وفتح التركيب للرسم')}</span>
              </button>
            </div>
            {!quickArabicPlan.ok && quickArabicLigText.trim().length > 0 && (
              <p className="text-[10.5px] text-status-warn-soft">
                {tr(quickArabicPlan.errorEn ?? '', quickArabicPlan.errorAr ?? '')}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 @[420px]:grid-cols-3 gap-2">
            <label className="space-y-1 text-[11px] text-ink-secondary">
              <span>{tr('Ligature Feature', 'ميزة التركيب')}</span>
              <StudioSelect
                dir="ltr"
                size="sm"
                wrapperClassName="w-full"
                data-testid="lig-rule-feature-select"
                value={ligFeature}
                onChange={(e) => setLigFeature(e.target.value as 'dlig' | 'liga' | 'rlig')}
                className="font-mono"
              >
                {LIGATURE_FEATURES.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </StudioSelect>
            </label>

            <label className="@[420px]:col-span-2 space-y-1 text-[11px] text-ink-secondary">
              <span>{tr('Components (2–4 glyphs)', 'المكونات (2–4 حروف)')}</span>
              <input
                type="text"
                dir="ltr"
                list="maharif-glyph-production-names"
                data-testid="lig-rule-components-input"
                value={ligComponentsRaw}
                onChange={(e) => setLigComponentsRaw(e.target.value)}
                placeholder="lam.init + lam.medi + heh.fina"
                className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>

            <div className="@[420px]:col-span-3 flex flex-wrap items-end gap-2">
              <label className="flex-1 min-w-[140px] space-y-1 text-[11px] text-ink-secondary">
                <span>{tr('Target Ligature Glyph', 'خانة التركيب الناتجة')}</span>
                <input
                  type="text"
                  dir="ltr"
                  list="maharif-glyph-production-names"
                  data-testid="lig-rule-replacement-input"
                  value={ligReplacement}
                  onChange={(e) => setLigReplacement(e.target.value)}
                  placeholder="allah"
                  className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
                />
              </label>

              {onAddCustomGlyphSlot && (
                <button
                  type="button"
                  data-testid="lig-create-slot-btn"
                  onClick={handleCreateLigatureSlot}
                  className="studio-btn-elevated px-2.5 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
                >
                  + {tr('Create Ligature Glyph', 'إنشاء خانة تركيب')}
                </button>
              )}

              <button
                type="button"
                data-testid="lig-add-rule-btn"
                onClick={handleAddLigatureRule}
                className="studio-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
              >
                <Plus weight="fill" className="w-3.5 h-3.5" />
                <span>{tr('Add Ligature', 'إضافة تركيب')}</span>
              </button>
            </div>
          </div>

          {ligError && (
            <p className="text-[11px] text-status-warn-soft">{ligError}</p>
          )}

          <div className="divide-y divide-line-default border border-line-default rounded-none bg-surface-well">
            {customLigatures.length === 0 ? (
              <div className="px-3 py-2.5 text-[11px] text-ink-muted">
                {tr('No multi-glyph custom ligatures defined yet.', 'لا توجد تراكيب مخصصة مضافة بعد.')}
              </div>
            ) : (
              customLigatures.map((rule) => {
                const targetSlot = glyphByName.get(rule.replacementGlyphName);
                return (
                  <div
                    key={rule.id}
                    data-testid={`lig-rule-item-${rule.id}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <label className="inline-flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                      <StudioCheckbox
                        checked={rule.enabled}
                        onChange={(e) =>
                          onUpdateShaping({
                            ...sc,
                            customLigatures: customLigatures.map((r) =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r,
                            ),
                          })
                        }
                      />
                      <span dir="ltr" className="font-mono text-[10px] text-accent-primary shrink-0">
                        {rule.featureTag}
                      </span>
                      <span dir="ltr" className="font-mono text-[11px] text-ink-primary truncate">
                        {rule.components.join(' + ')} →{' '}
                        <span className="text-accent-primary">{rule.replacementGlyphName}</span>
                      </span>
                    </label>
                    <div className="flex items-center gap-1 shrink-0">
                      {targetSlot && (
                        <button
                          type="button"
                          onClick={() => onOpenGlyph(targetSlot.id)}
                          aria-label={tr('Open ligature in Workspace', 'فتح التركيب في مساحة الرسم')}
                          className="studio-btn p-1 rounded-none cursor-pointer"
                        >
                          <ArrowSquareOut weight="fill" className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateShaping({
                            ...sc,
                            customLigatures: customLigatures.filter((r) => r.id !== rule.id),
                          })
                        }
                        aria-label={tr('Remove ligature rule', 'حذف التركيب')}
                        className="studio-btn-danger p-1 rounded-none cursor-pointer"
                      >
                        <Trash weight="fill" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* 3. Stylistic Set Labels + Kashida Inspector */}
      <div className="grid grid-cols-1 @[760px]:grid-cols-2 gap-4">
        <section className="min-w-0 bg-surface-panel border border-line-default rounded-none p-3.5 space-y-2.5">
          <h3 className="text-xs font-semibold text-ink-primary">
            {tr('Stylistic Sets Names (ss01–ss05)', 'تسميات المجموعات الأسلوبية (ss01–ss05)')}
          </h3>
          <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-2">
            {STYLISTIC_SETS.map((tag) => (
              <label key={tag} className="flex items-center gap-2 text-xs">
                <span dir="ltr" className="font-mono text-[11px] text-accent-primary w-9 shrink-0">
                  {tag}
                </span>
                <input
                  type="text"
                  maxLength={48}
                  value={sc.stylisticSetLabels?.[tag] ?? ''}
                  onChange={(e) =>
                    onUpdateShaping({
                      ...sc,
                      stylisticSetLabels: {
                        ...(sc.stylisticSetLabels ?? {}),
                        [tag]: e.target.value,
                      },
                    })
                  }
                  placeholder={tr('Optional label…', 'تسمية اختيارية…')}
                  className={`flex-1 px-2 py-1 text-[11px] ${STUDIO_TEXT_INPUT_BASE}`}
                />
              </label>
            ))}
          </div>
        </section>

        <section
          data-testid="kashida-inspector-card"
          className="min-w-0 bg-surface-panel border border-line-default rounded-none p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink-primary">
              {tr('Kashida Elongation Inspector (U+0640)', 'مفتش وضبط الكشيدة (U+0640)')}
            </h3>
            {tatweelSlot && (
              <button
                type="button"
                onClick={() => onOpenGlyph(tatweelSlot.id)}
                className="studio-btn px-2 py-0.5 text-[11px] text-accent-primary rounded-none cursor-pointer"
              >
                {tr('Edit tatweel', 'تعديل tatweel')}
              </button>
            )}
          </div>

          <p className="text-[11px] text-ink-secondary">
            {!tatweelSlot
              ? tr(
                  'Enable Punctuation in Coverage to add the tatweel (ـ) slot.',
                  'فعّل علامات الترقيم في التغطية لإضافة خانة tatweel (ـ).',
                )
              : !tatweelBounds
                ? tr(
                    'tatweel (U+0640) has no vector outline yet — draw or import a horizontal bar sitting on baseline.',
                    'خانة tatweel (U+0640) فارغة — ارسم أو استورد شريط توصيل أفقي يرتكز على خط الأساس.',
                  )
                : tatweelBaselineAligned
                  ? tr(
                      `tatweel baseline check OK (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u vs baseline ${project.metrics.baseline} u).`,
                      `محاذاة الكشيدة مع خط الأساس سليمة (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u مقارنة بخط الأساس ${project.metrics.baseline} u).`,
                    )
                  : tr(
                      `Baseline mismatch: tatweel vertical bounds (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u) miss baseline (${project.metrics.baseline} u).`,
                      `عدم تطابق خط الأساس: نطاق الكشيدة (${Math.round(tatweelBounds.minY)}..${Math.round(tatweelBounds.maxY)} u) لا يلامس خط الأساس (${project.metrics.baseline} u).`,
                    )}
          </p>

          {onApplySampleText && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  onApplySampleText(insertKashidaIntoArabicText(sampleText, 1, project))
                }
                className="studio-btn-elevated px-2.5 py-1 text-[11px] rounded-none cursor-pointer"
              >
                {tr('Insert 1× Kashida (ـ)', 'إدراج كشيدة 1× (ـ)')}
              </button>
              <button
                type="button"
                onClick={() =>
                  onApplySampleText(insertKashidaIntoArabicText(sampleText, 2, project))
                }
                className="studio-btn-elevated px-2.5 py-1 text-[11px] rounded-none cursor-pointer"
              >
                {tr('Insert 2× Kashida (ـ)', 'إدراج كشيدة 2× (ـ)')}
              </button>
              {sampleText.includes(KASHIDA_CHAR) && (
                <button
                  type="button"
                  onClick={() => onApplySampleText(stripKashidaFromText(sampleText))}
                  className="studio-btn px-2.5 py-1 text-[11px] rounded-none cursor-pointer"
                >
                  {tr('Strip Kashida', 'إزالة الكشيدة')}
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
