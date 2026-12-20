import { useMemo, useState } from 'react';
import { Scales, ShieldCheck, X } from '@phosphor-icons/react';
import { glyphHasResolvedArtwork } from '../../domain/componentResolver';
import {
  computeOpticalSidebearingBalance,
  type OpticalBalanceGlyphProposal,
  type OpticalBalanceScope,
} from '../../domain/opticalSpacingAssist';
import type {
  FontMetrics,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphMetrics,
} from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioNumberInput } from '../ui/StudioNumberInput';

interface FamilyOpticalBalancePanelProps {
  metrics: FontMetrics;
  allGlyphs: GlyphDefinition[];
  filteredRows: GlyphDefinition[];
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  onSelectGlyph: (glyphId: string) => void;
  onApplyBalance: (
    updates: Array<{
      glyphId: string;
      metrics: GlyphMetrics;
      components?: GlyphComponentRef[];
    }>,
    toastMessage: string,
    snapshotLabel: string,
  ) => void;
  onClose: () => void;
}

export function FamilyOpticalBalancePanel({
  metrics,
  allGlyphs,
  filteredRows,
  glyphsById,
  onSelectGlyph,
  onApplyBalance,
  onClose,
}: FamilyOpticalBalancePanelProps) {
  const { locale, tr } = useUiLocale();

  const hasOutlinedGlyphs = useMemo(
    () => allGlyphs.some((g) => glyphHasResolvedArtwork(g, glyphsById)),
    [allGlyphs, glyphsById],
  );

  const [scope, setScope] = useState<OpticalBalanceScope>(
    hasOutlinedGlyphs ? 'all_outlined' : 'arabic_isolated',
  );
  const [targetSidebearing, setTargetSidebearing] = useState<number>(60);
  const [respectMetricLinks, setRespectMetricLinks] = useState<boolean>(true);

  const candidateGlyphs = useMemo(() => {
    if (scope === 'filtered') return filteredRows;
    if (scope === 'arabic_isolated') {
      return allGlyphs.filter(
        (g) =>
          g.category !== 'diacritics' &&
          (g.form === 'isolated' || g.joiningType === 'right'),
      );
    }
    const outlined = allGlyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById));
    return outlined.length > 0 ? outlined : filteredRows;
  }, [allGlyphs, filteredRows, glyphsById, scope]);

  const plan = useMemo(
    () =>
      computeOpticalSidebearingBalance(candidateGlyphs, glyphsById, metrics, {
        targetOpticalSidebearing: targetSidebearing,
        minSidebearing: 15,
        roundStep: 5,
        respectMetricLinks,
        scope,
      }),
    [candidateGlyphs, glyphsById, metrics, respectMetricLinks, scope, targetSidebearing],
  );

  const handleApply = () => {
    if (plan.proposals.length === 0) return;
    const updates = plan.proposals.map((p) => ({
      glyphId: p.glyphId,
      metrics: p.nextMetrics,
      ...(p.nextComponents ? { components: p.nextComponents } : {}),
    }));
    const count = updates.length;
    onApplyBalance(
      updates,
      tr(
        `Optically balanced sidebearings for ${count} glyph${count === 1 ? '' : 's'} (auto backup snapshot saved).`,
        `تمت موازنة الهوامش البصرية لـ ${count} محرف تلقائياً مع حفظ نسخة احتياطية.`,
      ),
      tr(
        `Auto before family optical balance (${count} glyphs, ${targetSidebearing}u target)`,
        `نسخة تلقائية قبل الموازنة البصرية للعائلة (${count} حرف، هدف ${targetSidebearing}u)`,
      ),
    );
  };

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="family-optical-balance-panel"
      className="bg-[#20242C] border border-line-default rounded-none overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-3 py-1.5 border-b border-line-default bg-surface-raised flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Scales weight="bold" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          <span className="text-xs font-bold text-ink-primary whitespace-nowrap">
            {tr('Family Optical Balance', 'موازنة الهوامش البصرية للعائلة')}
          </span>
          <span className="hidden md:inline text-[10.5px] text-ink-muted">
            ·{' '}
            {tr(
              'Non-destructive — saves an automatic restore point before applying',
              'غير إتلافي — ينشئ نقطة استعادة تلقائية قبل التطبيق',
            )}
          </span>
        </div>

        <button
          type="button"
          data-testid="optical-balance-close"
          aria-label={tr('Close optical balance panel', 'إغلاق لوحة الموازنة البصرية')}
          onClick={onClose}
          className="studio-btn w-6 h-6 inline-flex items-center justify-center rounded-none cursor-pointer"
        >
          <X weight="bold" className="w-3 h-3" />
        </button>
      </div>

      {/* Controls Strip */}
      <div className="px-3 py-2 border-b border-[#323741] bg-surface-panel flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Scope Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] text-ink-muted whitespace-nowrap">
              {tr('Scope', 'النطاق')}
            </span>
            <div className="studio-segmented h-6">
              {(
                [
                  { id: 'arabic_isolated', label: tr('Isolated / Right', 'المنفصلة واليمين') },
                  { id: 'filtered', label: tr('Filtered Rows', 'النتائج المصفّاة') },
                  { id: 'all_outlined', label: tr('Outlined Only', 'المرسومة فقط') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`optical-balance-scope-${opt.id}`}
                  onClick={() => setScope(opt.id)}
                  className={`h-full px-2 text-[10.5px] cursor-pointer whitespace-nowrap transition-colors ${
                    scope === opt.id
                      ? 'bg-surface-hover text-ink-primary font-semibold'
                      : 'text-ink-muted hover:bg-surface-elevated hover:text-ink-primary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Target Optical Sidebearing */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="optical-balance-target-input"
              className="text-[10.5px] text-ink-muted whitespace-nowrap"
            >
              {tr('Target Sidebearing', 'الهامش المستهدف')}
            </label>
            <div dir="ltr" className="flex items-center gap-1.5">
              <div className="studio-segmented h-6">
                {[45, 60, 80].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`optical-balance-preset-${preset}`}
                    onClick={() => setTargetSidebearing(preset)}
                    className={`h-full px-1.5 text-[10.5px] font-mono tabular-nums cursor-pointer transition-colors ${
                      targetSidebearing === preset
                        ? 'bg-accent-primary/20 text-accent-primary font-bold'
                        : 'text-ink-muted hover:bg-surface-elevated hover:text-ink-primary'
                    }`}
                  >
                    {preset}u
                  </button>
                ))}
              </div>
              <StudioNumberInput
                id="optical-balance-target-input"
                size="xs"
                unit="u"
                min={15}
                max={220}
                step={5}
                data-testid="optical-balance-target-input"
                value={String(targetSidebearing)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 15 && v <= 220) {
                    setTargetSidebearing(Math.round(v));
                  }
                }}
                className="w-[74px]"
              />
            </div>
          </div>

          {/* Respect Links Toggle */}
          <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer select-none whitespace-nowrap">
            <StudioCheckbox
              data-testid="optical-balance-respect-links"
              checked={respectMetricLinks}
              onChange={(e) => setRespectMetricLinks(e.target.checked)}
            />
            <span>{tr('Preserve linked sides', 'حماية الهوامش المرتبطة')}</span>
          </label>
        </div>

        {/* Apply CTA */}
        <button
          type="button"
          data-testid="optical-balance-apply"
          disabled={plan.proposals.length === 0}
          onClick={handleApply}
          className="studio-btn-primary h-6 inline-flex items-center gap-1.5 px-2.5 text-[11px] rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
        >
          <ShieldCheck weight="fill" className="w-3.5 h-3.5" />
          <span>
            {tr('Apply Optical Balance', 'تطبيق الموازنة البصرية')} ({plan.proposals.length})
          </span>
        </button>
      </div>

      {/* Live Preview Table */}
      <div className="bg-surface-well">
        <div className="px-3.5 py-1.5 border-b border-surface-hover flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>
            {tr('Affected glyphs:', 'المحارف المتأثرة:')}{' '}
            <span dir="ltr" className="font-mono tabular-nums text-ink-primary font-semibold">
              {plan.proposals.length}
            </span>
            {' · '}
            {tr('Evaluated:', 'المفحوصة:')}{' '}
            <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
              {plan.evaluatedCount}
            </span>
            {plan.skippedMarksCount > 0 && (
              <>
                {' · '}
                {tr('Marks protected:', 'حركات محمية:')}{' '}
                <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                  {plan.skippedMarksCount}
                </span>
              </>
            )}
          </span>
          {plan.usedEstimatedFallback && (
            <span className="text-[10.5px] text-ink-subtle">
              {tr(
                'Connecting Arabic seams stay untouched; undrawn slots harmonize directly to target',
                'وصلات الحروف العربية تبقى ثابتة؛ الخانات الفارغة تُضبط مباشرة على الهدف',
              )}
            </span>
          )}
        </div>

        {plan.proposals.length === 0 ? (
          <div className="px-4 py-4 text-center text-xs text-ink-muted">
            {tr(
              `All ${plan.evaluatedCount} evaluated glyphs already match the ${targetSidebearing}u optical target.`,
              `جميع المحارف المفحوصة (${plan.evaluatedCount}) مطابقة بالفعل للهدف البصري ${targetSidebearing}u.`,
            )}
          </div>
        ) : (
          <div
            data-testid="optical-balance-preview-list"
            className="max-h-[196px] overflow-y-auto divide-y divide-[#232730]"
          >
            {plan.proposals.slice(0, 60).map((row: OpticalBalanceGlyphProposal) => (
              <button
                key={row.glyphId}
                type="button"
                data-testid={`optical-balance-row-${row.productionName}`}
                onClick={() => onSelectGlyph(row.glyphId)}
                className="w-full px-3 py-1 flex items-center justify-between gap-3 text-xs hover:bg-surface-panel transition-colors text-start cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    dir="rtl"
                    className="font-arabic-specimen text-base text-ink-primary w-7 text-center shrink-0"
                  >
                    {row.referenceDisplay}
                  </span>
                  <span dir="ltr" className="font-mono text-[11px] text-ink-primary truncate">
                    {row.productionName}
                  </span>
                </div>

                <div
                  dir="ltr"
                  className="flex items-center gap-4 font-mono tabular-nums text-[11px] shrink-0"
                >
                  <span className="text-ink-muted">
                    LSB{' '}
                    <span className="text-ink-subtle">{row.beforeLsb}</span>
                    <span className="mx-1 text-line-strong">→</span>
                    <span
                      className={
                        row.afterLsb !== row.beforeLsb
                          ? 'text-status-info font-semibold'
                          : 'text-ink-muted'
                      }
                    >
                      {row.afterLsb}
                    </span>
                  </span>

                  <span className="text-ink-muted">
                    RSB{' '}
                    <span className="text-ink-subtle">{row.beforeRsb}</span>
                    <span className="mx-1 text-line-strong">→</span>
                    <span
                      className={
                        row.afterRsb !== row.beforeRsb
                          ? 'text-accent-primary font-semibold'
                          : 'text-ink-muted'
                      }
                    >
                      {row.afterRsb}
                    </span>
                  </span>

                  <span className="hidden sm:inline text-ink-muted">
                    AW{' '}
                    <span className="text-ink-subtle">{row.beforeAw}</span>
                    <span className="mx-1 text-line-strong">→</span>
                    <span className="text-ink-primary font-semibold">{row.afterAw}</span>
                  </span>
                </div>
              </button>
            ))}
            {plan.proposals.length > 60 && (
              <div className="px-3.5 py-1.5 text-center text-[11px] text-ink-muted">
                {tr(
                  `+${plan.proposals.length - 60} more glyphs included when applied`,
                  `+${plan.proposals.length - 60} محرف إضافي سيتم تضمينها عند التطبيق`,
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
