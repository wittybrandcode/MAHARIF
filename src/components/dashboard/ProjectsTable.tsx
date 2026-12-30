import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArrowCounterClockwise,
  Clock,
  ClockCounterClockwise,
  Copy,
  DotsThree,
  DownloadSimple,
  FileText,
  FolderOpen,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Sparkle,
  Trash,
} from '@phosphor-icons/react';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
} from '../../domain/componentResolver';
import { computeClampedPopoverPosition } from '../../domain/floatingViewportClamp';
import { formatProjectUpdatedLabel } from '../../domain/libraryPresentationModel';
import { computeProjectProgress, getProjectPreviewGlyphs } from '../../domain/projectFactory';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { GlyphVectorPreview } from '../preview/primitives';
import { StudioTooltip } from '../StudioTooltip';
import { StudioEmptyState } from '../ui/StudioEmptyState';

function SpecimenGlyphTile({
  glyph,
  glyphsById,
}: {
  glyph: GlyphDefinition;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
}) {
  if (!glyphHasResolvedArtwork(glyph, glyphsById)) return null;

  return (
    <StudioTooltip label={`${glyph.productionName} (${glyph.arabicName})`} side="top">
      <div className="w-9 h-9 rounded-none bg-surface-well/80 border border-white/[0.06] flex items-center justify-center p-1 shrink-0">
        <GlyphVectorPreview
          source={{ kind: 'glyph', glyph, glyphsById }}
          framing="tight"
          showBaseline={false}
          padRatio={0.14}
          minPad={0}
          uniformPad
          minWidth={40}
          minHeight={40}
          fillColor="#E6E9EF"
        />
      </div>
    </StudioTooltip>
  );
}

interface ProjectsTableProps {
  totalProjectCount: number;
  filteredProjects: FontProject[];
  activeProjectId: string | null;
  selectedProjectId?: string | null;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  onSelectProject?: (projectId: string) => void;
  formatCoverageSummary: (project: FontProject) => string;
  onOpenProject: (projectId: string) => void;
  onCreateNew: () => void;
  onOpenSampleProject?: () => void;
  onOpenFontImport: (initialFile?: File | null) => void;
  onOpenSnapshots: (project: FontProject) => void;
  onOpenRenameDialog: (project: FontProject) => void;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onExportArchive: (project: FontProject) => void;
  onToggleArchive: (projectId: string) => Promise<void>;
  onRequestDelete: (project: FontProject) => void;
}

export function ProjectsTable({
  totalProjectCount,
  filteredProjects,
  activeProjectId,
  selectedProjectId,
  hasActiveFilters = false,
  onResetFilters,
  onSelectProject,
  formatCoverageSummary,
  onOpenProject,
  onCreateNew,
  onOpenSampleProject,
  onOpenFontImport,
  onOpenSnapshots,
  onOpenRenameDialog,
  onDuplicateProject,
  onExportArchive,
  onToggleArchive,
  onRequestDelete,
}: ProjectsTableProps) {
  const { locale, tr } = useUiLocale();
  const [openMenuProjectId, setOpenMenuProjectId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuPopoverRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: -9999,
    top: -9999,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!openMenuProjectId || !menuTriggerRef.current || !menuPopoverRef.current) return;
    const triggerRect = menuTriggerRef.current.getBoundingClientRect();
    const popRect = menuPopoverRef.current.getBoundingClientRect();
    const clamped = computeClampedPopoverPosition({
      triggerRect: {
        left: triggerRect.left,
        right: triggerRect.right,
        top: triggerRect.top,
        bottom: triggerRect.bottom,
      },
      menuSize: {
        width: popRect.width || 196,
        height: popRect.height || 200,
      },
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      align: 'end',
      isRtl: locale === 'ar',
      gap: 4,
      padding: 8,
    });
    setMenuPos({ left: clamped.left, top: clamped.top, ready: true });
  }, [openMenuProjectId, locale]);

  useEffect(() => {
    if (!openMenuProjectId) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(target) &&
        (!menuPopoverRef.current || !menuPopoverRef.current.contains(target))
      ) {
        setOpenMenuProjectId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuProjectId(null);
      }
    };
    const handleDismiss = () => setOpenMenuProjectId(null);
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [openMenuProjectId]);

  if (filteredProjects.length === 0) {
    if (totalProjectCount === 0) {
      return (
        <StudioEmptyState
          testId="projects-empty-state"
          icon={<FolderOpen weight="regular" className="w-5 h-5 text-accent-soft" />}
          title={tr('Start your first Arabic typeface', 'ابدأ أول مشروع خط عربي')}
          description={tr(
            'Create a new font from a calligraphic template, import an existing .OTF/.TTF/.WOFF2 file, or explore the ready sample font.',
            'أنشئ خطاً جديداً من قالب عربي جاهز، أو استورد ملف خط موجود (.OTF/.TTF/.WOFF2)، أو استكشف الخط النموذجي.',
          )}
          action={
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs studio-btn-primary rounded-none cursor-pointer"
            >
              <Plus weight="bold" className="w-3.5 h-3.5" />
              {tr('New Project', 'مشروع جديد')}
            </button>
          }
          secondaryAction={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenFontImport(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium studio-btn-elevated rounded-none cursor-pointer"
              >
                <FileText weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
                {tr('Import Font', 'استيراد خط')}
              </button>
              {onOpenSampleProject && (
                <button
                  type="button"
                  onClick={onOpenSampleProject}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium studio-btn rounded-none cursor-pointer"
                >
                  <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-soft" />
                  {tr('Try Sample', 'جرّب النموذج')}
                </button>
              )}
            </div>
          }
        />
      );
    }

    return (
      <StudioEmptyState
        testId="projects-no-matches-state"
        icon={<MagnifyingGlass weight="regular" className="w-5 h-5 text-ink-muted" />}
        title={tr('No matching projects', 'لا توجد مشاريع مطابقة')}
        description={tr(
          'Try clearing your search query or switching back to Active or All typefaces.',
          'جرّب مسح نص البحث أو العودة إلى عرض المشاريع النشطة أو كل الخطوط.',
        )}
        action={
          hasActiveFilters && onResetFilters ? (
            <button
              type="button"
              data-testid="projects-reset-filters-btn"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium studio-btn-elevated rounded-none cursor-pointer"
            >
              {tr('Reset Filters', 'إعادة ضبط المرشحات')}
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div
      data-testid="projects-card-grid"
      className="grid grid-cols-1 xl:grid-cols-2 gap-3"
    >
      {filteredProjects.map((project) => {
        const progress = computeProjectProgress(project);
        const previewGlyphs = getProjectPreviewGlyphs(project, 7);
        const glyphsById = buildGlyphLookupMap(project.glyphs);
        const outlinedTotal = project.glyphs.filter((g) =>
          glyphHasResolvedArtwork(g, glyphsById),
        ).length;
        const outlinedPercent =
          progress.total > 0 ? Math.round((outlinedTotal / progress.total) * 100) : 0;
        const isCurrent = project.id === activeProjectId;
        const isSelected = project.id === selectedProjectId;
        const isMenuOpen = openMenuProjectId === project.id;
        const vfAxesLabel = project.variableFont?.enabled
          ? project.variableFont.axes.map((a) => a.tag).join('/')
          : null;
        const updatedRelative = formatProjectUpdatedLabel(project.updatedAt, locale);
        const updatedFull = new Date(project.updatedAt).toLocaleString();

        return (
          <article
            key={project.id}
            data-testid={`project-card-${project.id}`}
            data-selected={isSelected ? 'true' : 'false'}
            onClick={() => onSelectProject?.(project.id)}
            onDoubleClick={() => onOpenProject(project.id)}
            className={`relative border rounded-none transition-colors cursor-pointer flex flex-col justify-between ${
              isSelected
                ? 'bg-surface-panel border-accent-primary/45'
                : isCurrent
                  ? 'bg-surface-panel/90 border-white/[0.12] hover:border-white/[0.18]'
                  : 'bg-surface-well border-white/[0.07] hover:bg-surface-panel/70 hover:border-white/[0.14]'
            }`}
          >
            {/* Card Header: Title + Unboxed Metadata + Primary Open + Clean Overflow Menu */}
            <div className="px-3.5 pt-3 pb-2.5 flex items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenProject(project.id);
                    }}
                    className="text-[13.5px] font-semibold text-ink-bright hover:text-accent-soft transition-colors cursor-pointer text-start truncate"
                  >
                    {project.metadata.familyName}
                  </button>
                  <span className="text-[11px] text-ink-muted shrink-0">
                    {project.metadata.styleName}
                  </span>
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-ink-subtle font-mono tabular-nums">
                  <span dir="ltr">v{project.metadata.version}</span>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr">{project.metrics.unitsPerEm} UPM</span>
                  {vfAxesLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="text-accent-soft/90">
                        VF {vfAxesLabel}
                      </span>
                    </>
                  )}
                  {isCurrent && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans text-accent-soft">
                        {tr('Active', 'نشط')}
                      </span>
                    </>
                  )}
                  {project.archived && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans text-ink-secondary">
                        {tr('Archived', 'مؤرشف')}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div
                className="flex items-center gap-1 shrink-0 relative"
                ref={isMenuOpen ? menuContainerRef : undefined}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  aria-label={tr(
                    `Open ${project.metadata.familyName} ${project.metadata.styleName}`,
                    `فتح ${project.metadata.familyName} ${project.metadata.styleName}`,
                  )}
                  className="h-[26px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium studio-btn-elevated rounded-none cursor-pointer whitespace-nowrap"
                >
                  <FolderOpen weight="regular" className="w-3.5 h-3.5 text-accent-soft" />
                  <span>{tr('Open', 'فتح')}</span>
                </button>

                <StudioTooltip label={tr('More actions', 'إجراءات إضافية')} side="top">
                  <button
                    type="button"
                    data-testid={`project-actions-menu-btn-${project.id}`}
                    aria-label={tr(
                      `More actions for ${project.metadata.familyName}`,
                      `إجراءات إضافية لمشروع ${project.metadata.familyName}`,
                    )}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    onClick={(e) => {
                      menuTriggerRef.current = e.currentTarget;
                      setMenuPos({ left: -9999, top: -9999, ready: false });
                      setOpenMenuProjectId((prev) => (prev === project.id ? null : project.id));
                    }}
                    className={`w-[26px] h-[26px] inline-flex items-center justify-center rounded-none border transition-colors cursor-pointer ${
                      isMenuOpen
                        ? 'bg-surface-elevated border-white/[0.16] text-ink-bright'
                        : 'bg-surface-input border-white/[0.08] text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright'
                    }`}
                  >
                    <DotsThree weight="bold" className="w-4 h-4" />
                  </button>
                </StudioTooltip>

                {isMenuOpen &&
                  typeof document !== 'undefined' &&
                  createPortal(
                    <div
                      ref={menuPopoverRef}
                      role="menu"
                      dir={locale === 'ar' ? 'rtl' : 'ltr'}
                      data-testid={`project-actions-menu-${project.id}`}
                      style={{
                        left: `${menuPos.left}px`,
                        top: `${menuPos.top}px`,
                        visibility: menuPos.ready ? 'visible' : 'hidden',
                      }}
                      className="fixed z-[135] min-w-[184px] bg-surface-panel border border-white/[0.12] rounded-none py-1 shadow-[0_12px_32px_rgba(0,0,0,0.5)] text-[11.5px]"
                    >
                    <button
                      type="button"
                      role="menuitem"
                      data-testid={`project-snapshots-btn-${project.id}`}
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        onOpenSnapshots(project);
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-ink-primary hover:bg-white/[0.06] cursor-pointer text-start"
                    >
                      <ClockCounterClockwise weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                      <span>{tr('Restore Points', 'نقاط الاسترجاع')}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        onOpenRenameDialog(project);
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-ink-primary hover:bg-white/[0.06] cursor-pointer text-start"
                    >
                      <PencilSimple weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                      <span>{tr('Rename', 'إعادة التسمية')}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        void onDuplicateProject(project.id);
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-ink-primary hover:bg-white/[0.06] cursor-pointer text-start"
                    >
                      <Copy weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                      <span>{tr('Duplicate', 'نسخ المشروع')}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        onExportArchive(project);
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-ink-primary hover:bg-white/[0.06] cursor-pointer text-start"
                    >
                      <DownloadSimple weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                      <span>{tr('Export .mft Package', 'تصدير حزمة .mft')}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        void onToggleArchive(project.id);
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-ink-primary hover:bg-white/[0.06] cursor-pointer text-start"
                    >
                      {project.archived ? (
                        <ArrowCounterClockwise weight="regular" className="w-3.5 h-3.5 text-accent-soft shrink-0" />
                      ) : (
                        <Archive weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                      )}
                      <span>
                        {project.archived
                          ? tr('Restore from Archive', 'استعادة من الأرشيف')
                          : tr('Archive', 'أرشفة')}
                      </span>
                    </button>

                    <div className="my-1 border-t border-white/[0.07]" aria-hidden="true" />

                    <button
                      type="button"
                      role="menuitem"
                      aria-label={tr(
                        `Delete ${project.metadata.familyName}`,
                        `حذف ${project.metadata.familyName}`,
                      )}
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        onRequestDelete(project);
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-status-danger-soft hover:bg-status-danger-surface cursor-pointer text-start"
                    >
                      <Trash weight="regular" className="w-3.5 h-3.5 shrink-0" />
                      <span>{tr('Delete Project', 'حذف المشروع')}</span>
                    </button>
                  </div>,
                    document.body,
                  )}
              </div>
            </div>

            {/* Live Specimen Well */}
            <div className="px-3.5 pb-3">
              <div
                data-testid={`project-glyph-strip-${project.id}`}
                className="h-[64px] bg-surface-canvas border border-white/[0.06] px-2.5 flex items-center justify-between gap-2 overflow-hidden relative"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-3.5 border-b border-white/[0.05]"
                />
                {previewGlyphs.length > 0 ? (
                  <div className="relative z-10 flex items-center gap-1.5 overflow-hidden">
                    {previewGlyphs.slice(0, 7).map((glyph) => (
                      <SpecimenGlyphTile
                        key={glyph.id}
                        glyph={glyph}
                        glyphsById={glyphsById}
                      />
                    ))}
                    {outlinedTotal > Math.min(previewGlyphs.length, 7) && (
                      <span
                        dir="ltr"
                        className="text-[10.5px] font-mono tabular-nums text-ink-subtle ps-1 shrink-0"
                      >
                        +{outlinedTotal - Math.min(previewGlyphs.length, 7)}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="relative z-10 text-[11px] text-ink-subtle">
                    {tr(
                      'No outlines yet · Open to start drawing',
                      'لا توجد حروف مرسومة بعد · افتح المشروع لبدء الرسم',
                    )}
                  </span>
                )}
              </div>
            </div>

            {/* Compact Footer: Completion Bar + Last Modified Date */}
            <div className="px-3.5 py-2 border-t border-white/[0.06] bg-surface-base/40 flex items-center justify-between gap-3 text-[10.5px]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-20 h-1.5 bg-surface-canvas border border-white/[0.07] rounded-none overflow-hidden">
                    <div
                      className="h-full bg-accent-primary rounded-none transition-all"
                      style={{ width: `${outlinedPercent}%` }}
                    />
                  </div>
                  <span dir="ltr" className="font-mono tabular-nums text-ink-primary font-medium">
                    {outlinedPercent}%
                  </span>
                  <span dir="ltr" className="font-mono tabular-nums text-ink-muted">
                    ({outlinedTotal}/{progress.total})
                  </span>
                </div>

                <span className="hidden sm:inline text-ink-subtle truncate">
                  {formatCoverageSummary(project)}
                </span>
              </div>

              <span
                title={updatedFull}
                className="inline-flex items-center gap-1 text-ink-muted font-mono tabular-nums shrink-0 whitespace-nowrap"
              >
                <Clock weight="regular" className="w-3 h-3 opacity-70 shrink-0" />
                <span>{updatedRelative}</span>
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
