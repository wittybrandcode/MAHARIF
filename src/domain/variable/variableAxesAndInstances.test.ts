import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { parseSfntContainer } from '../sfntTableWriters';
import { generateVariableMastersFromSpines } from './spineMasterGenerator';
import {
  configureVariableAxes,
  DEFAULT_MASTER_IDS,
  hasContrastAxis,
  hasKashidaAxis,
  hasWidthAxis,
  KASHIDA_MASTER_IDS,
  validateVariableFontConfig,
  WIDTH_MASTER_IDS,
} from './variableDesignSpace';
import { compileLocalVariableFont } from './variableFontCompiler';

test('configureVariableAxes composably toggles CNTR, wdth, and KASH while preserving manual overrides and custom instances', () => {
  const starter = createSampleDemoFontProject();
  const base = configureVariableAxes(undefined, starter.metrics, {
    enableContrast: false,
    enableWidth: false,
    enableKashida: false,
  });
  assert.deepEqual(
    base.axes.map((a) => a.tag),
    ['wght'],
  );
  assert.equal(base.masters.length, 4);

  // Inject a manual override layer & custom instance on Light master
  const light = base.masters.find((m) => m.id === DEFAULT_MASTER_IDS.light)!;
  light.sourceMode = 'manual_override';
  light.glyphLayers.custom_test = {
    glyphId: 'custom_test',
    source: 'manual_override',
    advanceWidth: 512,
    leftSideBearing: 20,
    anchors: [],
  };
  base.instances.push({
    id: 'inst_custom_brand',
    nameEn: 'Brand Display',
    nameAr: 'عرض العلامة',
    postScriptSuffix: 'BrandDisplay',
    coordinates: { wght: 650 },
    weightClass: 650,
  });

  // Enable wdth + KASH
  const withWidthKash = configureVariableAxes(base, starter.metrics, {
    enableWidth: true,
    enableKashida: true,
  });
  assert.equal(hasContrastAxis(withWidthKash), false);
  assert.equal(hasWidthAxis(withWidthKash), true);
  assert.equal(hasKashidaAxis(withWidthKash), true);
  assert.ok(withWidthKash.masters.some((m) => m.id === WIDTH_MASTER_IDS.condensed));
  assert.ok(withWidthKash.masters.some((m) => m.id === WIDTH_MASTER_IDS.expanded));
  assert.ok(withWidthKash.masters.some((m) => m.id === KASHIDA_MASTER_IDS.elongated));
  assert.equal(validateVariableFontConfig(withWidthKash).ok, true);

  // Manual override layer & custom instance survived and got default wdth/KASH coords
  const preservedLight = withWidthKash.masters.find((m) => m.id === DEFAULT_MASTER_IDS.light)!;
  assert.equal(preservedLight.sourceMode, 'manual_override');
  assert.equal(preservedLight.glyphLayers.custom_test?.advanceWidth, 512);
  const preservedInst = withWidthKash.instances.find((i) => i.id === 'inst_custom_brand')!;
  assert.deepEqual(preservedInst.coordinates, { wght: 650, wdth: 100, KASH: 0 });

  // Enable CNTR too (all 4 axes!)
  const allFour = configureVariableAxes(withWidthKash, starter.metrics, {
    enableContrast: true,
  });
  assert.deepEqual(
    allFour.axes.map((a) => a.tag),
    ['wght', 'CNTR', 'wdth', 'KASH'],
  );
  assert.equal(allFour.masters.length, 13); // 4 wght + 6 CNTR + 2 wdth + 1 KASH
  assert.equal(validateVariableFontConfig(allFour).ok, true);
});

test('compileLocalVariableFont emits valid fvar/STAT/gvar/HVAR with 4 active axes (wght + CNTR + wdth + KASH)', () => {
  const starter = createSampleDemoFontProject();
  const generated = generateVariableMastersFromSpines(starter, {
    enableContrastAxis: true,
    enableWidthAxis: true,
    enableKashidaAxis: true,
  });

  assert.equal(generated.summary.incompatibleGlyphIds.length, 0);
  const vf = compileLocalVariableFont(generated.project, { format: 'vf-ttf' });
  assert.ok(vf.bytes.byteLength > 5000);
  assert.ok(vf.tables.includes('fvar'));
  assert.ok(vf.tables.includes('STAT'));
  assert.ok(vf.tables.includes('gvar'));
  assert.ok(vf.tables.includes('HVAR'));
  assert.equal(vf.variableGlyphCount > 20, true);

  // Inspect fvar binary header directly: axisCount must be 4
  const parsed = parseSfntContainer(vf.bytes);
  const fvar = parsed.tables.get('fvar');
  assert.ok(fvar);
  const view = new DataView(fvar.buffer, fvar.byteOffset, fvar.byteLength);
  const axisCount = view.getUint16(8, false);
  const instanceCount = view.getUint16(12, false);
  assert.equal(axisCount, 4);
  assert.ok(instanceCount >= 10);

  const axisTags: string[] = [];
  for (let i = 0; i < axisCount; i += 1) {
    const off = 16 + i * 20;
    axisTags.push(
      String.fromCharCode(
        view.getUint8(off),
        view.getUint8(off + 1),
        view.getUint8(off + 2),
        view.getUint8(off + 3),
      ),
    );
  }
  assert.deepEqual(axisTags, ['wght', 'CNTR', 'wdth', 'KASH']);
});
