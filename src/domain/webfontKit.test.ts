import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import * as opentypeNamespace from 'opentype.js';
import { createStarterProject } from './projectFactory';
import { inspectAndNormalizeSvg } from './svgImporter';
import { decodeWoff2ToSfnt, isWoff2Magic } from './sfnt/woff2Codec';
import {
  buildWebfontKit,
  buildWebfontKitAsync,
  compileAllLocalFormats,
  compileAllLocalFormatsAsync,
} from './webfontKit';
import type { FontProject } from './types';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function createWebfontTestProject(): FontProject {
  const project = createStarterProject();
  project.metadata.familyName = 'Maharif Naskh';
  project.metadata.styleName = 'Bold';
  project.metadata.designer = 'Toufik';

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 180 140 L 380 140 L 380 760 L 180 760 Z"/></svg>';
  for (const name of ['alef', 'alef.fina', 'beh', 'beh.init', 'fatha']) {
    const slot = project.glyphs.find((g) => g.productionName === name)!;
    const analysis = inspectAndNormalizeSvg(svg, slot, project.metrics);
    assert.equal(analysis.ok, true);
    slot.asset = {
      id: `asset_${name}`,
      originalFilename: `${name}.svg`,
      importedAt: new Date().toISOString(),
      rawSvg: svg,
      normalizedPathData: analysis.normalizedPathData,
      fillRule: 'nonzero',
      viewBox: analysis.viewBox,
      boundsInFontUnits: analysis.boundsInFontUnits!,
      warnings: [],
    };
    slot.status = 'ready';
  }

  project.glyphs.find((g) => g.productionName === 'alef')!.anchors = [
    { id: 'a1', name: 'top', anchorClass: 'top', x: 240, y: 740 },
  ];
  project.glyphs.find((g) => g.productionName === 'fatha')!.anchors = [
    { id: 'a2', name: '_top', anchorClass: 'mark_top', x: 160, y: 610 },
  ];
  project.kerningPairs = [{ id: 'k1', rightGlyph: 'alef', leftGlyph: 'beh', value: -45 }];
  return project;
}

test('compileAllLocalFormats returns OTF, TTF, and WOFF with synchronized glyph/GSUB/GPOS counts', () => {
  const project = createWebfontTestProject();
  const res = compileAllLocalFormats(project, { includeGpos: true, includeLegacyKern: true });

  assert.equal(res.otf.format, 'otf');
  assert.equal(res.ttf.format, 'ttf');
  assert.equal(res.woff.format, 'woff');

  assert.equal(res.otf.outlinedCount, res.ttf.outlinedCount);
  assert.equal(res.ttf.outlinedCount, res.woff.outlinedCount);
  assert.equal(res.otf.gsubRulesCount, res.ttf.gsubRulesCount);
  assert.deepEqual(res.otf.gpos.features, ['kern', 'mark']);
  assert.deepEqual(res.ttf.gpos.features, ['kern', 'mark']);
  assert.deepEqual(res.woff.gpos.features, ['kern', 'mark']);
});

test('buildWebfontKit creates a valid ZIP with .woff, .ttf, .otf, stylesheet.css, specimen.html, and README.txt', () => {
  const project = createWebfontTestProject();
  const kit = buildWebfontKit(project, { includeGpos: true, includeLegacyKern: true });

  assert.equal(kit.filename, 'maharif-naskh-bold-webfont-kit.zip');
  assert.equal(kit.zipBytes[0], 0x50);
  assert.equal(kit.zipBytes[1], 0x4b);

  const unzipped = unzipSync(kit.zipBytes);
  const entryNames = Object.keys(unzipped);
  assert.ok(entryNames.includes('stylesheet.css'));
  assert.ok(entryNames.includes('specimen.html'));
  assert.ok(entryNames.includes('README.txt'));
  assert.ok(entryNames.includes('fonts/maharif-naskh-bold-local.woff'));
  assert.ok(entryNames.includes('fonts/maharif-naskh-bold-local.ttf'));
  assert.ok(entryNames.includes('fonts/maharif-naskh-bold-local.otf'));

  const css = strFromU8(unzipped['stylesheet.css']);
  assert.ok(css.includes("@font-face"));
  assert.ok(css.includes("font-family: 'Maharif Naskh';"));
  assert.ok(css.includes('font-weight: 700;'));
  assert.ok(css.includes("./fonts/maharif-naskh-bold-local.woff"));
  assert.ok(css.includes("./fonts/maharif-naskh-bold-local.ttf"));
  assert.equal(css.includes('"init" 1'), false);
  assert.equal(css.includes('"medi" 1'), false);
  assert.equal(css.includes('"fina" 1'), false);
  assert.ok(css.includes('"rlig" 1, "kern" 1, "mark" 1, "mkmk" 1'));

  const html = strFromU8(unzipped['specimen.html']);
  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes('href="./stylesheet.css"'));
  assert.ok(html.includes('Maharif Naskh Bold'));
  assert.equal(html.includes('"init" 1'), false);
  assert.equal(html.includes('"medi" 1'), false);
  assert.equal(html.includes('"fina" 1'), false);

  // Verify bundled binaries inside ZIP parse cleanly with opentype.js
  for (const fontPath of [
    'fonts/maharif-naskh-bold-local.woff',
    'fonts/maharif-naskh-bold-local.ttf',
    'fonts/maharif-naskh-bold-local.otf',
  ]) {
    const u8 = unzipped[fontPath];
    const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
    const parsed = opentype.parse(ab);
    assert.ok(parsed.glyphs.length >= 5, `${fontPath} must parse with >=5 glyphs`);
    assert.ok(parsed.tables.gdef, `${fontPath} must include GDEF`);
    assert.ok(parsed.tables.gpos, `${fontPath} must include GPOS`);
  }
});

test('buildWebfontKit escapes untrusted metadata in specimen.html and sanitizes CSS font-family', () => {
  const project = createWebfontTestProject();
  project.metadata.familyName = 'Evil\';} <script>alert(1)</script>';
  project.metadata.designer = '<img src=x onerror=alert(1)>';

  const kit = buildWebfontKit(project);
  assert.equal(kit.specimenHtml.includes('<script>alert(1)</script>'), false);
  assert.equal(kit.specimenHtml.includes('<img src=x'), false);
  assert.ok(kit.specimenHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(kit.stylesheetCss.includes("';}"), false);
});

test('buildWebfontKitAsync bundles .woff2 and prioritizes format("woff2") first in stylesheet.css', async () => {
  const project = createWebfontTestProject();
  const matrix = await compileAllLocalFormatsAsync(project, {
    includeGpos: true,
    includeLegacyKern: true,
  });
  assert.equal(matrix.woff2.format, 'woff2');
  assert.equal(isWoff2Magic(matrix.woff2.bytes), true);

  const kit = await buildWebfontKitAsync(project, { includeGpos: true, includeLegacyKern: true });
  assert.ok(kit.woff2Result);
  assert.equal(kit.woff2Result.format, 'woff2');

  const unzipped = unzipSync(kit.zipBytes);
  const woff2Entry = 'fonts/maharif-naskh-bold-local.woff2';
  assert.ok(unzipped[woff2Entry], 'ZIP must contain fonts/maharif-naskh-bold-local.woff2');
  assert.equal(isWoff2Magic(unzipped[woff2Entry]), true);

  const css = strFromU8(unzipped['stylesheet.css']);
  const woff2Idx = css.indexOf("format('woff2')");
  const woffIdx = css.indexOf("format('woff')");
  assert.ok(woff2Idx !== -1, 'stylesheet.css must declare format("woff2")');
  assert.ok(woff2Idx < woffIdx, 'stylesheet.css must prioritize format("woff2") before format("woff")');

  const html = strFromU8(unzipped['specimen.html']);
  assert.ok(html.includes('.WOFF2'));

  const decoded = await decodeWoff2ToSfnt(unzipped[woff2Entry]);
  const parsed = opentype.parse(decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength) as ArrayBuffer);
  assert.ok(parsed.glyphs.length >= 5);
});
