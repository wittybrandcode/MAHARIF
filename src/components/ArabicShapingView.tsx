import { Suspense, useMemo, useState } from 'react';
import { Check } from '@phosphor-icons/react';
import {
  SHAPING_PRESETS,
  buildShapingConfigForPreset,
  computeShapingReadinessSummary,
  localizeShapingPreset,
} from '../domain/arabicShapingEngine';
import { parseCustomFea } from '../domain/shaping/customFeaParser';
import type { FontProject, OpenTypeFeatureTag, ShapingConfig } from '../domain/types';
import { computeArabicShapingMatrix } from '../domain/validation';
import {
  localizeGlyphForm,
  localizeGlyphStatus,
  localizeJoiningType,
  useUiLocale,
} from '../i18n/uiLocale';
import { lazyWithRetry } from '../services/lazyWithRetry';
import {
  PreviewAdvancedOpenTypePanel,
  type AddCustomGlyphSlotFn,
} from './preview/PreviewAdvancedOpenTypePanel';
import { StudioTooltip } from './StudioTooltip';
import { StudioCheckbox } from './ui/StudioCheckbox';
import { StudioSearchInput } from './ui/StudioSearchInput';

const CustomFeaEditorPanel = lazyWithRetry(() =>
  import('./preview/CustomFeaEditorPanel').then((m) => ({
    default: m.CustomFeaEditorPanel,
  })),
);

interface ArabicShapingPanelProps {
  project: FontProject;
  sampleText: string;
  onUpdateShaping: (config: ShapingConfig) => void;
  onOpenGlyph: (glyphId: string) => void;
  onAddCustomGlyphSlot?: AddCustomGlyphSlotFn;
  onApplySampleText?: (text: string) => void;
  onEnablePreviewFeature?: (tag: OpenTypeFeatureTag) => void;
  onBuildLocalFontProof?: () => Promise<void>;
  buildingLocalFont?: boolean;
}

type MatrixFilter = 'all' | 'missing_required' | 'dual' | 'right' | 'non_joining';
type ShapingPanelTab = 'overview' | 'advanced' | 'fea' | 'matrix';

export function ArabicShapingPanel({
  project,
  sampleText,
  onUpdateShaping,
  onOpenGlyph,
  onAddCustomGlyphSlot,
  onApplySampleText,
  onEnablePreviewFeature,
  onBuildLocalFontProof,
  buildingLocalFont = false,
}: ArabicShapingPanelProps) {
  const { locale, tr } = useUiLocale();
  const [activeTab, setActiveTab] = useState<ShapingPanelTab>('overview');
  const [query, setQuery] = useState('');
  const [matrixFilter, setMatrixFilter] = useState<MatrixFilter>('all');

  const matrix = useMemo(() => computeArabicShapingMatrix(project), [project]);
  const readiness = useMemo(
    () => computeShapingReadinessSummary(project, locale),
    [locale, project],
  );

  const dualCount = matrix.filter((r) => r.joiningType === 'dual').length;
  const rightCount = matrix.filter((r) => r.joiningType === 'right').length;
  const nonJoinCount = matrix.filter((r) => r.joiningType === 'non_joining').length;

  const filteredMatrix = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matrix.filter((row) => {
      if (matrixFilter === 'missing_required' && row.missingRequiredCount === 0) return false;
      if (matrixFilter === 'dual' && row.joiningType !== 'dual') return false;
      if (matrixFilter === 'right' && row.joiningType !== 'right') return false;
      if (matrixFilter === 'non_joining' && row.joiningType !== 'non_joining') return false;
      if (!q) return true;
      return (
        row.transliteration.toLowerCase().includes(q) ||
        row.arabicName.includes(q) ||
        row.baseChar.includes(q) ||
        row.baseUnicode.toLowerCase().includes(q) ||
        (row.isolated?.productionName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [matrix, matrixFilter, query]);

  const ligatureGlyphs = useMemo(
    () => project.glyphs.filter((g) => g.category === 'ligatures'),
    [project.glyphs],
  );

  const sc = project.shapingConfig;
  const advancedRuleCount =
    (sc.customLigatures?.length ?? 0) + (sc.contextualRules?.length ?? 0);

  const customFeaSummary = useMemo(() => {
    const code = sc.customFeaCode?.trim();
    if (!code) return { rules: 0, errors: 0 };
    const names = new Set(project.glyphs.map((g) => g.productionName));
    const parsed = parseCustomFea(code, names);
    return { rules: parsed.stats.totalRules, errors: parsed.errorCount };
  }, [project.glyphs, sc.customFeaCode]);

  return (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="@container space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line-default">
        <div
          className="studio-segmented flex-wrap h-auto"
          role="tablist"
          aria-label={tr('Shaping configuration sections', 'أقسام إعدادات الربط')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            data-testid="shaping-tab-overview"
            onClick={() => setActiveTab('overview')}
            className={`px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
              activeTab === 'overview'
                ? 'bg-accent-primary/20 text-accent-primary font-semibold'
                : 'text-ink-secondary hover:bg-surface-elevated hover:text-white'
            }`}
          >
            {tr('Overview & Presets', 'القوالب والأساسيات')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'advanced'}
            data-testid="shaping-tab-advanced"
            onClick={() => setActiveTab('advanced')}
            className={`px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'advanced'
                ? 'bg-accent-primary/20 text-accent-primary font-semibold'
                : 'text-ink-secondary hover:bg-surface-elevated hover:text-white'
            }`}
          >
            <span>{tr('Advanced OpenType', 'قواعد OpenType المتقدمة')}</span>
            {advancedRuleCount > 0 && (
              <span
                dir="ltr"
                className="font-mono text-[10px] tabular-nums text-accent-primary"
              >
                {advancedRuleCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'fea'}
            data-testid="shaping-tab-fea"
            onClick={() => setActiveTab('fea')}
            className={`px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'fea'
                ? 'bg-accent-primary/20 text-accent-primary font-semibold'
                : 'text-ink-secondary hover:bg-surface-elevated hover:text-white'
            }`}
          >
            <span>{tr('Custom FEA', 'كود FEA')}</span>
            {customFeaSummary.errors > 0 ? (
              <span
                dir="ltr"
                className="font-mono text-[10px] tabular-nums text-status-danger-soft"
              >
                !{customFeaSummary.errors}
              </span>
            ) : customFeaSummary.rules > 0 ? (
              <span
                dir="ltr"
                className="font-mono text-[10px] tabular-nums text-accent-primary"
              >
                {customFeaSummary.rules}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'matrix'}
            data-testid="shaping-tab-matrix"
            onClick={() => setActiveTab('matrix')}
            className={`px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
              activeTab === 'matrix'
                ? 'bg-accent-primary/20 text-accent-primary font-semibold'
                : 'text-ink-secondary hover:bg-surface-elevated hover:text-white'
            }`}
          >
            {tr('Joining Matrix', 'مصفوفة الربط')} ({matrix.length})
          </button>
        </div>
      </div>

      {activeTab === 'advanced' ? (
        <PreviewAdvancedOpenTypePanel
          project={project}
          sampleText={sampleText}
          onUpdateShaping={onUpdateShaping}
          onOpenGlyph={onOpenGlyph}
          onAddCustomGlyphSlot={onAddCustomGlyphSlot}
          onApplySampleText={onApplySampleText}
          onEnablePreviewFeature={onEnablePreviewFeature}
        />
      ) : activeTab === 'fea' ? (
        <Suspense
          fallback={
            <div className="p-4 text-xs text-ink-muted font-mono">
              {tr('Loading FEA editor…', 'جارٍ تحميل محرر FEA…')}
            </div>
          }
        >
          <CustomFeaEditorPanel
            project={project}
            onUpdateShaping={onUpdateShaping}
            onEnablePreviewFeature={onEnablePreviewFeature}
            onBuildLocalFontProof={onBuildLocalFontProof}
            buildingLocalFont={buildingLocalFont}
          />
        </Suspense>
      ) : activeTab === 'matrix' ? (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="studio-segmented h-6 flex-wrap"
              role="group"
              aria-label={tr('Filter shaping matrix by joining rule', 'تصفية مصفوفة الربط حسب قاعدة الاتصال')}
            >
              {(
                [
                  ['all', `${tr('All', 'الكل')} (${matrix.length})`],
                  ['missing_required', tr('Missing', 'ناقص')],
                  ['dual', `${tr('Dual', 'ثنائي')} (${dualCount})`],
                  ['right', `${tr('Right', 'يميني')} (${rightCount})`],
                  ['non_joining', `${tr('Isolated', 'منفصل')} (${nonJoinCount})`],
                ] as Array<[MatrixFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMatrixFilter(key)}
                  className={`h-full px-2 text-[10.5px] font-medium cursor-pointer whitespace-nowrap tabular-nums transition-colors ${
                    matrixFilter === key
                      ? 'bg-accent-primary/20 text-accent-primary font-semibold'
                      : 'text-ink-secondary hover:bg-surface-elevated hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <StudioSearchInput
              size="xs"
              wrapperClassName="w-52"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('Filter letter or Unicode…', 'بحث بالحرف أو Unicode…')}
              aria-label={tr('Filter Arabic shaping matrix', 'تصفية مصفوفة الربط العربي')}
            />
          </div>

          <div className="bg-surface-panel border border-line-default rounded-none overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-line-default bg-surface-hover text-[11px] text-ink-secondary">
                  <th className="py-2 px-3 text-start">{tr('Letter', 'الحرف')}</th>
                  <th className="py-2 px-3 text-start">{tr('Joining', 'الربط')}</th>
                  <th className="py-2 px-3 text-start">{tr('Isolated', 'منفصل')}</th>
                  <th className="py-2 px-3 text-start">{tr('Initial', 'بداية')}</th>
                  <th className="py-2 px-3 text-start">{tr('Medial', 'وسط')}</th>
                  <th className="py-2 px-3 text-start">{tr('Final', 'نهاية')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-default">
                {filteredMatrix.map((row) => (
                  <tr key={row.baseUnicode} className="hover:bg-surface-raised">
                    <td className="py-1.5 px-3">
                      <span className="font-arabic-specimen text-base text-ink-primary me-2" dir="rtl">
                        {row.baseChar}
                      </span>
                      <span className="text-ink-primary font-medium">
                        {locale === 'ar' ? row.arabicName : row.transliteration}
                      </span>
                      <span dir="ltr" className="font-mono text-[10px] text-ink-muted ms-1.5">
                        {row.baseUnicode}
                      </span>
                    </td>
                    <td className="py-1.5 px-3 text-[11px] text-ink-secondary whitespace-nowrap">
                      {localizeJoiningType(row.joiningType, locale)}
                    </td>
                    {(['isolated', 'initial', 'medial', 'final'] as const).map((formKey) => {
                      const slot = row[formKey];
                      if (!slot) {
                        return (
                          <td key={formKey} className="py-1.5 px-3 font-mono text-[#525866]">
                            —
                          </td>
                        );
                      }
                      const statusColor =
                        slot.status === 'ready'
                          ? 'text-accent-primary'
                          : slot.status === 'imported'
                            ? 'text-accent-bright'
                            : slot.status === 'needs_review'
                              ? 'text-status-warn-soft'
                              : slot.status === 'invalid'
                                ? 'text-status-danger-soft'
                                : 'text-ink-muted';

                      return (
                        <td key={formKey} className="py-1.5 px-3 whitespace-nowrap">
                          <StudioTooltip
                            label={tr(
                              `Open ${slot.productionName} (${localizeGlyphForm(slot.form, locale)})`,
                              `فتح ${slot.productionName} (${localizeGlyphForm(slot.form, locale)})`,
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => onOpenGlyph(slot.id)}
                              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-primary hover:text-accent-primary cursor-pointer"
                            >
                              <span dir="ltr">{slot.productionName}</span>
                              <span className={`text-[10px] ${statusColor}`}>
                                · {localizeGlyphStatus(slot.status, locale)}
                              </span>
                            </button>
                          </StudioTooltip>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <>
          {/* 1. Compact Preset Selector */}
          <section className="space-y-2.5" data-testid="shaping-presets-section">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-ink-primary">
                {tr('Presets', 'القوالب')}
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                {readiness.requiredPositionalImported}/{readiness.requiredPositionalTotal} {tr('imported', 'مستورد')} ·{' '}
                {readiness.requiredPositionalReady} {tr('ready', 'جاهز')}
              </span>
            </div>

            <div className="grid grid-cols-1 @[640px]:grid-cols-3 gap-2.5">
              {SHAPING_PRESETS.map((preset) => {
                const active = sc.preset === preset.id;
                const localized = localizeShapingPreset(preset, locale);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`shaping-preset-${preset.id}`}
                    aria-pressed={active}
                    onClick={() =>
                      onUpdateShaping(
                        buildShapingConfigForPreset(
                          preset.id,
                          project.coverage,
                          project.shapingConfig,
                        ),
                      )
                    }
                    className={`text-start px-3.5 py-2.5 rounded-none border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-accent-surface border-accent-border text-ink-primary'
                        : 'studio-btn text-ink-secondary'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{localized.label}</div>
                      <div dir="ltr" className="text-[10px] font-mono text-ink-muted truncate mt-0.5 text-start">
                        {preset.featuresSummary}
                      </div>
                    </div>
                    {active && <Check weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. OpenType Feature Switches */}
          <section className="bg-surface-panel border border-line-default rounded-none divide-y divide-line-default">
            <div className="px-4 py-2.5 bg-surface-hover flex items-center justify-between gap-3">
              <h2 className="text-xs font-semibold text-ink-primary">
                {tr('Features', 'الميزات')}
              </h2>
              <span className="text-[11px] font-mono text-ink-muted tabular-nums">
                {dualCount} {tr('dual', 'ثنائي')} · {rightCount} {tr('right', 'يميني')} · {nonJoinCount} {tr('isolated', 'منفصل')}
              </span>
            </div>

            <div className="grid grid-cols-1 @[420px]:grid-cols-2 @[740px]:grid-cols-3 divide-y @[420px]:divide-y-0 @[420px]:divide-x divide-line-default text-xs">
              {readiness.features.map((feat) => (
                <label
                  key={feat.key}
                  data-testid={`shaping-toggle-${feat.key}`}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 border-b border-line-default ${
                    feat.supportedByCoverage
                      ? feat.enabled
                        ? 'bg-accent-surface/60 text-ink-primary cursor-pointer'
                        : 'text-ink-secondary hover:bg-surface-raised cursor-pointer'
                      : 'text-ink-dim cursor-not-allowed'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-ink-primary truncate">{feat.title}</div>
                    <div className="text-[10px] font-mono text-ink-muted tabular-nums truncate mt-0.5">
                      {feat.tag} ·{' '}
                      {feat.supportedByCoverage
                        ? `${feat.importedSlots}/${feat.totalSlots}`
                        : tr('Off', 'معطّل')}
                    </div>
                  </div>
                  <StudioCheckbox
                    disabled={!feat.supportedByCoverage}
                    checked={feat.enabled}
                    onChange={(e) =>
                      onUpdateShaping({
                        ...sc,
                        [feat.key]: e.target.checked,
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </section>

          {/* 3. Lam-Alef Ligature Strip */}
          {ligatureGlyphs.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-ink-primary">
                  {tr('Lam-Alef (rlig)', 'رباط لام ألف (rlig)')}
                </h2>
                <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                  {readiness.ligatureReady}/{readiness.ligatureTotal} {tr('ready', 'جاهز')}
                </span>
              </div>

              <div className="grid grid-cols-2 @[640px]:grid-cols-4 gap-2">
                {ligatureGlyphs.map((lig) => (
                  <button
                    key={lig.id}
                    type="button"
                    onClick={() => onOpenGlyph(lig.id)}
                    className="studio-btn rounded-none px-3 py-2 text-start cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div dir="ltr" className="text-[11px] font-mono text-ink-primary truncate text-start">
                        {lig.productionName}
                      </div>
                      <div className="text-[10px] text-ink-muted truncate">
                        {localizeGlyphStatus(lig.status, locale)}
                      </div>
                    </div>
                    <span className="font-arabic-specimen text-lg text-ink-primary shrink-0" dir="rtl">
                      {lig.referenceDisplay}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
