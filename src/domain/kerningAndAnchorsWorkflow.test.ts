import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAnchorSuggestionBatchUpdates,
  buildAnchorSuggestionPlan,
  suggestMissingAnchorsForGlyph,
} from './anchorSuggestionEngine';
import { shapeArabicTextForPreview } from './arabicShapingEngine';
import { resolveArabicTemplates, upsertKerningPair } from './kerningEngine';
import { resolveKerningStageShortcut } from './kerningStageEngine';
import { compileLocalFont } from './localFontCompiler';
import { createSampleDemoFontProject } from './starterSampleProject';
import {
  computeStackedDiacriticPreview,
  resolveAutoDragDiacriticPreset,
  STACKED_DIACRITIC_PRESETS,
} from './stackedDiacriticPreview';
import { shapeTextWithLocalHarfBuzz } from '../services/localHarfBuzzShaper';

test('Chapter 3.2: Flagship Arabic quick-nav kerning pairs (را، وا، دا، لا، أو) resolve cleanly and support Alt+Arrow nudging', () => {
  const project = createSampleDemoFontProject();
  const templates = resolveArabicTemplates(project);
  const compactLabels = templates.map((t) => t.template.labelArabicCompact);

  for (const required of ['را', 'وا', 'دا', 'لا', 'أو']) {
    assert.ok(
      compactLabels.includes(required),
      `Expected flagship Arabic kerning quick-nav pair "${required}" to be present, got: ${compactLabels.join(', ')}`,
    );
  }

  // Verify Alt + ArrowLeft/Right and Alt + Shift + ArrowLeft/Right RTL kerning shortcuts
  assert.deepEqual(
    resolveKerningStageShortcut({ key: 'ArrowRight', altKey: true }),
    { type: 'adjust', delta: -1 },
  );
  assert.deepEqual(
    resolveKerningStageShortcut({ key: 'ArrowRight', altKey: true, shiftKey: true }),
    { type: 'adjust', delta: -10 },
  );
  assert.deepEqual(
    resolveKerningStageShortcut({ key: 'ArrowLeft', altKey: true }),
    { type: 'adjust', delta: 1 },
  );
  assert.deepEqual(
    resolveKerningStageShortcut({ key: 'ArrowLeft', altKey: true, shiftKey: true }),
    { type: 'adjust', delta: 10 },
  );
  assert.deepEqual(
    resolveKerningStageShortcut({ key: 'ArrowDown', altKey: true }),
    { type: 'step_pair', direction: 1 },
  );
  assert.deepEqual(
    resolveKerningStageShortcut({ key: 'ArrowUp', altKey: true }),
    { type: 'step_pair', direction: -1 },
  );
  // Ctrl/Meta combos remain ignored so browser/global shortcuts are never hijacked
  assert.equal(resolveKerningStageShortcut({ key: 'ArrowRight', ctrlKey: true }), null);
  assert.equal(resolveKerningStageShortcut({ key: 'ArrowLeft', metaKey: true }), null);
});

test('Chapter 3.2: Stacked diacritic preview computes live GPOS mark + mkmk offsets, detects collisions, and selects auto-drag presets', () => {
  const project = createSampleDemoFontProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh');
  assert.ok(beh, 'Expected starter sample to contain drawn beh glyph');

  assert.ok(STACKED_DIACRITIC_PRESETS.length >= 8);
  assert.equal(resolveAutoDragDiacriticPreset('top'), 'shadda_fatha');
  assert.equal(resolveAutoDragDiacriticPreset('bottom'), 'shadda_kasra');

  const preview = computeStackedDiacriticPreview(beh, project, 'shadda_fatha');
  assert.ok(preview);
  assert.equal(preview.applicable, true);
  assert.equal(preview.layers.length, 2);
  assert.equal(preview.layers[0].productionName, 'shadda');
  assert.equal(preview.layers[0].gposLookup, 'mark');
  assert.equal(preview.layers[1].productionName, 'fatha');
  assert.equal(preview.layers[1].gposLookup, 'mkmk');
  assert.ok(preview.layers[1].anchorPoint.y > preview.layers[0].anchorPoint.y);

  // Dragging beh's `top` anchor upward by +120u shifts BOTH Shadda and stacked Fatha by exact +120u
  const raisedBeh = {
    ...beh,
    anchors: beh.anchors.map((a) =>
      a.anchorClass === 'top' ? { ...a, y: a.y + 120 } : a,
    ),
  };
  const raisedPreview = computeStackedDiacriticPreview(raisedBeh, project, 'shadda_fatha');
  assert.ok(raisedPreview);
  assert.equal(raisedPreview.layers[0].deltaY, preview.layers[0].deltaY + 120);
  assert.equal(raisedPreview.layers[1].deltaY, preview.layers[1].deltaY + 120);

  // Hamza + Fatha preset renders cleanly even when hamzaAbove uses fallback calligraphic geometry
  const hamzaPreview = computeStackedDiacriticPreview(beh, project, 'hamza_fatha');
  assert.ok(hamzaPreview);
  assert.equal(hamzaPreview.layers.length, 2);
  assert.ok(hamzaPreview.layers[0].pathData.length > 0);
  assert.equal(hamzaPreview.layers[1].gposLookup, 'mkmk');
});

test('Chapter 3.2: Auto-Anchor Suggestion Engine proposes missing mark/mkmk/cursive anchors non-destructively', () => {
  const project = createSampleDemoFontProject();
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init');
  const behMedi = project.glyphs.find((g) => g.productionName === 'beh.medi');
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha');
  assert.ok(behInit && behMedi && fatha);

  // Strip anchors from beh.init, beh.medi, and fatha to simulate unanchored glyphs
  const strippedProject = {
    ...project,
    glyphs: project.glyphs.map((g) =>
      g.id === behInit.id || g.id === behMedi.id || g.id === fatha.id
        ? { ...g, anchors: [] }
        : g,
    ),
  };

  // Standard mark/mkmk suggestion plan (outlinedOnly)
  const planBasic = buildAnchorSuggestionPlan(strippedProject, {
    outlinedOnly: true,
    includeCursive: false,
  });
  const behMediSuggestion = planBasic.items.find((i) => i.glyphId === behMedi.id);
  const fathaSuggestion = planBasic.items.find((i) => i.glyphId === fatha.id);
  assert.ok(behMediSuggestion, 'Expected beh.medi in basic suggestion plan');
  assert.deepEqual(
    behMediSuggestion.newAnchors.map((a) => a.anchorClass),
    ['top', 'bottom'],
  );
  assert.ok(fathaSuggestion, 'Expected fatha mark glyph in basic suggestion plan');
  assert.deepEqual(
    fathaSuggestion.newAnchors.map((a) => a.anchorClass),
    ['mark_top', 'top'],
  );

  // With cursive anchors enabled, beh.medi also receives entry + exit
  const planCursive = buildAnchorSuggestionPlan(strippedProject, {
    outlinedOnly: true,
    includeCursive: true,
  });
  const behMediCursive = planCursive.items.find((i) => i.glyphId === behMedi.id);
  assert.ok(behMediCursive);
  assert.deepEqual(
    behMediCursive.newAnchors.map((a) => a.anchorClass),
    ['top', 'bottom', 'entry', 'exit'],
  );

  // Applying batch updates makes subsequent scan idempotent for those glyphs
  const updates = buildAnchorSuggestionBatchUpdates(planCursive, new Set([behMedi.id]));
  assert.equal(updates.length, 1);
  const updatedBehMedi = { ...behMedi, anchors: updates[0].anchors };
  const afterApply = suggestMissingAnchorsForGlyph(updatedBehMedi, project.metrics, undefined, true);
  assert.equal(afterApply.newAnchors.length, 0);
});

test('Chapter 3.2: HarfBuzz GPOS parity — kern & stacked mark/mkmk match compiled binary output', async () => {
  const project = createSampleDemoFontProject();
  // Apply an explicit RTL kerning adjustment to `دا` (dal + alef = -75u)
  project.kerningPairs = upsertKerningPair(project.kerningPairs, 'dal', 'alef', -75);

  const previewDar = shapeArabicTextForPreview('دار', project);
  assert.equal(previewDar.tokens[0].kernToNext, -75);

  // Compile real OTF binary and shape through HarfBuzz WASM
  const compiled = compileLocalFont(project, { format: 'otf' });
  assert.ok(compiled.bytes.byteLength > 0);

  const hbDar = await shapeTextWithLocalHarfBuzz(compiled.bytes, 'دار');
  assert.equal(hbDar.glyphs.length, 3);
  const dalGlyph = project.glyphs.find((g) => g.productionName === 'dal')!;
  const hbDal = hbDar.glyphs.find((g) => g.glyphName === 'dal');
  assert.ok(hbDal, 'Expected dal glyph in HarfBuzz output');
  assert.equal(
    hbDal.xAdvance,
    dalGlyph.metrics.advanceWidth - 75,
    'HarfBuzz compiled GPOS kern advance for dal before alef must match -75u exactly',
  );

  // Verify HarfBuzz compiled GPOS `mark` + `mkmk` on `بَّ` (beh + shadda + fatha)
  const hbStacked = await shapeTextWithLocalHarfBuzz(compiled.bytes, 'بَّ');
  const hbShadda = hbStacked.glyphs.find((g) => g.glyphName === 'shadda');
  const hbFatha = hbStacked.glyphs.find((g) => g.glyphName === 'fatha');
  assert.ok(hbShadda && hbFatha, 'Expected shadda and fatha in HarfBuzz stacked output');

  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const preview = computeStackedDiacriticPreview(beh, project, 'shadda_fatha')!;
  assert.equal(
    hbShadda.yOffset,
    preview.layers[0].deltaY,
    'HarfBuzz GPOS mark yOffset for shadda must match computeStackedDiacriticPreview exactly',
  );
  assert.equal(
    hbFatha.yOffset,
    preview.layers[1].deltaY,
    'HarfBuzz GPOS mkmk yOffset for stacked fatha must match computeStackedDiacriticPreview exactly',
  );
});
