import type { FormEvent } from 'react';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { STUDIO_TEXT_INPUT_CLASS } from '../ui/studioFieldClasses';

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
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-project-title"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
        >
          <div className="w-full max-w-md bg-[#1A1E26] border border-white/[0.11] rounded-[12px] shadow-[0_24px_64px_rgba(0,0,0,0.6)] p-5 space-y-4">
            <h2 id="rename-project-title" className="text-sm font-semibold text-[#F2F5FA]">
              {tr('Rename Font Project', 'إعادة تسمية مشروع الخط')}
            </h2>
            <form onSubmit={onSubmitRename} className="space-y-3.5">
              <div>
                <label htmlFor="rename-family" className="block text-xs text-[#A8B0BE] mb-1">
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
                <label htmlFor="rename-style" className="block text-xs text-[#A8B0BE] mb-1">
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
              {renameError && <p className="text-xs text-[#FECACA]">{renameError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onCloseRename}
                  className="px-3.5 py-1.5 text-xs studio-btn rounded-[5px] cursor-pointer"
                >
                  {tr('Cancel', 'إلغاء')}
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs studio-btn-primary rounded-[5px] cursor-pointer"
                >
                  {tr('Save Name', 'حفظ الاسم')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-title"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
        >
          <div className="w-full max-w-sm bg-[#1A1E26] border border-white/[0.11] rounded-[12px] shadow-[0_24px_64px_rgba(0,0,0,0.6)] p-5 space-y-4">
            <h2 id="delete-project-title" className="text-sm font-semibold text-[#F2F5FA]">
              {tr(
                `Delete "${deleteTarget.metadata.familyName} ${deleteTarget.metadata.styleName}"?`,
                `حذف "${deleteTarget.metadata.familyName} ${deleteTarget.metadata.styleName}"؟`,
              )}
            </h2>
            <p className="text-xs text-[#A8B0BE]">
              {tr(
                `Removes ${deleteTarget.glyphs.length} slots permanently.`,
                `سيتم حذف ${deleteTarget.glyphs.length} خانة نهائياً.`,
              )}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onCloseDelete}
                className="px-3.5 py-1.5 text-xs studio-btn rounded-[5px] cursor-pointer"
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
                className="px-3.5 py-1.5 text-xs studio-btn-danger rounded-[5px] cursor-pointer"
              >
                {tr('Delete', 'حذف')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
