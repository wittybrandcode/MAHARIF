import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { shapeTextWithLocalHarfBuzz } from '../services/localHarfBuzzShaper';
import { compileLocalFont, type LocalFontFormat } from './localFontCompiler';
import { createStarterProject } from './projectFactory';
import { rasterizeOpenTypeCommands } from './rasterOverlapProof';
import { buildGlyphImportPatch, inspectAndNormalizeSvg } from './svgImporter';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

const FORMATS: LocalFontFormat[] = ['otf', 'ttf', 'woff'];

test('Raster Overlap Proof: opposing-winding overlapping strokes rasterize with 100% filled intersection (opacity > 0) across OTF, TTF, and WOFF', async () => {
  for (const removeOverlapsOnExport of [true, false]) {
    const project = createStarterProject();
    const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
    // Vertical CCW bar [60..280, 0..420] overlapping CW horizontal bar [180..460, 120..280]
    const strokeA_CCW = 'M 60 0 L 280 0 L 280 420 L 60 420 Z';
    const strokeB_CW = 'M 180 120 L 180 280 L 460 280 L 460 120 Z';

    beh.asset = {
      id: `asset_raster_overlap_${String(removeOverlapsOnExport)}`,
      originalFilename: 'beh-overlap.svg',
      importedAt: new Date().toISOString(),
      rawSvg: '<svg viewBox="0 0 1000 1000"></svg>',
      normalizedPathData: [strokeA_CCW, strokeB_CW],
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: { minX: 60, minY: 0, maxX: 460, maxY: 420, width: 400, height: 420 },
      warnings: [],
    };
    beh.metrics = {
      ...beh.metrics,
      advanceWidth: 520,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    };
    beh.status = 'ready';

    for (const format of FORMATS) {
      const compiled = compileLocalFont(project, { format, removeOverlapsOnExport });
      const parsed = opentype.parse(compiled.arrayBuffer);
      const glyph = parsed.glyphs.get(parsed.charToGlyphIndex(beh.baseChar!));
      const raster = rasterizeOpenTypeCommands(glyph.path.commands, {
        width: 140,
        height: 140,
        padding: 20,
        supersample: 4,
      });

      // Intersection core [195..265, 135..265] MUST have zero white voids (100% solid 255 opacity)
      const intersectionStats = raster.sampleBoxOpacityStats({
        minX: 195,
        minY: 135,
        maxX: 265,
        maxY: 265,
      });
      assert.equal(
        intersectionStats.minOpacity,
        255,
        `${format.toUpperCase()} (removeOverlaps=${removeOverlapsOnExport}) intersection must have non-zero full opacity (255), got min=${intersectionStats.minOpacity}`,
      );

      // Verify untouched wings & hollow exterior background
      assert.equal(raster.opacityAtFontPoint(140, 360), 255, 'Upper vertical wing must be solid');
      assert.equal(raster.opacityAtFontPoint(390, 200), 255, 'Right horizontal wing must be solid');
      assert.equal(raster.opacityAtFontPoint(390, 360), 0, 'Empty exterior quadrant must remain transparent');

      // Cross-verify compiled binary loads and shapes in HarfBuzz WASM
      const hbRun = await shapeTextWithLocalHarfBuzz(compiled.bytes, beh.baseChar!);
      assert.ok(hbRun.glyphs.length >= 1 && hbRun.glyphs[0].glyphId > 0);
    }
  }
});

test('Raster Overlap Proof: auto-converted evenodd {5/2} pentagram & expanded stroke SVG compile cleanly across OTF, TTF, and WOFF', () => {
  const project = createStarterProject();
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;

  // 1. Self-intersecting {5/2} evenodd star -> center pentagon must be hollow (opacity 0), 5 arms solid (255)
  const evenOddStarSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
    <path fill-rule="evenodd" d="M 500 120 L 235 840 L 885 395 L 115 395 L 765 840 Z" />
  </svg>`;
  const starAnalysis = inspectAndNormalizeSvg(evenOddStarSvg, alef, project.metrics, {
    autoFitToMetrics: false,
    preserveExistingMetrics: false,
  });
  assert.equal(starAnalysis.ok, true);
  assert.equal(starAnalysis.evenOddConverted, true);
  const starIdx = project.glyphs.findIndex((g) => g.id === alef.id);
  project.glyphs[starIdx] = {
    ...alef,
    ...buildGlyphImportPatch(starAnalysis, 'star.svg', alef, project.metrics, false),
    metrics: { ...alef.metrics, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
    status: 'ready',
  };

  // 2. Stroked L-elbow + crossing horizontal <line> expanded via P4 Expand Stroke
  const strokedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
    <path d="M 200 200 L 200 700 L 650 700" fill="none" stroke="#000" stroke-width="80" stroke-linecap="round" stroke-linejoin="round" />
    <line x1="100" y1="450" x2="550" y2="450" stroke="#000" stroke-width="80" stroke-linecap="square" />
  </svg>`;
  const strokeAnalysis = inspectAndNormalizeSvg(strokedSvg, teh, project.metrics, {
    autoFitToMetrics: false,
    preserveExistingMetrics: false,
  });
  assert.equal(strokeAnalysis.ok, true);
  assert.equal(strokeAnalysis.strokesExpanded, true);
  assert.equal(strokeAnalysis.openContourCount, 0);
  const tehIdx = project.glyphs.findIndex((g) => g.id === teh.id);
  project.glyphs[tehIdx] = {
    ...teh,
    ...buildGlyphImportPatch(strokeAnalysis, 'stroke-cross.svg', teh, project.metrics, false),
    metrics: { ...teh.metrics, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
    status: 'ready',
  };

  for (const format of FORMATS) {
    const compiled = compileLocalFont(project, { format, removeOverlapsOnExport: true });
    const parsed = opentype.parse(compiled.arrayBuffer);

    // Check Pentagram raster
    const starGlyph = parsed.glyphs.get(parsed.charToGlyphIndex(alef.baseChar!));
    const starRaster = rasterizeOpenTypeCommands(starGlyph.path.commands, {
      width: 140,
      height: 140,
      padding: 20,
      supersample: 4,
    });
    // Y-flipped SVG (120..840 inside viewBox 1000 -> fontY 160..880, center=(500,520))
    assert.equal(
      starRaster.opacityAtFontPoint(500, 520),
      0,
      `${format.toUpperCase()} evenodd pentagram center must remain hollow (0)`,
    );
    assert.equal(
      starRaster.opacityAtFontPoint(500, 810),
      255,
      `${format.toUpperCase()} evenodd pentagram top arm must be solid (255)`,
    );

    // Check Expanded Stroke crossing raster (crossing at x=200, fontY=550; bottom elbow corner fontX=200, fontY=300)
    const strokeGlyph = parsed.glyphs.get(parsed.charToGlyphIndex(teh.baseChar!));
    const strokeRaster = rasterizeOpenTypeCommands(strokeGlyph.path.commands, {
      width: 140,
      height: 140,
      padding: 20,
      supersample: 4,
    });
    const strokeCrossStats = strokeRaster.sampleBoxOpacityStats({
      minX: 185,
      minY: 535,
      maxX: 215,
      maxY: 565,
    });
    assert.equal(
      strokeCrossStats.minOpacity,
      255,
      `${format.toUpperCase()} expanded-stroke intersection must be solid 255`,
    );
    assert.equal(
      strokeRaster.opacityAtFontPoint(450, 300),
      255,
      `${format.toUpperCase()} horizontal stroke leg must be solid 255`,
    );
  }
});
