import { useCallback } from 'react';
import { reconcileGlyphInventory } from '../../domain/arabicInventory';
import { propagateLinkedMetrics } from '../../domain/metricsLinking';
import type {
  Anchor,
  CoverageConfig,
  FontMetadata,
  FontMetrics,
  GlyphComponentRef,
  GlyphMetrics,
  Guide,
  KerningClass,
  KerningPair,
  ProjectExportConfig,
  ProjectValidationConfig,
  ShapingConfig,
  SnapPreferences,
} from '../../domain/types';
import { trStore } from '../storeUtils';
import type { GlyphActionsBaseParams } from './types';

export function useGlyphMetricsAnchorActions({
  commitProjectMutation,
  notify,
}: GlyphActionsBaseParams) {
  const updateProjectMetadata = useCallback(
    (metadata: FontMetadata) => {
      commitProjectMutation((project) => ({ ...project, metadata }), {
        label: trStore('Update font metadata', 'تحديث بيانات عائلة الخط'),
        immediate: true,
      });
      notify('success', trStore('Saved font family metadata.', 'تم حفظ بيانات عائلة الخط.'));
    },
    [commitProjectMutation, notify],
  );

  const updateProjectMetrics = useCallback(
    (metrics: FontMetrics) => {
      commitProjectMutation((project) => ({ ...project, metrics }), {
        label: trStore('Update global metrics', 'تحديث المقاييس الرأسية'),
        coalesceKey: 'project:metrics',
        immediate: true,
      });
      notify('success', trStore('Saved global font metrics.', 'تم حفظ المقاييس الرأسية للخط.'));
    },
    [commitProjectMutation, notify],
  );

  const updateProjectCoverage = useCallback(
    (coverage: CoverageConfig) => {
      commitProjectMutation(
        (project) => {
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
        },
        {
          label: trStore('Update script coverage', 'تحديث نطاق التغطية العربية'),
          immediate: true,
          invalidateCache: 'all',
        },
      );
      notify(
        'success',
        trStore(
          'Updated Arabic script coverage and reconciled glyph slots.',
          'تم تحديث نطاق التغطية العربية ومواءمة خانات الحروف.',
        ),
      );
    },
    [commitProjectMutation, notify],
  );

  const updateShapingConfig = useCallback(
    (shapingConfig: ShapingConfig) => {
      commitProjectMutation((project) => ({ ...project, shapingConfig }), {
        label: trStore('Update shaping config', 'تحديث إعدادات التشكيل والربط'),
        immediate: true,
      });
    },
    [commitProjectMutation],
  );

  const updateExportConfig = useCallback(
    (exportConfig: ProjectExportConfig) => {
      commitProjectMutation((project) => ({ ...project, exportConfig }), {
        label: trStore('Update export settings', 'تحديث إعدادات التصدير'),
        immediate: true,
      });
    },
    [commitProjectMutation],
  );

  const updateValidationConfig = useCallback(
    (validationConfig: ProjectValidationConfig) => {
      commitProjectMutation((project) => ({ ...project, validationConfig }), {
        label: trStore('Update QA rules', 'تحديث قواعد التدقيق'),
        immediate: true,
        invalidateCache: 'none',
      });
    },
    [commitProjectMutation],
  );

  const updateKerningPairs = useCallback(
    (
      kerningPairs: KerningPair[],
      immediate = true,
      batchOptions?: { snapshotLabel?: string; toastMessage?: string },
    ) => {
      commitProjectMutation((project) => ({ ...project, kerningPairs }), {
        label:
          batchOptions?.snapshotLabel ?? trStore('Update kerning pairs', 'تعديل أزواج التقارب'),
        coalesceKey: batchOptions?.snapshotLabel ? undefined : 'kerning:pairs',
        immediate,
        safetySnapshot: batchOptions?.snapshotLabel
          ? { label: batchOptions.snapshotLabel, reason: 'auto_before_batch' }
          : undefined,
      });
      if (batchOptions?.toastMessage) {
        notify('success', batchOptions.toastMessage);
      }
    },
    [commitProjectMutation, notify],
  );

  const updateKerningClasses = useCallback(
    (kerningClasses: KerningClass[], immediate = true) => {
      commitProjectMutation((project) => ({ ...project, kerningClasses }), {
        label: trStore('Update kerning classes', 'تعديل فئات التقارب'),
        coalesceKey: immediate ? undefined : 'kerning:classes',
        immediate,
      });
    },
    [commitProjectMutation],
  );

  const updateUserGuides = useCallback(
    (userGuides: Guide[], recordProjectHistory = true) => {
      commitProjectMutation(
        (project) => ({
          ...project,
          userGuides,
        }),
        {
          label: trStore('Update guides', 'تعديل خطوط الإرشاد'),
          coalesceKey: 'guides:user',
          recordHistory: recordProjectHistory,
          immediate: false,
          invalidateCache: 'none',
        },
      );
    },
    [commitProjectMutation],
  );

  const updateSnapPreferences = useCallback(
    (snapPreferences: SnapPreferences) => {
      commitProjectMutation(
        (project) => ({
          ...project,
          snapPreferences,
        }),
        {
          label: trStore('Update snap preferences', 'تعديل إعدادات الالتقاط'),
          recordHistory: false,
          immediate: false,
          invalidateCache: 'none',
        },
      );
    },
    [commitProjectMutation],
  );

  const batchUpdateGlyphAnchors = useCallback(
    (updates: Array<{ glyphId: string; anchors: Anchor[] }>) => {
      if (updates.length === 0) return;
      const byId = new Map(updates.map((u) => [u.glyphId, u.anchors]));
      commitProjectMutation(
        (project) => ({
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
        }),
        {
          label: trStore(
            `Update anchors (${updates.length})`,
            `تحديث المرتكزات (${updates.length})`,
          ),
          immediate: true,
        },
      );
      notify(
        'success',
        trStore(
          `Added default Arabic anchors to ${updates.length} glyph${updates.length === 1 ? '' : 's'}.`,
          `تمت إضافة المرتكزات العربية الافتراضية إلى ${updates.length} حرف.`,
        ),
      );
    },
    [commitProjectMutation, notify],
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

      const byId = new Map(updates.map((u) => [u.glyphId, u]));
      const now = new Date().toISOString();
      const autoLabel =
        snapshotLabel ??
        trStore(
          `Auto before batch metrics update (${updates.length} glyphs)`,
          `نسخة تلقائية قبل تعديل المقاييس الجماعي (${updates.length} حرف)`,
        );

      commitProjectMutation(
        (project) => {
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
        },
        {
          label:
            snapshotLabel ??
            trStore(
              `Update metrics (${updates.length})`,
              `تعديل المقاييس (${updates.length})`,
            ),
          coalesceKey:
            updates.length === 1 && !snapshotLabel
              ? `metrics:${updates[0].glyphId}`
              : undefined,
          immediate: true,
          safetySnapshot:
            snapshotLabel || updates.length > 1
              ? { label: autoLabel, reason: 'auto_before_batch' }
              : undefined,
        },
      );
      if (toastMessage) {
        notify('success', toastMessage);
      }
    },
    [commitProjectMutation, notify],
  );

  return {
    updateProjectMetadata,
    updateProjectMetrics,
    updateProjectCoverage,
    updateShapingConfig,
    updateExportConfig,
    updateValidationConfig,
    updateKerningPairs,
    updateKerningClasses,
    updateUserGuides,
    updateSnapPreferences,
    batchUpdateGlyphAnchors,
    batchUpdateGlyphMetrics,
  };
}
