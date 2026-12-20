import { useMemo, useState } from 'react';
import {
  ArrowSquareOut,
  CheckCircle,
  Cpu,
  FlowArrow,
  ListChecks,
  StackSimple,
  Warning,
} from '@phosphor-icons/react';
import {
  ARABIC_QA_GROUPS,
  runArabicQaSuite,
  type ArabicQaCaseResult,
  type ArabicQaGroupId,
} from '../../domain/shaping/arabicQaSuite';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import type {
  LocalFontProofState,
  VariableFontProofState,
} from '../../services/localFontProof';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import { KashidaSeamMatrixPanel } from './KashidaSeamMatrixPanel';
import { MarkStackingMatrixPanel } from './MarkStackingMatrixPanel';
import { GlyphVectorPreview } from './primitives';

interface ArabicShapingQaTabProps {
  project: FontProject;
  activeProof: LocalFontProofState | null;
  activeVariableProof: VariableFontProofState | null;
  onOpenGlyph: (glyphId: string) => void;
  onApplySampleText: (text: string) => void;
}

type QaSubTab = 'kashida' | 'marks' | 'cases';

interface HarfBuzzCaseCheck {
  glyphCount: number;
  notdefCount: number;
}

function QaCaseSvgPreview({
  item,
  baseline,
  unitsPerEm,
}: {
  item: ArabicQaCaseResult;
  baseline: number;
  unitsPerEm: number;
}) {
  return (
    <div className="h-[92px] w-full bg-surface-input rounded-none border border-white/[0.06] overflow-hidden flex items-center justify-center px-3">
      <GlyphVectorPreview
        source={{
          kind: 'layers',
          layers: item.previewGlyphLayers,
          advanceWidth: item.previewTotalAdvance,
        }}
        framing="proof"
        baseline={baseline}
        unitsPerEm={unitsPerEm}
        totalAdvance={item.previewTotalAdvance}
        fillColor="#EEF2F8"
        baselineColor="#FFFFFF"
        baselineOpacity={0.14}
        proofPadX={100}
        proofPadY={80}
        proofMinBelowBaseline={240}
        proofMinAboveBaseline={820}
        minWidth={320}
        minHeight={460}
        ariaLabel={item.spec.text}
        emptyFallback={<span className="text-[11px] text-ink-dim font-mono">—</span>}
      />
    </div>
  );
}

export function ArabicShapingQaTab({
  project,
  activeProof,
  activeVariableProof,
  onOpenGlyph,
  onApplySampleText,
}: ArabicShapingQaTabProps) {
  const { locale, tr } = useUiLocale();
  const [activeSubTab, setActiveSubTab] = useState<QaSubTab>('kashida');
  const [groupFilter, setGroupFilter] = useState<'all' | ArabicQaGroupId>('all');
  const [hbResults, setHbResults] = useState<Record<string, HarfBuzzCaseCheck>>({});
  const [hbRunning, setHbRunning] = useState(false);

  const qaReport = useMemo(() => runArabicQaSuite(project), [project]);

  const activeBinaryBytes = useMemo(() => {
    if (activeVariableProof?.loaded) return activeVariableProof.result.bytes;
    if (activeProof?.loaded) return activeProof.result.bytes;
    return null;
  }, [activeProof, activeVariableProof]);

  const handleRunHarfBuzzVerification = async () => {
    if (!activeBinaryBytes || hbRunning) return;
    setHbRunning(true);
    try {
      const next: Record<string, HarfBuzzCaseCheck> = {};
      for (const item of qaReport.cases) {
        const res = await shapeTextWithLocalHarfBuzz(activeBinaryBytes, item.spec.text);
        next[item.spec.id] = {
          glyphCount: res.glyphs.length,
          notdefCount: res.glyphs.filter((g) => g.glyphId === 0).length,
        };
      }
      setHbResults(next);
    } finally {
      setHbRunning(false);
    }
  };

  const visibleGroups = useMemo(() => {
    if (groupFilter === 'all') return ARABIC_QA_GROUPS;
    return ARABIC_QA_GROUPS.filter((g) => g.id === groupFilter);
  }, [groupFilter]);

  return (
    <div className="flex-1 w-full min-w-0 min-h-0 overflow-y-auto overflow-x-hidden px-5 py-4 bg-surface-base">
      <div className="w-full min-w-0 space-y-4">
        {/* Studio Header + 3 Sub-Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 className="text-[15px] font-semibold text-ink-bright tracking-[-0.01em]">
              {tr(
                'Arabic Shaping, Kashida & Diacritics QA Studio',
                'استوديو تدقيق الوصل والكشيدة وتكديس التشكيل',
              )}
            </h2>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              {tr(
                'Audit cursive Kashida seams, pixel-accurate base/mkmk mark collisions, and sensitive Arabic OpenType cases.',
                'فحص وصلات الكشيدة، تداخلات الحركات وتكديس mkmk بدقة البكسل، وحالات التشكيل العربي الحساسة.',
              )}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={tr('Arabic QA Studio sections', 'أقسام استوديو تدقيق الوصل')}
            className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
          >
            <button
              type="button"
              role="tab"
              data-testid="qa-subtab-kashida"
              aria-selected={activeSubTab === 'kashida'}
              onClick={() => setActiveSubTab('kashida')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium rounded-none cursor-pointer whitespace-nowrap ${
                activeSubTab === 'kashida'
                  ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              <FlowArrow className="w-3.5 h-3.5" />
              <span>{tr('Kashida Seams', 'وصلات الكشيدة')}</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="qa-subtab-marks"
              aria-selected={activeSubTab === 'marks'}
              onClick={() => setActiveSubTab('marks')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium rounded-none cursor-pointer whitespace-nowrap ${
                activeSubTab === 'marks'
                  ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              <StackSimple className="w-3.5 h-3.5" />
              <span>{tr('Mark & mkmk Stacking', 'التشكيل وتكديس mkmk')}</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="qa-subtab-cases"
              aria-selected={activeSubTab === 'cases'}
              onClick={() => setActiveSubTab('cases')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium rounded-none cursor-pointer whitespace-nowrap ${
                activeSubTab === 'cases'
                  ? 'bg-surface-elevated text-ink-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>{tr('Sensitive Cases', 'الحالات الحساسة')}</span>
            </button>
          </div>
        </div>

        {/* Sub-Tab Content */}
        {activeSubTab === 'kashida' ? (
          <KashidaSeamMatrixPanel project={project} onOpenGlyph={onOpenGlyph} />
        ) : activeSubTab === 'marks' ? (
          <MarkStackingMatrixPanel project={project} onOpenGlyph={onOpenGlyph} />
        ) : (
          <div className="space-y-4">
            {/* Sensitive Cases Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface-panel border border-white/[0.08] rounded-none">
              <div
                role="group"
                aria-label={tr('Filter sensitive test groups', 'تصفية مجموعات الحالات الحساسة')}
                className="inline-flex flex-wrap p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
              >
                <button
                  type="button"
                  data-testid="qa-group-all"
                  aria-pressed={groupFilter === 'all'}
                  onClick={() => setGroupFilter('all')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                    groupFilter === 'all'
                      ? 'bg-surface-elevated text-ink-bright'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  {tr('All Groups', 'كل المجموعات')}
                </button>
                {ARABIC_QA_GROUPS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    data-testid={`qa-group-${g.id}`}
                    aria-pressed={groupFilter === g.id}
                    onClick={() => setGroupFilter(g.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                      groupFilter === g.id
                        ? 'bg-surface-elevated text-ink-bright'
                        : 'text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    {locale === 'ar' ? g.titleAr : g.titleEn}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="qa-run-harfbuzz-btn"
                  disabled={!activeBinaryBytes || hbRunning}
                  onClick={handleRunHarfBuzzVerification}
                  title={
                    activeBinaryBytes
                      ? tr(
                          'Shape every test case through the compiled OpenType binary in HarfBuzz WASM',
                          'فحص كل حالة عبر الخط المبني فعلياً باستخدام محرك HarfBuzz WASM',
                        )
                      : tr(
                          'Build a local OTF/TTF or Variable proof first to enable binary HarfBuzz verification',
                          'قم ببناء معاينة OTF/TTF أو خط متغير أولاً لتفعيل فحص HarfBuzz الثنائي',
                        )
                  }
                  className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] rounded-none cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>
                    {hbRunning
                      ? tr('Running HarfBuzz…', 'جارٍ فحص HarfBuzz…')
                      : tr('Verify with HarfBuzz', 'فحص عبر HarfBuzz')}
                  </span>
                </button>
              </div>
            </div>

            {/* Unboxed Summary */}
            <div className="flex flex-wrap items-center gap-2 px-1 text-[12px] text-ink-secondary tabular-nums">
              <span className="text-ink-primary font-medium">
                {qaReport.counts.total} {tr('test cases', 'حالة اختبار')}
              </span>
              <span aria-hidden="true" className="text-line-strong">·</span>
              <span className="text-accent-soft font-medium">
                {qaReport.counts.pass} {tr('passed', 'ناجحة')}
              </span>
              <span aria-hidden="true" className="text-line-strong">·</span>
              <span className="text-status-warn-soft font-medium">
                {qaReport.counts.warning} {tr('warnings', 'تنبيهات')}
              </span>
              <span aria-hidden="true" className="text-line-strong">·</span>
              <span className="text-ink-muted">
                {qaReport.counts.missing} {tr('missing glyphs', 'محارف ناقصة')}
              </span>
            </div>

            {/* Grouped Test Case Sections */}
            <div className="space-y-6">
              {visibleGroups.map((grp) => {
                const items = qaReport.cases.filter((c) => c.spec.groupId === grp.id);
                return (
                  <section key={grp.id} className="space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-[13.5px] font-semibold text-ink-bright">
                        {locale === 'ar' ? grp.titleAr : grp.titleEn}
                      </h3>
                      <p className="text-[11.5px] text-ink-muted">
                        {locale === 'ar' ? grp.subtitleAr : grp.subtitleEn}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {items.map((item) => {
                        const hb = hbResults[item.spec.id];
                        const isPass = item.status === 'pass';
                        const isWarn = item.status === 'warning';
                        const firstMissingId = item.missingGlyphIds[0] ?? null;

                        return (
                          <div
                            key={item.spec.id}
                            data-testid={`qa-case-${item.spec.id}`}
                            className={`bg-surface-panel border rounded-none p-3 flex flex-col gap-2.5 ${
                              isWarn
                                ? 'border-status-warn-soft/35'
                                : isPass
                                  ? 'border-white/[0.08]'
                                  : 'border-white/[0.06]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-col items-start min-w-0">
                                <span
                                  dir="rtl"
                                  className="text-[17px] font-arabic-specimen text-ink-bright leading-snug"
                                >
                                  {item.spec.text}
                                </span>
                                <span className="text-[11px] text-ink-muted truncate max-w-full">
                                  {locale === 'ar' ? item.spec.titleAr : item.spec.titleEn}
                                </span>
                              </div>

                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                                  isPass
                                    ? 'text-accent-soft'
                                    : isWarn
                                      ? 'text-status-warn-soft'
                                      : 'text-ink-muted'
                                }`}
                              >
                                {isPass ? (
                                  <CheckCircle weight="fill" className="w-3.5 h-3.5" />
                                ) : (
                                  <Warning weight="fill" className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {isPass
                                    ? tr('Pass', 'سليم')
                                    : isWarn
                                      ? tr('Warning', 'تنبيه')
                                      : tr('Missing', 'ناقص')}
                                </span>
                              </span>
                            </div>

                            <QaCaseSvgPreview
                              item={item}
                              baseline={project.metrics.baseline}
                              unitsPerEm={project.metrics.unitsPerEm}
                            />

                            {/* Findings / HarfBuzz readout */}
                            {item.findings.length > 0 && (
                              <p className="text-[11px] text-ink-secondary leading-snug line-clamp-2">
                                {locale === 'ar'
                                  ? item.findings[0].messageAr
                                  : item.findings[0].messageEn}
                              </p>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
                              <div
                                dir="ltr"
                                className="text-[10.5px] font-mono tabular-nums text-ink-subtle"
                              >
                                {hb ? (
                                  <span
                                    className={
                                      hb.notdefCount === 0
                                        ? 'text-accent-soft'
                                        : 'text-status-danger'
                                    }
                                  >
                                    HB: {hb.glyphCount}g · {hb.notdefCount} .notdef
                                  </span>
                                ) : (
                                  <span>
                                    {item.shaped.tokens.length}g
                                    {item.shaped.stats.ligaturesFormed > 0
                                      ? ` · ${item.shaped.stats.ligaturesFormed} rlig`
                                      : ''}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {firstMissingId && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenGlyph(firstMissingId)}
                                    className="studio-btn px-2 py-0.5 text-[10.5px] rounded-none cursor-pointer whitespace-nowrap"
                                  >
                                    {tr('Fix Glyph', 'إكمال المحرف')}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  data-testid={`qa-open-proof-${item.spec.id}`}
                                  onClick={() => onApplySampleText(item.spec.text)}
                                  className="studio-btn inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] rounded-none cursor-pointer whitespace-nowrap"
                                >
                                  <ArrowSquareOut className="w-3 h-3" />
                                  <span>{tr('Open in Proof', 'فتح في المعاينة')}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
