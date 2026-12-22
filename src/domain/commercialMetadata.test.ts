import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateArabicGlyphInventory,
  reconcileGlyphInventory,
} from './arabicInventory';
import {
  ALL_ORNAMENT_TEMPLATES,
  insertTemplatePackIntoProject,
} from './arabicOrnamentTemplates';
import {
  DEFAULT_VENDOR_ID,
  decodeSignedFixed16_16,
  embeddingPermissionToFsType,
  encodeSignedFixed16_16,
  generateCopyrightNotice,
  isValidOptionalHttpUrl,
  normalizeVendorIdBytes,
} from './commercialMetadata';
import { compileLocalFont } from './localFontCompiler';
import { FontMetadataSchema } from './schemas';
import { parseProjectArchive, serializeProjectArchive } from './serialization';
import { inspectNameTableBinary } from './sfnt/namePatcher';
import { parseSfntContainer } from './sfnt/sfntContainer';
import { createSampleDemoFontProject } from './starterSampleProject';
import { validateProject } from './validation';
import { evaluateProjectReadiness } from './validation/readinessEngine';

function readAscii4(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

test('Commercial metadata pure helpers encode vendor IDs, fsType, copyright, URLs, and 16.16 Fixed accurately', () => {
  assert.deepEqual(normalizeVendorIdBytes(undefined), [77, 72, 82, 70]); // MHRF
  assert.deepEqual(normalizeVendorIdBytes(''), [77, 72, 82, 70]);
  assert.equal(readAscii4(new Uint8Array(normalizeVendorIdBytes('AB')), 0), 'AB  ');
  assert.equal(readAscii4(new Uint8Array(normalizeVendorIdBytes('FOUNDRY')), 0), 'FOUN');
  assert.equal(readAscii4(new Uint8Array(normalizeVendorIdBytes('أبج')), 0), DEFAULT_VENDOR_ID);

  assert.equal(embeddingPermissionToFsType('installable'), 0x0000);
  assert.equal(embeddingPermissionToFsType('editable'), 0x0008);
  assert.equal(embeddingPermissionToFsType('preview_print'), 0x0004);
  assert.equal(embeddingPermissionToFsType('restricted'), 0x0002);
  assert.equal(embeddingPermissionToFsType(undefined), 0x0000);

  assert.equal(
    generateCopyrightNotice('Al-Bayan Foundry', 'Tariq', 2026),
    'Copyright © 2026 Al-Bayan Foundry. All rights reserved.',
  );
  assert.equal(
    generateCopyrightNotice('', 'Tariq', 2026),
    'Copyright © 2026 Tariq. All rights reserved.',
  );

  assert.equal(isValidOptionalHttpUrl(''), true);
  assert.equal(isValidOptionalHttpUrl('https://openfontlicense.org'), true);
  assert.equal(isValidOptionalHttpUrl('http://example.com/eula'), true);
  assert.equal(isValidOptionalHttpUrl('ftp://invalid.org'), false);
  assert.equal(isValidOptionalHttpUrl('not-a-url'), false);

  const encodedNeg = encodeSignedFixed16_16(-12.5);
  assert.equal(decodeSignedFixed16_16(encodedNeg), -12.5);
  assert.equal(decodeSignedFixed16_16(encodeSignedFixed16_16(0)), 0);
});

test('FontMetadataSchema preserves 100% backward compatibility with legacy archives and rejects malformed URLs/VendorIDs', () => {
  const project = createSampleDemoFontProject();
  const rawLegacy = JSON.parse(serializeProjectArchive(project));
  delete rawLegacy.project.metadata.vendorId;
  delete rawLegacy.project.metadata.trademark;
  delete rawLegacy.project.metadata.licenseUrl;
  delete rawLegacy.project.metadata.embeddingPermission;

  const parsed = parseProjectArchive(JSON.stringify(rawLegacy));
  assert.equal(parsed.ok, true);

  const invalidUrl = FontMetadataSchema.safeParse({
    ...project.metadata,
    licenseUrl: 'javascript:alert(1)',
  });
  assert.equal(invalidUrl.success, false);

  const invalidVendor = FontMetadataSchema.safeParse({
    ...project.metadata,
    vendorId: 'محرف',
  });
  assert.equal(invalidVendor.success, false);
});

test('Compiled OTF and TTF binaries embed full commercial name, OS/2, and post SFNT tables', () => {
  const base = createSampleDemoFontProject();
  const commercialProject = {
    ...base,
    metadata: {
      ...base.metadata,
      familyName: 'Maharif Commercial',
      styleName: 'SemiBold Italic',
      preferredFamily: 'Maharif Pro',
      preferredSubfamily: 'SemiBold Italic',
      designer: 'Nadia Al-Mansoor',
      foundry: 'Qalam Foundry',
      version: '2.100',
      copyright: 'Copyright © 2026 Qalam Foundry. All rights reserved.',
      trademark: 'Maharif Pro is a trademark of Qalam Foundry.',
      license: 'SIL Open Font License, Version 1.1',
      licenseUrl: 'https://openfontlicense.org',
      manufacturerUrl: 'https://qalamfoundry.example',
      designerUrl: 'https://nadia.example',
      description: 'Contemporary Arabic editorial display typeface.',
      sampleText: 'أبجد هوز حطي كلمن سعفص قرشت',
      vendorId: 'QLMF',
      weightClassOverride: 600,
      widthClass: 6 as const,
      embeddingPermission: 'editable' as const,
      italicAngle: -8.5,
      underlinePosition: -120,
      underlineThickness: 60,
    },
  };

  for (const format of ['otf', 'ttf'] as const) {
    const compiled = compileLocalFont(commercialProject, { format });
    const parsedSfnt = parseSfntContainer(compiled.bytes);

    // 1. Inspect `name` table
    const nameBytes = parsedSfnt.tables.get('name');
    assert.ok(nameBytes, `${format}: expected name table`);
    const inspected = inspectNameTableBinary(nameBytes);
    assert.equal(inspected.sortedCorrectly, true, `${format}: name records must be sorted`);
    assert.equal(inspected.entriesById[0]?.en, commercialProject.metadata.copyright);
    assert.equal(inspected.entriesById[7]?.en, commercialProject.metadata.trademark);
    assert.equal(inspected.entriesById[8]?.en, commercialProject.metadata.foundry);
    assert.equal(inspected.entriesById[9]?.en, commercialProject.metadata.designer);
    assert.equal(inspected.entriesById[10]?.en, commercialProject.metadata.description);
    assert.equal(inspected.entriesById[11]?.en, commercialProject.metadata.manufacturerUrl);
    assert.equal(inspected.entriesById[12]?.en, commercialProject.metadata.designerUrl);
    assert.equal(inspected.entriesById[13]?.en, commercialProject.metadata.license);
    assert.equal(inspected.entriesById[14]?.en, commercialProject.metadata.licenseUrl);
    assert.equal(inspected.entriesById[16]?.en, commercialProject.metadata.preferredFamily);
    assert.equal(inspected.entriesById[17]?.en, commercialProject.metadata.preferredSubfamily);
    assert.equal(inspected.entriesById[19]?.en, commercialProject.metadata.sampleText);
    assert.equal(
      inspected.entriesById[19]?.ar,
      commercialProject.metadata.sampleText,
      `${format}: Arabic sample text must emit Windows Arabic (0x0401) record`,
    );

    // 2. Inspect `OS/2` table
    const os2Bytes = parsedSfnt.tables.get('OS/2');
    assert.ok(os2Bytes, `${format}: expected OS/2 table`);
    const os2View = new DataView(
      os2Bytes.buffer,
      os2Bytes.byteOffset,
      os2Bytes.byteLength,
    );
    assert.equal(os2View.getUint16(4, false), 600, `${format}: usWeightClass`);
    assert.equal(os2View.getUint16(6, false), 6, `${format}: usWidthClass`);
    assert.equal(os2View.getUint16(8, false), 0x0008, `${format}: fsType (editable)`);
    assert.equal(readAscii4(os2Bytes, 58), 'QLMF', `${format}: achVendID`);

    // 3. Inspect `post` table (works across CFF .otf and TrueType .ttf)
    const postBytes = parsedSfnt.tables.get('post');
    assert.ok(postBytes, `${format}: expected post table`);
    const postView = new DataView(
      postBytes.buffer,
      postBytes.byteOffset,
      postBytes.byteLength,
    );
    assert.equal(
      decodeSignedFixed16_16(postView.getInt32(4, false)),
      -8.5,
      `${format}: post.italicAngle`,
    );
    assert.equal(postView.getInt16(8, false), -120, `${format}: post.underlinePosition`);
    assert.equal(postView.getInt16(10, false), 60, `${format}: post.underlineThickness`);
  }
});

test('Validation engine emits commercial metadata diagnostics and elevates severities in strict profile', () => {
  const base = createSampleDemoFontProject();
  const flawed = {
    ...base,
    metadata: {
      ...base.metadata,
      styleName: 'Bold',
      copyright: '',
      vendorId: '',
      licenseUrl: 'bad-url',
      weightClassOverride: 300,
    },
  };

  const rawIssues = validateProject(flawed);
  const codes = new Set(rawIssues.map((i) => i.code));
  assert.equal(codes.has('META_COPYRIGHT_EMPTY'), true);
  assert.equal(codes.has('META_VENDOR_ID_MISSING'), true);
  assert.equal(codes.has('META_LICENSE_URL_INVALID'), true);
  assert.equal(codes.has('META_WEIGHT_STYLE_MISMATCH'), true);

  const webfontReadiness = evaluateProjectReadiness(flawed, { profile: 'webfont' });
  const strictReadiness = evaluateProjectReadiness(flawed, { profile: 'strict' });

  const webfontLicense = webfontReadiness.activeIssues.find(
    (i) => i.code === 'META_LICENSE_URL_INVALID',
  );
  const strictLicense = strictReadiness.activeIssues.find(
    (i) => i.code === 'META_LICENSE_URL_INVALID',
  );
  assert.equal(webfontLicense?.severity, 'warning');
  assert.equal(strictLicense?.severity, 'error');

  const strictCopyright = strictReadiness.activeIssues.find(
    (i) => i.code === 'META_COPYRIGHT_EMPTY',
  );
  const strictVendor = strictReadiness.activeIssues.find(
    (i) => i.code === 'META_VENDOR_ID_MISSING',
  );
  assert.equal(strictCopyright?.severity, 'warning');
  assert.equal(strictVendor?.severity, 'warning');
});

test('Coverage supports ornaments and symbols while reconciliation protects drawn artwork', () => {
  const base = createSampleDemoFontProject();
  const baseCount = generateArabicGlyphInventory(
    { ...base.coverage, ornaments: false, symbols: false },
    base.metrics,
  ).length;
  const ornamentCount = ALL_ORNAMENT_TEMPLATES.filter((t) => t.category === 'ornaments').length;
  const symbolCount = ALL_ORNAMENT_TEMPLATES.filter((t) => t.category === 'symbols').length;

  const withBoth = generateArabicGlyphInventory(
    { ...base.coverage, ornaments: true, symbols: true },
    base.metrics,
  );
  assert.equal(withBoth.length, baseCount + ornamentCount + symbolCount);

  // Enabling ornaments adds empty ornament slots; disabling removes untouched empty slots
  const enabled = reconcileGlyphInventory(
    base.glyphs,
    { ...base.coverage, ornaments: true, symbols: false },
    base.metrics,
  );
  assert.equal(enabled.length, base.glyphs.length + ornamentCount);

  const disabledEmpty = reconcileGlyphInventory(
    enabled,
    { ...base.coverage, ornaments: false, symbols: false },
    base.metrics,
  );
  assert.equal(disabledEmpty.length, base.glyphs.length);

  // If a designer drew/inserted artwork into an ornament slot, disabling coverage MUST preserve it
  const inserted = insertTemplatePackIntoProject(
    base,
    ['tpl_ornate_left_paren'],
    'starter_vector',
  ).project;
  const afterDisable = reconcileGlyphInventory(
    inserted.glyphs,
    { ...inserted.coverage, ornaments: false, symbols: false },
    inserted.metrics,
  );
  assert.ok(
    afterDisable.some((g) => g.productionName === 'ornateLeftParenthesis' && g.status === 'ready'),
    'Reconciliation must never delete drawn ornament artwork when coverage flag is unchecked',
  );
});
