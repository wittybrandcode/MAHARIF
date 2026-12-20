import { useCallback } from 'react';
import {
  insertTemplatePackIntoProject,
  type InsertTemplatePackResult,
  type TemplateInsertMode,
} from '../../domain/arabicOrnamentTemplates';
import {
  runBatchAutoFixOnProject,
  type BatchAutoFixReport,
} from '../../domain/batchAutoFix';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
} from '../../domain/componentResolver';
import { createDefaultGlyphMetrics } from '../../domain/fontUnits';
import type {
  GlyphComponentRef,
  GlyphDefinition,
  GlyphForm,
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

      commitProjectMutation(
        (project) => ({
          ...project,
          glyphs: [...project.glyphs, created],
        }),
        {
          label: trStore(`Add custom glyph "${cleanName}"`, `إضافة المحرف "${cleanName}"`),
          immediate: true,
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

  const batchAutoFixProject = useCallback((): BatchAutoFixReport | null => {
    const currentProject = projectsRef.current.find(
      (p) => p.id === activeProjectIdRef.current,
    );
    if (!currentProject) return null;

    const { nextProject, report } = runBatchAutoFixOnProject(currentProject);

    if (report.fixedGlyphCount > 0) {
      const restoreSnapshotProject = currentProject;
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
            commitProjectMutation(() => restoreSnapshotProject, {
              label: trStore('Undo Batch Auto-Fix', 'تراجع عن الإصلاح الشامل'),
              immediate: true,
              invalidateCache: 'all',
            });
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
  }, [activeProjectIdRef, commitProjectMutation, notify, projectsRef]);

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
    insertOrnamentTemplates,
    batchAutoFixProject,
    applyTargetedValidationFix,
  };
}
