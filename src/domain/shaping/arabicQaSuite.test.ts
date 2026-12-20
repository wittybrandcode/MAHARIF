import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { runArabicQaSuite, SENSITIVE_ARABIC_QA_CASES } from './arabicQaSuite';

test('runArabicQaSuite evaluates all sensitive Arabic groups and verifies rlig Lam-Alef and left-breakers', () => {
  const project = createSampleDemoFontProject();
  const report = runArabicQaSuite(project);

  assert.equal(report.cases.length, SENSITIVE_ARABIC_QA_CASES.length);
  assert.equal(
    report.counts.pass + report.counts.warning + report.counts.missing,
    report.counts.total,
  );

  // Isolated Lam-Alef (`لا`) and Final Lam-Alef (`بلا`) should form ligatures when rlig is enabled
  const rligLa = report.cases.find((c) => c.spec.id === 'rlig_la')!;
  assert.ok(rligLa);
  assert.equal(rligLa.shaped.stats.ligaturesFormed, 1);

  const rligBla = report.cases.find((c) => c.spec.id === 'rlig_bla')!;
  assert.ok(rligBla);
  assert.equal(rligBla.shaped.stats.ligaturesFormed, 1);

  // Left-breaking check: after `ا د ذ ر ز و ة ى`, following `ب` must never be medial/final
  const leftBreakCases = report.cases.filter((c) => c.spec.groupId === 'left_breakers');
  for (const c of leftBreakCases) {
    const wrongJoinFinding = c.findings.find((f) => f.messageEn.includes('incorrectly took'));
    assert.equal(wrongJoinFinding, undefined, `Unexpected joining violation in ${c.spec.text}`);
  }
});

test('runArabicQaSuite reports warning when mandatory Lam-Alef (rlig) is disabled and flags missing outlines', () => {
  const project = createSampleDemoFontProject();
  const disabledRlig = structuredClone(project);
  disabledRlig.shapingConfig.enableMandatoryLamAlef = false;

  const rligCase = SENSITIVE_ARABIC_QA_CASES.find((c) => c.id === 'rlig_la')!;
  const report = runArabicQaSuite(disabledRlig, [rligCase]);
  assert.equal(report.cases[0].status, 'warning');
  assert.ok(report.cases[0].findings.some((f) => f.messageEn.includes('Lam-Alef')));

  // Strip outline from lam_alef to verify missing outline detection
  const missingLa = structuredClone(project);
  const lamAlefGlyph = missingLa.glyphs.find((g) => g.productionName === 'lam_alef')!;
  lamAlefGlyph.asset = null;
  lamAlefGlyph.components = [];

  const missingReport = runArabicQaSuite(missingLa, [rligCase]);
  assert.equal(missingReport.cases[0].status, 'missing');
  assert.ok(missingReport.cases[0].missingProductionNames.includes('lam_alef'));
});
