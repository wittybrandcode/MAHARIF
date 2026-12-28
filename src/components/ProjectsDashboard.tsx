import { useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  Archive,
  FileText,
  Folder,
  Plus,
  Sparkle,
  UploadSimple,
} from '@phosphor-icons/react';
import type { FontProject } from '../domain/types';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useUiLocale } from '../i18n/uiLocale';
import { ProjectActionModals } from './dashboard/ProjectActionModals';
import { ProjectSpecimenInspector } from './dashboard/ProjectSpecimenInspector';
import { ProjectsTable } from './dashboard/ProjectsTable';
import { SplitPaneContainer } from './ui/SplitPaneContainer';
import { StudioSearchInput } from './ui/StudioSearchInput';

interface ProjectsDashboardProps {
  projects: FontProject[];
  activeProjectId: string | null;
  storageBackend: 'indexeddb' | 'localstorage' | 'memory';
  recoveredCorruptedCount: number;
  onOpenProject: (projectId: string) => void;
  onCreateNew: () => void;
  onOpenSampleProject?: () => void;
  onOpenFontImport: (initialFile?: File | null) => void;
  onOpenSnapshots: (project: FontProject) => void;
  onRenameProject: (projectId: string, familyName: string, styleName: string) => Promise<void>;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onToggleArchive: (projectId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onExportArchive: (project: FontProject) => void;
  onImportArchive: (
    input: ArrayBuffer | Uint8Array | string,
    filename?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function ProjectsDashboard({
  projects,
  activeProjectId,
  storageBackend,
  recoveredCorruptedCount,
  onOpenProject,
  onCreateNew,
  onOpenSampleProject,
  onOpenFontImport,
  onOpenSnapshots,
  onRenameProject,
  onDuplicateProject,
  onToggleArchive,
  onDeleteProject,
  onExportArchive,
  onImportArchive,
}: ProjectsDashboardProps) {
  const { locale, tr } = useUiLocale();
  const isDesktopXl = useMediaQuery('(min-width: 1280px)');
  const isTabletMd = useMediaQuery('(min-width: 768px)');
  const [search, setSearch] = useState('');
  const [archiveFilter, setArchiveFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(activeProjectId);
  const [renameTarget, setRenameTarget] = useState<FontProject | null>(null);
  const [renameFamily, setRenameFamily] = useState('');
  const [renameStyle, setRenameStyle] = useState('');
  const [renameError, setRenameError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FontProject | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isDraggingFont, setIsDraggingFont] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...projects]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .filter((project) => {
        if (archiveFilter === 'active' && project.archived) return false;
        if (archiveFilter === 'archived' && !project.archived) return false;
        if (!q) return true;
        return (
          project.metadata.familyName.toLowerCase().includes(q) ||
          project.metadata.styleName.toLowerCase().includes(q) ||
          project.metadata.designer.toLowerCase().includes(q)
        );
      });
  }, [projects, search, archiveFilter]);

  const selectedProject = useMemo(() => {
    return (
      filteredProjects.find((p) => p.id === selectedProjectId) ??
      filteredProjects[0] ??
      null
    );
  }, [filteredProjects, selectedProjectId]);

  const activeCount = projects.filter((p) => !p.archived).length;
  const archivedCount = projects.filter((p) => p.archived).length;
  const totalOutlinedAcrossStudio = useMemo(
    () =>
      projects.reduce(
        (sum, p) => sum + p.glyphs.filter((g) => g.asset !== null || (g.components?.length ?? 0) > 0).length,
        0,
      ),
    [projects],
  );
  const totalKerningAcrossStudio = useMemo(
    () => projects.reduce((sum, p) => sum + p.kerningPairs.length, 0),
    [projects],
  );

  const openRenameDialog = (project: FontProject) => {
    setRenameTarget(project);
    setRenameFamily(project.metadata.familyName);
    setRenameStyle(project.metadata.styleName);
    setRenameError('');
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    if (!renameFamily.trim() || !renameStyle.trim()) {
      setRenameError(
        tr(
          'Family name and style name are both required.',
          'اسم العائلة والنمط مطلوبان معاً.',
        ),
      );
      return;
    }
    await onRenameProject(renameTarget.id, renameFamily, renameStyle);
    setRenameTarget(null);
  };

  const handleArchiveFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const result = await onImportArchive(buffer, file.name);
      if (!result.ok && result.error) {
        setImportError(result.error);
      }
    } catch {
      setImportError(
        tr('Failed to read the selected project file.', 'تعذر قراءة ملف المشروع المحدد.'),
      );
    }
  };

  const formatCoverageSummary = (project: FontProject): string => {
    const groups: string[] = [tr('Letters', 'حروف')];
    if (project.coverage.hamzaForms) groups.push(tr('Hamza', 'همزات'));
    if (project.coverage.diacritics) groups.push(tr('Marks', 'تشكيل'));
    if (project.coverage.numerals) groups.push(tr('Num', 'أرقام'));
    if (project.coverage.punctuation) groups.push(tr('Punct', 'ترقيم'));
    if (project.coverage.ligatures) groups.push(tr('Lig', 'لام ألف'));
    if (project.coverage.alternates) groups.push(tr('Alt', 'بدائل'));
    return groups.join(' · ');
  };

  const handleDashboardDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFont(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (/\.(otf|ttf|woff|woff2)$/i.test(file.name)) {
      onOpenFontImport(file);
      return;
    }
    if (/\.(mft|json|zip)$/i.test(file.name)) {
      try {
        const buffer = await file.arrayBuffer();
        const result = await onImportArchive(buffer, file.name);
        if (!result.ok && result.error) setImportError(result.error);
      } catch {
        setImportError(
          tr('Failed to read the dropped project file.', 'تعذر قراءة ملف المشروع المُفلت.'),
        );
      }
    }
  };

  const launcherSidebar = (
    <aside className="h-full w-full bg-surface-well flex flex-col justify-between p-3 text-xs select-none overflow-y-auto">
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="px-2 py-1 text-[10.5px] font-medium uppercase tracking-wider text-ink-subtle">
            {tr('Library', 'المكتبة')}
          </div>
          {(
            [
              ['active', tr('Active Projects', 'المشاريع النشطة'), activeCount, Folder],
              ['archived', tr('Archived', 'المؤرشفة'), archivedCount, Archive],
              ['all', tr('All Typefaces', 'كل الخطوط'), projects.length, Folder],
            ] as const
          ).map(([key, label, count, Icon]) => {
            const isSelected = archiveFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setArchiveFilter(key)}
                className={`w-full h-7 px-2.5 flex items-center justify-between gap-2 rounded-none transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-surface-elevated text-ink-bright font-medium'
                    : 'text-ink-secondary hover:bg-white/[0.04] hover:text-ink-primary'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon
                    weight={isSelected ? 'fill' : 'regular'}
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isSelected ? 'text-ink-bright' : 'text-ink-subtle'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </span>
                <span
                  className={`font-mono text-[10.5px] tabular-nums ${
                    isSelected ? 'text-ink-primary' : 'text-[#727B8A]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-white/[0.06] space-y-1.5">
          <div className="px-2 text-[10.5px] font-medium uppercase tracking-wider text-ink-subtle">
            {tr('Quick Actions', 'إجراءات سريعة')}
          </div>
          <button
            type="button"
            onClick={onCreateNew}
            className="w-full h-7 px-2.5 flex items-center gap-2 text-[11px] studio-btn-primary rounded-none cursor-pointer"
          >
            <Plus weight="bold" className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('New Typeface', 'خط جديد')}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenFontImport(null)}
            className="w-full h-7 px-2.5 flex items-center gap-2 text-[11px] font-medium studio-btn-elevated rounded-none cursor-pointer"
          >
            <FileText weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
            <span>{tr('Import Font Binary', 'استيراد ملف خط')}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full h-7 px-2.5 flex items-center gap-2 text-[11px] font-medium studio-btn rounded-none cursor-pointer"
          >
            <UploadSimple weight="regular" className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
            <span>{tr('Open .mft / .ufo.zip', 'فتح .mft أو .ufo.zip')}</span>
          </button>
          {onOpenSampleProject && (
            <button
              type="button"
              data-testid="dashboard-sample-project-btn"
              onClick={onOpenSampleProject}
              className="w-full h-7 px-2.5 flex items-center gap-2 text-[11px] font-medium studio-btn rounded-none cursor-pointer"
            >
              <Sparkle weight="fill" className="w-3.5 h-3.5 text-accent-soft shrink-0" />
              <span>{tr('Try Sample Font', 'جرّب الخط النموذجي')}</span>
            </button>
          )}
        </div>

        <div className="pt-3 border-t border-white/[0.06] space-y-2">
          <div className="px-2 text-[10.5px] font-medium uppercase tracking-wider text-ink-subtle">
            {tr('Studio Summary', 'ملخص الاستوديو')}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="px-2.5 py-2 bg-surface-base border border-white/[0.07] rounded-none">
              <div className="text-[10px] text-ink-subtle">{tr('Outlines', 'المرسومة')}</div>
              <div dir="ltr" className="text-xs font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
                {totalOutlinedAcrossStudio}
              </div>
            </div>
            <div className="px-2.5 py-2 bg-surface-base border border-white/[0.07] rounded-none">
              <div className="text-[10px] text-ink-subtle">{tr('Kerning', 'التقارب')}</div>
              <div dir="ltr" className="text-xs font-mono font-semibold text-ink-primary tabular-nums mt-0.5">
                {totalKerningAcrossStudio}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 px-2.5 py-2 bg-surface-base border border-white/[0.06] rounded-none text-[10.5px] text-ink-subtle leading-relaxed">
        {tr(
          'Drag & drop .OTF, .TTF, .WOFF2, .MFT, or .UFO.ZIP anywhere in this window.',
          'اسحب وأفلت ملفات .OTF أو .TTF أو .WOFF2 أو .MFT أو .UFO.ZIP في أي مكان داخل النافذة.',
        )}
      </div>
    </aside>
  );

  const centerBrowserPane = (
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-surface-base">
        <div className="min-h-[44px] shrink-0 px-4 py-2 md:py-0 md:h-[44px] bg-surface-well border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-xs font-semibold tracking-tight text-ink-bright whitespace-nowrap">
              {tr('Projects', 'المشاريع')}
            </h1>
            <div
              className="md:hidden inline-flex items-center p-0.5 rounded-none bg-surface-input border border-white/[0.07] gap-0.5"
              role="group"
              aria-label={tr('Filter projects by archive status', 'تصفية المشاريع حسب حالة الأرشفة')}
            >
              {(
                [
                  ['active', `${tr('Active', 'النشطة')} (${activeCount})`],
                  ['archived', `${tr('Archived', 'المؤرشفة')} (${archivedCount})`],
                  ['all', `${tr('All', 'الكل')} (${projects.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setArchiveFilter(key)}
                  className={`px-2 py-0.5 text-[11px] rounded-none transition-colors tabular-nums cursor-pointer whitespace-nowrap ${
                    archiveFilter === key
                      ? 'bg-surface-elevated text-ink-bright font-semibold'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
            <StudioSearchInput
              wrapperClassName="flex-1 sm:flex-initial min-w-0 sm:w-56 md:w-64"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr('Filter by family, style, designer…', 'ابحث بالاسم أو النمط أو المصمم…')}
              aria-label={tr('Search font projects', 'البحث في مشاريع الخطوط')}
            />

            <button
              type="button"
              onClick={() => onOpenFontImport(null)}
              data-testid="dashboard-import-font-btn"
              aria-label={tr('Import Font', 'استيراد خط')}
              className="h-[28px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium studio-btn-elevated rounded-none cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
              <span className="hidden sm:inline">{tr('Import Font', 'استيراد خط')}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              data-testid="dashboard-import-mft-input"
              accept=".mft,.json,.afstudio.json,.zip,.ufo.zip,application/json,application/zip,application/octet-stream"
              onChange={handleArchiveFileChange}
              className="hidden"
              aria-label={tr('Import MAHARIF .mft or legacy archive file', 'استيراد ملف .mft أو أرشيف مشروع')}
            />
            <button
              type="button"
              data-testid="dashboard-import-mft-btn"
              onClick={() => fileInputRef.current?.click()}
              aria-label={tr('Import Project', 'استيراد مشروع')}
              className="h-[28px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium studio-btn rounded-none cursor-pointer whitespace-nowrap shrink-0"
            >
              <UploadSimple weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
              <span className="hidden sm:inline">{tr('Open .mft', 'فتح .mft')}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {void storageBackend}
          {recoveredCorruptedCount > 0 && (
            <div
              role="status"
              className="px-3.5 py-2 text-xs text-ink-primary bg-surface-panel border border-white/[0.08] rounded-none"
            >
              {tr(
                `Skipped ${recoveredCorruptedCount} corrupted local record(s).`,
                `تم تجاوز ${recoveredCorruptedCount} سجل تالف محلياً.`,
              )}
            </div>
          )}

          {importError && (
            <div
              role="alert"
              className="px-3.5 py-2 text-xs text-status-danger-soft bg-status-danger-surface/80 border border-status-danger/35 rounded-none flex items-center justify-between gap-4"
            >
              <span>{importError}</span>
              <button
                type="button"
                onClick={() => setImportError(null)}
                className="px-2 py-0.5 text-[11px] studio-btn-danger rounded-none cursor-pointer"
              >
                {tr('Dismiss', 'إغلاق')}
              </button>
            </div>
          )}

          <ProjectsTable
            totalProjectCount={projects.length}
            filteredProjects={filteredProjects}
            activeProjectId={activeProjectId}
            selectedProjectId={selectedProject?.id ?? null}
            hasActiveFilters={search.trim().length > 0 || archiveFilter !== 'active'}
            onResetFilters={() => {
              setSearch('');
              setArchiveFilter('active');
            }}
            onSelectProject={setSelectedProjectId}
            formatCoverageSummary={formatCoverageSummary}
            onOpenProject={onOpenProject}
            onCreateNew={onCreateNew}
            onOpenSampleProject={onOpenSampleProject}
            onOpenFontImport={onOpenFontImport}
            onOpenSnapshots={onOpenSnapshots}
            onOpenRenameDialog={openRenameDialog}
            onDuplicateProject={onDuplicateProject}
            onExportArchive={onExportArchive}
            onToggleArchive={onToggleArchive}
            onRequestDelete={setDeleteTarget}
          />
        </div>
      </div>
  );

  const mainLauncherPane = isTabletMd ? (
    <SplitPaneContainer
      storageKey="maharif-split-dash-sidebar"
      testId="split-dash-sidebar"
      direction="horizontal"
      primarySide="start"
      defaultPrimarySize={210}
      minPrimarySize={176}
      maxPrimarySize={280}
      collapsible
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      primary={launcherSidebar}
      secondary={centerBrowserPane}
    />
  ) : (
    <div className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
      {centerBrowserPane}
    </div>
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes('Files')) {
          setIsDraggingFont(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDraggingFont(false);
        }
      }}
      onDrop={(e) => void handleDashboardDrop(e)}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className={`flex-1 min-h-0 flex overflow-hidden transition-colors ${
        isDraggingFont ? 'bg-accent-surface' : ''
      }`}
    >
      {isDesktopXl ? (
        <SplitPaneContainer
          storageKey="maharif-dashboard-inspector-width"
          direction="horizontal"
          defaultPrimarySize={290}
          minPrimarySize={240}
          maxPrimarySize={400}
          primarySide="end"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          secondary={mainLauncherPane}
          primary={
            <ProjectSpecimenInspector
              project={selectedProject}
              formatCoverageSummary={formatCoverageSummary}
              onOpenProject={onOpenProject}
              onOpenSnapshots={onOpenSnapshots}
              onOpenRenameDialog={openRenameDialog}
              onExportArchive={onExportArchive}
              onToggleArchive={onToggleArchive}
            />
          }
        />
      ) : (
        mainLauncherPane
      )}

      <ProjectActionModals
        renameTarget={renameTarget}
        renameFamily={renameFamily}
        renameStyle={renameStyle}
        renameError={renameError}
        deleteTarget={deleteTarget}
        onSetRenameFamily={setRenameFamily}
        onSetRenameStyle={setRenameStyle}
        onSubmitRename={handleRenameSubmit}
        onCloseRename={() => setRenameTarget(null)}
        onConfirmDelete={onDeleteProject}
        onCloseDelete={() => setDeleteTarget(null)}
      />
    </div>
  );
}
