import { useEffect, useMemo, useState } from 'react';
import {
  ArrowSquareOut,
  ArrowsClockwise,
  CheckCircle,
  Stack,
  Warning,
  XCircle,
} from '@phosphor-icons/react';
import type { FontProject } from '../../domain/types';
import {
  auditProjectMasterCompatibility,
  type GlyphCompatibilityAuditEntry,
  type MasterAuditStatus,
} from '../../domain/variable/masterCompatibilityAudit';
import { useUiLocale } from '../../i18n/uiLocale';
import { MasterOnionSkinCanvas } from './MasterOnionSkinCanvas';

type AuditFilter = 'all' | 'attention' | MasterAuditStatus;

interface MasterCompatibilityPanelProps {
  project: FontProject;
  onOpenGlyph?: (glyphId: string) => void;
  onSyncVariableMasters?: () => void;
}

export function MasterCompatibilityPanel({
  project,
  onOpenGlyph,
  onSyncVariableMasters,
}: MasterCompatibilityPanelProps) {
  const { locale, tr, t } = useUiLocale();
  const [expanded, setExpanded] = useState(true);
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [selectedGlyphId, setSelectedGlyphId] = useState<string | null>(null);

  const report = useMemo(() => auditProjectMasterCompatibility(project), [project]);

  const filteredEntries = useMemo(() => {
    if (filter === 'all') return report.entries;
    if (filter === 'attention') {
      return report.entries.filter((e) => e.status !== 'compatible' || !e.seamStable);
    }
    return report.entries.filter((e) => e.status === filter);
  }, [filter, report.entries]);

  useEffect(() => {
    if (filteredEntries.length === 0) {
      setSelectedGlyphId(null);
      return;
    }
    if (!selectedGlyphId || !filteredEntries.some((e) => e.glyphId === selectedGlyphId)) {
      setSelectedGlyphId(filteredEntries[0].glyphId);
    }
  }, [filteredEntries, selectedGlyphId]);

  const selectedEntry: GlyphCompatibilityAuditEntry | null = useMemo(
    () => filteredEntries.find((e) => e.glyphId === selectedGlyphId) ?? null,
    [filteredEntries, selectedGlyphId],
  );

  if (!report.enabled) return null;

  const filterChips: Array<{ id: AuditFilter; label: string; count: number }> = [
    { id: 'all', label: t('common.all'), count: report.totalAudited },
    {
      id: 'attention',
      label: tr('Attention', 'يحتاج مراجعة'),
      count: report.entries.filter((e) => e.status !== 'compatible' || !e.seamStable).length,
    },
    { id: 'fallback_static', label: tr('Fallback', 'يتراجع لثابت'), count: report.fallbackCount },
    { id: 'auto_repaired', label: tr('Auto-Repaired', 'إصلاح تلقائي'), count: report.autoRepairedCount },
    { id: 'compatible', label: tr('Compatible', 'متوافق'), count: report.compatibleCount },
  ];

  return (
    <div
      data-testid="vf-master-compatibility-panel"
      className="rounded-none bg-surface-base border border-white/[0.07] overflow-hidden"
    >
      {/* Header */}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3.5 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-start cursor-pointer hover:bg-white/[0.02] transition-colors"
      >
        <div className="flex items-center gap-2 text-xs">
          <Stack weight="bold" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
          <span className="font-semibold text-ink-bright">
            {tr('Master Compatibility & Onion Skin', 'توافق الماسترز وتراكب الطبقات')}
          </span>
          <span
            data-testid="vf-compat-summary"
            dir="ltr"
            className={`text-[11px] font-mono tabular-nums ${
              report.fallbackCount > 0
                ? 'text-status-danger-soft'
                : report.autoRepairedCount > 0 || report.seamDriftCount > 0
                  ? 'text-status-warn-soft'
                  : 'text-accent-soft'
            }`}
          >
            {report.compatibleCount}/{report.totalAudited} OK
            {report.fallbackCount > 0 ? ` · ${report.fallbackCount} static` : ''}
            {report.autoRepairedCount > 0 ? ` · ${report.autoRepairedCount} repaired` : ''}
          </span>
        </div>

        <span className="text-[10.5px] text-ink-subtle">
          {expanded ? t('common.hide') : t('common.inspect')}
        </span>
      </button>

      {expanded && (
        <div className="p-3.5 space-y-3">
          {report.totalAudited === 0 ? (
            <div className="text-xs text-ink-subtle py-2">
              {tr(
                'Draw or import at least one glyph to inspect multi-master compatibility and Onion Skin overlays.',
                'ارسم أو استورد محرفاً واحداً على الأقل لفحص توافق الماسترز وعرض تراكب الطبقات.',
              )}
            </div>
          ) : (
            <>
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {filterChips.map((chip) => {
                    const active = filter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        data-testid={`vf-compat-filter-${chip.id}`}
                        aria-pressed={active}
                        onClick={() => setFilter(chip.id)}
                        className={`px-2 py-0.5 rounded-none border text-[10.5px] cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                          active
                            ? 'bg-white/[0.11] border-white/[0.18] text-ink-bright font-medium'
                            : 'bg-surface-input border-white/[0.06] text-ink-muted hover:text-ink-primary'
                        }`}
                      >
                        <span>{chip.label}</span>
                        <span dir="ltr" className="font-mono tabular-nums opacity-75">
                          {chip.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {onSyncVariableMasters && (
                  <button
                    type="button"
                    data-testid="vf-compat-sync-btn"
                    onClick={onSyncVariableMasters}
                    className="studio-btn h-6 px-2.5 text-[10.5px] rounded-none inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowsClockwise weight="bold" className="w-3 h-3" />
                    <span>{tr('Repair / Sync Auto-Masters', 'إصلاح ومزامنة الماسترز')}</span>
                  </button>
                )}
              </div>

              {filteredEntries.length === 0 ? (
                <div className="text-xs text-ink-subtle py-3 text-center">
                  {tr('No glyphs match this filter.', 'لا توجد محارف مطابقة لهذا الفلتر.')}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-3">
                  {/* Glyph List */}
                  <div
                    role="listbox"
                    aria-label={tr('Audited glyphs', 'المحارف المفحوصة')}
                    className="max-h-[300px] overflow-y-auto rounded-none border border-white/[0.07] bg-surface-input divide-y divide-white/[0.05]"
                  >
                    {filteredEntries.map((entry) => {
                      const isSelected = entry.glyphId === selectedGlyphId;
                      return (
                        <button
                          key={entry.glyphId}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          data-testid={`vf-compat-row-${entry.productionName}`}
                          onClick={() => setSelectedGlyphId(entry.glyphId)}
                          className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-start cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-accent-primary/[0.12] text-ink-bright'
                              : 'hover:bg-white/[0.03] text-[#C8CFDA]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {entry.status === 'compatible' ? (
                              <CheckCircle
                                weight="fill"
                                className="w-3.5 h-3.5 text-accent-primary shrink-0"
                              />
                            ) : entry.status === 'auto_repaired' ? (
                              <Warning
                                weight="fill"
                                className="w-3.5 h-3.5 text-status-warn-soft shrink-0"
                              />
                            ) : (
                              <XCircle
                                weight="fill"
                                className="w-3.5 h-3.5 text-status-danger shrink-0"
                              />
                            )}
                            <span className="font-arabic-specimen text-sm leading-none shrink-0">
                              {entry.baseChar}
                            </span>
                            <span dir="ltr" className="text-[11px] font-mono truncate">
                              {entry.productionName}
                            </span>
                          </div>
                          {!entry.seamStable && (
                            <span
                              dir="ltr"
                              className="text-[9.5px] font-mono text-status-warn-soft shrink-0"
                              title={tr('Cursive seam drift', 'انزياح وصلة الاتصال')}
                            >
                              ↔
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Glyph Onion Skin + Details */}
                  {selectedEntry && (
                    <div className="space-y-2.5 min-w-0">
                      <MasterOnionSkinCanvas entry={selectedEntry} metrics={project.metrics} />

                      <div className="rounded-none border border-white/[0.06] bg-surface-input px-3 py-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-ink-primary">
                            {selectedEntry.status === 'compatible'
                              ? tr('Fully interpolatable across all masters', 'متوافق وقابل للاستيفاء عبر كل الماسترز')
                              : selectedEntry.status === 'auto_repaired'
                                ? tr('Auto-repaired for clean interpolation', 'تم إصلاحه تلقائياً لضمان استيفاء سليم')
                                : tr('Incompatible — falls back to static outline', 'غير متوافق — سيتراجع لشكل ثابت عند التصدير')}
                          </span>
                          {onOpenGlyph && (
                            <button
                              type="button"
                              data-testid="vf-compat-open-glyph-btn"
                              onClick={() => onOpenGlyph(selectedEntry.glyphId)}
                              className="studio-btn h-6 px-2 text-[10.5px] rounded-none inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <ArrowSquareOut weight="bold" className="w-3 h-3" />
                              <span>{t('common.openInWorkspace')}</span>
                            </button>
                          )}
                        </div>

                        {selectedEntry.issues.length > 0 && (
                          <ul className="space-y-1 text-[10.5px] font-mono text-status-danger-soft" dir="ltr">
                            {selectedEntry.issues.slice(0, 6).map((issue, i) => (
                              <li key={`${issue.code}-${i}`} className="break-words">
                                [{issue.code}] {issue.message}
                              </li>
                            ))}
                          </ul>
                        )}

                        {selectedEntry.repairs.length > 0 && (
                          <ul className="space-y-1 text-[10.5px] font-mono text-status-warn-soft" dir="ltr">
                            {selectedEntry.repairs.slice(0, 4).map((repair, i) => (
                              <li key={`${repair.action}-${i}`} className="break-words">
                                [{repair.action}] {repair.detail}
                              </li>
                            ))}
                          </ul>
                        )}

                        {selectedEntry.issues.length === 0 && selectedEntry.repairs.length === 0 && (
                          <p className="text-[10.5px] text-ink-subtle">
                            {locale === 'ar'
                              ? `تم التحقق من ${selectedEntry.contourCount} مسارات عبر ${report.masterCount} ماسترز بنجاح.`
                              : `Verified ${selectedEntry.contourCount} contour(s) across ${report.masterCount} masters cleanly.`}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
