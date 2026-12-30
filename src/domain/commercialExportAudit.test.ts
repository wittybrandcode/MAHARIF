import assert from 'node:assert/strict';
import test from 'node:test';
import { shapeTextWithLocalHarfBuzz } from '../services/localHarfBuzzShaper';
import { compileLocalFontAsync, type LocalFontFormat } from './localFontCompiler';
import { inspectNameTableBinary } from './sfnt/namePatcher';
import { parseSfntContainer, unpackWoff1ToSfnt, verifySfntChecksums } from './sfnt/sfntContainer';
import { decodeWoff2ToSfnt, isWoff2Magic } from './sfnt/woff2Codec';
import { createSampleDemoFontProject } from './starterSampleProject';
import {
  runBinaryAndHarfBuzzSmokeAudit,
  runVariableFontSmokeAudit,
} from './validation/binarySmokeAudit';
import { generateVariableMastersFromSpines } from './variable/spineMasterGenerator';
import { createDefaultWeightVariableConfig } from './variable/variableDesignSpace';
import { compileLocalVariableFontAsync } from './variable/variableFontCompiler';

function buildCommercialSampleProject() {
  const project = createSampleDemoFontProject();
  project.metadata = {
    ...project.metadata,
    familyName: 'Maharif Commercial',
    styleName: 'Regular',
    version: '1.400',
    designer: 'MAHARIF Foundry Team',
    foundry: 'MAHARIF Type Foundry',
    vendorId: 'MHRF',
    copyright: 'Copyright (c) 2026 MAHARIF Type Foundry',
    license: 'Commercial Desktop & Web License',
    licenseUrl: 'https://example.com/license',
    preferredFamily: 'Maharif Commercial',
    preferredSubfamily: 'Regular',
    widthClass: 5,
    embeddingPermission: 'installable',
    italicAngle: 0,
    underlinePosition: -120,
    underlineThickness: 50,
  };
  return project;
}

function assertCommercialOs2AndName(sfntBytes: Uint8Array, label: string) {
  const checksum = verifySfntChecksums(sfntBytes);
  assert.equal(checksum.valid, true, `${label}: SFNT checksums & table sort order must be valid`);
  assert.equal(checksum.headAdjustmentMatches, true, `${label}: head.checkSumAdjustment must match 0xB1B0AFBA`);

  const parsed = parseSfntContainer(sfntBytes);
  for (const required of ['head', 'hhea', 'maxp', 'OS/2', 'name', 'cmap', 'post', 'GSUB', 'GDEF', 'GPOS']) {
    assert.ok(parsed.tables.has(required), `${label}: required table "${required}" must exist`);
  }

  // OS/2 v4 commercial inspection
  const os2 = parsed.tables.get('OS/2')!;
  assert.ok(os2.byteLength >= 96, `${label}: OS/2 table must be at least 96 bytes (v4)`);
  const ov = new DataView(os2.buffer, os2.byteOffset, os2.byteLength);
  const version = ov.getUint16(0, false);
  const usWeightClass = ov.getUint16(4, false);
  const usWidthClass = ov.getUint16(6, false);
  const fsType = ov.getUint16(8, false);
  const ulUnicodeRange1 = ov.getUint32(42, false);
  const achVendID = String.fromCharCode(os2[58], os2[59], os2[60], os2[61]);
  const fsSelection = ov.getUint16(62, false);
  const sTypoAscender = ov.getInt16(68, false);
  const usWinAscent = ov.getUint16(74, false);
  const ulCodePageRange1 = ov.getUint32(78, false);

  assert.ok(version >= 4, `${label}: OS/2 version must be >= 4, got ${version}`);
  assert.equal(usWeightClass, 400, `${label}: usWeightClass should match Regular (400)`);
  assert.equal(usWidthClass, 5, `${label}: usWidthClass should match Medium/Normal (5)`);
  assert.equal(fsType, 0, `${label}: installable embedding permission should set fsType=0`);
  assert.equal(achVendID, 'MHRF', `${label}: achVendID should be MHRF`);
  assert.notEqual(fsSelection & 0x0080, 0, `${label}: USE_TYPO_METRICS (0x0080) must be set`);
  assert.notEqual(ulUnicodeRange1 & (1 << 13), 0, `${label}: Arabic Unicode range bit 13 must be set`);
  assert.notEqual(ulCodePageRange1 & (1 << 6), 0, `${label}: Windows-1256 Arabic codepage bit 6 must be set`);
  assert.ok(usWinAscent >= sTypoAscender, `${label}: usWinAscent (${usWinAscent}) must cover sTypoAscender (${sTypoAscender})`);

  // Commercial name table inspection
  const nameRaw = parsed.tables.get('name')!;
  const inspectedName = inspectNameTableBinary(nameRaw);
  assert.equal(inspectedName.sortedCorrectly, true, `${label}: name records must be strictly sorted`);
  for (const nameId of [0, 1, 2, 6, 8, 9, 13]) {
    assert.ok(
      inspectedName.entriesById[nameId]?.en,
      `${label}: commercial NameID ${nameId} must be populated`,
    );
  }
  assert.equal(inspectedName.entriesById[8]?.en, 'MAHARIF Type Foundry');
  assert.equal(inspectedName.entriesById[9]?.en, 'MAHARIF Foundry Team');
}

test('Commercial static export audit: OTF, TTF, WOFF, WOFF2 pass SFNT checksums, OS/2 v4, name, and HarfBuzz Arabic shaping', async () => {
  const project = buildCommercialSampleProject();
  const formats: LocalFontFormat[] = ['otf', 'ttf', 'woff', 'woff2'];

  for (const format of formats) {
    const compiled = await compileLocalFontAsync(project, {
      format,
      includeGdef: true,
      includeGpos: true,
      includeLegacyKern: true,
      enableScreenHinting: true,
    });

    assert.ok(compiled.bytes.byteLength > 2048, `${format}: compiled font must be non-trivial`);

    // Verify container magic
    if (format === 'otf') {
      assert.equal(String.fromCharCode(...compiled.bytes.subarray(0, 4)), 'OTTO');
    } else if (format === 'ttf') {
      assert.deepEqual(Array.from(compiled.bytes.subarray(0, 4)), [0x00, 0x01, 0x00, 0x00]);
    } else if (format === 'woff') {
      assert.equal(String.fromCharCode(...compiled.bytes.subarray(0, 4)), 'wOFF');
    } else if (format === 'woff2') {
      assert.equal(isWoff2Magic(compiled.bytes), true, 'woff2 magic must be wOF2');
    }

    const sfnt =
      format === 'woff2'
        ? await decodeWoff2ToSfnt(compiled.bytes)
        : format === 'woff'
          ? unpackWoff1ToSfnt(compiled.bytes)
          : compiled.bytes;

    assertCommercialOs2AndName(sfnt, format.toUpperCase());

    const parsed = parseSfntContainer(sfnt);
    assert.ok(parsed.tables.has('kern'), `${format}: legacy kern table should be present`);
    if (format === 'ttf' || format === 'woff' || format === 'woff2') {
      assert.ok(parsed.tables.has('gasp'), `${format}: TrueType gasp hinting table should be present`);
    }

    const smoke = await runBinaryAndHarfBuzzSmokeAudit(
      compiled.bytes,
      project,
      shapeTextWithLocalHarfBuzz,
      { locale: 'en', formatLabel: format.toUpperCase() },
    );

    assert.equal(smoke.failCount, 0, `${format}: smoke audit must have zero failures (${JSON.stringify(smoke.checks)})`);
    const checksumCheck = smoke.checks.find((c) => c.id === 'sfnt_checksums');
    const commercialCheck = smoke.checks.find((c) => c.id === 'sfnt_commercial_tables');
    assert.equal(checksumCheck?.status, 'pass', `${format}: sfnt_checksums check must pass`);
    assert.equal(commercialCheck?.status, 'pass', `${format}: sfnt_commercial_tables check must pass`);
  }
});

test('Commercial Variable Font export audit: VF-TTF and VF-WOFF2 pass fvar/STAT/gvar/HVAR/MVAR, checksums, and HarfBuzz shaping', async () => {
  const baseProject = buildCommercialSampleProject();
  baseProject.variableFont = createDefaultWeightVariableConfig(baseProject.metrics, true);
  const { project } = generateVariableMastersFromSpines(baseProject);

  for (const format of ['vf-ttf', 'vf-woff2'] as const) {
    const compiled = await compileLocalVariableFontAsync(project, { format });
    assert.ok(compiled.bytes.byteLength > 4096, `${format}: variable font must be non-trivial`);

    if (format === 'vf-woff2') {
      assert.equal(isWoff2Magic(compiled.bytes), true, 'vf-woff2 must start with wOF2 magic');
    } else {
      assert.deepEqual(Array.from(compiled.bytes.subarray(0, 4)), [0x00, 0x01, 0x00, 0x00]);
    }

    const sfnt =
      format === 'vf-woff2' ? await decodeWoff2ToSfnt(compiled.bytes) : compiled.bytes;

    assertCommercialOs2AndName(sfnt, format.toUpperCase());

    const parsed = parseSfntContainer(sfnt);
    for (const vfTable of ['fvar', 'STAT', 'gvar', 'HVAR', 'MVAR']) {
      assert.ok(parsed.tables.has(vfTable), `${format}: Variable table "${vfTable}" must be present`);
    }

    const vfSmoke = await runVariableFontSmokeAudit(
      compiled.bytes,
      project,
      shapeTextWithLocalHarfBuzz,
      { locale: 'ar', formatLabel: format.toUpperCase() },
    );

    assert.equal(
      vfSmoke.failCount,
      0,
      `${format}: Variable Font smoke audit must pass with zero failures (${JSON.stringify(vfSmoke.checks)})`,
    );
  }
});
