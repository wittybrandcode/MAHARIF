import test from 'node:test';
import assert from 'node:assert/strict';
import { compileLocalFont } from './localFontCompiler';
import {
  SAMPLE_DEMO_FAMILY_NAME,
  SAMPLE_DEMO_GLYPH_NAMES,
  createSampleDemoFontProject,
} from './starterSampleProject';

test('createSampleDemoFontProject builds a populated Arabic starter typeface with Live Spines, anchors, and kerning', () => {
  const project = createSampleDemoFontProject();
  assert.equal(project.metadata.familyName, SAMPLE_DEMO_FAMILY_NAME);
  assert.equal(project.metrics.unitsPerEm, 1000);

  const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));
  let outlinedWithSpines = 0;

  for (const name of SAMPLE_DEMO_GLYPH_NAMES) {
    const g = byName.get(name);
    assert.ok(g, `Expected starter glyph "${name}" to exist in project inventory`);
    assert.equal(g.status, 'ready', `Expected "${name}" to be marked ready`);
    assert.ok(
      g.asset && g.asset.normalizedPathData.length > 0,
      `Expected "${name}" to have normalized vector outlines`,
    );
    assert.ok(
      g.asset?.liveSpines && g.asset.liveSpines.length > 0,
      `Expected "${name}" to retain editable Live Spine strokes`,
    );
    outlinedWithSpines += 1;
  }

  assert.ok(outlinedWithSpines >= 40, `Expected at least 40 populated starter glyphs, got ${outlinedWithSpines}`);
  assert.ok(project.kerningPairs.length >= 3, 'Expected sample kerning pairs');

  // Verify base & mark anchors exist for GPOS mark attachment
  const alef = byName.get('alef');
  const fatha = byName.get('fatha');
  assert.ok(alef?.anchors.some((a) => a.anchorClass === 'top'));
  assert.ok(fatha?.anchors.some((a) => a.anchorClass === 'mark_top'));
  assert.equal(fatha?.metrics.advanceWidth, 0);
});

test('createSampleDemoFontProject compiles cleanly to production OTF and TTF with GSUB, GPOS, and GDEF', () => {
  const project = createSampleDemoFontProject();

  const otf = compileLocalFont(project, { format: 'otf' });
  assert.ok(otf.bytes.length > 2000, 'Expected non-trivial OTF binary');
  assert.ok(otf.outlinedCount >= 40);
  assert.ok(otf.gsubRulesCount > 0, 'Expected GSUB positional & Lam-Alef rules');
  assert.equal(otf.hasGdef, true);
  assert.equal(otf.hasGpos, true);
  assert.ok(otf.tables.includes('GSUB'));
  assert.ok(otf.tables.includes('GPOS'));
  assert.ok(otf.tables.includes('GDEF'));

  const ttf = compileLocalFont(project, { format: 'ttf' });
  assert.ok(ttf.bytes.length > 2000, 'Expected non-trivial TTF binary');
  assert.ok(ttf.tables.includes('glyf'));
  assert.ok(ttf.tables.includes('GSUB'));
  assert.ok(ttf.tables.includes('GPOS'));
});
