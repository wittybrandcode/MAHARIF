import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  ArrowCounterClockwise,
  ClockCounterClockwise,
  Plus,
  ShieldCheck,
  Trash,
  X,
} from '@phosphor-icons/react';
import type { FontProject, ProjectSnapshot } from '../domain/types';
import { useUiLocale } from '../i18n/uiLocale';
import { StudioTooltip } from './StudioTooltip';
import { StudioCheckbox } from './ui/StudioCheckbox';
import { STUDIO_TEXT_INPUT_BASE } from './ui/studioFieldClasses';

interface ProjectSnapshotsModalProps {
  open: boolean;
  project: FontProject | null;
  snapshots: ProjectSnapshot[];
  loading?: boolean;
  onClose: () => void;
  onCreateSnapshot: (label: string, projectId: string) => Promise<ProjectSnapshot | null>;
  onRestoreSnapshot: (snapshotId: string, createSafetyBackup: boolean) => Promise<boolean>;
  onDeleteSnapshot: (snapshotId: string, projectId: string) => Promise<void>;
}

export function ProjectSnapshotsModal({
  open,
  project,
  snapshots,
  loading = false,
  onClose,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: ProjectSnapshotsModalProps) {
  const { locale, tr } = useUiLocale();
  const [label, setLabel] = useState('');
  const [createSafetyBackup, setCreateSafetyBackup] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(dialogRef, open && Boolean(project));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !project) return null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (creating) return;
    const defaultLabel = `${project.metadata.familyName} · ${new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    setCreating(true);
    try {
      await onCreateSnapshot(label.trim() || defaultLabel, project.id);
      setLabel('');
    } finally {
      setCreating(false);
    }
  };

  const handleRestore = async (snapshotId: string) => {
    setBusyId(snapshotId);
    try {
      const ok = await onRestoreSnapshot(snapshotId, createSafetyBackup);
      if (ok) {
        onClose();
      }
    } finally {
      setBusyId(null);
    }
  };

  const formatReason = (reason: ProjectSnapshot['reason']) => {
    switch (reason) {
      case 'auto_before_batch':
        return tr('Auto · Batch Import', 'تلقائي · استيراد جماعي');
      case 'auto_before_restore':
        return tr('Auto · Pre-Restore', 'تلقائي · قبل الاستعادة');
      default:
        return tr('Manual', 'يدوي');
    }
  };

  return (
    <div
      ref={dialogRef}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="snapshots-modal-title"
      data-testid="project-snapshots-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-[#1A1E26] border border-white/[0.11] rounded-[12px] shadow-[0_24px_64px_rgba(0,0,0,0.62)] overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#181C24] border-b border-white/[0.07]">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClockCounterClockwise weight="regular" className="w-4 h-4 text-[#9AA2B1] shrink-0" />
            <div className="min-w-0">
              <h2
                id="snapshots-modal-title"
                className="text-sm font-semibold text-[#ECEFF4] truncate"
              >
                {tr('Snapshots', 'نقاط الاسترجاع')}
              </h2>
              <p className="text-[11px] text-[#8E95A2] font-mono truncate">
                {project.metadata.familyName} {project.metadata.styleName}
              </p>
            </div>
          </div>
          <StudioTooltip label={tr('Close', 'إغلاق')} side={locale === 'ar' ? 'right' : 'left'}>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Close snapshots modal', 'إغلاق نافذة نقاط الاسترجاع')}
              className="studio-btn p-1.5 cursor-pointer"
            >
              <X weight="bold" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>

        {/* Create Snapshot Form */}
        <form
          onSubmit={handleCreate}
          className="px-5 py-3.5 bg-[#14171D] border-b border-white/[0.07] flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            data-testid="snapshot-label-input"
            placeholder={tr(
              'Snapshot note (e.g. Before adjusting Kaf)…',
              'وصف اللقطة (مثال: قبل تعديل حرف الكاف)…',
            )}
            aria-label={tr('Snapshot label', 'وصف نقطة الاسترجاع')}
            className={`flex-1 min-w-[200px] px-3 py-1.5 text-xs ${STUDIO_TEXT_INPUT_BASE}`}
          />
          <button
            type="submit"
            disabled={creating}
            data-testid="snapshot-create-btn"
            className="studio-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus weight="bold" className="w-3.5 h-3.5" />
            <span>{creating ? tr('Saving…', 'جارٍ الحفظ…') : tr('Save Snapshot', 'حفظ نقطة استرجاع')}</span>
          </button>
        </form>

        {/* Restore Safety Option */}
        <div className="px-5 py-2 bg-[#181C24] border-b border-white/[0.07] flex items-center justify-between gap-3 text-[11px] text-[#9AA2B1]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <StudioCheckbox
              checked={createSafetyBackup}
              onChange={(e) => setCreateSafetyBackup(e.target.checked)}
            />
            <ShieldCheck weight="regular" className="w-3.5 h-3.5 text-[#8CC63F]" />
            <span>
              {tr('Safety backup before restore', 'نسخة احتياطية قبل الاستعادة')}
            </span>
          </label>
          <span dir="ltr" className="font-mono tabular-nums text-[#7C8596]">
            {snapshots.length} / 10
          </span>
        </div>

        {/* Snapshot History List */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] bg-[#14171D]">
          {loading ? (
            <div className="py-10 text-center text-xs text-[#8E95A2]">
              {tr('Loading…', 'جارٍ التحميل…')}
            </div>
          ) : snapshots.length === 0 ? (
            <div className="py-10 px-6 text-center text-xs text-[#8E95A2]">
              {tr('No snapshots yet', 'لا توجد نقاط استرجاع بعد')}
            </div>
          ) : (
            snapshots.map((snap) => (
              <div
                key={snap.id}
                data-testid={`snapshot-row-${snap.id}`}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-[#ECEFF4] truncate">
                      {snap.label}
                    </span>
                    <span className="text-[11px] font-mono text-[#8E95A2]">
                      · {formatReason(snap.reason)}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[#7C8596]">
                    {new Date(snap.createdAt).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    {new Date(snap.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                    {' · '}
                    {snap.outlinedCount}/{snap.glyphCount} {tr('outlined', 'مرسوم')}
                    {' · '}
                    {snap.kerningPairCount} {tr('kern', 'كيرننغ')}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === snap.id}
                    onClick={() => void handleRestore(snap.id)}
                    data-testid={`snapshot-restore-${snap.id}`}
                    aria-label={`Restore snapshot ${snap.label}`}
                    className="studio-btn-elevated inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <ArrowCounterClockwise weight="bold" className="w-3 h-3" />
                    <span>{busyId === snap.id ? tr('Restoring…', 'استعادة…') : tr('Restore', 'استعادة')}</span>
                  </button>
                  <StudioTooltip label={tr('Delete Snapshot', 'حذف اللقطة')} side="top">
                    <button
                      type="button"
                      onClick={() => void onDeleteSnapshot(snap.id, project.id)}
                      data-testid={`snapshot-delete-${snap.id}`}
                      aria-label={`Delete snapshot ${snap.label}`}
                      className="studio-btn-danger p-1.5 transition-colors cursor-pointer"
                    >
                      <Trash weight="regular" className="w-3.5 h-3.5" />
                    </button>
                  </StudioTooltip>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
