import assert from 'node:assert/strict';
import test from 'node:test';
import { getCoveragePresetConfig } from './arabicInventory';
import { createDefaultFontMetrics } from './fontUnits';
import { classifyDroppedFiles } from './importDropClassifier';
import { createFontProject } from './projectFactory';
import { inspectAndNormalizeSvg } from './svgImporter';

test('inspectAndNormalizeSvg aligns standard SVG to Baseline=0 & UPM and optionally reduces redundant nodes cleanly', () => {
  const project = createFontProject({
    familyName: 'Test Sans',
    styleName: 'Regular',
    designer: 'Test Designer',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('standard_arabic'),
  });
  const alef = project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alef, 'Expected alef glyph in starter project');

  // Rectangular stem with redundant intermediate collinear & duplicate points along vertical edges
  const denseSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
    <path d="M 40 40 L 120 40 L 120 100 L 120 180 L 120 260 L 120 340 L 120 340 L 80 340 L 40 340 L 40 240 L 40 140 Z" fill="#000"/>
  </svg>`;

  const rawAnalysis = inspectAndNormalizeSvg(denseSvg, alef, project.metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: false,
    simplifyRedundantNodes: false,
  });
  assert.equal(rawAnalysis.ok, true);
  assert.ok(rawAnalysis.boundsInFontUnits);
  assert.equal(Math.round(rawAnalysis.boundsInFontUnits.minY), project.metrics.baseline);
  assert.equal(Math.round(rawAnalysis.boundsInFontUnits.height), project.metrics.arabicBodyHeight);
  assert.ok(rawAnalysis.nodeCount >= 9, `Expected >= 9 nodes before simplification, got ${rawAnalysis.nodeCount}`);
  assert.equal(rawAnalysis.nodesReduced, 0);

  const simplifiedAnalysis = inspectAndNormalizeSvg(denseSvg, alef, project.metrics, {
    autoFitToMetrics: true,
    preserveExistingMetrics: false,
    simplifyRedundantNodes: true,
  });
  assert.equal(simplifiedAnalysis.ok, true);
  assert.ok(simplifiedAnalysis.boundsInFontUnits);
  assert.ok(
    simplifiedAnalysis.nodesReduced > 0 && simplifiedAnalysis.nodeCount < rawAnalysis.nodeCount,
    `Expected redundant nodes to be reduced (${rawAnalysis.nodeCount} -> ${simplifiedAnalysis.nodeCount})`,
  );
  // Geometry bounds & baseline alignment must remain strictly preserved
  assert.ok(
    Math.abs(simplifiedAnalysis.boundsInFontUnits.minY - rawAnalysis.boundsInFontUnits.minY) <= 1,
    'Baseline minY must stay preserved after simplification',
  );
  assert.ok(
    Math.abs(simplifiedAnalysis.boundsInFontUnits.height - rawAnalysis.boundsInFontUnits.height) <= 2,
    'Glyph height must stay preserved after simplification',
  );
  assert.ok(
    Math.abs(simplifiedAnalysis.boundsInFontUnits.width - rawAnalysis.boundsInFontUnits.width) <= 2,
    'Glyph width must stay preserved after simplification',
  );

  // Check 2048 UPM consistency as well
  const metrics2048 = createDefaultFontMetrics(2048);
  const upm2048Analysis = inspectAndNormalizeSvg(denseSvg, alef, metrics2048, {
    autoFitToMetrics: true,
    preserveExistingMetrics: false,
    simplifyRedundantNodes: true,
  });
  assert.equal(upm2048Analysis.ok, true);
  assert.ok(upm2048Analysis.boundsInFontUnits);
  assert.equal(Math.round(upm2048Analysis.boundsInFontUnits.minY), 0);
  assert.equal(Math.round(upm2048Analysis.boundsInFontUnits.height), metrics2048.arabicBodyHeight);
});

test('classifyDroppedFiles routes .svg, .otf/.ttf/.woff2, and tracing images cleanly across Workspace and Inventory', () => {
  // Single OTF/TTF in Workspace or Inventory -> font_binary
  const otfWorkspace = classifyDroppedFiles([{ name: 'Cairo-Regular.otf', type: 'font/otf' }], 'workspace');
  assert.equal(otfWorkspace.kind, 'font_binary');
  assert.equal(otfWorkspace.fontFile.name, 'Cairo-Regular.otf');

  const ttfInventory = classifyDroppedFiles([{ name: 'Amiri.TTF', type: '' }], 'inventory');
  assert.equal(ttfInventory.kind, 'font_binary');
  assert.equal(ttfInventory.fontFile.name, 'Amiri.TTF');

  // Single SVG in Workspace -> single_svg; multiple SVGs in Workspace -> batch_svg
  const oneSvgWs = classifyDroppedFiles([{ name: 'beh.svg', type: 'image/svg+xml' }], 'workspace');
  assert.equal(oneSvgWs.kind, 'single_svg');

  const multiSvgWs = classifyDroppedFiles(
    [{ name: 'beh.svg' }, { name: 'teh.svg' }],
    'workspace',
  );
  assert.equal(multiSvgWs.kind, 'batch_svg');
  assert.equal(multiSvgWs.svgFiles.length, 2);

  // Single SVG dropped on Inventory background -> batch_svg; dropped on specific slot -> single_svg
  const oneSvgInv = classifyDroppedFiles([{ name: 'beh.svg' }], 'inventory');
  assert.equal(oneSvgInv.kind, 'batch_svg');

  const oneSvgSlot = classifyDroppedFiles([{ name: 'beh.svg' }], 'inventory_slot');
  assert.equal(oneSvgSlot.kind, 'single_svg');

  // Tracing image in Workspace -> tracing_image; in Inventory -> unsupported
  const pngWs = classifyDroppedFiles([{ name: 'sketch.png', type: 'image/png' }], 'workspace');
  assert.equal(pngWs.kind, 'tracing_image');

  const pngInv = classifyDroppedFiles([{ name: 'sketch.png', type: 'image/png' }], 'inventory');
  assert.equal(pngInv.kind, 'unsupported');
});
