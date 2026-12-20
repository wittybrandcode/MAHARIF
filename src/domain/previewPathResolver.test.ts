import test from 'node:test';
import assert from 'node:assert/strict';
import * as opentypeNamespace from 'opentype.js';
import { resolveArtboardSvgDisplayPath } from './bridge/bridgeMath';
import { buildGlyphLookupMap } from './componentResolver';
import { createDefaultFontMetrics } from './fontUnits';
import { inspectFontBinary } from './fontImport/inspectFontBinary';
import { analyzeGlyphWinding, parseSubpaths } from './pathGeometry';
import {
  resolvePreviewDisplayLayersForComposite,
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from './previewPathResolver';
import {
  computeMetricGlyphViewBox,
  computeProofBoxYUpViewBox,
  computeShapedLineViewBox,
  computeTightYUpViewBox,
} from './previewViewport';
import { createStarterProject } from './projectFactory';
import { rasterizeOpenTypeCommands } from './rasterOverlapProof';
import { runArabicQaSuite } from './shaping/arabicQaSuite';
import { runKashidaSeamAudit } from './shaping/kashidaSeamAudit';
import { runMarkStackingAudit } from './shaping/markStackingAudit';
import { createSampleDemoFontProject } from './starterSampleProject';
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

test('multi-contour glyphs with separate outer and inner counter strings render as one compound layer across Shaping QA & Bridge', () => {
  const project = createSampleDemoFontProject();
  const fehInit = project.glyphs.find((g) => g.productionName === 'feh.init');
  const qafFina = project.glyphs.find((g) => g.productionName === 'qaf.fina');
  const hehFina = project.glyphs.find((g) => g.productionName === 'heh.fina');
  assert.ok(fehInit);
  assert.ok(qafFina);
  assert.ok(hehFina);

  // Outer CCW square (0..360, 0..360) + inner CW counter hole (100..260, 100..260) + floating CCW dot above
  const outerCCW = 'M 0 0 L 360 0 L 360 360 L 0 360 Z';
  const innerHoleCW = 'M 100 100 L 100 260 L 260 260 L 260 100 Z';
  const innerHoleSameWindingCCW = 'M 100 100 L 260 100 L 260 260 L 100 260 Z';
  const topDotCCW = 'M 140 420 L 220 420 L 220 500 L 140 500 Z';

  fehInit.asset = {
    id: 'asset_multi_contour_feh',
    originalFilename: 'feh_init.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: [outerCCW, innerHoleCW, topDotCCW],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 400, height: 1000 },
    boundsInFontUnits: { minX: 0, minY: 0, maxX: 360, maxY: 500, width: 360, height: 500 },
    warnings: [],
  };

  qafFina.asset = {
    id: 'asset_multi_contour_qaf',
    originalFilename: 'qaf_fina.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: [outerCCW, innerHoleCW],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 400, height: 1000 },
    boundsInFontUnits: { minX: 0, minY: 0, maxX: 360, maxY: 360, width: 360, height: 360 },
    warnings: [],
  };

  // Deliberately give heh.fina a same-winding inner counter to verify auto-fixing too
  hehFina.asset = {
    id: 'asset_same_winding_heh',
    originalFilename: 'heh_fina.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: [outerCCW, innerHoleSameWindingCCW],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 400, height: 1000 },
    boundsInFontUnits: { minX: 0, minY: 0, maxX: 360, maxY: 360, width: 360, height: 360 },
    warnings: [],
  };

  const glyphsById = buildGlyphLookupMap(project.glyphs);

  // 1. Composite layer resolver keeps all 3 contours of feh.init inside ONE compound SVG <path>
  const fehLayers = resolvePreviewDisplayLayersForComposite(fehInit, glyphsById);
  assert.equal(fehLayers.length, 1, 'feh.init must render as one compound layer, not 3 separate paths');
  assert.equal(parseSubpaths(fehLayers[0].d).length, 3, 'compound path must include outer + counter + dot');
  const fehBitmap = rasterizeOpenTypeCommands(pathStringsToOpenTypeCommands([fehLayers[0].d]), {
    width: 180,
    height: 180,
  });
  assert.equal(fehBitmap.opacityAtFontPoint(50, 180), 255, 'outer ring of feh.init must be solid');
  assert.equal(fehBitmap.opacityAtFontPoint(180, 180), 0, 'inner counter of feh.init must be hollow');
  assert.equal(fehBitmap.opacityAtFontPoint(180, 460), 255, 'top dot of feh.init must be solid');

  // 2. Same-winding inner counter on heh.fina is auto-flipped so center punches out hollow
  const hehLayers = resolvePreviewDisplayLayersForComposite(hehFina, glyphsById);
  assert.equal(hehLayers.length, 1);
  const hehBitmap = rasterizeOpenTypeCommands(pathStringsToOpenTypeCommands([hehLayers[0].d]), {
    width: 180,
    height: 180,
  });
  assert.equal(hehBitmap.opacityAtFontPoint(50, 180), 255, 'outer wall of heh.fina must be solid');
  assert.equal(hehBitmap.opacityAtFontPoint(180, 180), 0, 'same-winding inner counter of heh.fina must become hollow');

  // 3. Kashida Seam Audit emits per-glyph compound previewGlyphLayers (3 glyphs = 3 layers, NOT 1 per contour!)
  const kashidaReport = runKashidaSeamAudit(project, {
    kashidaCount: 1,
    pairs: [
      { id: 'feh_qaf', rightChar: 'ف', leftChar: 'ق', labelEn: 'Feh + Qaf', labelAr: 'فاء + قاف' },
      { id: 'tah_heh', rightChar: 'ط', leftChar: 'ه', labelEn: 'Tah + Heh', labelAr: 'طاء + هاء' },
    ],
  });
  const fqCell = kashidaReport.cells.find((c) => c.pairId === 'feh_qaf');
  assert.ok(fqCell);
  assert.equal(fqCell.previewGlyphLayers.length, 3, 'feh + tatweel + qaf must emit 3 per-glyph layers');
  assert.ok(
    fqCell.previewGlyphLayers.some((l) => parseSubpaths(l.d).length === 3),
    'feh.init layer inside Kashida cell must keep outer+counter+dot in one compound path',
  );

  // 4. Mark Stacking Audit emits compound baseLayers
  const markReport = runMarkStackingAudit(project, {
    bases: [{ char: 'ف', labelEn: 'Feh', labelAr: 'فاء', groups: ['dotted_top'] }],
    combos: [{ id: 'fatha', chars: ['\u064E'], labelEn: 'Fatha', labelAr: 'فتحة', isMkmk: false }],
  });
  assert.ok(markReport.cells[0].baseLayers.length >= 1);
  assert.ok(markReport.cells[0].markLayers.every((ml) => ml.renderLayers.length >= 1));

  // 5. Arabic QA Suite emits compound previewGlyphLayers
  const qaReport = runArabicQaSuite(project, [
    { id: 'test_fq', groupId: 'stress_words', text: 'فق', titleEn: 'Feh Qaf', titleAr: 'فق' },
  ]);
  assert.equal(qaReport.cases[0].previewGlyphLayers.length, 2, 'فق must emit 2 per-glyph layers');

  // 6. Bridge Y-down artboard helper keeps outer+counter inside one compound path with opposite winding
  const artboard = resolveArtboardSvgDisplayPath(
    [outerCCW, innerHoleSameWindingCCW],
    800,
    'nonzero',
  );
  assert.equal(artboard.fillRule, 'nonzero');
  const artSubpaths = parseSubpaths(artboard.d);
  assert.equal(artSubpaths.length, 2, 'Bridge artboard path must combine outer + counter in one <path>');
  const artWinding = analyzeGlyphWinding([artboard.d]);
  assert.notEqual(
    artWinding.contours[0].direction,
    artWinding.contours[1].direction,
    'Y-flipped artboard outer & inner counter must retain opposite winding',
  );
});

test('previewViewport helpers produce consistent, padded viewBoxes for metric, tight, proof-box, and shaped-line previews', () => {
  const metrics = createDefaultFontMetrics(1000);
  const sampleBounds = {
    minX: 40,
    minY: -120,
    maxX: 520,
    maxY: 640,
    width: 480,
    height: 760,
  };

  const metricVb = computeMetricGlyphViewBox(sampleBounds, metrics, 560);
  assert.ok(metricVb.topFontY > metrics.ascender);
  assert.ok(metricVb.bottomFontY < metrics.descender);
  assert.ok(metricVb.minX < 0);
  assert.ok(metricVb.width > 560);
  assert.equal(metricVb.baselineSvgY, metricVb.topFontY - metrics.baseline);
  assert.equal(metricVb.viewBox, `${metricVb.minX} 0 ${metricVb.width} ${metricVb.height}`);

  const tightVb = computeTightYUpViewBox(sampleBounds, { padRatio: 0.16, minPad: 70 });
  assert.ok(tightVb.minX < sampleBounds.minX);
  assert.ok(tightVb.width >= sampleBounds.width + 140);
  assert.equal(tightVb.svgMinY, -(tightVb.minY + tightVb.height));
  assert.equal(tightVb.viewBox, `${tightVb.minX} ${tightVb.svgMinY} ${tightVb.width} ${tightVb.height}`);

  const emptyTightVb = computeTightYUpViewBox(null);
  assert.equal(emptyTightVb.viewBox, '0 -800 800 1000');

  const proofVb = computeProofBoxYUpViewBox(sampleBounds, {
    baseline: metrics.baseline,
    totalAdvance: 900,
    unitsPerEm: metrics.unitsPerEm,
  });
  assert.ok(proofVb.minX <= -90);
  assert.ok(proofVb.minX + proofVb.width >= 990);
  assert.equal(proofVb.svgMinY, -(proofVb.minY + proofVb.height));

  const lineVb = computeShapedLineViewBox(1800, metrics, 32);
  assert.equal(lineVb.minX, -60);
  assert.equal(lineVb.width, 1920);
  assert.ok(lineVb.pixelHeight >= 18);
  assert.ok(lineVb.pixelWidth >= 80);
  assert.equal(lineVb.viewBox, `-60 0 1920 ${lineVb.height}`);
});

