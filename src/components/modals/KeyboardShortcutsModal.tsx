import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, MagnifyingGlass } from '@phosphor-icons/react';
import {
  SHORTCUT_CATEGORIES,
  filterKeyboardShortcuts,
} from '../../domain/keyboardShortcuts';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioEmptyState } from '../ui/StudioEmptyState';
import { StudioModal } from '../ui/StudioModal';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  const { locale, tr, t } = useUiLocale();
  const isRtl = locale === 'ar';
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
  }, [open]);

  const filtered = useMemo(
    () => filterKeyboardShortcuts(query, locale),
    [query, locale],
  );

  return (
    <StudioModal
      open={open}
      onClose={onClose}
      initialFocusRef={searchInputRef}
      dir={isRtl ? 'rtl' : 'ltr'}
      titleId="keyboard-shortcuts-title"
      title={tr('Keyboard Shortcuts Reference', 'دليل اختصارات لوحة المفاتيح')}
      icon={<Keyboard weight="fill" className="w-4 h-4" />}
      headerActions={
        <span
          dir="ltr"
          className="px-1.5 py-0.5 text-[10px] font-mono bg-surface-base border border-white/[0.08] text-accent-soft"
        >
          ?
        </span>
      }
      closeLabel={tr('Close shortcuts reference', 'إغلاق دليل الاختصارات')}
      closeButtonTestId="shortcuts-modal-close-btn"
      testId="keyboard-shortcuts-modal"
      panelClassName="max-w-[740px] max-h-[85vh]"
      footer={
        <>
          <span className="text-[11.5px] text-ink-muted">
            {tr(
              'Tip: Press ? anytime outside text fields to toggle this guide.',
              'تلميح: اضغط ? في أي وقت خارج حقول الكتابة لفتح أو إغلاق هذا الدليل.',
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 text-xs studio-btn-primary cursor-pointer"
          >
            {t('common.close')}
          </button>
        </>
      }
    >

        {/* Search Strip */}
        <div className="px-5 py-2.5 bg-surface-base border-b border-white/[0.07] flex items-center gap-2.5 shrink-0">
          <div className="relative flex-1">
            <MagnifyingGlass
              weight="bold"
              className={`w-3.5 h-3.5 text-ink-muted pointer-events-none absolute top-1/2 -translate-y-1/2 ${
                isRtl ? 'right-2.5' : 'left-2.5'
              }`}
            />
            <input
              ref={searchInputRef}
              type="text"
              data-testid="shortcuts-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr(
                'Search shortcuts by tool, action, or key (e.g. Grid, Spine, Ctrl+K)…',
                'ابحث عن اختصار بالأداة أو الوظيفة أو المفتاح (مثل: الشبكة، سبلاين، Ctrl+K)…',
              )}
              className={`w-full h-[30px] bg-surface-input border border-white/[0.08] focus:border-accent-primary focus:outline-none text-xs text-ink-primary placeholder:text-ink-dim rounded-none ${
                isRtl ? 'pr-8 pl-3' : 'pl-8 pr-3'
              }`}
            />
          </div>
          <span
            dir="ltr"
            data-testid="shortcuts-match-count"
            className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0"
          >
            {filtered.length}
          </span>
        </div>

        {/* Categorized Shortcuts Grid */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent-primary/50">
          {filtered.length === 0 ? (
            <StudioEmptyState
              compact
              icon={<MagnifyingGlass weight="bold" className="w-4 h-4" />}
              title={tr('No shortcuts match your search.', 'لا توجد اختصارات مطابقة لبحثك.')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SHORTCUT_CATEGORIES.map((category) => {
                const items = filtered.filter((entry) => entry.category === category.id);
                if (items.length === 0) return null;
                return (
                  <section
                    key={category.id}
                    className="bg-surface-base border border-line-subtle flex flex-col"
                  >
                    <div className="px-3 py-2 bg-[#1F232B] border-b border-line-subtle text-[11px] font-bold text-ink-primary">
                      {tr(category.titleEn, category.titleAr)}
                    </div>
                    <div className="divide-y divide-surface-raised">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          data-testid={`shortcut-row-${item.id}`}
                          className="px-3 py-2 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink-primary">
                              {tr(item.labelEn, item.labelAr)}
                            </div>
                            <div className="text-[10.5px] text-ink-muted leading-snug mt-0.5">
                              {tr(item.descriptionEn, item.descriptionAr)}
                            </div>
                          </div>

                          <div
                            dir="ltr"
                            className="flex items-center gap-1 shrink-0 pt-0.5"
                          >
                            {item.keys.map((token, idx) =>
                              token === '/' ? (
                                <span
                                  key={`${item.id}_k_${idx}`}
                                  className="text-[10px] font-mono text-ink-dim"
                                >
                                  /
                                </span>
                              ) : (
                                <kbd
                                  key={`${item.id}_k_${idx}`}
                                  className="px-1.5 py-0.5 min-w-[22px] text-center bg-surface-input border border-white/[0.1] text-[10px] font-mono text-accent-soft whitespace-nowrap"
                                >
                                  {token}
                                </kbd>
                              ),
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
    </StudioModal>
  );
}
