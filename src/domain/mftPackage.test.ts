import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { getCoveragePresetConfig } from './arabicInventory';
import {
  MFT_FORMAT_ID,
  MFT_SIGNATURE,
  buildMftFilename,
  decodeMftPackage,
  encodeMftPackage,
  inspectMftHeader,
  isMftZipBinary,
  parseAnyProjectFile,
} from './mftPackage';
import { createFontProject } from './projectFactory';
import { serializeProjectArchive } from './serialization';
import { buildGlyphImportPatch, inspectAndNormalizeSvg } from './svgImporter';

function buildRichSampleProject() {
  const project = createFontProject({
    familyName: 'Maharif Kufi',
    styleName: 'SemiBold',
    designer: 'Tariq Al-Qalam',
    foundry: 'MAHARIF',
    version: '1.250',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('arabic_extended'),
  });

  const sampleSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 180 120 L 340 120 L 340 780 L 180 780 Z M 210 240 L 210 660 L 310 660 L 310 240 Z"/></svg>';

  const alefIdx = project.glyphs.findIndex((g) => g.productionName === 'alef');
  assert.ok(alefIdx >= 0);
  const analysis = inspectAndNormalizeSvg(
    sampleSvg,
    project.glyphs[alefIdx],
    project.metrics,
    { autoFitToMetrics: true, preserveExistingMetrics: false },
  );
  assert.equal(analysis.ok, true);
  const patch = buildGlyphImportPatch(
    analysis,
    'alef.svg',
    project.glyphs[alefIdx],
    project.metrics,
    false,
  );
  project.glyphs[alefIdx] = {
    ...project.glyphs[alefIdx],
    ...patch,
    status: 'ready',
    anchors: [
      { id: 'anc_top', name: 'top', anchorClass: 'top', x: 260, y: 840 },
    ],
  };

  project.userGuides = [
    {
      id: 'guide_1',
      orientation: 'horizontal',
      position: 520,
      label: 'Kufi Cap',
      locked: false,
      visible: true,
      scope: 'project',
    },
  ];
  project.kerningPairs = [
    { id: 'kp_1', rightGlyph: 'alef', leftGlyph: 'beh', value: -35 },
  ];
  project.kerningClasses = [
    { id: 'kc_1', name: '@alef_family', members: ['alef', 'alef.fina'] },
  ];
  project.exportConfig = {
    removeOverlapsOnExport: false,
  };

  return project;
}

test('encodeMftPackage and decodeMftPackage preserve full project fidelity and separate SVG sources', () => {
  const project = buildRichSampleProject();
  const encoded = encodeMftPackage(project);

  assert.equal(encoded.filename, 'maharif-kufi-semibold.mft');
  assert.equal(buildMftFilename(project), 'maharif-kufi-semibold.mft');
  assert.equal(isMftZipBinary(encoded.bytes), true);
  assert.equal(encoded.manifest.format, MFT_FORMAT_ID);
  assert.equal(encoded.manifest.signature, MFT_SIGNATURE);
  assert.equal(encoded.manifest.outlinedCount, 1);
  assert.equal(encoded.manifest.kerningPairCount, 1);
  assert.equal(encoded.manifest.glyphCount, project.glyphs.length);

  // Check compression advantage over flat JSON
  const legacyJsonSize = Buffer.byteLength(serializeProjectArchive(project), 'utf8');
  assert.ok(
    encoded.bytes.byteLength < legacyJsonSize,
    `Expected .mft (${encoded.bytes.byteLength}B) to be smaller than flat JSON (${legacyJsonSize}B)`,
  );

  // Inspect internal ZIP container entries
  const zipEntries = unzipSync(encoded.bytes);
  assert.ok(zipEntries['manifest.json']);
  assert.ok(zipEntries['project.json']);
  assert.ok(zipEntries['guides.json']);
  assert.ok(zipEntries['glyphs/_index.json']);
  const sourceKeys = Object.keys(zipEntries).filter((k) => k.startsWith('sources/') && k.endsWith('.svg'));
  assert.equal(sourceKeys.length, 1);

  const header = inspectMftHeader(encoded.bytes);
  assert.equal(header.ok, true);
  if (header.ok) {
    assert.equal(header.manifest.familyName, 'Maharif Kufi');
    assert.equal(header.manifest.unitsPerEm, 1000);
  }

  const decoded = decodeMftPackage(encoded.bytes);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.project.metadata.familyName, 'Maharif Kufi');
    assert.equal(decoded.project.userGuides.length, 1);
    assert.equal(decoded.project.kerningPairs[0]?.value, -35);
    assert.equal(decoded.project.kerningClasses?.[0]?.name, '@alef_family');
    assert.equal(decoded.project.exportConfig?.removeOverlapsOnExport, false);

    const restoredAlef = decoded.project.glyphs.find((g) => g.productionName === 'alef');
    assert.ok(restoredAlef?.asset);
    assert.ok(restoredAlef.asset.rawSvg.includes('<svg'));
    assert.equal(restoredAlef.anchors.length, 1);
    assert.equal(restoredAlef.status, 'ready');
  }
});

test('parseAnyProjectFile transparently imports both .mft binary packages and legacy .afstudio.json archives', () => {
  const project = buildRichSampleProject();
  const mft = encodeMftPackage(project);
  const legacyJson = serializeProjectArchive(project);

  const fromMft = parseAnyProjectFile(new Uint8Array(mft.bytes).buffer);
  assert.equal(fromMft.ok, true);
  if (fromMft.ok) {
    assert.equal(fromMft.sourceFormat, 'mft');
    assert.equal(fromMft.project.glyphs.length, project.glyphs.length);
  }

  const fromLegacyText = parseAnyProjectFile(legacyJson);
  assert.equal(fromLegacyText.ok, true);
  if (fromLegacyText.ok) {
    assert.equal(fromLegacyText.sourceFormat, 'afstudio-json');
    assert.equal(fromLegacyText.project.metadata.familyName, 'Maharif Kufi');
    assert.equal(fromLegacyText.project.exportConfig?.removeOverlapsOnExport, false);
  }

  // Legacy archive without exportConfig defaults cleanly to removeOverlapsOnExport: true
  const legacyParsed = JSON.parse(legacyJson) as Record<string, unknown>;
  delete (legacyParsed.project as Record<string, unknown>).exportConfig;
  const migratedLegacy = parseAnyProjectFile(JSON.stringify(legacyParsed));
  assert.equal(migratedLegacy.ok, true);
  if (migratedLegacy.ok) {
    assert.equal(migratedLegacy.project.exportConfig?.removeOverlapsOnExport, true);
  }

  const fromLegacyBytes = parseAnyProjectFile(strToU8(legacyJson));
  assert.equal(fromLegacyBytes.ok, true);
  if (fromLegacyBytes.ok) {
    assert.equal(fromLegacyBytes.sourceFormat, 'afstudio-json');
  }
});

test('decodeMftPackage rejects corrupted buffers, checksum tampering, and missing sources', () => {
  const empty = decodeMftPackage(new Uint8Array(0));
  assert.equal(empty.ok, false);

  const invalidBytes = decodeMftPackage(strToU8('not-a-zip-file'));
  assert.equal(invalidBytes.ok, false);

  const project = buildRichSampleProject();
  const mft = encodeMftPackage(project);
  const entries = unzipSync(mft.bytes);

  // Tamper project.json without updating manifest checksum
  const tamperedProject = JSON.parse(strFromU8(entries['project.json']));
  tamperedProject.metadata.familyName = 'Tampered';
  entries['project.json'] = strToU8(JSON.stringify(tamperedProject));
  const tamperedZip = zipSync(entries);

  const tamperedRes = decodeMftPackage(tamperedZip);
  assert.equal(tamperedRes.ok, false);
  if (!tamperedRes.ok) {
    assert.match(tamperedRes.error, /Checksum mismatch/i);
  }

  // Missing manifest.json
  const noManifestEntries = unzipSync(mft.bytes);
  delete noManifestEntries['manifest.json'];
  const noManifestRes = decodeMftPackage(zipSync(noManifestEntries));
  assert.equal(noManifestRes.ok, false);
});

function computeTestChecksum(projectText: string, guidesText: string, indexText: string): string {
  const input = `${projectText}\n${guidesText}\n${indexText}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

test('decodeMftPackage rejects path traversal and entries outside glyphs/ or sources/', () => {
  const project = buildRichSampleProject();
  const mft = encodeMftPackage(project);

  // Case 1: glyphs/_index.json references a traversal path outside glyphs/
  const entries1 = unzipSync(mft.bytes);
  const index1 = JSON.parse(strFromU8(entries1['glyphs/_index.json'])) as Array<{
    id: string;
    productionName: string;
    file: string;
  }>;
  entries1['project.json'] = entries1['project.json'];
  entries1['../secret.json'] = entries1[index1[0].file];
  index1[0].file = 'glyphs/../secret.json';
  const index1Text = JSON.stringify(index1, null, 2);
  entries1['glyphs/_index.json'] = strToU8(index1Text);
  const manifest1 = JSON.parse(strFromU8(entries1['manifest.json'])) as Record<string, unknown>;
  manifest1.checksum = computeTestChecksum(
    strFromU8(entries1['project.json']),
    strFromU8(entries1['guides.json']),
    index1Text,
  );
  entries1['manifest.json'] = strToU8(JSON.stringify(manifest1, null, 2));

  const traversalRes = decodeMftPackage(zipSync(entries1));
  assert.equal(traversalRes.ok, false);
  if (!traversalRes.ok) {
    assert.match(traversalRes.error, /invalid or missing glyph entry/i);
  }

  // Case 2: glyph rawSvgFile attempts to read outside sources/
  const entries2 = unzipSync(mft.bytes);
  const index2 = JSON.parse(strFromU8(entries2['glyphs/_index.json'])) as Array<{
    id: string;
    productionName: string;
    file: string;
  }>;
  const alefEntry = index2.find((e) => e.productionName === 'alef');
  assert.ok(alefEntry);
  const envelope2 = JSON.parse(strFromU8(entries2[alefEntry.file])) as {
    glyph: unknown;
    rawSvgFile: string | null;
  };
  envelope2.rawSvgFile = 'glyphs/0000-not-a-source.json';
  entries2[alefEntry.file] = strToU8(JSON.stringify(envelope2, null, 2));

  const outOfScopeSourceRes = decodeMftPackage(zipSync(entries2));
  assert.equal(outOfScopeSourceRes.ok, false);
  if (!outOfScopeSourceRes.ok) {
    assert.match(outOfScopeSourceRes.error, /invalid or missing svg source/i);
  }
});
