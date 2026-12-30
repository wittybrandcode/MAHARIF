import {
  useCallback,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { resolveFoundryProfile } from '../domain/foundryProfiles';
import { createFontProject, duplicateFontProject } from '../domain/projectFactory';
import { createWeightVariantProject } from '../domain/vector/liveSpineSync';
import {
  SAMPLE_DEMO_FAMILY_NAME,
  createSampleDemoFontProject,
} from '../domain/starterSampleProject';
import {
  resolveActiveGlyphForSession,
  type ProjectSessionMap,
} from '../domain/projectSession';
import type { NewProjectInput } from '../domain/schemas';
import type {
  BuildJob,
  FontProject,
  NavigationSection,
  ProjectSnapshot,
} from '../domain/types';
import type { ProjectRepository } from '../persistence/projectRepository';
import { downloadBytesFile } from '../services/fileDownloadService';
import type {
  CommitProjectMutationAsyncFn,
  CommitProjectMutationFn,
} from './projectTransaction';
import { resolveFallbackActiveProjectAfterDelete } from './storeStateDecisions';
import { getCurrentStudioPreferences } from './StudioPreferencesContext';
import { trStore, type StudioToast } from './storeUtils';

interface UseProjectCrudActionsParams {
  repoRef: MutableRefObject<ProjectRepository>;
  projectsRef: MutableRefObject<FontProject[]>;
  activeProjectIdRef: MutableRefObject<string | null>;
  sessionsByProjectRef: MutableRefObject<ProjectSessionMap>;
  deletedProjectIdsRef: MutableRefObject<Set<string>>;
  setSessionsByProject: Dispatch<SetStateAction<ProjectSessionMap>>;
  setOpenTabsByProject: (
    updater: (prev: Record<string, string[]>) => Record<string, string[]>,
  ) => void;
  setSelectedGlyphId: Dispatch<SetStateAction<string | null>>;
  setActiveSection: Dispatch<SetStateAction<NavigationSection>>;
  commitProjects: (
    updaterOrNext: FontProject[] | ((prev: FontProject[]) => FontProject[]),
  ) => void;
  commitActiveProjectId: (nextId: string | null) => void;
  flushPendingAutosave: (excludeProjectId?: string) => Promise<void>;
  persistProjectImmediate: (project: FontProject) => Promise<void>;
  commitProjectMutation: CommitProjectMutationFn;
  commitProjectMutationAsync: CommitProjectMutationAsyncFn;
  loadSnapshotsForProject: (projectId: string) => Promise<ProjectSnapshot[]>;
  clearProjectWorkspaceHistory: (projectId: string) => void;
  setSnapshotsByProject: Dispatch<SetStateAction<Record<string, ProjectSnapshot[]>>>;
  notify: (tone: StudioToast['tone'], message: string) => void;
}

export function useProjectCrudActions({
  repoRef,
  projectsRef,
  activeProjectIdRef,
  sessionsByProjectRef,
  deletedProjectIdsRef,
  setSessionsByProject,
  setOpenTabsByProject,
  setSelectedGlyphId,
  setActiveSection,
  commitProjects,
  commitActiveProjectId,
  flushPendingAutosave,
  persistProjectImmediate,
  commitProjectMutation,
  commitProjectMutationAsync,
  loadSnapshotsForProject,
  clearProjectWorkspaceHistory,
  setSnapshotsByProject,
  notify,
}: UseProjectCrudActionsParams) {
  const openRequestSeqRef = useRef(0);

  const syncMetaSafe = useCallback(
    async (lastOpenedProjectId: string | null) => {
      try {
        await repoRef.current.saveMeta({
          initialized: true,
          lastOpenedProjectId,
        });
      } catch {
        // Non-blocking metadata sync
      }
    },
    [repoRef],
  );

  const openProject = useCallback(
    async (projectId: string, destination: NavigationSection = 'inventory') => {
      const initialTarget = projectsRef.current.find((p) => p.id === projectId);
      if (!initialTarget) return;

      const reqSeq = ++openRequestSeqRef.current;
      await flushPendingAutosave();
      if (reqSeq !== openRequestSeqRef.current) return;

      const target = projectsRef.current.find((p) => p.id === projectId);
      if (!target) return;

      const sameProject = activeProjectIdRef.current === target.id;
      commitActiveProjectId(target.id);

      const validIds = new Set(target.glyphs.map((g) => g.id));
      const { openTabs, activeGlyphId } = resolveActiveGlyphForSession(
        sessionsByProjectRef.current[target.id],
        validIds,
        target.glyphs[0]?.id ?? null,
      );
      setSessionsByProject((prev) => ({
        ...prev,
        [target.id]: {
          ...(prev[target.id] ?? {}),
          openTabGlyphIds: openTabs,
          lastActiveGlyphId: activeGlyphId,
        },
      }));
      setSelectedGlyphId(activeGlyphId);
      setActiveSection(destination);

      if (sameProject) {
        void loadSnapshotsForProject(target.id);
      }
      await syncMetaSafe(target.id);
    },
    [
      activeProjectIdRef,
      commitActiveProjectId,
      flushPendingAutosave,
      loadSnapshotsForProject,
      projectsRef,
      sessionsByProjectRef,
      setActiveSection,
      setSelectedGlyphId,
      setSessionsByProject,
      syncMetaSafe,
    ],
  );

  const createProject = useCallback(
    async (input: NewProjectInput): Promise<FontProject> => {
      await flushPendingAutosave();
      const prefs = getCurrentStudioPreferences();
      const { defaultShowGrid, defaultGridSpacing, defaultSnapTolerancePx } = prefs.canvas;
      const foundryProfile = resolveFoundryProfile(
        prefs.foundry.profiles,
        input.foundryProfileId,
        prefs.foundry.defaultProfileId,
      );
      const created = createFontProject(input, {
        defaultShowGrid,
        defaultGridSpacing,
        defaultSnapTolerancePx,
        defaultRemoveOverlapsOnExport: prefs.export.defaultRemoveOverlapsOnExport,
        foundryProfile,
      });
      deletedProjectIdsRef.current.delete(created.id);
      await persistProjectImmediate(created);
      await syncMetaSafe(created.id);

      const firstGlyphId = created.glyphs[0]?.id ?? null;
      commitProjects((prev) => [created, ...prev]);
      commitActiveProjectId(created.id);
      setSelectedGlyphId(firstGlyphId);
      if (firstGlyphId) {
        setOpenTabsByProject((prev) => ({ ...prev, [created.id]: [firstGlyphId] }));
      }
      setActiveSection('inventory');
      notify(
        'success',
        trStore(
          `Created "${created.metadata.familyName} ${created.metadata.styleName}" with ${created.glyphs.length} glyph slots.`,
          `تم إنشاء "${created.metadata.familyName} ${created.metadata.styleName}" مع ${created.glyphs.length} خانة حرف.`,
        ),
      );
      return created;
    },
    [
      commitActiveProjectId,
      commitProjects,
      deletedProjectIdsRef,
      flushPendingAutosave,
      notify,
      persistProjectImmediate,
      setActiveSection,
      setOpenTabsByProject,
      setSelectedGlyphId,
      syncMetaSafe,
    ],
  );

  const renameProject = useCallback(
    async (projectId: string, familyName: string, styleName: string) => {
      const updated = await commitProjectMutationAsync(
        (target) => ({
          ...target,
          metadata: {
            ...target.metadata,
            familyName: familyName.trim(),
            styleName: styleName.trim(),
          },
        }),
        {
          projectId,
          label: trStore('Rename project', 'إعادة تسمية المشروع'),
          immediate: true,
          sortByUpdatedAt: true,
          invalidateCache: 'compile',
        },
      );
      if (!updated) return;
      notify(
        'success',
        trStore(
          `Renamed project to "${updated.metadata.familyName} ${updated.metadata.styleName}".`,
          `تمت إعادة تسمية المشروع إلى "${updated.metadata.familyName} ${updated.metadata.styleName}".`,
        ),
      );
    },
    [commitProjectMutationAsync, notify],
  );

  const duplicateProject = useCallback(
    async (projectId: string) => {
      await flushPendingAutosave();
      const source = projectsRef.current.find((p) => p.id === projectId);
      if (!source) return;
      const copy = duplicateFontProject(source);
      deletedProjectIdsRef.current.delete(copy.id);
      await persistProjectImmediate(copy);
      commitProjects((prev) => [copy, ...prev]);
      notify(
        'success',
        trStore(
          `Duplicated "${source.metadata.familyName}" as "${copy.metadata.familyName}".`,
          `تم نسخ "${source.metadata.familyName}" باسم "${copy.metadata.familyName}".`,
        ),
      );
    },
    [
      commitProjects,
      deletedProjectIdsRef,
      flushPendingAutosave,
      notify,
      persistProjectImmediate,
      projectsRef,
    ],
  );

  const toggleArchiveProject = useCallback(
    async (projectId: string) => {
      const updated = await commitProjectMutationAsync(
        (target) => ({
          ...target,
          archived: !target.archived,
        }),
        {
          projectId,
          label: trStore('Archive / Restore project', 'أرشفة / استعادة المشروع'),
          recordHistory: false,
          immediate: true,
          invalidateCache: 'none',
        },
      );
      if (!updated) return;
      notify(
        'neutral',
        updated.archived
          ? trStore(
              `Archived "${updated.metadata.familyName}".`,
              `تمت أرشفة "${updated.metadata.familyName}".`,
            )
          : trStore(
              `Restored "${updated.metadata.familyName}" to active projects.`,
              `تمت استعادة "${updated.metadata.familyName}" إلى المشاريع النشطة.`,
            ),
      );
    },
    [commitProjectMutationAsync, notify],
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      const target = projectsRef.current.find((p) => p.id === projectId);
      if (!target) return;

      await flushPendingAutosave(projectId);
      deletedProjectIdsRef.current.add(projectId);

      try {
        await repoRef.current.deleteProject(projectId);
      } catch (err) {
        deletedProjectIdsRef.current.delete(projectId);
        notify(
          'error',
          err instanceof Error
            ? err.message
            : trStore('Unable to delete project locally.', 'تعذر حذف المشروع من التخزين المحلي.'),
        );
        return;
      }

      clearProjectWorkspaceHistory(projectId);
      setSnapshotsByProject((prev) => {
        if (!(projectId in prev)) return prev;
        const next = { ...prev };
        delete next[projectId];
        return next;
      });
      setSessionsByProject((prev) => {
        if (!(projectId in prev)) return prev;
        const next = { ...prev };
        delete next[projectId];
        return next;
      });

      const { remaining, nextActiveProject } = resolveFallbackActiveProjectAfterDelete(
        projectsRef.current,
        projectId,
        activeProjectIdRef.current,
      );
      commitProjects(remaining);

      if (activeProjectIdRef.current === projectId) {
        commitActiveProjectId(nextActiveProject?.id ?? null);
        setSelectedGlyphId(nextActiveProject?.glyphs[0]?.id ?? null);
        await syncMetaSafe(nextActiveProject?.id ?? null);
      }
      notify(
        'neutral',
        trStore(
          `Deleted "${target.metadata.familyName} ${target.metadata.styleName}".`,
          `تم حذف "${target.metadata.familyName} ${target.metadata.styleName}".`,
        ),
      );
    },
    [
      activeProjectIdRef,
      clearProjectWorkspaceHistory,
      commitActiveProjectId,
      commitProjects,
      deletedProjectIdsRef,
      flushPendingAutosave,
      notify,
      projectsRef,
      repoRef,
      setSelectedGlyphId,
      setSessionsByProject,
      setSnapshotsByProject,
      syncMetaSafe,
    ],
  );

  const exportProjectArchive = useCallback(
    async (projectToExport?: FontProject) => {
      await flushPendingAutosave();
      const target = projectToExport
        ? (projectsRef.current.find((p) => p.id === projectToExport.id) ?? projectToExport)
        : (projectsRef.current.find((p) => p.id === activeProjectIdRef.current) ?? null);
      if (!target) return;
      try {
        const { encodeMftPackage } = await import('../domain/mftPackage');
        const encoded = encodeMftPackage(target);
        downloadBytesFile(encoded.bytes, encoded.filename, 'application/octet-stream');
        notify(
          'success',
          trStore(
            `Exported "${encoded.filename}" (${(encoded.bytes.byteLength / 1024).toFixed(1)} KB).`,
            `تم تصدير "${encoded.filename}" (${(encoded.bytes.byteLength / 1024).toFixed(1)} KB).`,
          ),
        );
      } catch {
        notify(
          'error',
          trStore(
            'Unable to package project archive (.mft).',
            'تعذر حزم ملف المشروع (.mft).',
          ),
        );
      }
    },
    [activeProjectIdRef, flushPendingAutosave, notify, projectsRef],
  );

  const exportProjectUfo = useCallback(
    async (projectToExport?: FontProject) => {
      await flushPendingAutosave();
      const target = projectToExport
        ? (projectsRef.current.find((p) => p.id === projectToExport.id) ?? projectToExport)
        : (projectsRef.current.find((p) => p.id === activeProjectIdRef.current) ?? null);
      if (!target) return;
      try {
        const { exportProjectToUfoZip } = await import('../domain/interop/ufoV3Codec');
        const encoded = exportProjectToUfoZip(target);
        downloadBytesFile(encoded.bytes, encoded.filename, 'application/zip');
        notify(
          'success',
          trStore(
            `Exported UFO v3 "${encoded.filename}" (${encoded.glyphCount} glyphs · ${(encoded.bytes.byteLength / 1024).toFixed(1)} KB).`,
            `تم تصدير مصدر UFO v3 "${encoded.filename}" (${encoded.glyphCount} محرفاً · ${(encoded.bytes.byteLength / 1024).toFixed(1)} KB).`,
          ),
        );
      } catch {
        notify(
          'error',
          trStore(
            'Unable to export UFO v3 source package (.ufo.zip).',
            'تعذر تصدير حزمة مصدر UFO v3 (.ufo.zip).',
          ),
        );
      }
    },
    [activeProjectIdRef, flushPendingAutosave, notify, projectsRef],
  );

  const importProjectArchive = useCallback(
    async (
      input: ArrayBuffer | Uint8Array | string,
      filename?: string,
    ): Promise<{ ok: boolean; error?: string }> => {
      let imported: FontProject;
      let formatLabelEn: string;
      let formatLabelAr: string;

      if (typeof input !== 'string') {
        const { isUfoZipArchive, importUfoZipToProject } = await import('../domain/interop/ufoV3Codec');
        if (isUfoZipArchive(input)) {
          const ufoResult = importUfoZipToProject(input, filename);
          if (!ufoResult.ok) {
            notify('error', ufoResult.error);
            return { ok: false, error: ufoResult.error };
          }
          imported = ufoResult.project;
          formatLabelEn = `UFO v${ufoResult.stats.ufoFormatVersion} · ${ufoResult.stats.outlinedGlyphs} outlined`;
          formatLabelAr = `UFO v${ufoResult.stats.ufoFormatVersion} · ${ufoResult.stats.outlinedGlyphs} مرسوم`;
        } else {
          const { parseAnyProjectFile } = await import('../domain/mftPackage');
          const parsed = parseAnyProjectFile(input);
          if (!parsed.ok) {
            notify('error', parsed.error);
            return { ok: false, error: parsed.error };
          }
          imported = parsed.project;
          formatLabelEn = parsed.sourceFormat === 'mft' ? '.mft' : '.afstudio.json';
          formatLabelAr = formatLabelEn;
        }
      } else {
        const { parseAnyProjectFile } = await import('../domain/mftPackage');
        const parsed = parseAnyProjectFile(input);
        if (!parsed.ok) {
          notify('error', parsed.error);
          return { ok: false, error: parsed.error };
        }
        imported = parsed.project;
        formatLabelEn = parsed.sourceFormat === 'mft' ? '.mft' : '.afstudio.json';
        formatLabelAr = formatLabelEn;
      }

      await flushPendingAutosave();
      const existingSameId = projectsRef.current.some((p) => p.id === imported.id);
      const projectToStore: FontProject = existingSameId
        ? duplicateFontProject(
            imported,
            `${imported.metadata.familyName} ${trStore('(Imported)', '(مستورد)')}`,
          )
        : { ...imported, updatedAt: new Date().toISOString() };

      deletedProjectIdsRef.current.delete(projectToStore.id);
      await persistProjectImmediate(projectToStore);
      await syncMetaSafe(projectToStore.id);

      commitProjects((prev) => [projectToStore, ...prev]);
      commitActiveProjectId(projectToStore.id);
      const firstDrawn =
        projectToStore.glyphs.find((g) => g.asset !== null && g.productionName !== 'space') ??
        projectToStore.glyphs[0] ??
        null;
      setSelectedGlyphId(firstDrawn?.id ?? null);
      setActiveSection('inventory');
      notify(
        'success',
        trStore(
          `Imported "${projectToStore.metadata.familyName} ${projectToStore.metadata.styleName}" (${projectToStore.glyphs.length} slots · ${formatLabelEn}).`,
          `تم استيراد "${projectToStore.metadata.familyName} ${projectToStore.metadata.styleName}" (${projectToStore.glyphs.length} خانة · ${formatLabelAr}).`,
        ),
      );
      return { ok: true };
    },
    [
      commitActiveProjectId,
      commitProjects,
      deletedProjectIdsRef,
      flushPendingAutosave,
      notify,
      persistProjectImmediate,
      projectsRef,
      setActiveSection,
      setSelectedGlyphId,
      syncMetaSafe,
    ],
  );

  const importCompiledFontProject = useCallback(
    async (projectToStore: FontProject): Promise<FontProject> => {
      await flushPendingAutosave();
      deletedProjectIdsRef.current.delete(projectToStore.id);
      await persistProjectImmediate(projectToStore);
      await syncMetaSafe(projectToStore.id);

      const firstOutlinedGlyph =
        projectToStore.glyphs.find((g) => g.asset !== null && g.productionName !== 'space') ??
        projectToStore.glyphs[0] ??
        null;

      commitProjects((prev) => [projectToStore, ...prev]);
      commitActiveProjectId(projectToStore.id);
      setSelectedGlyphId(firstOutlinedGlyph?.id ?? null);
      if (firstOutlinedGlyph) {
        setOpenTabsByProject((prev) => ({
          ...prev,
          [projectToStore.id]: [firstOutlinedGlyph.id],
        }));
      }
      setActiveSection('inventory');

      const importedCount = projectToStore.glyphs.filter((g) => g.asset !== null).length;
      notify(
        'success',
        trStore(
          `Imported "${projectToStore.metadata.familyName} ${projectToStore.metadata.styleName}" with ${importedCount} editable glyph outlines.`,
          `تم استيراد "${projectToStore.metadata.familyName} ${projectToStore.metadata.styleName}" مع ${importedCount} حرف قابل للتعديل.`,
        ),
      );
      return projectToStore;
    },
    [
      commitActiveProjectId,
      commitProjects,
      deletedProjectIdsRef,
      flushPendingAutosave,
      notify,
      persistProjectImmediate,
      setActiveSection,
      setOpenTabsByProject,
      setSelectedGlyphId,
      syncMetaSafe,
    ],
  );

  const upsertBuildJob = useCallback(
    (job: BuildJob) => {
      commitProjectMutation(
        (project) => {
          const exists = project.buildJobs.some((j) => j.id === job.id);
          const updatedJobs = exists
            ? project.buildJobs.map((j) => (j.id === job.id ? job : j))
            : [job, ...project.buildJobs];
          return {
            ...project,
            buildJobs: updatedJobs.slice(0, 20),
          };
        },
        {
          label: trStore('Record build job', 'تسجيل عملية بناء'),
          recordHistory: false,
          immediate: true,
          invalidateCache: 'none',
        },
      );
    },
    [commitProjectMutation],
  );

  const openSampleDemoProject = useCallback(
    async (destination: NavigationSection = 'workspace'): Promise<FontProject> => {
      const existing = projectsRef.current.find(
        (p) => !p.archived && p.metadata.familyName === SAMPLE_DEMO_FAMILY_NAME,
      );
      if (existing) {
        await openProject(existing.id, destination);
        return existing;
      }

      await flushPendingAutosave();
      const sample = createSampleDemoFontProject();
      deletedProjectIdsRef.current.delete(sample.id);
      await persistProjectImmediate(sample);
      await syncMetaSafe(sample.id);

      const preferredGlyph =
        sample.glyphs.find((g) => g.productionName === 'alef') ??
        sample.glyphs.find((g) => g.asset !== null) ??
        sample.glyphs[0] ??
        null;
      const ligatureGlyph = sample.glyphs.find((g) => g.productionName === 'lam_alef') ?? null;
      const initialTabs = [preferredGlyph?.id, ligatureGlyph?.id].filter(
        (id): id is string => Boolean(id),
      );

      commitProjects((prev) => [sample, ...prev]);
      commitActiveProjectId(sample.id);
      setSelectedGlyphId(preferredGlyph?.id ?? null);
      if (initialTabs.length > 0) {
        setOpenTabsByProject((prev) => ({
          ...prev,
          [sample.id]: Array.from(new Set(initialTabs)),
        }));
      }
      setActiveSection(destination);

      const readyCount = sample.glyphs.filter((g) => g.asset !== null).length;
      notify(
        'success',
        trStore(
          `Opened "${sample.metadata.familyName}" sample typeface (${readyCount} Live Spine Arabic glyphs ready to edit & export).`,
          `تم فتح الخط النموذجي "${sample.metadata.familyName}" (${readyCount} حرفاً عربياً بالسبلاين الحي جاهزة للتعديل والتصدير).`,
        ),
      );
      return sample;
    },
    [
      commitActiveProjectId,
      commitProjects,
      deletedProjectIdsRef,
      flushPendingAutosave,
      notify,
      openProject,
      persistProjectImmediate,
      projectsRef,
      setActiveSection,
      setOpenTabsByProject,
      setSelectedGlyphId,
      syncMetaSafe,
    ],
  );

  const createWeightVariant = useCallback(
    async (options: {
      styleName: string;
      weightMultiplier: number;
      openAfterCreate?: boolean;
    }): Promise<FontProject | null> => {
      const current = projectsRef.current.find((p) => p.id === activeProjectIdRef.current) ?? null;
      if (!current) return null;

      const { variantProject, affectedGlyphCount, totalSpineCount } = createWeightVariantProject(
        current,
        {
          styleName: options.styleName,
          weightMultiplier: options.weightMultiplier,
          rebalanceSpacing: true,
        },
      );

      if (totalSpineCount === 0) {
        notify(
          'warning',
          trStore(
            'Weight variants require Live Variable Spine glyphs. Draw or convert strokes to Live Spines first.',
            'توليد الأوزان يتطلب حروفاً مرسومة بالسبلاين الحي المتغير أولاً.',
          ),
        );
        return null;
      }

      await flushPendingAutosave();
      deletedProjectIdsRef.current.delete(variantProject.id);
      await persistProjectImmediate(variantProject);

      commitProjects((prev) => [variantProject, ...prev]);

      if (options.openAfterCreate) {
        await syncMetaSafe(variantProject.id);
        commitActiveProjectId(variantProject.id);
        const firstOutlined =
          variantProject.glyphs.find((g) => g.asset !== null && g.productionName !== 'space') ??
          variantProject.glyphs[0] ??
          null;
        setSelectedGlyphId(firstOutlined?.id ?? null);
      }

      notify(
        'success',
        trStore(
          `Created "${variantProject.metadata.familyName} ${variantProject.metadata.styleName}" (${affectedGlyphCount} glyphs scaled ×${options.weightMultiplier}).`,
          `تم إنشاء وزن "${variantProject.metadata.familyName} ${variantProject.metadata.styleName}" (تعديل ${affectedGlyphCount} حرف ×${options.weightMultiplier}).`,
        ),
      );
      return variantProject;
    },
    [
      activeProjectIdRef,
      commitActiveProjectId,
      commitProjects,
      deletedProjectIdsRef,
      flushPendingAutosave,
      notify,
      persistProjectImmediate,
      projectsRef,
      setSelectedGlyphId,
      syncMetaSafe,
    ],
  );

  return {
    openProject,
    createProject,
    openSampleDemoProject,
    renameProject,
    duplicateProject,
    createWeightVariant,
    toggleArchiveProject,
    deleteProject,
    exportProjectArchive,
    exportProjectUfo,
    importProjectArchive,
    importCompiledFontProject,
    upsertBuildJob,
  };
}
