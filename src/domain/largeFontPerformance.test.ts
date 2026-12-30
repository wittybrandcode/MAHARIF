import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createSampleDemoFontProject } from './starterSample/starterProjectBuilder';
import { buildGlyphLookupMap } from './glyphComponents/componentGraphQueries';
import { resolveGlyphComposite } from './glyphComponents/componentCompositeSolver';
import { prepareTransientProjectForExportAsync } from './exportPathCleaner';
import { compileAllLocalFormats } from './webfontKit';
import { compileLocalFontAsync } from './localFontCompiler';
import type { FontProject, GlyphDefinition } from './types';

function readAsciiTag(bytes: Uint8Array, offset = 0): string {
  return String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  );
}

/**
 * Synthesizes a realistic 180+ outlined-glyph Arabic font project with multi-contour
 * outlines, anchors, and kerning pairs to validate Chapter 4.3 performance budgets.
 */
function buildLarge180GlyphProject(): FontProject {
  const base = createSampleDemoFontProject();
  const targetOutlinedCount = 185;

  const syntheticPaths = (seed: number): string[] => {
    const w = 360 + (seed % 5) * 45;
    const h = 440 + (seed % 4) * 55;
    const x0 = 60 + (seed % 3) * 15;
    const y0 = 140;
    const outer = `M ${x0} ${y0} L ${x0 + w} ${y0} L ${x0 + w} ${y0 + h} L ${x0} ${y0 + h} Z`;
    const inner = `M ${x0 + 70} ${y0 + 80} L ${x0 + 70} ${y0 + h - 80} L ${x0 + w - 70} ${y0 + h - 80} L ${x0 + w - 70} ${y0 + 80} Z`;
    return [outer, inner];
  };

  let outlinedSoFar = 0;
  const enrichedGlyphs: GlyphDefinition[] = base.glyphs.map((glyph, idx) => {
    if (glyph.asset && glyph.asset.normalizedPathData.length > 0) {
      outlinedSoFar += 1;
      return glyph;
    }
    if (glyph.unicode === 'U+0020' || glyph.productionName === 'space') {
      return glyph;
    }
    if (outlinedSoFar >= targetOutlinedCount) {
      return glyph;
    }
    outlinedSoFar += 1;
    const paths = syntheticPaths(idx);
    return {
      ...glyph,
      status: 'ready',
      asset: {
        id: `asset_perf_${idx}`,
        originalFilename: `${glyph.productionName}.svg`,
        importedAt: '2026-01-01T00:00:00Z',
        rawSvg: '',
        normalizedPathData: paths,
        fillRule: 'nonzero',
        viewBox: { x: 0, y: 0, width: 650, height: 750 },
        boundsInFontUnits: {
          minX: 60,
          minY: 140,
          maxX: 560,
          maxY: 720,
          width: 500,
          height: 580,
        },
        warnings: [],
      },
      metrics: {
        ...glyph.metrics,
        advanceWidth: 640,
        leftSideBearing: 60,
        rightSideBearing: 60,
      },
    };
  });

  // Top up with custom stylistic alternates if the starter catalog had fewer than 185 non-space slots
  let altIdx = 1;
  while (outlinedSoFar < targetOutlinedCount) {
    const id = `perf_alt_${altIdx}`;
    const paths = syntheticPaths(altIdx + 50);
    enrichedGlyphs.push({
      id,
      productionName: `uni0628.ss${String((altIdx % 20) + 1).padStart(2, '0')}_${altIdx}`,
      category: 'alternates',
      baseChar: 'ب',
      referenceDisplay: 'ب',
      unicode: null,
      baseUnicode: 'U+0628',
      arabicName: `بديل أداء ${altIdx}`,
      transliteration: `Perf Alt ${altIdx}`,
      joiningType: 'dual',
      form: 'isolated',
      openTypeFeature: 'salt',
      required: false,
      status: 'ready',
      asset: {
        id: `asset_${id}`,
        originalFilename: `${id}.svg`,
        importedAt: '2026-01-01T00:00:00Z',
        rawSvg: '',
        normalizedPathData: paths,
        fillRule: 'nonzero',
        viewBox: { x: 0, y: 0, width: 650, height: 750 },
        boundsInFontUnits: {
          minX: 60,
          minY: 140,
          maxX: 560,
          maxY: 720,
          width: 500,
          height: 580,
        },
        warnings: [],
      },
      components: [],
      metrics: {
        advanceWidth: 640,
        leftSideBearing: 60,
        rightSideBearing: 60,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        lockAspectRatio: true,
      },
      anchors: [
        { id: `anc_top_${altIdx}`, name: 'top', anchorClass: 'top', x: 310, y: 760 },
      ],
      guides: [],
      validationIssues: [],
      notes: '',
      updatedAt: '2026-01-01T00:00:00Z',
    });
    outlinedSoFar += 1;
    altIdx += 1;
  }

  return {
    ...base,
    id: 'perf_project_185',
    glyphs: enrichedGlyphs,
  };
}

test('180+ outlined glyph project: lookup & composite resolution stays responsive', () => {
  const project = buildLarge180GlyphProject();
  const outlinedCount = project.glyphs.filter((g) => Boolean(g.asset?.normalizedPathData.length)).length;
  assert.ok(outlinedCount >= 180, `Expected >= 180 outlined glyphs, got ${outlinedCount}`);

  const t0 = performance.now();
  const lookup = buildGlyphLookupMap(project.glyphs);
  let resolvedPathsTotal = 0;
  for (const glyph of project.glyphs) {
    const resolved = resolveGlyphComposite(glyph, lookup);
    resolvedPathsTotal += resolved.allFontUnitPaths.length;
  }
  const elapsedMs = performance.now() - t0;

  assert.ok(resolvedPathsTotal >= 180);
  assert.ok(elapsedMs < 500, `Composite lookup across ${project.glyphs.length} glyphs took ${elapsedMs.toFixed(1)}ms`);
});

test('180+ outlined glyph project: async export prep honors early cancellation mid-stream', async () => {
  const project = buildLarge180GlyphProject();
  let yields = 0;
  let cancelledFlag = false;

  const result = await prepareTransientProjectForExportAsync(project, true, {
    chunkSize: 10,
    shouldCancel: () => cancelledFlag,
    yieldTurn: async () => {
      yields += 1;
      if (yields >= 2) {
        cancelledFlag = true;
      }
    },
  });

  assert.equal(result.cancelled, true);
  assert.ok(result.cleanedCount <= 25, `Should stop promptly after cancellation, cleaned=${result.cleanedCount}`);
});

test('180+ outlined glyph project: fast OTF/TTF/WOFF matrix + WOFF2 compile produces valid binaries', async () => {
  const project = buildLarge180GlyphProject();

  const t0 = performance.now();
  const matrix = compileAllLocalFormats(project, {
    includeGdef: true,
    includeGpos: true,
    includeLegacyKern: true,
    removeOverlapsOnExport: false,
    enableScreenHinting: true,
  });
  const matrixMs = performance.now() - t0;

  assert.equal(readAsciiTag(matrix.otf.bytes), 'OTTO');
  assert.equal(matrix.ttf.bytes[0], 0x00);
  assert.equal(matrix.ttf.bytes[1], 0x01);
  assert.equal(matrix.ttf.bytes[2], 0x00);
  assert.equal(matrix.ttf.bytes[3], 0x00);
  assert.equal(readAsciiTag(matrix.woff.bytes), 'wOFF');
  assert.ok(matrix.ttf.outlinedCount >= 180, `Expected >= 180 outlined glyphs in TTF, got ${matrix.ttf.outlinedCount}`);
  assert.ok(matrix.otf.outlinedCount >= 180, `Expected >= 180 outlined glyphs in OTF, got ${matrix.otf.outlinedCount}`);
  assert.equal(matrix.woff.outlinedCount, matrix.ttf.outlinedCount);
  assert.ok(matrixMs < 15000, `Matrix compile for 180+ glyphs exceeded budget: ${matrixMs.toFixed(1)}ms`);

  const woff2 = await compileLocalFontAsync(project, {
    format: 'woff2',
    includeGdef: true,
    includeGpos: true,
    includeLegacyKern: true,
    removeOverlapsOnExport: false,
    enableScreenHinting: true,
  });
  assert.equal(readAsciiTag(woff2.bytes), 'wOF2');
  assert.ok(woff2.outlinedCount >= 180);
});
