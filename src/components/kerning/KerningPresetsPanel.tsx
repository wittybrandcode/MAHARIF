import { useMemo, useState } from 'react';
import { Check, Lightning } from '@phosphor-icons/react';
import {
  applyKerningPresetPack,
  KERNING_PRESET_PACKS,
  resolveKerningPresetPack,
  type KerningPresetPackId,
} from '../../domain/kerningPresets';
import type { FontProject, KerningPair } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

interface KerningPresetsPanelProps {
  project: FontProject;
  pairs: KerningPair[];
  activeRightName: string;
  activeLeftName: string;
  onPreviewPair: (rightName: string, leftName: string, contextWord: string) => void;
  onApplyPairs: (
    nextPairs: KerningPair[],
    summary: { labelEn: string; labelAr: string; added: number; updated: number },
  ) => void;
}

export function KerningPresetsPanel({
  project,
  pairs,
  activeRightName,
  activeLeftName,
  onPreviewPair,
  onApplyPairs,
}: KerningPresetsPanelProps) {
  const { locale, tr } = useUiLocale();
  const isArabic = locale === 'ar';
  const [activePackId, setActivePackId] = useState<KerningPresetPackId>('non_connecting');

  const resolvedPack = useMemo(
    () => resolveKerningPresetPack(project, activePackId),
    [activePackId, project],
  );

  const handleApplyPack = (overwriteExisting: boolean) => {
    const res = applyKerningPresetPack(pairs, resolvedPack, { overwriteExisting });
    if (res.addedCount === 0 && res.updatedCount === 0) return;
    onApplyPairs(res.nextPairs, {
      labelEn: `${resolvedPack.pack.titleEn}`,
      labelAr: `${resolvedPack.pack.titleAr}`,
      added: res.addedCount,
      updated: res.updatedCount,
    });
  };

  return (
    <div
      data-testid="kern-presets-panel"
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {/* Pack Selector */}
      <div className="p-3 border-b border-white/[0.07] space-y-2 shrink-0 bg-surface-base">
        <div className="flex flex-col gap-1">
          {KERNING_PRESET_PACKS.map((pack) => {
            const active = pack.id === activePackId;
            return (
              <button
                key={pack.id}
                type="button"
                data-testid={`kern-preset-pack-${pack.id}`}
                onClick={() => setActivePackId(pack.id)}
                className={`w-full text-start px-2.5 py-2 rounded-none border transition-colors cursor-pointer ${
                  active
                    ? 'bg-surface-elevated border-accent-primary/60 text-ink-bright'
                    : 'bg-surface-input border-white/[0.06] text-ink-secondary hover:border-white/[0.14] hover:text-ink-primary'
                }`}
              >
                <div className="text-[11.5px] font-semibold">
                  {isArabic ? pack.titleAr : pack.titleEn}
                </div>
                <div className="text-[10.5px] text-ink-subtle leading-snug mt-0.5">
                  {isArabic ? pack.descriptionAr : pack.descriptionEn}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[10.5px] font-mono tabular-nums text-ink-muted">
            {resolvedPack.configuredCount}/{resolvedPack.items.length} {tr('set', 'مضبوط')}
          </span>
          <button
            type="button"
            data-testid="kern-apply-preset-pack"
            disabled={resolvedPack.missingCount === 0 && resolvedPack.items.length > 0}
            onClick={() => handleApplyPack(false)}
            className="studio-btn-primary px-2.5 py-1 text-[11px] rounded-none inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {resolvedPack.missingCount === 0 ? (
              <>
                <Check size={12} weight="bold" />
                <span>{tr('All Applied', 'مطبّق بالكامل')}</span>
              </>
            ) : (
              <>
                <Lightning size={12} weight="fill" />
                <span>
                  {tr(
                    `Apply Missing (${resolvedPack.missingCount})`,
                    `تطبيق الناقص (${resolvedPack.missingCount})`,
                  )}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Pair Items with Live BiDi Runs */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
        {resolvedPack.items.length === 0 ? (
          <div className="p-5 text-center text-[11.5px] text-ink-subtle">
            {tr(
              'None of the target glyphs in this pack exist in the current project.',
              'لا توجد المحارف المستهدفة في هذه المجموعة ضمن المشروع الحالي.',
            )}
          </div>
        ) : (
          resolvedPack.items.map((item) => {
            const isSelected =
              activeRightName === item.rightGlyph.productionName &&
              activeLeftName === item.leftGlyph.productionName;
            const isSet = item.currentValue !== null;
            return (
              <button
                key={`${item.rightGlyph.productionName}__${item.leftGlyph.productionName}`}
                type="button"
                data-testid={`kern-preset-pair-${item.rightGlyph.productionName}__${item.leftGlyph.productionName}`}
                onClick={() =>
                  onPreviewPair(
                    item.rightGlyph.productionName,
                    item.leftGlyph.productionName,
                    item.spec.contextWord,
                  )
                }
                className={`w-full px-3 py-2.5 text-start transition-colors cursor-pointer space-y-1 ${
                  isSelected
                    ? 'bg-accent-primary/[0.1] border-s-2 border-accent-primary'
                    : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      dir="rtl"
                      className="font-arabic-specimen text-base text-ink-bright shrink-0"
                    >
                      {item.spec.labelArabic}
                    </span>
                    <span dir="ltr" className="text-[10.5px] font-mono text-ink-secondary truncate">
                      {item.rightGlyph.productionName} / {item.leftGlyph.productionName}
                    </span>
                  </div>
                  <span
                    dir="ltr"
                    className={`text-[10.5px] font-mono tabular-nums shrink-0 ${
                      isSet ? 'text-accent-soft font-semibold' : 'text-ink-subtle'
                    }`}
                  >
                    {isSet
                      ? `${item.currentValue! > 0 ? `+${item.currentValue}` : item.currentValue}u`
                      : `~${item.spec.suggestedValue}u`}
                  </span>
                </div>

                {/* Live BiDi Run Breakdown */}
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[10px] text-ink-subtle truncate">
                    {isArabic ? item.spec.noteAr : item.spec.noteEn}
                  </span>
                  <div className="flex items-center gap-1 shrink-0" dir="ltr">
                    {item.bidiRuns.map((run, idx) => (
                      <span
                        key={`${run.start}-${idx}`}
                        title={`${run.script} · ${run.direction.toUpperCase()}`}
                        className={`px-1 py-0.5 rounded-none text-[9px] font-mono ${
                          run.direction === 'rtl'
                            ? 'bg-[#1D2B1F] text-accent-soft'
                            : 'bg-[#1B2433] text-[#93C5FD]'
                        }`}
                      >
                        {run.direction.toUpperCase()}:{run.text}
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
