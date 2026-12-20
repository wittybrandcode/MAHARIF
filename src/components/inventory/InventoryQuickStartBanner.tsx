import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CaretDown,
  CaretRight,
  Funnel,
  MagicWand,
  Sparkle,
  Translate,
  Wrench,
} from '@phosphor-icons/react';
import {
  computeArabicRootProgress,
  type GenerateArabicSiblingsOptions,
  type GenerateArabicSiblingsResult,
} from '../../domain/arabicRootBuilder';
import type { SmartDotStyle } from '../../domain/arabicSmartTools';
import type { BatchAutoFixReport } from '../../domain/batchAutoFix';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

const STORAGE_KEY = 'maharif-inventory-quickstart-collapsed';

interface InventoryQuickStartBannerProps {
  project: FontProject;
  rootsOnlyFilter: boolean;
  onToggleRootsOnlyFilter: () => void;
  onOpenWorkspace: (glyphId: string) => void;
  onGenerateArabicSiblings?: (
    options?: GenerateArabicSiblingsOptions,
  ) => GenerateArabicSiblingsResult | null;
  onBatchAutoFix?: () => BatchAutoFixReport | null;
  onOpenMergeLatinModal?: () => void;
}

export function InventoryQuickStartBanner({
  project,
  rootsOnlyFilter,
  onToggleRootsOnlyFilter,
  onOpenWorkspace,
  onGenerateArabicSiblings,
  onBatchAutoFix,
  onOpenMergeLatinModal,
}: InventoryQuickStartBannerProps) {
  const { locale, tr } = useUiLocale();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [dotStyle, setDotStyle] = useState<SmartDotStyle>('diamond');

  const rootProgress = useMemo(() => computeArabicRootProgress(project), [project]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  return (
    <div
      data-testid="inventory-quickstart-banner"
      className="bg-[#151920] border-b border-white/[0.06] px-4 py-2 shrink-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="quickstart-collapse-toggle"
            onClick={toggleCollapsed}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-primary hover:text-white cursor-pointer"
          >
            {collapsed ? (
              <CaretRight
                weight="fill"
                className={`w-3 h-3 text-ink-muted ${locale === 'ar' ? 'rotate-180' : ''}`}
              />
            ) : (
              <CaretDown weight="fill" className="w-3 h-3 text-ink-muted" />
            )}
            <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-soft" />
            <span>{tr('18-Root Arabic Quick-Start', 'دليل البداية السريعة (18 جذراً عربياً)')}</span>
          </button>

          <div className="flex items-center gap-2" dir="ltr">
            <div className="w-24 h-1.5 rounded-none bg-surface-canvas border border-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-none bg-accent-primary transition-all"
                style={{ width: `${rootProgress.percent}%` }}
              />
            </div>
            <span className="font-mono text-[10.5px] text-ink-secondary tabular-nums">
              {rootProgress.drawnRootSlots}/{rootProgress.totalRootSlots} ({rootProgress.percent}%)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="quickstart-filter-18-roots"
            aria-pressed={rootsOnlyFilter}
            onClick={onToggleRootsOnlyFilter}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-none inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              rootsOnlyFilter
                ? 'bg-accent-primary/[0.12] border border-accent-primary/40 text-accent-soft font-semibold'
                : 'studio-btn'
            }`}
          >
            <Funnel weight={rootsOnlyFilter ? 'fill' : 'regular'} className="w-3 h-3" />
            <span>{tr('18 Roots Only', 'الجذور الـ 18 فقط')}</span>
          </button>

          {rootProgress.nextUndrawnRootGlyph && (
            <button
              type="button"
              data-testid="quickstart-next-root"
              onClick={() => onOpenWorkspace(rootProgress.nextUndrawnRootGlyph!.id)}
              className="studio-btn px-2.5 py-1 text-[11px] font-medium rounded-none inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>
                {tr('Next Root:', 'الجذر التالي:')}{' '}
                <span className="font-arabic-specimen text-xs text-accent-soft">
                  {rootProgress.nextUndrawnRootGlyph.referenceDisplay}
                </span>
              </span>
              <ArrowRight
                weight="bold"
                className={`w-3 h-3 text-ink-secondary ${locale === 'ar' ? 'rotate-180' : ''}`}
              />
            </button>
          )}

          {onGenerateArabicSiblings && (
            <div className="inline-flex items-stretch">
              <select
                data-testid="quickstart-dot-style-select"
                aria-label={tr('Smart Dot shape', 'شكل النقاط الذكية')}
                value={dotStyle}
                onChange={(e) => setDotStyle(e.target.value as SmartDotStyle)}
                title={tr('Smart Dot shape for generated siblings', 'شكل النقاط الذكية للحروف الشقيقة المولّدة')}
                className="bg-surface-input border border-white/[0.09] border-e-0 px-2 py-1 text-[10.5px] text-ink-secondary focus:border-accent-primary focus:outline-none rounded-none cursor-pointer"
              >
                <option value="diamond">{tr('◆ Diamond', '◆ معيّن')}</option>
                <option value="square">{tr('■ Square', '■ مربع')}</option>
                <option value="round">{tr('● Round', '● دائري')}</option>
                <option value="calligraphic">{tr('❖ Qalam', '❖ خطي')}</option>
              </select>
              <button
                type="button"
                data-testid="quickstart-generate-siblings"
                onClick={() =>
                  onGenerateArabicSiblings({
                    overwriteEmptyOnly: true,
                    attachSmartDots: true,
                    dotStyle,
                  })
                }
                className={`px-2.5 py-1 text-[11px] font-medium rounded-none inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  rootProgress.siblingsReadyToGenerateCount > 0
                    ? 'bg-accent-primary/[0.14] border border-accent-primary/45 text-accent-bright hover:bg-accent-primary/[0.20] font-semibold'
                    : 'studio-btn'
                }`}
              >
                <MagicWand weight="regular" className="w-3.5 h-3.5 text-accent-soft" />
                <span>
                  {rootProgress.siblingsReadyToGenerateCount > 0
                    ? tr(
                        `Generate Siblings (+${rootProgress.siblingsReadyToGenerateCount})`,
                        `توليد الشقيقات (+${rootProgress.siblingsReadyToGenerateCount})`,
                      )
                    : tr('Generate Siblings', 'توليد الحروف الشقيقة')}
                </span>
              </button>
            </div>
          )}

          {onBatchAutoFix && (
            <button
              type="button"
              data-testid="quickstart-preflight-autofix"
              onClick={() => onBatchAutoFix()}
              title={tr(
                'Auto-fix winding, open contours, mark zero-advance, bearings, and missing Arabic anchors',
                'إصلاح تلقائي للاتجاهات والمسارات المفتوحة والمقاييس والمرتكزات الناقصة',
              )}
              className="studio-btn px-2.5 py-1 text-[11px] font-medium rounded-none inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Wrench weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
              <span>{tr('Pre-Flight Fix', 'إصلاح شامل')}</span>
            </button>
          )}

          {onOpenMergeLatinModal && (
            <button
              type="button"
              data-testid="quickstart-merge-latin"
              onClick={onOpenMergeLatinModal}
              title={tr(
                'Merge 0–9, A–Z, a–z and punctuation from any OTF/TTF/WOFF2 font into this Arabic project',
                'دمج الأرقام والحروف اللاتينية من أي خط OTF/TTF/WOFF2 داخل مشروعك العربي مع مطابقة الارتفاع',
              )}
              className="studio-btn px-2.5 py-1 text-[11px] font-medium rounded-none inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Translate weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
              <span>{tr('Merge Latin 0–9', 'دمج لاتيني 0–9')}</span>
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="mt-2 pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-muted">
          <span>
            {tr(
              'Draw the 18 core Arabic skeletons (ا ب ح د ر س ص ط ع ف ق ك ل م ن ه و ي), then click Generate Siblings to auto-link dotted letters & Hamza forms.',
              'ارسم الجذور الـ 18 الأساسية (ا ب ح د ر س ص ط ع ف ق ك ل م ن ه و ي)، ثم اضغط «توليد الشقيقات» لربط الحروف المنقوطة والهمزات تلقائياً كمكونات حية.',
            )}
          </span>
          <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
            {tr(
              `${rootProgress.completedRootLetters}/${rootProgress.totalRootLetters} full root letters`,
              `${rootProgress.completedRootLetters}/${rootProgress.totalRootLetters} جذر مكتمل بجميع أشكاله`,
            )}
          </span>
        </div>
      )}
    </div>
  );
}
