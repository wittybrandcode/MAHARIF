import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeArabicTextForPreview } from './arabicShapingEngine';
import {
  buildKerningFeaturesSnippet,
  removeKerningClass,
  removeKerningPair,
  resolveArabicTemplates,
  resolvePairKerning,
  upsertKerningClass,
  upsertKerningPair,
} from './kerningEngine';
import { createStarterProject } from './projectFactory';
import { FontProjectSchema } from './schemas';
import { parseProjectArchive, serializeProjectArchive, validateStoredProject } from './serialization';

test('upsertKerningPair, removeKerningPair, and Zod FontProjectSchema validate kerning pairs', () => {
  const project = createStarterProject();
  let pairs = upsertKerningPair(project.kerningPairs, 'dal', 'reh', -55);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].value, -55);

  // Updating existing pair preserves count and clamps/rounds value
  pairs = upsertKerningPair(pairs, 'dal', 'reh', -62.4);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].value, -62);

  // Adding a second pair
  pairs = upsertKerningPair(pairs, 'alef', 'lam.init', -40);
  assert.equal(pairs.length, 2);

  const parsed = FontProjectSchema.safeParse({
    ...project,
    kerningPairs: pairs,
  });
  assert.equal(parsed.success, true);

  // Reject out-of-range kern value
  const invalid = FontProjectSchema.safeParse({
    ...project,
    kerningPairs: [{ id: 'k1', rightGlyph: 'dal', leftGlyph: 'reh', value: 5000 }],
  });
  assert.equal(invalid.success, false);

  // Remove pair cleanly
  const afterRemove = removeKerningPair(pairs, pairs[0].id);
  assert.equal(afterRemove.length, 1);
});

test('legacy schemaVersion = 1 project payloads without kerningPairs migrate and validate cleanly', () => {
  const project = createStarterProject();
  const archiveJson = serializeProjectArchive(project);
  const rawArchive = JSON.parse(archiveJson) as {
    format: string;
    schemaVersion: number;
    exportedAt: string;
    project: Record<string, unknown>;
  };

  delete rawArchive.project.kerningPairs;
  delete rawArchive.project.kerningClasses;

  const parsed = parseProjectArchive(JSON.stringify(rawArchive));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.project.kerningPairs, []);
    assert.deepEqual(parsed.project.kerningClasses, []);
  }

  const stored = validateStoredProject(rawArchive.project);
  assert.ok(stored !== null);
  assert.deepEqual(stored.kerningPairs, []);
});

test('resolvePairKerning honors exact override priority over class-based kerning', () => {
  const classes = upsertKerningClass(
    upsertKerningClass([], 'alef_right', ['alef', 'alefMadda', 'alefHamzaAbove']),
    'lam_left',
    ['lam.init', 'lam'],
  );
  let pairs = upsertKerningPair([], '@alef_right', '@lam_left', -30);
  assert.equal(resolvePairKerning('alef', 'lam.init', pairs, classes), -30);
  assert.equal(resolvePairKerning('alefMadda', 'lam.init', pairs, classes), -30);

  // Exact glyph + glyph overrides class rule
  pairs = upsertKerningPair(pairs, 'alef', 'lam.init', -70);
  assert.equal(resolvePairKerning('alef', 'lam.init', pairs, classes), -70);
  assert.equal(resolvePairKerning('alefMadda', 'lam.init', pairs, classes), -30);

  const afterDelClass = removeKerningClass(classes, classes[0].id);
  assert.equal(afterDelClass.length, 1);
});

test('shapeArabicTextForPreview applies RTL kerning adjustment to token originX and totalAdvanceWidth', () => {
  const project = createStarterProject();
  const base = shapeArabicTextForPreview('دار', project);
  assert.equal(base.tokens.length, 3); // dal, alef.fina? wait: dal is right-joining so alef is isolated, reh is isolated -> ['dal', 'alef', 'reh']
  assert.equal(base.tokens[0].expectedProductionName, 'dal');
  assert.equal(base.tokens[1].expectedProductionName, 'alef');
  assert.equal(base.tokens[2].expectedProductionName, 'reh');

  // Tighten dal + alef by -80u and open alef + reh by +30u
  project.kerningPairs = upsertKerningPair(
    upsertKerningPair([], 'dal', 'alef', -80),
    'alef',
    'reh',
    30,
  );

  const kerned = shapeArabicTextForPreview('دار', project);
  assert.equal(kerned.tokens[0].kernToNext, -80);
  assert.equal(kerned.tokens[1].kernToNext, 30);
  assert.equal(kerned.tokens[2].kernToNext, 0);

  // Net width change: -80 + 30 = -50
  assert.equal(kerned.totalAdvanceWidth, base.totalAdvanceWidth - 50);

  // Verify RTL gap math between tok[0] (right) and tok[1] (left):
  // tok[0].originX - (tok[1].originX + tok[1].advanceWidth) === kernToNext (-80)
  const gap01 = kerned.tokens[0].originX - (kerned.tokens[1].originX + kerned.tokens[1].advanceWidth);
  assert.equal(gap01, -80);

  const gap12 = kerned.tokens[1].originX - (kerned.tokens[2].originX + kerned.tokens[2].advanceWidth);
  assert.equal(gap12, 30);
});

test('resolveArabicTemplates and buildKerningFeaturesSnippet produce valid template pairs and AFDKO feature kern', () => {
  const project = createStarterProject();
  const templates = resolveArabicTemplates(project);
  assert.ok(templates.length >= 6);
  assert.ok(templates.some((t) => t.template.id === 'alef_lam'));
  assert.ok(templates.some((t) => t.template.id === 'dal_reh'));

  const classes = upsertKerningClass([], 'alef_right', ['alef', 'alefMadda']);
  const pairs = upsertKerningPair([], 'dal', 'reh', -55);
  const fea = buildKerningFeaturesSnippet(pairs, classes);
  assert.match(fea, /@alef_right = \[alef alefMadda\];/);
  assert.match(fea, /feature kern \{/);
  assert.match(fea, /pos dal reh -55;/);
});
