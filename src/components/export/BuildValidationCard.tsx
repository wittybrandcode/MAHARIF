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
      ? 'text-[#8CC63F] border-[#4A6B29] bg-[#1D2817]'
      : readiness.grade === 'attention'
        ? 'text-[#E6C47A] border-[#6E5324] bg-[#2A2217]'
        : 'text-[#F08A8A] border-[#7A3535] bg-[#2B1919]';

  return (
    <section
      data-testid="build-validation-card"
      className="border border-[#434853] bg-[#1B1E24] divide-y divide-[#3A3E47]"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[#2A2E37] flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleExpanded}
          className="flex items-center gap-1.5 text-xs font-semibold text-[#DCE0E8] cursor-pointer"
        >
          {validationExpanded ? (
            <CaretDown className="w-3.5 h-3.5 text-[#8CC63F]" />
          ) : (
            <CaretRight className="w-3.5 h-3.5 text-[#8CC63F]" />
          )}
          <ShieldCheck className="w-4 h-4 text-[#8CC63F]" />
          <span>{tr('Readiness & QA Validation', 'فحص الجاهزية والجودة')}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <span
            dir="ltr"
            className={`px-2 py-0.5 text-[11px] font-mono tabular-nums border ${gradeColor}`}
          >
            {readiness.score}/100
          </span>
          <button
            type="button"
            onClick={() => onExportReport('json')}
            className="studio-btn h-6 px-2 text-[10px] font-mono cursor-pointer flex items-center gap-1"
            title={tr('Export JSON QA report', 'تصدير التقرير بصيغة JSON')}
          >
            <DownloadSimple className="w-3 h-3" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => onExportReport('md')}
            className="studio-btn h-6 px-2 text-[10px] font-mono cursor-pointer flex items-center gap-1"
            title={tr('Export Markdown QA report', 'تصدير التقرير بصيغة Markdown')}
          >
            <DownloadSimple className="w-3 h-3" />
            <span>MD</span>
          </button>
        </div>
      </div>

      {/* Profile Selector & Filter Bar */}
      <div className="px-3.5 py-2.5 space-y-2.5">
        {onSelectProfile && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#8E95A2]">{tr('Profile', 'مستوى الفحص')}</span>
            <div className="flex items-center border border-[#434853] bg-[#16181D]">
              {PROFILES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProfile(p.id)}
                  className={`h-6 px-2 text-[10px] font-medium cursor-pointer transition-colors ${
                    readiness.profile === p.id
                      ? 'bg-[#8CC63F] text-[#0E1706] font-semibold'
                      : 'text-[#B8BEC9] hover:text-white'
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
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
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
                className={`h-6 px-2 border cursor-pointer flex items-center gap-1.5 ${
                  severityFilter === f.id
                    ? 'border-[#8CC63F] bg-[#1D2817] text-[#ECFCCB]'
                    : 'border-[#3A3E47] bg-[#22252A] text-[#B8BEC9] hover:text-white'
                }`}
              >
                <span>{f.label}</span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {f.count}
                </span>
              </button>
            ))}
          </div>

          {onBatchAutoFix && (
            <button
              type="button"
              onClick={onBatchAutoFix}
              className="studio-btn-elevated h-6 px-2.5 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <Wrench className="w-3 h-3 text-[#8CC63F]" />
              <span>{tr('Auto-Fix Outlines', 'إصلاح تلقائي')}</span>
            </button>
          )}
        </div>

        {lastAutoFixReport && (
          <div className="px-2.5 py-2 bg-[#1D2817] border border-[#4A6B29] text-[11px] text-[#DCE0E8] flex items-center justify-between gap-2">
            <span>
              {tr(
                `Auto-fixed ${lastAutoFixReport.fixedGlyphCount} glyph(s) (winding: ${lastAutoFixReport.windingFixedCount}, closed: ${lastAutoFixReport.closedContoursCount}, extrema: +${lastAutoFixReport.extremaAddedCount ?? 0}, overlaps: ${lastAutoFixReport.overlapsRemovedCount ?? 0}, anchors: +${lastAutoFixReport.anchorsAddedCount ?? 0}).`,
                `تم إصلاح ${lastAutoFixReport.fixedGlyphCount} محرفاً تلقائياً (اتجاهات: ${lastAutoFixReport.windingFixedCount}، أقطاب: +${lastAutoFixReport.extremaAddedCount ?? 0}، تداخلات: ${lastAutoFixReport.overlapsRemovedCount ?? 0}، مرتكزات: +${lastAutoFixReport.anchorsAddedCount ?? 0}).`,
              )}
            </span>
            <button
              type="button"
              onClick={onDismissAutoFixReport}
              className="text-[#8E95A2] hover:text-white cursor-pointer"
              aria-label={tr('Dismiss', 'إغلاق')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Binary Smoke Audit */}
      <div className="px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#DCE0E8]">
            {tr('Post-Compile SFNT & HarfBuzz Smoke Gate', 'فحص الملف المصرّف وربط HarfBuzz')}
          </span>
          <button
            type="button"
            disabled={!canRunBinarySmoke || binarySmokeRunning}
            onClick={onRerunBinarySmoke}
            className="studio-btn h-6 px-2 text-[10px] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <ArrowClockwise className={`w-3 h-3 ${binarySmokeRunning ? 'animate-spin' : ''}`} />
            <span>{binarySmokeRunning ? tr('Checking…', 'جارٍ الفحص…') : tr('Re-run', 'إعادة')}</span>
          </button>
        </div>

        {binarySmokeReport ? (
          <div className="space-y-1">
            {binarySmokeReport.checks.map((chk) => (
              <div
                key={chk.id}
                className="px-2 py-1.5 bg-[#22252A] border border-[#313640] flex items-start justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#DCE0E8]">
                    {locale === 'ar' ? chk.titleAr : chk.titleEn}
                  </div>
                  <div className="text-[10px] text-[#8E95A2]">
                    {locale === 'ar' ? chk.detailAr : chk.detailEn}
                  </div>
                </div>
                <span
                  className={`shrink-0 text-[10px] font-mono uppercase ${
                    chk.status === 'pass'
                      ? 'text-[#8CC63F]'
                      : chk.status === 'warning'
                        ? 'text-[#E6C47A]'
                        : chk.status === 'fail'
                          ? 'text-[#F08A8A]'
                          : 'text-[#8E95A2]'
                  }`}
                >
                  {chk.status}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[#8E95A2]">
            {tr('Waiting for local font compilation…', 'بانتظار إتمام التصريف المحلي…')}
          </p>
        )}
      </div>

      {/* Grouped Issues List */}
      {validationExpanded && (
        <div className="p-3.5 space-y-2 max-h-[420px] overflow-y-auto">
          {visibleGroups.length === 0 ? (
            <div className="py-4 text-center text-xs text-[#8CC63F] flex items-center justify-center gap-1.5">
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
                  className="p-2.5 bg-[#22252A] border border-[#3A3E47] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5 min-w-0">
                      {group.severity === 'error' ? (
                        <WarningCircle className="w-3.5 h-3.5 text-[#F08A8A] shrink-0 mt-0.5" />
                      ) : group.severity === 'warning' ? (
                        <Warning className="w-3.5 h-3.5 text-[#E6C47A] shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-3.5 h-3.5 text-[#8E95A2] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-[#DCE0E8]">
                          {group.title}{' '}
                          <span dir="ltr" className="font-mono text-[10px] text-[#8E95A2]">
                            ({group.count})
                          </span>
                        </div>
                        <p className="text-[10px] text-[#8E95A2] leading-snug">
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
                          className="studio-btn-elevated h-6 px-2 text-[10px] cursor-pointer"
                        >
                          {group.fixLabel || tr('Fix', 'إصلاح')}
                        </button>
                      )}
                      {group.canMute && onMuteKey && (
                        <button
                          type="button"
                          onClick={() => onMuteKey(group.ruleMuteKey)}
                          className="studio-btn h-6 w-6 flex items-center justify-center cursor-pointer"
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
                            className="px-1.5 py-0.5 text-[10px] font-mono bg-[#16181D] border border-[#3A3E47] text-[#B8BEC9] hover:text-white hover:border-[#8CC63F] cursor-pointer"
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
                      className="text-[10px] text-[#8CC63F] hover:underline cursor-pointer"
                    >
                      {tr('Open Font Info & Metadata →', 'فتح بيانات الخط ←')}
                    </button>
                  ) : null}
                </div>
              );
            })
          )}

          {mutedKeys.length > 0 && onUnmuteAll && (
            <div className="pt-1 flex items-center justify-between text-[10px] text-[#8E95A2]">
              <span>
                {tr(`${mutedKeys.length} muted rule(s)`, `${mutedKeys.length} قواعد مكتومة`)}
              </span>
              <button
                type="button"
                onClick={onUnmuteAll}
                className="text-[#8CC63F] hover:underline cursor-pointer"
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
