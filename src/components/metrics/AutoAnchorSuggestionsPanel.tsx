import { useMemo, useState } from 'react';
import { Check, PenNib, Sparkle, X } from '@phosphor-icons/react';
import {
  buildAnchorSuggestionBatchUpdates,
  buildAnchorSuggestionPlan,
  type GlyphAnchorSuggestionItem,
} from '../../domain/anchorSuggestionEngine';
import type { Anchor, FontProject } from '../../domain/types';
import { localizeGlyphForm, useUiLocale } from '../../i18n/uiLocale';
import { StudioCheckbox } from '../ui/StudioCheckbox';

interface AutoAnchorSuggestionsPanelProps {
  project: FontProject;
  onApplySingle: (glyphId: string, anchors: Anchor[]) => void;
  onApplyBatch: (updates: Array<{ glyphId: string; anchors: Anchor[] }>) => void;
  onOpenWorkspace: (glyphId: string) => void;
  onClose: () => void;
}

export function AutoAnchorSuggestionsPanel({
  project,
  onApplySingle,
  onApplyBatch,
  onOpenWorkspace,
  onClose,
}: AutoAnchorSuggestionsPanelProps) {
  const { locale, tr } = useUiLocale();
  const [outlinedOnly, setOutlinedOnly] = useState(true);
  const [includeCursive, setIncludeCursive] = useState(false);

  const plan = useMemo(
    () => buildAnchorSuggestionPlan(project, { outlinedOnly, includeCursive }),
    [includeCursive, outlinedOnly, project],
  );

  const allSlotsPlan = useMemo(
    () => buildAnchorSuggestionPlan(project, { outlinedOnly: false, includeCursive }),
    [includeCursive, project],
  );

  const handleApplyAll = () => {
    const updates = buildAnchorSuggestionBatchUpdates(plan);
    if (updates.length === 0) return;
    onApplyBatch(updates);
  };

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="auto-anchor-suggestions-panel"
      className="bg-surface-panel border border-line-default rounded-none overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-3 py-1.5 border-b border-line-default bg-surface-raised flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-primary shrink-0" />
          <span className="text-xs font-bold text-ink-primary whitespace-nowrap">
            {tr('Auto-Suggest Anchor Positions', 'اقتراح مواضع الارتكاز التلقائي')}
          </span>
          <span className="hidden md:inline text-[10.5px] text-ink-muted">
            ·{' '}
            {tr(
              'Preserves existing anchors — proposes only missing GPOS mark, mkmk & curs coordinates',
              'يحافظ على المرتكزات الحالية — يقترح فقط مرتكزات التشكيل والوصل الناقصة بدقة',
            )}
          </span>
        </div>

        <button
          type="button"
          data-testid="anchor-suggest-close"
          aria-label={tr('Close auto-anchor suggestions panel', 'إغلاق لوحة اقتراح المرتكزات')}
          onClick={onClose}
          className="studio-btn w-6 h-6 inline-flex items-center justify-center rounded-none cursor-pointer"
        >
          <X weight="bold" className="w-3 h-3" />
        </button>
      </div>

      {/* Controls Strip */}
      <div className="px-3 py-2 border-b border-white/[0.07] bg-surface-panel flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Scope Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] text-ink-muted whitespace-nowrap">
              {tr('Scope', 'النطاق')}
            </span>
            <div className="studio-segmented h-6">
              <button
                type="button"
                data-testid="anchor-suggest-scope-outlined"
                onClick={() => setOutlinedOnly(true)}
                className={`h-full px-2 text-[10.5px] cursor-pointer whitespace-nowrap transition-colors ${
                  outlinedOnly
                    ? 'bg-surface-hover text-ink-primary font-semibold'
                    : 'text-ink-muted hover:bg-surface-elevated hover:text-ink-primary'
                }`}
              >
                {tr('Outlined Only', 'المرسومة فقط')} ({plan.outlinedMissingCount})
              </button>
              <button
                type="button"
                data-testid="anchor-suggest-scope-all"
                onClick={() => setOutlinedOnly(false)}
                className={`h-full px-2 text-[10.5px] cursor-pointer whitespace-nowrap transition-colors ${
                  !outlinedOnly
                    ? 'bg-surface-hover text-ink-primary font-semibold'
                    : 'text-ink-muted hover:bg-surface-elevated hover:text-ink-primary'
                }`}
              >
                {tr('All Missing', 'جميع الناقصة')} ({allSlotsPlan.totalGlyphsMissing})
              </button>
            </div>
          </div>

          {/* Cursive Join Anchors Toggle */}
          <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer select-none whitespace-nowrap">
            <StudioCheckbox
              data-testid="anchor-suggest-toggle-cursive"
              checked={includeCursive}
              onChange={(e) => setIncludeCursive(e.target.checked)}
            />
            <span>
              {tr('Include cursive entry/exit (curs)', 'تضمين مرتكزات الوصل (entry/exit)')}
            </span>
          </label>
        </div>

        {/* Apply All CTA */}
        <button
          type="button"
          data-testid="anchor-suggest-apply-all"
          disabled={plan.items.length === 0}
          onClick={handleApplyAll}
          className="studio-btn-primary h-6 inline-flex items-center gap-1.5 px-2.5 text-[11px] rounded-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
        >
          <Sparkle weight="fill" className="w-3.5 h-3.5" />
          <span>
            {tr('Apply All Suggestions', 'تطبيق جميع الاقتراحات')} ({plan.items.length})
          </span>
        </button>
      </div>

      {/* Live Preview Table */}
      <div className="bg-surface-well">
        <div className="px-3.5 py-1.5 border-b border-surface-hover flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>
            {tr('Glyphs ready:', 'الحروف المقترحة:')}{' '}
            <span dir="ltr" className="font-mono tabular-nums text-ink-primary font-semibold">
              {plan.items.length}
            </span>
            {' · '}
            {tr('Anchors to add:', 'المرتكزات الجديدة:')}{' '}
            <span dir="ltr" className="font-mono tabular-nums text-accent-primary font-semibold">
              +{plan.totalAnchorsToAdd}
            </span>
          </span>
          <span className="text-[10.5px] text-ink-subtle">
            {tr(
              '1-step Undo supported (Ctrl+Z)',
              'يدعم التراجع بخطوة واحدة (Ctrl+Z)',
            )}
          </span>
        </div>

        {plan.items.length === 0 ? (
          <div className="px-4 py-4 text-center text-xs text-ink-muted">
            {outlinedOnly && allSlotsPlan.totalGlyphsMissing > 0
              ? tr(
                  `All outlined glyphs already have their recommended anchors. Switch to "All Missing" to include ${allSlotsPlan.totalGlyphsMissing} undrawn slots.`,
                  `جميع الحروف المرسومة تمتلك مرتكزاتها الموصى بها. يمكنك التبديل إلى «جميع الناقصة» لتغطية ${allSlotsPlan.totalGlyphsMissing} خانة غير مرسومة.`,
                )
              : tr(
                  'All glyphs in this scope already have their recommended GPOS anchors placed.',
                  'جميع الحروف ضمن هذا النطاق تمتلك بالفعل مرتكزات التشكيل الموصى بها.',
                )}
          </div>
        ) : (
          <div
            data-testid="anchor-suggest-preview-list"
            className="max-h-[212px] overflow-y-auto divide-y divide-white/[0.05]"
          >
            {plan.items.slice(0, 80).map((item: GlyphAnchorSuggestionItem) => (
              <div
                key={item.glyphId}
                data-testid={`anchor-suggest-row-${item.productionName}`}
                className="px-3 py-1.5 flex items-center justify-between gap-3 text-xs hover:bg-surface-panel transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    dir="rtl"
                    className="font-arabic-specimen text-base text-ink-primary w-7 text-center shrink-0"
                  >
                    {item.referenceDisplay}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span dir="ltr" className="font-mono text-[11px] text-ink-bright truncate">
                        {item.productionName}
                      </span>
                      <span className="text-[10px] text-ink-subtle whitespace-nowrap">
                        · {localizeGlyphForm(item.form, locale)}
                      </span>
                    </div>
                    <div className="text-[10px] text-ink-muted truncate">
                      {locale === 'ar' ? item.reasonAr : item.reasonEn}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div
                    dir="ltr"
                    className="hidden sm:flex flex-wrap items-center justify-end gap-x-2.5 gap-y-0.5 font-mono tabular-nums text-[10.5px]"
                  >
                    {item.newAnchors.map((anc) => (
                      <span key={anc.id} className="inline-flex items-center gap-1">
                        <span
                          className={`w-1.5 h-1.5 rounded-none shrink-0 ${
                            anc.anchorClass === 'entry' || anc.anchorClass === 'exit'
                              ? 'bg-status-info'
                              : 'bg-accent-primary'
                          }`}
                        />
                        <span className="text-ink-primary">{anc.name}</span>
                        <span className="text-ink-subtle">
                          ({anc.x},{anc.y})
                        </span>
                      </span>
                    ))}
                  </div>

                  <button
                    type="button"
                    data-testid={`anchor-suggest-apply-${item.productionName}`}
                    onClick={() => onApplySingle(item.glyphId, item.mergedAnchors)}
                    className="studio-btn inline-flex items-center gap-1 h-6 px-2 text-[10.5px] text-accent-primary hover:text-ink-bright rounded-none cursor-pointer whitespace-nowrap"
                  >
                    <Check weight="bold" className="w-3 h-3" />
                    <span>{tr('Apply', 'تطبيق')}</span>
                  </button>

                  <button
                    type="button"
                    aria-label={tr(
                      `Open ${item.productionName} in Workspace`,
                      `فتح ${item.productionName} في مساحة الرسم`,
                    )}
                    onClick={() => onOpenWorkspace(item.glyphId)}
                    className="studio-btn w-6 h-6 inline-flex items-center justify-center text-ink-secondary hover:text-ink-bright rounded-none cursor-pointer"
                  >
                    <PenNib weight="bold" className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
            {plan.items.length > 80 && (
              <div className="px-3.5 py-1.5 text-center text-[11px] text-ink-muted">
                {tr(
                  `+${plan.items.length - 80} more glyphs included when applying all`,
                  `+${plan.items.length - 80} محرف إضافي سيتم تضمينها عند التطبيق الشامل`,
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
