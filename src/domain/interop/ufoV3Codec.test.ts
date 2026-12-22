import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { buildGlyphLookupMap } from '../componentResolver';
import { createSampleDemoFontProject } from '../starterSample/starterProjectBuilder';
import type { GlyphDefinition } from '../types';
import { encodeGlif, glyphNameToUfoFilename, parseGlif } from './glifCodec';
import { encodePlist, parsePlist, parsePlistDict } from './plistCodec';
import {
  exportProjectToUfoZip,
  importUfoZipToProject,
  isUfoZipArchive,
} from './ufoV3Codec';

test('plistCodec round-trips all Apple Plist 1.0 data types and XML entities', () => {
  const payload = {
    familyName: 'Noor & "Qalam" <Pro>',
    versionMajor: 2,
    italicAngle: -11.5,
    isPublic: true,
    isDraft: false,
    emptyArr: [],
    emptyDict: {},
    layers: [['public.default', 'glyphs']],
    rawBytes: new Uint8Array([0x4d, 0x48, 0x52, 0x46]),
    nested: {
      kern: -45,
      label: "Designer's Cut",
    },
  };

  const xml = encodePlist(payload);
  assert.ok(xml.includes('<plist version="1.0">'));
  assert.ok(xml.includes('&amp;'));
  assert.ok(xml.includes('&lt;Pro&gt;'));

  const decoded = parsePlistDict(xml);
  assert.equal(decoded.familyName, payload.familyName);
  assert.equal(decoded.versionMajor, 2);
  assert.equal(decoded.italicAngle, -11.5);
  assert.equal(decoded.isPublic, true);
  assert.equal(decoded.isDraft, false);
  assert.deepEqual(decoded.emptyArr, []);
  assert.deepEqual(decoded.emptyDict, {});
  assert.deepEqual(decoded.layers, [['public.default', 'glyphs']]);
  assert.deepEqual(Array.from(decoded.rawBytes as Uint8Array), [0x4d, 0x48, 0x52, 0x46]);
  assert.deepEqual(decoded.nested, { kern: -45, label: "Designer's Cut" });
});

test('plistCodec rejects XXE <!ENTITY> payloads and blocks prototype pollution keys', () => {
  const xxeXml = `<?xml version="1.0"?>
<!DOCTYPE plist [<!ENTITY boom "AAAAA">]>
<plist version="1.0"><dict><key>a</key><string>&boom;</string></dict></plist>`;

  assert.throws(() => parsePlist(xxeXml), /ENTITY/i);

  const protoXml = `<?xml version="1.0"?>
<plist version="1.0">
  <dict>
    <key>__proto__</key><dict><key>polluted</key><true/></dict>
    <key>constructor</key><string>bad</string>
    <key>safe</key><integer>42</integer>
  </dict>
</plist>`;

  const parsed = parsePlistDict(protoXml);
  assert.equal(parsed.safe, 42);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('glyphNameToUfoFilename follows UFO v3 case-insensitive & reserved-name escaping', () => {
  const seen = new Set<string>();
  assert.equal(glyphNameToUfoFilename('beh.init', seen), 'beh.init.glif');
  assert.equal(glyphNameToUfoFilename('Alef', seen), 'A_lef.glif');
  assert.equal(glyphNameToUfoFilename('.notdef', seen), '_notdef.glif');
  assert.equal(glyphNameToUfoFilename('con.alt', seen), '_con.alt.glif');

  // Case-insensitive collision deduplication
  const dupSeen = new Set<string>();
  assert.equal(glyphNameToUfoFilename('a_b', dupSeen), 'a_b.glif');
  assert.equal(glyphNameToUfoFilename('a_b', dupSeen), 'a_b000000000000001.glif');
});

test('glifCodec round-trips curves, components, anchors, and parses TrueType qcurves', () => {
  const project = createSampleDemoFontProject();
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const beh = project.glyphs.find((g) => g.productionName === 'beh' && g.asset !== null);
  const alef = project.glyphs.find((g) => g.productionName === 'alef' && g.asset !== null);
  assert.ok(beh && alef);

  const synthetic: GlyphDefinition = {
    ...beh,
    notes: 'Naskh bowl & single dot',
    anchors: [
      { id: 'a1', name: 'top', anchorClass: 'top', x: 320, y: 640 },
      { id: 'a2', name: '_bottom', anchorClass: 'mark_bottom', x: 310, y: -120 },
    ],
    components: [
      {
        id: 'c1',
        sourceGlyphId: alef.id,
        offsetX: 120,
        offsetY: 35,
        scaleX: 0.9,
        scaleY: 1.0,
        rotationDeg: 0,
        order: 0,
      },
    ],
  };

  const glifXml = encodeGlif(synthetic, glyphsById);
  assert.ok(glifXml.includes('<glyph name="beh" format="2">'));
  assert.ok(glifXml.includes('<unicode hex="0628"/>'));
  assert.ok(glifXml.includes('<anchor x="320" y="640" name="top"/>'));
  assert.ok(glifXml.includes('<anchor x="310" y="-120" name="_bottom"/>'));
  assert.ok(glifXml.includes('<component base="alef"'));
  assert.ok(glifXml.includes('<note>Naskh bowl &amp; single dot</note>'));

  const parsed = parseGlif(glifXml);
  assert.equal(parsed.name, 'beh');
  assert.equal(parsed.advanceWidth, Math.round(synthetic.metrics.advanceWidth));
  assert.deepEqual(parsed.unicodes, ['U+0628']);
  assert.equal(parsed.anchors.length, 2);
  assert.equal(parsed.anchors[1].anchorClass, 'mark_bottom');
  assert.equal(parsed.components.length, 1);
  assert.equal(parsed.components[0].base, 'alef');
  assert.equal(parsed.components[0].xOffset, 120);
  assert.equal(parsed.components[0].yOffset, 35);
  assert.ok(parsed.pathData.length > 0);
  assert.equal(parsed.note, 'Naskh bowl & single dot');

  // Verify TrueType quadratic qcurve parsing (with implied midpoints)
  const qcurveGlif = `<?xml version="1.0" encoding="UTF-8"?>
<glyph name="dot.quad" format="2">
  <advance width="200"/>
  <outline>
    <contour>
      <point x="50" y="100" type="qcurve"/>
      <point x="50" y="150"/>
      <point x="100" y="150"/>
      <point x="150" y="150"/>
      <point x="150" y="100" type="qcurve"/>
      <point x="100" y="50"/>
    </contour>
  </outline>
</glyph>`;
  const parsedQ = parseGlif(qcurveGlif);
  assert.equal(parsedQ.pathData.length, 1);
  assert.ok(parsedQ.pathData[0].startsWith('M 50 100'));
  assert.ok(parsedQ.pathData[0].includes('C '));
  assert.ok(parsedQ.pathData[0].endsWith('Z'));
});

test('ufoV3Codec performs full export -> import round-trip preserving metadata, glyphs, anchors, kerning, and custom FEA', () => {
  const source = createSampleDemoFontProject();
  source.metadata = {
    ...source.metadata,
    familyName: 'Maharif Interop',
    styleName: 'SemiBold',
    designer: 'Tariq Studio',
    foundry: 'MAHARIF Foundry',
    version: '2.045',
    copyright: 'Copyright 2026 MAHARIF',
    license: 'SIL OFL 1.1',
    trademark: 'Maharif Interop TM',
    vendorId: 'MHRF',
    manufacturerUrl: 'https://maharif.studio',
    designerUrl: 'https://tariq.example',
    licenseUrl: 'https://scripts.sil.org/OFL',
    preferredFamily: 'Maharif Interop Pro',
    preferredSubfamily: 'SemiBold Arabic',
    sampleText: 'محارف خط عربي',
    weightClassOverride: 600,
    widthClass: 6,
    embeddingPermission: 'editable',
    italicAngle: -6,
    underlinePosition: -120,
    underlineThickness: 60,
  };
  source.kerningClasses = [
    { id: 'kc_1', name: 'reh_group', members: ['reh', 'zain'] },
    { id: 'kc_2', name: 'alef_group', members: ['alef', 'alef.fina'] },
  ];
  source.kerningPairs = [
    { id: 'kp_1', rightGlyph: '@reh_group', leftGlyph: '@alef_group', value: -45 },
    { id: 'kp_2', rightGlyph: 'dal', leftGlyph: 'beh', value: -20 },
  ];
  source.shapingConfig = {
    ...source.shapingConfig,
    enableCustomFea: true,
    customFeaCode: 'feature calt {\n  sub reh beh by beh;\n} calt;',
  };

  // Attach an explicit component + anchor on one glyph to verify full round-trip
  const behSlot = source.glyphs.find((g) => g.productionName === 'beh');
  const tehSlot = source.glyphs.find((g) => g.productionName === 'teh');
  assert.ok(behSlot && tehSlot);
  behSlot.anchors = [
    { id: 'anc_top_test', name: 'top', anchorClass: 'top', x: 250, y: 610 },
    { id: 'anc_bot_test', name: 'bottom', anchorClass: 'bottom', x: 245, y: -140 },
  ];
  tehSlot.components = [
    {
      id: 'comp_test_1',
      sourceGlyphId: behSlot.id,
      offsetX: 15,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      order: 0,
    },
  ];

  const exported = exportProjectToUfoZip(source);
  assert.equal(exported.filename, 'Maharif-Interop-SemiBold.ufo.zip');
  assert.ok(exported.glyphCount > 10);
  assert.equal(isUfoZipArchive(exported.bytes), true);

  // Inspect raw ZIP structure for UFO v3 spec compliance
  const unzipped = unzipSync(exported.bytes);
  const pfx = `${exported.ufoFolderName}/`;
  assert.ok(unzipped[`${pfx}metainfo.plist`]);
  assert.ok(unzipped[`${pfx}fontinfo.plist`]);
  assert.ok(unzipped[`${pfx}groups.plist`]);
  assert.ok(unzipped[`${pfx}kerning.plist`]);
  assert.ok(unzipped[`${pfx}features.fea`]);
  assert.ok(unzipped[`${pfx}layercontents.plist`]);
  assert.ok(unzipped[`${pfx}lib.plist`]);
  assert.ok(unzipped[`${pfx}glyphs/contents.plist`]);

  const meta = parsePlistDict(strFromU8(unzipped[`${pfx}metainfo.plist`]));
  assert.equal(meta.formatVersion, 3);
  assert.equal(meta.creator, 'com.maharif.studio');

  const feaText = strFromU8(unzipped[`${pfx}features.fea`]);
  assert.ok(feaText.includes('languagesystem arab dflt;'));
  assert.ok(feaText.includes('sub reh beh by beh;'));

  // Import back into a fresh MAHARIF FontProject
  const imported = importUfoZipToProject(exported.bytes, exported.filename);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;

  assert.equal(imported.stats.ufoFormatVersion, 3);
  assert.equal(imported.project.metadata.familyName, 'Maharif Interop');
  assert.equal(imported.project.metadata.styleName, 'SemiBold');
  assert.equal(imported.project.metadata.foundry, 'MAHARIF Foundry');
  assert.equal(imported.project.metadata.designer, 'Tariq Studio');
  assert.equal(imported.project.metadata.version, '2.045');
  assert.equal(imported.project.metadata.vendorId, 'MHRF');
  assert.equal(imported.project.metadata.trademark, 'Maharif Interop TM');
  assert.equal(imported.project.metadata.widthClass, 6);
  assert.equal(imported.project.metadata.embeddingPermission, 'editable');
  assert.equal(imported.project.metadata.italicAngle, -6);
  assert.equal(imported.project.metadata.underlinePosition, -120);
  assert.equal(imported.project.metadata.underlineThickness, 60);
  assert.equal(imported.project.metrics.unitsPerEm, source.metrics.unitsPerEm);

  // Verify glyph outlines, anchors, components, kerning, and custom FEA survived intact
  const importedBeh = imported.project.glyphs.find((g) => g.productionName === 'beh');
  const importedTeh = imported.project.glyphs.find((g) => g.productionName === 'teh');
  assert.ok(importedBeh?.asset && importedBeh.asset.normalizedPathData.length > 0);
  assert.equal(importedBeh.anchors.length, 2);
  assert.equal(importedBeh.anchors[0].x, 250);
  assert.equal(importedTeh?.components?.length, 1);
  assert.equal(importedTeh?.components?.[0].sourceGlyphId, importedBeh.id);
  assert.equal(importedTeh?.components?.[0].offsetX, 15);

  assert.equal((imported.project.kerningClasses ?? []).length, 2);
  assert.equal(imported.project.kerningPairs.length, 2);
  const classPair = imported.project.kerningPairs.find((p) => p.rightGlyph === '@reh_group');
  assert.ok(classPair);
  assert.equal(classPair.leftGlyph, '@alef_group');
  assert.equal(classPair.value, -45);

  assert.equal(imported.project.shapingConfig.enableCustomFea, true);
  assert.ok(imported.project.shapingConfig.customFeaCode?.includes('sub reh beh by beh;'));
});

test('ufoV3Codec scales external non-standard UPM (1200 -> 1000) and rejects invalid archives', () => {
  // Build a minimal external UFO v3 with 1200 UPM
  const extZip = zipSync({
    'External.ufo/metainfo.plist': strToU8(
      encodePlist({ creator: 'org.external.tool', formatVersion: 3 }),
    ),
    'External.ufo/fontinfo.plist': strToU8(
      encodePlist({
        familyName: 'External Sans',
        styleName: 'Regular',
        unitsPerEm: 1200,
        ascender: 960,
        descender: -240,
      }),
    ),
    'External.ufo/glyphs/contents.plist': strToU8(encodePlist({ alef: 'alef.glif' })),
    'External.ufo/glyphs/alef.glif': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<glyph name="alef" format="2">
  <advance width="600"/>
  <unicode hex="0627"/>
  <outline>
    <contour>
      <point x="120" y="0" type="line"/>
      <point x="240" y="0" type="line"/>
      <point x="240" y="840" type="line"/>
      <point x="120" y="840" type="line"/>
    </contour>
  </outline>
</glyph>`),
  });

  assert.equal(isUfoZipArchive(extZip), true);
  const res = importUfoZipToProject(extZip, 'External.ufo.zip');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.stats.rawUnitsPerEm, 1200);
  assert.equal(res.stats.scaledToUnitsPerEm, 1000);
  assert.equal(res.project.metrics.unitsPerEm, 1000);
  assert.equal(res.project.metrics.ascender, 800);
  assert.equal(res.project.metrics.descender, -200);

  const alef = res.project.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alef?.asset);
  assert.equal(alef.metrics.advanceWidth, 500);
  assert.equal(alef.asset.boundsInFontUnits.maxY, 700);

  // Reject non-UFO ZIP and corrupt payloads
  const nonUfoZip = zipSync({ 'hello.txt': strToU8('not a ufo') });
  assert.equal(isUfoZipArchive(nonUfoZip), false);
  const badRes = importUfoZipToProject(nonUfoZip);
  assert.equal(badRes.ok, false);

  const garbage = new Uint8Array([1, 2, 3, 4, 5]);
  assert.equal(isUfoZipArchive(garbage), false);
  assert.equal(importUfoZipToProject(garbage).ok, false);
});

test('ufoV3Codec round-trips default sample project without custom FEA and imports external features.fea', () => {
  const defaultSample = createSampleDemoFontProject();
  const exported = exportProjectToUfoZip(defaultSample);
  const reimported = importUfoZipToProject(exported.bytes, exported.filename);
  assert.equal(reimported.ok, true);
  if (!reimported.ok) return;
  assert.ok(reimported.stats.outlinedGlyphs > 10);
  assert.equal(reimported.project.shapingConfig.customFeaCode, undefined);

  // External UFO with valid custom features.fea
  const extWithFea = zipSync({
    'ExtFea.ufo/metainfo.plist': strToU8(encodePlist({ creator: 'com.robofont', formatVersion: 3 })),
    'ExtFea.ufo/fontinfo.plist': strToU8(
      encodePlist({ familyName: 'ExtFea', styleName: 'Regular', unitsPerEm: 1000 }),
    ),
    'ExtFea.ufo/features.fea': strToU8('feature calt {\n  sub reh beh by beh;\n} calt;\n'),
    'ExtFea.ufo/glyphs/contents.plist': strToU8(encodePlist({ beh: 'beh.glif' })),
    'ExtFea.ufo/glyphs/beh.glif': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><glyph name="beh" format="2"><advance width="500"/></glyph>',
    ),
  });
  const extRes = importUfoZipToProject(extWithFea, 'ExtFea.ufo.zip');
  assert.equal(extRes.ok, true);
  if (!extRes.ok) return;
  assert.equal(extRes.project.shapingConfig.enableCustomFea, true);
  assert.ok(extRes.project.shapingConfig.customFeaCode?.includes('sub reh beh by beh;'));
});
