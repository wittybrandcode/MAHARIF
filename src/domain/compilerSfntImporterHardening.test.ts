import assert from 'node:assert/strict';
import test from 'node:test';
import * as opentypeNamespace from 'opentype.js';
import { shapeArabicTextForPreview } from './arabicShapingEngine';
import { buildProjectFromFontInspection } from './fontImport/fontProjectMaterializer';
import { inspectFontBinaryAsync } from './fontImport/inspectFontBinary';
import { mergeLatinCompanionFromFontBuffer } from './fontImport/latinCompanionMerger';
import {
  compileLocalFont,
  compileLocalFontAsync,
  type LocalFontFormat,
} from './localFontCompiler';
import {
  computeOs2UnicodeAndCodePageRanges,
  inferWeightClassFromStyleName,
} from './sfnt/os2AndHeadPatcher';
import { decodeWoff2ToSfnt, encodeWoff2FromSfnt } from './sfnt/woff2Codec';
import {
  packageWoff1,
  parseSfntContainer,
  rebuildSfntWithTables,
  unpackWoff1ToSfnt,
  verifySfntChecksums,
} from './sfntTableWriters';
import { createSampleDemoFontProject } from './starterSampleProject';
import { createWeightVariantProject, WEIGHT_VARIANT_PRESETS } from './vector/liveSpineSync';
import { buildWebfontKitAsync } from './webfontKit';
import {
  createFontCompilerWorkerClient,
  isAbortError,
  type WorkerLike,
} from '../services/fontCompilerWorkerClient';
import { shapeTextWithLocalHarfBuzz } from '../services/localHarfBuzzShaper';
import type {
  FontCompilerWorkerRequest,
  FontCompilerWorkerResponse,
} from '../workers/fontCompilerProtocol';

const opentype: typeof opentypeNamespace =
  (opentypeNamespace as unknown as { default?: typeof opentypeNamespace }).default ??
  opentypeNamespace;

/**
 * Builds a clean synthetic Latin-only OpenType font binary for merger stress tests.
 * Supports arbitrary UPM, custom 'H' cap height, and optionally zeroing OS/2.sCapHeight.
 */
function buildSyntheticLatinFontBuffer(options: {
  unitsPerEm: number;
  ascender?: number;
  descender?: number;
  capHeightY: number;
  xHeightY?: number;
  zeroOs2CapHeight?: boolean;
  familyName?: string;
}): ArrayBuffer {
  const upm = options.unitsPerEm;
  const ascender = options.ascender ?? Math.round(upm * 0.8);
  const descender = options.descender ?? -Math.round(upm * 0.2);
  const capY = options.capHeightY;
  const xY = options.xHeightY ?? Math.round(capY * 0.72);

  const notdefPath = new opentype.Path();
  notdefPath.moveTo(50, 0);
  notdefPath.lineTo(450, 0);
  notdefPath.lineTo(450, capY);
  notdefPath.lineTo(50, capY);
  notdefPath.close();

  const glyphs: opentypeNamespace.Glyph[] = [
    new opentype.Glyph({
      name: '.notdef',
      unicode: 0,
      advanceWidth: Math.round(upm * 0.5),
      path: notdefPath,
    }),
  ];

  const makeRectGlyph = (name: string, ch: string, topY: number, width: number) => {
    const p = new opentype.Path();
    const lsb = Math.round(upm * 0.06);
    p.moveTo(lsb, 0);
    p.lineTo(lsb + width, 0);
    p.lineTo(lsb + width, topY);
    p.lineTo(lsb, topY);
    p.close();
    glyphs.push(
      new opentype.Glyph({
        name,
        unicode: ch.codePointAt(0)!,
        advanceWidth: lsb * 2 + width,
        path: p,
      }),
    );
  };

  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    makeRectGlyph(ch, ch, capY, Math.round(upm * 0.48));
  }
  for (const ch of 'abcdefghijklmnopqrstuvwxyz') {
    makeRectGlyph(ch, ch, xY, Math.round(upm * 0.4));
  }
  const digitNames = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  for (let i = 0; i < 10; i += 1) {
    makeRectGlyph(digitNames[i], String(i), capY, Math.round(upm * 0.44));
  }
  makeRectGlyph('exclam', '!', capY, Math.round(upm * 0.2));
  makeRectGlyph('hyphen', '-', Math.round(xY * 0.6), Math.round(upm * 0.28));

  const font = new opentype.Font({
    familyName: options.familyName ?? 'SynthLatin',
    styleName: 'Regular',
    unitsPerEm: upm,
    ascender,
    descender,
    glyphs,
  });

  let bytes: Uint8Array = new Uint8Array(font.toArrayBuffer());
  if (options.zeroOs2CapHeight) {
    const container = parseSfntContainer(bytes);
    const os2Raw = container.tables.get('OS/2');
    if (os2Raw && os2Raw.byteLength >= 90) {
      const patched = new Uint8Array(os2Raw);
      const view = new DataView(patched.buffer, patched.byteOffset, patched.byteLength);
      // Zero out sCapHeight (offset 88) and sxHeight (offset 86) to simulate legacy OS/2
      view.setInt16(86, 0, false);
      view.setInt16(88, 0, false);
      bytes = rebuildSfntWithTables(bytes, { upsert: { 'OS/2': patched } });
    }
  }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function readOs2Snapshot(sfntBytes: Uint8Array) {
  const container = parseSfntContainer(sfntBytes);
  const os2 = container.tables.get('OS/2');
  assert.ok(os2 && os2.byteLength >= 96, 'OS/2 table must be at least 96 bytes (v4)');
  const view = new DataView(os2.buffer, os2.byteOffset, os2.byteLength);
  return {
    version: view.getUint16(0, false),
    usWeightClass: view.getUint16(4, false),
    ulUnicodeRange1: view.getUint32(42, false),
    ulUnicodeRange2: view.getUint32(46, false),
    ulUnicodeRange3: view.getUint32(50, false),
    ulUnicodeRange4: view.getUint32(54, false),
    fsSelection: view.getUint16(62, false),
    sTypoAscender: view.getInt16(68, false),
    sTypoDescender: view.getInt16(70, false),
    sTypoLineGap: view.getInt16(72, false),
    usWinAscent: view.getUint16(74, false),
    usWinDescent: view.getUint16(76, false),
    ulCodePageRange1: view.getUint32(78, false),
    ulCodePageRange2: view.getUint32(82, false),
    sxHeight: view.getInt16(86, false),
    sCapHeight: view.getInt16(88, false),
  };
}

class MockWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<FontCompilerWorkerResponse>) => void) | null = null;
  onerror: ((event: Event | ErrorEvent) => void) | null = null;
  posted: Array<{ message: FontCompilerWorkerRequest; transfer?: Transferable[] }> = [];
  terminated = false;

  postMessage(message: FontCompilerWorkerRequest, transfer?: Transferable[]): void {
    this.posted.push({ message, transfer });
  }

  emitResponse(data: FontCompilerWorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<FontCompilerWorkerResponse>);
  }

  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }

  terminate(): void {
    this.terminated = true;
  }
}

// ============================================================================
// 5.1 — SFNT Table Integrity, OS/2 Unicode/CodePage Ranges & Weight Variants
// ============================================================================

test('P5.1: computeOs2UnicodeAndCodePageRanges distinguishes Arabic-only vs Arabic+Latin fonts', () => {
  const arabicOnly = computeOs2UnicodeAndCodePageRanges([0x0020, 0x0627, 0x0628, 0x0644, 0x064e]);
  assert.equal((arabicOnly.ulUnicodeRange1 & (1 << 0)) !== 0, false, 'Basic Latin bit should be 0 for Arabic-only');
  assert.equal((arabicOnly.ulUnicodeRange1 & (1 << 13)) !== 0, true, 'Arabic Unicode range bit 13 must be set');
  assert.equal((arabicOnly.ulCodePageRange1 & (1 << 6)) !== 0, true, 'Arabic 1256 code page bit 6 must be set');

  const bilingual = computeOs2UnicodeAndCodePageRanges([0x0020, 0x0041, 0x0061, 0x0032, 0x0627, 0x0628]);
  assert.equal((bilingual.ulUnicodeRange1 & (1 << 0)) !== 0, true, 'Basic Latin bit 0 must be set');
  assert.equal((bilingual.ulUnicodeRange1 & (1 << 13)) !== 0, true, 'Arabic bit 13 must be set');
  assert.equal((bilingual.ulCodePageRange1 & (1 << 0)) !== 0, true, 'Latin-1 1252 bit 0 must be set');
  assert.equal((bilingual.ulCodePageRange1 & (1 << 6)) !== 0, true, 'Arabic 1256 bit 6 must be set');
});

test('P5.1: All 5 weight variants (Light 300 .. Black 900) compile with matching OS/2.usWeightClass, Webfont CSS weight, and valid SFNT checksums', async () => {
  const baseProject = createSampleDemoFontProject();
  const variants = [
    { styleName: 'Regular', expectedWeight: 400, project: baseProject },
    ...WEIGHT_VARIANT_PRESETS.map((preset) => {
      const { variantProject } = createWeightVariantProject(baseProject, {
        styleName: preset.styleName,
        weightMultiplier: preset.multiplier,
        rebalanceSpacing: false,
      });
      return {
        styleName: preset.styleName,
        expectedWeight: inferWeightClassFromStyleName(preset.styleName),
        project: variantProject,
      };
    }),
  ];

  assert.deepEqual(
    variants.map((v) => [v.styleName, v.expectedWeight]),
    [
      ['Regular', 400],
      ['Light', 300],
      ['Medium', 500],
      ['Bold', 700],
      ['Black', 900],
    ],
  );

  for (const variant of variants) {
    const otf = compileLocalFont(variant.project, { format: 'otf', includeGpos: true, includeLegacyKern: true });
    const ttf = compileLocalFont(variant.project, { format: 'ttf', includeGpos: true, includeLegacyKern: true });

    assert.equal(verifySfntChecksums(otf.bytes).valid, true, `OTF checksums valid for ${variant.styleName}`);
    assert.equal(verifySfntChecksums(ttf.bytes).valid, true, `TTF checksums valid for ${variant.styleName}`);

    for (const [label, bytes] of [
      ['OTF', otf.bytes],
      ['TTF', ttf.bytes],
    ] as const) {
      const container = parseSfntContainer(bytes);
      for (const requiredTable of ['head', 'hhea', 'OS/2', 'cmap', 'GDEF', 'GSUB', 'GPOS']) {
        assert.ok(
          container.tables.has(requiredTable),
          `${label} (${variant.styleName}) must include ${requiredTable} table`,
        );
      }

      const os2Info = readOs2Snapshot(bytes);
      assert.equal(os2Info.usWeightClass, variant.expectedWeight, `${label} usWeightClass`);
      assert.equal(os2Info.sxHeight, variant.project.metrics.xHeight, `${label} OS/2.sxHeight`);
      assert.equal(os2Info.sCapHeight, variant.project.metrics.capHeight, `${label} OS/2.sCapHeight`);
      assert.equal(
        (os2Info.ulUnicodeRange1 & (1 << 13)) !== 0,
        true,
        `${label} Arabic Unicode bit 13 set`,
      );
      assert.equal(
        (os2Info.ulCodePageRange1 & (1 << 6)) !== 0,
        true,
        `${label} Arabic 1256 code page bit 6 set`,
      );
      assert.equal(
        os2Info.sTypoAscender,
        variant.project.metrics.ascender,
        `${label} sTypoAscender matches project ascender`,
      );
      assert.equal(
        os2Info.sTypoDescender,
        variant.project.metrics.descender,
        `${label} sTypoDescender matches project descender`,
      );
      assert.equal(os2Info.sTypoLineGap, 0);

      // Verify hhea ascender/descender stay synchronized with OS/2
      const hheaBytes = container.tables.get('hhea')!;
      const hheaView = new DataView(
        hheaBytes.buffer,
        hheaBytes.byteOffset,
        hheaBytes.byteLength,
      );
      assert.equal(hheaView.getInt16(4, false), variant.project.metrics.ascender, `${label} hhea.ascender`);
      assert.equal(hheaView.getInt16(6, false), variant.project.metrics.descender, `${label} hhea.descender`);
    }
  }

  // Verify Webfont Kit CSS font-weight matches Bold (700)
  const boldVariant = variants.find((v) => v.styleName === 'Bold')!;
  const kit = await buildWebfontKitAsync(boldVariant.project);
  assert.match(kit.stylesheetCss, /font-weight:\s*700;/);
});

// ============================================================================
// 5.2 — Full 4-Format Round-Trip Fidelity (OTF, TTF, WOFF, WOFF2) + Bilingual
// ============================================================================

test('P5.2: Bilingual Arabic + merged-Latin font round-trips cleanly across OTF, TTF, WOFF, and WOFF2 with HarfBuzz + opentype.js parity', async () => {
  const baseProject = createSampleDemoFontProject();
  baseProject.kerningPairs = [
    {
      id: 'kern_rt_1',
      rightGlyph: 'alef',
      leftGlyph: 'beh',
      value: -55,
    },
    {
      id: 'kern_rt_2',
      rightGlyph: 'dal',
      leftGlyph: 'alef',
      value: -40,
    },
  ];

  const latinBuf = buildSyntheticLatinFontBuffer({
    unitsPerEm: 1000,
    capHeightY: 700,
    xHeightY: 500,
  });

  const merged = await mergeLatinCompanionFromFontBuffer(latinBuf, 'SynthLatin.otf', baseProject, {
    includeDigits: true,
    includeUppercase: true,
    includeLowercase: true,
    includePunctuation: true,
    autoMatchCapHeight: true,
    overwriteExisting: false,
  });
  assert.equal(merged.ok, true);
  assert.ok(merged.importedCount >= 60, `expected >= 60 merged Latin glyphs, got ${merged.importedCount}`);

  const bilingualProject = merged.nextProject;

  // Cross-system check: JS Preview must resolve merged Latin letters natively (0 uncovered!)
  const jsPreview = shapeArabicTextForPreview('مرحبا MAHARIF 2026', bilingualProject);
  const uncoveredChars = jsPreview.tokens.filter((t) => t.kind === 'uncovered').map((t) => t.sourceText);
  assert.equal(
    jsPreview.stats.uncovered,
    0,
    `JS Preview should resolve Arabic + merged Latin + ASCII digits with 0 uncovered tokens, got: ${JSON.stringify(uncoveredChars)}`,
  );

  // Check OS/2 sets BOTH Basic Latin and Arabic bits on bilingual export
  const formats: LocalFontFormat[] = ['otf', 'ttf', 'woff', 'woff2'];
  const baselineBeh = bilingualProject.glyphs.find((g) => g.productionName === 'beh')!;
  const baselineCapM = bilingualProject.glyphs.find((g) => g.productionName === 'M')!;

  for (const format of formats) {
    const compiled = await compileLocalFontAsync(bilingualProject, {
      format,
      includeGpos: true,
      includeLegacyKern: true,
    });
    assert.ok(compiled.bytes.byteLength > 1000, `${format} binary should be non-trivial`);

    // Unpack container to raw SFNT for OS/2 + opentype.js + HarfBuzz inspection
    let sfntBytes: Uint8Array;
    if (format === 'woff') {
      sfntBytes = unpackWoff1ToSfnt(compiled.bytes);
    } else if (format === 'woff2') {
      sfntBytes = await decodeWoff2ToSfnt(compiled.arrayBuffer);
    } else {
      sfntBytes = compiled.bytes;
    }

    assert.equal(verifySfntChecksums(sfntBytes).valid, true, `${format} unpacked SFNT checksums valid`);

    const os2Info = readOs2Snapshot(sfntBytes);
    assert.equal((os2Info.ulUnicodeRange1 & (1 << 0)) !== 0, true, `${format} Basic Latin bit set`);
    assert.equal((os2Info.ulUnicodeRange1 & (1 << 13)) !== 0, true, `${format} Arabic bit set`);
    assert.equal((os2Info.ulCodePageRange1 & (1 << 0)) !== 0, true, `${format} Latin-1 CP bit set`);
    assert.equal((os2Info.ulCodePageRange1 & (1 << 6)) !== 0, true, `${format} Arabic CP bit set`);
    assert.equal(os2Info.sCapHeight, bilingualProject.metrics.capHeight);
    assert.equal(os2Info.sxHeight, bilingualProject.metrics.xHeight);

    // Parse with opentype.js
    const sfntAb = sfntBytes.buffer.slice(
      sfntBytes.byteOffset,
      sfntBytes.byteOffset + sfntBytes.byteLength,
    ) as ArrayBuffer;
    const parsedOt = opentype.parse(sfntAb);
    assert.equal(parsedOt.unitsPerEm, bilingualProject.metrics.unitsPerEm);
    assert.ok(parsedOt.charToGlyph('M').index > 0, `${format} cmap maps Latin 'M'`);
    assert.ok(parsedOt.charToGlyph('ب').index > 0, `${format} cmap maps Arabic 'ب'`);

    // Shape Arabic + Latin with HarfBuzz WASM (directly on compiled binary including WOFF/WOFF2)
    const hbArabic = await shapeTextWithLocalHarfBuzz(compiled.bytes, 'مرحبا سلام لا', {
      script: 'Arab',
      language: 'ar',
    });
    assert.equal(hbArabic.verifiedByHarfBuzz, true, `${format} HarfBuzz Arabic shaping verified`);
    assert.ok(hbArabic.glyphs.length >= 6, `${format} HarfBuzz produced Arabic glyphs`);
    assert.ok(
      hbArabic.glyphs.every((g) => g.glyphId > 0),
      `${format} HarfBuzz resolved all Arabic glyphs without .notdef`,
    );

    const hbLatin = await shapeTextWithLocalHarfBuzz(compiled.bytes, 'MAHARIF 2026', {
      script: 'Latn',
      language: 'en',
    });
    assert.equal(hbLatin.verifiedByHarfBuzz, true, `${format} HarfBuzz Latin shaping verified`);
    assert.equal(hbLatin.glyphs.length, 12);
    assert.ok(
      hbLatin.glyphs.every((g) => g.glyphId > 0),
      `${format} HarfBuzz resolved all Latin/digit glyphs without .notdef`,
    );

    // Re-import compiled binary via inspectFontBinaryAsync + buildProjectFromFontInspection
    const inspection = await inspectFontBinaryAsync(compiled.arrayBuffer, compiled.filename);
    assert.equal(inspection.ok, true, `${format} re-import inspection succeeded: ${inspection.errors.join('; ')}`);
    assert.equal(inspection.metrics.unitsPerEm, bilingualProject.metrics.unitsPerEm);
    assert.equal(inspection.metrics.capHeight, bilingualProject.metrics.capHeight);
    assert.equal(inspection.metrics.xHeight, bilingualProject.metrics.xHeight);
    assert.ok(
      inspection.detectedFeatures.includes('init') &&
        inspection.detectedFeatures.includes('medi') &&
        inspection.detectedFeatures.includes('fina'),
      `${format} detected Arabic positional GSUB features`,
    );

    const reimported = buildProjectFromFontInspection(inspection, {
      coverageMode: 'detected',
      autoGenerateAnchors: true,
      importKerningPairs: true,
    });

    // Verify Arabic AND merged Latin glyphs survived the round-trip intact
    const rtBeh = reimported.glyphs.find((g) => g.productionName === 'beh');
    const rtCapM = reimported.glyphs.find((g) => g.productionName === 'M');
    const rtLowerA = reimported.glyphs.find((g) => g.productionName === 'a');
    const rtDigit2 = reimported.glyphs.find((g) => g.productionName === 'two');

    assert.ok(rtBeh?.asset, `${format} round-trip preserved Arabic beh`);
    assert.equal(rtBeh!.metrics.advanceWidth, baselineBeh.metrics.advanceWidth, `${format} beh advanceWidth preserved`);
    assert.ok(rtBeh!.anchors.length >= 2, `${format} re-imported Arabic base has auto anchors`);

    assert.ok(rtCapM?.asset, `${format} round-trip preserved merged Latin 'M'`);
    assert.equal(rtCapM!.metrics.advanceWidth, baselineCapM.metrics.advanceWidth, `${format} Latin 'M' advanceWidth preserved`);
    assert.ok(rtLowerA?.asset, `${format} round-trip preserved merged Latin 'a'`);
    assert.ok(rtDigit2?.asset, `${format} round-trip preserved merged ASCII digit '2'`);

    // Verify kerning pairs survived
    assert.ok(
      reimported.kerningPairs.some(
        (kp) => kp.rightGlyph === 'alef' && kp.leftGlyph === 'beh' && kp.value === -55,
      ),
      `${format} round-trip preserved alef+beh kerning pair`,
    );
  }
});

// ============================================================================
// 5.3 — Latin Companion Merger Stress (UPM 1000/2048, WOFF/WOFF2, Missing sCapHeight, Arabic Immutability)
// ============================================================================

test('P5.3: Latin merger handles UPM 1000, UPM 2048, WOFF1, WOFF2, and missing OS/2.sCapHeight with ZERO mutation of Arabic glyphs', async () => {
  const baseProject = createSampleDemoFontProject();
  const snapshotArabicGlyphs = (proj: typeof baseProject) =>
    proj.glyphs
      .filter(
        (g) =>
          g.category === 'arabic_letters' ||
          g.category === 'hamza_forms' ||
          g.category === 'diacritics' ||
          g.category === 'ligatures',
      )
      .map((g) => ({
        id: g.id,
        productionName: g.productionName,
        advanceWidth: g.metrics.advanceWidth,
        paths: g.asset?.normalizedPathData ?? null,
        anchors: g.anchors,
      }));

  const originalArabicSnapshot = snapshotArabicGlyphs(baseProject);

  // Case A: UPM=2048 font with ZEROED OS/2.sCapHeight and custom 'H' outline at 1400u
  const upm2048NoCap = buildSyntheticLatinFontBuffer({
    unitsPerEm: 2048,
    ascender: 1900,
    descender: -400,
    capHeightY: 1400,
    xHeightY: 1000,
    zeroOs2CapHeight: true,
    familyName: 'NoCap2048',
  });

  const merged2048 = await mergeLatinCompanionFromFontBuffer(
    upm2048NoCap,
    'NoCap2048.otf',
    baseProject,
    {
      includeDigits: true,
      includeUppercase: true,
      includeLowercase: true,
      includePunctuation: false,
      autoMatchCapHeight: true,
      overwriteExisting: true,
    },
  );
  assert.equal(merged2048.ok, true);
  assert.equal(merged2048.importedCount, 62); // 10 digits + 26 upper + 26 lower

  // Verify measured 'H' height matched targetProject.metrics.capHeight within ±3 font units
  const mergedH = merged2048.nextProject.glyphs.find((g) => g.productionName === 'H');
  assert.ok(mergedH?.asset);
  assert.ok(
    Math.abs(mergedH!.asset!.boundsInFontUnits.maxY - baseProject.metrics.capHeight) <= 3,
    `Expected scaled H maxY (${mergedH!.asset!.boundsInFontUnits.maxY}) to match project capHeight (${baseProject.metrics.capHeight})`,
  );

  // Verify ZERO mutation of any Arabic glyph
  assert.deepEqual(
    snapshotArabicGlyphs(merged2048.nextProject),
    originalArabicSnapshot,
    'Every Arabic glyph must remain byte-for-byte identical after Latin merge',
  );

  // Case B: WOFF 1.0 packaged Latin font (UPM=1000)
  const latin1000 = buildSyntheticLatinFontBuffer({
    unitsPerEm: 1000,
    capHeightY: 680,
    xHeightY: 480,
    familyName: 'Woff1Latin',
  });
  const woff1Bytes = packageWoff1(new Uint8Array(latin1000));
  const woff1Ab = woff1Bytes.buffer.slice(
    woff1Bytes.byteOffset,
    woff1Bytes.byteOffset + woff1Bytes.byteLength,
  ) as ArrayBuffer;

  const mergedWoff1 = await mergeLatinCompanionFromFontBuffer(
    woff1Ab,
    'Woff1Latin.woff',
    baseProject,
    {
      includeDigits: false,
      includeUppercase: true,
      includeLowercase: false,
      includePunctuation: false,
      autoMatchCapHeight: true,
      overwriteExisting: true,
    },
  );
  assert.equal(mergedWoff1.ok, true, `WOFF1 Latin merge failed: ${mergedWoff1.error}`);
  assert.equal(mergedWoff1.importedCount, 26);
  assert.deepEqual(snapshotArabicGlyphs(mergedWoff1.nextProject), originalArabicSnapshot);

  // Case C: WOFF 2.0 packaged Latin font
  const woff2Bytes = await encodeWoff2FromSfnt(new Uint8Array(latin1000));
  const woff2Ab = woff2Bytes.buffer.slice(
    woff2Bytes.byteOffset,
    woff2Bytes.byteOffset + woff2Bytes.byteLength,
  ) as ArrayBuffer;

  const mergedWoff2 = await mergeLatinCompanionFromFontBuffer(
    woff2Ab,
    'Woff2Latin.woff2',
    baseProject,
    {
      includeDigits: true,
      includeUppercase: true,
      includeLowercase: true,
      includePunctuation: true,
      autoMatchCapHeight: true,
      overwriteExisting: true,
    },
  );
  assert.equal(mergedWoff2.ok, true, `WOFF2 Latin merge failed: ${mergedWoff2.error}`);
  assert.ok(mergedWoff2.importedCount >= 62);
  assert.deepEqual(snapshotArabicGlyphs(mergedWoff2.nextProject), originalArabicSnapshot);
});

// ============================================================================
// 5.4 — Worker Mid-Flight Cancellation & Crash Recovery Fallback
// ============================================================================

test('P5.4: Worker client cleanly cancels mid-flight compileFormatMatrix and recovers via main-thread fallback after worker crash', async () => {
  const project = createSampleDemoFontProject();
  const mockWorker = new MockWorker();
  const client = createFontCompilerWorkerClient({
    createWorker: () => mockWorker,
  });

  assert.equal(client.isWorkerEnabled(), true);

  // 1) Mid-flight AbortSignal cancellation during worker matrix compile
  const abortController = new AbortController();
  const pendingMatrix = client.compileFormatMatrix(
    project,
    { includeGpos: true },
    { signal: abortController.signal },
  );
  assert.equal(mockWorker.posted.length, 1);
  assert.equal(mockWorker.posted[0].message.type, 'compileMatrix');

  abortController.abort();
  await assert.rejects(() => pendingMatrix, (err) => isAbortError(err));
  assert.equal(mockWorker.posted.length, 2);
  assert.equal(mockWorker.posted[1].message.type, 'cancel');

  // 2) Simulated Worker crash while compiling -> terminates crashed worker, disables worker mode,
  //    and transparently succeeds on the next compile call via main-thread fallback
  const crashPending = client.compileLocalFont(project, { format: 'otf' });
  mockWorker.emitError('Simulated WASM OOM crash in font compiler worker');
  await assert.rejects(() => crashPending, /Simulated WASM OOM crash/);
  assert.equal(mockWorker.terminated, true);
  assert.equal(client.isWorkerEnabled(), false);

  const recoveredOtf = await client.compileLocalFont(project, { format: 'otf' });
  assert.equal(recoveredOtf.format, 'otf');
  assert.equal(verifySfntChecksums(recoveredOtf.bytes).valid, true);
  assert.ok(recoveredOtf.glyphCount >= 10);
});
