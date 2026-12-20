import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProject } from '../projectFactory';
import type { GlyphAsset } from '../types';
import { createDefaultWeightVariableConfig } from './variableDesignSpace';
import { auditProjectMasterCompatibility } from './masterCompatibilityAudit';

function makeAsset(id: string, d: string): GlyphAsset {
  return {
    id,
    originalFilename: `${id}.svg`,
    importedAt: '2026-12-19T00:00:00.000Z',
    rawSvg: `<svg viewBox="0 0 1000 1000"><path d="${d}"/></svg>`,
    normalizedPathData: [d],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 50, minY: 0, maxX: 350, maxY: 300, width: 300, height: 300 },
    warnings: [],
  };
}

const RECT_CW = 'M 50 0 L 50 300 L 350 300 L 350 0 Z';
const RECT_CCW = 'M 50 0 L 350 0 L 350 300 L 50 300 Z';
const TWO_RECTS = 'M 50 0 L 50 300 L 200 300 L 200 0 Z M 220 0 L 220 300 L 350 300 L 350 0 Z';

test('auditProjectMasterCompatibility returns disabled report when VF is off', () => {
  const project = createStarterProject();
  const report = auditProjectMasterCompatibility(project);
  assert.equal(report.enabled, false);
  assert.equal(report.totalAudited, 0);
  assert.equal(report.entries.length, 0);
});

test('auditProjectMasterCompatibility classifies compatible, auto_repaired, and fallback_static glyphs', () => {
  const project = createStarterProject();
  const vf = createDefaultWeightVariableConfig(project.metrics);
  project.variableFont = vf;

  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;
  const theh = project.glyphs.find((g) => g.productionName === 'theh')!;

  beh.asset = makeAsset('a_beh', RECT_CW);
  teh.asset = makeAsset('a_teh', RECT_CW);
  theh.asset = makeAsset('a_theh', RECT_CW);

  const bold = vf.masters.find((m) => m.location.wght === 700)!;
  // beh: identical topology -> compatible
  bold.glyphLayers[beh.id] = {
    glyphId: beh.id,
    source: 'manual_override',
    normalizedPathData: ['M 40 -10 L 40 310 L 360 310 L 360 -10 Z'],
    advanceWidth: 420,
    leftSideBearing: 40,
    anchors: [],
  };
  // teh: reversed winding -> auto_repaired
  bold.glyphLayers[teh.id] = {
    glyphId: teh.id,
    source: 'manual_override',
    normalizedPathData: [RECT_CCW],
    advanceWidth: 400,
    leftSideBearing: 50,
    anchors: [],
  };
  // theh: extra contour -> fallback_static
  bold.glyphLayers[theh.id] = {
    glyphId: theh.id,
    source: 'manual_override',
    normalizedPathData: [TWO_RECTS],
    advanceWidth: 400,
    leftSideBearing: 50,
    anchors: [],
  };

  const report = auditProjectMasterCompatibility(project);
  assert.equal(report.enabled, true);
  assert.equal(report.totalAudited, 3);
  assert.equal(report.compatibleCount, 1);
  assert.equal(report.autoRepairedCount, 1);
  assert.equal(report.fallbackCount, 1);

  // Sorted with fallback first, auto_repaired second, compatible last
  assert.equal(report.entries[0].productionName, 'theh');
  assert.equal(report.entries[0].status, 'fallback_static');
  assert.equal(report.entries[0].issues[0]?.code, 'CONTOUR_COUNT_MISMATCH');

  assert.equal(report.entries[1].productionName, 'teh');
  assert.equal(report.entries[1].status, 'auto_repaired');
  assert.ok(report.entries[1].repairs.some((r) => r.action === 'reversed_winding'));

  assert.equal(report.entries[2].productionName, 'beh');
  assert.equal(report.entries[2].status, 'compatible');
  assert.equal(report.entries[2].layers.length, vf.masters.length);
  assert.ok(report.entries[2].unionBounds);
  assert.equal(report.entries[2].maxAdvanceWidth, Math.max(beh.metrics.advanceWidth, 420));
});

test('auditProjectMasterCompatibility detects cursive seam drift on joining forms', () => {
  const project = createStarterProject();
  const vf = createDefaultWeightVariableConfig(project.metrics);
  project.variableFont = vf;

  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init')!;
  behInit.asset = makeAsset('a_beh_init', RECT_CW);
  behInit.metrics.advanceWidth = 400;

  const bold = vf.masters.find((m) => m.location.wght === 700)!;
  bold.glyphLayers[behInit.id] = {
    glyphId: behInit.id,
    source: 'manual_override',
    normalizedPathData: ['M 80 0 L 80 300 L 380 300 L 380 0 Z'],
    advanceWidth: 420,
    leftSideBearing: 80,
    anchors: [],
  };

  const report = auditProjectMasterCompatibility(project);
  const entry = report.entries.find((e) => e.glyphId === behInit.id)!;
  assert.equal(entry.seamStable, false);
  assert.equal(entry.leftSeamDrift, 30);
  assert.equal(report.seamDriftCount, 1);
});
