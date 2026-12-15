import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultFontMetrics, createDefaultGlyphMetrics } from './fontUnits';
import {
  ARABIC_METRIC_PRESETS,
  buildArabicMetricPreset,
  computeAdaptiveRulerTicks,
  detectMatchingArabicPreset,
  getVerticalMetricConstraints,
  selectVerticalSpecimenGlyphs,
  snapMetricValue,
} from './metricsRulerEngine';
import {
  buildGlyphHorizontalEnvelope,
  computeMinimumInkGap,
} from './opticalInkCaliper';
import { FontMetricsSchema } from './schemas';
import type { GlyphDefinition } from './types';

function makeTestGlyph(
  id: string,
  productionName: string,
  baseChar: string,
  pathD: string,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  category: GlyphDefinition['category'] = 'arabic_letters',
  form: GlyphDefinition['form'] = 'isolated',
): GlyphDefinition {
  const fm = createDefaultFontMetrics(1000);
  const gm = createDefaultGlyphMetrics(fm, form === 'mark');
  return {
    id,
    productionName,
    arabicName: productionName,
    transliteration: productionName,
    unicode: null,
    baseUnicode: null,
    baseChar,
    referenceDisplay: baseChar,
    form,
    joiningType: form === 'mark' ? 'transparent' : 'dual',
    openTypeFeature: null,
    category,
    required: true,
    status: 'imported',
    asset: {
      id: `asset_${id}`,
      originalFilename: `${productionName}.svg`,
      importedAt: '2026-01-01T00:00:00.000Z',
      rawSvg: '',
      normalizedPathData: [pathD],
      fillRule: 'nonzero',
      viewBox: {
        x: bounds.minX,
        y: 0,
        width: bounds.maxX - bounds.minX,
        height: bounds.maxY - bounds.minY,
      },
      boundsInFontUnits: {
        ...bounds,
        width: bounds.maxX - bounds.minX,
        height: bounds.maxY - bounds.minY,
      },
      warnings: [],
    },
    metrics: gm,
    anchors: [],
    guides: [],
    components: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

test('computeAdaptiveRulerTicks produces non-overlapping major labels across 1000 and 2048 UPM', () => {
  const r1000 = computeAdaptiveRulerTicks(-400, 1000, 350, {
    minMajorPx: 48,
    invertedY: true,
    unitsPerEm: 1000,
  });

  assert.ok(r1000.majorStep >= 100);
  assert.ok(r1000.minorStep < r1000.majorStep);
  const majors = r1000.ticks.filter((t) => t.tier === 'major');
  assert.ok(majors.length >= 4);
  assert.ok(majors.some((t) => t.isZero && t.value === 0 && t.label === '0'));

  // Verify adjacent major labels never crowd closer than ~44px
  for (let i = 1; i < majors.length; i += 1) {
    const pxGap = Math.abs(majors[i].positionPx - majors[i - 1].positionPx);
    assert.ok(pxGap >= 44, `Expected major tick spacing >= 44px, got ${pxGap}`);
  }

  // Verify invertedY puts higher font units closer to y=0px
  const tickZero = majors.find((t) => t.value === 0)!;
  const tickHigh = majors.find((t) => t.value > 0)!;
  assert.ok(tickHigh.positionPx < tickZero.positionPx);

  // 2048 UPM binary-friendly steps
  const r2048 = computeAdaptiveRulerTicks(-700, 2000, 420, {
    minMajorPx: 48,
    invertedY: true,
    unitsPerEm: 2048,
  });
  assert.ok([128, 256, 512, 1024].includes(r2048.majorStep));
  assert.ok(r2048.ticks.some((t) => t.isZero));
});

test('snapMetricValue supports default 5u, coarse 10u, fine 1u and enforces safety constraints', () => {
  const metrics = createDefaultFontMetrics(1000);

  assert.equal(snapMetricValue(823, 'ascender', metrics, 'default'), 825);
  assert.equal(snapMetricValue(823, 'ascender', metrics, 'coarse'), 820);
  assert.equal(snapMetricValue(823, 'ascender', metrics, 'fine'), 823);

  // Ascender cannot drop below arabicBodyHeight + 20 (580)
  const ascBounds = getVerticalMetricConstraints('ascender', metrics);
  assert.equal(snapMetricValue(400, 'ascender', metrics, 'default'), ascBounds.min);

  // Descender must remain strictly negative (<= -20)
  assert.equal(snapMetricValue(50, 'descender', metrics, 'default'), -20);

  // Top mark zone cannot invert (`topMarkZoneTop >= topMarkZoneBottom + 20`)
  assert.equal(
    snapMetricValue(500, 'topMarkZoneTop', metrics, 'default'),
    metrics.topMarkZoneBottom + 20,
  );

  // Bottom mark zone cannot invert (`bottomMarkZoneTop >= bottomMarkZoneBottom + 20`)
  assert.equal(
    snapMetricValue(-400, 'bottomMarkZoneTop', metrics, 'default'),
    metrics.bottomMarkZoneBottom + 20,
  );
});

test('ARABIC_METRIC_PRESETS scale cleanly to 1000 & 2048 UPM and pass FontMetricsSchema', () => {
  assert.equal(ARABIC_METRIC_PRESETS.length, 4);

  for (const preset of ARABIC_METRIC_PRESETS) {
    for (const upm of [1000, 2048] as const) {
      const built = buildArabicMetricPreset(preset.id, upm);
      const parsed = FontMetricsSchema.safeParse(built);
      assert.equal(
        parsed.success,
        true,
        `Preset ${preset.id} @ ${upm} UPM failed FontMetricsSchema`,
      );
      assert.equal(detectMatchingArabicPreset(built), preset.id);
    }
  }

  // Mutated vertical value no longer matches a built-in preset
  const custom = { ...buildArabicMetricPreset('naskh_editorial', 1000), ascender: 915 };
  assert.equal(detectMatchingArabicPreset(custom), null);
});

test('computeMinimumInkGap calculates exact positive gap, touch, and collision (< 0.5u)', () => {
  // Two rectangular strokes in Y=[0, 500]:
  // Right glyph ink X in [50, 250]; placed at rightOriginX = 600 -> stage X in [650, 850]
  // Left glyph ink X in [100, 400]; placed at leftOriginX = 100 -> stage X in [200, 500]
  // Exact unkerned gap = 650 - 500 = +150u
  const rightRect = ['M 50 0 L 250 0 L 250 500 L 50 500 Z'];
  const leftRect = ['M 100 0 L 400 0 L 400 500 L 100 500 Z'];

  const balanced = computeMinimumInkGap(rightRect, 600, leftRect, 100, 0);
  assert.ok(balanced);
  assert.ok(Math.abs(balanced.minGapUnits - 150) < 0.5);
  assert.equal(balanced.classification, 'loose');
  assert.equal(balanced.usedFallbackBounds, false);

  // Positive kerning (+40u) moves left glyph further left -> gap widens to 190u
  const wider = computeMinimumInkGap(rightRect, 600, leftRect, 100, 40);
  assert.ok(wider);
  assert.ok(Math.abs(wider.minGapUnits - 190) < 0.5);

  // Negative kerning (-150u) brings them into exact touch (0u)
  const touching = computeMinimumInkGap(rightRect, 600, leftRect, 100, -150);
  assert.ok(touching);
  assert.ok(Math.abs(touching.minGapUnits) < 0.5);
  assert.equal(touching.classification, 'tight');

  // Negative kerning (-185u) causes actual ink collision (-35u)
  const colliding = computeMinimumInkGap(rightRect, 600, leftRect, 100, -185);
  assert.ok(colliding);
  assert.ok(Math.abs(colliding.minGapUnits - -35) < 0.5);
  assert.equal(colliding.classification, 'collision');
});

test('computeMinimumInkGap resolves curved contours and overhanging Arabic tails accurately', () => {
  // Right glyph like Reh (ر): tall stem at x=[220..300] (y=120..400), sweeping tail extending left to x=20 near y=-160
  const rehLike = [
    'M 220 400 L 300 400 L 300 100 Q 260 -160 20 -160 L 20 -80 Q 190 -80 220 100 Z',
  ];
  // Left glyph like Alef (ا): vertical stroke at x=[100..200], y=[0..800] (above the deep tail)
  const alefLike = ['M 100 0 L 200 0 L 200 800 L 100 800 Z'];

  // Place reh at origin 400, alef at origin 200 (so alef rightmost ink is at x=400).
  // At y=0..400, reh's leftmost ink sweeps from x≈170 (near y=0) to x=220 (at y>=100), so stage rightInkX ≈ 570 > 400 (no collision yet).
  // Even though overall bounding box minX of reh is 400+20=420, at y=0..800 the closest approach is near y=0 where gap is strictly larger than bounding-box gap!
  const envReh = buildGlyphHorizontalEnvelope(rehLike, 10);
  assert.ok(envReh);
  // Confirm WeakMap cache returns identical reference
  assert.equal(buildGlyphHorizontalEnvelope(rehLike, 10), envReh);

  const gapResult = computeMinimumInkGap(rehLike, 400, alefLike, 200, 0, { stepY: 10 });
  assert.ok(gapResult);
  // Bounding box gap would falsely report 420 - 400 = 20u; scanline caliper must report > 100u!
  assert.ok(
    gapResult.minGapUnits > 100,
    `Expected scanline caliper to ignore disjoint low tail and measure > 100u, got ${gapResult.minGapUnits}`,
  );
  assert.ok(gapResult.contactY >= 0 && gapResult.contactY <= 120);

  // Empty paths return null safely
  assert.equal(computeMinimumInkGap([], 400, alefLike, 200, 0), null);
});

test('selectVerticalSpecimenGlyphs selects real drawn Arabic glyphs and flags ascender/descender overflow', () => {
  const metrics = createDefaultFontMetrics(1000); // ascender 820, descender -260
  const alef = makeTestGlyph(
    'g_alef',
    'alef',
    'ا',
    'M 100 0 L 200 0 L 200 860 L 100 860 Z',
    { minX: 100, minY: 0, maxX: 200, maxY: 860 },
  );
  const beh = makeTestGlyph(
    'g_beh',
    'beh',
    'ب',
    'M 50 0 L 450 0 L 450 520 L 50 520 Z',
    { minX: 50, minY: 0, maxX: 450, maxY: 520 },
  );
  const reh = makeTestGlyph(
    'g_reh',
    'reh',
    'ر',
    'M 50 -310 L 300 -310 L 300 400 L 50 400 Z',
    { minX: 50, minY: -310, maxX: 300, maxY: 400 },
  );
  const fatha = makeTestGlyph(
    'g_fatha',
    'fatha',
    'َ',
    'M 80 660 L 220 720 L 200 760 L 60 700 Z',
    { minX: 60, minY: 660, maxX: 220, maxY: 760 },
    'diacritics',
    'mark',
  );

  const selection = selectVerticalSpecimenGlyphs([alef, beh, reh, fatha], metrics);
  assert.equal(selection.hasRealArtwork, true);
  assert.equal(selection.items.length, 3);
  assert.equal(selection.topMark?.glyph.productionName, 'fatha');
  assert.equal(selection.items[0].exceedsAscender, true);
  assert.equal(selection.items[2].exceedsDescender, true);
  assert.equal(selection.overflowCount, 2);
  assert.equal(selection.maxInkY, 860);
  assert.equal(selection.minInkY, -310);

  const emptySelection = selectVerticalSpecimenGlyphs([], metrics);
  assert.equal(emptySelection.hasRealArtwork, false);
  assert.equal(emptySelection.items.length, 0);
});

test('computeAdaptiveRulerTicks scales major steps cleanly across zoom levels at 1000 and 2048 UPM', () => {
  // Zoomed-out vs standard vs zoomed-in viewport spans on 1000 UPM
  const zoomedOut = computeAdaptiveRulerTicks(-2000, 2000, 500, {
    minMajorPx: 52,
    invertedY: false,
    unitsPerEm: 1000,
  });
  const zoomedMid = computeAdaptiveRulerTicks(-600, 600, 500, {
    minMajorPx: 52,
    invertedY: false,
    unitsPerEm: 1000,
  });
  const zoomedIn = computeAdaptiveRulerTicks(-120, 120, 500, {
    minMajorPx: 52,
    invertedY: false,
    unitsPerEm: 1000,
  });

  assert.ok(zoomedOut.majorStep > zoomedMid.majorStep, 'Zooming in should refine major step');
  assert.ok(zoomedMid.majorStep > zoomedIn.majorStep, 'Deep zoom should refine major step further');
  assert.ok(zoomedIn.majorStep <= 50, `Expected fine major step <= 50u at deep zoom, got ${zoomedIn.majorStep}`);

  // Verify 2048 UPM at multiple viewport zoom levels produces clean spacing & monotonic pixel order
  for (const [minU, maxU] of [
    [-2048, 2048],
    [-800, 1600],
    [-256, 256],
  ] as const) {
    const res = computeAdaptiveRulerTicks(minU, maxU, 480, {
      minMajorPx: 48,
      invertedY: false,
      unitsPerEm: 2048,
    });
    const majors = res.ticks.filter((t) => t.tier === 'major');
    assert.ok(majors.length >= 2);
    for (let i = 1; i < majors.length; i += 1) {
      assert.ok(majors[i].positionPx > majors[i - 1].positionPx);
      assert.ok(majors[i].positionPx - majors[i - 1].positionPx >= 44);
    }
  }
});

test('computeMinimumInkGap handles cubic-Bezier Arabic Dal+Reh, Waw+Alef, and disjoint Y-band fallback', () => {
  // Curved Dal (د) with cubic Bezier elbow protruding leftward near y=180
  const dalCubic = [
    'M 220 40 C 340 40 380 280 200 360 L 140 320 C 260 250 250 120 120 120 L 120 40 Z',
  ];
  // Curved Reh (ر) sweeping from y=320 down to y=-180
  const rehCubic = [
    'M 280 320 C 320 180 260 -120 60 -180 L 90 -220 C 310 -150 380 160 350 320 Z',
  ];

  // Unkerned: dal at origin 400 (leftmost ink ~520), reh at origin 0 (rightmost ink ~365) -> positive gap ~155u
  const dalRehOpen = computeMinimumInkGap(dalCubic, 400, rehCubic, 0, 0, { stepY: 5 });
  assert.ok(dalRehOpen);
  assert.equal(dalRehOpen.usedFallbackBounds, false);
  assert.ok(dalRehOpen.minGapUnits > 100 && dalRehOpen.minGapUnits < 200);

  // Kerning by -minGapUnits brings Dal + Reh into exact < 1u touch
  const exactTouchKern = -Math.round(dalRehOpen.minGapUnits);
  const dalRehTouch = computeMinimumInkGap(dalCubic, 400, rehCubic, 0, exactTouchKern, {
    stepY: 5,
  });
  assert.ok(dalRehTouch);
  assert.ok(Math.abs(dalRehTouch.minGapUnits) <= 1, `Expected ~0u touch, got ${dalRehTouch.minGapUnits}`);

  // Tightening 25u past touch produces exact ~ -25u collision
  const dalRehCollide = computeMinimumInkGap(dalCubic, 400, rehCubic, 0, exactTouchKern - 25, {
    stepY: 5,
  });
  assert.ok(dalRehCollide);
  assert.equal(dalRehCollide.classification, 'collision');
  assert.ok(Math.abs(dalRehCollide.minGapUnits - -25) <= 1);

  // Curved Waw (و) + Alef (ا): Waw head sits at y=[140..420], tail hangs below y=0; Alef sits at y=[0..760]
  const wawCurve = [
    'M 180 400 C 300 400 320 200 220 160 C 160 120 120 -120 20 -160 L 50 -200 C 180 -150 260 80 280 220 C 280 340 220 340 160 340 Z',
  ];
  const alefStem = ['M 120 0 L 200 0 L 200 760 L 120 760 Z'];
  const wawAlef = computeMinimumInkGap(wawCurve, 400, alefStem, 100, -40, { stepY: 5 });
  assert.ok(wawAlef);
  assert.equal(wawAlef.usedFallbackBounds, false);
  assert.ok(wawAlef.contactY >= 0, 'Waw+Alef contact point should occur in shared Y >= 0 band');

  // Completely disjoint vertical Y bands trigger safe fallback bounds
  const highMark = ['M 100 700 L 200 700 L 200 820 L 100 820 Z'];
  const deepTail = ['M 100 -300 L 200 -300 L 200 -100 L 100 -100 Z'];
  const disjoint = computeMinimumInkGap(highMark, 300, deepTail, 0, 0);
  assert.ok(disjoint);
  assert.equal(disjoint.usedFallbackBounds, true);
  assert.equal(disjoint.minGapUnits, 200);
});

test('snapMetricValue enforces valid FontMetricsSchema bounds across all 9 vertical guides at 1000 & 2048 UPM', () => {
  const keys = [
    'ascender',
    'arabicBodyHeight',
    'capHeight',
    'xHeight',
    'descender',
    'topMarkZoneTop',
    'topMarkZoneBottom',
    'bottomMarkZoneTop',
    'bottomMarkZoneBottom',
  ] as const;

  for (const upm of [1000, 2048] as const) {
    const base = createDefaultFontMetrics(upm);
    for (const key of keys) {
      for (const extreme of [-5000, 0, 5000]) {
        const snapped = snapMetricValue(extreme, key, base, 'default');
        const bounds = getVerticalMetricConstraints(key, base);
        assert.ok(
          snapped >= bounds.min && snapped <= bounds.max,
          `${key} @ ${upm} UPM snapped ${extreme} -> ${snapped} outside [${bounds.min}, ${bounds.max}]`,
        );
        const candidate = { ...base, [key]: snapped };
        const parsed = FontMetricsSchema.safeParse(candidate);
        assert.equal(
          parsed.success,
          true,
          `${key}=${snapped} @ ${upm} UPM violated FontMetricsSchema`,
        );
      }
    }
  }
});

