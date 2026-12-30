import { useCallback, useMemo, useRef, useState } from 'react';
import {
  generateVariableMastersFromSpines,
  type GenerateVariableMastersResult,
} from '../../domain/variable/spineMasterGenerator';
import type { VariableFontConfig } from '../../domain/variable/variableTypes';
import {
  createEmptyHistory,
  type WorkspaceHistoryState,
  type WorkspaceSnapshot,
} from '../../domain/workspaceEngine';
import {
  applyWorkspaceSnapshotToProject,
  buildWorkspaceHistoryKey,
  clearProjectWorkspaceHistoryMap,
  getModifiedGlyphIdsForProject,
  pushWorkspaceHistoryRecord,
  redoWorkspaceHistoryRecord,
  undoWorkspaceHistoryRecord,
} from '../storeStateDecisions';
import { trStore } from '../storeUtils';
import type { GlyphActionsBaseParams } from './types';

export function useGlyphLayerMasterActions({
  projectsRef,
  activeProjectIdRef,
  activeProject,
  commitProjectMutation,
  notify,
}: GlyphActionsBaseParams) {
  const [workspaceHistoryByKey, setWorkspaceHistoryByKey] = useState<
    Record<string, WorkspaceHistoryState>
  >({});
  const workspaceHistoryRef = useRef<Record<string, WorkspaceHistoryState>>(workspaceHistoryByKey);
  workspaceHistoryRef.current = workspaceHistoryByKey;

  const clearProjectWorkspaceHistory = useCallback((projectId: string) => {
    const next = clearProjectWorkspaceHistoryMap(workspaceHistoryRef.current, projectId);
    workspaceHistoryRef.current = next;
    setWorkspaceHistoryByKey(next);
  }, []);

  const clearAllWorkspaceHistory = useCallback(() => {
    workspaceHistoryRef.current = {};
    setWorkspaceHistoryByKey({});
  }, []);

  const modifiedGlyphIds = useMemo(
    () => getModifiedGlyphIdsForProject(workspaceHistoryByKey, activeProject?.id),
    [activeProject, workspaceHistoryByKey],
  );

  const updateVariableFontConfig = useCallback(
    (variableFont: VariableFontConfig | undefined) => {
      commitProjectMutation((project) => ({ ...project, variableFont }), {
        label: trStore('Update Variable Font config', 'تحديث إعدادات الخط المتغير'),
        immediate: true,
        invalidateCache: 'all',
      });
    },
    [commitProjectMutation],
  );

  const syncVariableFontMasters = useCallback(
    (options?: {
      preserveManualGlyphLayers?: boolean;
      enableContrastAxis?: boolean;
      enableWidthAxis?: boolean;
      enableKashidaAxis?: boolean;
    }): GenerateVariableMastersResult | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;
      const generated = generateVariableMastersFromSpines(currentProject, {
        preserveManualGlyphLayers: options?.preserveManualGlyphLayers ?? true,
        enableContrastAxis: options?.enableContrastAxis,
        enableWidthAxis: options?.enableWidthAxis,
        enableKashidaAxis: options?.enableKashidaAxis,
      });
      commitProjectMutation(
        (project) => ({
          ...project,
          variableFont: generated.variableFont,
        }),
        {
          label: trStore('Sync Variable Font masters', 'مزامنة ماسترز الخط المتغير'),
          immediate: true,
          invalidateCache: 'all',
        },
      );
      const axisTags = generated.variableFont.axes.map((a) => a.tag).join(' + ');
      if (options?.enableContrastAxis === true) {
        notify(
          'success',
          trStore(
            `Enabled CNTR axis (Nib Contrast 0–100) across ${generated.summary.masterCount} masters (${axisTags}).`,
            `تم تفعيل محور CNTR (تباين القلم 0–100) عبر ${generated.summary.masterCount} ماسترز (${axisTags}).`,
          ),
        );
      } else if (options?.enableContrastAxis === false) {
        notify(
          'success',
          trStore(
            `Disabled CNTR axis (${axisTags} · ${generated.summary.masterCount} masters).`,
            `تم إيقاف محور CNTR (${axisTags} · ${generated.summary.masterCount} ماسترز).`,
          ),
        );
      } else if (options?.enableWidthAxis === true) {
        notify(
          'success',
          trStore(
            `Enabled wdth axis (Width 75–125) across ${generated.summary.masterCount} masters (${axisTags}).`,
            `تم تفعيل محور العرض wdth (75–125) عبر ${generated.summary.masterCount} ماسترز (${axisTags}).`,
          ),
        );
      } else if (options?.enableWidthAxis === false) {
        notify(
          'success',
          trStore(
            `Disabled wdth axis (${axisTags} · ${generated.summary.masterCount} masters).`,
            `تم إيقاف محور العرض wdth (${axisTags} · ${generated.summary.masterCount} ماسترز).`,
          ),
        );
      } else if (options?.enableKashidaAxis === true) {
        notify(
          'success',
          trStore(
            `Enabled KASH axis (Kashida Elongation 0–100) across ${generated.summary.masterCount} masters (${axisTags}).`,
            `تم تفعيل محور الكشيدة KASH (0–100) عبر ${generated.summary.masterCount} ماسترز (${axisTags}).`,
          ),
        );
      } else if (options?.enableKashidaAxis === false) {
        notify(
          'success',
          trStore(
            `Disabled KASH axis (${axisTags} · ${generated.summary.masterCount} masters).`,
            `تم إيقاف محور الكشيدة KASH (${axisTags} · ${generated.summary.masterCount} ماسترز).`,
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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  const setActiveVariableMaster = useCallback(
    (masterId: string | null) => {
      commitProjectMutation(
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
        {
          label: trStore('Switch active master', 'تبديل الماستر النشط'),
          recordHistory: false,
          immediate: false,
          invalidateCache: 'none',
        },
      );
    },
    [commitProjectMutation],
  );

  const setVariablePreviewCoordinates = useCallback(
    (coordinates: Record<string, number>) => {
      commitProjectMutation(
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
        {
          label: trStore('Adjust Variable Font preview', 'تعديل معاينة الخط المتغير'),
          recordHistory: false,
          immediate: false,
          invalidateCache: 'none',
        },
      );
    },
    [commitProjectMutation],
  );

  const applyWorkspaceSnapshot = useCallback(
    (snapshot: WorkspaceSnapshot) => {
      commitProjectMutation((project) => applyWorkspaceSnapshotToProject(project, snapshot), {
        label: trStore('Workspace undo/redo', 'تراجع/إعادة ساحة الرسم'),
        recordHistory: false,
        immediate: true,
      });
    },
    [commitProjectMutation],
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
      const next = pushWorkspaceHistoryRecord(
        workspaceHistoryRef.current,
        projId,
        glyphId,
        snapshot,
      );
      workspaceHistoryRef.current = next;
      setWorkspaceHistoryByKey(next);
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
      workspaceHistoryRef.current = nextHistoryByKey;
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
      workspaceHistoryRef.current = nextHistoryByKey;
      setWorkspaceHistoryByKey(nextHistoryByKey);
      applyWorkspaceSnapshot(restored);
      return true;
    },
    [activeProjectIdRef, applyWorkspaceSnapshot],
  );

  return {
    modifiedGlyphIds,
    updateVariableFontConfig,
    syncVariableFontMasters,
    setActiveVariableMaster,
    setVariablePreviewCoordinates,
    applyWorkspaceSnapshot,
    getGlyphWorkspaceHistory,
    pushGlyphWorkspaceHistory,
    undoGlyphWorkspace,
    redoGlyphWorkspace,
    clearProjectWorkspaceHistory,
    clearAllWorkspaceHistory,
  };
}
