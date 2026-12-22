import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import {
  COMMERCIAL_WATERFALL_PT_SIZES,
  buildCommercialSpecimenFilename,
  buildCommercialSpecimenHtml,
  bytesToBase64,
} from '../commercialSpecimenBuilder';
import { compileLocalFont } from '../localFontCompiler';
import { createSampleDemoFontProject } from '../starterSampleProject';
import {
  DEFAULT_GASP_RANGES,
  GASP_DOGRAY,
  GASP_GRIDFIT,
  GASP_SYMMETRIC_GRIDFIT,
  GASP_SYMMETRIC_SMOOTHING,
  buildGaspTable,
  computeCffHintMetrics,
  inspectGaspTableBinary,
  parseSfntContainer,
  verifySfntChecksums,
} from '../sfntTableWriters';
import { buildWebfontKit } from '../webfontKit';
import {
  LocalOnlySyncAdapter,
  getProjectSyncAdapter,
  resolveProjectSyncConflict,
  setProjectSyncAdapter,
  type ProjectSyncAdapter,
} from '../../persistence/projectRepository';

test('buildGaspTable & inspectGaspTableBinary emit valid OpenType gasp v1 ClearType symmetric smoothing ranges', () => {
  const bytes = buildGaspTable();
  assert.equal(bytes.byteLength, 4 + DEFAULT_GASP_RANGES.length * 4);

  const inspected = inspectGaspTableBinary(bytes);
  assert.equal(inspected.version, 1);
  assert.equal(inspected.numRanges, 2);
  assert.equal(inspected.hasSymmetricSmoothing, true);
  assert.deepEqual(inspected.ranges[0], {
    rangeMaxPPEM: 8,
    rangeGaspBehavior: GASP_DOGRAY | GASP_SYMMETRIC_SMOOTHING,
  });
  assert.deepEqual(inspected.ranges[1], {
    rangeMaxPPEM: 0xffff,
    rangeGaspBehavior:
      GASP_GRIDFIT | GASP_DOGRAY | GASP_SYMMETRIC_GRIDFIT | GASP_SYMMETRIC_SMOOTHING,
  });

  // Custom ranges automatically sort, deduplicate, and append sentinel 0xFFFF
  const customBytes = buildGaspTable([
    { rangeMaxPPEM: 16, rangeGaspBehavior: GASP_DOGRAY },
    { rangeMaxPPEM: 10, rangeGaspBehavior: GASP_DOGRAY | GASP_SYMMETRIC_SMOOTHING },
  ]);
  const customInspected = inspectGaspTableBinary(customBytes);
  assert.equal(customInspected.ranges.length, 3);
  assert.equal(customInspected.ranges[0].rangeMaxPPEM, 10);
  assert.equal(customInspected.ranges[1].rangeMaxPPEM, 16);
  assert.equal(customInspected.ranges[2].rangeMaxPPEM, 0xffff);
});

test('compileLocalFont embeds verified gasp table in .ttf and .otf when enableScreenHinting is true and omits when false', () => {
  const project = createSampleDemoFontProject();

  const ttfHinted = compileLocalFont(project, {
    format: 'ttf',
    enableScreenHinting: true,
  });
  assert.ok(ttfHinted.tables.includes('gasp'), 'TTF should include gasp table');
  assert.equal(verifySfntChecksums(ttfHinted.bytes).valid, true);
  const parsedTtf = parseSfntContainer(ttfHinted.bytes);
  const gaspSlice = parsedTtf.tables.get('gasp');
  assert.ok(gaspSlice, 'gasp slice must exist inside compiled TTF');
  assert.equal(inspectGaspTableBinary(gaspSlice).version, 1);

  const otfHinted = compileLocalFont(project, {
    format: 'otf',
    enableScreenHinting: true,
  });
  assert.ok(otfHinted.tables.includes('gasp'), 'OTF should include gasp table');
  assert.equal(verifySfntChecksums(otfHinted.bytes).valid, true);

  const ttfUnhinted = compileLocalFont(project, {
    format: 'ttf',
    enableScreenHinting: false,
  });
  assert.equal(ttfUnhinted.tables.includes('gasp'), false, 'TTF omits gasp when disabled');
  assert.equal(verifySfntChecksums(ttfUnhinted.bytes).valid, true);
});

test('computeCffHintMetrics derives monotonic BlueValues alignment zones and stem widths', () => {
  const project = createSampleDemoFontProject();
  const hints = computeCffHintMetrics(project);

  assert.equal(hints.blueValues.length % 2, 0);
  assert.ok(hints.blueValues.length >= 2, 'At least baseline alignment zone must exist');
  for (let i = 1; i < hints.blueValues.length; i += 1) {
    assert.ok(
      hints.blueValues[i] > hints.blueValues[i - 1],
      `BlueValues must be strictly ascending: ${hints.blueValues.join(', ')}`,
    );
  }
  assert.ok(hints.stdHW > 0 && Number.isFinite(hints.stdHW));
  assert.ok(hints.stdVW > 0 && Number.isFinite(hints.stdVW));
});

test('buildCommercialSpecimenHtml outputs print-ready A4 specimen with 8pt-96pt waterfall, OT showcase, Glyph Map, and XSS escaping', () => {
  const project = createSampleDemoFontProject();
  project.metadata.foundry = 'Test Foundry <script>alert(1)</script>';
  project.metadata.vendorId = 'MHRF';

  const html = buildCommercialSpecimenHtml(project, {
    locale: 'ar',
    embeddedWoff2Base64: bytesToBase64(new Uint8Array([0x77, 0x4f, 0x46, 0x32])),
  });

  assert.match(html, /<!DOCTYPE html>/i);
  assert.ok(html.includes('@media print'));
  assert.ok(html.includes('@page'));
  assert.ok(html.includes('data:font/woff2;base64,'));
  assert.ok(html.includes('window.print()'));
  // Every point size in the commercial waterfall
  for (const pt of COMMERCIAL_WATERFALL_PT_SIZES) {
    assert.ok(html.includes(`${pt}pt`), `Waterfall missing ${pt}pt`);
  }
  // OpenType feature showcase tags
  for (const tag of ['calt', 'rlig', 'liga', 'dlig', 'kern', 'ss01', 'ss05']) {
    assert.ok(html.includes(tag), `Feature showcase missing ${tag}`);
  }
  // Complete Glyph Map SVGs & production names
  assert.ok(html.includes('glyph-map-grid'));
  assert.ok(html.includes('<svg class="glyph-svg"'));
  assert.ok(html.includes('gasp v1 ClearType'));
  // XSS metadata escaped cleanly
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

  const filename = buildCommercialSpecimenFilename(project);
  assert.ok(filename.endsWith('-commercial-specimen.html'));
});

test('buildWebfontKit bundles print-specimen.html alongside fonts and interactive specimen', () => {
  const project = createSampleDemoFontProject();
  const kit = buildWebfontKit(project, { enableScreenHinting: true });
  assert.ok(kit.files.includes('print-specimen.html'));
  assert.ok(kit.ttfResult.tables.includes('gasp'));

  const unzipped = unzipSync(kit.zipBytes);
  const printHtml = strFromU8(unzipped['print-specimen.html']);
  assert.ok(printHtml.includes('@media print'));
  assert.ok(printHtml.includes('96pt'));
});

test('ProjectSyncAdapter defaults to LocalOnlySyncAdapter and resolves updatedAt conflicts with local safety backup', async () => {
  const adapter = getProjectSyncAdapter();
  assert.equal(adapter.mode, 'local_only');
  assert.equal(adapter.getStatus().connected, false);

  const project = createSampleDemoFontProject();
  const pushRes = await adapter.pushProject(project);
  assert.equal(pushRes.synced, false);
  assert.deepEqual(await adapter.pullProjects(), []);

  // Conflict resolution: remote newer -> accept_remote + must request local backup
  const localOlder = { ...project, updatedAt: '2026-12-20T10:00:00.000Z' };
  const remoteNewer = { ...project, updatedAt: '2026-12-21T12:00:00.000Z' };
  const remoteWins = resolveProjectSyncConflict(localOlder, remoteNewer);
  assert.equal(remoteWins.winner, 'accept_remote');
  assert.equal(remoteWins.shouldCreateLocalBackup, true);
  assert.equal(remoteWins.resolvedProject.updatedAt, remoteNewer.updatedAt);

  // Conflict resolution: local newer -> keep_local, no backup needed
  const localNewer = { ...project, updatedAt: '2026-12-22T08:00:00.000Z' };
  const localWins = resolveProjectSyncConflict(localNewer, remoteNewer);
  assert.equal(localWins.winner, 'keep_local');
  assert.equal(localWins.shouldCreateLocalBackup, false);

  // Conflict resolution: equal timestamps -> identical
  const identical = resolveProjectSyncConflict(remoteNewer, { ...remoteNewer });
  assert.equal(identical.winner, 'identical');
  assert.equal(identical.shouldCreateLocalBackup, false);

  // Swappable adapter registry resets cleanly to LocalOnlySyncAdapter
  const customStub: ProjectSyncAdapter = {
    mode: 'cloud',
    getStatus: () => ({
      mode: 'cloud',
      connected: true,
      lastSyncedAt: null,
      accountLabel: 'studio@example.com',
    }),
    pushProject: async () => ({ synced: true, syncedAt: '2026-12-21T12:00:00.000Z' }),
    pullProjects: async () => [],
    deleteRemoteProject: async () => {},
    resolveConflict: resolveProjectSyncConflict,
  };
  setProjectSyncAdapter(customStub);
  assert.equal(getProjectSyncAdapter().mode, 'cloud');
  setProjectSyncAdapter(null);
  assert.ok(getProjectSyncAdapter() instanceof LocalOnlySyncAdapter);
});
