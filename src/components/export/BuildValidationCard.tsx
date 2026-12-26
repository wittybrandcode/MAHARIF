import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CaretDown,
  CaretRight,
  CheckCircle,
  DownloadSimple,
  EyeSlash,
  Info,
  ShieldCheck,
  Warning,
  WarningCircle,
  Wrench,
  X,
} from '@phosphor-icons/react';
import type { BatchAutoFixReport } from '../../domain/batchAutoFix';
import type {
  NavigationSection,
  ValidationFixActionId,
  ValidationProfileId,
  ValidationSeverity,
} from '../../domain/types';
import type {
  BinarySmokeReport,
  ProjectReadinessReport,
  TargetedValidationFixResult,
} from '../../domain/validation';
import { useUiLocale } from '../../i18n/uiLocale';

export interface BuildValidationCardProps {
  readiness: ProjectReadinessReport;
  mutedKeys: string[];
  severityFilter: 'all' | ValidationSeverity;
  validationExpanded: boolean;
  lastAutoFixReport: BatchAutoFixReport | null;
  binarySmokeReport: BinarySmokeReport | null;
  binarySmokeRunning: boolean;
  canRunBinarySmoke: boolean;
  onRerunBinarySmoke: () => void;
  onSelectProfile?: (profile: ValidationProfileId) => void;
  onMuteKey?: (key: string) => void;
  onUnmuteKey?: (key: string) => void;
  onUnmuteAll?: () => void;
  onApplyTargetedFix?: (
    fixAction: ValidationFixActionId,
    targetGlyphIds?: string[],
  ) => TargetedValidationFixResult | null;
  onExportReport: (format: 'json' | 'md') => void;
  onBatchAutoFix?: () => void;
  canUndoAutoFix?: boolean;
  onUndoBatchAutoFix?: () => void;
  onDismissAutoFixReport: () => void;
  onSelectFilter: (filter: 'all' | ValidationSeverity) => void;
  onToggleExpanded: () => void;
  onNavigate: (section: NavigationSection) => void;
  onOpenGlyph: (glyphId: string) => void;
}

const PROFILES: Array<{ id: ValidationProfileId; en: string; ar: string }> = [
  { id: 'draft', en: 'Draft', ar: 'مسودة' },
  { id: 'webfont', en: 'Webfont', ar: 'ويب' },
  { id: 'strict', en: 'Strict', ar: 'صارم' },
];

export function BuildValidationCard({
  readiness,
  mutedKeys,
  severityFilter,
  validationExpanded,
  lastAutoFixReport,
  binarySmokeReport,
  binarySmokeRunning,
  canRunBinarySmoke,
  onRerunBinarySmoke,
  onSelectProfile,
  onMuteKey,
  onUnmuteAll,
  onApplyTargetedFix,
  onExportReport,
  onBatchAutoFix,
  canUndoAutoFix = false,
  onUndoBatchAutoFix,
  onDismissAutoFixReport,
  onSelectFilter,
  onToggleExpanded,
  onNavigate,
  onOpenGlyph,
}: BuildValidationCardProps) {
  const { locale, tr } = useUiLocale();

  const visibleGroups = readiness.groups.filter((g) =>
    severityFilter === 'all' ? true : g.severity === severityFilter,
  );

  const gradeColor =
    readiness.grade === 'ready'
      ? 'text-accent-soft border-accent-primary/30 bg-accent-primary/[0.10]'
      : readiness.grade === 'attention'
        ? 'text-status-warn-soft border-status-warn/30 bg-status-warn/[0.10]'
        : 'text-status-danger-soft border-status-danger/30 bg-status-danger/[0.10]';

  return (
    <section
      data-testid="build-validation-card"
      className="rounded-none border border-white/[0.08] bg-surface-panel overflow-hidden divide-y divide-white/[0.06]"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-surface-well flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleExpanded}
          className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-bright cursor-pointer"
        >
          {validationExpanded ? (
            <CaretDown className="w-3.5 h-3.5 text-ink-secondary" />
          ) : (
            <CaretRight className="w-3.5 h-3.5 text-ink-secondary" />
          )}
          <ShieldCheck className="w-4 h-4 text-ink-secondary" />
          <span>{tr('Readiness & QA Validation', 'فحص الجاهزية والجودة')}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <span
            dir="ltr"
            className={`px-2 py-0.5 rounded-none text-[11px] font-mono tabular-nums border ${gradeColor}`}
          >
            {readiness.score}/100
          </span>
          <button
            type="button"
            onClick={() => onExportReport('json')}
            className="studio-btn h-6 px-2 text-[10px] font-mono rounded-none cursor-pointer flex items-center gap-1"
            title={tr('Export JSON QA report', 'تصدير التقرير بصيغة JSON')}
          >
            <DownloadSimple className="w-3 h-3" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => onExportReport('md')}
            className="studio-btn h-6 px-2 text-[10px] font-mono rounded-none cursor-pointer flex items-center gap-1"
            title={tr('Export Markdown QA report', 'تصدير التقرير بصيغة Markdown')}
          >
            <DownloadSimple className="w-3 h-3" />
            <span>MD</span>
          </button>
        </div>
      </div>

      {/* Profile Selector & Filter Bar */}
      <div className="px-4 py-3 space-y-2.5">
        {onSelectProfile && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-ink-subtle">{tr('Profile', 'مستوى الفحص')}</span>
            <div className="flex items-center gap-0.5 p-0.5 rounded-none border border-white/[0.07] bg-surface-input">
              {PROFILES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProfile(p.id)}
                  className={`h-6 px-2.5 rounded-none text-[10.5px] font-medium cursor-pointer transition-colors ${
                    readiness.profile === p.id
                      ? 'bg-surface-elevated text-ink-bright shadow-sm'
                      : 'text-ink-secondary hover:text-ink-bright'
                  }`}
                >
                  {locale === 'ar' ? p.ar : p.en}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
            {(
              [
                { id: 'all', label: tr('All', 'الكل'), count: readiness.activeIssues.length },
                { id: 'error', label: tr('Errors', 'أخطاء'), count: readiness.counts.error },
                { id: 'warning', label: tr('Warnings', 'تحذيرات'), count: readiness.counts.warning },
                { id: 'info', label: tr('Info', 'ملاحظات'), count: readiness.counts.info },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                data-testid={`build-validation-filter-${f.id}`}
                onClick={() => onSelectFilter(f.id)}
                className={`h-6 px-2.5 rounded-none border cursor-pointer flex items-center gap-1.5 transition-colors ${
                  severityFilter === f.id
                    ? 'border-white/[0.18] bg-white/[0.10] text-ink-bright font-medium'
                    : 'border-white/[0.06] bg-surface-base text-ink-secondary hover:text-ink-bright hover:border-white/[0.14]'
                }`}
              >
                <span>{f.label}</span>
                <span dir="ltr" className="font-mono tabular-nums text-[10px] opacity-80">
                  {f.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {canUndoAutoFix && onUndoBatchAutoFix && !lastAutoFixReport && (
              <button
                type="button"
                data-testid="qa-undo-autofix-btn"
                onClick={onUndoBatchAutoFix}
                className="studio-btn h-6 px-2.5 text-[10.5px] font-medium rounded-none flex items-center gap-1 cursor-pointer"
              >
                <ArrowCounterClockwise className="w-3 h-3 text-accent-soft" />
                <span>{tr('Undo Auto-Fix', 'تراجع عن الإصلاح')}</span>
              </button>
            )}
            {onBatchAutoFix && (
              <button
                type="button"
                data-testid="qa-batch-autofix-btn"
                onClick={onBatchAutoFix}
                className="studio-btn h-6 px-2.5 text-[10.5px] font-medium rounded-none flex items-center gap-1 cursor-pointer"
              >
                <Wrench className="w-3 h-3 text-ink-secondary" />
                <span>{tr('Auto-Fix Outlines', 'إصلاح تلقائي')}</span>
              </button>
            )}
          </div>
        </div>

        {lastAutoFixReport && (
          <div
            data-testid="qa-autofix-report-banner"
            className="px-3 py-2 rounded-none bg-accent-primary/[0.08] border border-accent-primary/25 text-[11px] text-ink-primary flex flex-wrap items-center justify-between gap-2"
          >
            <span className="tabular-nums min-w-0 flex-1">
              {tr(
                `Auto-fixed ${lastAutoFixReport.fixedGlyphCount} glyph(s) (winding: ${lastAutoFixReport.windingFixedCount}, closed: ${lastAutoFixReport.closedContoursCount}, extrema: +${lastAutoFixReport.extremaAddedCount ?? 0}, overlaps: ${lastAutoFixReport.overlapsRemovedCount ?? 0}, anchors: +${lastAutoFixReport.anchorsAddedCount ?? 0}${(lastAutoFixReport.joiningAlignedCount ?? 0) > 0 ? `, joining: ${lastAutoFixReport.joiningAlignedCount}` : ''}).`,
                `تم إصلاح ${lastAutoFixReport.fixedGlyphCount} محرفاً تلقائياً (اتجاهات: ${lastAutoFixReport.windingFixedCount}، أقطاب: +${lastAutoFixReport.extremaAddedCount ?? 0}، تداخلات: ${lastAutoFixReport.overlapsRemovedCount ?? 0}، مرتكزات: +${lastAutoFixReport.anchorsAddedCount ?? 0}${(lastAutoFixReport.joiningAlignedCount ?? 0) > 0 ? `، اتصال: ${lastAutoFixReport.joiningAlignedCount}` : ''}).`,
              )}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {canUndoAutoFix && onUndoBatchAutoFix && (
                <button
                  type="button"
                  data-testid="qa-undo-autofix-btn"
                  onClick={onUndoBatchAutoFix}
                  className="studio-btn h-6 px-2 text-[10.5px] font-medium rounded-none flex items-center gap-1 cursor-pointer"
                >
                  <ArrowCounterClockwise className="w-3 h-3 text-accent-soft" />
                  <span>{tr('Undo Auto-Fix', 'تراجع عن الإصلاح')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onDismissAutoFixReport}
                className="text-ink-secondary hover:text-white cursor-pointer"
                aria-label={tr('Dismiss', 'إغلاق')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Binary Smoke Audit */}
      <div className="px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-ink-bright">
            {tr('Post-Compile SFNT & HarfBuzz Smoke Gate', 'فحص الملف المصرّف وربط HarfBuzz')}
          </span>
          <button
            type="button"
            disabled={!canRunBinarySmoke || binarySmokeRunning}
            onClick={onRerunBinarySmoke}
            className="studio-btn h-6 px-2.5 text-[10.5px] rounded-none disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <ArrowClockwise className={`w-3 h-3 ${binarySmokeRunning ? 'animate-spin' : ''}`} />
            <span>{binarySmokeRunning ? tr('Checking…', 'جارٍ الفحص…') : tr('Re-run', 'إعادة')}</span>
          </button>
        </div>

        {binarySmokeReport ? (
          <div className="rounded-none bg-surface-base border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden">
            {binarySmokeReport.checks.map((chk) => (
              <div
                key={chk.id}
                className="px-3 py-2 flex items-start justify-between gap-3 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="font-medium text-ink-primary">
                    {locale === 'ar' ? chk.titleAr : chk.titleEn}
                  </div>
                  <div className="text-[10.5px] text-ink-subtle mt-0.5">
                    {locale === 'ar' ? chk.detailAr : chk.detailEn}
                  </div>
                </div>
                <span
                  dir="ltr"
                  className={`shrink-0 text-[10px] font-mono uppercase tracking-[0.04em] mt-0.5 ${
                    chk.status === 'pass'
                      ? 'text-accent-soft'
                      : chk.status === 'warning'
                        ? 'text-status-warn-soft'
                        : chk.status === 'fail'
                          ? 'text-status-danger'
                          : 'text-ink-subtle'
                  }`}
                >
                  {chk.status}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-ink-subtle">
            {tr('Waiting for local font compilation…', 'بانتظار إتمام التصريف المحلي…')}
          </p>
        )}
      </div>

      {/* Grouped Issues List */}
      {validationExpanded && (
        <div className="p-4 space-y-2.5 max-h-[420px] overflow-y-auto">
          {visibleGroups.length === 0 ? (
            <div className="py-5 text-center text-xs text-accent-soft flex items-center justify-center gap-1.5">
              <CheckCircle className="w-4 h-4" />
              <span>{tr('No issues in this view.', 'لا توجد ملاحظات في هذا القسم.')}</span>
            </div>
          ) : (
            visibleGroups.map((group) => {
              const glyphIds = group.issues
                .map((i) => i.glyphId)
                .filter((id): id is string => Boolean(id));

              return (
                <div
                  key={group.code}
                  className="p-3 rounded-none bg-surface-base border border-white/[0.06] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {group.severity === 'error' ? (
                        <WarningCircle className="w-3.5 h-3.5 text-status-danger shrink-0 mt-0.5" />
                      ) : group.severity === 'warning' ? (
                        <Warning className="w-3.5 h-3.5 text-status-warn-soft shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-3.5 h-3.5 text-ink-subtle shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-semibold text-ink-bright">
                          {group.title}{' '}
                          <span dir="ltr" className="font-mono text-[10.5px] text-ink-subtle">
                            ({group.count})
                          </span>
                        </div>
                        <p className="text-[10.5px] text-ink-subtle leading-snug mt-0.5">
                          {group.remediation}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {group.fixAction && onApplyTargetedFix && (
                        <button
                          type="button"
                          onClick={() =>
                            onApplyTargetedFix(
                              group.fixAction!,
                              glyphIds.length > 0 ? glyphIds : undefined,
                            )
                          }
                          className="studio-btn-elevated h-6 px-2.5 text-[10.5px] rounded-none cursor-pointer"
                        >
                          {group.fixLabel || tr('Fix', 'إصلاح')}
                        </button>
                      )}
                      {group.canMute && onMuteKey && (
                        <button
                          type="button"
                          onClick={() => onMuteKey(group.ruleMuteKey)}
                          className="studio-btn h-6 w-6 rounded-none flex items-center justify-center cursor-pointer"
                          title={tr('Mute rule', 'كتم القاعدة')}
                        >
                          <EyeSlash className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {glyphIds.length > 0 ? (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {group.issues.slice(0, 8).map((issue) =>
                        issue.glyphId ? (
                          <button
                            key={issue.id}
                            type="button"
                            onClick={() => onOpenGlyph(issue.glyphId!)}
                            className="px-1.5 py-0.5 rounded-none text-[10px] font-mono bg-[#1C212A] border border-white/[0.07] text-ink-secondary hover:text-ink-bright hover:border-white/[0.20] cursor-pointer transition-colors"
                          >
                            {issue.productionName || issue.glyphId}
                          </button>
                        ) : null,
                      )}
                    </div>
                  ) : group.category === 'metadata' ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('settings')}
                      className="text-[10.5px] text-accent-soft hover:underline cursor-pointer"
                    >
                      {tr('Open Font Info & Metadata →', 'فتح بيانات الخط ←')}
                    </button>
                  ) : null}
                </div>
              );
            })
          )}

          {mutedKeys.length > 0 && onUnmuteAll && (
            <div className="pt-1 flex items-center justify-between text-[10.5px] text-ink-subtle">
              <span>
                {tr(`${mutedKeys.length} muted rule(s)`, `${mutedKeys.length} قواعد مكتومة`)}
              </span>
              <button
                type="button"
                onClick={onUnmuteAll}
                className="text-accent-soft hover:underline cursor-pointer"
              >
                {tr('Restore all', 'استعادة الكل')}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
