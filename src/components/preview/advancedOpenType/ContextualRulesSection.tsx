import { useMemo, useState } from 'react';
import { ArrowSquareOut, Plus, Trash } from '@phosphor-icons/react';
import {
  getActiveCharacterVariantTags,
  getNextUnusedCharacterVariantTag,
  isCharacterVariantTag,
  isStylisticSetTag,
  STYLISTIC_SET_TAGS,
} from '../../../domain/stylisticAlternates';
import type {
  CharacterVariantTag,
  ContextualShapingRule,
  FontProject,
  GlyphDefinition,
  OpenTypeFeatureTag,
  ShapingConfig,
  StylisticSetTag,
} from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioSelect } from '../../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_BASE } from '../../ui/studioFieldClasses';
import type { AddCustomGlyphSlotFn } from '../PreviewAdvancedOpenTypePanel';

type ContextualRuleFeatureOption =
  | 'calt'
  | 'cswh'
  | StylisticSetTag
  | CharacterVariantTag;

function parseGlyphNameList(raw: string): string[] {
  return raw
    .split(/[\s,+]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

interface ContextualRulesSectionProps {
  project: FontProject;
  glyphByName: ReadonlyMap<string, GlyphDefinition>;
  onUpdateShaping: (config: ShapingConfig) => void;
  onOpenGlyph: (glyphId: string) => void;
  onAddCustomGlyphSlot?: AddCustomGlyphSlotFn;
  onEnablePreviewFeature?: (tag: OpenTypeFeatureTag) => void;
}

export function ContextualRulesSection({
  project,
  glyphByName,
  onUpdateShaping,
  onOpenGlyph,
  onAddCustomGlyphSlot,
  onEnablePreviewFeature,
}: ContextualRulesSectionProps) {
  const { tr } = useUiLocale();
  const sc = project.shapingConfig;
  const contextualRules = sc.contextualRules ?? [];

  const [ctxFeature, setCtxFeature] = useState<ContextualRuleFeatureOption>('calt');
  const [ctxBacktrack, setCtxBacktrack] = useState('');
  const [ctxTarget, setCtxTarget] = useState('beh.init');
  const [ctxLookahead, setCtxLookahead] = useState('hah.medi');
  const [ctxReplacement, setCtxReplacement] = useState('');
  const [ctxError, setCtxError] = useState<string | null>(null);

  const contextualFeatureOptions = useMemo<ContextualRuleFeatureOption[]>(() => {
    const activeCv = getActiveCharacterVariantTags(project, { includeLabeled: true });
    const nextCv = getNextUnusedCharacterVariantTag(project);
    const cvSet = new Set<CharacterVariantTag>([...activeCv, nextCv]);
    return ['calt', 'cswh', ...STYLISTIC_SET_TAGS, ...Array.from(cvSet)];
  }, [project]);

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
      contextualRules: [...contextualRules, nextRule],
    });
    onEnablePreviewFeature?.(ctxFeature);
    setCtxError(null);
  };

  return (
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
            onChange={(e) => setCtxFeature(e.target.value as ContextualRuleFeatureOption)}
            className="font-mono"
          >
            {contextualFeatureOptions.map((tag) => {
              const labelSuffix =
                tag === 'cswh'
                  ? ` — ${tr('Contextual Swash', 'زخرفة سياقية')}`
                  : isStylisticSetTag(tag) && sc.stylisticSetLabels?.[tag]
                    ? ` — ${sc.stylisticSetLabels[tag]}`
                    : isCharacterVariantTag(tag) && sc.characterVariantLabels?.[tag]
                      ? ` — ${sc.characterVariantLabels[tag]}`
                      : '';
              return (
                <option key={tag} value={tag}>
                  {tag}
                  {labelSuffix}
                </option>
              );
            })}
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

      {ctxError && <p className="text-[11px] text-status-warn-soft">{ctxError}</p>}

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
  );
}
