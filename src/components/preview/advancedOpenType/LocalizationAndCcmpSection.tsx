import { useState } from 'react';
import { ArrowSquareOut, Plus, Trash } from '@phosphor-icons/react';
import { ARABIC_LANGUAGE_SYSTEMS } from '../../../domain/stylisticAlternates';
import type {
  ArabicLanguageSystemTag,
  CompositionRule,
  FontProject,
  GlyphDefinition,
  LocalizationRule,
  ShapingConfig,
} from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioSelect } from '../../ui/StudioSelect';
import { STUDIO_TEXT_INPUT_BASE } from '../../ui/studioFieldClasses';
import type { AddCustomGlyphSlotFn } from '../PreviewAdvancedOpenTypePanel';

function parseGlyphNameList(raw: string): string[] {
  return raw
    .split(/[\s,+]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

interface LocalizationAndCcmpSectionProps {
  project: FontProject;
  glyphByName: ReadonlyMap<string, GlyphDefinition>;
  onUpdateShaping: (config: ShapingConfig) => void;
  onOpenGlyph: (glyphId: string) => void;
  onAddCustomGlyphSlot?: AddCustomGlyphSlotFn;
}

export function LocalizationAndCcmpSection({
  project,
  glyphByName,
  onUpdateShaping,
  onOpenGlyph,
  onAddCustomGlyphSlot,
}: LocalizationAndCcmpSectionProps) {
  const { tr } = useUiLocale();
  const sc = project.shapingConfig;
  const localizationRules = sc.localizationRules ?? [];
  const compositionRules = sc.compositionRules ?? [];

  const [loclLanguage, setLoclLanguage] = useState<ArabicLanguageSystemTag>('dflt');
  const [loclTarget, setLoclTarget] = useState('kaf');
  const [loclReplacement, setLoclReplacement] = useState('');
  const [loclError, setLoclError] = useState<string | null>(null);

  const [ccmpMode, setCcmpMode] = useState<'decompose' | 'compose'>('decompose');
  const [ccmpInputsRaw, setCcmpInputsRaw] = useState('alefHamzaAbove');
  const [ccmpOutputsRaw, setCcmpOutputsRaw] = useState('alef + hamzaAbove');
  const [ccmpError, setCcmpError] = useState<string | null>(null);

  const handleCreateLocalizedSlot = () => {
    if (!onAddCustomGlyphSlot) return;
    const targetName = loclTarget.trim();
    const targetSlot = glyphByName.get(targetName);
    const langSlug = loclLanguage.trim().toLowerCase();
    const desiredName =
      loclReplacement.trim() ||
      (targetName ? `${targetName}.locl_${langSlug}` : `alt.locl_${langSlug}`);
    const created = onAddCustomGlyphSlot({
      productionName: desiredName,
      kind: 'alternate',
      openTypeFeature: 'locl',
      baseChar: targetSlot?.baseChar ?? '',
      form: targetSlot?.form ?? 'isolated',
      componentSourceNames: targetSlot ? [targetSlot.productionName] : undefined,
    });
    if (created) {
      setLoclReplacement(created.productionName);
      setLoclError(null);
    }
  };

  const handleAddLocalizationRule = () => {
    const targetName = loclTarget.trim();
    const replacementName = loclReplacement.trim();
    if (!targetName || !replacementName) {
      setLoclError(
        tr(
          'Specify both target glyph and localized replacement glyph.',
          'حدد اسم الحرف الأصلي واسم الحرف البديل الموطّن.',
        ),
      );
      return;
    }
    if (!glyphByName.has(targetName) || !glyphByName.has(replacementName)) {
      setLoclError(
        tr(
          'Target and replacement glyphs must exist in the inventory (use + Create Localized to create one).',
          'يجب أن يتوفر الحرف الأصلي والبديل في المخزون (استخدم + إنشاء بديل موطّن).',
        ),
      );
      return;
    }

    const nextRule: LocalizationRule = {
      id: `locl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      languageTag: loclLanguage,
      targetGlyphName: targetName,
      replacementGlyphName: replacementName,
      enabled: true,
    };

    onUpdateShaping({
      ...sc,
      enableLocalization: true,
      localizationRules: [...localizationRules, nextRule],
    });
    setLoclError(null);
  };

  const handleCreateCcmpSlot = () => {
    if (!onAddCustomGlyphSlot) return;
    const inputs = parseGlyphNameList(ccmpInputsRaw).slice(0, 4);
    const desiredName =
      ccmpOutputsRaw.trim() ||
      (inputs.length >= 2 ? `${inputs.map((c) => c.split('.')[0]).join('_')}.ccmp` : 'custom.ccmp');
    const created = onAddCustomGlyphSlot({
      productionName: desiredName,
      kind: 'ligature',
      openTypeFeature: 'ccmp',
      componentSourceNames: inputs,
    });
    if (created) {
      setCcmpOutputsRaw(created.productionName);
      setCcmpError(null);
    }
  };

  const handleAddCompositionRule = () => {
    const inputs = parseGlyphNameList(ccmpInputsRaw);
    const outputs = parseGlyphNameList(ccmpOutputsRaw);

    if (ccmpMode === 'decompose') {
      if (inputs.length !== 1 || outputs.length < 2 || outputs.length > 4) {
        setCcmpError(
          tr(
            'Decomposition requires 1 input glyph and 2–4 output glyphs separated by + or spaces.',
            'يتطلب التفكيك حرفاً واحداً في المدخل ومن 2 إلى 4 حروف في المخرج مفصولة بـ + أو مسافة.',
          ),
        );
        return;
      }
    } else if (inputs.length < 2 || inputs.length > 4 || outputs.length !== 1) {
      setCcmpError(
        tr(
          'Composition requires 2–4 input glyphs and 1 output glyph.',
          'يتطلب التركيب من 2 إلى 4 حروف في المدخل وحرفاً واحداً في المخرج.',
        ),
      );
      return;
    }

    const missing = [...inputs, ...outputs].filter((name) => !glyphByName.has(name));
    if (missing.length > 0) {
      setCcmpError(
        tr(
          `Glyph(s) not found in inventory: ${missing.join(', ')}`,
          `رموز غير موجودة في المخزون: ${missing.join('، ')}`,
        ),
      );
      return;
    }

    const nextRule: CompositionRule = {
      id: `ccmp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      mode: ccmpMode,
      inputGlyphNames: inputs,
      outputGlyphNames: outputs,
      enabled: true,
    };

    onUpdateShaping({
      ...sc,
      enableGlyphComposition: true,
      compositionRules: [...compositionRules, nextRule],
    });
    setCcmpError(null);
  };

  return (
    <div className="grid grid-cols-1 @[760px]:grid-cols-2 gap-4">
      <section
        data-testid="locl-rule-builder"
        className="min-w-0 bg-surface-panel border border-line-default rounded-none p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-ink-primary">
              {tr('Localized Forms (locl · LangSys)', 'التوطين اللغوي (locl · LangSys)')}
            </h3>
            <p className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Defaults to Basic Arabic (dflt/ARA) and can be extended to Persian, Urdu, Sindhi, or Kashmiri variants.',
                'افتراضياً للعربية الأساسية (dflt/ARA) مع إمكانية التخصيص للفارسية والأردية والسندية والكشميرية.',
              )}
            </p>
          </div>
          <span dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
            {localizationRules.length}
          </span>
        </div>

        <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-2">
          <label className="space-y-1 text-[11px] text-ink-secondary">
            <span>{tr('Language System', 'نظام اللغة')}</span>
            <StudioSelect
              size="sm"
              wrapperClassName="w-full"
              data-testid="locl-rule-language-select"
              value={loclLanguage}
              onChange={(e) => setLoclLanguage(e.target.value as ArabicLanguageSystemTag)}
            >
              {ARABIC_LANGUAGE_SYSTEMS.map((lang) => (
                <option key={lang.tag} value={lang.tag}>
                  {tr(lang.labelEn, lang.labelAr)}
                </option>
              ))}
            </StudioSelect>
          </label>

          <label className="space-y-1 text-[11px] text-ink-secondary">
            <span>{tr('Target Glyph', 'الحرف الأصلي')}</span>
            <input
              type="text"
              dir="ltr"
              list="maharif-glyph-production-names"
              data-testid="locl-rule-target-input"
              value={loclTarget}
              onChange={(e) => setLoclTarget(e.target.value)}
              placeholder="kaf"
              className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
            />
          </label>

          <div className="@[420px]:col-span-2 flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[140px] space-y-1 text-[11px] text-ink-secondary">
              <span>{tr('Localized Replacement Glyph', 'الحرف البديل الموطّن')}</span>
              <input
                type="text"
                dir="ltr"
                list="maharif-glyph-production-names"
                data-testid="locl-rule-replacement-input"
                value={loclReplacement}
                onChange={(e) => setLoclReplacement(e.target.value)}
                placeholder="kaf.locl_far"
                className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>

            {onAddCustomGlyphSlot && (
              <button
                type="button"
                data-testid="locl-create-slot-btn"
                onClick={handleCreateLocalizedSlot}
                className="studio-btn-elevated px-2.5 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
              >
                + {tr('Create Localized', 'إنشاء بديل موطّن')}
              </button>
            )}

            <button
              type="button"
              data-testid="add-locl-rule-btn"
              onClick={handleAddLocalizationRule}
              className="studio-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
            >
              <Plus weight="fill" className="w-3.5 h-3.5" />
              <span>{tr('Add Rule', 'إضافة قاعدة')}</span>
            </button>
          </div>
        </div>

        {loclError && <p className="text-[11px] text-status-warn-soft">{loclError}</p>}

        <div className="divide-y divide-line-default border border-line-default rounded-none bg-surface-well">
          {localizationRules.length === 0 ? (
            <div className="px-3 py-2.5 text-[11px] text-ink-muted">
              {tr('No localization rules defined yet.', 'لا توجد قواعد توطين لغوي مضافة بعد.')}
            </div>
          ) : (
            localizationRules.map((rule) => {
              const replSlot = glyphByName.get(rule.replacementGlyphName);
              return (
                <div
                  key={rule.id}
                  data-testid={`locl-rule-item-${rule.id}`}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <label className="inline-flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                    <StudioCheckbox
                      checked={rule.enabled}
                      onChange={(e) =>
                        onUpdateShaping({
                          ...sc,
                          localizationRules: localizationRules.map((r) =>
                            r.id === rule.id ? { ...r, enabled: e.target.checked } : r,
                          ),
                        })
                      }
                    />
                    <span dir="ltr" className="font-mono text-[10px] text-accent-primary shrink-0">
                      {rule.languageTag.trim()}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px] text-ink-primary truncate">
                      {rule.targetGlyphName} →{' '}
                      <span className="text-accent-primary">{rule.replacementGlyphName}</span>
                    </span>
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    {replSlot && (
                      <button
                        type="button"
                        onClick={() => onOpenGlyph(replSlot.id)}
                        aria-label={tr('Open localized glyph in Workspace', 'فتح الحرف الموطّن في مساحة الرسم')}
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
                          localizationRules: localizationRules.filter((r) => r.id !== rule.id),
                        })
                      }
                      aria-label={tr('Remove localization rule', 'حذف قاعدة التوطين')}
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

      <section
        data-testid="ccmp-rule-builder"
        className="min-w-0 bg-surface-panel border border-line-default rounded-none p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-ink-primary">
              {tr('Glyph Composition & Decomposition (ccmp)', 'التركيب والتفكيك القياسي (ccmp)')}
            </h3>
            <p className="text-[11px] text-ink-muted mt-0.5">
              {tr(
                'Decompose 1 glyph → 2–4 glyphs (LookupType 2) or compose 2–4 glyphs/marks → 1 glyph (LookupType 4).',
                'تفكيك حرف واحد إلى 2–4 رموز (LookupType 2) أو تركيب 2–4 رموز/حركات في رمز واحد (LookupType 4).',
              )}
            </p>
          </div>
          <span dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
            {compositionRules.length}
          </span>
        </div>

        <div className="grid grid-cols-1 @[420px]:grid-cols-3 gap-2">
          <label className="space-y-1 text-[11px] text-ink-secondary">
            <span>{tr('Operation', 'نوع العملية')}</span>
            <StudioSelect
              size="sm"
              wrapperClassName="w-full"
              data-testid="ccmp-rule-mode-select"
              value={ccmpMode}
              onChange={(e) => {
                const nextMode = e.target.value as 'decompose' | 'compose';
                setCcmpMode(nextMode);
                if (nextMode === 'decompose') {
                  setCcmpInputsRaw('alefHamzaAbove');
                  setCcmpOutputsRaw('alef + hamzaAbove');
                } else {
                  setCcmpInputsRaw('beh.init + fatha');
                  setCcmpOutputsRaw('');
                }
                setCcmpError(null);
              }}
            >
              <option value="decompose">
                {tr('Decompose (1 → N)', 'تفكيك (1 ← متعدد)')}
              </option>
              <option value="compose">
                {tr('Compose (N → 1)', 'تركيب (متعدد ← 1)')}
              </option>
            </StudioSelect>
          </label>

          <label className="@[420px]:col-span-2 space-y-1 text-[11px] text-ink-secondary">
            <span>
              {ccmpMode === 'decompose'
                ? tr('Input Glyph (1 glyph)', 'الحرف المدخل (حرف واحد)')
                : tr('Input Glyphs (2–4 glyphs)', 'الحروف المدخلة (2–4 رموز)')}
            </span>
            <input
              type="text"
              dir="ltr"
              list="maharif-glyph-production-names"
              data-testid="ccmp-rule-inputs-input"
              value={ccmpInputsRaw}
              onChange={(e) => setCcmpInputsRaw(e.target.value)}
              placeholder={ccmpMode === 'decompose' ? 'alefHamzaAbove' : 'beh.init + fatha'}
              className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
            />
          </label>

          <div className="@[420px]:col-span-3 flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[140px] space-y-1 text-[11px] text-ink-secondary">
              <span>
                {ccmpMode === 'decompose'
                  ? tr('Output Glyphs (2–4 glyphs)', 'الرموز الناتجة (2–4 رموز)')
                  : tr('Output Composed Glyph (1 glyph)', 'الرمز المركّب الناتج (حرف واحد)')}
              </span>
              <input
                type="text"
                dir="ltr"
                list="maharif-glyph-production-names"
                data-testid="ccmp-rule-outputs-input"
                value={ccmpOutputsRaw}
                onChange={(e) => setCcmpOutputsRaw(e.target.value)}
                placeholder={ccmpMode === 'decompose' ? 'alef + hamzaAbove' : 'beh_fatha.ccmp'}
                className={`w-full px-2.5 py-1.5 text-xs font-mono ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </label>

            {ccmpMode === 'compose' && onAddCustomGlyphSlot && (
              <button
                type="button"
                data-testid="ccmp-create-slot-btn"
                onClick={handleCreateCcmpSlot}
                className="studio-btn-elevated px-2.5 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
              >
                + {tr('Create Composed', 'إنشاء رمز مركّب')}
              </button>
            )}

            <button
              type="button"
              data-testid="add-ccmp-rule-btn"
              onClick={handleAddCompositionRule}
              className="studio-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
            >
              <Plus weight="fill" className="w-3.5 h-3.5" />
              <span>{tr('Add Rule', 'إضافة قاعدة')}</span>
            </button>
          </div>
        </div>

        {ccmpError && <p className="text-[11px] text-status-warn-soft">{ccmpError}</p>}

        <div className="divide-y divide-line-default border border-line-default rounded-none bg-surface-well">
          {compositionRules.length === 0 ? (
            <div className="px-3 py-2.5 text-[11px] text-ink-muted">
              {tr(
                'No ccmp composition or decomposition rules defined yet.',
                'لا توجد قواعد تركيب أو تفكيك ccmp مضافة بعد.',
              )}
            </div>
          ) : (
            compositionRules.map((rule) => {
              const firstOutSlot = glyphByName.get(rule.outputGlyphNames[0] ?? '');
              return (
                <div
                  key={rule.id}
                  data-testid={`ccmp-rule-item-${rule.id}`}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <label className="inline-flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                    <StudioCheckbox
                      checked={rule.enabled}
                      onChange={(e) =>
                        onUpdateShaping({
                          ...sc,
                          compositionRules: compositionRules.map((r) =>
                            r.id === rule.id ? { ...r, enabled: e.target.checked } : r,
                          ),
                        })
                      }
                    />
                    <span dir="ltr" className="font-mono text-[10px] text-accent-primary shrink-0">
                      {rule.mode === 'decompose' ? '1→N' : 'N→1'}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px] text-ink-primary truncate">
                      {rule.inputGlyphNames.join(' + ')} →{' '}
                      <span className="text-accent-primary">
                        {rule.outputGlyphNames.join(' + ')}
                      </span>
                    </span>
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    {firstOutSlot && (
                      <button
                        type="button"
                        onClick={() => onOpenGlyph(firstOutSlot.id)}
                        aria-label={tr('Open output glyph in Workspace', 'فتح الرمز الناتج في مساحة الرسم')}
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
                          compositionRules: compositionRules.filter((r) => r.id !== rule.id),
                        })
                      }
                      aria-label={tr('Remove ccmp rule', 'حذف قاعدة ccmp')}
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
  );
}
