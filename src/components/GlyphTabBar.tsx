import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CaretDown,
  CaretLeft,
  CaretRight,
  GitBranch,
  MagnifyingGlass,
  PenNib,
  Plus,
  X,
} from '@phosphor-icons/react';
import { glyphHasResolvedArtwork } from '../domain/componentResolver';
import { getRelatedArabicFormGlyphs } from '../domain/glyphTabs';
import type { FontProject, GlyphDefinition, NavigationSection } from '../domain/types';
import {
  localizeGlyphForm,
  localizeGlyphStatus,
  useUiLocale,
} from '../i18n/uiLocale';
import { lazyWithRetry } from '../services/lazyWithRetry';
import { GlyphOutlineThumb } from './GlyphOutlineThumb';
import { StudioContextMenu, type ContextMenuEntry } from './StudioContextMenu';
import { StudioTooltip } from './StudioTooltip';
import { StudioModalLoadingFallback } from './ui/StudioSkeleton';

const GlyphPickerModal = lazyWithRetry(() =>
  import('./GlyphPickerModal').then((m) => ({ default: m.GlyphPickerModal })),
);

interface GlyphTabBarProps {
  project: FontProject;
  openGlyphIds: string[];
  modifiedGlyphIds?: ReadonlySet<string>;
  activeGlyphId: string | null;
  activeSection: NavigationSection;
  pickerOpen?: boolean;
  onPickerOpenChange?: (open: boolean) => void;
  onActivateTab: (glyphId: string) => void;
  onOpenGlyphTab: (glyphId: string) => void;
  onCloseTab: (glyphId: string) => void;
  onCloseOtherTabs: (glyphId: string) => void;
  onCloseTabsToRight: (glyphId: string) => void;
  onCloseAllTabs: () => void;
  onReorderTabs: (sourceId: string, targetId: string) => void;
  onMoveTab: (glyphId: string, offset: -1 | 1) => void;
  onStepGlyph?: (delta: -1 | 1) => void;
}

export function GlyphTabBar({
  project,
  openGlyphIds,
  modifiedGlyphIds,
  activeGlyphId,
  activeSection,
  pickerOpen: controlledPickerOpen,
  onPickerOpenChange,
  onActivateTab,
  onOpenGlyphTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseTabsToRight,
  onCloseAllTabs,
  onReorderTabs,
  onMoveTab,
  onStepGlyph,
}: GlyphTabBarProps) {
  const { locale, tr } = useUiLocale();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const listPopoverRef = useRef<HTMLDivElement | null>(null);

  const [uncontrolledPickerOpen, setUncontrolledPickerOpen] = useState(false);
  const pickerOpen = controlledPickerOpen ?? uncontrolledPickerOpen;
  const setPickerOpen = (next: boolean) => {
    setUncontrolledPickerOpen(next);
    onPickerOpenChange?.(next);
  };
  const [listOpen, setListOpen] = useState(false);
  const [dragSourceId, setDragSourceId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [tabMenu, setTabMenu] = useState<{
    clientX: number;
    clientY: number;
    glyphId: string;
  } | null>(null);

  const glyphMap = useMemo(
    () => new Map(project.glyphs.map((g) => [g.id, g])),
    [project.glyphs],
  );

  const openTabs = useMemo(
    () =>
      openGlyphIds
        .map((id) => glyphMap.get(id))
        .filter((g): g is GlyphDefinition => Boolean(g)),
    [glyphMap, openGlyphIds],
  );

  useEffect(() => {
    if (!activeGlyphId || !scrollRef.current) return;
    const el = scrollRef.current.querySelector<HTMLElement>(
      `[data-tab-glyph-id="${CSS.escape(activeGlyphId)}"]`,
    );
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeGlyphId, openTabs.length]);

  useEffect(() => {
    if (!listOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (listPopoverRef.current && !listPopoverRef.current.contains(target)) {
        setListOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setListOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [listOpen]);

  const tabMenuGlyph = tabMenu ? glyphMap.get(tabMenu.glyphId) ?? null : null;

  const tabContextMenuEntries: ContextMenuEntry[] = useMemo(() => {
    if (!tabMenuGlyph) return [];
    const idx = openGlyphIds.indexOf(tabMenuGlyph.id);
    const siblings = getRelatedArabicFormGlyphs(tabMenuGlyph, project.glyphs);
    const entries: ContextMenuEntry[] = [
      {
        type: 'header',
        label: tabMenuGlyph.productionName,
        badge: tabMenuGlyph.unicode ?? localizeGlyphForm(tabMenuGlyph.form, locale),
      },
      {
        type: 'item',
        id: 'tab-open-ws',
        label: tr('Focus in Workspace', 'فتح في مساحة الرسم'),
        icon: <PenNib weight="fill" className="w-3.5 h-3.5" />,
        onSelect: () => onActivateTab(tabMenuGlyph.id),
      },
    ];

    if (siblings.length > 0) {
      entries.push({
        type: 'submenu',
        id: 'tab-related-forms',
        label: tr('Open Related Forms', 'فتح الأشكال المرتبطة'),
        icon: <GitBranch weight="fill" className="w-3.5 h-3.5" />,
        items: siblings.map((sib) => ({
          type: 'item',
          id: `tab-sib-${sib.id}`,
          label: `${sib.productionName} (${localizeGlyphForm(sib.form, locale)})`,
          checked: openGlyphIds.includes(sib.id),
          onSelect: () => onOpenGlyphTab(sib.id),
        })),
      });
    }

    const isRtl = locale === 'ar';
    entries.push(
      { type: 'separator' },
      {
        type: 'item',
        id: 'tab-move-left',
        label: isRtl ? 'نقل اللسان لليمين' : 'Move Tab Left',
        icon: isRtl ? (
          <ArrowRight weight="bold" className="w-3.5 h-3.5" />
        ) : (
          <ArrowLeft weight="bold" className="w-3.5 h-3.5" />
        ),
        disabled: idx <= 0,
        onSelect: () => onMoveTab(tabMenuGlyph.id, -1),
      },
      {
        type: 'item',
        id: 'tab-move-right',
        label: isRtl ? 'نقل اللسان لليسار' : 'Move Tab Right',
        icon: isRtl ? (
          <ArrowLeft weight="bold" className="w-3.5 h-3.5" />
        ) : (
          <ArrowRight weight="bold" className="w-3.5 h-3.5" />
        ),
        disabled: idx === -1 || idx >= openGlyphIds.length - 1,
        onSelect: () => onMoveTab(tabMenuGlyph.id, 1),
      },
      { type: 'separator' },
      {
        type: 'item',
        id: 'tab-close',
        label: tr('Close Tab', 'إغلاق اللسان'),
        icon: <X weight="bold" className="w-3.5 h-3.5" />,
        onSelect: () => onCloseTab(tabMenuGlyph.id),
      },
      {
        type: 'item',
        id: 'tab-close-others',
        label: tr('Close Other Tabs', 'إغلاق الألسنة الأخرى'),
        disabled: openGlyphIds.length <= 1,
        onSelect: () => onCloseOtherTabs(tabMenuGlyph.id),
      },
      {
        type: 'item',
        id: 'tab-close-right',
        label: isRtl ? 'إغلاق الألسنة على اليسار' : 'Close Tabs to the Right',
        disabled: idx === -1 || idx >= openGlyphIds.length - 1,
        onSelect: () => onCloseTabsToRight(tabMenuGlyph.id),
      },
      { type: 'separator' },
      {
        type: 'item',
        id: 'tab-close-all',
        label: tr('Close All Tabs', 'إغلاق كل الألسنة'),
        danger: true,
        onSelect: onCloseAllTabs,
      },
    );

    return entries;
  }, [
    locale,
    onActivateTab,
    onCloseAllTabs,
    onCloseOtherTabs,
    onCloseTab,
    onCloseTabsToRight,
    onMoveTab,
    onOpenGlyphTab,
    openGlyphIds,
    project.glyphs,
    tabMenuGlyph,
    tr,
  ]);

  const handleHorizontalWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!scrollRef.current) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      scrollRef.current.scrollLeft += e.deltaY;
    }
  };

  const activeGlyph = activeGlyphId ? glyphMap.get(activeGlyphId) ?? null : null;

  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="glyph-tab-bar"
      className="h-[30px] shrink-0 bg-surface-base border-b border-white/[0.08] flex items-stretch select-none relative z-20"
    >
      {/* Active Glyph Stepper, Picker Badge & Unicode Identity */}
      {activeGlyph && (
        <div className="shrink-0 flex items-center gap-2 px-2.5 border-e border-white/[0.08] bg-surface-well">
          <div
            dir="ltr"
            className="h-[22px] flex items-center bg-surface-input border border-white/[0.08] rounded-none overflow-hidden shrink-0"
          >
            <StudioTooltip label={tr('Previous Glyph', 'الحرف السابق')} shortcut="[" side="bottom">
              <button
                type="button"
                data-testid="workspace-prev-glyph"
                disabled={!onStepGlyph}
                onClick={() => onStepGlyph?.(-1)}
                aria-label={tr('Previous glyph', 'الحرف السابق')}
                className="h-full px-1.5 bg-transparent text-ink-muted hover:text-white hover:bg-white/[0.06] disabled:opacity-35 cursor-pointer transition-colors"
              >
                <CaretLeft weight="bold" className="w-3 h-3" />
              </button>
            </StudioTooltip>

            <StudioTooltip
              label={tr('Switch or Open Glyph Tab (Ctrl+K)', 'تبديل أو فتح تبويب حرف (Ctrl+K)')}
              side="bottom"
            >
              <button
                type="button"
                data-testid="workspace-glyph-badge"
                onClick={() => {
                  setListOpen(false);
                  setPickerOpen(true);
                }}
                className="h-full px-2 border-x border-white/[0.07] flex items-center gap-1.5 text-[11px] bg-transparent hover:bg-white/[0.05] cursor-pointer min-w-0 transition-colors"
              >
                <span dir="ltr" className="font-mono font-semibold text-ink-primary whitespace-nowrap">
                  {activeGlyph.productionName}
                </span>
                <span
                  dir={locale === 'ar' ? 'rtl' : 'ltr'}
                  className="hidden xl:inline text-[10px] text-ink-muted whitespace-nowrap truncate max-w-[136px]"
                >
                  {locale === 'ar' ? activeGlyph.arabicName : activeGlyph.transliteration} ·{' '}
                  {localizeGlyphForm(activeGlyph.form, locale)}
                </span>
                <MagnifyingGlass weight="regular" className="w-3 h-3 text-ink-subtle shrink-0" aria-hidden="true" />
              </button>
            </StudioTooltip>

            <StudioTooltip label={tr('Next Glyph', 'الحرف التالي')} shortcut="]" side="bottom">
              <button
                type="button"
                data-testid="workspace-next-glyph"
                disabled={!onStepGlyph}
                onClick={() => onStepGlyph?.(1)}
                aria-label={tr('Next glyph', 'الحرف التالي')}
                className="h-full px-1.5 bg-transparent text-ink-muted hover:text-white hover:bg-white/[0.06] disabled:opacity-35 cursor-pointer transition-colors"
              >
                <CaretRight weight="bold" className="w-3 h-3" />
              </button>
            </StudioTooltip>
          </div>

          <span className="hidden lg:inline-flex items-center gap-1.5 text-[10.5px] font-mono text-ink-muted whitespace-nowrap">
            <span dir="ltr">
              {activeGlyph.unicode ?? `GSUB:${activeGlyph.openTypeFeature ?? 'sub'}`}
            </span>
            <span aria-hidden="true" className="text-white/20">·</span>
            <span className="font-arabic-specimen text-[13px] leading-none text-ink-primary" dir="rtl">
              {activeGlyph.referenceDisplay}
            </span>
          </span>
        </div>
      )}

      {/* Scrollable Document Tabs Strip */}
      <div
        ref={scrollRef}
        role="tablist"
        aria-label={tr('Open glyph document tabs', 'ألسنة الحروف المفتوحة')}
        onWheel={handleHorizontalWheel}
        className="flex-1 min-w-0 flex items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {openTabs.map((glyph) => {
          const isCurrent = glyph.id === activeGlyphId;
          const isWorkspaceFocused = isCurrent && activeSection === 'workspace';
          const isDropTarget = dragOverId === glyph.id && dragSourceId !== glyph.id;

          return (
            <StudioTooltip
              key={glyph.id}
              label={`${glyph.productionName} — ${
                locale === 'ar' ? glyph.arabicName : glyph.transliteration
              } (${localizeGlyphForm(glyph.form, locale)}) · ${localizeGlyphStatus(glyph.status, locale)}`}
              side="bottom"
            >
              <div
                role="tab"
                tabIndex={0}
                aria-selected={isWorkspaceFocused}
                data-tab-glyph-id={glyph.id}
                data-testid={`glyph-tab-${glyph.productionName}`}
                draggable
                onClick={() => onActivateTab(glyph.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onActivateTab(glyph.id);
                  }
                }}
                onMouseDown={(e: ReactMouseEvent<HTMLDivElement>) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onCloseTab(glyph.id);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setTabMenu({ clientX: e.clientX, clientY: e.clientY, glyphId: glyph.id });
                }}
                onDragStart={(e: DragEvent<HTMLDivElement>) => {
                  setDragSourceId(glyph.id);
                  e.dataTransfer.setData('application/x-afstudio-tab', glyph.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e: DragEvent<HTMLDivElement>) => {
                  if (dragSourceId && dragSourceId !== glyph.id) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverId !== glyph.id) setDragOverId(glyph.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverId === glyph.id) setDragOverId(null);
                }}
                onDrop={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  const sourceId =
                    dragSourceId || e.dataTransfer.getData('application/x-afstudio-tab');
                  setDragSourceId(null);
                  setDragOverId(null);
                  if (sourceId && sourceId !== glyph.id) {
                    onReorderTabs(sourceId, glyph.id);
                  }
                }}
                onDragEnd={() => {
                  setDragSourceId(null);
                  setDragOverId(null);
                }}
                className={`group relative h-full min-w-[108px] max-w-[164px] shrink-0 px-2 border-e border-white/[0.06] flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                  isWorkspaceFocused
                    ? 'bg-surface-panel text-ink-bright'
                    : isCurrent
                      ? 'bg-[#181C23] text-ink-secondary'
                      : 'bg-transparent text-ink-muted hover:bg-white/[0.04] hover:text-ink-primary'
                } ${isDropTarget ? 'ring-1 ring-inset ring-accent-primary/80' : ''}`}
              >
                {isWorkspaceFocused && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[1.5px] bg-accent-primary/85"
                  />
                )}
                {!isWorkspaceFocused && isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[1.5px] bg-white/25"
                  />
                )}

                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="w-4 h-4 shrink-0 rounded-none bg-surface-canvas border border-white/[0.08] flex items-center justify-center overflow-hidden">
                    {glyphHasResolvedArtwork(glyph, glyphMap) ? (
                      <GlyphOutlineThumb
                        glyph={glyph}
                        fontMetrics={project.metrics}
                        glyphsById={glyphMap}
                        className="w-full h-full"
                      />
                    ) : (
                      <span
                        dir="rtl"
                        className="font-arabic-specimen text-[10px] leading-none text-ink-muted"
                      >
                        {glyph.referenceDisplay}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-mono truncate">
                    {glyph.productionName}
                    {modifiedGlyphIds?.has(glyph.id) && (
                      <span
                        title={tr('Modified in current session', 'تم تعديله في الجلسة الحالية')}
                        className="text-accent-primary ml-0.5 font-bold"
                      >
                        *
                      </span>
                    )}
                  </span>
                </span>

                <button
                  type="button"
                  data-testid={`glyph-tab-close-${glyph.productionName}`}
                  aria-label={tr(`Close tab ${glyph.productionName}`, `إغلاق لسان ${glyph.productionName}`)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(glyph.id);
                  }}
                  className="w-4 h-4 rounded-none flex items-center justify-center shrink-0 text-ink-dim hover:text-white hover:bg-white/[0.08] opacity-60 group-hover:opacity-100 transition-colors cursor-pointer"
                >
                  <X weight="bold" className="w-2.5 h-2.5" />
                </button>
              </div>
            </StudioTooltip>
          );
        })}

        {/* Inline '+' New Glyph Tab Button */}
        <div className="shrink-0 flex items-stretch">
          <StudioTooltip label={tr('Open Glyph in New Tab', 'فتح حرف في لسان جديد')} shortcut="Ctrl+K" side="bottom">
            <button
              type="button"
              data-testid="glyph-tab-add"
              aria-label={tr('Open glyph in new tab', 'فتح حرف في لسان جديد')}
              aria-expanded={pickerOpen}
              onClick={() => {
                setListOpen(false);
                setPickerOpen(true);
              }}
              className={`w-[28px] h-full border-e border-white/[0.06] flex items-center justify-center transition-colors cursor-pointer ${
                pickerOpen
                  ? 'bg-white/[0.1] text-white'
                  : 'bg-transparent text-ink-muted hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Plus weight="bold" className="w-3 h-3" />
            </button>
          </StudioTooltip>
        </div>
      </div>

      {/* End-Edge Open Tabs Summary & Switcher */}
      {openTabs.length > 0 && (
        <div ref={listPopoverRef} className="relative shrink-0 flex items-stretch">
          <StudioTooltip
            label={tr(`${openTabs.length} open glyph tabs`, `${openTabs.length} ألسنة مفتوحة`)}
            side="bottom"
          >
            <button
              type="button"
              data-testid="glyph-tab-list-trigger"
              aria-label={tr('Open glyph tabs list', 'قائمة ألسنة الحروف المفتوحة')}
              aria-expanded={listOpen}
              onClick={() => {
                setListOpen((prev) => !prev);
                setPickerOpen(false);
              }}
              className="px-2 h-full border-s border-white/[0.07] flex items-center gap-1 text-[10.5px] font-mono tabular-nums bg-surface-well text-ink-secondary hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <span>{openTabs.length}</span>
              <CaretDown weight="bold" className="w-2.5 h-2.5" />
            </button>
          </StudioTooltip>

          {listOpen && (
            <div
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
              data-testid="glyph-tab-list-popover"
              className="absolute end-0 top-full mt-1 w-64 studio-popover-surface z-[125] py-1"
            >
              <div className="px-3 py-1.5 border-b border-white/[0.07] flex items-center justify-between text-[10px] text-ink-secondary">
                <span>
                  {tr('Open Tabs', 'الألسنة المفتوحة')}{' '}
                  <span dir="ltr" className="font-mono tabular-nums">
                    ({openTabs.length})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onCloseAllTabs();
                    setListOpen(false);
                  }}
                  className="px-1.5 py-0.5 studio-btn-danger text-[10px] cursor-pointer"
                >
                  {tr('Close All', 'إغلاق الكل')}
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto py-1 space-y-0.5">
                {openTabs.map((g) => {
                  const isCurrent = g.id === activeGlyphId;
                  return (
                    <div
                      key={g.id}
                      className={`mx-1 px-2 py-1 rounded-none flex items-center justify-between gap-2 text-xs ${
                        isCurrent ? 'bg-white/[0.09] text-white' : 'text-ink-primary hover:bg-white/[0.05]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onActivateTab(g.id);
                          setListOpen(false);
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2 text-start cursor-pointer"
                      >
                        <span
                          dir="rtl"
                          className="w-5 text-center font-arabic-specimen text-sm shrink-0"
                        >
                          {g.referenceDisplay}
                        </span>
                        <span dir="ltr" className="font-mono text-[11px] truncate">{g.productionName}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={tr(`Close ${g.productionName}`, `إغلاق ${g.productionName}`)}
                        onClick={() => onCloseTab(g.id)}
                        className="p-1 rounded-none text-ink-muted hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        <X weight="bold" className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <StudioContextMenu
        open={Boolean(tabMenu)}
        clientX={tabMenu?.clientX ?? 0}
        clientY={tabMenu?.clientY ?? 0}
        entries={tabContextMenuEntries}
        onClose={() => setTabMenu(null)}
        testId="glyph-tab-context-menu"
      />

      {pickerOpen && !onPickerOpenChange && (
        <Suspense
          fallback={
            <StudioModalLoadingFallback
              label={tr('Loading glyph picker…', 'جارٍ تحميل منتقي الحروف…')}
              delayMs={120}
            />
          }
        >
          <GlyphPickerModal
            open
            project={project}
            openGlyphIds={openGlyphIds}
            activeGlyphId={activeGlyphId}
            onSelectGlyph={onOpenGlyphTab}
            onClose={() => setPickerOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
