import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { createSampleDemoFontProject } from '../starterSampleProject';
import {
  compileStaticInstance,
  compileStaticInstanceAsync,
  instantiateStaticProjectAtCoords,
  ttfContoursToSvgPaths,
} from './staticInstanceExporter';
import { generateVariableMastersFromSpines } from './spineMasterGenerator';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function buildStarterVariableProject(opts?: {
  enableContrastAxis?: boolean;
  enableWidthAxis?: boolean;
  enableKashidaAxis?: boolean;
}) {
  const starter = createSampleDemoFontProject();
  const generated = generateVariableMastersFromSpines(starter, opts);
  return generated.project;
}

test('ttfContoursToSvgPaths converts on-curve and implicit midpoint off-curve points cleanly', () => {
  const paths = ttfContoursToSvgPaths([
    [
      { x: 0, y: 0, onCurve: false },
      { x: 100, y: 200, onCurve: false },
      { x: 200, y: 0, onCurve: true },
    ],
  ]);
  assert.equal(paths.length, 1);
  assert.ok(paths[0].startsWith('M '));
  assert.ok(paths[0].includes('Q '));
  assert.ok(paths[0].endsWith('Z'));
});

test('instantiateStaticProjectAtCoords does not mutate source project and clears variableFont', () => {
  const vfProject = buildStarterVariableProject({
    enableWidthAxis: true,
    enableKashidaAxis: true,
  });
  const beforeJson = JSON.stringify({
    styleName: vfProject.metadata.styleName,
    vfEnabled: vfProject.variableFont?.enabled,
    axes: vfProject.variableFont?.axes.map((a) => a.tag),
    firstAdv: vfProject.glyphs.find((g) => g.form === 'initial' && g.asset)?.metrics.advanceWidth,
  });

  const staticProj = instantiateStaticProjectAtCoords(
    vfProject,
    { wght: 600, wdth: 125, KASH: 0 },
    { styleName: 'SemiBold Expanded' },
  );

  assert.equal(staticProj.variableFont, undefined);
  assert.equal(staticProj.metadata.styleName, 'SemiBoldExpanded');

  const afterJson = JSON.stringify({
    styleName: vfProject.metadata.styleName,
    vfEnabled: vfProject.variableFont?.enabled,
    axes: vfProject.variableFont?.axes.map((a) => a.tag),
    firstAdv: vfProject.glyphs.find((g) => g.form === 'initial' && g.asset)?.metrics.advanceWidth,
  });
  assert.equal(afterJson, beforeJson, 'Source project must remain completely unmutated');
});

test('static instance interpolation responds monotonically to wght, wdth, and KASH axes', () => {
  const vfProject = buildStarterVariableProject({
    enableWidthAxis: true,
    enableKashidaAxis: true,
  });

  const regular = instantiateStaticProjectAtCoords(vfProject, {
    wght: 400,
    wdth: 100,
    KASH: 0,
  });
  const condensed = instantiateStaticProjectAtCoords(vfProject, {
    wght: 400,
    wdth: 75,
    KASH: 0,
  });
  const expanded = instantiateStaticProjectAtCoords(vfProject, {
    wght: 400,
    wdth: 125,
    KASH: 0,
  });
  const elongated = instantiateStaticProjectAtCoords(vfProject, {
    wght: 400,
    wdth: 100,
    KASH: 100,
  });

  const regMed = regular.glyphs.find((g) => g.form === 'medial' && g.asset);
  const conMed = condensed.glyphs.find((g) => g.id === regMed?.id);
  const expMed = expanded.glyphs.find((g) => g.id === regMed?.id);
  const kashMed = elongated.glyphs.find((g) => g.id === regMed?.id);

  assert.ok(regMed && conMed && expMed && kashMed);
  assert.ok(
    conMed.metrics.advanceWidth < regMed.metrics.advanceWidth,
    `Condensed (${conMed.metrics.advanceWidth}) should be narrower than Regular (${regMed.metrics.advanceWidth})`,
  );
  assert.ok(
    expMed.metrics.advanceWidth > regMed.metrics.advanceWidth,
    `Expanded (${expMed.metrics.advanceWidth}) should be wider than Regular (${regMed.metrics.advanceWidth})`,
  );
  assert.ok(
    kashMed.metrics.advanceWidth > regMed.metrics.advanceWidth,
    `Kashida elongated (${kashMed.metrics.advanceWidth}) should be wider than Regular (${regMed.metrics.advanceWidth})`,
  );

  // Marks must always keep advanceWidth === 0 even at max wdth/KASH
  const regMark = expanded.glyphs.find((g) => g.form === 'mark');
  if (regMark) {
    assert.equal(regMark.metrics.advanceWidth, 0);
  }
});

test('compileStaticInstance emits valid standalone static TTF, OTF, and WOFF2 binaries with no fvar/gvar', async () => {
  const vfProject = buildStarterVariableProject({
    enableWidthAxis: true,
    enableKashidaAxis: true,
  });

  const ttf = compileStaticInstance(
    vfProject,
    { wght: 600, wdth: 100, KASH: 0 },
    { format: 'ttf', styleName: 'SemiBold' },
  );
  assert.ok(ttf.bytes.byteLength > 2000);
  assert.equal(ttf.tables.includes('fvar'), false);
  assert.equal(ttf.tables.includes('gvar'), false);
  assert.equal(ttf.tables.includes('glyf'), true);
  assert.ok(ttf.postScriptName.endsWith('SemiBold'));
  const parsedTtf = opentype.parse(ttf.arrayBuffer);
  assert.ok(parsedTtf.glyphs.length > 20);

  const otf = compileStaticInstance(
    vfProject,
    { wght: 600, wdth: 100, KASH: 0 },
    { format: 'otf', styleName: 'SemiBold' },
  );
  assert.ok(otf.bytes.byteLength > 2000);
  assert.equal(otf.tables.includes('fvar'), false);
  assert.equal(otf.tables.includes('CFF '), true);

  const woff2 = await compileStaticInstanceAsync(
    vfProject,
    { wght: 700, wdth: 125, KASH: 0 },
    { format: 'woff2', styleName: 'Bold Expanded' },
  );
  assert.ok(woff2.bytes.byteLength > 1000);
  assert.equal(woff2.format, 'woff2');
  assert.equal(
    String.fromCharCode(woff2.bytes[0], woff2.bytes[1], woff2.bytes[2], woff2.bytes[3]),
    'wOF2',
  );
});
