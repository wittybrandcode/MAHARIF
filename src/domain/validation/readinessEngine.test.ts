import test from 'node:test';
import assert from 'node:assert/strict';
import { getCoveragePresetConfig } from '../arabicInventory';
import { compileLocalFont } from '../localFontCompiler';
import { createFontProject } from '../projectFactory';
import type { GlyphDefinition } from '../types';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import {
  analyzeGlyphGeometry,
  applyTargetedValidationFix,
  buildValidationReportJson,
  buildValidationReportMarkdown,
  evaluateProjectReadiness,
  insertMissingExtremaOnPaths,
  removeMicroContoursFromPaths,
  runBinaryAndHarfBuzzSmokeAudit,
} from '../validation';

function assignRectOutline(
  glyph: GlyphDefinition,
  pathData: string[],
  bounds = { minX: 40, minY: 0, maxX: 440, maxY: 160, width: 400, height: 160 },
) {
  glyph.asset = {
    id: `asset_${glyph.id}`,
    originalFilename: `${glyph.productionName}.svg`,
    importedAt: new Date().toISOString(),
    rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
    normalizedPathData: pathData,
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: bounds,
    warnings: [],
  };
  glyph.status = 'ready';
}

test('geometryInspector detects open contours, fractional coords, missing extrema, and micro-contours and repairs them deterministically', () => {
  // Diagonal arch cubic curve whose peak overshoots endpoints (missing Y extremum) + stray micro speck + fractional coords
  const archPath = 'M 10.5 10.25 C 10.5 260.75 290.5 260.75 290.5 10.25 L 10.5 10.25 Z';
  const microSpeck = 'M 500 500 L 501 500 L 501 501 L 500 501 Z';
  const openStroke = 'M 0 0 L 100 0 L 100 100';

  const report = analyzeGlyphGeometry([archPath, microSpeck, openStroke]);
  assert.equal(report.openContourCount, 1);
  assert.ok(report.fractionalCoordCount >= 4);
  assert.ok(report.missingExtremaCount >= 1);
  assert.equal(report.microContourCount, 1);

  const extremaFixed = insertMissingExtremaOnPaths([archPath]);
  assert.ok(extremaFixed.addedExtremaCount >= 1);
  const afterExtrema = analyzeGlyphGeometry(extremaFixed.normalizedPathData);
  assert.equal(afterExtrema.missingExtremaCount, 0);

  const speckRemoved = removeMicroContoursFromPaths([archPath, microSpeck]);
  assert.equal(speckRemoved.removedCount, 1);
  const afterSpeck = analyzeGlyphGeometry(speckRemoved.normalizedPathData);
  assert.equal(afterSpeck.microContourCount, 0);
  assert.equal(afterSpeck.contourCount, 1);
});

test('Arabic joining completeness, Lam-Alef outline, base/mark/mkmk anchors, cursive continuity, and orphan kerning are caught and fixable', () => {
  const project = createFontProject({
    familyName: 'Maharif QA',
    styleName: 'Regular',
    designer: 'Maharif Foundry',
    foundry: 'Maharif',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  // 1. Draw only beh (isolated) leaving beh.init/medi/fina empty -> incomplete Arabic positional family + missing base anchors
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  assignRectOutline(beh, ['M 40 0 L 440 0 L 440 140 L 40 140 Z']);

  // 2. Draw lam & alef without drawing lam_alef -> LAM_ALEF_OUTLINE_MISSING
  const lam = project.glyphs.find((g) => g.productionName === 'lam')!;
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  assignRectOutline(lam, ['M 40 0 L 180 0 L 180 650 L 40 650 Z']);
  assignRectOutline(alef, ['M 40 0 L 160 0 L 160 680 L 40 680 Z']);

  // 3. Draw Shadda without mark_top or mkmk top anchor -> MARK_MISSING_ANCHORS + SHADDA_MKMK_MISSING_ANCHORS
  const shadda = project.glyphs.find((g) => g.unicode === 'U+0651')!;
  assignRectOutline(shadda, ['M 100 560 L 220 560 L 220 640 L 100 640 Z'], {
    minX: 100,
    minY: 560,
    maxX: 220,
    maxY: 640,
    width: 120,
    height: 80,
  });

  // 4. Add orphan kerning pair referencing deleted glyph
  project.kerningPairs.push({
    id: 'kp_orphan_1',
    rightGlyph: 'alef',
    leftGlyph: 'deleted_glyph_xyz',
    value: -40,
  });

  // 5. Add cursive entry/exit anchor mismatch across two joining forms
  const seenInit = project.glyphs.find((g) => g.productionName === 'seen.init')!;
  const seenMedi = project.glyphs.find((g) => g.productionName === 'seen.medi')!;
  const seenFina = project.glyphs.find((g) => g.productionName === 'seen.fina')!;
  assignRectOutline(seenInit, ['M 0 0 L 300 0 L 300 140 L 0 140 Z']);
  assignRectOutline(seenMedi, ['M 0 0 L 300 0 L 300 140 L 0 140 Z']);
  assignRectOutline(seenFina, ['M 0 0 L 300 0 L 300 140 L 0 140 Z']);
  seenInit.anchors.push({ id: 'a1', name: 'exit', anchorClass: 'exit', x: 0, y: 40 });
  seenMedi.anchors.push({ id: 'a2', name: 'entry', anchorClass: 'entry', x: 300, y: 40 });
  seenFina.anchors.push({ id: 'a3', name: 'entry', anchorClass: 'entry', x: 300, y: 260 });

  const readiness = evaluateProjectReadiness(project, { locale: 'ar', profile: 'webfont' });
  const codes = new Set(readiness.activeIssues.map((i) => i.code));
  assert.ok(codes.has('ARABIC_INCOMPLETE_POSITIONAL_FAMILY'));
  assert.ok(codes.has('LAM_ALEF_OUTLINE_MISSING'));
  assert.ok(codes.has('BASE_MISSING_ANCHORS'));
  assert.ok(codes.has('MARK_MISSING_ANCHORS'));
  assert.ok(codes.has('SHADDA_MKMK_MISSING_ANCHORS'));
  assert.ok(codes.has('ORPHAN_KERNING_PAIR'));
  assert.ok(codes.has('ARABIC_CURSIVE_CONTINUITY_MISMATCH'));

  // Apply targeted auto-fixes for anchors & orphan kerning and verify issues resolve
  const anchorFix = applyTargetedValidationFix(project, 'auto_place_anchors');
  assert.ok(anchorFix.fixedCount >= 4);
  const kernFix = applyTargetedValidationFix(anchorFix.nextProject, 'remove_orphan_kerning');
  assert.equal(kernFix.fixedCount, 1);

  const after = evaluateProjectReadiness(kernFix.nextProject, { locale: 'en', profile: 'webfont' });
  const afterCodes = new Set(after.activeIssues.map((i) => i.code));
  assert.equal(afterCodes.has('BASE_MISSING_ANCHORS'), false);
  assert.equal(afterCodes.has('MARK_MISSING_ANCHORS'), false);
  assert.equal(afterCodes.has('SHADDA_MKMK_MISSING_ANCHORS'), false);
  assert.equal(afterCodes.has('ORPHAN_KERNING_PAIR'), false);
});

test('readiness profiles adjust severities and warning muting never silences blocking errors', () => {
  const project = createFontProject({
    familyName: 'Profile Test',
    styleName: 'Regular',
    designer: '',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  assignRectOutline(alef, ['M 10.5 0 L 120.5 0 L 120.5 600']); // open + fractional

  const draft = evaluateProjectReadiness(project, { profile: 'draft' });
  const strict = evaluateProjectReadiness(project, { profile: 'strict' });

  // Empty/blocked font must never display an inflated score
  assert.ok(draft.score <= 45, `Expected truthful capped score on empty project, got ${draft.score}`);
  assert.equal(draft.grade, 'blocked');

  // Fractional coords downgrade to info in draft
  const draftFrac = draft.activeIssues.find((i) => i.code === 'FRACTIONAL_COORDINATES');
  assert.equal(draftFrac?.severity, 'info');

  // Open contour upgrades to blocking error in strict
  const strictOpen = strict.activeIssues.find((i) => i.code === 'OPEN_CONTOUR');
  assert.equal(strictOpen?.severity, 'error');

  // Muting a warning works, while attempting to mute REQUIRED_GLYPHS_EMPTY (error) is ignored
  const mutedReport = evaluateProjectReadiness(project, {
    profile: 'webfont',
    mutedKeys: ['META_DESIGNER_EMPTY', 'REQUIRED_GLYPHS_EMPTY'],
  });
  assert.equal(
    mutedReport.activeIssues.some((i) => i.code === 'META_DESIGNER_EMPTY'),
    false,
  );
  assert.ok(mutedReport.mutedIssues.some((i) => i.code === 'META_DESIGNER_EMPTY'));
  assert.ok(
    mutedReport.activeIssues.some((i) => i.code === 'REQUIRED_GLYPHS_EMPTY'),
    'Blocking errors must never be muted',
  );
});

test('runBinaryAndHarfBuzzSmokeAudit verifies real compiled OTF SFNT tables + HarfBuzz Arabic shaping and exports JSON/Markdown reports', async () => {
  const project = createFontProject({
    familyName: 'Maharif Smoke',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: 'Maharif',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  // Outline a real Arabic word (ب س م) + positional forms + lam + alef + lam_alef + fatha
  const toDraw = [
    'beh',
    'beh.init',
    'beh.medi',
    'beh.fina',
    'seen',
    'seen.init',
    'seen.medi',
    'seen.fina',
    'meem',
    'meem.init',
    'meem.medi',
    'meem.fina',
    'lam',
    'lam.init',
    'alef',
    'alef.fina',
    'lam_alef',
    'lam_alef.fina',
    'tatweel',
    'fatha',
  ];
  for (const name of toDraw) {
    const g = project.glyphs.find((item) => item.productionName === name);
    if (!g) continue;
    assignRectOutline(g, ['M 20 0 L 320 0 L 320 140 L 20 140 Z'], {
      minX: 20,
      minY: 0,
      maxX: 320,
      maxY: 140,
      width: 300,
      height: 140,
    });
  }

  const fixedAnchors = applyTargetedValidationFix(project, 'auto_place_anchors').nextProject;
  const compiled = compileLocalFont(fixedAnchors, {
    format: 'otf',
    includeGdef: true,
    includeGpos: true,
    includeLegacyKern: true,
    includeEmptySlots: false,
    removeOverlapsOnExport: false,
  });

  const smoke = await runBinaryAndHarfBuzzSmokeAudit(
    compiled.bytes,
    fixedAnchors,
    (bytes, text) => shapeTextWithLocalHarfBuzz(bytes, text),
    { locale: 'ar', formatLabel: 'OTF' },
  );

  assert.equal(smoke.failCount, 0);
  assert.ok(smoke.passCount >= 4, `Expected >=4 passing binary/HarfBuzz checks, got ${smoke.passCount}`);
  assert.ok(smoke.checks.some((c) => c.id === 'hb_joining' && c.status === 'pass'));
  assert.ok(smoke.checks.some((c) => c.id === 'hb_lam_alef' && c.status === 'pass'));
  assert.ok(smoke.checks.some((c) => c.id === 'hb_kashida' && c.status === 'pass'));

  const readiness = evaluateProjectReadiness(fixedAnchors, {
    locale: 'ar',
    binarySmokeReport: smoke,
  });
  const jsonText = buildValidationReportJson(fixedAnchors, readiness, smoke);
  const parsedJson = JSON.parse(jsonText) as { readiness: { score: number }; binarySmokeAudit: { passCount: number } };
  assert.ok(parsedJson.readiness.score >= 0 && parsedJson.readiness.score <= 100);
  assert.equal(parsedJson.binarySmokeAudit.passCount, smoke.passCount);

  const mdText = buildValidationReportMarkdown(fixedAnchors, readiness, smoke, 'ar');
  assert.match(mdText, /تقرير جاهزية الخط قبل البناء/);
  assert.match(mdText, /HarfBuzz/);
});
