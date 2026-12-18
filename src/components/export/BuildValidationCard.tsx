import {
  ArrowClockwise,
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
      ? 'text-[#A8DC63] border-[#8CC63F]/30 bg-[#8CC63F]/[0.10]'
      : readiness.grade === 'attention'
        ? 'text-[#F2C97D] border-[#F59E0B]/30 bg-[#F59E0B]/[0.10]'
        : 'text-[#FCA5A5] border-[#EF4444]/30 bg-[#EF4444]/[0.10]';

  return (
    <section
      data-testid="build-validation-card"
      className="rounded-[8px] border border-white/[0.08] bg-[#1A1E26] overflow-hidden divide-y divide-white/[0.06]"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-[#181C24] flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleExpanded}
          className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#F5F7FA] cursor-pointer"
        >
          {validationExpanded ? (
            <CaretDown className="w-3.5 h-3.5 text-[#A8B0BE]" />
          ) : (
            <CaretRight className="w-3.5 h-3.5 text-[#A8B0BE]" />
          )}
          <ShieldCheck className="w-4 h-4 text-[#A8B0BE]" />
          <span>{tr('Readiness & QA Validation', 'فحص الجاهزية والجودة')}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <span
            dir="ltr"
            className={`px-2 py-0.5 rounded-[5px] text-[11px] font-mono tabular-nums border ${gradeColor}`}
          >
            {readiness.score}/100
          </span>
          <button
            type="button"
            onClick={() => onExportReport('json')}
            className="studio-btn h-6 px-2 text-[10px] font-mono rounded-[5px] cursor-pointer flex items-center gap-1"
            title={tr('Export JSON QA report', 'تصدير التقرير بصيغة JSON')}
          >
            <DownloadSimple className="w-3 h-3" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => onExportReport('md')}
            className="studio-btn h-6 px-2 text-[10px] font-mono rounded-[5px] cursor-pointer flex items-center gap-1"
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
            <span className="text-[11px] text-[#7D8594]">{tr('Profile', 'مستوى الفحص')}</span>
            <div className="flex items-center gap-0.5 p-0.5 rounded-[6px] border border-white/[0.07] bg-[#111419]">
              {PROFILES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProfile(p.id)}
                  className={`h-6 px-2.5 rounded-[4px] text-[10.5px] font-medium cursor-pointer transition-colors ${
                    readiness.profile === p.id
                      ? 'bg-[#232833] text-[#F5F7FA] shadow-sm'
                      : 'text-[#A8B0BE] hover:text-[#F5F7FA]'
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
                className={`h-6 px-2.5 rounded-[5px] border cursor-pointer flex items-center gap-1.5 transition-colors ${
                  severityFilter === f.id
                    ? 'border-white/[0.18] bg-white/[0.10] text-[#F5F7FA] font-medium'
                    : 'border-white/[0.06] bg-[#14171D] text-[#A8B0BE] hover:text-[#F5F7FA] hover:border-white/[0.14]'
                }`}
              >
                <span>{f.label}</span>
                <span dir="ltr" className="font-mono tabular-nums text-[10px] opacity-80">
                  {f.count}
                </span>
              </button>
            ))}
          </div>

          {onBatchAutoFix && (
            <button
              type="button"
              onClick={onBatchAutoFix}
              className="studio-btn h-6 px-2.5 text-[10.5px] font-medium rounded-[5px] flex items-center gap-1 cursor-pointer"
            >
              <Wrench className="w-3 h-3 text-[#A8B0BE]" />
              <span>{tr('Auto-Fix Outlines', 'إصلاح تلقائي')}</span>
            </button>
          )}
        </div>

        {lastAutoFixReport && (
          <div className="px-3 py-2 rounded-[6px] bg-[#8CC63F]/[0.08] border border-[#8CC63F]/25 text-[11px] text-[#E6E9EF] flex items-center justify-between gap-2">
            <span>
              {tr(
                `Auto-fixed ${lastAutoFixReport.fixedGlyphCount} glyph(s) (winding: ${lastAutoFixReport.windingFixedCount}, closed: ${lastAutoFixReport.closedContoursCount}, extrema: +${lastAutoFixReport.extremaAddedCount ?? 0}, overlaps: ${lastAutoFixReport.overlapsRemovedCount ?? 0}, anchors: +${lastAutoFixReport.anchorsAddedCount ?? 0}).`,
                `تم إصلاح ${lastAutoFixReport.fixedGlyphCount} محرفاً تلقائياً (اتجاهات: ${lastAutoFixReport.windingFixedCount}، أقطاب: +${lastAutoFixReport.extremaAddedCount ?? 0}، تداخلات: ${lastAutoFixReport.overlapsRemovedCount ?? 0}، مرتكزات: +${lastAutoFixReport.anchorsAddedCount ?? 0}).`,
              )}
            </span>
            <button
              type="button"
              onClick={onDismissAutoFixReport}
              className="text-[#A8B0BE] hover:text-white cursor-pointer"
              aria-label={tr('Dismiss', 'إغلاق')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Binary Smoke Audit */}
      <div className="px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-[#F5F7FA]">
            {tr('Post-Compile SFNT & HarfBuzz Smoke Gate', 'فحص الملف المصرّف وربط HarfBuzz')}
          </span>
          <button
            type="button"
            disabled={!canRunBinarySmoke || binarySmokeRunning}
            onClick={onRerunBinarySmoke}
            className="studio-btn h-6 px-2.5 text-[10.5px] rounded-[5px] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <ArrowClockwise className={`w-3 h-3 ${binarySmokeRunning ? 'animate-spin' : ''}`} />
            <span>{binarySmokeRunning ? tr('Checking…', 'جارٍ الفحص…') : tr('Re-run', 'إعادة')}</span>
          </button>
        </div>

        {binarySmokeReport ? (
          <div className="rounded-[6px] bg-[#14171D] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden">
            {binarySmokeReport.checks.map((chk) => (
              <div
                key={chk.id}
                className="px-3 py-2 flex items-start justify-between gap-3 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#E6E9EF]">
                    {locale === 'ar' ? chk.titleAr : chk.titleEn}
                  </div>
                  <div className="text-[10.5px] text-[#7D8594] mt-0.5">
                    {locale === 'ar' ? chk.detailAr : chk.detailEn}
                  </div>
                </div>
                <span
                  dir="ltr"
                  className={`shrink-0 text-[10px] font-mono uppercase tracking-[0.04em] mt-0.5 ${
                    chk.status === 'pass'
                      ? 'text-[#A8DC63]'
                      : chk.status === 'warning'
                        ? 'text-[#F2C97D]'
                        : chk.status === 'fail'
                          ? 'text-[#F87171]'
                          : 'text-[#7D8594]'
                  }`}
                >
                  {chk.status}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[#7D8594]">
            {tr('Waiting for local font compilation…', 'بانتظار إتمام التصريف المحلي…')}
          </p>
        )}
      </div>

      {/* Grouped Issues List */}
      {validationExpanded && (
        <div className="p-4 space-y-2.5 max-h-[420px] overflow-y-auto">
          {visibleGroups.length === 0 ? (
            <div className="py-5 text-center text-xs text-[#A8DC63] flex items-center justify-center gap-1.5">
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
                  className="p-3 rounded-[6px] bg-[#14171D] border border-white/[0.06] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {group.severity === 'error' ? (
                        <WarningCircle className="w-3.5 h-3.5 text-[#F87171] shrink-0 mt-0.5" />
                      ) : group.severity === 'warning' ? (
                        <Warning className="w-3.5 h-3.5 text-[#F2C97D] shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-3.5 h-3.5 text-[#7D8594] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-semibold text-[#F5F7FA]">
                          {group.title}{' '}
                          <span dir="ltr" className="font-mono text-[10.5px] text-[#7D8594]">
                            ({group.count})
                          </span>
                        </div>
                        <p className="text-[10.5px] text-[#7D8594] leading-snug mt-0.5">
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
                          className="studio-btn-elevated h-6 px-2.5 text-[10.5px] rounded-[4px] cursor-pointer"
                        >
                          {group.fixLabel || tr('Fix', 'إصلاح')}
                        </button>
                      )}
                      {group.canMute && onMuteKey && (
                        <button
                          type="button"
                          onClick={() => onMuteKey(group.ruleMuteKey)}
                          className="studio-btn h-6 w-6 rounded-[4px] flex items-center justify-center cursor-pointer"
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
                            className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-mono bg-[#1C212A] border border-white/[0.07] text-[#A8B0BE] hover:text-[#F5F7FA] hover:border-white/[0.20] cursor-pointer transition-colors"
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
                      className="text-[10.5px] text-[#A8DC63] hover:underline cursor-pointer"
                    >
                      {tr('Open Font Info & Metadata →', 'فتح بيانات الخط ←')}
                    </button>
                  ) : null}
                </div>
              );
            })
          )}

          {mutedKeys.length > 0 && onUnmuteAll && (
            <div className="pt-1 flex items-center justify-between text-[10.5px] text-[#7D8594]">
              <span>
                {tr(`${mutedKeys.length} muted rule(s)`, `${mutedKeys.length} قواعد مكتومة`)}
              </span>
              <button
                type="button"
                onClick={onUnmuteAll}
                className="text-[#A8DC63] hover:underline cursor-pointer"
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
