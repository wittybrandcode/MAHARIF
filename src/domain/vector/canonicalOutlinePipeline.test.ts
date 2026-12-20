import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { getCoveragePresetConfig } from '../arabicInventory';
import { parseClipboardSvgForGlyph } from '../bridge/clipboardSvgParser';
import { inspectFontBinary } from '../fontBinaryImporter';
import { compileLocalFont } from '../localFontCompiler';
import { computeExactPathDataBounds } from '../nodeToolEngine';
import {
  analyzeGlyphWinding,
  computeSubpathSignedArea,
  parseSubpaths,
} from '../pathGeometry';
import { resolvePreviewDisplayPaths, resolvePreviewDisplayPathsForGlyph } from '../previewPathResolver';
import { createFontProject } from '../projectFactory';
import { buildGlyphImportPatch, inspectAndNormalizeSvg } from '../svgImporter';
import type { FontProject, GlyphDefinition } from '../types';
import { checkGlyphMasterCompatibility } from '../variable/masterCompatibility';
import { DEFAULT_WGHT_AXIS } from '../variable/variableDesignSpace';
import { compileLocalVariableFont } from '../variable/variableFontCompiler';
import {
  canonicalizeImportedSvgPaths,
  canonicalizePreviewOutlinePaths,
  runCanonicalOutlinePipeline,
} from './canonicalOutlinePipeline';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

// Multi-counter SVG fixtures (SVG Y-down coordinates):
// 1. ۝ End of Ayah (3 concentric contours: outer + counter ring + inner island, fill-rule="evenodd")
const END_OF_AYAH_EVENODD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
  <path fill="#000" fill-rule="evenodd" d="
    M 60 60 L 540 60 L 540 540 L 60 540 Z
    M 140 140 L 460 140 L 460 460 L 140 460 Z
    M 230 230 L 370 230 L 370 370 L 230 370 Z
  " />
</svg>`;

// 2. ه Heh (outer loop + inner counter drawn in the SAME direction — classic bad winding)
const HEH_SAME_WINDING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
  <path fill="#000" d="M 60 120 L 440 120 L 440 440 L 60 440 Z" />
  <path fill="#000" d="M 160 200 L 340 200 L 340 360 L 160 360 Z" />
</svg>`;

// 3. م Meem (outer + circular cubic counter, intentionally reversed winding)
const MEEM_CUBIC_COUNTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
  <path fill="#000" d="M 60 420 L 60 100 L 420 100 L 420 420 Z" />
  <path fill="#000" d="M 160 260 C 160 180 320 180 320 260 C 320 340 160 340 160 260 Z" />
</svg>`;

// 4. ط Tah (loop with counter + vertical stem, mixed winding)
const TAH_COUNTER_AND_STEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
  <path fill="#000" d="M 60 300 L 520 300 L 520 540 L 60 540 Z M 150 360 L 430 360 L 430 480 L 150 480 Z" />
  <path fill="#000" d="M 220 40 L 290 40 L 290 290 L 220 290 Z" />
</svg>`;

test('Stage 1-3: runCanonicalOutlinePipeline cleans degenerates, aligns 3-level nested winding for CFF & TrueType, and quantizes integers', () => {
  // 3 concentric boxes (outer CCW, middle counter CW, inner island CCW) — all given CW initially + zero-len segment + degenerate speck + fractional coords
  const dirtyInputs = [
    'M 50.4 50.6 L 50.4 50.6 L 50.4 550.2 L 550.7 550.2 L 550.7 50.6', // open + zero-len + CW
    'M 140.2 140.3 L 140.2 460.8 L 460.9 460.8 L 460.9 140.3 Z', // CW (true counter)
    'M 230.1 230.2 L 230.1 370.4 L 370.6 370.4 L 370.6 230.2 Z', // CW (inner island -> must become CCW!)
    'M 10 10 L 10 10 Z', // degenerate speck -> dropped
  ];

  const cff = runCanonicalOutlinePipeline(dirtyInputs, {
    sanitizeGeometry: true,
    windingMode: 'full',
    targetWinding: 'cff',
    coordinatePrecision: 'integer',
  });

  assert.equal(cff.stats.closedOpenCount, 1);
  assert.equal(cff.stats.droppedDegenerateCount, 1);
  assert.equal(cff.subpaths.length, 3);
  assert.equal(cff.report.hasWindingIssues, false);
  assert.equal(cff.report.outerCount, 2, 'Outer box + inner island should both be outer (depth 0 and depth 2)');
  assert.equal(cff.report.counterCount, 1, 'Middle ring should be counter (depth 1)');

  // Verify CFF signed areas: + (CCW), - (CW), + (CCW) and integer coordinates
  const cffAreas = cff.subpaths.map((sp) => computeSubpathSignedArea(sp));
  assert.ok(cffAreas[0] > 0, 'Outer contour must be CCW in CFF');
  assert.ok(cffAreas[1] < 0, 'Counter contour must be CW in CFF');
  assert.ok(cffAreas[2] > 0, 'Inner island contour must be CCW in CFF');
  for (const sp of cff.subpaths) {
    assert.equal(sp.startX, Math.round(sp.startX));
    assert.equal(sp.startY, Math.round(sp.startY));
    assert.equal(Object.is(sp.startX, -0), false);
    for (const seg of sp.segments) {
      assert.equal(seg.x, Math.round(seg.x));
      assert.equal(seg.y, Math.round(seg.y));
    }
  }

  // Verify TrueType convention is the exact winding inverse: - (CW), + (CCW), - (CW)
  const ttf = runCanonicalOutlinePipeline(dirtyInputs, {
    sanitizeGeometry: true,
    windingMode: 'full',
    targetWinding: 'truetype',
    coordinatePrecision: 'integer',
  });
  assert.equal(ttf.subpaths.length, 3);
  const ttfAreas = ttf.subpaths.map((sp) => computeSubpathSignedArea(sp));
  assert.ok(ttfAreas[0] < 0, 'Outer contour must be CW in TrueType');
  assert.ok(ttfAreas[1] > 0, 'Counter contour must be CCW in TrueType');
  assert.ok(ttfAreas[2] < 0, 'Inner island contour must be CW in TrueType');
});

test('WYSIWYG Round-Trip Parity: multi-counter Arabic glyphs (۝, ه, م, ط) preserve exact contour count, counter holes, and bounds across SVG Import -> Preview -> OTF/TTF Export -> Binary Re-Import', () => {
  const project = createFontProject({
    familyName: 'Parity Test',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  // Add an explicit U+06DD (۝ End of Ayah) slot if not present in preset
  let endOfAyahSlot = project.glyphs.find((g) => g.unicode === 'U+06DD');
  if (!endOfAyahSlot) {
    const templateSlot = project.glyphs.find((g) => g.productionName === 'heh')!;
    endOfAyahSlot = {
      ...templateSlot,
      id: 'glyph_end_of_ayah',
      productionName: 'endOfAyah',
      arabicName: 'نهاية آية',
      transliteration: 'End of Ayah',
      baseChar: '۝',
      referenceDisplay: '۝',
      unicode: 'U+06DD',
      baseUnicode: 'U+06DD',
      category: 'ornaments',
      form: 'symbol',
      asset: null,
    };
    project.glyphs.push(endOfAyahSlot);
  }

  const cases: Array<{
    name: string;
    glyphName: string;
    svg: string;
    expectedOuters: number;
    expectedCounters: number;
  }> = [
    { name: 'ه (Heh)', glyphName: 'heh', svg: HEH_SAME_WINDING_SVG, expectedOuters: 1, expectedCounters: 1 },
    { name: 'م (Meem)', glyphName: 'meem', svg: MEEM_CUBIC_COUNTER_SVG, expectedOuters: 1, expectedCounters: 1 },
    { name: 'ط (Tah)', glyphName: 'tah', svg: TAH_COUNTER_AND_STEM_SVG, expectedOuters: 2, expectedCounters: 1 },
    {
      name: '۝ (End of Ayah)',
      glyphName: endOfAyahSlot.productionName,
      svg: END_OF_AYAH_EVENODD_SVG,
      expectedOuters: 2,
      expectedCounters: 1,
    },
  ];

  const previewSummaryByName = new Map<
    string,
    { contourCount: number; outerCount: number; counterCount: number; bounds: ReturnType<typeof computeExactPathDataBounds> }
  >();

  for (const tc of cases) {
    const idx = project.glyphs.findIndex((g) => g.productionName === tc.glyphName);
    assert.ok(idx >= 0, `Slot ${tc.glyphName} must exist`);
    const slot = project.glyphs[idx];

    // 1. SVG Import
    const analysis = inspectAndNormalizeSvg(tc.svg, slot, project.metrics, {
      autoFitToMetrics: true,
      preserveExistingMetrics: false,
      convertEvenOddToNonZero: true,
      expandStrokes: true,
    });
    assert.equal(analysis.ok, true, `${tc.name} SVG import failed: ${analysis.errors.join(', ')}`);
    assert.equal(analysis.fillRule, 'nonzero');

    const patch = buildGlyphImportPatch(analysis, `${tc.glyphName}.svg`, slot, project.metrics, false);
    const updatedSlot: GlyphDefinition = { ...slot, ...patch };
    project.glyphs[idx] = updatedSlot;

    // 2. Preview Resolution
    const preview = resolvePreviewDisplayPathsForGlyph(updatedSlot);
    const previewReport = analyzeGlyphWinding(preview.paths);
    assert.equal(preview.fillRule, 'nonzero');
    assert.equal(previewReport.hasWindingIssues, false, `${tc.name} preview must have zero winding conflicts`);
    assert.equal(previewReport.outerCount, tc.expectedOuters, `${tc.name} preview outer count`);
    assert.equal(previewReport.counterCount, tc.expectedCounters, `${tc.name} preview counter count`);

    previewSummaryByName.set(tc.glyphName, {
      contourCount: previewReport.closedCount,
      outerCount: previewReport.outerCount,
      counterCount: previewReport.counterCount,
      bounds: computeExactPathDataBounds(preview.paths),
    });
  }

  // 3. Compile both OTF (CFF) and TTF (TrueType)
  const otfRes = compileLocalFont(project, { format: 'otf', removeOverlapsOnExport: true });
  const ttfRes = compileLocalFont(project, { format: 'ttf', removeOverlapsOnExport: true });

  // 4. Re-import both compiled binaries through inspectFontBinary & verify parity
  const reImportedOtf = inspectFontBinary(otfRes.arrayBuffer, 'parity.otf');
  const reImportedTtf = inspectFontBinary(ttfRes.arrayBuffer, 'parity.ttf');
  assert.equal(reImportedOtf.ok, true, reImportedOtf.errors.join('; '));
  assert.equal(reImportedTtf.ok, true, reImportedTtf.errors.join('; '));

  // Verify the Arabic standard glyphs (`heh`, `meem`, `tah`) via inspectFontBinary round-trip
  for (const tc of cases.filter((c) => c.glyphName !== endOfAyahSlot!.productionName)) {
    const prev = previewSummaryByName.get(tc.glyphName)!;
    const otfGlyph = reImportedOtf.matchedGlyphs.find((g) => g.productionName === tc.glyphName);
    const ttfGlyph = reImportedTtf.matchedGlyphs.find((g) => g.productionName === tc.glyphName);
    assert.ok(otfGlyph, `${tc.name} missing from re-imported OTF`);
    assert.ok(ttfGlyph, `${tc.name} missing from re-imported TTF`);

    for (const [label, imported] of [
      ['OTF', otfGlyph],
      ['TTF', ttfGlyph],
    ] as const) {
      const rep = analyzeGlyphWinding(imported.normalizedPathData);
      assert.equal(rep.hasWindingIssues, false, `${tc.name} ${label} re-import winding conflict`);
      assert.equal(rep.closedCount, prev.contourCount, `${tc.name} ${label} contour count parity`);
      assert.equal(rep.outerCount, prev.outerCount, `${tc.name} ${label} outer count parity`);
      assert.equal(rep.counterCount, prev.counterCount, `${tc.name} ${label} counter count parity`);

      // Bounds parity within <= 2u (integer quantization + quadratic approximation)
      assert.ok(
        Math.abs(imported.boundsInFontUnits.width - prev.bounds.width) <= 2,
        `${tc.name} ${label} width drift: ${imported.boundsInFontUnits.width} vs ${prev.bounds.width}`,
      );
      assert.ok(
        Math.abs(imported.boundsInFontUnits.height - prev.bounds.height) <= 2,
        `${tc.name} ${label} height drift: ${imported.boundsInFontUnits.height} vs ${prev.bounds.height}`,
      );
    }
  }

  // Also verify U+06DD (`۝` End of Ayah) directly in compiled OTF & TTF binaries via opentype.js
  const parsedOtf = opentype.parse(otfRes.arrayBuffer);
  const parsedTtf = opentype.parse(ttfRes.arrayBuffer);
  const otfAyah = parsedOtf.charToGlyph('۝');
  const ttfAyah = parsedTtf.charToGlyph('۝');
  assert.ok(otfAyah && otfAyah.index > 0, '۝ must exist in compiled OTF cmap');
  assert.ok(ttfAyah && ttfAyah.index > 0, '۝ must exist in compiled TTF cmap');

  const otfAyahSubpaths = parseSubpaths(otfAyah.path.toPathData(2));
  const ttfAyahSubpaths = parseSubpaths(ttfAyah.path.toPathData(2));
  assert.equal(otfAyahSubpaths.length, 3, '۝ OTF must preserve all 3 nested contours');
  assert.equal(ttfAyahSubpaths.length, 3, '۝ TTF must preserve all 3 nested contours');

  // Verify compiled OTF has CFF winding (2 CCW outers + 1 CW counter) and compiled TTF has TrueType winding (2 CW outers + 1 CCW counter)
  const otfSigns = otfAyahSubpaths.map((sp) => Math.sign(computeSubpathSignedArea(sp)));
  const ttfSigns = ttfAyahSubpaths.map((sp) => Math.sign(computeSubpathSignedArea(sp)));
  assert.equal(otfSigns.filter((s) => s > 0).length, 2, 'OTF ۝ must have 2 CCW outer contours');
  assert.equal(otfSigns.filter((s) => s < 0).length, 1, 'OTF ۝ must have 1 CW counter contour');
  assert.equal(ttfSigns.filter((s) => s < 0).length, 2, 'TTF ۝ must have 2 CW outer contours');
  assert.equal(ttfSigns.filter((s) => s > 0).length, 1, 'TTF ۝ must have 1 CCW counter contour');
});

test('Variable Font Topology Guard: inverted default master multi-counter glyph repairs winding uniformly across masters without breaking contour/segment topology', () => {
  // Default master (Regular 400): CW outer + CCW counter (intentionally inverted from CFF standard!)
  const regularInverted = [
    'M 40 0 L 40 500 L 440 500 L 440 0 Z',
    'M 140 120 L 340 120 L 340 380 L 140 380 Z',
  ];
  // Bold master (Bold 700): CCW outer + CW counter + rotated start vertex
  const boldMaster = [
    'M 480 540 L 20 540 L 20 -20 L 480 -20 Z',
    'M 360 400 L 360 100 L 120 100 L 120 400 Z',
  ];

  const compat = checkGlyphMasterCompatibility(
    [
      { masterId: 'regular', normalizedPathData: regularInverted },
      { masterId: 'bold', normalizedPathData: boldMaster },
    ],
    'regular',
    { canonicalizeDefaultWinding: true },
  );

  assert.equal(compat.compatible, true, compat.issues.map((i) => i.message).join('; '));
  assert.equal(compat.fallbackToStatic, false);
  assert.equal(compat.contourCount, 2);

  // Both masters must now be canonical CFF (outer CCW > 0, counter CW < 0) with identical segment counts
  for (const id of ['regular', 'bold']) {
    const contours = compat.alignedContoursByMaster[id];
    assert.equal(contours.length, 2);
    assert.equal(contours[0].segments.length, 4);
    assert.equal(contours[1].segments.length, 4);
    assert.ok(computeSubpathSignedArea(contours[0]) > 0, `${id} outer must be CCW in CFF`);
    assert.ok(computeSubpathSignedArea(contours[1]) < 0, `${id} counter must be CW in CFF`);
  }

  // Compile full Variable Font (.ttf) with this glyph and verify TrueType glyf winding & non-fallback gvar
  const project: FontProject = createFontProject({
    familyName: 'VF Parity',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  const hehIdx = project.glyphs.findIndex((g) => g.productionName === 'heh');
  assert.ok(hehIdx >= 0);
  const heh = project.glyphs[hehIdx];
  const bounds = computeExactPathDataBounds(regularInverted);
  project.glyphs[hehIdx] = {
    ...heh,
    status: 'ready',
    metrics: {
      ...heh.metrics,
      advanceWidth: 500,
      leftSideBearing: 40,
      rightSideBearing: 60,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
    asset: {
      id: 'vf_heh_asset',
      originalFilename: 'heh.svg',
      importedAt: new Date().toISOString(),
      rawSvg: '',
      normalizedPathData: regularInverted,
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 500, height: 500 },
      boundsInFontUnits: bounds,
      warnings: [],
    },
  };

  project.variableFont = {
    enabled: true,
    axes: [{ ...DEFAULT_WGHT_AXIS, minValue: 400, defaultValue: 400, maxValue: 700 }],
    masters: [
      {
        id: 'regular',
        nameEn: 'Regular',
        nameAr: 'عادي',
        isDefault: true,
        sourceMode: 'manual_override',
        location: { wght: 400 },
        metrics: project.metrics,
        glyphLayers: {},
      },
      {
        id: 'bold',
        nameEn: 'Bold',
        nameAr: 'عريض',
        isDefault: false,
        sourceMode: 'manual_override',
        location: { wght: 700 },
        metrics: project.metrics,
        glyphLayers: {
          [heh.id]: {
            glyphId: heh.id,
            source: 'manual_override',
            normalizedPathData: boldMaster,
            advanceWidth: 540,
            leftSideBearing: 20,
            anchors: [],
            updatedAt: new Date().toISOString(),
          },
        },
      },
    ],
    instances: [
      { id: 'inst_reg', nameEn: 'Regular', nameAr: 'عادي', postScriptSuffix: 'Regular', coordinates: { wght: 400 }, weightClass: 400 },
      { id: 'inst_bold', nameEn: 'Bold', nameAr: 'عريض', postScriptSuffix: 'Bold', coordinates: { wght: 700 }, weightClass: 700 },
    ],
    activeMasterId: 'regular',
    previewCoordinates: { wght: 400 },
  };

  const vfRes = compileLocalVariableFont(project, { format: 'vf-ttf', autoGenerateMastersIfMissing: false });
  assert.equal(vfRes.staticFallbackGlyphCount, 0, `Expected 0 static fallbacks, got: ${vfRes.fallbackGlyphNames.join(', ')}`);
  assert.equal(vfRes.variableGlyphCount, 1);

  const parsedVf = opentype.parse(vfRes.arrayBuffer);
  const vfHeh = parsedVf.charToGlyph('ه');
  assert.ok(vfHeh && vfHeh.index > 0);
  const vfSubpaths = parseSubpaths(vfHeh.path.toPathData(2));
  assert.equal(vfSubpaths.length, 2);
  // Compiled TrueType VF glyph must have outer CW (< 0) and inner counter CCW (> 0)!
  assert.ok(computeSubpathSignedArea(vfSubpaths[0]) < 0, 'VF TrueType outer must be CW');
  assert.ok(computeSubpathSignedArea(vfSubpaths[1]) > 0, 'VF TrueType counter must be CCW');
});

test('Bridge Clipboard & Preview parity: canonicalizeImportedSvgPaths and canonicalizePreviewOutlinePaths agree on evenodd & stroked SVGs', () => {
  const project = createFontProject({
    familyName: 'Clipboard Parity',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  const heh = project.glyphs.find((g) => g.productionName === 'heh')!;

  const pasted = parseClipboardSvgForGlyph(END_OF_AYAH_EVENODD_SVG, heh, project.metrics, 'fit_baseline');
  assert.equal(pasted.ok, true);
  assert.equal(pasted.fillRule, 'nonzero');

  const previewResolved = resolvePreviewDisplayPaths(pasted.normalizedPathData, pasted.fillRule);
  const canonicalPreview = canonicalizePreviewOutlinePaths(pasted.normalizedPathData, pasted.fillRule);
  assert.equal(previewResolved.d, canonicalPreview.paths.join(' '));
  assert.equal(canonicalPreview.report.hasWindingIssues, false);
  assert.equal(canonicalPreview.report.outerCount, 2);
  assert.equal(canonicalPreview.report.counterCount, 1);

  // Confirm canonicalizeImportedSvgPaths fast-aligns overlapping mixed outer contours
  const mixedOverlap = [
    'M 0 0 L 200 0 L 200 200 L 0 200 Z', // CCW
    'M 100 0 L 100 200 L 300 200 L 300 0 Z', // CW overlapping outer
  ];
  const imported = canonicalizeImportedSvgPaths(mixedOverlap);
  assert.equal(imported.report.hasWindingIssues, false);
  assert.equal(imported.stats.fixedWindingCount, 1);
});
