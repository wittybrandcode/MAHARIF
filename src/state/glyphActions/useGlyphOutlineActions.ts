import { useCallback } from 'react';
import { realignDependentSmartDots } from '../../domain/arabicSmartTools';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
  syncDependentGlyphMetrics,
} from '../../domain/componentResolver';
import { propagateLinkedMetrics } from '../../domain/metricsLinking';
import { buildGlyphImportPatch, type SvgImportAnalysis } from '../../domain/svgImporter';
import type { GlyphDefinition, GlyphStatus } from '../../domain/types';
import { removeOwnArtworkFromGlyph } from '../storeStateDecisions';
import { trStore } from '../storeUtils';
import type { GlyphActionsBaseParams } from './types';

export function useGlyphOutlineActions({
  projectsRef,
  activeProjectIdRef,
  commitProjectMutation,
  notify,
}: GlyphActionsBaseParams) {
  const updateGlyphSlot = useCallback(
    (
      glyphId: string,
      patch: Partial<GlyphDefinition>,
      immediate = false,
      recordProjectHistory = true,
    ) => {
      const affectsGeometry =
        'asset' in patch || 'metrics' in patch || 'components' in patch;
      commitProjectMutation(
        (project) => {
          const mapped = project.glyphs.map((g) =>
            g.id === glyphId
              ? {
                  ...g,
                  ...patch,
                  updatedAt: new Date().toISOString(),
                }
              : g,
          );
          if (!affectsGeometry) {
            return { ...project, glyphs: mapped };
          }
          const synced = syncDependentGlyphMetrics(mapped, [glyphId]);
          const propagated = propagateLinkedMetrics(synced);
          const realigned = realignDependentSmartDots(
            propagated.glyphs,
            [glyphId],
            project.metrics,
          );
          return {
            ...project,
            glyphs: realigned,
          };
        },
        {
          label: trStore('Edit glyph', 'تعديل المحرف'),
          coalesceKey: `glyph:${glyphId}`,
          recordHistory: recordProjectHistory,
          immediate,
          invalidateCache: affectsGeometry || 'anchors' in patch ? 'compile' : 'none',
        },
      );
    },
    [commitProjectMutation],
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

      commitProjectMutation(
        (project) => {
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
        },
        {
          label: trStore(`Import SVG (${importedName})`, `استيراد SVG (${importedName})`),
          immediate: true,
        },
      );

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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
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

      const needsSafetySnapshot =
        replacedCount > 0 || currentProject.glyphs.some((g) => g.asset !== null);

      commitProjectMutation(
        (project) => {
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
        },
        {
          label: trStore(
            `Batch SVG import (${importedCount})`,
            `استيراد SVG مجمّع (${importedCount})`,
          ),
          immediate: true,
          invalidateCache: 'all',
          safetySnapshot: needsSafetySnapshot
            ? {
                label: trStore(
                  `Auto before batch SVG import (${importedCount} glyphs)`,
                  `نسخة تلقائية قبل الاستيراد المجمع (${importedCount} حرف)`,
                ),
                reason: 'auto_before_batch',
              }
            : undefined,
        },
      );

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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  const removeGlyphArtwork = useCallback(
    (glyphId: string) => {
      const currentProject = projectsRef.current.find((p) => p.id === activeProjectIdRef.current);
      const target = currentProject?.glyphs.find((g) => g.id === glyphId);
      if (!target) return;

      const removedName = target.productionName;
      commitProjectMutation(
        (project) => {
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
        },
        {
          label: trStore(`Clear artwork (${removedName})`, `مسح رسم (${removedName})`),
          immediate: true,
        },
      );

      notify(
        'neutral',
        trStore(
          `Removed artwork from "${removedName}". Slot identity and notes preserved.`,
          `تمت إزالة الرسم من "${removedName}" مع حفظ بيانات الخانة والملاحظات.`,
        ),
      );
    },
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  const setGlyphStatus = useCallback(
    (glyphId: string, status: GlyphStatus) => {
      commitProjectMutation(
        (project) => {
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
        },
        {
          label: trStore('Change glyph status', 'تغيير حالة المحرف'),
          immediate: true,
          invalidateCache: 'none',
        },
      );
    },
    [commitProjectMutation],
  );

  return {
    updateGlyphSlot,
    importGlyphSvg,
    batchImportGlyphSvgs,
    removeGlyphArtwork,
    setGlyphStatus,
  };
}
