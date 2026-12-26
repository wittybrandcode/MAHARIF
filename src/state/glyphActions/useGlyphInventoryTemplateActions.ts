import { useCallback, useState } from 'react';
import {
  insertTemplatePackIntoProject,
  type InsertTemplatePackResult,
  type TemplateInsertMode,
} from '../../domain/arabicOrnamentTemplates';
import {
  createAutoFixUndoSnapshot,
  restoreAutoFixUndoSnapshot,
  runBatchAutoFixOnProject,
  type AutoFixUndoSnapshot,
  type BatchAutoFixReport,
} from '../../domain/batchAutoFix';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
} from '../../domain/componentResolver';
import {
  isDeletableCustomGlyphSlot,
  isStylisticAlternateSlot,
} from '../../domain/stylisticAlternates';
import { createDefaultGlyphMetrics } from '../../domain/fontUnits';
import type {
  GlyphComponentRef,
  GlyphDefinition,
  GlyphForm,
  JoiningType,
  OpenTypeFeatureTag,
  ValidationFixActionId,
} from '../../domain/types';
import {
  applyTargetedValidationFix as applyTargetedValidationFixDomain,
  type TargetedValidationFixResult,
} from '../../domain/validation';
import { trStore } from '../storeUtils';
import type { GlyphActionsBaseParams } from './types';

export function useGlyphInventoryTemplateActions({
  projectsRef,
  activeProjectIdRef,
  commitProjectMutation,
  notify,
}: GlyphActionsBaseParams) {
  const [lastAutoFixSnapshot, setLastAutoFixSnapshot] = useState<AutoFixUndoSnapshot | null>(null);

  const addCustomGlyphSlot = useCallback(
    (input: {
      productionName: string;
      kind: 'ligature' | 'alternate';
      openTypeFeature: OpenTypeFeatureTag;
      baseChar?: string;
      baseUnicode?: string | null;
      referenceDisplay?: string;
      arabicName?: string;
      transliteration?: string;
      joiningType?: JoiningType;
      form?: GlyphForm;
      componentSourceNames?: string[];
      duplicateFromGlyphId?: string;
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
      const sourceGlyph = input.duplicateFromGlyphId
        ? active.glyphs.find((g) => g.id === input.duplicateFromGlyphId) ?? null
        : null;
      const defaultForm: GlyphForm =
        input.form ?? sourceGlyph?.form ?? (isLigature ? 'ligature' : 'isolated');
      const defaultMetrics = sourceGlyph
        ? { ...sourceGlyph.metrics }
        : createDefaultGlyphMetrics(active.metrics, false);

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
      } else if (sourceGlyph && components.length === 0 && sourceGlyph.components?.length) {
        sourceGlyph.components.forEach((comp, idx) => {
          components.push({
            ...comp,
            id: `comp_dup_${idx}_${Date.now().toString(36)}`,
          });
        });
      }

      const clonedAsset = sourceGlyph?.asset
        ? {
            ...sourceGlyph.asset,
            id: `asset_dup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            importedAt: now,
            normalizedPathData: [...sourceGlyph.asset.normalizedPathData],
            viewBox: { ...sourceGlyph.asset.viewBox },
            boundsInFontUnits: { ...sourceGlyph.asset.boundsInFontUnits },
            warnings: [...sourceGlyph.asset.warnings],
          }
        : null;

      const clonedAnchors = sourceGlyph?.anchors.length
        ? sourceGlyph.anchors.map((a, idx) => ({
            ...a,
            id: `anchor_dup_${idx}_${Date.now().toString(36)}`,
          }))
        : [];

      const glyphsById = buildGlyphLookupMap(active.glyphs);
      const hasAnyCompArtwork = components.some((c) => {
        const src = glyphsById.get(c.sourceGlyphId);
        return src ? glyphHasResolvedArtwork(src, glyphsById) : false;
      });
      const hasArtwork =
        Boolean(clonedAsset && clonedAsset.normalizedPathData.length > 0) || hasAnyCompArtwork;

      const resolvedBaseChar = input.baseChar?.trim() || sourceGlyph?.baseChar || cleanName;
      const resolvedReferenceDisplay =
        input.referenceDisplay?.trim() || sourceGlyph?.referenceDisplay || resolvedBaseChar;

      const created: GlyphDefinition = {
        id: newId,
        productionName: cleanName,
        category: isLigature ? 'ligatures' : 'alternates',
        baseChar: resolvedBaseChar,
        referenceDisplay: resolvedReferenceDisplay,
        unicode: null,
        baseUnicode:
          input.baseUnicode !== undefined
            ? input.baseUnicode
            : (sourceGlyph?.baseUnicode ?? sourceGlyph?.unicode ?? null),
        arabicName:
          input.arabicName?.trim() ||
          (isLigature ? `رباط ${cleanName}` : `بديل ${cleanName}`),
        transliteration: input.transliteration?.trim() || cleanName,
        joiningType:
          input.joiningType ?? sourceGlyph?.joiningType ?? (isLigature ? 'ligature' : 'dual'),
        form: defaultForm,
        openTypeFeature: input.openTypeFeature,
        required: false,
        status: hasArtwork ? 'imported' : 'empty',
        asset: clonedAsset,
        components,
        metrics: defaultMetrics,
        anchors: clonedAnchors,
        guides: [],
        validationIssues: [],
        notes: sourceGlyph
          ? `Stylistic alternate (${input.openTypeFeature}) created from ${sourceGlyph.productionName}.`
          : '',
        updatedAt: now,
      };

      commitProjectMutation(
        (project) => ({
          ...project,
          coverage:
            input.kind === 'alternate'
              ? { ...project.coverage, alternates: true }
              : project.coverage,
          shapingConfig:
            input.kind === 'alternate' && input.openTypeFeature === 'salt'
              ? { ...project.shapingConfig, enableStylisticAlternates: true }
              : project.shapingConfig,
          glyphs: [...project.glyphs, created],
        }),
        {
          label: trStore(`Add custom glyph "${cleanName}"`, `إضافة المحرف "${cleanName}"`),
          immediate: true,
          invalidateCache: 'all',
        },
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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  const removeCustomGlyphSlot = useCallback(
    (glyphId: string): boolean => {
      const active = projectsRef.current.find((p) => p.id === activeProjectIdRef.current) ?? null;
      if (!active) return false;
      const target = active.glyphs.find((g) => g.id === glyphId);
      if (!target) return false;

      if (!isDeletableCustomGlyphSlot(target)) {
        notify(
          'warning',
          trStore(
            `Slot "${target.productionName}" is a core Unicode or required glyph and cannot be deleted.`,
            `الخانة "${target.productionName}" أساسية أو مطلوبة ولا يمكن حذفها.`,
          ),
        );
        return false;
      }

      commitProjectMutation(
        (project) => {
          const nextGlyphs = project.glyphs.filter((g) => g.id !== glyphId);
          const hasRemainingAlternates = nextGlyphs.some((g) => isStylisticAlternateSlot(g));
          const nextContextualRules = (project.shapingConfig.contextualRules ?? []).filter(
            (r) =>
              r.targetGlyphName !== target.productionName &&
              r.replacementGlyphName !== target.productionName,
          );
          const nextCustomLigatures = (project.shapingConfig.customLigatures ?? []).filter(
            (l) => l.replacementGlyphName !== target.productionName,
          );
          return {
            ...project,
            coverage: {
              ...project.coverage,
              alternates: hasRemainingAlternates,
            },
            shapingConfig: {
              ...project.shapingConfig,
              contextualRules: nextContextualRules,
              customLigatures: nextCustomLigatures,
            },
            glyphs: nextGlyphs,
          };
        },
        {
          label: trStore(
            `Delete custom slot "${target.productionName}"`,
            `حذف الخانة المخصصة "${target.productionName}"`,
          ),
          immediate: true,
          invalidateCache: 'all',
        },
      );
      notify(
        'neutral',
        trStore(
          `Removed custom slot "${target.productionName}".`,
          `تم حذف خانة البديل "${target.productionName}".`,
        ),
      );
      return true;
    },
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  const insertOrnamentTemplates = useCallback(
    (
      templateIds: readonly string[],
      mode: TemplateInsertMode = 'starter_vector',
    ): InsertTemplatePackResult | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;
      const result = insertTemplatePackIntoProject(currentProject, templateIds, mode);
      if (result.insertedGlyphIds.length === 0) {
        notify(
          'neutral',
          trStore(
            'Selected ornament/symbol templates are already in this project.',
            'القوالب المحددة موجودة بالفعل في هذا المشروع.',
          ),
        );
        return result;
      }
      commitProjectMutation(() => result.project, {
        label: trStore(
          `Insert ornament templates (${result.insertedGlyphIds.length})`,
          `إدراج قوالب زخارف (${result.insertedGlyphIds.length})`,
        ),
        immediate: true,
        invalidateCache: 'all',
      });
      notify(
        'success',
        trStore(
          `Added ${result.insertedGlyphIds.length} ornament/symbol template${result.insertedGlyphIds.length === 1 ? '' : 's'}${result.addedLigatureRuleCount > 0 ? ` and ${result.addedLigatureRuleCount} OpenType dlig rule(s)` : ''}.`,
          `تمت إضافة ${result.insertedGlyphIds.length} قالب زخرفة/رمز${result.addedLigatureRuleCount > 0 ? ` مع ${result.addedLigatureRuleCount} قاعدة OpenType dlig` : ''}.`,
        ),
      );
      return result;
    },
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  const restoreSnapshotAndNotify = useCallback(
    (snapshot: AutoFixUndoSnapshot): boolean => {
      if (snapshot.projectId !== activeProjectIdRef.current) return false;
      const restored = restoreAutoFixUndoSnapshot(snapshot);
      commitProjectMutation(() => restored, {
        label: trStore('Undo Batch Auto-Fix', 'تراجع عن الإصلاح الشامل'),
        immediate: true,
        invalidateCache: 'all',
      });
      setLastAutoFixSnapshot(null);
      notify(
        'neutral',
        trStore(
          'Restored project backup from before Batch Auto-Fix.',
          'تم استرجاع النسخة الاحتياطية لما قبل الإصلاح الشامل.',
        ),
      );
      return true;
    },
    [activeProjectIdRef, commitProjectMutation, notify],
  );

  const undoLastBatchAutoFix = useCallback((): boolean => {
    if (!lastAutoFixSnapshot) return false;
    return restoreSnapshotAndNotify(lastAutoFixSnapshot);
  }, [lastAutoFixSnapshot, restoreSnapshotAndNotify]);

  const batchAutoFixProject = useCallback((): BatchAutoFixReport | null => {
    const currentProject = projectsRef.current.find(
      (p) => p.id === activeProjectIdRef.current,
    );
    if (!currentProject) return null;

    const { nextProject, report } = runBatchAutoFixOnProject(currentProject);
    const anyChanges =
      report.fixedGlyphCount > 0 ||
      (report.orphanKerningRemovedCount ?? 0) > 0 ||
      (report.brokenOtRulesRemovedCount ?? 0) > 0;

    if (anyChanges) {
      const undoSnapshot = createAutoFixUndoSnapshot(currentProject, report);
      setLastAutoFixSnapshot(undoSnapshot);
      commitProjectMutation(() => nextProject, {
        label: trStore(
          `Batch Auto-Fix (${report.fixedGlyphCount} glyphs)`,
          `إصلاح شامل (${report.fixedGlyphCount} حرف)`,
        ),
        immediate: true,
        invalidateCache: 'all',
        safetySnapshot: {
          label: trStore(
            `Auto before batch auto-fix (${report.fixedGlyphCount} glyphs)`,
            `نسخة تلقائية قبل الإصلاح الشامل (${report.fixedGlyphCount} حرف)`,
          ),
          reason: 'auto_before_batch',
        },
      });
      notify(
        'success',
        trStore(
          `Batch Auto-Fix cleaned ${report.fixedGlyphCount} glyph${report.fixedGlyphCount === 1 ? '' : 's'}.`,
          `تم إصلاح ${report.fixedGlyphCount} محرف تلقائياً في المشروع.`,
        ),
        {
          label: trStore('Undo', 'تراجع'),
          onClick: () => {
            restoreSnapshotAndNotify(undoSnapshot);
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
  }, [activeProjectIdRef, commitProjectMutation, notify, projectsRef, restoreSnapshotAndNotify]);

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
        commitProjectMutation(() => result.nextProject, {
          label: trStore(
            `Targeted QA fix (${result.fixedCount})`,
            `إصلاح فوري (${result.fixedCount})`,
          ),
          immediate: true,
          invalidateCache: 'all',
          safetySnapshot:
            result.fixedCount > 1
              ? {
                  label: trStore(
                    `Auto before targeted QA fix (${result.fixedCount})`,
                    `نسخة تلقائية قبل الإصلاح الفوري (${result.fixedCount})`,
                  ),
                  reason: 'auto_before_batch',
                }
              : undefined,
        });
        notify('success', trStore(result.summaryEn, result.summaryAr));
      } else {
        notify('neutral', trStore(result.summaryEn, result.summaryAr));
      }

      return result;
    },
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  return {
    addCustomGlyphSlot,
    removeCustomGlyphSlot,
    insertOrnamentTemplates,
    batchAutoFixProject,
    undoLastBatchAutoFix,
    lastAutoFixSnapshotProjectId: lastAutoFixSnapshot?.projectId ?? null,
    applyTargetedValidationFix,
  };
}
