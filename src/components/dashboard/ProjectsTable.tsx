import {
  Archive,
  ArrowCounterClockwise,
  ClockCounterClockwise,
  Copy,
  DownloadSimple,
  FileText,
  FolderOpen,
  PencilSimple,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
} from '../../domain/componentResolver';
import { computeProjectProgress, getProjectPreviewGlyphs } from '../../domain/projectFactory';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { GlyphVectorPreview } from '../preview/primitives';
import { StudioTooltip } from '../StudioTooltip';

function MiniGlyphThumb({
  glyph,
  glyphsById,
}: {
  glyph: GlyphDefinition;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
}) {
  if (!glyphHasResolvedArtwork(glyph, glyphsById)) return null;

  return (
    <StudioTooltip label={`${glyph.productionName} (${glyph.arabicName})`} side="top">
      <div className="w-6 h-6 rounded-none bg-surface-canvas border border-white/[0.07] flex items-center justify-center p-0.5 shrink-0">
        <GlyphVectorPreview
          source={{ kind: 'glyph', glyph, glyphsById }}
          framing="tight"
          showBaseline={false}
          padRatio={0.16}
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
  onSelectProject?: (projectId: string) => void;
  formatCoverageSummary: (project: FontProject) => string;
  onOpenProject: (projectId: string) => void;
  onCreateNew: () => void;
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
  onSelectProject,
  formatCoverageSummary,
  onOpenProject,
  onCreateNew,
  onOpenFontImport,
  onOpenSnapshots,
  onOpenRenameDialog,
  onDuplicateProject,
  onExportArchive,
  onToggleArchive,
  onRequestDelete,
}: ProjectsTableProps) {
  const { tr } = useUiLocale();

  if (filteredProjects.length === 0) {
    return (
      <div className="bg-surface-panel border border-white/[0.08] rounded-none py-14 px-6 text-center space-y-4">
        <h2 className="text-sm font-medium text-ink-primary">
          {totalProjectCount === 0
            ? tr('No projects yet', 'لا توجد مشاريع بعد')
            : tr('No matching projects', 'لا توجد نتائج مطابقة')}
        </h2>
        {totalProjectCount === 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs studio-btn-primary rounded-none cursor-pointer"
            >
              <Plus weight="bold" className="w-3.5 h-3.5" />
              {tr('New Project', 'مشروع جديد')}
            </button>
            <button
              type="button"
              onClick={() => onOpenFontImport(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium studio-btn-elevated rounded-none cursor-pointer"
            >
              <FileText weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
              {tr('Import Font', 'استيراد خط')}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-surface-panel border border-white/[0.08] rounded-none overflow-x-auto">
      <table className="w-full text-start border-collapse">
        <thead>
          <tr className="border-b border-white/[0.07] text-[10.5px] font-medium text-ink-muted bg-surface-well">
            <th className="py-2 px-3 text-start">{tr('Typeface', 'الخط')}</th>
            <th className="py-2 px-2.5 text-end w-12">UPM</th>
            <th className="py-2 px-2.5 text-start">{tr('Coverage', 'التغطية')}</th>
            <th className="py-2 px-2.5 text-start w-28">{tr('Progress', 'الإنجاز')}</th>
            <th className="hidden 2xl:table-cell py-2 px-2.5 text-end w-24">{tr('Updated', 'التحديث')}</th>
            <th className="py-2 px-3 text-end">{tr('Actions', 'إجراءات')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05] text-xs">
          {filteredProjects.map((project) => {
            const progress = computeProjectProgress(project);
            const previewGlyphs = getProjectPreviewGlyphs(project, 6);
            const glyphsById = buildGlyphLookupMap(project.glyphs);
            const outlinedTotal = project.glyphs.filter((g) =>
              glyphHasResolvedArtwork(g, glyphsById),
            ).length;
            const outlinedPercent =
              progress.total > 0 ? Math.round((outlinedTotal / progress.total) * 100) : 0;
            const isCurrent = project.id === activeProjectId;
            const isSelected = project.id === selectedProjectId;
            const vfAxesLabel = project.variableFont?.enabled
              ? project.variableFont.axes.map((a) => a.tag).join('/')
              : null;
            return (
              <tr
                key={project.id}
                onClick={() => onSelectProject?.(project.id)}
                onDoubleClick={() => onOpenProject(project.id)}
                className={`transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-white/[0.055]'
                    : isCurrent
                      ? 'bg-white/[0.025] hover:bg-white/[0.045]'
                      : 'hover:bg-white/[0.03]'
                }`}
              >
                <td className="py-3 px-3 min-w-[155px]">
                  <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenProject(project.id);
                      }}
                      className="text-[13px] font-semibold text-ink-bright hover:text-accent-soft transition-colors cursor-pointer text-start whitespace-nowrap"
                    >
                      {project.metadata.familyName}
                    </button>
                    <span className="text-[11px] text-ink-muted whitespace-nowrap">
                      {project.metadata.styleName}
                    </span>
                    {vfAxesLabel && (
                      <span
                        dir="ltr"
                        className="text-[10.5px] font-mono text-accent-soft/90 whitespace-nowrap"
                      >
                        · VF {vfAxesLabel}
                      </span>
                    )}
                    {project.archived && (
                      <span className="text-[10.5px] font-mono text-ink-secondary whitespace-nowrap">
                        {tr('· Archived', '· مؤرشف')}
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-ink-subtle mt-0.5 font-mono tabular-nums truncate max-w-[210px]">
                    v{project.metadata.version}
                    {project.metadata.designer ? ` · ${project.metadata.designer}` : ''}
                  </div>
                  <div
                    data-testid={`project-glyph-strip-${project.id}`}
                    className="mt-2 flex items-center gap-1"
                  >
                    {previewGlyphs.length > 0 ? (
                      <>
                        {previewGlyphs.slice(0, 5).map((glyph) => (
                          <MiniGlyphThumb
                            key={glyph.id}
                            glyph={glyph}
                            glyphsById={glyphsById}
                          />
                        ))}
                        {outlinedTotal > Math.min(previewGlyphs.length, 5) && (
                          <span
                            dir="ltr"
                            className="text-[10px] font-mono tabular-nums text-ink-subtle ps-0.5"
                          >
                            +{outlinedTotal - Math.min(previewGlyphs.length, 5)}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[10.5px] text-ink-subtle">
                        {tr('No glyph outlines yet', 'لا توجد حروف مرسومة بعد')}
                      </span>
                    )}
                  </div>
                </td>

                <td
                  dir="ltr"
                  className="py-3 px-2.5 text-end font-mono tabular-nums text-[11px] text-[#D2D7E0] whitespace-nowrap"
                >
                  {project.metrics.unitsPerEm}
                </td>

                <td className="py-3 px-2.5 text-ink-secondary text-[11px] min-w-[125px]">
                  <div className="leading-snug">{formatCoverageSummary(project)}</div>
                  <div className="text-[10.5px] font-mono tabular-nums text-ink-subtle mt-0.5 whitespace-nowrap">
                    {progress.total} {tr('slots', 'خانة')} · {project.kerningPairs.length}{' '}
                    {tr('kern', 'تقارب')}
                  </div>
                </td>

                <td className="py-3 px-2.5 min-w-[100px] w-[112px]">
                  <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums mb-1.5 gap-1.5 whitespace-nowrap">
                    <span className="text-ink-primary">
                      {outlinedTotal}/{progress.total}
                    </span>
                    <span className="text-accent-soft">{outlinedPercent}%</span>
                  </div>
                  <div className="h-1.5 bg-surface-canvas border border-white/[0.07] rounded-none overflow-hidden">
                    <div
                      className="h-full bg-accent-primary rounded-none transition-all"
                      style={{ width: `${outlinedPercent}%` }}
                    />
                  </div>
                </td>

                <td
                  dir="ltr"
                  className="hidden 2xl:table-cell py-3 px-2.5 text-end font-mono tabular-nums text-[10.5px] text-ink-subtle whitespace-nowrap"
                >
                  {new Date(project.updatedAt).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                  })}{' '}
                  {new Date(project.updatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </td>

                <td className="py-3 px-3 text-end whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    <StudioTooltip label={tr('Open Project', 'فتح المشروع')}>
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        aria-label={tr(
                          `Open ${project.metadata.familyName} ${project.metadata.styleName}`,
                          `فتح ${project.metadata.familyName} ${project.metadata.styleName}`,
                        )}
                        className="h-6 inline-flex items-center gap-1 px-2.5 text-[11px] font-medium studio-btn-elevated rounded-none cursor-pointer"
                      >
                        <FolderOpen weight="regular" className="w-3 h-3 text-accent-soft" />
                        {tr('Open', 'فتح')}
                      </button>
                    </StudioTooltip>
                    <div className="inline-flex items-center h-6 rounded-none overflow-hidden bg-surface-base border border-white/[0.08] divide-x divide-white/[0.06]">
                      <StudioTooltip label={tr('Restore Points (Snapshots)', 'نقاط الاسترجاع (Snapshots)')}>
                        <button
                          type="button"
                          onClick={() => onOpenSnapshots(project)}
                          data-testid={`project-snapshots-btn-${project.id}`}
                          aria-label={tr(
                            `Restore points for ${project.metadata.familyName}`,
                            `نقاط استرجاع ${project.metadata.familyName}`,
                          )}
                          className="w-[24px] h-full inline-flex items-center justify-center text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright cursor-pointer transition-colors"
                        >
                          <ClockCounterClockwise weight="regular" className="w-3.5 h-3.5" />
                        </button>
                      </StudioTooltip>
                      <StudioTooltip label={tr('Rename', 'إعادة التسمية')}>
                        <button
                          type="button"
                          onClick={() => onOpenRenameDialog(project)}
                          aria-label={tr(
                            `Rename ${project.metadata.familyName}`,
                            `إعادة تسمية ${project.metadata.familyName}`,
                          )}
                          className="w-[24px] h-full inline-flex items-center justify-center text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright cursor-pointer transition-colors"
                        >
                          <PencilSimple weight="regular" className="w-3.5 h-3.5" />
                        </button>
                      </StudioTooltip>
                      <StudioTooltip label={tr('Duplicate', 'نسخ المشروع')}>
                        <button
                          type="button"
                          onClick={() => void onDuplicateProject(project.id)}
                          aria-label={tr(
                            `Duplicate ${project.metadata.familyName}`,
                            `نسخ ${project.metadata.familyName}`,
                          )}
                          className="w-[24px] h-full inline-flex items-center justify-center text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright cursor-pointer transition-colors"
                        >
                          <Copy weight="regular" className="w-3.5 h-3.5" />
                        </button>
                      </StudioTooltip>
                      <StudioTooltip label={tr('Export .mft package', 'تصدير حزمة .mft')}>
                        <button
                          type="button"
                          onClick={() => onExportArchive(project)}
                          aria-label={tr(
                            `Export .mft for ${project.metadata.familyName}`,
                            `تصدير .mft لمشروع ${project.metadata.familyName}`,
                          )}
                          className="w-[24px] h-full inline-flex items-center justify-center text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright cursor-pointer transition-colors"
                        >
                          <DownloadSimple weight="regular" className="w-3.5 h-3.5" />
                        </button>
                      </StudioTooltip>
                      <StudioTooltip
                        label={
                          project.archived
                            ? tr('Restore', 'استعادة من الأرشيف')
                            : tr('Archive', 'أرشفة')
                        }
                      >
                        <button
                          type="button"
                          onClick={() => void onToggleArchive(project.id)}
                          aria-label={
                            project.archived
                              ? tr(`Restore ${project.metadata.familyName}`, `استعادة ${project.metadata.familyName}`)
                              : tr(`Archive ${project.metadata.familyName}`, `أرشفة ${project.metadata.familyName}`)
                          }
                          className="w-[24px] h-full inline-flex items-center justify-center text-ink-secondary hover:bg-white/[0.06] hover:text-ink-bright cursor-pointer transition-colors"
                        >
                          {project.archived ? (
                            <ArrowCounterClockwise weight="regular" className="w-3.5 h-3.5 text-accent-soft" />
                          ) : (
                            <Archive weight="regular" className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </StudioTooltip>
                      <StudioTooltip label={tr('Delete', 'حذف')}>
                        <button
                          type="button"
                          onClick={() => onRequestDelete(project)}
                          aria-label={tr(
                            `Delete ${project.metadata.familyName}`,
                            `حذف ${project.metadata.familyName}`,
                          )}
                          className="w-[24px] h-full inline-flex items-center justify-center text-status-danger/80 hover:bg-status-danger-surface hover:text-status-danger-soft cursor-pointer transition-colors"
                        >
                          <Trash weight="regular" className="w-3.5 h-3.5" />
                        </button>
                      </StudioTooltip>
                    </div>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
