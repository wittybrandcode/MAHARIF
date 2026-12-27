import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowClockwise,
  Broom,
  CheckCircle,
  DownloadSimple,
  HardDrives,
  ShieldCheck,
  Trash,
  UploadSimple,
  Warning,
} from '@phosphor-icons/react';
import {
  WORKSPACE_BACKUP_FILE_EXTENSION,
  formatBytesCompact,
  parseWorkspaceBackupJson,
  type ParsedWorkspaceBackup,
  type WorkspaceRestoreStrategy,
  type WorkspaceStorageBreakdown,
} from '../../../domain/workspaceBackup';
import { useUiLocale } from '../../../i18n/uiLocale';
import {
  readStorageQuotaStatus,
  requestPersistentStorage,
  type StorageQuotaStatus,
} from '../../../services/storageQuotaService';
import type { WorkspaceStorageActions } from '../../../state/useWorkspaceStorageActions';
import { StudioCheckbox } from '../../ui/StudioCheckbox';
import { StudioSegmentedControl } from '../../ui/StudioSegmentedControl';

interface PreferencesStorageSectionProps {
  storageActions?: WorkspaceStorageActions;
}

export function PreferencesStorageSection({
  storageActions,
}: PreferencesStorageSectionProps) {
  const { locale, tr } = useUiLocale();
  const [quota, setQuota] = useState<StorageQuotaStatus | null>(null);
  const [breakdown, setBreakdown] = useState<WorkspaceStorageBreakdown | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [cacheCount, setCacheCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Backup import preview state
  const [parsedBackup, setParsedBackup] = useState<ParsedWorkspaceBackup | null>(null);
  const [backupFileName, setBackupFileName] = useState<string>('');
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoreStrategy, setRestoreStrategy] = useState<WorkspaceRestoreStrategy>('merge');
  const [restorePrefs, setRestorePrefs] = useState(true);
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const [nextQuota, nextBreakdown] = await Promise.all([
        readStorageQuotaStatus(),
        storageActions ? storageActions.getStorageBreakdown() : Promise.resolve(null),
      ]);
      setQuota(nextQuota);
      setBreakdown(nextBreakdown);
      setCacheCount(storageActions ? storageActions.getCompileCacheEntryCount() : 0);
    } finally {
      setLoading(false);
    }
  }, [storageActions]);

  useEffect(() => {
    void refreshMetrics();
  }, [refreshMetrics]);

  const handleRequestPersist = async () => {
    setBusyAction('persist');
    try {
      const res = await requestPersistentStorage();
      await refreshMetrics();
      setStatusMessage(
        res.granted
          ? tr('Persistent storage protection is now active.', 'تم تفعيل حماية التخزين الدائم بنجاح.')
          : tr(
              'Standard storage mode is active. Use the Windows desktop app (.exe) or export .mft backups for permanent local storage.',
              'وضع التخزين القياسي نشط حالياً. استخدم نسخة سطح المكتب لويندوز (.exe) أو صدّر نسخاً احتياطية (.mft) لحفظ دائم.',
            ),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportBackup = async () => {
    if (!storageActions) return;
    setBusyAction('export');
    setBackupError(null);
    try {
      const summary = await storageActions.exportFullWorkspaceBackup();
      setStatusMessage(
        tr(
          `Downloaded ${summary.filename} (${formatBytesCompact(summary.byteLength)}).`,
          `تم تنزيل ${summary.filename} (${formatBytesCompact(summary.byteLength)}).`,
        ),
      );
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : tr('Failed to create workspace backup.', 'تعذر إنشاء النسخة الاحتياطية الشاملة.'),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleBackupFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupError(null);
    setParsedBackup(null);
    setConfirmReplaceChecked(false);
    setRestoreStrategy('merge');

    try {
      const text = await file.text();
      const parsed = await parseWorkspaceBackupJson(text);
      if (!parsed.ok) {
        setBackupError(locale === 'ar' ? parsed.errorAr : parsed.errorEn);
        return;
      }
      setBackupFileName(file.name);
      setParsedBackup(parsed);
    } catch {
      setBackupError(
        tr('Could not read the selected backup file.', 'تعذرت قراءة ملف النسخة الاحتياطية المحدد.'),
      );
    }
  };

  const handleExecuteRestore = async () => {
    if (!storageActions || !parsedBackup) return;
    if (restoreStrategy === 'replace' && !confirmReplaceChecked) return;

    setBusyAction('restore');
    setBackupError(null);
    try {
      const summary = await storageActions.restoreFullWorkspaceBackup(
        parsedBackup.envelope,
        restoreStrategy,
        restorePrefs,
      );
      setParsedBackup(null);
      setBackupFileName('');
      setConfirmReplaceChecked(false);
      await refreshMetrics();
      setStatusMessage(
        restoreStrategy === 'merge'
          ? tr(
              `Merged ${summary.addedProjects} project(s) (${summary.renamedProjects} renamed to avoid overwrite).`,
              `تم دمج ${summary.addedProjects} مشروعاً (${summary.renamedProjects} أعيدت تسميتها لمنع الاستبدال).`,
            )
          : tr(
              `Replaced workspace with ${summary.addedProjects} project(s) and ${summary.addedSnapshots} snapshot(s).`,
              `تم استبدال مساحة العمل بـ ${summary.addedProjects} مشروعاً و${summary.addedSnapshots} لقطة.`,
            ),
      );
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : tr('Workspace restore failed.', 'تعذرت استعادة النسخة الاحتياطية.'),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePruneSnapshots = async () => {
    if (!storageActions) return;
    setBusyAction('prune');
    try {
      const res = await storageActions.pruneAllSnapshots(1);
      await refreshMetrics();
      setStatusMessage(
        res.deletedCount > 0
          ? tr(
              `Pruned ${res.deletedCount} older snapshot(s).`,
              `تم تنظيف ${res.deletedCount} لقطة قديمة.`,
            )
          : tr(
              'All projects already keep at most 1 snapshot.',
              'جميع المشاريع تحتفظ بالفعل بلقطة واحدة على الأكثر.',
            ),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearCompileCache = () => {
    if (!storageActions) return;
    const cleared = storageActions.clearCompileCache();
    setCacheCount(0);
    setStatusMessage(
      cleared > 0
        ? tr(
            `Cleared ${cleared} cached font compilation(s).`,
            `تم تفريغ ${cleared} نسخة مجمّعة من الذاكرة المؤقتة.`,
          )
        : tr('Compile cache is already empty.', 'الذاكرة المؤقتة للتجميع فارغة بالفعل.'),
    );
  };

  const usagePercent = quota?.usagePercent ?? null;
  const barWidth = usagePercent !== null ? Math.max(2, Math.min(100, usagePercent)) : 0;

  return (
    <div className="space-y-4" data-testid="prefs-storage-section">
      {/* 1. Storage Quota & Persistent Protection */}
      <section
        className={`bg-surface-base border p-3.5 space-y-3 ${
          quota?.warningActive ? 'border-status-warn' : 'border-line-subtle'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <HardDrives weight="duotone" className="w-4 h-4 text-accent-primary shrink-0" />
            <span className="text-xs font-semibold text-ink-bright">
              {tr('Local Browser Storage Quota', 'حصة التخزين المحلي للمتصفح')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {quota?.persisted ? (
              <span
                data-testid="storage-persisted-badge"
                className="h-6 px-2 inline-flex items-center gap-1 text-[10px] font-medium bg-surface-elevated border border-accent-primary/40 text-accent-primary"
              >
                <ShieldCheck weight="fill" className="w-3 h-3" />
                <span>{tr('Persistent Storage Active', 'التخزين الدائم مفعّل')}</span>
              </span>
            ) : (
              <button
                type="button"
                data-testid="storage-request-persist-btn"
                disabled={busyAction !== null}
                onClick={() => void handleRequestPersist()}
                className="h-6 px-2 inline-flex items-center gap-1 text-[10px] studio-btn cursor-pointer"
              >
                <ShieldCheck weight="regular" className="w-3 h-3 text-accent-primary" />
                <span>{tr('Enable Persistent Storage', 'تفعيل التخزين الدائم')}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="storage-refresh-btn"
              disabled={loading}
              onClick={() => void refreshMetrics()}
              aria-label={tr('Refresh storage metrics', 'تحديث قراءة التخزين')}
              className="w-6 h-6 inline-flex items-center justify-center studio-btn cursor-pointer"
            >
              <ArrowClockwise weight="bold" className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Usage Meter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums" dir="ltr">
            <span className="text-ink-primary">
              {quota?.usageBytes !== null && quota?.usageBytes !== undefined
                ? formatBytesCompact(quota.usageBytes)
                : formatBytesCompact(breakdown?.totalEstimatedBytes ?? 0)}{' '}
              {quota?.quotaBytes ? `/ ${formatBytesCompact(quota.quotaBytes)}` : ''}
            </span>
            <span className={quota?.warningActive ? 'text-status-warn font-semibold' : 'text-ink-muted'}>
              {usagePercent !== null
                ? `${usagePercent.toFixed(1)}%`
                : tr('Estimated local footprint', 'الحجم التقديري المحلي')}
            </span>
          </div>
          <div className="h-2 w-full bg-surface-well border border-line-default overflow-hidden">
            <div
              className={`h-full transition-all ${
                quota?.warningActive ? 'bg-status-warn' : 'bg-accent-primary'
              }`}
              style={{ width: `${usagePercent !== null ? barWidth : 8}%` }}
            />
          </div>
          {quota?.warningActive && (
            <div className="flex items-center gap-1.5 text-[11px] text-status-warn pt-0.5">
              <Warning weight="fill" className="w-3.5 h-3.5 shrink-0" />
              <span>
                {tr(
                  'Browser storage exceeded 80%. Export a full backup and prune old snapshots.',
                  'تجاوز استهلاك المساحة 80%. يُنصح بتصدير نسخة احتياطية شاملة وتنظيف اللقطات القديمة.',
                )}
              </span>
            </div>
          )}
        </div>

        {/* Summary Tiles */}
        {breakdown && (
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="bg-surface-panel border border-line-default px-2.5 py-1.5">
              <div className="text-[10px] text-ink-muted">{tr('Projects Data', 'بيانات المشاريع')}</div>
              <div dir="ltr" className="text-xs font-mono tabular-nums font-semibold text-ink-bright">
                {formatBytesCompact(breakdown.totalProjectBytes)} ({breakdown.totalProjects})
              </div>
            </div>
            <div className="bg-surface-panel border border-line-default px-2.5 py-1.5">
              <div className="text-[10px] text-ink-muted">{tr('Snapshots', 'نقاط الاسترجاع')}</div>
              <div dir="ltr" className="text-xs font-mono tabular-nums font-semibold text-ink-bright">
                {formatBytesCompact(breakdown.totalSnapshotsBytes)} ({breakdown.totalSnapshots})
              </div>
            </div>
            <div className="bg-surface-panel border border-line-default px-2.5 py-1.5">
              <div className="text-[10px] text-ink-muted">{tr('Tracing Images', 'صور التتبع')}</div>
              <div dir="ltr" className="text-xs font-mono tabular-nums font-semibold text-ink-bright">
                {formatBytesCompact(breakdown.totalTracingImagesBytes)}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Full Workspace Backup & Restore */}
      <section className="bg-surface-base border border-line-subtle p-3.5 space-y-3">
        <div>
          <div className="text-xs font-semibold text-ink-bright">
            {tr('Full Workspace Backup & Restore', 'النسخ الاحتياطي الشامل والاستعادة')}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            {tr(
              `Exports every font project, snapshot, and studio preference into one SHA-256 verified ${WORKSPACE_BACKUP_FILE_EXTENSION} archive.`,
              `يصدّر جميع المشاريع واللقطات وتفضيلات التطبيق في ملف واحد موثّق ببصمة SHA-256 بصيغة ${WORKSPACE_BACKUP_FILE_EXTENSION}.`,
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="storage-export-backup-btn"
            disabled={!storageActions || busyAction !== null}
            onClick={() => void handleExportBackup()}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs studio-btn-primary cursor-pointer"
          >
            <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
            <span>
              {tr(
                'Export Full Backup (.maharif-backup)',
                'تصدير نسخة احتياطية شاملة (.maharif-backup)',
              )}
            </span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".maharif-backup,.json,application/json"
            data-testid="storage-import-backup-input"
            onChange={(e) => void handleBackupFileSelected(e)}
            className="hidden"
          />
          <button
            type="button"
            data-testid="storage-import-backup-btn"
            disabled={!storageActions || busyAction !== null}
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs studio-btn-elevated cursor-pointer"
          >
            <UploadSimple weight="bold" className="w-3.5 h-3.5 text-accent-primary" />
            <span>{tr('Restore from Backup', 'استعادة من نسخة شاملة')}</span>
          </button>
        </div>

        {backupError && (
          <div
            data-testid="storage-backup-error"
            className="p-2.5 bg-status-danger-surface border border-status-danger-border text-[11px] text-status-danger-soft"
          >
            {backupError}
          </div>
        )}

        {parsedBackup && (
          <div
            data-testid="storage-backup-preview"
            className="p-3 bg-surface-panel border border-line-strong space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-bright">
                <CheckCircle weight="fill" className="w-4 h-4 text-accent-primary shrink-0" />
                <span className="truncate">{backupFileName}</span>
              </div>
              <span dir="ltr" className="text-[10px] font-mono text-accent-primary">
                SHA-256 OK · {parsedBackup.envelope.projects.length} {tr('projects', 'مشاريع')} ·{' '}
                {parsedBackup.envelope.snapshots.length} {tr('snapshots', 'لقطات')}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-ink-secondary">
                {tr('Restore Strategy', 'استراتيجية الاستعادة')}
              </span>
              <StudioSegmentedControl<WorkspaceRestoreStrategy>
                ariaLabel={tr('Restore Strategy', 'استراتيجية الاستعادة')}
                size="sm"
                value={restoreStrategy}
                onChange={(val) => {
                  setRestoreStrategy(val);
                  setConfirmReplaceChecked(false);
                }}
                options={[
                  {
                    value: 'merge',
                    label: tr('Smart Merge (Safe)', 'دمج ذكي (آمن)'),
                    testId: 'storage-strategy-merge',
                  },
                  {
                    value: 'replace',
                    label: tr('Full Replace', 'استبدال كامل'),
                    testId: 'storage-strategy-replace',
                  },
                ]}
              />
            </div>

            <p className="text-[11px] text-ink-muted leading-relaxed">
              {restoreStrategy === 'merge'
                ? tr(
                    'Adds imported projects alongside your current library. Any matching project ID is cloned with a new ID so zero existing work is overwritten.',
                    'يضيف المشاريع المستوردة إلى جانب مكتبتك الحالية، ويعيد تسمية أي معرّف متطابق تلقائياً دون المساس بأي مشروع حالي.',
                  )
                : tr(
                    'Replaces every local project and snapshot with this backup. An emergency backup of your current workspace will be downloaded automatically first.',
                    'يستبدل جميع المشاريع واللقطات الحالية بمحتوى هذه النسخة. سيتم تنزيل نسخة طوارئ من عملك الحالي تلقائياً قبل الاستبدال.',
                  )}
            </p>

            <label className="flex items-center gap-2 text-[11px] text-ink-primary cursor-pointer">
              <StudioCheckbox
                checked={restorePrefs}
                onChange={(e) => setRestorePrefs(e.target.checked)}
              />
              <span>{tr('Also restore Studio Preferences', 'استعادة تفضيلات التطبيق العامة أيضاً')}</span>
            </label>

            {restoreStrategy === 'replace' && (
              <label className="flex items-center gap-2 text-[11px] text-status-warn font-medium cursor-pointer">
                <StudioCheckbox
                  data-testid="storage-confirm-replace-checkbox"
                  checked={confirmReplaceChecked}
                  onChange={(e) => setConfirmReplaceChecked(e.target.checked)}
                />
                <span>
                  {tr(
                    'I understand this replaces all current local projects.',
                    'أؤكد استبدال جميع المشاريع المحلية الحالية بهذه النسخة.',
                  )}
                </span>
              </label>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                data-testid="storage-execute-restore-btn"
                disabled={
                  busyAction !== null ||
                  (restoreStrategy === 'replace' && !confirmReplaceChecked)
                }
                onClick={() => void handleExecuteRestore()}
                className="h-7 px-3 text-[11px] studio-btn-primary cursor-pointer disabled:opacity-45"
              >
                {restoreStrategy === 'merge'
                  ? tr('Apply Smart Merge', 'تنفيذ الدمج الذكي')
                  : tr('Confirm Full Replace', 'تأكيد الاستبدال الكامل')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setParsedBackup(null);
                  setConfirmReplaceChecked(false);
                }}
                className="h-7 px-2.5 text-[11px] studio-btn cursor-pointer"
              >
                {tr('Cancel', 'إلغاء')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Per-Project Breakdown & Hygiene Maintenance */}
      <section className="bg-surface-base border border-line-subtle p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-ink-bright">
            {tr('Projects & Maintenance', 'تفصيل المشاريع وصيانة التخزين')}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="storage-prune-snapshots-btn"
              disabled={!storageActions || busyAction !== null}
              onClick={() => void handlePruneSnapshots()}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11px] studio-btn cursor-pointer"
            >
              <Trash weight="regular" className="w-3.5 h-3.5 text-status-warn" />
              <span>{tr('Prune Old Snapshots', 'تنظيف اللقطات القديمة')}</span>
            </button>
            <button
              type="button"
              data-testid="storage-clear-cache-btn"
              disabled={!storageActions}
              onClick={handleClearCompileCache}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 text-[11px] studio-btn cursor-pointer"
            >
              <Broom weight="regular" className="w-3.5 h-3.5 text-accent-primary" />
              <span>
                {tr('Clear Compile Cache', 'تفريغ ذاكرة التجميع')}
                {cacheCount > 0 ? ` (${cacheCount})` : ''}
              </span>
            </button>
          </div>
        </div>

        <div className="border border-line-default overflow-x-auto">
          <table className="w-full text-[11px] border-collapse" data-testid="storage-breakdown-table">
            <thead>
              <tr className="bg-surface-hover border-b border-line-default text-ink-secondary">
                <th className="text-start font-medium px-2.5 py-1.5">
                  {tr('Project', 'المشروع')}
                </th>
                <th className="text-end font-medium px-2.5 py-1.5">
                  {tr('Project Size', 'حجم المشروع')}
                </th>
                <th className="text-end font-medium px-2.5 py-1.5">
                  {tr('Snapshots', 'اللقطات')}
                </th>
                <th className="text-end font-medium px-2.5 py-1.5">
                  {tr('Total', 'الإجمالي')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle/70">
              {breakdown && breakdown.entries.length > 0 ? (
                breakdown.entries.map((entry) => (
                  <tr key={entry.projectId} className="hover:bg-surface-hover/50">
                    <td className="px-2.5 py-1.5 text-ink-primary font-medium">
                      <div className="truncate max-w-[200px]">
                        {entry.familyName}{' '}
                        <span className="text-ink-muted font-normal">{entry.styleName}</span>
                      </div>
                    </td>
                    <td dir="ltr" className="px-2.5 py-1.5 text-end font-mono tabular-nums text-ink-secondary">
                      {formatBytesCompact(entry.projectBytes)}
                    </td>
                    <td dir="ltr" className="px-2.5 py-1.5 text-end font-mono tabular-nums text-ink-secondary">
                      {entry.snapshotCount} · {formatBytesCompact(entry.snapshotsBytes)}
                    </td>
                    <td dir="ltr" className="px-2.5 py-1.5 text-end font-mono tabular-nums text-ink-bright font-semibold">
                      {formatBytesCompact(entry.totalBytes)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="px-2.5 py-3 text-center text-ink-muted">
                    {loading
                      ? tr('Analyzing local storage…', 'جارٍ تحليل التخزين المحلي…')
                      : tr('No local projects stored yet.', 'لا توجد مشاريع محلية مخزنة بعد.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {statusMessage && (
          <div
            data-testid="storage-status-message"
            className="text-[11px] text-accent-primary font-medium"
          >
            {statusMessage}
          </div>
        )}
      </section>
    </div>
  );
}
