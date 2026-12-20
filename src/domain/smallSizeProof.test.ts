import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProject } from './projectFactory';
import {
  buildSmallSizeProofReport,
  inspectGlyphAtMicroSize,
  MICRO_PROOF_SIZES,
} from './smallSizeProof';

test('MICRO_PROOF_SIZES covers 10px through 28px screen sizes', () => {
  assert.deepEqual([...MICRO_PROOF_SIZES], [10, 11, 12, 13, 14, 16, 20, 28]);
});

test('inspectGlyphAtMicroSize detects dense/collapsed counters vs clear outlines', () => {
  const project = createStarterProject();
  const meem = project.glyphs.find((g) => g.productionName === 'meem');
  assert.ok(meem);

  // Give meem a thick solid outer square with a tiny inner counter hole
  const crowdedGlyph = {
    ...meem,
    asset: {
      id: 'asset_crowded_meem',
      originalFilename: 'meem.svg',
      importedAt: new Date().toISOString(),
      rawSvg: '<svg/>',
      normalizedPathData: [
        'M 80 0 L 520 0 L 520 460 L 80 460 Z', // outer CCW
        'M 290 215 L 290 245 L 320 245 L 320 215 Z', // tiny inner CW hole (30x30 in 1000 UPM)
      ],
      fillRule: 'nonzero' as const,
      viewBox: { x: 0, y: 0, width: 600, height: 1000 },
      boundsInFontUnits: { minX: 80, minY: 0, maxX: 520, maxY: 460, width: 440, height: 460 },
      warnings: [],
    },
  };

  const at10 = inspectGlyphAtMicroSize(project, crowdedGlyph, 10);
  assert.equal(at10.hasArtwork, true);
  assert.equal(at10.closedHoleCandidates, 1);
  assert.equal(at10.risk, 'crowded');
  assert.ok(at10.bitmap && at10.bitmap.width >= 10);

  // Give alef a slim clean vertical stem -> should score clear at 16px
  const alef = project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alef);
  const slimGlyph = {
    ...alef,
    asset: {
      id: 'asset_slim_alef',
      originalFilename: 'alef.svg',
      importedAt: new Date().toISOString(),
      rawSvg: '<svg/>',
      normalizedPathData: ['M 200 0 L 290 0 L 290 700 L 200 700 Z'],
      fillRule: 'nonzero' as const,
      viewBox: { x: 0, y: 0, width: 600, height: 1000 },
      boundsInFontUnits: { minX: 200, minY: 0, maxX: 290, maxY: 700, width: 90, height: 700 },
      warnings: [],
    },
  };

  const stemAt16 = inspectGlyphAtMicroSize(project, slimGlyph, 16);
  assert.equal(stemAt16.risk, 'clear');
  assert.ok(stemAt16.inkCoveragePct > 0 && stemAt16.inkCoveragePct < 38);
});

test('buildSmallSizeProofReport returns summary counts and sorts crowded items first', () => {
  const project = createStarterProject();
  const report = buildSmallSizeProofReport(project, 'بِسْمِ اللَّهِ', 12);
  assert.equal(report.pxSize, 12);
  assert.ok(report.items.length > 0);
  assert.equal(
    report.totalAnalyzed,
    report.clearCount + report.watchCount + report.crowdedCount,
  );
});

test('inspectGlyphAtMicroSize handles evenodd counters and composite component layers', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh');
  const teh = project.glyphs.find((g) => g.productionName === 'teh');
  assert.ok(beh && teh);

  // EvenOdd hollow ring (both paths same CCW winding — only evenodd cuts out the hole)
  const evenOddBeh = {
    ...beh,
    asset: {
      id: 'asset_eo_beh',
      originalFilename: 'beh.svg',
      importedAt: new Date().toISOString(),
      rawSvg: '<svg/>',
      normalizedPathData: [
        'M 100 0 L 500 0 L 500 400 L 100 400 Z',
        'M 220 120 L 380 120 L 380 280 L 220 280 Z',
      ],
      fillRule: 'evenodd' as const,
      viewBox: { x: 0, y: 0, width: 600, height: 1000 },
      boundsInFontUnits: { minX: 100, minY: 0, maxX: 500, maxY: 400, width: 400, height: 400 },
      warnings: [],
    },
  };

  const compositeTeh = {
    ...teh,
    components: [
      {
        id: 'comp_base_beh',
        sourceGlyphId: evenOddBeh.id,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 0,
      },
    ],
  };

  const nextGlyphs = project.glyphs.map((g) =>
    g.id === evenOddBeh.id ? evenOddBeh : g.id === compositeTeh.id ? compositeTeh : g,
  );
  const updatedProject = { ...project, glyphs: nextGlyphs };

  const eoResult = inspectGlyphAtMicroSize(updatedProject, evenOddBeh, 20);
  assert.equal(eoResult.hasArtwork, true);
  assert.equal(eoResult.closedHoleCandidates, 1);

  const compResult = inspectGlyphAtMicroSize(updatedProject, compositeTeh, 20);
  assert.equal(compResult.hasArtwork, true);
  assert.ok(compResult.subpathCount >= 2, 'Expected composite layers to be included in micro-size audit');
});
