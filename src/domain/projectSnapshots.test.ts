import test from 'node:test';
import assert from 'node:assert/strict';
import { getCoveragePresetConfig } from './arabicInventory';
import { ARABIC_PROJECT_TEMPLATES, createMetricsForTemplate } from './fontUnits';
import { createFontProject, getProjectPreviewGlyphs } from './projectFactory';
import { resolveActiveGlyphForSession } from './projectSession';
import {
  buildRestoreProjectFromSnapshot,
  createProjectSnapshotRecord,
  pruneSnapshotsForProject,
  validateStoredSnapshot,
} from './projectSnapshots';
import { buildGlyphImportPatch, inspectAndNormalizeSvg } from './svgImporter';
import {
  LocalStorageFallbackRepository,
  MemoryProjectRepository,
} from '../persistence/projectRepository';

const SAMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 200 150 L 380 150 L 380 780 L 200 780 Z"/></svg>';

test('Arabic project metric templates configure distinct geometry for Naskh, Kufi, Display, and Custom', () => {
  assert.equal(ARABIC_PROJECT_TEMPLATES.length, 4);

  const kufi = createFontProject({
    familyName: 'Kufi Test',
    styleName: 'Regular',
    designer: '',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    templateId: 'kufi_geometric',
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  assert.equal(kufi.metrics.unitsPerEm, 1000);
  assert.equal(kufi.metrics.arabicBodyHeight, 620);
  assert.equal(kufi.metrics.defaultAdvanceWidth, 680);
  assert.equal(kufi.metrics.ascender, 800);
  assert.equal(kufi.metrics.descender, -220);

  const display = createFontProject({
    familyName: 'Display Test',
    styleName: 'Bold',
    designer: '',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 2048,
    templateId: 'display_modern',
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  assert.equal(display.metrics.unitsPerEm, 2048);
  assert.equal(display.metrics.arabicBodyHeight, 1180);
  assert.equal(display.metrics.ascender, 1680);

  const customMetrics = createMetricsForTemplate(
    'custom',
    {
      unitsPerEm: 2048,
      baseline: 0,
      ascender: 1750,
      descender: -500,
      arabicBodyHeight: 1200,
      topMarkZoneBottom: 1300,
      topMarkZoneTop: 1820,
      bottomMarkZoneTop: -120,
      bottomMarkZoneBottom: -540,
      capHeight: 1500,
      xHeight: 1040,
      defaultAdvanceWidth: 1300,
      defaultSideBearing: 110,
    },
    2048,
  );
  assert.equal(customMetrics.ascender, 1750);
  assert.equal(customMetrics.defaultAdvanceWidth, 1300);
});

test('getProjectPreviewGlyphs returns outlined non-mark Arabic glyphs up to maxCount', () => {
  const project = createFontProject({
    familyName: 'Strip Test',
    styleName: 'Regular',
    designer: '',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('arabic_extended'),
  });

  assert.equal(getProjectPreviewGlyphs(project, 6).length, 0);

  const targets = project.glyphs.filter((g) => g.form !== 'mark').slice(0, 7);
  project.glyphs = project.glyphs.map((glyph) => {
    if (!targets.some((t) => t.id === glyph.id)) return glyph;
    const analysis = inspectAndNormalizeSvg(SAMPLE_SVG, glyph, project.metrics, {
      autoFitToMetrics: true,
      preserveExistingMetrics: false,
    });
    return {
      ...glyph,
      ...buildGlyphImportPatch(analysis, `${glyph.productionName}.svg`, glyph, project.metrics, false),
    };
  });

  const strip = getProjectPreviewGlyphs(project, 6);
  assert.equal(strip.length, 6);
  assert.ok(strip.every((g) => g.asset !== null && g.asset.normalizedPathData.length > 0));
});

test('project snapshots record metadata, prune to maxPerProject, restore exact artwork, and clean up on project delete', async () => {
  const repo = new MemoryProjectRepository();
  const project = createFontProject({
    familyName: 'Snapshot Qalam',
    styleName: 'Regular',
    designer: 'MAHARIF',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  await repo.saveProject(project);

  // Import Alef outline before snapshot
  const alef = project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alef, 'alef slot should exist');
  const analysis = inspectAndNormalizeSvg(SAMPLE_SVG, alef, project.metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: false,
  });

  const withAlef = {
    ...project,
    glyphs: project.glyphs.map((g) =>
      g.id === alef.id
        ? { ...g, ...buildGlyphImportPatch(analysis, 'alef.svg', g, project.metrics, false) }
        : g,
    ),
    kerningPairs: [
      { id: 'kp_1', rightGlyph: 'alef', leftGlyph: 'beh', value: -45 },
    ],
  };

  const snap1 = createProjectSnapshotRecord(withAlef, 'Before clearing Alef', 'manual');
  assert.equal(snap1.outlinedCount, 1);
  assert.equal(snap1.kerningPairCount, 1);
  assert.ok(validateStoredSnapshot(snap1) !== null);
  const snapAlef = snap1.project.glyphs.find((g) => g.id === alef.id);
  assert.equal(snapAlef?.asset?.rawSvg, '', 'Snapshot should strip bulky rawSvg text');
  assert.ok(
    (snapAlef?.asset?.normalizedPathData.length ?? 0) > 0,
    'Snapshot must retain normalizedPathData vector outlines',
  );
  assert.ok(
    (withAlef.glyphs.find((g) => g.id === alef.id)?.asset?.rawSvg.length ?? 0) > 0,
    'Creating snapshot must not mutate original live project asset',
  );

  await repo.saveSnapshot(snap1, 10);

  // Save 11 more snapshots with staggered createdAt to verify pruning to 10 newest
  for (let i = 0; i < 11; i++) {
    const extra = createProjectSnapshotRecord(withAlef, `Step ${i + 1}`, 'manual');
    extra.createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, i + 1)).toISOString();
    await repo.saveSnapshot(extra, 10);
  }

  const prunedDirect = pruneSnapshotsForProject(
    [snap1, createProjectSnapshotRecord(withAlef, 'Later', 'manual')],
    1,
  );
  assert.equal(prunedDirect.length, 1);

  const listAfterPrune = await repo.listSnapshots(project.id);
  assert.equal(listAfterPrune.length, 10);

  // Restore snapshot back to project with empty Alef
  const restored = buildRestoreProjectFromSnapshot(snap1);
  const restoredAlef = restored.glyphs.find((g) => g.id === alef.id);
  assert.ok(restoredAlef?.asset !== null, 'Restored project should recover Alef SVG asset');
  assert.equal(restored.kerningPairs.length, 1);
  assert.equal(restored.id, project.id);

  // Deleting project removes all associated snapshots
  await repo.deleteProject(project.id);
  const remainingSnapshots = await repo.listSnapshots(project.id);
  assert.equal(remainingSnapshots.length, 0);
});

test('resolveActiveGlyphForSession restores lastActiveGlyphId and filters stale IDs', () => {
  const valid = new Set(['g_alef', 'g_beh', 'g_lam']);
  const resolved = resolveActiveGlyphForSession(
    {
      openTabGlyphIds: ['g_alef', 'g_deleted', 'g_beh'],
      lastActiveGlyphId: 'g_beh',
    },
    valid,
    'g_alef',
  );
  assert.deepEqual(resolved.openTabs, ['g_alef', 'g_beh']);
  assert.equal(resolved.activeGlyphId, 'g_beh');

  const fallback = resolveActiveGlyphForSession(
    {
      openTabGlyphIds: ['g_deleted'],
      lastActiveGlyphId: 'g_deleted',
    },
    valid,
    'g_alef',
  );
  assert.deepEqual(fallback.openTabs, ['g_alef']);
  assert.equal(fallback.activeGlyphId, 'g_alef');
});

test('LocalStorageFallbackRepository surfaces explicit QuotaExceededError and attempts snapshot eviction first', async () => {
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const backing = new Map<string, string>();
  let failOnKey: string | null = null;
  let alwaysFail = false;

  const mockStorage: Storage = {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    getItem(key: string) {
      return backing.get(key) ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      if (alwaysFail || (failOnKey === key && backing.has('maharif_project_snapshots_v1'))) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      backing.set(key, value);
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: mockStorage,
  });

  try {
    const repo = new LocalStorageFallbackRepository();
    const project = createFontProject({
      familyName: 'Quota Test',
      styleName: 'Regular',
      designer: 'MAHARIF',
      foundry: 'MAHARIF',
      version: '1.000',
      unitsPerEm: 1000,
      coverage: getCoveragePresetConfig('standard_arabic'),
    });

    const snap = createProjectSnapshotRecord(project, 'Initial', 'manual');
    await repo.saveSnapshot(snap, 10);
    assert.ok(backing.has('maharif_project_snapshots_v1'));

    // When snapshots are present and saving project hits QuotaExceededError, stale snapshots are evicted to rescue the project save
    failOnKey = 'arabic_font_studio_projects_v1';
    await repo.saveProject(project);
    assert.equal(backing.has('maharif_project_snapshots_v1'), false);
    assert.equal(backing.has('arabic_font_studio_projects_v1'), true);

    // When storage remains full, an explicit QuotaExceededError message is thrown instead of silent failure
    alwaysFail = true;
    await assert.rejects(
      () => repo.saveProject(project),
      (err: unknown) => err instanceof Error && err.message.includes('QuotaExceededError'),
    );
  } finally {
    if (prevDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
});
