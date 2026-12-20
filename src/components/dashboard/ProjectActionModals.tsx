import type { FormEvent } from 'react';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { STUDIO_TEXT_INPUT_CLASS } from '../ui/studioFieldClasses';
import { StudioModal } from '../ui/StudioModal';

interface ProjectActionModalsProps {
  renameTarget: FontProject | null;
  renameFamily: string;
  renameStyle: string;
  renameError: string;
  deleteTarget: FontProject | null;
  onSetRenameFamily: (val: string) => void;
  onSetRenameStyle: (val: string) => void;
  onSubmitRename: (e: FormEvent) => void;
  onCloseRename: () => void;
  onConfirmDelete: (projectId: string) => Promise<void>;
  onCloseDelete: () => void;
}

export function ProjectActionModals({
  renameTarget,
  renameFamily,
  renameStyle,
  renameError,
  deleteTarget,
  onSetRenameFamily,
  onSetRenameStyle,
  onSubmitRename,
  onCloseRename,
  onConfirmDelete,
  onCloseDelete,
}: ProjectActionModalsProps) {
  const { locale, tr } = useUiLocale();

  return (
    <>
      <StudioModal
        open={Boolean(renameTarget)}
        onClose={onCloseRename}
        size="sm"
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        title={tr('Rename Font Project', 'إعادة تسمية مشروع الخط')}
        closeLabel={tr('Close', 'إغلاق')}
        overlayClassName="bg-black/70 backdrop-blur-[2px]"
        panelClassName="bg-surface-panel border-white/[0.11] rounded-none shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
        bodyClassName="p-5"
      >
        <form onSubmit={onSubmitRename} className="space-y-3.5">
          <div>
            <label htmlFor="rename-family" className="block text-xs text-ink-secondary mb-1">
              {tr('Family Name', 'اسم العائلة')}
            </label>
            <input
              id="rename-family"
              type="text"
              dir="auto"
              value={renameFamily}
              onChange={(e) => onSetRenameFamily(e.target.value)}
              className={STUDIO_TEXT_INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="rename-style" className="block text-xs text-ink-secondary mb-1">
              {tr('Style Name', 'النمط / الوزن')}
            </label>
            <input
              id="rename-style"
              type="text"
              dir="auto"
              value={renameStyle}
              onChange={(e) => onSetRenameStyle(e.target.value)}
              className={STUDIO_TEXT_INPUT_CLASS}
            />
          </div>
          {renameError && <p className="text-xs text-status-danger-soft">{renameError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCloseRename}
              className="px-3.5 py-1.5 text-xs studio-btn rounded-none cursor-pointer"
            >
              {tr('Cancel', 'إلغاء')}
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 text-xs studio-btn-primary rounded-none cursor-pointer"
            >
              {tr('Save Name', 'حفظ الاسم')}
            </button>
          </div>
        </form>
      </StudioModal>

      <StudioModal
        open={Boolean(deleteTarget)}
        onClose={onCloseDelete}
        size="sm"
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        title={
          deleteTarget
            ? tr(
                `Delete "${deleteTarget.metadata.familyName} ${deleteTarget.metadata.styleName}"?`,
                `حذف "${deleteTarget.metadata.familyName} ${deleteTarget.metadata.styleName}"؟`,
              )
            : ''
        }
        closeLabel={tr('Close', 'إغلاق')}
        overlayClassName="bg-black/70 backdrop-blur-[2px]"
        panelClassName="max-w-sm bg-surface-panel border-white/[0.11] rounded-none shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
        bodyClassName="p-5 space-y-4"
      >
        {deleteTarget ? (
          <>
            <p className="text-xs text-ink-secondary">
              {tr(
                `Removes ${deleteTarget.glyphs.length} slots permanently.`,
                `سيتم حذف ${deleteTarget.glyphs.length} خانة نهائياً.`,
              )}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onCloseDelete}
                className="px-3.5 py-1.5 text-xs studio-btn rounded-none cursor-pointer"
              >
                {tr('Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = deleteTarget.id;
                  onCloseDelete();
                  await onConfirmDelete(id);
                }}
                className="px-3.5 py-1.5 text-xs studio-btn-danger rounded-none cursor-pointer"
              >
                {tr('Delete', 'حذف')}
              </button>
            </div>
          </>
        ) : null}
      </StudioModal>
    </>
  );
}
