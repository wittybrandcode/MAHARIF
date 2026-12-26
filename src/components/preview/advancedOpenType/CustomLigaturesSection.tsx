import { useMemo, useState } from 'react';
import { ArrowSquareOut, Plus, Sparkle, Trash } from '@phosphor-icons/react';
import { resolveArabicTextToLigaturePlan } from '../../../domain/arabicLigatureHelper';
import type {
  CustomLigatureRule,
  FontProject,
  GlyphDefinition,
  OpenTypeFeatureTag,
  ShapingConfig,
} from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioSelect } from '../../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_BASE } from '../../ui/studioFieldClasses';
import type { AddCustomGlyphSlotFn } from '../PreviewAdvancedOpenTypePanel';

type LigatureRuleFeatureOption = 'dlig' | 'liga' | 'rlig' | 'clig';

const LIGATURE_FEATURES: ReadonlyArray<LigatureRuleFeatureOption> = [
  'dlig',
  'liga',
  'rlig',
  'clig',
];

function parseGlyphNameList(raw: string): string[] {
  return raw
    .split(/[\s,+]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

interface CustomLigaturesSectionProps {
  project: FontProject;
  glyphByName: ReadonlyMap<string, GlyphDefinition>;
  onUpdateShaping: (config: ShapingConfig) => void;
  onOpenGlyph: (glyphId: string) => void;
  onAddCustomGlyphSlot?: AddCustomGlyphSlotFn;
  onEnablePreviewFeature?: (tag: OpenTypeFeatureTag) => void;
}

export function CustomLigaturesSection({
  project,
  glyphByName,
  onUpdateShaping,
  onOpenGlyph,
  onAddCustomGlyphSlot,
  onEnablePreviewFeature,
}: CustomLigaturesSectionProps) {
  const { tr } = useUiLocale();
  const sc = project.shapingConfig;
  const customLigatures = sc.customLigatures ?? [];

  const [quickArabicLigText, setQuickArabicLigText] = useState('لم');
  const [ligFeature, setLigFeature] = useState<LigatureRuleFeatureOption>('liga');
  const [ligComponentsRaw, setLigComponentsRaw] = useState('lam.init + lam.medi + heh.fina');
  const [ligReplacement, setLigReplacement] = useState('allah');
  const [ligError, setLigError] = useState<string | null>(null);

  const quickArabicPlan = useMemo(
    () => resolveArabicTextToLigaturePlan(quickArabicLigText, project),
    [quickArabicLigText, project],
  );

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
      customLigatures: [...customLigatures, nextRule],
    });
    onEnablePreviewFeature?.(ligFeature);
    setLigError(null);
  };

  const handleQuickCreateArabicLigature = () => {
    if (!quickArabicPlan.ok) {
      setLigError(
        tr(quickArabicPlan.errorEn ?? 'Invalid Arabic text.', quickArabicPlan.errorAr ?? 'نص عربي غير صالح.'),
      );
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

    const compKey = comps.join('+');
    const alreadyExists = customLigatures.some(
      (r) =>
        r.featureTag === ligFeature &&
        r.components.join('+') === compKey &&
        r.replacementGlyphName === targetName,
    );

    const nextRules = alreadyExists
      ? customLigatures.map((r) =>
          r.featureTag === ligFeature &&
          r.components.join('+') === compKey &&
          r.replacementGlyphName === targetName
            ? { ...r, enabled: true }
            : r,
        )
      : [
          ...customLigatures,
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

  return (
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
        className="p-2.5 bg-surface-well border border-accent-primary/35 space-y-2"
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
            onChange={(e) => setLigFeature(e.target.value as LigatureRuleFeatureOption)}
            className="font-mono"
          >
            {LIGATURE_FEATURES.map((tag) => (
              <option key={tag} value={tag}>
                {tag === 'clig' ? `clig — ${tr('Contextual', 'سياقي')}` : tag}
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

      {ligError && <p className="text-[11px] text-status-warn-soft">{ligError}</p>}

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
  );
}
