import test from 'node:test';
import assert from 'node:assert/strict';
import * as opentypeNamespace from 'opentype.js';
import { buildKerningFeaturesSnippet } from './kerningEngine';
import {
  applyKerningPresetPack,
  KERNING_PRESET_PACKS,
  resolveKerningPresetPack,
} from './kerningPresets';
import { compileLocalFont } from './localFontCompiler';
import { createStarterProject } from './projectFactory';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

test('all 3 multi-script kerning preset packs resolve real project glyphs and BiDi runs', () => {
  const project = createStarterProject();
  assert.equal(KERNING_PRESET_PACKS.length, 3);

  for (const pack of KERNING_PRESET_PACKS) {
    const resolved = resolveKerningPresetPack(project, pack.id);
    assert.ok(resolved.items.length >= 6, `Expected >=6 resolved pairs for ${pack.id}`);
    assert.equal(resolved.configuredCount, 0);
    assert.equal(resolved.missingCount, resolved.items.length);
  }

  const numPack = resolveKerningPresetPack(project, 'arabic_numerals');
  const alefOne = numPack.items.find(
    (i) => i.rightGlyph.productionName === 'alef' && i.leftGlyph.productionName === 'oneArabic',
  );
  assert.ok(alefOne);
  assert.ok(alefOne.bidiRuns.length >= 1);
  assert.ok(alefOne.bidiRuns.some((r) => r.script === 'Arab'));
});

test('applying multi-script kerning presets emits feature kern and compiles into OpenType GPOS table', () => {
  const project = createStarterProject();
  const nonConn = resolveKerningPresetPack(project, 'non_connecting');
  const numerals = resolveKerningPresetPack(project, 'arabic_numerals');
  const punct = resolveKerningPresetPack(project, 'arabic_punctuation');

  const step1 = applyKerningPresetPack(project.kerningPairs, nonConn);
  const step2 = applyKerningPresetPack(step1.nextPairs, numerals);
  const step3 = applyKerningPresetPack(step2.nextPairs, punct);
  assert.ok(step3.nextPairs.length >= 20);

  // Re-applying non-destructively adds 0 duplicates
  const repeat = applyKerningPresetPack(step3.nextPairs, numerals);
  assert.equal(repeat.addedCount, 0);
  assert.equal(repeat.updatedCount, 0);

  // AFDKO snippet contains pairs from all packs
  const fea = buildKerningFeaturesSnippet(step3.nextPairs, project.kerningClasses);
  assert.match(fea, /pos alef oneArabic -20;/);
  assert.match(fea, /pos reh commaArabic -45;/);

  // Give target glyphs simple outlines so compiler emits them into GPOS
  const now = new Date().toISOString();
  const simpleBox = ['M 50 0 L 250 0 L 250 500 L 50 500 Z'];
  const nextGlyphs = project.glyphs.map((g) => {
    if (['alef', 'oneArabic', 'reh', 'commaArabic', 'dal'].includes(g.productionName)) {
      return {
        ...g,
        asset: {
          id: `asset_${g.productionName}`,
          originalFilename: `${g.productionName}.svg`,
          importedAt: now,
          rawSvg: '<svg/>',
          normalizedPathData: simpleBox,
          fillRule: 'nonzero' as const,
          viewBox: { x: 0, y: 0, width: 600, height: 1000 },
          boundsInFontUnits: { minX: 50, minY: 0, maxX: 250, maxY: 500, width: 200, height: 500 },
          warnings: [],
        },
      };
    }
    return g;
  });

  const compiled = compileLocalFont(
    { ...project, glyphs: nextGlyphs, kerningPairs: step3.nextPairs },
    { format: 'otf' },
  );
  assert.ok(compiled.bytes.byteLength > 0);
  const parsed = opentype.parse(compiled.bytes.buffer.slice(
    compiled.bytes.byteOffset,
    compiled.bytes.byteOffset + compiled.bytes.byteLength,
  ));
  assert.ok(parsed.tables.gpos, 'Expected compiled OpenType GPOS table');
  const features = (parsed.tables.gpos.features ?? []).map((f: { tag: string }) => f.tag);
  assert.ok(features.includes('kern'), `Expected kern feature in GPOS, got ${features.join(', ')}`);
});
