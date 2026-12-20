import { useCallback } from 'react';
import {
  generateArabicSiblingsFromRoots,
  type GenerateArabicSiblingsOptions,
  type GenerateArabicSiblingsResult,
} from '../../domain/arabicRootBuilder';
import {
  applySmartDotComponentsToProject,
  type ApplySmartDotsOptions,
  type ApplySmartDotsResult,
} from '../../domain/arabicSmartTools';
import type { LatinCompanionMergeResult } from '../../domain/fontImport/latinCompanionMerger';
import {
  scaleProjectLiveSpinesWeight as scaleProjectLiveSpinesWeightDomain,
  syncProjectLiveSpineStyle as syncProjectLiveSpineStyleDomain,
  type ProjectLiveSpineStylePatch,
} from '../../domain/vector/liveSpineSync';
import { trStore } from '../storeUtils';
import type { GlyphActionsBaseParams } from './types';

export function useGlyphComponentRootActions({
  projectsRef,
  activeProjectIdRef,
  commitProjectMutation,
  notify,
}: GlyphActionsBaseParams) {
  const applySmartDotComponents = useCallback(
    (options: ApplySmartDotsOptions): ApplySmartDotsResult | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;

      const result = applySmartDotComponentsToProject(currentProject, options);

      commitProjectMutation(() => result.nextProject, {
        label: trStore('Apply smart dot components', 'تطبيق مكونات النقاط الذكية'),
        immediate: true,
        invalidateCache: 'all',
        safetySnapshot:
          result.linkedGlyphIds.length > 1
            ? {
                label: trStore(
                  `Auto before smart dot components (${result.linkedGlyphIds.length} glyphs)`,
                  `نسخة تلقائية قبل تطبيق النقاط الذكية (${result.linkedGlyphIds.length} حرف)`,
                ),
                reason: 'auto_before_batch',
              }
            : undefined,
      });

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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  const generateArabicSiblings = useCallback(
    (options?: GenerateArabicSiblingsOptions): GenerateArabicSiblingsResult | null => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject) return null;

      const result = generateArabicSiblingsFromRoots(currentProject, options);
      if (result.generatedGlyphIds.length > 0) {
        const restoreSnapshotProject = currentProject;
        commitProjectMutation(() => result.nextProject, {
          label: trStore(
            `Generate Arabic siblings (${result.generatedGlyphIds.length})`,
            `توليد الحروف الشقيقة (${result.generatedGlyphIds.length})`,
          ),
          immediate: true,
          invalidateCache: 'all',
          safetySnapshot: {
            label: trStore(
              `Auto before 18-root sibling generation (${result.generatedGlyphIds.length} glyphs)`,
              `نسخة تلقائية قبل توليد الحروف الشقيقة (${result.generatedGlyphIds.length} حرف)`,
            ),
            reason: 'auto_before_batch',
          },
        });
        notify(
          'success',
          trStore(
            `Generated ${result.generatedGlyphIds.length} Arabic sibling glyph${result.generatedGlyphIds.length === 1 ? '' : 's'} from your roots (${result.dottedGlyphCount} with Smart Dots).`,
            `تم توليد ${result.generatedGlyphIds.length} حرف عربي شقيق من الجذور المرسومة (${result.dottedGlyphCount} مع نقاط ذكية).`,
          ),
          {
            label: trStore('Undo', 'تراجع'),
            onClick: () => {
              commitProjectMutation(() => restoreSnapshotProject, {
                label: trStore('Undo sibling generation', 'تراجع عن توليد الحروف الشقيقة'),
                immediate: true,
                invalidateCache: 'all',
              });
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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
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
        const factorLabel = `${Math.round(multiplier * 100)}%`;
        const restoreSnapshotProject = currentProject;
        commitProjectMutation(() => nextProject, {
          label: trStore(
            `Scale spine weight (${factorLabel})`,
            `تعديل سماكة السبلاين (${factorLabel})`,
          ),
          immediate: true,
          invalidateCache: 'all',
          safetySnapshot: {
            label: trStore(
              `Auto before spine weight scale (${factorLabel})`,
              `نسخة تلقائية قبل تعديل سماكة السبلاين (${factorLabel})`,
            ),
            reason: 'auto_before_batch',
          },
        });
        notify(
          'success',
          trStore(
            `Scaled ${updatedSpineCount} live spine${updatedSpineCount === 1 ? '' : 's'} across ${updatedGlyphCount} glyph${updatedGlyphCount === 1 ? '' : 's'} (${factorLabel}).`,
            `تم تعديل سماكة ${updatedSpineCount} سبلاين حي عبر ${updatedGlyphCount} حرف (${factorLabel}).`,
          ),
          {
            label: trStore('Undo', 'تراجع'),
            onClick: () => {
              commitProjectMutation(() => restoreSnapshotProject, {
                label: trStore('Undo spine weight scale', 'تراجع عن تعديل سماكة السبلاين'),
                immediate: true,
                invalidateCache: 'all',
              });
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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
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
        const restoreSnapshotProject = currentProject;
        commitProjectMutation(() => nextProject, {
          label: trStore(
            `Sync Qalam style (${updatedGlyphCount} glyphs)`,
            `توحيد إعدادات القلم (${updatedGlyphCount} حرف)`,
          ),
          immediate: true,
          invalidateCache: 'all',
          safetySnapshot: {
            label: trStore(
              `Auto before global Qalam style sync (${updatedGlyphCount} glyphs)`,
              `نسخة تلقائية قبل توحيد إعدادات القلم (${updatedGlyphCount} حرف)`,
            ),
            reason: 'auto_before_batch',
          },
        });
        notify(
          'success',
          trStore(
            `Synced Qalam style across ${updatedSpineCount} live spine${updatedSpineCount === 1 ? '' : 's'} in ${updatedGlyphCount} glyph${updatedGlyphCount === 1 ? '' : 's'}.`,
            `تم توحيد إعدادات القلم على ${updatedSpineCount} سبلاين حي عبر ${updatedGlyphCount} حرف.`,
          ),
          {
            label: trStore('Undo', 'تراجع'),
            onClick: () => {
              commitProjectMutation(() => restoreSnapshotProject, {
                label: trStore('Undo Qalam style sync', 'تراجع عن توحيد إعدادات القلم'),
                immediate: true,
                invalidateCache: 'all',
              });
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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  const mergeLatinCompanionIntoActiveProject = useCallback(
    (result: LatinCompanionMergeResult) => {
      const currentProject = projectsRef.current.find(
        (p) => p.id === activeProjectIdRef.current,
      );
      if (!currentProject || !result.ok || result.importedCount === 0) return;

      const restoreSnapshotProject = currentProject;
      commitProjectMutation(() => result.nextProject, {
        label: trStore(
          `Merge Latin companion (${result.importedCount} glyphs)`,
          `دمج الحروف اللاتينية (${result.importedCount} حرف)`,
        ),
        immediate: true,
        invalidateCache: 'all',
        safetySnapshot: {
          label: trStore(
            `Auto before Latin companion merge (${result.importedCount} glyphs)`,
            `نسخة تلقائية قبل دمج الحروف اللاتينية والأرقام (${result.importedCount} حرف)`,
          ),
          reason: 'auto_before_batch',
        },
      });
      notify(
        'success',
        trStore(
          `Merged ${result.importedCount} Latin/numeral glyph${result.importedCount === 1 ? '' : 's'} from "${result.sourceFamilyName}" (scale ${Math.round(result.appliedScaleFactor * 100)}%).`,
          `تم دمج ${result.importedCount} حرفاً/رقماً لاتينياً من "${result.sourceFamilyName}" (بمقياس ${Math.round(result.appliedScaleFactor * 100)}%).`,
        ),
        {
          label: trStore('Undo', 'تراجع'),
          onClick: () => {
            commitProjectMutation(() => restoreSnapshotProject, {
              label: trStore('Undo Latin companion merge', 'تراجع عن دمج الحروف اللاتينية'),
              immediate: true,
              invalidateCache: 'all',
            });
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
    [activeProjectIdRef, commitProjectMutation, notify, projectsRef],
  );

  return {
    applySmartDotComponents,
    generateArabicSiblings,
    scaleProjectLiveSpinesWeight,
    syncProjectQalamStyle,
    mergeLatinCompanionIntoActiveProject,
  };
}
