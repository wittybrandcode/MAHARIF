import { Check, Copy, Plus, Trash } from '@phosphor-icons/react';
import type { KerningClass } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { STUDIO_TEXT_INPUT_COMPACT_CLASS } from '../ui/studioFieldClasses';

interface KerningClassesBuilderProps {
  classes: KerningClass[];
  newClassName: string;
  newClassMembers: string;
  feaSnippet: string;
  copiedFea: boolean;
  onClassNameChange: (val: string) => void;
  onClassMembersChange: (val: string) => void;
  onCreateClass: () => void;
  onRemoveClass: (id: string) => void;
  onCopyFea: () => void;
}

export function KerningClassesBuilder({
  classes,
  newClassName,
  newClassMembers,
  feaSnippet,
  copiedFea,
  onClassNameChange,
  onClassMembersChange,
  onCreateClass,
  onRemoveClass,
  onCopyFea,
}: KerningClassesBuilderProps) {
  const { tr } = useUiLocale();

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
      <div className="space-y-2 pb-3 border-b border-line-default">
        <div className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
          {tr('New Kerning Class', 'فئة تقارب جديدة')}
        </div>
        <input
          type="text"
          dir="ltr"
          value={newClassName}
          onChange={(e) => onClassNameChange(e.target.value)}
          placeholder="@alef_right"
          aria-label={tr('Kerning class name', 'اسم فئة التقارب')}
          className={`${STUDIO_TEXT_INPUT_COMPACT_CLASS} font-mono`}
        />
        <input
          type="text"
          dir="ltr"
          value={newClassMembers}
          onChange={(e) => onClassMembersChange(e.target.value)}
          placeholder="alef, alefMadda, alefHamzaAbove"
          aria-label={tr('Kerning class member glyph names', 'أسماء حروف أعضاء الفئة')}
          className={`${STUDIO_TEXT_INPUT_COMPACT_CLASS} font-mono`}
        />
        <button
          type="button"
          onClick={onCreateClass}
          className="studio-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs rounded-none cursor-pointer"
        >
          <Plus weight="fill" className="w-3.5 h-3.5" />
          <span>{tr('Add Class', 'إضافة فئة')}</span>
        </button>
      </div>

      {classes.length > 0 && (
        <div className="space-y-2 pb-3 border-b border-line-default">
          <div className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
            {tr('Defined Classes', 'الفئات المعرّفة')}
          </div>
          <div className="space-y-1.5">
            {classes.map((cls) => (
              <div
                key={cls.id}
                dir="ltr"
                className="p-2 bg-surface-well border border-line-default rounded-none flex items-start justify-between gap-2 text-[11px] font-mono"
              >
                <div className="min-w-0">
                  <div className="text-accent-primary font-semibold truncate">{cls.name}</div>
                  <div className="text-ink-muted truncate">{cls.members.join(' ')}</div>
                </div>
                <button
                  type="button"
                  aria-label={tr(`Delete class ${cls.name}`, `حذف الفئة ${cls.name}`)}
                  onClick={() => onRemoveClass(cls.id)}
                  className="studio-btn p-1 hover:bg-status-danger-surface hover:text-status-danger-soft rounded-none cursor-pointer shrink-0"
                >
                  <Trash weight="fill" className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
            {tr('OpenType FEA (kern)', 'معاينة OpenType FEA (kern)')}
          </span>
          <button
            type="button"
            onClick={onCopyFea}
            className="studio-btn-elevated inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-none cursor-pointer"
          >
            {copiedFea ? (
              <>
                <Check weight="fill" className="w-3 h-3 text-accent-primary" />
                <span>{tr('Copied', 'تم النسخ')}</span>
              </>
            ) : (
              <>
                <Copy weight="fill" className="w-3 h-3" />
                <span>{tr('Copy FEA', 'نسخ FEA')}</span>
              </>
            )}
          </button>
        </div>
        <pre
          dir="ltr"
          data-testid="kern-fea-preview"
          className="p-2.5 bg-surface-well border border-line-default rounded-none text-[10px] font-mono text-ink-secondary overflow-x-auto leading-relaxed text-left"
        >
          {feaSnippet}
        </pre>
      </div>
    </div>
  );
}
