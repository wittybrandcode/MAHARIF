import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { inspectFontBinaryAsync } from '../fontBinaryImporter';
import { compileLocalFont, compileLocalFontAsync } from '../localFontCompiler';
import { createStarterProject } from '../projectFactory';
import { inspectAndNormalizeSvg } from '../svgImporter';
import type { FontProject } from '../types';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import {
  decodeWoff2ToSfnt,
  encodeWoff2FromSfnt,
  isSfntMagic,
  isWoff2Magic,
} from './woff2Codec';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

function createWoff2RoundTripProject(): FontProject {
  const project = createStarterProject();
  project.metadata.familyName = 'Maharif Woff2';
  project.metadata.styleName = 'Regular';

  const boxSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 160 120 L 440 120 L 440 720 L 160 720 Z"/></svg>';

  const targets = [
    'alef',
    'alef.fina',
    'beh',
    'beh.init',
    'beh.fina',
    'hah',
    'hah.medi',
    'lam',
    'lam.init',
    'lam_alef',
    'lam_alef.fina',
    'fatha',
  ];

  for (const name of targets) {
    const slot = project.glyphs.find((g) => g.productionName === name)!;
    const parsed = inspectAndNormalizeSvg(boxSvg, slot, project.metrics);
    assert.equal(parsed.ok, true);
    slot.asset = {
      id: `asset_${name}`,
      originalFilename: `${name}.svg`,
      importedAt: new Date().toISOString(),
      rawSvg: boxSvg,
      normalizedPathData: parsed.normalizedPathData,
      fillRule: 'nonzero',
      viewBox: parsed.viewBox,
      boundsInFontUnits: parsed.boundsInFontUnits!,
      warnings: [],
    };
    slot.status = 'ready';
  }

  project.kerningPairs = [{ id: 'k1', rightGlyph: 'alef', leftGlyph: 'beh', value: -55 }];
  return project;
}

test('WOFF2 codec compresses compiled TTF smaller than raw SFNT/WOFF1 and round-trips cleanly', async () => {
  const project = createWoff2RoundTripProject();
  const builtTtf = compileLocalFont(project, { format: 'ttf' });
  const builtWoff = compileLocalFont(project, { format: 'woff' });
  const builtWoff2 = await compileLocalFontAsync(project, { format: 'woff2' });

  assert.equal(builtWoff2.format, 'woff2');
  assert.ok(builtWoff2.filename.endsWith('-local.woff2'));
  assert.equal(isWoff2Magic(builtWoff2.bytes), true);
  assert.deepEqual(Array.from(builtWoff2.bytes.subarray(0, 4)), [0x77, 0x4f, 0x46, 0x32]);
  assert.ok(
    builtWoff2.bytes.byteLength < builtTtf.bytes.byteLength,
    `Expected WOFF2 (${builtWoff2.bytes.byteLength}B) < TTF (${builtTtf.bytes.byteLength}B)`,
  );
  assert.ok(
    builtWoff2.bytes.byteLength <= builtWoff.bytes.byteLength,
    `Expected WOFF2 (${builtWoff2.bytes.byteLength}B) <= WOFF1 (${builtWoff.bytes.byteLength}B)`,
  );

  // Decompress back to SFNT and verify opentype.js + HarfBuzz shaping
  const sfntBytes = await decodeWoff2ToSfnt(builtWoff2.bytes);
  assert.equal(isSfntMagic(sfntBytes), true);
  const sfntAb = sfntBytes.buffer.slice(
    sfntBytes.byteOffset,
    sfntBytes.byteOffset + sfntBytes.byteLength,
  ) as ArrayBuffer;
  const parsed = opentype.parse(sfntAb);
  assert.equal(parsed.glyphs.length, builtTtf.glyphCount);
  assert.ok(parsed.tables.gdef, 'Round-tripped WOFF2 must preserve GDEF');
  assert.ok(parsed.tables.gpos, 'Round-tripped WOFF2 must preserve GPOS');

  const shaped = await shapeTextWithLocalHarfBuzz(builtWoff2.bytes, 'لا بحب');
  assert.deepEqual(
    shaped.glyphs.map((g) => g.glyphName),
    ['beh.fina', 'hah.medi', 'beh.init', 'space', 'lam_alef'],
  );

  // Re-import via inspectFontBinaryAsync
  const imported = await inspectFontBinaryAsync(builtWoff2.arrayBuffer, builtWoff2.filename);
  assert.equal(imported.ok, true);
  assert.equal(imported.outlineFormat, 'truetype');
  assert.ok(imported.counts.totalMatched >= 10);
  assert.ok(imported.warnings.some((w) => /WOFF 2\.0/i.test(w)));
});

test('WOFF2 codec validates headers and sync compileLocalFont rejects format woff2 with actionable message', async () => {
  const project = createWoff2RoundTripProject();
  assert.throws(
    () => compileLocalFont(project, { format: 'woff2' }),
    /compileLocalFontAsync/i,
  );

  await assert.rejects(() => encodeWoff2FromSfnt(new Uint8Array(0)), /empty/i);
  await assert.rejects(() => encodeWoff2FromSfnt(new Uint8Array([1, 2, 3, 4])), /Invalid SFNT/i);
  await assert.rejects(() => decodeWoff2ToSfnt(new Uint8Array([0x00, 0x01, 0x00, 0x00])), /Invalid WOFF2/i);
});
