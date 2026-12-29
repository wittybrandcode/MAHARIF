import assert from 'node:assert/strict';
import test from 'node:test';
import { compileLocalFont } from './localFontCompiler';
import {
  ARABIC_PREVIEW_TEMPLATES,
  buildPreviewFeatureSettings,
  clampComparisonFontSize,
  COMPARISON_FONT_SIZE_MAX,
  COMPARISON_FONT_SIZE_MIN,
  detectActiveProjectOpenTypeFeatures,
  type PreviewInteractiveFeatureTag,
} from './previewStudioEngine';
import { getCoveragePresetConfig } from './arabicInventory';
import { createFontProject } from './projectFactory';
import { createSampleDemoFontProject } from './starterSampleProject';
import { shapeTextWithLocalHarfBuzz } from '../services/localHarfBuzzShaper';

test('Chapter 3.3: Arabic preview template pack covers editorial, headline, vocalized, numerals, and kashida', () => {
  const categories = new Set(ARABIC_PREVIEW_TEMPLATES.map((t) => t.category));
  for (const required of ['editorial', 'headline', 'vocalized', 'numerals', 'kashida'] as const) {
    assert.ok(categories.has(required), `Missing required template category: ${required}`);
  }

  for (const tpl of ARABIC_PREVIEW_TEMPLATES) {
    assert.ok(tpl.labelEn.trim().length > 0);
    assert.ok(tpl.labelAr.trim().length > 0);
    assert.ok(tpl.text.trim().length >= 10);
    assert.ok(
      tpl.recommendedSizePx >= COMPARISON_FONT_SIZE_MIN &&
        tpl.recommendedSizePx <= COMPARISON_FONT_SIZE_MAX,
    );
  }

  const numeralsTpl = ARABIC_PREVIEW_TEMPLATES.find((t) => t.category === 'numerals')!;
  assert.match(numeralsTpl.text, /[٠-٩]/, 'Numerals template must include Eastern Arabic digits');
  assert.match(numeralsTpl.text, /[0-9]/, 'Numerals template must include Western Arabic digits');

  const kashidaTpl = ARABIC_PREVIEW_TEMPLATES.find((t) => t.category === 'kashida')!;
  assert.ok(kashidaTpl.text.includes('\u0640'), 'Kashida template must include tatweel characters');

  const vocalizedTpl = ARABIC_PREVIEW_TEMPLATES.find((t) => t.category === 'vocalized')!;
  assert.ok(vocalizedTpl.text.includes('\u0651'), 'Vocalized template must include shadda');
});

test('Chapter 3.3: detectActiveProjectOpenTypeFeatures auto-hides unused features and labels active ones in AR & EN', () => {
  const emptyProject = createFontProject({
    familyName: 'Bare Test',
    styleName: 'Regular',
    designer: 'Test',
    foundry: 'Test',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  // Clear default starter kerning/anchors/ligatures if any exist in an empty project
  emptyProject.kerningPairs = [];
  emptyProject.shapingConfig.enableMandatoryLamAlef = false;
  emptyProject.shapingConfig.contextualRules = [];
  emptyProject.shapingConfig.customLigatures = [];
  emptyProject.glyphs = emptyProject.glyphs.map((g) => ({ ...g, anchors: [] }));

  const emptySummary = detectActiveProjectOpenTypeFeatures(emptyProject);
  assert.equal(
    emptySummary.activeFeatures.length,
    0,
    'Empty project with no active OT features must hide all optional toggles',
  );
  assert.ok(emptySummary.hiddenCount > 0);

  // Sample demo project has kerning, mark/mkmk anchors, and ligatures — but no unused dlig/ss01/swsh
  const demo = createSampleDemoFontProject();
  const demoSummary = detectActiveProjectOpenTypeFeatures(demo);
  const demoTags = new Set(demoSummary.activeFeatures.map((f) => f.tag));
  assert.ok(demoTags.has('kern'), 'Demo project with kerning pairs must expose kern');
  assert.ok(demoTags.has('mark'), 'Demo project with anchors must expose mark');
  assert.ok(demoTags.has('liga'), 'Demo project with drawn ligatures must expose liga');
  assert.ok(!demoTags.has('dlig'), 'Unused dlig feature must be hidden automatically');
  assert.ok(!demoTags.has('ss01'), 'Unused ss01 feature must be hidden automatically');
  assert.ok(!demoTags.has('swsh'), 'Unused swsh feature must be hidden automatically');

  for (const feat of demoSummary.activeFeatures) {
    assert.ok(feat.labelEn.length > 3 && feat.labelEn !== feat.tag.toUpperCase());
    assert.ok(feat.labelAr.length > 3 && /[\u0600-\u06FF]/.test(feat.labelAr));
  }

  // Adding a discretionary ligature and contextual alternate rule surfaces dlig & calt dynamically
  demo.shapingConfig.customLigatures = [
    {
      id: 'lig_test_dlig',
      label: 'Test Dlig',
      components: ['beh', 'alef'],
      replacementGlyphName: 'lam_alef',
      featureTag: 'dlig',
      enabled: true,
    },
  ];
  demo.shapingConfig.contextualRules = [
    {
      id: 'ctx_test_calt',
      label: 'Test Calt',
      featureTag: 'calt',
      targetGlyphName: 'beh',
      replacementGlyphName: 'beh.init',
      backtrack: [],
      lookahead: ['alef'],
      enabled: true,
    },
  ];
  const enrichedSummary = detectActiveProjectOpenTypeFeatures(demo);
  const enrichedTags = new Set(enrichedSummary.activeFeatures.map((f) => f.tag));
  assert.ok(enrichedTags.has('dlig'), 'Enabling a dlig custom ligature must reveal dlig');
  assert.ok(enrichedTags.has('calt'), 'Enabling a calt contextual rule must reveal calt');
});

test('Chapter 3.3: Comparison size clamping (12px–120px) and Before/After OpenType feature CSS + HarfBuzz shaping', async () => {
  assert.equal(clampComparisonFontSize(4), 12);
  assert.equal(clampComparisonFontSize(12), 12);
  assert.equal(clampComparisonFontSize(64), 64);
  assert.equal(clampComparisonFontSize(120), 120);
  assert.equal(clampComparisonFontSize(260), 120);

  const toggles = {
    kern: true,
    mark: true,
    mkmk: true,
    liga: true,
    calt: false,
  } as Record<PreviewInteractiveFeatureTag, boolean>;
  const settings = buildPreviewFeatureSettings(['kern', 'mark', 'mkmk', 'liga', 'calt'], toggles);
  assert.ok(settings.cssAfter.includes('"kern" 1'));
  assert.ok(settings.cssAfter.includes('"mark" 1'));
  assert.ok(settings.cssAfter.includes('"calt" 0'));
  assert.ok(settings.cssBeforeRaw.includes('"kern" 0'));
  assert.ok(settings.cssBeforeRaw.includes('"mark" 0'));
  assert.ok(settings.hbDisabledBeforeRaw.includes('kern'));

  // Compile starter demo font and shape all Arabic templates through real HarfBuzz WASM
  const project = createSampleDemoFontProject();
  const compiled = compileLocalFont(project, { format: 'otf' });
  assert.ok(compiled.bytes.byteLength > 0);

  for (const tpl of ARABIC_PREVIEW_TEMPLATES) {
    const shaped = await shapeTextWithLocalHarfBuzz(compiled.bytes, tpl.text, {
      features: settings.hbEnabledAfter,
      disabledFeatures: settings.hbDisabledAfter,
    });
    assert.ok(
      shaped.glyphs.length > 0 && shaped.totalAdvanceWidth > 0,
      `HarfBuzz must shape template "${tpl.id}" cleanly`,
    );
  }

  // Verify Before (kern disabled) vs After (kern enabled) produces real advance-width delta on "دار"
  const beforeDar = await shapeTextWithLocalHarfBuzz(compiled.bytes, 'دار', {
    disabledFeatures: settings.hbDisabledBeforeRaw,
  });
  const afterDar = await shapeTextWithLocalHarfBuzz(compiled.bytes, 'دار', {
    features: settings.hbEnabledAfter,
    disabledFeatures: settings.hbDisabledAfter,
  });
  assert.notEqual(
    beforeDar.totalAdvanceWidth,
    afterDar.totalAdvanceWidth,
    'Before (raw) vs After (kern enabled) must show real HarfBuzz advance difference on دار',
  );
});
