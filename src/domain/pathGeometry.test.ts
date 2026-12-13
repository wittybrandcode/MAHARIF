import assert from 'node:assert/strict';
import test from 'node:test';
import { shapeArabicTextForPreview } from './arabicShapingEngine';
import {
  analyzeGlyphWinding,
  autoFixGlyphWinding,
  computeSubpathSignedArea,
  parseSubpaths,
  prepareNormalizedPathsForFontExport,
  reverseAllContours,
  reverseSubpath,
  serializeSubpaths,
  suggestContextWordForGlyph,
} from './pathGeometry';
import { createStarterProject } from './projectFactory';

test('computes signed area accurately for CCW and CW contours with M/L/C/Q/Z', () => {
  // CCW square in Y-up: (0,0) -> (100,0) -> (100,100) -> (0,100) -> Z
  const ccwSquare = parseSubpaths('M 0 0 L 100 0 L 100 100 L 0 100 Z')[0];
  const areaCcw = computeSubpathSignedArea(ccwSquare);
  assert.ok(Math.abs(areaCcw - 10000) < 1e-3, `Expected +10000, got ${areaCcw}`);

  // Reversing turns CCW into CW (-10000)
  const cwSquare = reverseSubpath(ccwSquare);
  const areaCw = computeSubpathSignedArea(cwSquare);
  assert.ok(Math.abs(areaCw + 10000) < 1e-3, `Expected -10000, got ${areaCw}`);

  // Mixed M/L/C/Q/Z closed contour: reversing flips signed area magnitude identically
  const mixedPath = 'M 0 0 C 40 0 100 20 100 60 Q 100 100 50 100 L 0 80 Z';
  const parsedMixed = parseSubpaths(mixedPath)[0];
  const origArea = computeSubpathSignedArea(parsedMixed);
  assert.ok(origArea > 0);
  const revMixed = reverseSubpath(parsedMixed);
  const revArea = computeSubpathSignedArea(revMixed);
  assert.ok(
    Math.abs(origArea + revArea) < 0.5,
    `Expected opposite signed areas: orig=${origArea}, rev=${revArea}`,
  );
  // Double reverse restores original sign
  const restored = reverseSubpath(revMixed);
  const restoredArea = computeSubpathSignedArea(restored);
  assert.ok(Math.abs(origArea - restoredArea) < 0.5);
});

test('reverses open paths and M/L/C/Q segments cleanly', () => {
  const openD = 'M 10 20 L 50 40 Q 80 60 110 20 C 130 10 150 30 180 50';
  const parsed = parseSubpaths(openD)[0];
  assert.equal(parsed.closed, false);
  const reversed = reverseSubpath(parsed);
  assert.equal(reversed.closed, false);
  assert.equal(reversed.startX, 180);
  assert.equal(reversed.startY, 50);
  const serialized = serializeSubpaths([reversed]);
  assert.ok(serialized.startsWith('M 180 50 C 150 30 130 10 110 20 Q 80 60 50 40 L 10 20'));
});

test('detects outer vs inner counter winding conflicts and auto-fixes them', () => {
  // Both outer (0..200) and inner counter (50..150) running CW -> conflict!
  const cwOuter = 'M 0 0 L 0 200 L 200 200 L 200 0 Z';
  const cwCounter = 'M 50 50 L 50 150 L 150 150 L 150 50 Z';
  const ccwCounter = 'M 50 50 L 150 50 L 150 150 L 50 150 Z';

  // Case 1: CW outer + CCW counter (TrueType-style opposite of OpenType CFF)
  const report1 = analyzeGlyphWinding([cwOuter, ccwCounter]);
  assert.equal(report1.outerCount, 1);
  assert.equal(report1.counterCount, 1);
  assert.equal(report1.hasWindingIssues, true);
  assert.equal(report1.conflictCount, 2);

  // Case 2: Both CCW (counter fills solid!)
  const ccwOuter = 'M 0 0 L 200 0 L 200 200 L 0 200 Z';
  const report2 = analyzeGlyphWinding([`${ccwOuter} ${ccwCounter}`]);
  assert.equal(report2.outerCount, 1);
  assert.equal(report2.counterCount, 1);
  assert.equal(report2.hasWindingIssues, true);
  assert.equal(report2.conflictCount, 1);
  assert.equal(report2.contours[1].role, 'counter');
  assert.equal(report2.contours[1].hasWindingConflict, true);

  // Auto-fix fixes both cases to CCW outer + CW counter
  const fixed1 = autoFixGlyphWinding([cwOuter, cwCounter]);
  assert.equal(fixed1.changedCount, 1); // cwOuter fixed to CCW; cwCounter already CW
  assert.equal(fixed1.reportAfter.hasWindingIssues, false);
  assert.equal(fixed1.reportAfter.contours[0].direction, 'CCW');
  assert.equal(fixed1.reportAfter.contours[1].direction, 'CW');

  const fixed2 = autoFixGlyphWinding([`${ccwOuter} ${ccwCounter}`]);
  assert.equal(fixed2.changedCount, 1);
  assert.equal(fixed2.reportAfter.hasWindingIssues, false);

  // reverseAllContours flips clean report into inverted report
  const reversed = reverseAllContours(fixed2.fixedPathData);
  const revReport = analyzeGlyphWinding(reversed);
  assert.equal(revReport.contours[0].direction, 'CW');
  assert.equal(revReport.contours[1].direction, 'CCW');
});

test('suggestContextWordForGlyph generates valid contextual Arabic test strings', () => {
  const project = createStarterProject();
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init')!;
  const behMedi = project.glyphs.find((g) => g.productionName === 'beh.medi')!;
  const behFina = project.glyphs.find((g) => g.productionName === 'beh.fina')!;
  const behIsol = project.glyphs.find((g) => g.productionName === 'beh')!;

  const initShaped = shapeArabicTextForPreview(suggestContextWordForGlyph(behInit), project);
  assert.ok(initShaped.tokens.some((t) => t.glyph?.id === behInit.id));

  const mediShaped = shapeArabicTextForPreview(suggestContextWordForGlyph(behMedi), project);
  assert.ok(mediShaped.tokens.some((t) => t.glyph?.id === behMedi.id));

  const finaShaped = shapeArabicTextForPreview(suggestContextWordForGlyph(behFina), project);
  assert.ok(finaShaped.tokens.some((t) => t.glyph?.id === behFina.id));

  const isolShaped = shapeArabicTextForPreview(suggestContextWordForGlyph(behIsol), project);
  assert.ok(isolShaped.tokens.some((t) => t.glyph?.id === behIsol.id));
});

import { buildGlyphImportPatch, inspectAndNormalizeSvg } from './svgImporter';
import { validateProject } from './validation';

test('validateProject emits CONTOUR_WINDING_CONFLICT when outer and inner counters share winding', () => {
  const project = createStarterProject();
  const meem = project.glyphs.find((g) => g.productionName === 'meem')!;
  const svgWithConflictingCounter = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
    <path d="M 10 10 L 190 10 L 190 190 L 10 190 Z"/>
    <path d="M 50 50 L 150 50 L 150 150 L 50 150 Z"/>
  </svg>`;
  const analysis = inspectAndNormalizeSvg(svgWithConflictingCounter, meem, project.metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: false,
  });
  assert.equal(analysis.ok, true);
  Object.assign(meem, buildGlyphImportPatch(analysis, 'meem.svg', meem, project.metrics, false));

  const issues = validateProject(project);
  assert.ok(
    issues.some((i) => i.code === 'CONTOUR_WINDING_CONFLICT' && i.glyphId === meem.id),
    'Expected CONTOUR_WINDING_CONFLICT validation warning for meem',
  );
});

test('does NOT misclassify partially overlapping outer strokes as inner counters even when start vertex is inside', () => {
  // Contour A: 0..200 CCW (area 40000)
  const strokeA = 'M 0 0 L 200 0 L 200 200 L 0 200 Z';
  // Contour B starts at (100,100) INSIDE Contour A and extends outside to x=280:
  // (100,100)->(280,100)->(280,150)->(100,150) CCW
  const strokeB_CCW = 'M 100 100 L 280 100 L 280 150 L 100 150 Z';
  const strokeB_CW = 'M 100 100 L 100 150 L 280 150 L 280 100 Z';

  const reportSameWinding = analyzeGlyphWinding([strokeA, strokeB_CCW]);
  assert.equal(reportSameWinding.outerCount, 2);
  assert.equal(reportSameWinding.counterCount, 0);
  assert.equal(reportSameWinding.hasWindingIssues, false);
  assert.equal(reportSameWinding.overlappingContourCount, 2);
  assert.equal(reportSameWinding.hasOverlapOrSelfIntersection, true);

  // When strokeB runs CW while partially overlapping CCW strokeA, autoFix must align strokeB to CCW (outer), not keep it CW!
  const reportOpposing = analyzeGlyphWinding([strokeA, strokeB_CW]);
  assert.equal(reportOpposing.outerCount, 2);
  assert.equal(reportOpposing.counterCount, 0);
  assert.equal(reportOpposing.conflictCount, 1);
  assert.equal(reportOpposing.contours[1].role, 'outer');
  assert.equal(reportOpposing.contours[1].expectedDirection, 'CCW');

  const fixed = autoFixGlyphWinding([strokeA, strokeB_CW]);
  assert.equal(fixed.changedCount, 1);
  assert.equal(fixed.reportAfter.contours[0].direction, 'CCW');
  assert.equal(fixed.reportAfter.contours[1].direction, 'CCW');
  assert.equal(fixed.reportAfter.hasWindingIssues, false);
});

test('detects self-intersection and keeps nested islands free of false overlap warnings', () => {
  // Figure-8 bowtie
  const bowtie = 'M 0 0 L 200 200 L 200 0 L 0 200 Z';
  const bowtieReport = analyzeGlyphWinding([bowtie]);
  assert.equal(bowtieReport.selfIntersectingCount, 1);
  assert.equal(bowtieReport.contours[0].hasSelfIntersection, true);
  assert.equal(bowtieReport.hasOverlapOrSelfIntersection, true);

  // Concentric depth 0 (CCW) -> depth 1 (CW) -> depth 2 (CCW): clean nesting, zero overlaps
  const outer = 'M 0 0 L 300 0 L 300 300 L 0 300 Z';
  const counter = 'M 50 50 L 50 250 L 250 250 L 250 50 Z';
  const island = 'M 100 100 L 200 100 L 200 200 L 100 200 Z';
  const nestedReport = analyzeGlyphWinding([outer, counter, island]);
  assert.equal(nestedReport.outerCount, 2);
  assert.equal(nestedReport.counterCount, 1);
  assert.equal(nestedReport.hasWindingIssues, false);
  assert.equal(nestedReport.overlappingContourCount, 0);
  assert.equal(nestedReport.selfIntersectingCount, 0);
});

test('prepareNormalizedPathsForFontExport closes open multi-segment shapes, drops degenerate lines, and aligns winding', () => {
  const unclosedCwSquare = 'M 0 0 L 0 100 L 100 100 L 100 0';
  const degenerateLine = 'M 10 10 L 40 40';
  const zeroAreaSpike = 'M 0 0 L 20 0 L 0 0 Z';
  const zeroLengthNoise = 'M 50 50 L 50 50 L 60 50 L 60 60 L 50 60 Z';

  const prepared = prepareNormalizedPathsForFontExport([
    unclosedCwSquare,
    degenerateLine,
    zeroAreaSpike,
    zeroLengthNoise,
  ]);
  assert.equal(prepared.closedOpenCount, 1);
  assert.equal(prepared.droppedDegenerateCount, 2);
  assert.equal(prepared.normalizedPathData.length, 2);
  assert.equal(prepared.report.hasWindingIssues, false);
  assert.equal(prepared.report.openCount, 0);
  assert.equal(prepared.report.contours[0]?.role, 'outer');
  assert.equal(prepared.report.contours[0]?.direction, 'CCW');
  assert.equal(prepared.report.contours[1]?.role, 'counter');
  assert.equal(prepared.report.contours[1]?.direction, 'CW');
});
