import test from 'node:test';
import assert from 'node:assert/strict';
import { getCoveragePresetConfig } from './arabicInventory';
import { createFontProject } from './projectFactory';
import {
  analyzeTextAgainstInventory,
  computeArabicShapingMatrix,
  validateProject,
} from './validation';

test('validateProject reports missing required glyphs and catches contextual cmap violations', () => {
  const project = createFontProject({
    familyName: 'Kufi Modern',
    styleName: 'Regular',
    designer: '',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const initialIssues = validateProject(project);
  assert.ok(initialIssues.some((i) => i.code === 'REQUIRED_GLYPHS_EMPTY'));
  assert.ok(initialIssues.some((i) => i.code === 'META_DESIGNER_EMPTY'));

  // Inject an illegal cmap Unicode onto beh.medi and verify validation catches it
  const corrupted = structuredClone(project);
  const behMedi = corrupted.glyphs.find((g) => g.productionName === 'beh.medi');
  assert.ok(behMedi);
  behMedi.unicode = 'U+FE92';

  const corruptedIssues = validateProject(corrupted);
  assert.ok(
    corruptedIssues.some((i) => i.code === 'CONTEXTUAL_FORM_HAS_CMAP'),
    'Validation must reject contextual forms carrying independent cmap Unicode assignments',
  );

  const arIssues = validateProject(corrupted, 'ar');
  const arCmapIssue = arIssues.find((i) => i.code === 'CONTEXTUAL_FORM_HAS_CMAP');
  assert.ok(arCmapIssue);
  assert.match(arCmapIssue.message, /[\u0600-\u06FF]/, 'Arabic locale validation message must contain Arabic text');
  assert.match(arCmapIssue.remediation, /[\u0600-\u06FF]/, 'Arabic locale validation remediation must contain Arabic text');
});

test('computeArabicShapingMatrix reflects right-joining vs dual-joining structure accurately', () => {
  const project = createFontProject({
    familyName: 'Naskh Test',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const matrix = computeArabicShapingMatrix(project);
  const alefRow = matrix.find((r) => r.baseUnicode === 'U+0627');
  assert.ok(alefRow);
  assert.equal(alefRow.joiningType, 'right');
  assert.ok(alefRow.isolated);
  assert.ok(alefRow.final);
  assert.equal(alefRow.initial, undefined);
  assert.equal(alefRow.medial, undefined);

  const behRow = matrix.find((r) => r.baseUnicode === 'U+0628');
  assert.ok(behRow);
  assert.equal(behRow.joiningType, 'dual');
  assert.ok(behRow.isolated && behRow.initial && behRow.medial && behRow.final);
});

test('analyzeTextAgainstInventory matches nominal Arabic characters and flags uncovered glyphs', () => {
  const project = createFontProject({
    familyName: 'Test Font',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const segments = analyzeTextAgainstInventory('بسمA', project);
  assert.equal(segments.length, 4);
  assert.equal(segments[0]?.matchedGlyph?.productionName, 'beh');
  assert.equal(segments[0]?.status, 'missing_artwork');
  assert.equal(segments[3]?.char, 'A');
  assert.equal(segments[3]?.status, 'uncovered');
});

test('validateProject warns on fill-rule="evenodd" and self-intersecting contours', () => {
  const project = createFontProject({
    familyName: 'Overlap Check',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  alef.asset = {
    id: 'asset_alef_eo',
    originalFilename: 'alef.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
    normalizedPathData: ['M 0 0 L 200 200 L 200 0 L 0 200 Z'],
    fillRule: 'evenodd',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 0, minY: 0, maxX: 200, maxY: 200, width: 200, height: 200 },
    warnings: [],
  };
  alef.status = 'ready';

  const enIssues = validateProject(project, 'en');
  assert.ok(enIssues.some((i) => i.code === 'EVENODD_FILL_RULE' && i.glyphId === alef.id));
  assert.ok(
    enIssues.some((i) => i.code === 'CONTOUR_OVERLAP_OR_SELF_INTERSECTION' && i.glyphId === alef.id),
  );

  const arIssues = validateProject(project, 'ar');
  const arOverlap = arIssues.find((i) => i.code === 'CONTOUR_OVERLAP_OR_SELF_INTERSECTION');
  assert.ok(arOverlap);
  assert.match(arOverlap.message, /[\u0600-\u06FF]/);
});

test('validateProject warns when Kashida (tatweel U+0640) is missing or misaligned off baseline, and when custom OpenType rules reference missing glyphs', () => {
  const project = createFontProject({
    familyName: 'Kashida Check',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  // Outline an Arabic letter without outlining tatweel
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  beh.asset = {
    id: 'asset_beh',
    originalFilename: 'beh.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
    normalizedPathData: ['M 20 0 L 420 0 L 420 120 L 20 120 Z'],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 20, minY: 0, maxX: 420, maxY: 120, width: 400, height: 120 },
    warnings: [],
  };
  beh.status = 'ready';

  const missingTatweelIssues = validateProject(project);
  assert.ok(missingTatweelIssues.some((i) => i.code === 'KASHIDA_TATWEEL_MISSING'));

  // Place tatweel floating high above baseline (y = 320..380)
  const tatweel = project.glyphs.find((g) => g.productionName === 'tatweel')!;
  tatweel.asset = {
    id: 'asset_tatweel',
    originalFilename: 'tatweel.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
    normalizedPathData: ['M 0 320 L 300 320 L 300 380 L 0 380 Z'],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 0, minY: 320, maxX: 300, maxY: 380, width: 300, height: 60 },
    warnings: [],
  };
  tatweel.status = 'ready';

  const misalignedIssues = validateProject(project);
  assert.ok(misalignedIssues.some((i) => i.code === 'KASHIDA_BASELINE_MISMATCH'));

  // Align tatweel cleanly onto baseline (offsetY = -340 -> -20..40)
  tatweel.metrics.offsetY = -340;
  project.shapingConfig.customLigatures = [
    {
      id: 'broken_lig',
      featureTag: 'dlig',
      components: ['beh', 'nonexistent_glyph'],
      replacementGlyphName: 'also_missing',
      enabled: true,
    },
  ];
  const alignedIssues = validateProject(project);
  assert.equal(
    alignedIssues.some((i) => i.code === 'KASHIDA_BASELINE_MISMATCH'),
    false,
  );
  assert.ok(alignedIssues.some((i) => i.code === 'OPENTYPE_RULE_MISSING_GLYPH'));
});

test('validateProject (BF2.2) flags circular metric link cycles as errors and missing link sources as warnings', () => {
  const project = createFontProject({
    familyName: 'Links Test',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;
  const theh = project.glyphs.find((g) => g.productionName === 'theh')!;

  // Create a 2-node LSB cycle: beh <-> teh, and a missing RSB link on theh
  beh.metrics.lsbLink = { sourceGlyphId: teh.id, offset: 0 };
  teh.metrics.lsbLink = { sourceGlyphId: beh.id, offset: 0 };
  theh.metrics.rsbLink = { sourceGlyphId: 'glyph_deleted_missing', offset: 0 };

  const enIssues = validateProject(project, 'en');
  const cycleIssue = enIssues.find((i) => i.code === 'METRIC_LINK_CYCLE' && i.glyphId === beh.id);
  const missingIssue = enIssues.find(
    (i) => i.code === 'METRIC_LINK_MISSING_SOURCE' && i.glyphId === theh.id,
  );
  assert.ok(cycleIssue);
  assert.equal(cycleIssue.severity, 'error');
  assert.ok(missingIssue);
  assert.equal(missingIssue.severity, 'warning');

  const arIssues = validateProject(project, 'ar');
  const arCycle = arIssues.find((i) => i.code === 'METRIC_LINK_CYCLE' && i.glyphId === beh.id);
  assert.ok(arCycle);
  assert.match(arCycle.message, /[\u0600-\u06FF]/);
});
