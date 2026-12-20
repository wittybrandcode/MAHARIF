import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { reconcileGlyphInventory } from './arabicInventory';
import {
  ALL_ORNAMENT_TEMPLATES,
  ORNAMENT_TEMPLATE_PACKS,
  getTemplateInsertionStatusMap,
  insertTemplatePackIntoProject,
} from './arabicOrnamentTemplates';
import { selectGlyphsForBridge } from './bridge/bridgeSelection';
import { compileLocalFont } from './localFontCompiler';
import { parseProjectArchive, serializeProjectArchive } from './serialization';
import { createSampleDemoFontProject } from './starterSampleProject';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const opentype: typeof opentypeNamespace = (opentypeNamespace as any).default ?? opentypeNamespace;

test('Backward compatibility: legacy project without ornaments/symbols coverage opens and validates identically', () => {
  const project = createSampleDemoFontProject();
  const rawLegacy = JSON.parse(serializeProjectArchive(project));
  delete rawLegacy.project.coverage.ornaments;
  delete rawLegacy.project.coverage.symbols;

  const parsed = parseProjectArchive(JSON.stringify(rawLegacy));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.project.glyphs.length, project.glyphs.length);
  assert.equal(parsed.project.coverage.ornaments, undefined);
  assert.equal(parsed.project.coverage.symbols, undefined);
});

test('insertTemplatePackIntoProject inserts all 3 packs idempotently without modifying existing glyphs and survives archive round-trip', () => {
  const baseProject = createSampleDemoFontProject();
  const originalBeh = baseProject.glyphs.find((g) => g.productionName === 'beh')!;
  const originalBehPaths = originalBeh.asset?.normalizedPathData;

  const allIds = ALL_ORNAMENT_TEMPLATES.map((t) => t.id);
  const res = insertTemplatePackIntoProject(baseProject, allIds, 'starter_vector');

  assert.equal(ORNAMENT_TEMPLATE_PACKS.length, 3);
  assert.equal(res.insertedGlyphIds.length, ALL_ORNAMENT_TEMPLATES.length);
  assert.equal(res.skippedExistingIds.length, 0);
  assert.equal(res.addedLigatureRuleCount, 2); // mohammed.dlig & salla.dlig
  assert.equal(res.project.coverage.ornaments, true);
  assert.equal(res.project.coverage.symbols, true);

  // Existing glyph must remain 100% untouched
  const afterBeh = res.project.glyphs.find((g) => g.productionName === 'beh')!;
  assert.deepEqual(afterBeh.asset?.normalizedPathData, originalBehPaths);

  // Re-inserting same pack must skip all existing without duplicating
  const second = insertTemplatePackIntoProject(res.project, allIds, 'starter_vector');
  assert.equal(second.insertedGlyphIds.length, 0);
  assert.equal(second.skippedExistingIds.length, ALL_ORNAMENT_TEMPLATES.length);
  assert.equal(second.project.glyphs.length, res.project.glyphs.length);

  // Inventory reconciliation must preserve ornament & symbol template slots
  const reconciled = reconcileGlyphInventory(
    res.project.glyphs,
    res.project.coverage,
    res.project.metrics,
  );
  assert.equal(reconciled.length, res.project.glyphs.length);

  // Archive JSON serialization & Zod validation round-trip
  const archiveJson = serializeProjectArchive(res.project);
  const parsed = parseProjectArchive(archiveJson);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.project.glyphs.length, res.project.glyphs.length);

  // Status map reports all inserted with artwork
  const statusMap = getTemplateInsertionStatusMap(parsed.project);
  for (const tpl of ALL_ORNAMENT_TEMPLATES) {
    assert.equal(statusMap[tpl.id].inserted, true);
    assert.equal(statusMap[tpl.id].hasArtwork, true);
  }

  // Bridge selection filters ornaments & symbols cleanly
  const ornamentBridgeGlyphs = selectGlyphsForBridge(parsed.project, {
    scope: 'category',
    category: 'ornaments',
  });
  const symbolBridgeGlyphs = selectGlyphsForBridge(parsed.project, {
    scope: 'category',
    category: 'symbols',
  });
  assert.ok(ornamentBridgeGlyphs.length >= 10);
  assert.ok(symbolBridgeGlyphs.length >= 10);
});

test('insertTemplatePackIntoProject supports empty-slot mode and compiles Unicode ornaments/symbols into OTF cmap', () => {
  const baseProject = createSampleDemoFontProject();

  // Empty mode creates empty slots ready for manual drawing
  const emptyRes = insertTemplatePackIntoProject(
    baseProject,
    ['tpl_ornate_left_paren', 'tpl_sym_rial'],
    'empty',
  );
  assert.equal(emptyRes.insertedGlyphIds.length, 2);
  const emptyRial = emptyRes.project.glyphs.find((g) => g.productionName === 'rialSign')!;
  assert.equal(emptyRial.status, 'empty');
  assert.equal(emptyRial.asset, null);

  // Starter vector mode compiles Unicode code points (﴿ ﴾ ﷲ ﷼) cleanly into OTF cmap
  const vecRes = insertTemplatePackIntoProject(
    baseProject,
    ['tpl_ornate_left_paren', 'tpl_ornate_right_paren', 'tpl_lig_allah', 'tpl_sym_rial', 'tpl_dlig_mohammed'],
    'starter_vector',
  );
  const compiled = compileLocalFont(vecRes.project, { format: 'otf' });
  const font = opentype.parse(compiled.bytes.buffer.slice(0));

  for (const ch of ['﴿', '﴾', 'ﷲ', '﷼']) {
    const g = font.charToGlyph(ch);
    assert.ok(g && g.index > 0, `Expected compiled OTF cmap to map "${ch}" (U+${ch.codePointAt(0)!.toString(16).toUpperCase()})`);
  }
  assert.ok(
    vecRes.project.shapingConfig.customLigatures?.some(
      (r) => r.featureTag === 'dlig' && r.replacementGlyphName === 'mohammed.dlig',
    ),
  );
});
