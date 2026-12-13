import test from 'node:test';
import assert from 'node:assert/strict';
import { getCoveragePresetConfig } from './arabicInventory';
import { createFontProject, duplicateFontProject } from './projectFactory';
import {
  buildArchiveFilename,
  migrateProjectPayload,
  parseProjectArchive,
  serializeProjectArchive,
} from './serialization';
import { decodeMftPackage, encodeMftPackage } from './mftPackage';
import { MemoryProjectRepository } from '../persistence/projectRepository';

test('project creation validates UPM 1000 and 2048 metric scaling and archive round-trip', () => {
  const proj1000 = createFontProject({
    familyName: 'Qalam Naskh',
    styleName: 'Regular',
    designer: 'Amina Haddad',
    foundry: 'Dar Al-Harf',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const proj2048 = createFontProject({
    familyName: 'Qalam Display',
    styleName: 'Bold',
    designer: 'Amina Haddad',
    foundry: 'Dar Al-Harf',
    version: '1.200',
    unitsPerEm: 2048,
    coverage: getCoveragePresetConfig('arabic_extended'),
  });

  assert.equal(proj1000.metrics.unitsPerEm, 1000);
  assert.equal(proj1000.metrics.ascender, 820);
  assert.equal(proj2048.metrics.unitsPerEm, 2048);
  assert.ok(proj2048.metrics.ascender > 1600, 'UPM 2048 ascender should scale proportionally');

  const json = serializeProjectArchive(proj2048);
  const restored = parseProjectArchive(json);
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.project.metadata.familyName, 'Qalam Display');
    assert.equal(restored.project.metrics.unitsPerEm, 2048);
    assert.equal(restored.project.glyphs.length, proj2048.glyphs.length);
  }

  assert.equal(buildArchiveFilename(proj2048), 'qalam-display-bold.afstudio.json');
});

test('parseProjectArchive rejects malformed JSON, unrecognized formats, and unsupported schema versions', () => {
  const badJson = parseProjectArchive('{ not json');
  assert.equal(badJson.ok, false);

  const wrongFormat = parseProjectArchive(JSON.stringify({ format: 'other-app', project: {} }));
  assert.equal(wrongFormat.ok, false);

  assert.throws(() => migrateProjectPayload({ schemaVersion: 999 }), /Unsupported project schema version/);
});

test('duplication and repository persistence preserve projects independently', async () => {
  const repo = new MemoryProjectRepository();
  const original = createFontProject({
    familyName: 'Mirza Sans',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const copy = duplicateFontProject(original, 'Mirza Sans Medium');
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.metadata.familyName, 'Mirza Sans Medium');

  await repo.saveProject(original);
  await repo.saveProject(copy);

  const loaded = await repo.loadAll();
  assert.equal(loaded.projects.length, 2);

  await repo.deleteProject(original.id);
  const afterDelete = await repo.loadAll();
  assert.equal(afterDelete.projects.length, 1);
  assert.equal(afterDelete.projects[0]?.id, copy.id);
});

test('migrateProjectPayload and .mft packaging preserve customLigatures, contextualRules, and stylisticSetLabels', () => {
  const base = createFontProject({
    familyName: 'Diwani Rules',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  // Simulate legacy v1 shapingConfig lacking V6-P3 fields
  const v1Raw = structuredClone(base) as unknown as Record<string, unknown>;
  v1Raw.schemaVersion = 1;
  const legacySc = { ...(base.shapingConfig as unknown as Record<string, unknown>) };
  delete legacySc.enableContextualAlternates;
  delete legacySc.enableDiscretionaryLigatures;
  delete legacySc.customLigatures;
  delete legacySc.contextualRules;
  delete legacySc.stylisticSetLabels;
  v1Raw.shapingConfig = legacySc;

  const { migrated: rawMigrated, migratedFromVersion } = migrateProjectPayload(v1Raw);
  assert.equal(migratedFromVersion, 1);
  const migrated = rawMigrated as typeof base;
  assert.equal(migrated.shapingConfig.enableContextualAlternates, true);
  assert.equal(migrated.shapingConfig.enableDiscretionaryLigatures, true);
  assert.deepEqual(migrated.shapingConfig.customLigatures, []);
  assert.deepEqual(migrated.shapingConfig.contextualRules, []);
  assert.deepEqual(migrated.shapingConfig.stylisticSetLabels, {});

  // Add V6-P3 rules and verify .mft round-trip
  migrated.shapingConfig.customLigatures = [
    {
      id: 'lig_allah',
      featureTag: 'dlig',
      components: ['lam.init', 'lam.medi', 'heh.fina'],
      replacementGlyphName: 'allah',
      enabled: true,
      label: 'Lafz al-Jalalah',
    },
  ];
  migrated.shapingConfig.contextualRules = [
    {
      id: 'ctx_ss01_beh',
      featureTag: 'ss01',
      backtrack: [],
      targetGlyphName: 'beh.init',
      lookahead: ['hah.medi'],
      replacementGlyphName: 'beh.init.ss01',
      enabled: true,
    },
  ];
  migrated.shapingConfig.stylisticSetLabels = { ss01: 'Classic Swash' };

  const mft = encodeMftPackage(migrated);
  const decoded = decodeMftPackage(mft.bytes);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.project.shapingConfig.customLigatures?.length, 1);
    assert.equal(
      decoded.project.shapingConfig.customLigatures?.[0]?.replacementGlyphName,
      'allah',
    );
    assert.equal(decoded.project.shapingConfig.contextualRules?.length, 1);
    assert.equal(decoded.project.shapingConfig.stylisticSetLabels?.ss01, 'Classic Swash');
  }
});
