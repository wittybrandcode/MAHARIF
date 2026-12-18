import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import { compileLocalFont } from '../localFontCompiler';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { runVariableFontSmokeAudit } from '../validation/binarySmokeAudit';
import { buildWebfontKitAsync } from '../webfontKit';
import { generateVariableMastersFromSpines } from './spineMasterGenerator';
import {
  compileLocalVariableFont,
  compileLocalVariableFontAsync,
} from './variableFontCompiler';

function createVariableStarterProject() {
  const starter = createSampleDemoFontProject();
  const synced = generateVariableMastersFromSpines(starter);
  return synced.project;
}

test('V5.4 — runVariableFontSmokeAudit passes all checks on compiled Variable .TTF with HarfBuzz WASM', async () => {
  const project = createVariableStarterProject();
  const compiled = compileLocalVariableFont(project, { format: 'vf-ttf' });

  const report = await runVariableFontSmokeAudit(
    compiled.bytes,
    project,
    (bytes, text, opts) => shapeTextWithLocalHarfBuzz(bytes, text, opts),
    { locale: 'en', formatLabel: 'VF-TTF' },
  );

  assert.equal(report.failCount, 0, `Unexpected VF-TTF smoke failures: ${JSON.stringify(report.checks)}`);
  assert.equal(report.checks.length, 4);

  const byId = new Map(report.checks.map((c) => [c.id, c]));
  assert.equal(byId.get('vf_tables')?.status, 'pass');
  assert.equal(byId.get('vf_fvar_axes')?.status, 'pass');
  assert.equal(byId.get('vf_gdef_varstore')?.status, 'pass');
  assert.equal(byId.get('vf_hb_variations')?.status, 'pass');
  assert.match(byId.get('vf_hb_variations')?.detailEn ?? '', /\(300\).*\(400\).*\(900\)/);
});

test('V5.4 — runVariableFontSmokeAudit passes on compiled Variable .WOFF2 (decoded + HarfBuzz WASM)', async () => {
  const project = createVariableStarterProject();
  const compiled = await compileLocalVariableFontAsync(project, { format: 'vf-woff2' });

  const report = await runVariableFontSmokeAudit(
    compiled.bytes,
    project,
    (bytes, text, opts) => shapeTextWithLocalHarfBuzz(bytes, text, opts),
    { locale: 'ar', formatLabel: 'VF-WOFF2' },
  );

  assert.equal(report.failCount, 0, `Unexpected VF-WOFF2 smoke failures: ${JSON.stringify(report.checks)}`);
  assert.equal(report.passCount, 4);
});

test('V5.4 — runVariableFontSmokeAudit cleanly flags static .TTF missing variable tables', async () => {
  const project = createVariableStarterProject();
  const staticTtf = compileLocalFont(project, { format: 'ttf' });

  const report = await runVariableFontSmokeAudit(
    staticTtf.bytes,
    project,
    (bytes, text, opts) => shapeTextWithLocalHarfBuzz(bytes, text, opts),
    { locale: 'en', formatLabel: 'STATIC-TTF' },
  );

  assert.ok(report.failCount >= 1);
  const tablesCheck = report.checks.find((c) => c.id === 'vf_tables');
  assert.equal(tablesCheck?.status, 'fail');
  assert.ok(
    report.issues.some((issue) => issue.code === 'VF_TABLES_MISSING'),
    `Expected VF_TABLES_MISSING issue, got: ${JSON.stringify(report.issues)}`,
  );
});

test('V5.3 — buildWebfontKitAsync bundles -vf.woff2, -vf.ttf, variable @font-face CSS, and interactive weight slider HTML', async () => {
  const project = createVariableStarterProject();
  const kit = await buildWebfontKitAsync(project, { includeVariableFont: true });

  assert.ok(kit.vfWoff2Result, 'Expected vfWoff2Result on VF-enabled webfont kit');
  assert.ok(kit.vfTtfResult, 'Expected vfTtfResult on VF-enabled webfont kit');
  assert.ok(kit.vfWoff2Result.bytes.byteLength > 200);
  assert.ok(kit.vfTtfResult.bytes.byteLength > 200);

  const unzipped = unzipSync(kit.zipBytes);
  const zipPaths = Object.keys(unzipped);
  assert.ok(zipPaths.some((p) => p.endsWith('-vf.woff2')), `Expected -vf.woff2 in ZIP: ${zipPaths.join(', ')}`);
  assert.ok(zipPaths.some((p) => p.endsWith('-vf.ttf')), `Expected -vf.ttf in ZIP: ${zipPaths.join(', ')}`);

  assert.match(kit.stylesheetCss, /format\('woff2-variations'\)/);
  assert.match(kit.stylesheetCss, /font-weight:\s*300 900;/);
  assert.match(kit.specimenHtml, /id="weightRange"/);
  assert.match(kit.specimenHtml, /fontVariationSettings/);
});
