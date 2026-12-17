import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHorizontalMetricGlyphPatch,
  buildMissingRecommendedAnchors,
  checkCompoundMarkCollision,
  computeCompoundMarkAttachments,
  updateGlyphHorizontalMetric,
} from './anchorEngine';
import { shapeArabicTextForPreview } from './arabicShapingEngine';
import { buildGlyphLookupMap, computeCompositeBounds } from './componentResolver';
import { buildKerningFeaturesSnippet, buildKerningLookup, upsertKerningClass, upsertKerningPair } from './kerningEngine';
import { compileLocalFont } from './localFontCompiler';
import { computeOpticalSidebearingBalance } from './opticalSpacingAssist';
import { createStarterProject } from './projectFactory';
import {
  applySpacingDragDelta,
  computeHorizontalSpacingBands,
} from './spacingRulerEngine';
import type { GlyphDefinition } from './types';
import { shapeTextWithLocalHarfBuzz } from '../services/localHarfBuzzShaper';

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
    asset: {
      id: `asset_${glyph.id}`,
      originalFilename: `${glyph.productionName}.svg`,
      importedAt: '2026-01-01T00:00:00.000Z',
      rawSvg: `<svg viewBox="0 0 1000 1000"><path d="${d}"/></svg>`,
      normalizedPathData: [d],
      fillRule: 'nonzero',
      viewBox: { x: minX, y: 0, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) },
      boundsInFontUnits: {
        minX,
        minY,
        maxX,
        maxY,
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
      },
      warnings: [],
    },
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

// ---------------------------------------------------------------------------
// 3.1 — Anchor Consistency & Compound `mkmk` Stacking (JS + HarfBuzz WASM)
// ---------------------------------------------------------------------------

test('3.1: compound marks (Shadda + Fatha/Damma/Kasra) stack without collision in JS preview and HarfBuzz GPOS mkmk', async () => {
  const project = createStarterProject();
  const fm = project.metrics;

  project.glyphs = project.glyphs.map((g) => {
    if (g.productionName === 'beh') {
      return withRectOutline(g, 50, 550, 0, 320, 600);
    }
    if (g.productionName === 'shadda') {
      return withRectOutline(g, 40, 180, 640, 740, 0);
    }
    if (g.productionName === 'fatha') {
      return withRectOutline(g, 40, 160, 640, 710, 0);
    }
    if (g.productionName === 'damma') {
      return withRectOutline(g, 40, 160, 640, 730, 0);
    }
    if (g.productionName === 'kasra') {
      return withRectOutline(g, 40, 160, -200, -130, 0);
    }
    return g;
  });

  // Auto-place recommended anchors on all outlined glyphs
  project.glyphs = project.glyphs.map((g) => {
    if (!g.asset) return g;
    return {
      ...g,
      anchors: buildMissingRecommendedAnchors(g, fm),
    };
  });

  const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));
  const beh = byName.get('beh')!;
  const shadda = byName.get('shadda')!;
  const fatha = byName.get('fatha')!;
  const damma = byName.get('damma')!;
  const kasra = byName.get('kasra')!;

  // Verify shadda `top` anchor is strictly above its upper ink bound and above `mark_top`
  const shaddaTop = shadda.anchors.find((a) => a.anchorClass === 'top')!;
  const shaddaMarkTop = shadda.anchors.find((a) => a.anchorClass === 'mark_top')!;
  assert.ok(shaddaTop && shaddaMarkTop);
  assert.ok(shaddaTop.y > 740, `Expected shadda.top (${shaddaTop.y}) > maxY (740)`);
  assert.ok(shaddaMarkTop.y < 640, `Expected shadda.mark_top (${shaddaMarkTop.y}) < minY (640)`);

  // JS compound mark stacking: Shadda + Fatha
  const attachments = computeCompoundMarkAttachments(beh, [shadda, fatha], {
    enableMarkToBase: true,
    enableMarkToMark: true,
  });
  assert.ok(attachments[0] && attachments[1]);
  const collision = checkCompoundMarkCollision(shadda, attachments[0], fatha, attachments[1]);
  assert.equal(collision.collides, false, 'Shadda + Fatha must not collide');
  assert.ok(collision.verticalGap >= 40, `Expected clear vertical gap, got ${collision.verticalGap}u`);

  // JS preview engine must apply canonical Arabic mkmk stacking (Shadda on base, Fatha above Shadda)
  const jsShapedFatha = shapeArabicTextForPreview('بَّ', project);
  assert.equal(jsShapedFatha.tokens.length, 1);
  assert.equal(jsShapedFatha.tokens[0].attachedMarks.length, 2);
  const jsShaddaPrev = jsShapedFatha.tokens[0].attachedMarks.find(
    (m) => m.glyph?.productionName === 'shadda',
  )!.attachmentPreview!;
  const jsFathaPrev = jsShapedFatha.tokens[0].attachedMarks.find(
    (m) => m.glyph?.productionName === 'fatha',
  )!.attachmentPreview!;
  assert.ok(
    jsFathaPrev.deltaY > jsShaddaPrev.deltaY,
    `Expected Fatha stacked above Shadda in JS preview (${jsFathaPrev.deltaY} > ${jsShaddaPrev.deltaY})`,
  );

  // Shadda + Damma must also stack without collision
  const dammaAtt = computeCompoundMarkAttachments(beh, [shadda, damma]);
  assert.ok(dammaAtt[0] && dammaAtt[1]);
  assert.equal(checkCompoundMarkCollision(shadda, dammaAtt[0], damma, dammaAtt[1]).collides, false);

  // Shadda + Kasra: Kasra attaches to beh.bottom while Shadda sits on beh.top -> zero collision
  const kasraAtt = computeCompoundMarkAttachments(beh, [shadda, kasra]);
  assert.ok(kasraAtt[0] && kasraAtt[1]);
  assert.equal(checkCompoundMarkCollision(shadda, kasraAtt[0], kasra, kasraAtt[1]).collides, false);

  // Live HarfBuzz WASM parity check on compiled OTF with GPOS mark + mkmk
  const compiled = compileLocalFont(project, { format: 'otf' });
  assert.ok(compiled.gpos.features.includes('mark'));
  assert.ok(compiled.gpos.features.includes('mkmk'));

  const hbRun = await shapeTextWithLocalHarfBuzz(compiled.bytes, 'بَّ');
  const hbShadda = hbRun.glyphs.find((g) => g.glyphName === 'shadda');
  const hbFatha = hbRun.glyphs.find((g) => g.glyphName === 'fatha');
  assert.ok(hbShadda && hbFatha, 'HarfBuzz must emit both shadda and fatha glyphs');
  assert.equal(
    hbFatha.yOffset,
    jsFathaPrev.deltaY,
    `HarfBuzz mkmk Fatha yOffset (${hbFatha.yOffset}) must match JS preview (${jsFathaPrev.deltaY})`,
  );
  assert.equal(
    hbShadda.yOffset,
    jsShaddaPrev.deltaY,
    `HarfBuzz mark Shadda yOffset (${hbShadda.yOffset}) must match JS preview (${jsShaddaPrev.deltaY})`,
  );
});

// ---------------------------------------------------------------------------
// 3.2 — Kerning 4-Tier Precedence & Explicit 0u Override (JS + AFDKO + GPOS + HarfBuzz)
// ---------------------------------------------------------------------------

test('3.2: 4-tier kerning precedence, overlapping classes, and explicit 0u exceptions match 100% across JS, AFDKO, and HarfBuzz GPOS', async () => {
  const project = createStarterProject();
  const baseAw = 500;

  // Give isolated right-joining & non-joining letters deterministic outlines & 500u advance widths
  // so no contextual init/medi/fina substitution changes glyph names in test pairs.
  const testGlyphs = ['dal', 'thal', 'reh', 'zain', 'waw', 'alef'];
  project.glyphs = project.glyphs.map((g) =>
    testGlyphs.includes(g.productionName) ? withRectOutline(g, 50, 450, 0, 500, baseAw) : g,
  );

  // Define overlapping kerning classes to verify lossless disjoint equivalence partitioning
  let classes = upsertKerningClass([], 'right_all', ['dal', 'thal', 'waw']);
  classes = upsertKerningClass(classes, 'right_dal_only', ['dal', 'thal']);
  classes = upsertKerningClass(classes, 'left_all', ['reh', 'zain', 'alef']);
  classes = upsertKerningClass(classes, 'left_alef_only', ['alef']);
  project.kerningClasses = classes;

  // Insert rules deliberately in REVERSE priority order (Tier 4 first, Tier 1 last) to verify
  // that order-of-insertion NEVER breaks OpenType precedence!
  let pairs = upsertKerningPair([], '@right_all', '@left_all', -60); // Tier 4 rule A
  pairs = upsertKerningPair(pairs, '@right_dal_only', '@left_alef_only', -90); // Tier 4 overlapping rule B
  pairs = upsertKerningPair(pairs, '@right_all', 'zain', -45); // Tier 3 (@class + exact)
  pairs = upsertKerningPair(pairs, 'dal', '@left_all', -30); // Tier 2 (exact + @class)
  pairs = upsertKerningPair(pairs, 'dal', 'reh', -10); // Tier 1 (exact + exact non-zero override)
  pairs = upsertKerningPair(pairs, 'dal', 'zain', 0); // Tier 1 (explicit 0u override cancelling Tier 2/3/4!)
  project.kerningPairs = pairs;

  const lookup = buildKerningLookup(pairs, classes);

  // Expected resolved kerning for every case:
  // 1. dal + reh -> Tier 1 exact (-10) overrides Tier 2 (-30) and Tier 4 (-60)
  // 2. dal + zain -> Tier 1 explicit 0 overrides Tier 2 (-30), Tier 3 (-45), Tier 4 (-60)
  // 3. dal + alef -> Tier 2 exact+@class (-30) overrides Tier 4 (-60 / -90)
  // 4. thal + zain -> Tier 3 @class+exact (-45) overrides Tier 4 (-60)
  // 5. waw + reh -> Tier 4 rule A (-60)
  // 6. thal + reh -> Tier 4 rule A (-60) (thal belongs to both overlapping classes!)
  // 7. thal + alef -> Tier 4 overlapping rule B (-90) (prepended ahead of rule A by upsertKerningPair)
  const expectedCases: Array<{
    label: string;
    text: string;
    rightName: string;
    leftName: string;
    expectedKern: number;
  }> = [
    { label: 'Tier 1 exact non-zero', text: 'در', rightName: 'dal', leftName: 'reh', expectedKern: -10 },
    { label: 'Tier 1 explicit 0u cancel', text: 'دز', rightName: 'dal', leftName: 'zain', expectedKern: 0 },
    { label: 'Tier 2 exact+@class', text: 'دا', rightName: 'dal', leftName: 'alef', expectedKern: -30 },
    { label: 'Tier 3 @class+exact', text: 'ذز', rightName: 'thal', leftName: 'zain', expectedKern: -45 },
    { label: 'Tier 4 @class+@class', text: 'ور', rightName: 'waw', leftName: 'reh', expectedKern: -60 },
    { label: 'Tier 4 overlapping class (rule A)', text: 'ذر', rightName: 'thal', leftName: 'reh', expectedKern: -60 },
    { label: 'Tier 4 overlapping class (rule B)', text: 'ذا', rightName: 'thal', leftName: 'alef', expectedKern: -90 },
  ];

  // Check AFDKO snippet preserves explicit 0u override and puts Tier 1 before Tier 4
  const fea = buildKerningFeaturesSnippet(pairs, classes);
  assert.match(fea, /pos dal zain 0;/, 'AFDKO feature kern must retain explicit 0u override');
  assert.ok(
    fea.indexOf('pos dal reh -10;') < fea.indexOf('pos @right_all @left_all -60;'),
    'AFDKO must emit exact rules ahead of class-class rules',
  );

  // Compile binary OTF and verify 100% parity with HarfBuzz WASM
  const compiled = compileLocalFont(project, { format: 'otf' });
  assert.ok(compiled.gpos.features.includes('kern'));

  for (const c of expectedCases) {
    // 1. JS kerning resolver
    assert.equal(
      lookup(c.rightName, c.leftName),
      c.expectedKern,
      `JS buildKerningLookup mismatch for ${c.label} (${c.rightName}+${c.leftName})`,
    );

    // 2. JS Arabic shaping preview
    const jsPreview = shapeArabicTextForPreview(c.text, project);
    assert.equal(
      jsPreview.tokens[0].kernToNext,
      c.expectedKern,
      `JS preview kernToNext mismatch for ${c.label}`,
    );

    // 3. HarfBuzz WASM compiled binary GPOS
    const hb = await shapeTextWithLocalHarfBuzz(compiled.bytes, c.text);
    const hbRight = hb.glyphs.find((g) => g.glyphName === c.rightName);
    assert.ok(hbRight, `HarfBuzz missing ${c.rightName} in ${c.text}`);
    const hbKernDelta = hbRight.xAdvance - baseAw;
    assert.equal(
      hbKernDelta,
      c.expectedKern,
      `HarfBuzz GPOS kern mismatch for ${c.label} (${c.rightName}+${c.leftName}): got ${hbKernDelta}, expected ${c.expectedKern}`,
    );
  }
});

// ---------------------------------------------------------------------------
// 3.3 — Optical Spacing Assist Cursive Seam & Composite Glyph Safety
// ---------------------------------------------------------------------------

test('3.3: computeOpticalSidebearingBalance protects cursive seams, space, tatweel, smart-dot overhangs, and composite glyphs with strictly positive AW', () => {
  const project = createStarterProject();
  const fm = project.metrics;

  const beh = withRectOutline(project.glyphs.find((g) => g.productionName === 'beh')!, 110, 510, 0, 320, 620);
  const behInit = withRectOutline(project.glyphs.find((g) => g.productionName === 'beh.init')!, 0, 360, 0, 320, 480);
  const behMedi = withRectOutline(project.glyphs.find((g) => g.productionName === 'beh.medi')!, 0, 340, 0, 320, 340);
  const behFina = withRectOutline(project.glyphs.find((g) => g.productionName === 'beh.fina')!, 120, 520, 0, 320, 520);
  const dalFina = withRectOutline(project.glyphs.find((g) => g.productionName === 'dal.fina')!, 130, 460, 0, 480, 460);
  const tatweel = withRectOutline(project.glyphs.find((g) => g.productionName === 'tatweel')!, 0, 300, 0, 90, 300);
  const space = project.glyphs.find((g) => g.productionName === 'space')!;
  const fatha = withRectOutline(project.glyphs.find((g) => g.productionName === 'fatha')!, 40, 160, 640, 710, 0);

  // Dot source glyph + composite `teh` whose smart dot overhangs left of the body
  const dotSingle = withRectOutline(
    {
      ...beh,
      id: 'glyph_test_dot_single',
      productionName: 'dot_single_test',
      baseChar: '',
    },
    0,
    80,
    0,
    80,
    80,
  );
  const tehRaw = project.glyphs.find((g) => g.productionName === 'teh')!;
  const tehComposite: GlyphDefinition = {
    ...tehRaw,
    status: 'imported',
    asset: null,
    components: [
      { id: 'comp_body', sourceGlyphId: beh.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0, locked: false },
      // Overhanging smart dot placed way left at x = 20 (body minX is 110)
      { id: 'comp_smartdot_above', sourceGlyphId: dotSingle.id, offsetX: 20, offsetY: 420, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 1, locked: false },
    ],
    metrics: {
      ...tehRaw.metrics,
      advanceWidth: 620,
      leftSideBearing: 110,
      rightSideBearing: 110,
      offsetX: 0,
      offsetY: 0,
    },
  };

  const candidates = [beh, behInit, behMedi, behFina, dalFina, tatweel, space, fatha, dotSingle, tehComposite];
  const lookup = buildGlyphLookupMap(candidates);

  const plan = computeOpticalSidebearingBalance(candidates, lookup, fm, {
    targetOpticalSidebearing: 60,
    minSidebearing: 15,
    roundStep: 5,
    respectMetricLinks: true,
  });

  // Space, tatweel, fatha, and medial beh must NEVER be proposed for modification
  assert.equal(plan.proposals.find((p) => p.productionName === 'space'), undefined, 'space must be skipped');
  assert.equal(plan.proposals.find((p) => p.productionName === 'tatweel'), undefined, 'tatweel/Kashida must be skipped');
  assert.equal(plan.proposals.find((p) => p.productionName === 'fatha'), undefined, 'mark must be skipped');
  assert.equal(plan.proposals.find((p) => p.productionName === 'beh.medi'), undefined, 'medial glyph must be skipped');

  // Initial form preserves LEFT seam (0u) and only adjusts open RIGHT side
  const initProp = plan.proposals.find((p) => p.productionName === 'beh.init')!;
  assert.ok(initProp);
  assert.equal(initProp.afterLsb, 0, 'beh.init left cursive seam must stay 0u');
  assert.equal(initProp.afterRsb, 60);

  // Final forms preserve RIGHT seam (0u) and only adjust open LEFT side
  const behFinaProp = plan.proposals.find((p) => p.productionName === 'beh.fina')!;
  assert.ok(behFinaProp);
  assert.equal(behFinaProp.afterRsb, 0, 'beh.fina right cursive seam must stay 0u');
  assert.equal(behFinaProp.afterLsb, 60);

  const dalFinaProp = plan.proposals.find((p) => p.productionName === 'dal.fina')!;
  assert.ok(dalFinaProp);
  assert.equal(dalFinaProp.afterRsb, 0, 'dal.fina right cursive seam must stay 0u');
  assert.equal(dalFinaProp.afterLsb, 60);

  // Composite `teh` measures body-only width (400u, ignoring overhanging smart dot at x=20),
  // gets AW = 400 + 60 + 60 = 520, AND shifts its components by -50u (60 - 110)!
  const tehProp = plan.proposals.find((p) => p.productionName === 'teh')!;
  assert.ok(tehProp);
  assert.equal(tehProp.afterLsb, 60);
  assert.equal(tehProp.afterRsb, 60);
  assert.equal(tehProp.afterAw, 520);
  assert.ok(tehProp.nextComponents, 'Composite glyph must include shifted nextComponents');
  assert.equal(tehProp.nextComponents[0].offsetX, -50);
  assert.equal(tehProp.nextComponents[1].offsetX, -30);

  // Every proposed non-mark glyph has strictly positive advanceWidth
  for (const prop of plan.proposals) {
    assert.ok(prop.afterAw > 0, `advanceWidth must be > 0 for ${prop.productionName}`);
  }
});

// ---------------------------------------------------------------------------
// 3.4 — Ruler Stages, Composite LSB Shifting & Non-Zero AdvanceWidth Guard
// ---------------------------------------------------------------------------

test('3.4: composite glyph LSB drag/edit shifts linked components and guards non-mark advanceWidth > 0', () => {
  const project = createStarterProject();
  const beh = withRectOutline(project.glyphs.find((g) => g.productionName === 'beh')!, 50, 450, 0, 320, 500);
  const tehRaw = project.glyphs.find((g) => g.productionName === 'teh')!;
  const tehComp: GlyphDefinition = {
    ...tehRaw,
    status: 'imported',
    asset: null,
    components: [
      { id: 'c_body', sourceGlyphId: beh.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0, locked: false },
    ],
    metrics: {
      ...tehRaw.metrics,
      advanceWidth: 500,
      leftSideBearing: 50,
      rightSideBearing: 50,
    },
  };
  const fatha = withRectOutline(project.glyphs.find((g) => g.productionName === 'fatha')!, 40, 160, 640, 710, 0);
  const lookup = buildGlyphLookupMap([beh, tehComp, fatha]);

  // 1. Live spacing ruler bands reflect draft LSB drag on composite glyph without asset
  const draggedMetrics = applySpacingDragDelta({
    glyph: tehComp,
    handle: 'lsb',
    targetFontX: 90,
    glyphsById: lookup,
    modifier: 'default',
  });
  assert.equal(draggedMetrics.leftSideBearing, 90);
  assert.equal(draggedMetrics.rightSideBearing, 10);

  const liveBands = computeHorizontalSpacingBands(tehComp, lookup, draggedMetrics);
  assert.equal(liveBands.liveOutlineShiftX, 40, 'Composite glyph must slide live by +40u during LSB drag');
  assert.equal(liveBands.inkMinX, 90);

  // 2. Committing patch via buildHorizontalMetricGlyphPatch shifts component offsetX by +40u
  const patch = buildHorizontalMetricGlyphPatch(tehComp, 'leftSideBearing', 90, lookup);
  assert.ok(patch.components);
  assert.equal(patch.components[0].offsetX, 40);

  const updatedTeh: GlyphDefinition = { ...tehComp, metrics: patch.metrics, components: patch.components };
  const newBounds = computeCompositeBounds(updatedTeh, buildGlyphLookupMap([beh, updatedTeh]));
  assert.ok(newBounds);
  assert.equal(Math.round(newBounds.minX), 90);

  // 3. Guard: non-mark glyphs cannot collapse to 0 or negative advanceWidth via ruler drag or metric edit
  const clampedNonMarkDrag = applySpacingDragDelta({
    glyph: beh,
    handle: 'rsb',
    targetFontX: -100,
    glyphsById: lookup,
    modifier: 'default',
  });
  assert.ok(clampedNonMarkDrag.advanceWidth >= 1, 'Non-mark advanceWidth must remain >= 1');

  const clampedNonMarkRsb = updateGlyphHorizontalMetric(beh, 'rightSideBearing', -900, lookup);
  assert.ok(clampedNonMarkRsb.advanceWidth >= 1, 'Non-mark RSB edit must keep advanceWidth >= 1');

  // 4. Mark glyph is still allowed to have advanceWidth = 0
  const markDrag = applySpacingDragDelta({
    glyph: fatha,
    handle: 'rsb',
    targetFontX: 0,
    glyphsById: lookup,
    modifier: 'default',
  });
  assert.equal(markDrag.advanceWidth, 0);
});
