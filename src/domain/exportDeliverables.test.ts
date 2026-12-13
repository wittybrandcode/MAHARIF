import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProjectExportOverview,
  buildProjectSlug,
  formatCompiledByteSize,
  getFontFormatDeliverables,
} from './exportDeliverables';
import { createStarterProject } from './projectFactory';
import { validateProject } from './validation';

test('buildProjectSlug and getFontFormatDeliverables produce consistent OTF/TTF/WOFF/WOFF2 filenames', () => {
  const project = createStarterProject();
  project.metadata.familyName = 'Qalam Naskh';
  project.metadata.styleName = 'Semi Bold';

  assert.equal(buildProjectSlug(project), 'qalam-naskh-semi-bold');
  const deliverables = getFontFormatDeliverables(project);
  assert.deepEqual(
    deliverables.map((d) => [d.format, d.filename]),
    [
      ['otf', 'qalam-naskh-semi-bold-local.otf'],
      ['ttf', 'qalam-naskh-semi-bold-local.ttf'],
      ['woff', 'qalam-naskh-semi-bold-local.woff'],
      ['woff2', 'qalam-naskh-semi-bold-local.woff2'],
    ],
  );
});

test('buildProjectExportOverview computes outlined glyph readiness, zip/mft filenames, and validation counts', () => {
  const project = createStarterProject();
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  alef.asset = {
    id: 'asset_export_ov',
    originalFilename: 'alef.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
    normalizedPathData: ['M 200 0 L 320 0 L 320 700 L 200 700 Z'],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 200, minY: 0, maxX: 320, maxY: 700, width: 120, height: 700 },
    warnings: [],
  };
  alef.status = 'ready';

  const issues = validateProject(project, 'en');
  const overview = buildProjectExportOverview(project, issues);

  assert.equal(overview.outlinedCount, 1);
  assert.equal(overview.totalCount, project.glyphs.length);
  assert.equal(overview.hasOutlinedGlyphs, true);
  assert.ok(overview.webfontKitFilename.endsWith('-webfont-kit.zip'));
  assert.ok(overview.mftFilename.endsWith('.mft'));
  assert.equal(overview.formats.length, 4);
  assert.ok(overview.blockingErrors >= 1);
});

test('formatCompiledByteSize formats B, KB, and MB cleanly', () => {
  assert.equal(formatCompiledByteSize(512), '512 B');
  assert.equal(formatCompiledByteSize(2960), '2.9 KB');
  assert.equal(formatCompiledByteSize(2_621_440), '2.50 MB');
  assert.equal(formatCompiledByteSize(-5), '0 B');
});
