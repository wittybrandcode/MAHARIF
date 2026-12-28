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
        bodyClassName="p-5 bg-surface-base"
        footerClassName="justify-end"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              onClick={onCloseRename}
              className="h-8 px-3.5 text-xs studio-btn rounded-none cursor-pointer"
            >
              {tr('Cancel', 'إلغاء')}
            </button>
            <button
              type="submit"
              form="rename-project-form"
              className="h-8 px-4 text-xs studio-btn-primary rounded-none cursor-pointer"
            >
              {tr('Save Name', 'حفظ الاسم')}
            </button>
          </div>
        }
      >
        <form id="rename-project-form" onSubmit={onSubmitRename} className="space-y-3.5">
          <div>
            <label htmlFor="rename-family" className="block text-xs text-ink-secondary mb-1.5">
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
            <label htmlFor="rename-style" className="block text-xs text-ink-secondary mb-1.5">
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
        panelClassName="max-w-sm"
        bodyClassName="p-5 bg-surface-base"
        footerClassName="justify-end"
        footer={
          deleteTarget ? (
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                onClick={onCloseDelete}
                className="h-8 px-3.5 text-xs studio-btn rounded-none cursor-pointer"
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
                className="h-8 px-4 text-xs studio-btn-danger rounded-none cursor-pointer"
              >
                {tr('Delete', 'حذف')}
              </button>
            </div>
          ) : undefined
        }
      >
        {deleteTarget ? (
          <p className="text-xs text-ink-secondary leading-relaxed">
            {tr(
              `Removes ${deleteTarget.glyphs.length} glyph slots permanently. This action cannot be undone.`,
              `سيتم حذف ${deleteTarget.glyphs.length} خانة حرف نهائياً ولا يمكن التراجع عن هذا الإجراء.`,
            )}
          </p>
        ) : null}
      </StudioModal>
    </>
  );
}
