import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAutoFixUndoSnapshot,
  restoreAutoFixUndoSnapshot,
  runBatchAutoFixOnProject,
} from './batchAutoFix';
import { createSampleDemoFontProject } from './starterSampleProject';
import { applyTargetedValidationFix, evaluateProjectReadiness } from './validation';

test('Phase 2B: detects & auto-fixes ARABIC_CURSIVE_CONTINUITY_MISMATCH on deviating cursive anchors with exact transactional undo', () => {
  const base = createSampleDemoFontProject();
  // Inject cursive entry/exit anchors across 3 joining glyphs, with beh.medi deviating sharply from y=40
  const mutated = {
    ...base,
    glyphs: base.glyphs.map((g) => {
      if (g.productionName === 'beh.init') {
        return {
          ...g,
          anchors: [
            ...g.anchors.filter((a) => a.anchorClass !== 'entry' && a.anchorClass !== 'exit'),
            { id: 'exit_beh_init', name: 'exit', anchorClass: 'exit' as const, x: 0, y: 40 },
          ],
        };
      }
      if (g.productionName === 'seen.medi') {
        return {
          ...g,
          anchors: [
            ...g.anchors.filter((a) => a.anchorClass !== 'entry' && a.anchorClass !== 'exit'),
            { id: 'entry_seen_medi', name: 'entry', anchorClass: 'entry' as const, x: 400, y: 40 },
            { id: 'exit_seen_medi', name: 'exit', anchorClass: 'exit' as const, x: 0, y: 40 },
          ],
        };
      }
      if (g.productionName === 'beh.medi') {
        return {
          ...g,
          anchors: [
            ...g.anchors.filter((a) => a.anchorClass !== 'entry' && a.anchorClass !== 'exit'),
            { id: 'entry_beh_medi', name: 'entry', anchorClass: 'entry' as const, x: 320, y: 195 },
            { id: 'exit_beh_medi', name: 'exit', anchorClass: 'exit' as const, x: 0, y: 195 },
          ],
        };
      }
      return g;
    }),
  };

  const beforeReadiness = evaluateProjectReadiness(mutated, { locale: 'en', profile: 'strict' });
  const beforeIssue = beforeReadiness.activeIssues.find(
    (i) => i.code === 'ARABIC_CURSIVE_CONTINUITY_MISMATCH' && i.productionName === 'beh.medi',
  );
  assert.ok(beforeIssue, 'Expected ARABIC_CURSIVE_CONTINUITY_MISMATCH on beh.medi before auto-fix');
  assert.equal(beforeIssue.fixAction, 'align_arabic_joining_height');

  const { nextProject, report } = runBatchAutoFixOnProject(mutated);
  assert.ok((report.joiningAlignedCount ?? 0) >= 1, 'Expected joiningAlignedCount >= 1');
  assert.ok(report.fixedGlyphNames.includes('beh.medi'));

  const fixedBehMedi = nextProject.glyphs.find((g) => g.productionName === 'beh.medi');
  assert.ok(fixedBehMedi);
  const fixedEntry = fixedBehMedi.anchors.find((a) => a.anchorClass === 'entry');
  const fixedExit = fixedBehMedi.anchors.find((a) => a.anchorClass === 'exit');
  assert.equal(fixedEntry?.y, 40, 'entry anchor Y should snap onto median joining line (40)');
  assert.equal(fixedExit?.y, 40, 'exit anchor Y should snap onto median joining line (40)');

  const afterReadiness = evaluateProjectReadiness(nextProject, { locale: 'en', profile: 'strict' });
  const remaining = afterReadiness.activeIssues.filter(
    (i) => i.code === 'ARABIC_CURSIVE_CONTINUITY_MISMATCH',
  );
  assert.equal(remaining.length, 0, 'All cursive continuity mismatches should be resolved');

  // Verify transactional Undo snapshot restores exact original state & issues
  const snapshot = createAutoFixUndoSnapshot(mutated, report);
  const restored = restoreAutoFixUndoSnapshot(snapshot);
  const restoredBehMedi = restored.glyphs.find((g) => g.productionName === 'beh.medi');
  assert.equal(
    restoredBehMedi?.anchors.find((a) => a.anchorClass === 'entry')?.y,
    195,
    'Restored snapshot must revert entry anchor Y to original 195',
  );
  const restoredReadiness = evaluateProjectReadiness(restored, { locale: 'en', profile: 'strict' });
  assert.ok(
    restoredReadiness.activeIssues.some(
      (i) => i.code === 'ARABIC_CURSIVE_CONTINUITY_MISMATCH' && i.productionName === 'beh.medi',
    ),
    'Restored project should re-surface the original cursive continuity warning',
  );
});

test('Phase 2B: aligns off-band joining forms onto tatweel Kashida band via targeted validation fix', () => {
  const base = createSampleDemoFontProject();
  // Remove cursive anchors so tatweel-band check activates, and shift beh.init way above tatweel
  const mutated = {
    ...base,
    glyphs: base.glyphs.map((g) => {
      const noCursive = g.anchors.filter(
        (a) => a.anchorClass !== 'entry' && a.anchorClass !== 'exit',
      );
      if (g.productionName === 'beh.init') {
        return {
          ...g,
          anchors: noCursive,
          metrics: { ...g.metrics, offsetY: g.metrics.offsetY + 460 },
        };
      }
      return { ...g, anchors: noCursive };
    }),
  };

  const beforeReadiness = evaluateProjectReadiness(mutated, { locale: 'ar', profile: 'webfont' });
  const bandIssue = beforeReadiness.activeIssues.find(
    (i) => i.code === 'ARABIC_CURSIVE_CONTINUITY_MISMATCH' && i.productionName === 'beh.init',
  );
  assert.ok(bandIssue, 'Expected off-band ARABIC_CURSIVE_CONTINUITY_MISMATCH on beh.init');
  assert.equal(bandIssue.fixAction, 'align_arabic_joining_height');

  const fixRes = applyTargetedValidationFix(
    mutated,
    'align_arabic_joining_height',
    bandIssue.glyphId ? [bandIssue.glyphId] : undefined,
  );
  assert.equal(fixRes.fixedCount, 1);

  const afterReadiness = evaluateProjectReadiness(fixRes.nextProject, {
    locale: 'ar',
    profile: 'webfont',
  });
  const stillBroken = afterReadiness.activeIssues.find(
    (i) => i.code === 'ARABIC_CURSIVE_CONTINUITY_MISMATCH' && i.productionName === 'beh.init',
  );
  assert.equal(stillBroken, undefined, 'Targeted fix should resolve off-band joining height');
});
