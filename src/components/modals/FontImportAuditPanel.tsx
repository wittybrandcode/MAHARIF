import { forwardRef, useMemo, useState } from 'react';
import { CaretDown, CaretLeft, CaretRight, CheckCircle, Info, Warning } from '@phosphor-icons/react';
import type {
  CoverageTemplateAuditSummary,
  FontBinaryInspection,
  MissingStudioSlotReason,
  SkippedGlyphCategory,
} from '../../domain/fontBinaryImporter';
import { useUiLocale } from '../../i18n/uiLocale';

export type ImportAuditTab = 'missing' | 'skipped';

interface FontImportAuditPanelProps {
  inspection: FontBinaryInspection;
  templateAudit: CoverageTemplateAuditSummary;
  activeTab: ImportAuditTab;
  expanded: boolean;
  highlighted?: boolean;
  forceOpenSlotName?: string | null;
  onSelectTab: (tab: ImportAuditTab) => void;
  onToggleExpanded: () => void;
}

const MISSING_REASON_ORDER: MissingStudioSlotReason[] = [
  'empty_outline',
  'no_ligature_rule',
  'no_gsub_positional',
  'no_salt_alternate',
  'not_in_font',
];

export const FontImportAuditPanel = forwardRef<HTMLElement, FontImportAuditPanelProps>(
  function FontImportAuditPanel(
    {
      inspection,
      templateAudit,
      activeTab,
      expanded,
      highlighted = false,
      forceOpenSlotName = null,
      onSelectTab,
      onToggleExpanded,
    },
    ref,
  ) {
    const { locale, tr } = useUiLocale();
    const isRtl = locale === 'ar';
    const [selectedMissingReason, setSelectedMissingReason] = useState<
      MissingStudioSlotReason | 'all'
    >('all');
    const [expandedMissingSlot, setExpandedMissingSlot] = useState<string | null>(() =>
      templateAudit.missingSlots.length === 1 ? templateAudit.missingSlots[0].productionName : null,
    );
    const [expandedSkippedCategory, setExpandedSkippedCategory] =
      useState<SkippedGlyphCategory | null>(null);

    const missingReasonMeta = (
      reason: MissingStudioSlotReason,
    ): { label: string; detail: string; actionHint: string; severity: 'warn' | 'muted' } => {
      switch (reason) {
        case 'empty_outline':
          return {
            label: tr('Empty outline (0 contours)', 'مسار فارغ (0 كنتور)'),
            detail: tr(
              'Matched a glyph in the source font, but its outline contains zero vector contours.',
              'طابق محرفاً في الملف الأصلي لكن مساره فارغ بدون أي كنتور متجه (0 كنتور).',
            ),
            actionHint: tr(
              'You can draw or import an SVG outline for this slot in the Glyph Workspace after creating the project.',
              'يمكنك رسم هذا المحرف أو استيراد مسار SVG له داخل مساحة الرسم بعد إنشاء المشروع.',
            ),
            severity: 'warn',
          };
        case 'no_ligature_rule':
          return {
            label: tr('No ligature rule', 'لا توجد قاعدة تركيب'),
            detail: tr(
              'No OpenType rlig/liga lookup, Presentation Form, or shaped Lam-Alef glyph was found in this font.',
              'لم يُعثر في الخط على قاعدة rlig/liga أو شكل مستقل أو تركيب مشكّل لهذه الربطة.',
            ),
            actionHint: tr(
              'Draw this Lam-Alef ligature in the Glyph Workspace so mandatory Arabic shaping renders cleanly.',
              'ارسم ربطة اللام ألف هذه داخل مساحة الرسم لضمان ظهور الربط العربي الإلزامي بشكل سليم.',
            ),
            severity: 'warn',
          };
        case 'no_gsub_positional':
          return {
            label: tr('No positional form', 'لا يوجد شكل متصل'),
            detail: tr(
              'No GSUB init/medi/fina rule, Presentation Form, or matching glyph name was found for this positional slot.',
              'لا توجد قاعدة GSUB (init/medi/fina) أو محرف مطابق في الملف الأصلي لهذا الشكل المتصل.',
            ),
            actionHint: tr(
              'This slot will stay empty and ready for drawing in the Glyph Workspace.',
              'ستبقى هذه الخانة فارغة وجاهزة للرسم داخل مساحة الرسم بعد إنشاء المشروع.',
            ),
            severity: 'warn',
          };
        case 'no_salt_alternate':
          return {
            label: tr('No salt alternate', 'بديل salt غير متوفر'),
            detail: tr(
              'The source font does not define an OpenType salt stylistic alternate for this specific letter form.',
              'الخط الأصلي لا يحتوي على بديل أسلوبي (salt) مخصص لهذا الشكل تحديداً في جدول GSUB.',
            ),
            actionHint: tr(
              'Leave it empty to draw later, or switch Target Inventory to "Arabic Extended" if you do not need optional stylistic alternate slots.',
              'يمكنك رسمه لاحقاً داخل مساحة الرسم، أو تبديل «نطاق المحارف» إلى «العربية الموسعة» إن لم تكن بحاجة لخانات البدائل الأسلوبية الاختيارية.',
            ),
            severity: 'muted',
          };
        case 'not_in_font':
          return {
            label: tr('Not in font cmap', 'غير موجود في الخط'),
            detail: tr(
              'This Unicode character is not present in the source font character map (cmap).',
              'رمز اليونيكود لهذا المحرف غير موجود في جدول المحارف (cmap) بالملف الأصلي.',
            ),
            actionHint: tr(
              'The slot will be created empty so you can draw or import it later.',
              'سيتم إنشاء الخانة فارغة حتى تتمكن من رسمها أو استيرادها لاحقاً.',
            ),
            severity: 'muted',
          };
      }
    };

    const skippedCategoryMeta = (
      category: SkippedGlyphCategory,
    ): { title: string; reason: string } => {
      switch (category) {
        case 'arabic_extended':
          return {
            title: tr(
              'Extended Arabic (Persian / Urdu / Kurdish / Quranic)',
              'عربية ممتدة (فارسية / أردية / كردية / رموز إضافية)',
            ),
            reason: tr(
              'Arabic-script characters outside the core Arabic editorial studio inventory.',
              'حروف ورموز من النص العربي (مثل پ، چ، ژ، گ أو أرقام فارسية) خارج نطاق القالب العربي القياسي.',
            ),
          };
        case 'arabic_alternates':
          return {
            title: tr(
              'Extra Contextual & Swash Variants (calt / swsh / cswh)',
              'بدائل سياقية وزخرفية إضافية (calt / swsh / cswh)',
            ),
            reason: tr(
              'Contextual (calt/cswh) or unlinked variants outside the automatically imported aalt, salt, swsh, jalt, titl, ornm, rand, ss01–ss20, and cv01–cv99 alternates.',
              'بدائل سياقية أو غير مرتبطة خارج بدائل aalt و salt و swsh و jalt و titl و ornm و rand و ss01–ss20 و cv01–cv99 المستوردة تلقائياً.',
            ),
          };
        case 'arabic_ligatures':
          return {
            title: tr(
              'Optional Arabic Ligatures & Wordmarks',
              'ربطات وتراكيب عربية اختيارية',
            ),
            reason: tr(
              'Multi-letter or word ligatures (e.g. Allah, Lillah, custom pairs) outside the 8 mandatory Lam-Alef slots.',
              'ربطات ثنائية/ثلاثية أو لفظية (مثل «الله» و«لله») خارج ربطات اللام ألف الثمانية الإلزامية.',
            ),
          };
        case 'latin_and_symbols':
          return {
            title: tr(
              'Extended Latin, Accents & Extra Symbols',
              'لاتيني ممتد ورموز وعملات إضافية',
            ),
            reason: tr(
              'Accented Latin letters, non-Arabic scripts, math/currency symbols, and punctuation outside basic ASCII.',
              'حروف لاتينية بعلامات نطق ورموز وعملات وترقيم إضافي خارج المجموعة اللاتينية الأساسية المستوردة.',
            ),
          };
        case 'helper_or_empty':
          return {
            title: tr(
              'Helper Components, Controls & Zero-Contour Glyphs',
              'محارف مساعدة أو تحكمية أو بلا مسار',
            ),
            reason: tr(
              'Invisible format controls (ZWNJ/ZWJ), ccmp sub-components (isolated dots), or empty placeholder glyphs.',
              'محارف تحكم غير مرئية (ZWNJ/ZWJ) أو أجزاء تفكيك داخلية (نقاط مفردة) أو خانات فارغة بلا رسم.',
            ),
          };
        case 'other_unmapped':
          return {
            title: tr('Other Source Glyphs', 'محارف إضافية أخرى'),
            reason: tr(
              'Unclassified source glyphs outside the studio master inventory.',
              'محارف إضافية في الملف الأصلي لا تطابق خانات القالب الحالي.',
            ),
          };
      }
    };

    const activeMissingReasons = useMemo(
      () => MISSING_REASON_ORDER.filter((r) => templateAudit.reasonCounts[r] > 0),
      [templateAudit.reasonCounts],
    );

    const effectiveMissingReason =
      selectedMissingReason !== 'all' && templateAudit.reasonCounts[selectedMissingReason] === 0
        ? 'all'
        : selectedMissingReason;

    const filteredMissingSlots = useMemo(() => {
      if (effectiveMissingReason === 'all') return templateAudit.missingSlots;
      return templateAudit.missingSlots.filter((slot) => slot.reason === effectiveMissingReason);
    }, [templateAudit.missingSlots, effectiveMissingReason]);

    const skippedGroups = inspection.importAudit.skippedSourceCategories;
    const totalSkipped = inspection.unmappedSourceGlyphsCount;

    const handleTabClick = (tab: ImportAuditTab) => {
      onSelectTab(tab);
      if (!expanded) {
        onToggleExpanded();
      }
    };

    return (
      <section
        ref={ref}
        aria-label={tr('Import Coverage Audit', 'تقرير التغطية والمحارف غير المستوردة')}
        data-testid="font-import-audit-panel"
        className={`bg-surface-raised border rounded-none transition-colors duration-300 ${
          highlighted ? 'border-accent-primary' : 'border-line-default'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-line-default bg-surface-panel">
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            data-testid="font-import-audit-toggle"
            className="inline-flex items-center gap-2 text-xs font-medium text-ink-primary hover:text-ink-bright transition-colors cursor-pointer"
          >
            {expanded ? (
              <CaretDown weight="bold" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
            ) : isRtl ? (
              <CaretLeft weight="bold" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
            ) : (
              <CaretRight weight="bold" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
            )}
            <span>{tr('Unimported Glyphs & Reasons', 'المحارف غير المستوردة والأسباب')}</span>
          </button>

          <div
            role="tablist"
            aria-label={tr('Import audit views', 'تبويبات تقرير الاستيراد')}
            className="inline-flex items-center p-0.5 bg-surface-base border border-line-default rounded-none gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={expanded && activeTab === 'missing'}
              data-testid="font-import-audit-tab-missing"
              onClick={() => handleTabClick('missing')}
              className={`px-2.5 py-1 text-[11px] rounded-none transition-colors cursor-pointer inline-flex items-center gap-1.5 tabular-nums ${
                expanded && activeTab === 'missing'
                  ? 'studio-btn-active'
                  : 'studio-btn text-ink-secondary'
              }`}
            >
              <span>{tr('Missing from Template', 'متبقي من القالب')}</span>
              <span
                className={`font-mono font-semibold ${
                  templateAudit.remainingTemplateCount > 0
                    ? 'text-status-warn-soft'
                    : 'text-accent-primary'
                }`}
              >
                {templateAudit.remainingTemplateCount}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={expanded && activeTab === 'skipped'}
              data-testid="font-import-audit-tab-skipped"
              onClick={() => handleTabClick('skipped')}
              className={`px-2.5 py-1 text-[11px] rounded-none transition-colors cursor-pointer inline-flex items-center gap-1.5 tabular-nums ${
                expanded && activeTab === 'skipped'
                  ? 'studio-btn-active'
                  : 'studio-btn text-ink-secondary'
              }`}
            >
              <span>{tr('Outside Template', 'خارج القالب')}</span>
              <span className="font-mono font-semibold text-ink-primary">{totalSkipped}</span>
            </button>
          </div>
        </div>

        {expanded && activeTab === 'missing' && (
          <div className="p-3 space-y-2.5" data-testid="font-import-missing-panel">
            {templateAudit.remainingTemplateCount === 0 ? (
              <div className="flex items-center gap-2 text-xs text-accent-primary py-1">
                <CheckCircle weight="fill" className="w-4 h-4 shrink-0" />
                <span>
                  {tr(
                    `All ${templateAudit.templateSlotCount} Arabic slots in this target inventory were imported with valid outlines.`,
                    `تم استيراد جميع خانات هذا النطاق بنجاح (${templateAudit.templateSlotCount}/${templateAudit.templateSlotCount}) بمسارات سليمة دون أي نقص.`,
                  )}
                </span>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
                  <span>
                    {tr(
                      `${templateAudit.remainingTemplateCount} of ${templateAudit.templateSlotCount} template slots remain unimported or empty and will stay ready for drawing:`,
                      `تبقى ${templateAudit.remainingTemplateCount} خانة من أصل ${templateAudit.templateSlotCount} في هذا النطاق غير مستوردة أو فارغة، وستبقى جاهزة للرسم:`,
                    )}
                  </span>
                </div>

                {activeMissingReasons.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedMissingReason('all')}
                      className={`px-2 py-0.5 text-[10.5px] border rounded-none transition-colors cursor-pointer tabular-nums ${
                        effectiveMissingReason === 'all'
                          ? 'bg-accent-primary/15 border-accent-primary text-ink-bright'
                          : 'bg-surface-base border-line-default text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {tr('All reasons', 'كل الأسباب')} ({templateAudit.remainingTemplateCount})
                    </button>
                    {activeMissingReasons.map((reason) => {
                      const meta = missingReasonMeta(reason);
                      const count = templateAudit.reasonCounts[reason];
                      const isSelected = effectiveMissingReason === reason;
                      return (
                        <button
                          key={reason}
                          type="button"
                          onClick={() =>
                            setSelectedMissingReason(isSelected ? 'all' : reason)
                          }
                          title={meta.detail}
                          className={`px-2 py-0.5 text-[10.5px] border rounded-none transition-colors cursor-pointer tabular-nums inline-flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-status-warn-surface border-status-warn-border text-status-warn-soft'
                              : 'bg-surface-base border-line-default text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          <span>{meta.label}</span>
                          <span className="font-mono font-semibold text-ink-primary">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div
                  className="max-h-44 overflow-y-auto border border-line-default divide-y divide-line-default bg-surface-base"
                  data-testid="font-import-missing-list"
                >
                  {filteredMissingSlots.map((slot) => {
                    const meta = missingReasonMeta(slot.reason);
                    const isRowOpen =
                      expandedMissingSlot === slot.productionName ||
                      (expandedMissingSlot === null &&
                        (forceOpenSlotName === slot.productionName ||
                          filteredMissingSlots.length === 1));
                    return (
                      <div key={slot.productionName}>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedMissingSlot(isRowOpen ? '' : slot.productionName)
                          }
                          aria-expanded={isRowOpen}
                          data-testid={`font-import-missing-row-${slot.productionName}`}
                          className="w-full flex items-center justify-between gap-3 px-2.5 py-2 text-xs text-start hover:bg-surface-hover transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-7 h-7 bg-surface-well border border-line-default flex items-center justify-center text-sm text-ink-primary shrink-0 select-none"
                              aria-hidden="true"
                            >
                              {slot.referenceDisplay}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-ink-primary font-medium truncate">
                                  {locale === 'ar' ? slot.arabicName : slot.transliteration}
                                </span>
                                <span
                                  dir="ltr"
                                  className="text-[10.5px] font-mono text-ink-muted"
                                >
                                  {slot.productionName}
                                </span>
                                {slot.unicode && (
                                  <span
                                    dir="ltr"
                                    className="text-[10px] font-mono text-ink-subtle"
                                  >
                                    {slot.unicode}
                                  </span>
                                )}
                              </div>
                              {slot.sourceGlyphName && (
                                <div
                                  dir="ltr"
                                  className="text-[10px] font-mono text-ink-subtle text-start"
                                >
                                  {tr('Source glyph:', 'المحرف في الملف:')} {slot.sourceGlyphName}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center gap-1.5 text-end">
                            <span
                              className={`inline-flex items-center gap-1 text-[10.5px] font-medium ${
                                meta.severity === 'warn'
                                  ? 'text-status-warn-soft'
                                  : 'text-ink-secondary'
                              }`}
                            >
                              {meta.severity === 'warn' ? (
                                <Warning weight="fill" className="w-3 h-3 shrink-0" />
                              ) : (
                                <Info weight="fill" className="w-3 h-3 shrink-0" />
                              )}
                              <span>{meta.label}</span>
                            </span>
                            {isRowOpen ? (
                              <CaretDown
                                weight="bold"
                                className="w-3 h-3 text-ink-muted shrink-0"
                              />
                            ) : isRtl ? (
                              <CaretLeft
                                weight="bold"
                                className="w-3 h-3 text-ink-muted shrink-0"
                              />
                            ) : (
                              <CaretRight
                                weight="bold"
                                className="w-3 h-3 text-ink-muted shrink-0"
                              />
                            )}
                          </div>
                        </button>

                        {isRowOpen && (
                          <div
                            data-testid={`font-import-missing-detail-${slot.productionName}`}
                            className="px-3 py-2 bg-surface-well border-t border-line-default text-[11px] space-y-1"
                          >
                            <p className="text-ink-primary leading-relaxed">{meta.detail}</p>
                            <p className="text-ink-muted leading-relaxed">{meta.actionHint}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

      {expanded && activeTab === 'skipped' && (
        <div className="p-3 space-y-2.5" data-testid="font-import-skipped-panel">
          {totalSkipped === 0 ? (
            <div className="flex items-center gap-2 text-xs text-accent-primary py-1">
              <CheckCircle weight="fill" className="w-4 h-4 shrink-0" />
              <span>
                {tr(
                  'Every non-.notdef glyph in this font file was mapped into the studio project.',
                  'تمت مطابقة جميع محارف ملف الخط داخل المشروع دون أي محارف إضافية متجاهلة.',
                )}
              </span>
            </div>
          ) : (
            <>
              <p className="text-[11px] text-ink-secondary leading-relaxed">
                {(() => {
                  const emptyMatchedCount = inspection.importAudit.missingStudioSlots.filter(
                    (s) => s.reason === 'empty_outline',
                  ).length;
                  const emptyNoteEn =
                    emptyMatchedCount > 0 ? `, incl. ${emptyMatchedCount} empty-outline` : '';
                  const emptyNoteAr =
                    emptyMatchedCount > 0 ? `، منها ${emptyMatchedCount} بمسار فارغ` : '';
                  return tr(
                    `The source file contains ${inspection.totalSourceGlyphs} glyphs (${inspection.counts.totalMatched} mapped into studio slots${emptyNoteEn} + 1 .notdef). Breakdown of the remaining ${totalSkipped} glyphs outside the studio inventory:`,
                    `يحتوي الملف الأصلي على ${inspection.totalSourceGlyphs} محرفاً (تمت مطابقة ${inspection.counts.totalMatched} محرفاً في القالب${emptyNoteAr} + محرف .notdef)، وفيما يلي تفصيل الـ ${totalSkipped} محرفاً المتبقية ولماذا لم تُستورد:`,
                  );
                })()}
              </p>

              <div
                className="border border-line-default divide-y divide-line-default bg-surface-base max-h-48 overflow-y-auto"
                data-testid="font-import-skipped-list"
              >
                {skippedGroups.map((group) => {
                  const meta = skippedCategoryMeta(group.category);
                  const pct =
                    totalSkipped > 0 ? Math.max(1, Math.round((group.count / totalSkipped) * 100)) : 0;
                  const isOpen = expandedSkippedCategory === group.category;
                  return (
                    <div key={group.category}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSkippedCategory(isOpen ? null : group.category)
                        }
                        aria-expanded={isOpen}
                        data-testid={`font-import-skipped-cat-${group.category}`}
                        className="w-full px-3 py-2 text-start hover:bg-surface-hover transition-colors cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {isOpen ? (
                              <CaretDown
                                weight="bold"
                                className="w-3 h-3 text-ink-secondary shrink-0"
                              />
                            ) : isRtl ? (
                              <CaretLeft
                                weight="bold"
                                className="w-3 h-3 text-ink-secondary shrink-0"
                              />
                            ) : (
                              <CaretRight
                                weight="bold"
                                className="w-3 h-3 text-ink-secondary shrink-0"
                              />
                            )}
                            <span className="text-xs font-medium text-ink-primary truncate">
                              {meta.title}
                            </span>
                          </div>
                          <div
                            dir="ltr"
                            className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums"
                          >
                            <span className="text-ink-primary font-semibold">{group.count}</span>
                            <span className="text-ink-subtle">({pct}%)</span>
                          </div>
                        </div>

                        <div className="ps-5 space-y-1.5">
                          <p className="text-[11px] text-ink-muted leading-snug">
                            {meta.reason}
                          </p>
                          <div className="h-1 bg-surface-well overflow-hidden">
                            <div
                              className="h-full bg-accent-primary/60"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      </button>

                      {isOpen && group.sampleGlyphs.length > 0 && (
                        <div className="px-3 pb-2.5 pt-1 bg-surface-well border-t border-line-default space-y-1.5">
                          <div className="text-[10.5px] text-ink-muted">
                            {group.count > group.sampleGlyphs.length
                              ? tr(
                                  `Showing first ${group.sampleGlyphs.length} of ${group.count} glyphs in this category:`,
                                  `عرض أول ${group.sampleGlyphs.length} من أصل ${group.count} محرفاً في هذه الفئة:`,
                                )
                              : tr(
                                  `Glyphs in this category (${group.sampleGlyphs.length}):`,
                                  `المحارف في هذه الفئة (${group.sampleGlyphs.length}):`,
                                )}
                          </div>
                          <div
                            dir="ltr"
                            className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto"
                          >
                            {group.sampleGlyphs.map((sample) => (
                              <span
                                key={sample.glyphIndex}
                                className="px-1.5 py-0.5 bg-surface-raised border border-line-default text-[10px] font-mono text-ink-secondary tabular-nums"
                                title={`#${sample.glyphIndex}${sample.unicode ? ` · ${sample.unicode}` : ''} · ${sample.contourCount} contours`}
                              >
                                {sample.name}
                                {sample.unicode ? ` (${sample.unicode})` : ''}
                                {sample.contourCount === 0 ? ' · 0c' : ''}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
});
