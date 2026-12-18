import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { reconcileGlyphInventory } from '../domain/arabicInventory';
import {
  applySmartDotComponentsToProject,
  realignDependentSmartDots,
  type ApplySmartDotsOptions,
  type ApplySmartDotsResult,
} from '../domain/arabicSmartTools';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
  syncDependentGlyphMetrics,
} from '../domain/componentResolver';
import {
  generateArabicSiblingsFromRoots,
  type GenerateArabicSiblingsOptions,
  type GenerateArabicSiblingsResult,
} from '../domain/arabicRootBuilder';
import {
  runBatchAutoFixOnProject,
  type BatchAutoFixReport,
} from '../domain/batchAutoFix';
import type { LatinCompanionMergeResult } from '../domain/fontImport/latinCompanionMerger';
import {
  scaleProjectLiveSpinesWeight as scaleProjectLiveSpinesWeightDomain,
  syncProjectLiveSpineStyle as syncProjectLiveSpineStyleDomain,
  type ProjectLiveSpineStylePatch,
} from '../domain/vector/liveSpineSync';
import { createDefaultGlyphMetrics } from '../domain/fontUnits';
import { propagateLinkedMetrics } from '../domain/metricsLinking';
import {
  generateVariableMastersFromSpines,
  type GenerateVariableMastersResult,
} from '../domain/variable/spineMasterGenerator';
import type { VariableFontConfig } from '../domain/variable/variableTypes';
import {
  createProjectSnapshotRecord,
  MAX_SNAPSHOTS_PER_PROJECT,
} from '../domain/projectSnapshots';
import { buildGlyphImportPatch, type SvgImportAnalysis } from '../domain/svgImporter';
import {
  applyTargetedValidationFix as applyTargetedValidationFixDomain,
  type TargetedValidationFixResult,
} from '../domain/validation';
import type {
  Anchor,
  CoverageConfig,
  FontMetadata,
  FontMetrics,
  FontProject,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphForm,
  GlyphMetrics,
  GlyphStatus,
  Guide,
  KerningClass,
  KerningPair,
  OpenTypeFeatureTag,
  ProjectExportConfig,
  ProjectSnapshot,
  ProjectValidationConfig,
  ShapingConfig,
  SnapPreferences,
  ValidationFixActionId,
} from '../domain/types';
import {
  createEmptyHistory,
  type WorkspaceHistoryState,
  type WorkspaceSnapshot,
} from '../domain/workspaceEngine';
import type { ProjectRepository } from '../persistence/projectRepository';
import {
  applyWorkspaceSnapshotToProject,
  buildWorkspaceHistoryKey,
  clearProjectWorkspaceHistoryMap,
  getModifiedGlyphIdsForProject,
  pushWorkspaceHistoryRecord,
  redoWorkspaceHistoryRecord,
  removeOwnArtworkFromGlyph,
  undoWorkspaceHistoryRecord,
} from './storeStateDecisions';
import { trStore, type StudioToast } from './storeUtils';

interface UseGlyphSlotActionsParams {
  repoRef: MutableRefObject<ProjectRepository>;
  projectsRef: MutableRefObject<FontProject[]>;
  activeProjectIdRef: MutableRefObject<string | null>;
  activeProject: FontProject | null;
  setSnapshotsByProject: Dispatch<SetStateAction<Record<string, ProjectSnapshot[]>>>;
  updateActiveProject: (
    updater: (current: FontProject) => FontProject,
    immediate?: boolean,
  ) => void;
  notify: (
    tone: StudioToast['tone'],
    message: string,
    action?: StudioToast['action'],
  ) => void;
}

export function useGlyphSlotActions({
  repoRef,
  projectsRef,
  activeProjectIdRef,
  activeProject,
  setSnapshotsByProject,
  updateActiveProject,
  notify,
}: UseGlyphSlotActionsParams) {
  const [workspaceHistoryByKey, setWorkspaceHistoryByKey] = useState<
    Record<string, WorkspaceHistoryState>
  >({});
  const workspaceHistoryRef = useRef<Record<string, WorkspaceHistoryState>>(workspaceHistoryByKey);
  workspaceHistoryRef.current = workspaceHistoryByKey;

  const clearProjectWorkspaceHistory = useCallback((projectId: string) => {
    setWorkspaceHistoryByKey((prev) => clearProjectWorkspaceHistoryMap(prev, projectId));
  }, []);

  const modifiedGlyphIds = useMemo(
    () => getModifiedGlyphIdsForProject(workspaceHistoryByKey, activeProject?.id),
    [activeProject, workspaceHistoryByKey],
  );

  const updateProjectMetadata = useCallback(
    (metadata: FontMetadata) => {
      updateActiveProject((project) => ({ ...project, metadata }), true);
      notify('success', trStore('Saved font family metadata.', 'تم حفظ بيانات عائلة الخط.'));
    },
    [notify, updateActiveProject],
  );

  const updateProjectMetrics = useCallback(
    (metrics: FontMetrics) => {
      updateActiveProject((project) => ({ ...project, metrics }), true);
      notify('success', trStore('Saved global font metrics.', 'تم حفظ المقاييس الرأسية للخط.'));
    },
    [notify, updateActiveProject],
  );

  const updateProjectCoverage = useCallback(
    (coverage: CoverageConfig) => {
      updateActiveProject((project) => {
        const reconciled = reconcileGlyphInventory(project.glyphs, coverage, project.metrics);
        return {
          ...project,
          coverage,
          glyphs: reconciled,
          shapingConfig: {
            ...project.shapingConfig,
            enableMandatoryLamAlef: coverage.ligatures
              ? project.shapingConfig.enableMandatoryLamAlef
              : false,
            enableMarkToBase: coverage.diacritics
              ? project.shapingConfig.enableMarkToBase
              : false,
            enableMarkToMark: coverage.diacritics
              ? project.shapingConfig.enableMarkToMark
              : false,
            enableStylisticAlternates: coverage.alternates
              ? project.shapingConfig.enableStylisticAlternates
              : false,
          },
        };
      }, true);
      notify(
        'success',
        trStore(
          'Updated Arabic script coverage and reconciled glyph slots.',
          'تم تحديث نطاق التغطية العربية ومواءمة خانات الحروف.',
        ),
      );
    },
    [notify, updateActiveProject],
  );

  const updateShapingConfig = useCallback(
    (shapingConfig: ShapingConfig) => {
      updateActiveProject((project) => ({ ...project, shapingConfig }), true);
    },
    [updateActiveProject],
  );

  const updateExportConfig = useCallback(
    (exportConfig: ProjectExportConfig) => {
      updateActiveProject((project) => ({ ...project, exportConfig }), true);
    },
    [updateActiveProject],
  );

  const updateValidationConfig = useCallback(
    (validationConfig: ProjectValidationConfig) => {
      updateActiveProject((project) => ({ ...project, validationConfig }), true);
    },
    [updateActiveProject],
  );

  const updateVariableFontConfig = useCallback(
    (variableFont: VariableFontConfig | undefined) => {
      updateActiveProject((project) => ({ ...project, variableFont }), true);
    },
    [updateActiveProject],
  );

  const syncVariableFontMasters = useCallback(
    (options?: {
      preserveManualGlyphLayers?: boolean;
      enableContrastAxis?: boolean;
    }): GenerateVariableMastersResult | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;
      const generated = generateVariableMastersFromSpines(currentProject, {
        preserveManualGlyphLayers: options?.preserveManualGlyphLayers ?? true,
        enableContrastAxis: options?.enableContrastAxis,
      });
      updateActiveProject(
        (project) => ({
          ...project,
          variableFont: generated.variableFont,
        }),
        true,
      );
      const axisTags = generated.variableFont.axes.map((a) => a.tag).join(' + ');
      if (options?.enableContrastAxis === true) {
        notify(
          'success',
          trStore(
            `Enabled 2nd Arabic axis CNTR (Nib Contrast 0–100) across ${generated.summary.masterCount} masters (${axisTags}).`,
            `تم تفعيل المحور العربي الثاني CNTR (تباين القلم 0–100) عبر ${generated.summary.masterCount} ماسترز (${axisTags}).`,
          ),
        );
      } else if (options?.enableContrastAxis === false) {
        notify(
          'success',
          trStore(
            `Switched back to single-axis Weight (${axisTags}) with ${generated.summary.masterCount} masters.`,
            `تم العودة إلى محور السماكة الأحادي (${axisTags}) مع ${generated.summary.masterCount} ماسترز.`,
          ),
        );
      } else {
        notify(
          'success',
          trStore(
            `Synced ${generated.summary.masterCount} Variable Font masters (${axisTags} · ${generated.summary.compatibleGlyphCount} topologically compatible glyphs).`,
            `تمت مزامنة ${generated.summary.masterCount} ماسترز للخط المتغير (${axisTags} · ${generated.summary.compatibleGlyphCount} محرفاً متوافقاً طوبولوجياً).`,
          ),
        );
      }
      return generated;
    },
    [activeProjectIdRef, notify, projectsRef, updateActiveProject],
  );

  const setActiveVariableMaster = useCallback(
    (masterId: string | null) => {
      updateActiveProject(
        (project) => {
          if (!project.variableFont) return project;
          return {
            ...project,
            variableFont: {
              ...project.variableFont,
              activeMasterId: masterId,
            },
          };
        },
        false,
      );
    },
    [updateActiveProject],
  );

  const setVariablePreviewCoordinates = useCallback(
    (coordinates: Record<string, number>) => {
      updateActiveProject(
        (project) => {
          if (!project.variableFont) return project;
          return {
            ...project,
            variableFont: {
              ...project.variableFont,
              previewCoordinates: {
                ...project.variableFont.previewCoordinates,
                ...coordinates,
              },
            },
          };
        },
        false,
      );
    },
    [updateActiveProject],
  );

  const updateKerningPairs = useCallback(
    (
      kerningPairs: KerningPair[],
      immediate = true,
      batchOptions?: { snapshotLabel?: string; toastMessage?: string },
    ) => {
      if (batchOptions?.snapshotLabel) {
        const currentProject = projectsRef.current.find(
          (p) => p.id === activeProjectIdRef.current,
        );
        if (currentProject) {
          const projectId = currentProject.id;
          const safetySnap = createProjectSnapshotRecord(
            currentProject,
            batchOptions.snapshotLabel,
            'auto_before_batch',
          );
          void repoRef.current
            .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
            .then((kept) => {
              setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
            })
            .catch(() => {
              // Non-blocking safety snapshot
            });
        }
      }
      updateActiveProject((project) => ({ ...project, kerningPairs }), immediate);
      if (batchOptions?.toastMessage) {
        notify('success', batchOptions.toastMessage);
      }
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  const updateKerningClasses = useCallback(
    (kerningClasses: KerningClass[], immediate = true) => {
      updateActiveProject((project) => ({ ...project, kerningClasses }), immediate);
    },
    [updateActiveProject],
  );

  const updateGlyphSlot = useCallback(
    (glyphId: string, patch: Partial<GlyphDefinition>, immediate = false) => {
      updateActiveProject((project) => {
        const mapped = project.glyphs.map((g) =>
          g.id === glyphId
            ? {
                ...g,
                ...patch,
                updatedAt: new Date().toISOString(),
              }
            : g,
        );
        const affectsGeometry =
          'asset' in patch || 'metrics' in patch || 'components' in patch;
        if (!affectsGeometry) {
          return { ...project, glyphs: mapped };
        }
        const synced = syncDependentGlyphMetrics(mapped, [glyphId]);
        const propagated = propagateLinkedMetrics(synced);
        const realigned = realignDependentSmartDots(propagated.glyphs, [glyphId], project.metrics);
        return {
          ...project,
          glyphs: realigned,
        };
      }, immediate);
    },
    [updateActiveProject],
  );

  const updateUserGuides = useCallback(
    (userGuides: Guide[]) => {
      updateActiveProject((project) => ({
        ...project,
        userGuides,
      }));
    },
    [updateActiveProject],
  );

  const updateSnapPreferences = useCallback(
    (snapPreferences: SnapPreferences) => {
      updateActiveProject((project) => ({
        ...project,
        snapPreferences,
      }));
    },
    [updateActiveProject],
  );

  const applyWorkspaceSnapshot = useCallback(
    (snapshot: WorkspaceSnapshot) => {
      updateActiveProject((project) => applyWorkspaceSnapshotToProject(project, snapshot), true);
    },
    [updateActiveProject],
  );

  const getGlyphWorkspaceHistory = useCallback(
    (glyphId: string): WorkspaceHistoryState => {
      const projId = activeProjectIdRef.current;
      if (!projId) return createEmptyHistory();
      return (
        workspaceHistoryByKey[buildWorkspaceHistoryKey(projId, glyphId)] ??
        createEmptyHistory()
      );
    },
    [activeProjectIdRef, workspaceHistoryByKey],
  );

  const pushGlyphWorkspaceHistory = useCallback(
    (glyphId: string, snapshot: WorkspaceSnapshot) => {
      const projId = activeProjectIdRef.current;
      if (!projId) return;
      setWorkspaceHistoryByKey((prev) =>
        pushWorkspaceHistoryRecord(prev, projId, glyphId, snapshot),
      );
    },
    [activeProjectIdRef],
  );

  const undoGlyphWorkspace = useCallback(
    (glyphId: string, currentSnapshot: WorkspaceSnapshot): boolean => {
      const projId = activeProjectIdRef.current;
      if (!projId) return false;
      const { nextHistoryByKey, restored } = undoWorkspaceHistoryRecord(
        workspaceHistoryRef.current,
        projId,
        glyphId,
        currentSnapshot,
      );
      if (!restored) return false;
      setWorkspaceHistoryByKey(nextHistoryByKey);
      applyWorkspaceSnapshot(restored);
      return true;
    },
    [activeProjectIdRef, applyWorkspaceSnapshot],
  );

  const redoGlyphWorkspace = useCallback(
    (glyphId: string, currentSnapshot: WorkspaceSnapshot): boolean => {
      const projId = activeProjectIdRef.current;
      if (!projId) return false;
      const { nextHistoryByKey, restored } = redoWorkspaceHistoryRecord(
        workspaceHistoryRef.current,
        projId,
        glyphId,
        currentSnapshot,
      );
      if (!restored) return false;
      setWorkspaceHistoryByKey(nextHistoryByKey);
      applyWorkspaceSnapshot(restored);
      return true;
    },
    [activeProjectIdRef, applyWorkspaceSnapshot],
  );

  const batchUpdateGlyphAnchors = useCallback(
    (updates: Array<{ glyphId: string; anchors: Anchor[] }>) => {
      if (updates.length === 0) return;
      const byId = new Map(updates.map((u) => [u.glyphId, u.anchors]));
      updateActiveProject((project) => ({
        ...project,
        glyphs: project.glyphs.map((g) => {
          const nextAnchors = byId.get(g.id);
          return nextAnchors
            ? {
                ...g,
                anchors: nextAnchors,
                updatedAt: new Date().toISOString(),
              }
            : g;
        }),
      }), true);
      notify(
        'success',
        trStore(
          `Added default Arabic anchors to ${updates.length} glyph${updates.length === 1 ? '' : 's'}.`,
          `تمت إضافة الأنكورز العربية الافتراضية إلى ${updates.length} حرف.`,
        ),
      );
    },
    [notify, updateActiveProject],
  );

  const importGlyphSvg = useCallback(
    (
      glyphId: string,
      analysis: SvgImportAnalysis,
      filename: string,
      preserveExistingMetrics: boolean,
    ) => {
      const currentProject = projectsRef.current.find((p) => p.id === activeProjectIdRef.current);
      const target = currentProject?.glyphs.find((g) => g.id === glyphId);
      if (!target) return;

      const importedName = target.productionName;
      const warningCount = analysis.warnings.length;
      const wasReplacement = target.asset !== null;

      updateActiveProject((project) => {
        const currentTarget = project.glyphs.find((g) => g.id === glyphId);
        if (!currentTarget) return project;
        const patch = buildGlyphImportPatch(
          analysis,
          filename,
          currentTarget,
          project.metrics,
          preserveExistingMetrics,
        );

        const nextGlyphs = project.glyphs.map((g) =>
          g.id === glyphId ? { ...g, ...patch } : g,
        );
        const synced = syncDependentGlyphMetrics(nextGlyphs, [glyphId]);
        const propagated = propagateLinkedMetrics(synced).glyphs;
        return {
          ...project,
          glyphs: realignDependentSmartDots(propagated, [glyphId], project.metrics),
        };
      }, true);

      notify(
        warningCount > 0 ? 'warning' : 'success',
        wasReplacement
          ? trStore(
              `Replaced SVG in "${importedName}"${warningCount > 0 ? ` (${warningCount} warning${warningCount === 1 ? '' : 's'})` : ''}.`,
              `تم استبدال SVG في "${importedName}"${warningCount > 0 ? ` (${warningCount} تنبيه)` : ''}.`,
            )
          : trStore(
              `Imported SVG into "${importedName}"${warningCount > 0 ? ` (${warningCount} warning${warningCount === 1 ? '' : 's'})` : ''}.`,
              `تم استيراد SVG إلى "${importedName}"${warningCount > 0 ? ` (${warningCount} تنبيه)` : ''}.`,
            ),
      );
    },
    [activeProjectIdRef, notify, projectsRef, updateActiveProject],
  );

  const batchImportGlyphSvgs = useCallback(
    (
      entries: Array<{
        glyphId: string;
        analysis: SvgImportAnalysis;
        filename: string;
      }>,
      preserveExistingMetrics: boolean,
    ) => {
      const currentProject = projectsRef.current.find((p) => p.id === activeProjectIdRef.current);
      if (!currentProject || entries.length === 0) return;
      const entryByGlyphId = new Map<
        string,
        { glyphId: string; analysis: SvgImportAnalysis; filename: string }
      >();
      for (const entry of entries) {
        entryByGlyphId.set(entry.glyphId, entry);
      }

      const matchedGlyphs = currentProject.glyphs.filter((g) => entryByGlyphId.has(g.id));
      if (matchedGlyphs.length === 0) return;

      const importedCount = matchedGlyphs.length;
      const replacedCount = matchedGlyphs.filter((g) => g.asset !== null).length;
      const warningCount = matchedGlyphs.filter((g) => {
        const entry = entryByGlyphId.get(g.id);
        return (entry?.analysis.warnings.length ?? 0) > 0;
      }).length;

      // Save an automatic safety snapshot before overwriting existing outlines in a batch import
      if (replacedCount > 0 || currentProject.glyphs.some((g) => g.asset !== null)) {
        const projectId = currentProject.id;
        const safetySnap = createProjectSnapshotRecord(
          currentProject,
          trStore(
            `Auto before batch SVG import (${importedCount} glyphs)`,
            `نسخة تلقائية قبل الاستيراد المجمع (${importedCount} حرف)`,
          ),
          'auto_before_batch',
        );
        void repoRef.current
          .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
          .then((kept) => {
            setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
          })
          .catch(() => {
            // Non-blocking safety snapshot
          });
      }

      updateActiveProject((project) => {
        const nextGlyphs = project.glyphs.map((glyph) => {
          const entry = entryByGlyphId.get(glyph.id);
          if (!entry) return glyph;
          const patch = buildGlyphImportPatch(
            entry.analysis,
            entry.filename,
            glyph,
            project.metrics,
            preserveExistingMetrics,
          );
          return { ...glyph, ...patch };
        });
        const importedIds = matchedGlyphs.map((g) => g.id);
        const synced = syncDependentGlyphMetrics(nextGlyphs, importedIds);
        const propagated = propagateLinkedMetrics(synced).glyphs;
        return {
          ...project,
          glyphs: realignDependentSmartDots(propagated, importedIds, project.metrics),
        };
      }, true);

      const parts: string[] = [];
      if (replacedCount > 0) parts.push(trStore(`${replacedCount} replaced`, `${replacedCount} مستبدل`));
      if (warningCount > 0) parts.push(trStore(`${warningCount} with warnings`, `${warningCount} بتنبيهات`));
      const suffix = parts.length > 0 ? ` (${parts.join(trStore(', ', '، '))})` : '';
      notify(
        warningCount > 0 ? 'warning' : 'success',
        trStore(
          `Batch imported ${importedCount} glyph${importedCount === 1 ? '' : 's'}${suffix}.`,
          `تم استيراد ${importedCount} حرف دفعة واحدة${suffix}.`,
        ),
      );
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  const removeGlyphArtwork = useCallback(
    (glyphId: string) => {
      const currentProject = projectsRef.current.find((p) => p.id === activeProjectIdRef.current);
      const target = currentProject?.glyphs.find((g) => g.id === glyphId);
      if (!target) return;

      const removedName = target.productionName;
      updateActiveProject((project) => {
        const currentTarget = project.glyphs.find((g) => g.id === glyphId);
        if (!currentTarget) return project;
        const glyphsById = buildGlyphLookupMap(project.glyphs);
        const now = new Date().toISOString();
        const nextGlyphs = project.glyphs.map((g) =>
          g.id === glyphId ? removeOwnArtworkFromGlyph(g, glyphsById, now) : g,
        );
        const synced = syncDependentGlyphMetrics(nextGlyphs, [glyphId]);
        const propagated = propagateLinkedMetrics(synced).glyphs;
        return {
          ...project,
          glyphs: realignDependentSmartDots(propagated, [glyphId], project.metrics),
        };
      }, true);

      notify(
        'neutral',
        trStore(
          `Removed artwork from "${removedName}". Slot identity and notes preserved.`,
          `تمت إزالة الرسم من "${removedName}" مع حفظ بيانات الخانة والملاحظات.`,
        ),
      );
    },
    [activeProjectIdRef, notify, projectsRef, updateActiveProject],
  );

  const setGlyphStatus = useCallback(
    (glyphId: string, status: GlyphStatus) => {
      updateActiveProject((project) => {
        const glyphsById = buildGlyphLookupMap(project.glyphs);
        return {
          ...project,
          glyphs: project.glyphs.map((g) => {
            if (g.id !== glyphId) return g;
            if (!glyphHasResolvedArtwork(g, glyphsById) && status !== 'empty') return g;
            return {
              ...g,
              status,
              updatedAt: new Date().toISOString(),
            };
          }),
        };
      }, true);
    },
    [updateActiveProject],
  );

  const addCustomGlyphSlot = useCallback(
    (input: {
      productionName: string;
      kind: 'ligature' | 'alternate';
      openTypeFeature: OpenTypeFeatureTag;
      baseChar?: string;
      arabicName?: string;
      transliteration?: string;
      form?: GlyphForm;
      componentSourceNames?: string[];
    }): GlyphDefinition | null => {
      const active = projectsRef.current.find((p) => p.id === activeProjectIdRef.current) ?? null;
      if (!active) return null;

      const cleanName = input.productionName
        .trim()
        .replace(/[^A-Za-z0-9._-]+/g, '_')
        .replace(/^_+|_+$/g, '');
      if (!cleanName) {
        notify(
          'warning',
          trStore(
            'Enter a valid Latin production name (e.g. lam_meem.liga) to create a custom glyph.',
            'أدخل اسم إنتاج لاتينياً صالحاً (مثل lam_meem.liga) لإنشاء خانة حرف مخصّص.',
          ),
        );
        return null;
      }

      const existing = active.glyphs.find((g) => g.productionName === cleanName);
      if (existing) {
        notify(
          'warning',
          trStore(
            `Glyph "${cleanName}" already exists in this project. Opened existing slot instead.`,
            `الحرف "${cleanName}" موجود مسبقاً في هذا المشروع؛ تم استخدام الخانة الموجودة.`,
          ),
        );
        return existing;
      }

      const now = new Date().toISOString();
      const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const newId = `glyph_custom_${baseSlug}_${Date.now().toString(36)}`;
      const isLigature = input.kind === 'ligature';
      const defaultForm: GlyphForm = input.form ?? (isLigature ? 'ligature' : 'isolated');
      const defaultMetrics = createDefaultGlyphMetrics(active.metrics, false);

      const byName = new Map(active.glyphs.map((g) => [g.productionName, g]));
      const components: GlyphComponentRef[] = [];
      let cursorX = 0;
      const compSources = (input.componentSourceNames ?? [])
        .map((n) => byName.get(n))
        .filter((g): g is GlyphDefinition => Boolean(g));
      const totalWidth = compSources.reduce((acc, s) => acc + s.metrics.advanceWidth, 0);
      cursorX = totalWidth;
      compSources.forEach((src, idx) => {
        cursorX -= src.metrics.advanceWidth;
        components.push({
          id: `comp_init_${idx}_${Date.now().toString(36)}`,
          sourceGlyphId: src.id,
          offsetX: Math.round(cursorX),
          offsetY: 0,
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
          order: idx,
        });
      });

      if (compSources.length > 0 && totalWidth > 0) {
        defaultMetrics.advanceWidth = Math.round(totalWidth);
      }

      const glyphsById = buildGlyphLookupMap(active.glyphs);
      const hasAnyCompArtwork = components.some((c) => {
        const src = glyphsById.get(c.sourceGlyphId);
        return src ? glyphHasResolvedArtwork(src, glyphsById) : false;
      });

      const created: GlyphDefinition = {
        id: newId,
        productionName: cleanName,
        category: isLigature ? 'ligatures' : 'alternates',
        baseChar: input.baseChar?.trim() || cleanName,
        referenceDisplay: input.baseChar?.trim() || cleanName,
        unicode: null,
        baseUnicode: null,
        arabicName:
          input.arabicName?.trim() ||
          (isLigature ? `رباط ${cleanName}` : `بديل ${cleanName}`),
        transliteration: input.transliteration?.trim() || cleanName,
        joiningType: isLigature ? 'ligature' : 'dual',
        form: defaultForm,
        openTypeFeature: input.openTypeFeature,
        required: false,
        status: hasAnyCompArtwork ? 'imported' : 'empty',
        asset: null,
        components,
        metrics: defaultMetrics,
        anchors: [],
        guides: [],
        validationIssues: [],
        notes: '',
        updatedAt: now,
      };

      updateActiveProject(
        (project) => ({
          ...project,
          glyphs: [...project.glyphs, created],
        }),
        true,
      );
      notify(
        'success',
        trStore(
          `Added OpenType glyph slot "${cleanName}" (${input.openTypeFeature}).`,
          `تمت إضافة خانة الحرف "${cleanName}" لميزة (${input.openTypeFeature}).`,
        ),
      );
      return created;
    },
    [activeProjectIdRef, notify, projectsRef, updateActiveProject],
  );

  const applySmartDotComponents = useCallback(
    (options: ApplySmartDotsOptions): ApplySmartDotsResult | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;

      const result = applySmartDotComponentsToProject(currentProject, options);

      if (result.linkedGlyphIds.length > 1) {
        const projectId = currentProject.id;
        const safetySnap = createProjectSnapshotRecord(
          currentProject,
          trStore(
            `Auto before smart dot components (${result.linkedGlyphIds.length} glyphs)`,
            `نسخة تلقائية قبل تطبيق النقاط الذكية (${result.linkedGlyphIds.length} حرف)`,
          ),
          'auto_before_batch',
        );
        void repoRef.current
          .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
          .then((kept) => {
            setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
          })
          .catch(() => {
            // Non-blocking safety snapshot
          });
      }

      updateActiveProject(() => result.nextProject, true);

      const linkedCount = result.linkedGlyphIds.length;
      const createdCount = result.createdMasters.length;
      if (linkedCount > 0) {
        notify(
          'success',
          trStore(
            `Linked smart dot components onto ${linkedCount} glyph${linkedCount === 1 ? '' : 's'}${createdCount > 0 ? ` (${createdCount} master${createdCount === 1 ? '' : 's'} created)` : ''}.`,
            `تم ربط مكونات النقاط الذكية على ${linkedCount} حرف${createdCount > 0 ? ` (مع إنشاء ${createdCount} أصل نقطي)` : ''}.`,
          ),
        );
      } else if (createdCount > 0) {
        notify(
          'success',
          trStore(
            `Created ${createdCount} reusable master dot component${createdCount === 1 ? '' : 's'}.`,
            `تم إنشاء ${createdCount} أصل نقطي قابل لإعادة الاستخدام.`,
          ),
        );
      } else {
        notify(
          'neutral',
          trStore(
            'No dotted letters matched the selected scope.',
            'لم تطابق أي حروف منقوطة النطاق المحدد.',
          ),
        );
      }

      return result;
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  const batchUpdateGlyphMetrics = useCallback(
    (
      updates: Array<{
        glyphId: string;
        metrics: GlyphMetrics;
        components?: GlyphComponentRef[];
      }>,
      toastMessage?: string,
      snapshotLabel?: string,
    ) => {
      if (updates.length === 0) return;

      if (snapshotLabel || updates.length > 1) {
        const currentProject = projectsRef.current.find(
          (p) => p.id === activeProjectIdRef.current,
        );
        if (currentProject) {
          const projectId = currentProject.id;
          const label =
            snapshotLabel ??
            trStore(
              `Auto before batch metrics update (${updates.length} glyphs)`,
              `نسخة تلقائية قبل تعديل المقاييس الجماعي (${updates.length} حرف)`,
            );
          const safetySnap = createProjectSnapshotRecord(
            currentProject,
            label,
            'auto_before_batch',
          );
          void repoRef.current
            .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
            .then((kept) => {
              setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
            })
            .catch(() => {
              // Non-blocking safety snapshot
            });
        }
      }

      const byId = new Map(updates.map((u) => [u.glyphId, u]));
      const now = new Date().toISOString();
      updateActiveProject((project) => {
        const mapped = project.glyphs.map((g) => {
          const patch = byId.get(g.id);
          if (!patch) return g;
          return {
            ...g,
            metrics: patch.metrics,
            ...(patch.components ? { components: patch.components } : {}),
            updatedAt: now,
          };
        });
        const propagated = propagateLinkedMetrics(mapped);
        return {
          ...project,
          glyphs: propagated.glyphs,
        };
      }, true);
      if (toastMessage) {
        notify('success', toastMessage);
      }
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  const batchAutoFixProject = useCallback((): BatchAutoFixReport | null => {
    const currentProject = projectsRef.current.find(
      (p) => p.id === activeProjectIdRef.current,
    );
    if (!currentProject) return null;

    const { nextProject, report } = runBatchAutoFixOnProject(currentProject);

    if (report.fixedGlyphCount > 0) {
      const projectId = currentProject.id;
      const safetySnap = createProjectSnapshotRecord(
        currentProject,
        trStore(
          `Auto before batch auto-fix (${report.fixedGlyphCount} glyphs)`,
          `نسخة تلقائية قبل الإصلاح الشامل (${report.fixedGlyphCount} حرف)`,
        ),
        'auto_before_batch',
      );
      void repoRef.current
        .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
        .then((kept) => {
          setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
        })
        .catch(() => {
          // Non-blocking safety snapshot
        });

      updateActiveProject(() => nextProject, true);
      const restoreSnapshotProject = currentProject;
      notify(
        'success',
        trStore(
          `Batch Auto-Fix cleaned ${report.fixedGlyphCount} glyph${report.fixedGlyphCount === 1 ? '' : 's'}.`,
          `تم إصلاح ${report.fixedGlyphCount} محرف تلقائياً في المشروع.`,
        ),
        {
          label: trStore('Undo', 'تراجع'),
          onClick: () => {
            updateActiveProject(() => restoreSnapshotProject, true);
            notify(
              'neutral',
              trStore(
                'Restored project backup from before Batch Auto-Fix.',
                'تم استرجاع النسخة الاحتياطية لما قبل الإصلاح الشامل.',
              ),
            );
          },
        },
      );
    } else {
      notify(
        'neutral',
        trStore(
          'All outlines and metrics are already clean — no fixes needed.',
          'جميع المسارات والمقاييس سليمة بالفعل ولا تحتاج لإصلاح.',
        ),
      );
    }

    return report;
  }, [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject]);

  const applyTargetedValidationFix = useCallback(
    (
      fixAction: ValidationFixActionId,
      targetGlyphIds?: string[],
    ): TargetedValidationFixResult | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;

      const result = applyTargetedValidationFixDomain(
        currentProject,
        fixAction,
        targetGlyphIds,
      );

      if (result.fixedCount > 0) {
        if (result.fixedCount > 1) {
          const projectId = currentProject.id;
          const safetySnap = createProjectSnapshotRecord(
            currentProject,
            trStore(
              `Auto before targeted QA fix (${result.fixedCount})`,
              `نسخة تلقائية قبل الإصلاح الفوري (${result.fixedCount})`,
            ),
            'auto_before_batch',
          );
          void repoRef.current
            .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
            .then((kept) => {
              setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
            })
            .catch(() => {
              // Non-blocking safety snapshot
            });
        }

        updateActiveProject(() => result.nextProject, true);
        notify('success', trStore(result.summaryEn, result.summaryAr));
      } else {
        notify('neutral', trStore(result.summaryEn, result.summaryAr));
      }

      return result;
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  const scaleProjectLiveSpinesWeight = useCallback(
    (multiplier: number): { updatedGlyphCount: number; updatedSpineCount: number } | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject || !Number.isFinite(multiplier) || multiplier <= 0) return null;

      const {
        project: nextProject,
        affectedGlyphCount: updatedGlyphCount,
        totalSpineCount: updatedSpineCount,
      } = scaleProjectLiveSpinesWeightDomain(currentProject, multiplier);

      if (updatedSpineCount > 0) {
        const projectId = currentProject.id;
        const factorLabel = `${Math.round(multiplier * 100)}%`;
        const safetySnap = createProjectSnapshotRecord(
          currentProject,
          trStore(
            `Auto before spine weight scale (${factorLabel})`,
            `نسخة تلقائية قبل تعديل سماكة السبلاين (${factorLabel})`,
          ),
          'auto_before_batch',
        );
        void repoRef.current
          .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
          .then((kept) => {
            setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
          })
          .catch(() => {
            // Non-blocking safety snapshot
          });

        updateActiveProject(() => nextProject, true);
        const restoreSnapshotProject = currentProject;
        notify(
          'success',
          trStore(
            `Scaled ${updatedSpineCount} live spine${updatedSpineCount === 1 ? '' : 's'} across ${updatedGlyphCount} glyph${updatedGlyphCount === 1 ? '' : 's'} (${factorLabel}).`,
            `تم تعديل سماكة ${updatedSpineCount} سبلاين حي عبر ${updatedGlyphCount} حرف (${factorLabel}).`,
          ),
          {
            label: trStore('Undo', 'تراجع'),
            onClick: () => {
              updateActiveProject(() => restoreSnapshotProject, true);
              notify(
                'neutral',
                trStore(
                  'Restored project backup from before spine weight scaling.',
                  'تم استرجاع النسخة الاحتياطية لما قبل تعديل سماكة السبلاين.',
                ),
              );
            },
          },
        );
      } else {
        notify(
          'neutral',
          trStore(
            'No live spines found in this project to scale.',
            'لا توجد مسارات سبلاين حية في هذا المشروع لتعديل سماكتها.',
          ),
        );
      }

      return { updatedGlyphCount, updatedSpineCount };
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  const generateArabicSiblings = useCallback(
    (options?: GenerateArabicSiblingsOptions): GenerateArabicSiblingsResult | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;

      const result = generateArabicSiblingsFromRoots(currentProject, options);
      if (result.generatedGlyphIds.length > 0) {
        const projectId = currentProject.id;
        const safetySnap = createProjectSnapshotRecord(
          currentProject,
          trStore(
            `Auto before 18-root sibling generation (${result.generatedGlyphIds.length} glyphs)`,
            `نسخة تلقائية قبل توليد الحروف الشقيقة (${result.generatedGlyphIds.length} حرف)`,
          ),
          'auto_before_batch',
        );
        void repoRef.current
          .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
          .then((kept) => {
            setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
          })
          .catch(() => {
            // Non-blocking safety snapshot
          });

        updateActiveProject(() => result.nextProject, true);
        const restoreSnapshotProject = currentProject;
        notify(
          'success',
          trStore(
            `Generated ${result.generatedGlyphIds.length} Arabic sibling glyph${result.generatedGlyphIds.length === 1 ? '' : 's'} from your roots (${result.dottedGlyphCount} with Smart Dots).`,
            `تم توليد ${result.generatedGlyphIds.length} حرف عربي شقيق من الجذور المرسومة (${result.dottedGlyphCount} مع نقاط ذكية).`,
          ),
          {
            label: trStore('Undo', 'تراجع'),
            onClick: () => {
              updateActiveProject(() => restoreSnapshotProject, true);
              notify(
                'neutral',
                trStore(
                  'Restored project backup from before sibling generation.',
                  'تم استرجاع النسخة الاحتياطية لما قبل توليد الحروف الشقيقة.',
                ),
              );
            },
          },
        );
      } else {
        notify(
          'neutral',
          trStore(
            'Draw at least one core root glyph (e.g. Beh, Hah, Seen, Dal) with empty siblings first.',
            'ارسم جذراً أساسياً واحداً على الأقل (مثل الباء أو الحاء أو السين) لتوليد الحروف الشقيقة الفارغة.',
          ),
        );
      }

      return result;
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  const syncProjectQalamStyle = useCallback(
    (
      stylePatch: ProjectLiveSpineStylePatch,
    ): { updatedGlyphCount: number; updatedSpineCount: number } | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;

      const {
        project: nextProject,
        affectedGlyphCount: updatedGlyphCount,
        totalSpineCount: updatedSpineCount,
      } = syncProjectLiveSpineStyleDomain(currentProject, stylePatch);

      if (updatedSpineCount > 0) {
        const projectId = currentProject.id;
        const safetySnap = createProjectSnapshotRecord(
          currentProject,
          trStore(
            `Auto before global Qalam style sync (${updatedGlyphCount} glyphs)`,
            `نسخة تلقائية قبل توحيد إعدادات القلم (${updatedGlyphCount} حرف)`,
          ),
          'auto_before_batch',
        );
        void repoRef.current
          .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
          .then((kept) => {
            setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
          })
          .catch(() => {
            // Non-blocking safety snapshot
          });

        updateActiveProject(() => nextProject, true);
        const restoreSnapshotProject = currentProject;
        notify(
          'success',
          trStore(
            `Synced Qalam style across ${updatedSpineCount} live spine${updatedSpineCount === 1 ? '' : 's'} in ${updatedGlyphCount} glyph${updatedGlyphCount === 1 ? '' : 's'}.`,
            `تم توحيد إعدادات القلم على ${updatedSpineCount} سبلاين حي عبر ${updatedGlyphCount} حرف.`,
          ),
          {
            label: trStore('Undo', 'تراجع'),
            onClick: () => {
              updateActiveProject(() => restoreSnapshotProject, true);
              notify(
                'neutral',
                trStore(
                  'Restored project backup from before Qalam style sync.',
                  'تم استرجاع النسخة الاحتياطية لما قبل توحيد إعدادات القلم.',
                ),
              );
            },
          },
        );
      } else {
        notify(
          'neutral',
          trStore(
            'No live spines found in this project to sync.',
            'لا توجد مسارات سبلاين حية في هذا المشروع لتوحيدها.',
          ),
        );
      }

      return { updatedGlyphCount, updatedSpineCount };
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  const mergeLatinCompanionIntoActiveProject = useCallback(
    (result: LatinCompanionMergeResult) => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject || !result.ok || result.importedCount === 0) return;

      const projectId = currentProject.id;
      const safetySnap = createProjectSnapshotRecord(
        currentProject,
        trStore(
          `Auto before Latin companion merge (${result.importedCount} glyphs)`,
          `نسخة تلقائية قبل دمج الحروف اللاتينية والأرقام (${result.importedCount} حرف)`,
        ),
        'auto_before_batch',
      );
      void repoRef.current
        .saveSnapshot(safetySnap, MAX_SNAPSHOTS_PER_PROJECT)
        .then((kept) => {
          setSnapshotsByProject((prev) => ({ ...prev, [projectId]: kept }));
        })
        .catch(() => {
          // Non-blocking safety snapshot
        });

      updateActiveProject(() => result.nextProject, true);
      const restoreSnapshotProject = currentProject;
      notify(
        'success',
        trStore(
          `Merged ${result.importedCount} Latin/numeral glyph${result.importedCount === 1 ? '' : 's'} from "${result.sourceFamilyName}" (scale ${Math.round(result.appliedScaleFactor * 100)}%).`,
          `تم دمج ${result.importedCount} حرفاً/رقماً لاتينياً من "${result.sourceFamilyName}" (بمقياس ${Math.round(result.appliedScaleFactor * 100)}%).`,
        ),
        {
          label: trStore('Undo', 'تراجع'),
          onClick: () => {
            updateActiveProject(() => restoreSnapshotProject, true);
            notify(
              'neutral',
              trStore(
                'Restored project backup from before Latin companion merge.',
                'تم استرجاع النسخة الاحتياطية لما قبل دمج الحروف اللاتينية.',
              ),
            );
          },
        },
      );
    },
    [activeProjectIdRef, notify, projectsRef, repoRef, setSnapshotsByProject, updateActiveProject],
  );

  return {
    modifiedGlyphIds,
    updateProjectMetadata,
    updateProjectMetrics,
    updateProjectCoverage,
    updateShapingConfig,
    updateExportConfig,
    updateValidationConfig,
    updateVariableFontConfig,
    syncVariableFontMasters,
    setActiveVariableMaster,
    setVariablePreviewCoordinates,
    updateKerningPairs,
    updateKerningClasses,
    updateGlyphSlot,
    addCustomGlyphSlot,
    applySmartDotComponents,
    generateArabicSiblings,
    updateUserGuides,
    updateSnapPreferences,
    applyWorkspaceSnapshot,
    getGlyphWorkspaceHistory,
    pushGlyphWorkspaceHistory,
    undoGlyphWorkspace,
    redoGlyphWorkspace,
    batchUpdateGlyphAnchors,
    batchUpdateGlyphMetrics,
    batchAutoFixProject,
    applyTargetedValidationFix,
    scaleProjectLiveSpinesWeight,
    syncProjectQalamStyle,
    mergeLatinCompanionIntoActiveProject,
    importGlyphSvg,
    batchImportGlyphSvgs,
    removeGlyphArtwork,
    setGlyphStatus,
    clearProjectWorkspaceHistory,
  };
}
