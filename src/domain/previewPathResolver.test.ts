import test from 'node:test';
import assert from 'node:assert/strict';
import * as opentypeNamespace from 'opentype.js';
import { createDefaultFontMetrics } from './fontUnits';
import { inspectFontBinary } from './fontImport/inspectFontBinary';
import { analyzeGlyphWinding, parseSubpaths } from './pathGeometry';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from './previewPathResolver';
import { createStarterProject } from './projectFactory';
import { rasterizeOpenTypeCommands } from './rasterOverlapProof';
import { inspectAndNormalizeSvg } from './svgImporter';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function pathStringsToOpenTypeCommands(paths: string[]): opentypeNamespace.PathCommand[] {
  const cmds: opentypeNamespace.PathCommand[] = [];
  for (const d of paths) {
    for (const sp of parseSubpaths(d)) {
      cmds.push({ type: 'M', x: sp.startX, y: sp.startY });
      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          cmds.push({ type: 'L', x: seg.x, y: seg.y });
        } else if (seg.type === 'Q') {
          cmds.push({ type: 'Q', x1: seg.cx, y1: seg.cy, x: seg.x, y: seg.y });
        } else {
          cmds.push({
            type: 'C',
            x1: seg.x1,
            y1: seg.y1,
            x2: seg.x2,
            y2: seg.y2,
            x: seg.x,
            y: seg.y,
          });
        }
      }
      if (sp.closed) {
        cmds.push({ type: 'Z' });
      }
    }
  }
  return cmds;
}

test('resolvePreviewDisplayPaths eliminates opposite-winding curve-join cutout voids while preserving inner counter holes', () => {
  // Modular Meem-like shape: CCW C-shaped curved arch + CW overlapping left vertical stem.
  // Under raw nonzero fill-rule, the top-left (130, 360) and bottom-left (130, 40) curve junctions cancel out to 0!
  const cArchCCW =
    'M 100 0 L 420 0 C 480 0 500 20 500 80 L 500 320 C 500 380 480 400 420 400 L 100 400 L 100 320 L 400 320 C 415 320 420 315 420 300 L 420 100 C 420 85 415 80 400 80 L 100 80 Z';
  const cStemCW = 'M 80 -180 L 80 420 L 160 420 L 160 -180 Z';
  const rawPaths = [cArchCCW, cStemCW];
  const snapshotBefore = [...rawPaths];

  // Confirm raw nonzero rasterization exhibits the exact cutout voids at both junctions
  const rawBitmap = rasterizeOpenTypeCommands(pathStringsToOpenTypeCommands(rawPaths), {
    width: 220,
    height: 220,
  });
  assert.equal(rawBitmap.opacityAtFontPoint(130, 360), 0, 'raw top-left overlap cancels out to void');
  assert.equal(rawBitmap.opacityAtFontPoint(130, 40), 0, 'raw bottom-left overlap cancels out to void');
  assert.equal(rawBitmap.opacityAtFontPoint(280, 200), 0, 'inner counter hole is hollow');
  assert.equal(rawBitmap.opacityAtFontPoint(460, 200), 255, 'right bar is solid');

  // Resolve display paths for preview
  const resolved = resolvePreviewDisplayPaths(rawPaths, 'nonzero');
  assert.deepEqual(rawPaths, snapshotBefore, 'must not mutate input normalizedPathData');
  assert.equal(resolved.fillRule, 'nonzero');
  assert.ok(resolved.d.length > 0);

  // Verify WeakMap memoization returns identical reference on repeat call
  const resolvedAgain = resolvePreviewDisplayPaths(rawPaths, 'nonzero');
  assert.strictEqual(resolvedAgain, resolved, 'WeakMap cache should return identical resolved object');

  // Confirm resolved preview rasterization is 100% solid at both curve junctions and preserves the inner hole
  const fixedBitmap = rasterizeOpenTypeCommands(pathStringsToOpenTypeCommands(resolved.paths), {
    width: 220,
    height: 220,
  });
  assert.equal(fixedBitmap.opacityAtFontPoint(130, 360), 255, 'top-left junction must be solid');
  assert.equal(fixedBitmap.opacityAtFontPoint(130, 40), 255, 'bottom-left junction must be solid');
  assert.equal(fixedBitmap.opacityAtFontPoint(460, 200), 255, 'right bar must remain solid');
  assert.equal(fixedBitmap.opacityAtFontPoint(120, -100), 255, 'descending tail must remain solid');
  assert.equal(fixedBitmap.opacityAtFontPoint(280, 200), 0, 'inner counter hole must remain hollow');
});

test('resolvePreviewDisplayPathsForGlyph fixes open overlapping contours, excludes non-exportable construction layers, and caches per asset', () => {
  const project = createStarterProject();
  const meem = project.glyphs.find((g) => g.productionName === 'meem');
  assert.ok(meem);

  // Closed CCW bar + OPEN CW overlapping bar + non-exportable construction box
  const closedCCW = 'M 100 0 L 400 0 L 400 100 L 100 100 Z';
  const openOverlapCW = 'M 200 -50 L 200 250 L 300 250 L 300 -50';
  const constructionBox = 'M 500 0 L 600 0 L 600 400 L 500 400 Z';

  meem.asset = {
    id: 'asset_overlap_test',
    originalFilename: 'meem.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: [closedCCW, openOverlapCW, constructionBox],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 700, height: 1000 },
    boundsInFontUnits: { minX: 100, minY: -50, maxX: 600, maxY: 400, width: 500, height: 450 },
    contourMetadata: [
      { id: 'c0', name: 'Bar', visible: true, locked: false, exportable: true },
      { id: 'c1', name: 'Stem', visible: true, locked: false, exportable: true },
      { id: 'c2', name: 'Guide', visible: true, locked: false, exportable: false },
    ],
    warnings: [],
  };

  const first = resolvePreviewDisplayPathsForGlyph(meem);
  const second = resolvePreviewDisplayPathsForGlyph(meem);
  assert.strictEqual(first, second, 'glyph asset WeakMap cache should hit on repeat calls');

  const bitmap = rasterizeOpenTypeCommands(pathStringsToOpenTypeCommands(first.paths), {
    width: 220,
    height: 220,
  });
  assert.equal(bitmap.opacityAtFontPoint(250, 50), 255, 'overlap between closed and open contour must be solid');
  assert.equal(bitmap.opacityAtFontPoint(550, 200), 0, 'non-exportable construction contour must be excluded');
});

test('resolvePreviewDisplayPaths preserves explicit evenodd fillRule intact', () => {
  const paths = [
    'M 0 0 L 200 0 L 200 200 L 0 200 Z',
    'M 50 50 L 150 50 L 150 150 L 50 150 Z',
  ];
  const resolved = resolvePreviewDisplayPaths(paths, 'evenodd');
  assert.equal(resolved.fillRule, 'evenodd');
  assert.deepEqual(resolved.paths, paths);
});

test('inspectFontBinary normalizes mixed CW/CCW overlapping outer contours in CFF (.otf) fonts', () => {
  const notdef = new opentype.Glyph({
    name: '.notdef',
    advanceWidth: 500,
    path: new opentype.Path(),
  });

  // Meem (U+0645) in CFF with overlapping CCW horizontal bar + CW vertical bar + nested CW hole inside another bar
  const meemPath = new opentype.Path();
  // Outer horizontal bar (CCW in Y-up)
  meemPath.moveTo(100, 0);
  meemPath.lineTo(450, 0);
  meemPath.lineTo(450, 120);
  meemPath.lineTo(100, 120);
  meemPath.close();
  // Overlapping vertical bar drawn CW (wrong CFF outer winding!)
  meemPath.moveTo(200, -80);
  meemPath.lineTo(200, 320);
  meemPath.lineTo(300, 320);
  meemPath.lineTo(300, -80);
  meemPath.close();

  const meemGlyph = new opentype.Glyph({
    name: 'uni0645',
    unicode: 0x0645,
    advanceWidth: 560,
    path: meemPath,
  });

  const font = new opentype.Font({
    familyName: 'CffOverlapTest',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [notdef, meemGlyph],
  });

  const ab = font.toArrayBuffer();
  const inspection = inspectFontBinary(ab, 'CffOverlapTest.otf');
  assert.equal(inspection.ok, true);
  assert.equal(inspection.outlineFormat, 'cff');

  const importedMeem = inspection.matchedGlyphs.find((g) => g.productionName === 'meem');
  assert.ok(importedMeem);
  assert.equal(importedMeem.hasWindingIssues, false, 'CFF import should auto-align conflicting outer winding');

  const report = analyzeGlyphWinding(importedMeem.normalizedPathData);
  assert.equal(report.conflictCount, 0);
  assert.equal(report.outerCount, 2);
  assert.ok(
    report.contours.every((c) => c.direction === 'CCW'),
    'both overlapping outer contours in CFF import must be CCW',
  );
});

test('inspectAndNormalizeSvg aligns mixed-winding overlapping nonzero SVG contours to CCW', () => {
  const project = createStarterProject();
  const metrics = createDefaultFontMetrics(1000);
  const hah = project.glyphs.find((g) => g.productionName === 'hah');
  assert.ok(hah);

  // Two overlapping filled paths in SVG Y-down with opposite winding
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
    <path d="M 80 120 L 380 120 L 380 200 L 80 200 Z" fill="#000" />
    <path d="M 200 60 L 200 340 L 280 340 L 280 60 Z" fill="#000" />
  </svg>`;

  const analysis = inspectAndNormalizeSvg(svg, hah, metrics, {
    autoFitToMetrics: false,
    preserveExistingMetrics: false,
  });
  assert.equal(analysis.ok, true);
  assert.equal(analysis.fillRule, 'nonzero');

  const report = analyzeGlyphWinding(analysis.normalizedPathData);
  assert.equal(report.conflictCount, 0, 'overlapping SVG outer contours must have zero winding conflicts');
  assert.equal(report.outerCount, 2);
  assert.ok(report.contours.every((c) => c.direction === 'CCW'));
});
