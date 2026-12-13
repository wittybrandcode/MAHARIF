import test from 'node:test';
import assert from 'node:assert/strict';
import { getCoveragePresetConfig } from './arabicInventory';
import { createDefaultFontMetrics } from './fontUnits';
import { createFontProject } from './projectFactory';
import { compileLocalFont } from './localFontCompiler';
import { analyzeGlyphWinding } from './pathGeometry';
import { buildGlyphImportPatch, inspectAndNormalizeSvg } from './svgImporter';
import { MemoryProjectRepository } from '../persistence/projectRepository';

const VALID_BEH_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
  <g transform="translate(10, 5)">
    <path d="M 0 20 H 160 V 60 H 0 Z M 70 72 C 70 66 86 66 86 72 C 86 78 70 78 70 72 Z" fill="#000" fill-rule="evenodd" />
  </g>
</svg>`;

const VALID_SIMPLE_RECT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 200">
  <rect x="10" y="20" width="40" height="160" fill="#111" />
</svg>`;

const WARNING_OPEN_AND_FILTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><filter id="blur"></filter></defs>
  <text x="10" y="20">ignored label</text>
  <path d="M 10 10 L 90 10 L 90 90" fill="none" stroke="#000" />
</svg>`;

const UNSAFE_SCRIPT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)">
  <script>alert('xss')</script>
  <foreignObject width="50" height="50"><div>bad</div></foreignObject>
  <path d="M 0 0 H 50 V 50 H 0 Z" />
</svg>`;

const UNSAFE_RASTER_AND_EXTERNAL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <image href="https://example.com/bitmap.png" width="100" height="100" />
  <path d="M 0 0 H 50 V 50 H 0 Z" />
</svg>`;

test('valid Illustrator SVG normalizes to Y-up font units, fits baseline & Arabic body height, and preserves aspect ratio', () => {
  const project = createFontProject({
    familyName: 'Naskh Test',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('arabic_extended'),
  });
  const behMedi = project.glyphs.find((g) => g.productionName === 'beh.medi');
  assert.ok(behMedi);

  const analysis = inspectAndNormalizeSvg(VALID_SIMPLE_RECT_SVG, behMedi, project.metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
  });

  assert.equal(analysis.ok, true);
  assert.equal(analysis.errors.length, 0);
  assert.equal(analysis.warnings.length, 0);
  assert.ok(analysis.boundsInFontUnits);

  // Raw rect is 40x160 (aspect ratio 1:4). Scaled to arabicBodyHeight (560): height=560, width=140!
  assert.equal(Math.round(analysis.boundsInFontUnits.height), project.metrics.arabicBodyHeight);
  assert.equal(Math.round(analysis.boundsInFontUnits.width), 140);
  assert.equal(Math.round(analysis.boundsInFontUnits.minY), project.metrics.baseline);
  assert.equal(Math.round(analysis.boundsInFontUnits.minX), project.metrics.defaultSideBearing);
});

test('multi-contour path with transforms and fill-rule parses accurately and handles diacritics in mark zone', () => {
  const metrics = createDefaultFontMetrics(1000);
  const project = createFontProject({
    familyName: 'Mark Test',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('arabic_extended'),
  });
  const beh = project.glyphs.find((g) => g.productionName === 'beh');
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha');
  assert.ok(beh && fatha);

  const behAnalysis = inspectAndNormalizeSvg(VALID_BEH_SVG, beh, metrics);
  assert.equal(behAnalysis.ok, true);
  assert.equal(behAnalysis.sourceFillRule, 'evenodd');
  assert.equal(behAnalysis.evenOddConverted, true);
  assert.equal(behAnalysis.fillRule, 'nonzero');
  assert.equal(behAnalysis.pathCount, 1);

  const behOptOut = inspectAndNormalizeSvg(VALID_BEH_SVG, beh, metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: false,
    convertEvenOddToNonZero: false,
  });
  assert.equal(behOptOut.ok, true);
  assert.equal(behOptOut.sourceFillRule, 'evenodd');
  assert.equal(behOptOut.evenOddConverted, false);
  assert.equal(behOptOut.fillRule, 'evenodd');

  const markAnalysis = inspectAndNormalizeSvg(VALID_SIMPLE_RECT_SVG, fatha, metrics);
  assert.equal(markAnalysis.ok, true);
  assert.equal(markAnalysis.suggestedAdvanceWidth, 0);
  assert.ok(markAnalysis.boundsInFontUnits);
  assert.ok(
    markAnalysis.boundsInFontUnits.minY >= metrics.topMarkZoneBottom &&
      markAnalysis.boundsInFontUnits.maxY <= metrics.topMarkZoneTop,
    'Upper diacritic auto-fit must place artwork inside the Top Mark Zone',
  );

  const kasra = project.glyphs.find((g) => g.productionName === 'kasra');
  assert.ok(kasra);
  const kasraAnalysis = inspectAndNormalizeSvg(VALID_SIMPLE_RECT_SVG, kasra, metrics);
  assert.equal(kasraAnalysis.ok, true);
  assert.equal(kasraAnalysis.suggestedAdvanceWidth, 0);
  assert.ok(kasraAnalysis.boundsInFontUnits);
  assert.ok(
    kasraAnalysis.boundsInFontUnits.minY >= metrics.bottomMarkZoneBottom &&
      kasraAnalysis.boundsInFontUnits.maxY <= metrics.bottomMarkZoneTop,
    'Lower diacritic (kasra) auto-fit must place artwork inside the Bottom Mark Zone',
  );

  const inlineStyleSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <path d="M 10 10 H 90 V 90 H 10 Z" style="fill:#000; fill-rule:evenodd;" />
  </svg>`;
  const inlineRes = inspectAndNormalizeSvg(inlineStyleSvg, beh, metrics);
  assert.equal(inlineRes.ok, true);
  assert.equal(inlineRes.sourceFillRule, 'evenodd');
  assert.equal(inlineRes.evenOddConverted, true);
  assert.equal(inlineRes.fillRule, 'nonzero');

  const inlineOptOut = inspectAndNormalizeSvg(inlineStyleSvg, beh, metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: false,
    convertEvenOddToNonZero: false,
  });
  assert.equal(inlineOptOut.ok, true);
  assert.equal(inlineOptOut.fillRule, 'evenodd');
});

test('unsupported SVG constructs produce actionable warnings rather than silent discards', () => {
  const project = createFontProject({
    familyName: 'Warn Test',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  const alef = project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alef);

  const expandedDefault = inspectAndNormalizeSvg(WARNING_OPEN_AND_FILTER_SVG, alef, project.metrics);
  assert.equal(expandedDefault.ok, true);
  assert.equal(expandedDefault.hasStrokes, true);
  assert.equal(expandedDefault.strokesExpanded, true);
  assert.equal(expandedDefault.openContourCount, 0);
  assert.ok(expandedDefault.warnings.some((w) => /filter/i.test(w)));
  assert.ok(expandedDefault.warnings.some((w) => /text/i.test(w)));

  const optOutWarnings = inspectAndNormalizeSvg(WARNING_OPEN_AND_FILTER_SVG, alef, project.metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: true,
    expandStrokes: false,
  });
  assert.equal(optOutWarnings.ok, true);
  assert.equal(optOutWarnings.strokesExpanded, false);
  assert.ok(optOutWarnings.openContourCount >= 1);
  assert.ok(optOutWarnings.warnings.some((w) => /open contour/i.test(w)));
  assert.ok(optOutWarnings.warnings.some((w) => /stroke/i.test(w)));
});

test('Expand Stroke converts stroke-width, linecap/linejoin, <line>, closed rings, and fill+stroke SVGs into valid contours', () => {
  const project = createFontProject({
    familyName: 'Stroke Expand Test',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;

  // 1. Open path + <line> inheriting group stroke with round cap & round join
  const strokedCalligraphySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
    <g stroke="#000" stroke-width="60" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M 200 200 L 200 700 L 650 700" />
      <line x1="150" y1="450" x2="550" y2="450" stroke-linecap="square" />
    </g>
  </svg>`;
  const openAnalysis = inspectAndNormalizeSvg(strokedCalligraphySvg, alef, project.metrics, {
    autoFitToMetrics: false,
    preserveExistingMetrics: false,
  });
  assert.equal(openAnalysis.ok, true);
  assert.equal(openAnalysis.hasStrokes, true);
  assert.equal(openAnalysis.strokesExpanded, true);
  assert.equal(openAnalysis.openContourCount, 0);
  assert.equal(openAnalysis.warnings.length, 0);
  assert.ok(openAnalysis.boundsInFontUnits);
  // Bounding width spans round cap/square cap around x=120..680 -> ~560 font units
  assert.ok(openAnalysis.boundsInFontUnits.width >= 530);

  // 2. Closed <rect> with stroke-only produces clean outer CCW + inner CW counter ring
  const hollowRingSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
    <rect x="200" y="200" width="400" height="400" fill="none" stroke="#111" stroke-width="60" stroke-linejoin="miter" />
  </svg>`;
  const ringAnalysis = inspectAndNormalizeSvg(hollowRingSvg, beh, project.metrics, {
    autoFitToMetrics: false,
    preserveExistingMetrics: false,
  });
  assert.equal(ringAnalysis.ok, true);
  assert.equal(ringAnalysis.strokesExpanded, true);
  const ringWinding = analyzeGlyphWinding(ringAnalysis.normalizedPathData);
  assert.equal(ringWinding.outerCount, 1);
  assert.equal(ringWinding.counterCount, 1);
  assert.equal(ringWinding.conflictCount, 0);
  assert.equal(ringWinding.overlappingContourCount, 0);

  // 3. Combined fill + stroke unites cleanly into a single larger closed box without overlaps
  const fillAndStrokeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
    <rect x="300" y="300" width="200" height="200" fill="#000" stroke="#000" stroke-width="40" />
  </svg>`;
  const bothAnalysis = inspectAndNormalizeSvg(fillAndStrokeSvg, beh, project.metrics, {
    autoFitToMetrics: false,
    preserveExistingMetrics: false,
  });
  assert.equal(bothAnalysis.ok, true);
  assert.equal(bothAnalysis.strokesExpanded, true);
  assert.ok(bothAnalysis.boundsInFontUnits);
  assert.ok(Math.abs(bothAnalysis.boundsInFontUnits.width - 240) < 1);
  const bothWinding = analyzeGlyphWinding(bothAnalysis.normalizedPathData);
  assert.equal(bothWinding.outerCount, 1);
  assert.equal(bothWinding.counterCount, 0);
  assert.equal(bothWinding.overlappingContourCount, 0);
});

test('sanitizer strictly rejects scripts, event handlers, foreignObject, raster images, and external URLs', () => {
  const project = createFontProject({
    familyName: 'Security Test',
    styleName: 'Regular',
    designer: 'Designer',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  const beh = project.glyphs.find((g) => g.productionName === 'beh');
  assert.ok(beh);

  const scriptRes = inspectAndNormalizeSvg(UNSAFE_SCRIPT_SVG, beh, project.metrics);
  assert.equal(scriptRes.ok, false);
  assert.ok(scriptRes.errors.some((e) => /script/i.test(e)));
  assert.ok(scriptRes.errors.some((e) => /foreignobject/i.test(e)));
  assert.ok(scriptRes.errors.some((e) => /onload/i.test(e)));

  const rasterRes = inspectAndNormalizeSvg(UNSAFE_RASTER_AND_EXTERNAL_SVG, beh, project.metrics);
  assert.equal(rasterRes.ok, false);
  assert.ok(rasterRes.errors.some((e) => /image/i.test(e)));
});

test('integration: import -> failed replacement preserves valid artwork -> replace preserving metrics -> save & reopen', async () => {
  const repo = new MemoryProjectRepository();
  const project = createFontProject({
    familyName: 'Vertical Slice Font',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });

  const targetIdx = project.glyphs.findIndex((g) => g.productionName === 'beh.medi');
  assert.ok(targetIdx >= 0);

  // 1. Import valid SVG (filename deliberately unrelated to prove slot owns identity)
  const initialSlot = {
    ...project.glyphs[targetIdx],
    notes: 'Preserve this note',
    metrics: { ...project.glyphs[targetIdx].metrics, advanceWidth: 740, leftSideBearing: 65 },
  };
  const firstAnalysis = inspectAndNormalizeSvg(VALID_BEH_SVG, initialSlot, project.metrics);
  assert.equal(firstAnalysis.ok, true);
  const firstPatch = buildGlyphImportPatch(
    firstAnalysis,
    'random_illustrator_export_042.svg',
    initialSlot,
    project.metrics,
    false,
  );
  const importedSlot = { ...initialSlot, ...firstPatch };
  assert.equal(importedSlot.productionName, 'beh.medi');
  assert.equal(importedSlot.status, 'imported');
  assert.ok(importedSlot.asset);

  // Set custom advance width after initial import
  importedSlot.metrics = { ...importedSlot.metrics, advanceWidth: 810 };

  // 2. Attempt replacement with unsafe SVG -> must fail and leave importedSlot untouched
  const failedReplacement = inspectAndNormalizeSvg(UNSAFE_SCRIPT_SVG, importedSlot, project.metrics);
  assert.equal(failedReplacement.ok, false);
  assert.throws(() =>
    buildGlyphImportPatch(failedReplacement, 'bad.svg', importedSlot, project.metrics, true),
  );
  assert.equal(importedSlot.asset?.originalFilename, 'random_illustrator_export_042.svg');

  // 3. Replace with second valid SVG while preserving existing metrics & notes
  const secondAnalysis = inspectAndNormalizeSvg(VALID_SIMPLE_RECT_SVG, importedSlot, project.metrics);
  assert.equal(secondAnalysis.ok, true);
  const replacePatch = buildGlyphImportPatch(
    secondAnalysis,
    'beh_v2_clean.svg',
    importedSlot,
    project.metrics,
    true,
  );
  const replacedSlot = { ...importedSlot, ...replacePatch };
  assert.equal(replacedSlot.productionName, 'beh.medi');
  assert.equal(replacedSlot.notes, 'Preserve this note');
  assert.equal(replacedSlot.metrics.advanceWidth, 810, 'Replacing artwork must preserve slot metrics when selected');
  assert.equal(replacedSlot.asset?.originalFilename, 'beh_v2_clean.svg');

  // 4. Persist to repository and reload
  project.glyphs[targetIdx] = replacedSlot;
  await repo.saveProject(project);

  const reloaded = await repo.loadAll();
  const restoredProject = reloaded.projects.find((p) => p.id === project.id);
  assert.ok(restoredProject);
  const restoredSlot = restoredProject.glyphs.find((g) => g.productionName === 'beh.medi');
  assert.equal(restoredSlot?.asset?.originalFilename, 'beh_v2_clean.svg');
  assert.equal(restoredSlot?.metrics.advanceWidth, 810);
  assert.equal(restoredSlot?.notes, 'Preserve this note');
});

test('XML scanner parses quoted ">" characters and <style> CSS ">" combinators cleanly', () => {
  const project = createFontProject({
    familyName: 'Parser Hardening Test',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  const alef = project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alef);

  const complexSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 200" data-expr="a > b" data-alt='x > y'>
  <style type="text/css"><![CDATA[
    svg > g > path.st0 { fill: #000; }
  ]]></style>
  <g data-note="w > 0">
    <path d="M 10 20 H 50 V 180 H 10 Z" fill="#000" />
  </g>
</svg>`;

  const analysis = inspectAndNormalizeSvg(complexSvg, alef, project.metrics);
  assert.equal(analysis.ok, true, `Unexpected SVG parse errors: ${analysis.errors.join('; ')}`);
  assert.equal(analysis.pathCount, 1);
  assert.ok(analysis.boundsInFontUnits);
});

test('inherited fill-rule="evenodd" converts same-direction cutouts into nonzero contours and compiles cleanly to OTF/TTF', () => {
  const project = createFontProject({
    familyName: 'EvenOdd Inherit Test',
    styleName: 'Regular',
    designer: 'Studio',
    foundry: '',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  assert.ok(alef);

  const inheritedEvenOddSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" fill-rule="evenodd">
    <g>
      <path d="M 100 100 L 500 100 L 500 500 L 100 500 Z M 200 200 L 400 200 L 400 400 L 200 400 Z" />
    </g>
  </svg>`;

  const analysis = inspectAndNormalizeSvg(inheritedEvenOddSvg, alef, project.metrics);
  assert.equal(analysis.ok, true);
  assert.equal(analysis.sourceFillRule, 'evenodd');
  assert.equal(analysis.evenOddConverted, true);
  assert.equal(analysis.fillRule, 'nonzero');
  assert.equal(analysis.warnings.some((w) => /even-odd/i.test(w)), false);

  const patch = buildGlyphImportPatch(analysis, 'evenodd-donut.svg', alef, project.metrics, false);
  const alefIdx = project.glyphs.findIndex((g) => g.id === alef.id);
  project.glyphs[alefIdx] = { ...alef, ...patch, status: 'ready' };

  for (const format of ['otf', 'ttf'] as const) {
    const compiled = compileLocalFont(project, { format });
    assert.ok(compiled.bytes.byteLength > 200);
    const winding = analyzeGlyphWinding(project.glyphs[alefIdx].asset!.normalizedPathData);
    assert.equal(winding.outerCount, 1);
    assert.equal(winding.counterCount, 1);
    assert.equal(winding.conflictCount, 0);
    assert.equal(winding.overlappingContourCount, 0);
  }
});
