import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProject } from './projectFactory';
import { buildGlyphLookupMap } from './componentResolver';
import {
  computeOpticalSidebearingBalance,
  scanArabicKerningPairs,
} from './opticalSpacingAssist';
import type { GlyphDefinition } from './types';

function buildTestAsset(glyph: GlyphDefinition, d: string, minX: number, maxX: number, minY: number, maxY: number) {
  return {
    id: `asset_${glyph.id}`,
    originalFilename: `${glyph.productionName}.svg`,
    importedAt: '2026-01-01T00:00:00.000Z',
    rawSvg: `<svg viewBox="0 0 1000 1000"><path d="${d}"/></svg>`,
    normalizedPathData: [d],
    fillRule: 'nonzero' as const,
    viewBox: { x: minX, y: 0, width: maxX - minX, height: maxY - minY },
    boundsInFontUnits: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
    subpathCount: 1,
    commandCount: 5,
    sourceKind: 'svg' as const,
    warnings: [],
  };
}

function withRectOutline(
  glyph: GlyphDefinition,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  advanceWidth: number,
): GlyphDefinition {
  const d = `M ${minX} ${minY} L ${maxX} ${minY} L ${maxX} ${maxY} L ${minX} ${maxY} Z`;
  return {
    ...glyph,
    status: 'imported',
    asset: buildTestAsset(glyph, d, minX, maxX, minY, maxY),
    metrics: {
      ...glyph.metrics,
      advanceWidth,
      leftSideBearing: minX,
      rightSideBearing: advanceWidth - maxX,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
  };
}

function withTaperedCurveOutline(
  glyph: GlyphDefinition,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  advanceWidth: number,
): GlyphDefinition {
  const midX = (minX + maxX) / 2;
  const d = `M ${minX} ${minY} L ${maxX} ${minY} L ${midX + 20} ${maxY} L ${midX - 20} ${maxY} Z`;
  return {
    ...glyph,
    status: 'imported',
    asset: buildTestAsset(glyph, d, minX, maxX, minY, maxY),
    metrics: {
      ...glyph.metrics,
      advanceWidth,
      leftSideBearing: minX,
      rightSideBearing: advanceWidth - maxX,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
  };
}

test('scanArabicKerningPairs detects real ink collisions and excessive loose gaps with accurate suggested kerning', () => {
  const project = createStarterProject();
  project.glyphs = project.glyphs.map((g) => {
    if (g.productionName === 'dal') {
      // Right glyph: ink [10 .. 460], AW = 500 -> LSB = 10
      return withRectOutline(g, 10, 460, 0, 500, 500);
    }
    if (g.productionName === 'reh') {
      // Left glyph with protruding right edge: ink [40 .. 520], AW = 500 -> RSB = -20 -> collides with dal (10 - 20 = -10u!)
      return withRectOutline(g, 40, 520, -120, 420, 500);
    }
    if (g.productionName === 'alef') {
      // Very loose sidebearings: ink [160 .. 340], AW = 500 -> LSB = 160, RSB = 160 -> gap with dal = 10 + 160 = 170u (loose > 140)
      return withRectOutline(g, 160, 340, 0, 760, 500);
    }
    return g;
  });

  const scan = scanArabicKerningPairs(project, {
    targetGapUnits: 60,
    looseExcessThreshold: 80,
  });

  assert.equal(scan.usedEstimatedFallback, false);
  assert.ok(scan.collisionCount >= 1, 'Expected at least 1 ink collision');
  assert.ok(scan.looseCount >= 1, 'Expected at least 1 loose gap');

  const dalReh = scan.findings.find((f) => f.rightName === 'dal' && f.leftName === 'reh');
  assert.ok(dalReh, 'Expected dal + reh collision finding');
  assert.equal(dalReh.category, 'collision');
  assert.equal(dalReh.currentGapUnits, -10);
  // Needs +70u kerning to widen gap from -10u to 60u
  assert.equal(dalReh.suggestedKern, 70);
  assert.equal(dalReh.projectedGapUnits, 60);

  const dalAlef = scan.findings.find((f) => f.rightName === 'dal' && f.leftName === 'alef');
  assert.ok(dalAlef, 'Expected dal + alef loose finding');
  assert.equal(dalAlef.category, 'loose');
  assert.equal(dalAlef.currentGapUnits, 170);
  // Needs -110u kerning to tighten gap from 170u to 60u
  assert.equal(dalAlef.suggestedKern, -110);
  assert.equal(dalAlef.projectedGapUnits, 60);

  // Collisions must be sorted before loose findings
  assert.equal(scan.findings[0].category, 'collision');
});

test('scanArabicKerningPairs audits saved colliding pairs even when starter glyphs are undrawn', () => {
  const project = createStarterProject();
  project.kerningPairs = [
    {
      id: 'kern_dal__reh',
      rightGlyph: 'dal',
      leftGlyph: 'reh',
      value: -120,
    },
  ];

  const scan = scanArabicKerningPairs(project, { targetGapUnits: 60 });
  assert.equal(scan.usedEstimatedFallback, true);
  assert.ok(scan.collisionCount >= 1);

  const dalReh = scan.findings.find((f) => f.rightName === 'dal' && f.leftName === 'reh');
  assert.ok(dalReh);
  assert.equal(dalReh.category, 'collision');
  assert.equal(dalReh.currentGapUnits, -20);
  assert.equal(dalReh.suggestedKern, -40);
  assert.equal(dalReh.projectedGapUnits, 60);
});

test('computeOpticalSidebearingBalance compensates tapered contours tighter than straight stems and protects marks & joining sides', () => {
  const project = createStarterProject();
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  const dal = project.glyphs.find((g) => g.productionName === 'dal')!;
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init')!;
  const behMed = project.glyphs.find((g) => g.productionName === 'beh.medi')!;
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha')!;

  const straightAlef = withRectOutline(alef, 120, 260, 0, 760, 420);
  const taperedDal = withTaperedCurveOutline(dal, 120, 460, 0, 520, 620);
  const initialBeh = withRectOutline(behInit, 0, 420, 0, 420, 540);
  const linkedBeh = {
    ...withRectOutline(behMed, 0, 420, 0, 420, 420),
    metrics: {
      ...behMed.metrics,
      lsbLink: { sourceGlyphId: straightAlef.id, offset: 0 },
      rsbLink: { sourceGlyphId: straightAlef.id, offset: 0 },
    },
  };

  const candidates = [straightAlef, taperedDal, initialBeh, linkedBeh, fatha];
  const lookup = buildGlyphLookupMap(candidates);

  const plan = computeOpticalSidebearingBalance(candidates, lookup, project.metrics, {
    targetOpticalSidebearing: 60,
    minSidebearing: 15,
    roundStep: 5,
    respectMetricLinks: true,
  });

  // Mark (fatha) must be skipped
  assert.equal(plan.skippedMarksCount, 1);

  const alefProp = plan.proposals.find((p) => p.productionName === 'alef');
  const dalProp = plan.proposals.find((p) => p.productionName === 'dal');
  const behInitProp = plan.proposals.find((p) => p.productionName === 'beh.init');
  const behMedProp = plan.proposals.find((p) => p.productionName === 'beh.medi');

  assert.ok(alefProp, 'Expected straight Alef proposal');
  assert.ok(dalProp, 'Expected tapered Dal proposal');
  assert.ok(behInitProp, 'Expected initial Beh proposal (right side open)');
  assert.equal(behMedProp, undefined, 'Medial glyph has both joining sides locked');

  // Straight stem gets exact 60u LSB and RSB
  assert.equal(alefProp.afterLsb, 60);
  assert.equal(alefProp.afterRsb, 60);
  assert.equal(alefProp.afterAw, 140 + 60 + 60);

  // Tapered contour gets strictly tighter mechanical sidebearings than straight stem!
  assert.ok(dalProp.leftOpticalDepth > 0);
  assert.ok(dalProp.afterLsb < alefProp.afterLsb, `Expected tapered LSB (${dalProp.afterLsb}) < straight LSB (${alefProp.afterLsb})`);
  assert.ok(dalProp.afterRsb < alefProp.afterRsb, `Expected tapered RSB (${dalProp.afterRsb}) < straight RSB (${alefProp.afterRsb})`);

  // Initial form preserves its connecting left sidebearing (0u) while balancing its open right sidebearing!
  assert.equal(behInitProp.afterLsb, 0);
  assert.equal(behInitProp.afterRsb, 60);
});
