import assert from 'node:assert/strict';
import test from 'node:test';
import { getCoveragePresetConfig } from '../arabicInventory';
import { buildProjectFromFontInspection, inspectFontBinary } from '../fontBinaryImporter';
import { compileLocalFont } from '../localFontCompiler';
import { createFontProject } from '../projectFactory';
import { FontProjectSchema } from '../schemas';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import type { GlyphDefinition } from '../types';

function makeRectPatch(width: number, height: number, lsb = 50, rsb = 50) {
  const d = `M ${lsb} 0 L ${lsb + width} 0 L ${lsb + width} ${height} L ${lsb} ${height} Z`;
  return {
    status: 'ready' as const,
    asset: {
      id: `asset_${Math.random().toString(36).slice(2, 8)}`,
      originalFilename: 'fixture.svg',
      importedAt: '2026-06-01T00:00:00.000Z',
      rawSvg: `<svg><path d="${d}"/></svg>`,
      normalizedPathData: [d],
      fillRule: 'nonzero' as const,
      viewBox: { x: 0, y: 0, width: lsb + width + rsb, height: 1000 },
      boundsInFontUnits: {
        minX: lsb,
        minY: 0,
        maxX: lsb + width,
        maxY: height,
        width,
        height,
      },
      warnings: [],
    },
    metrics: {
      advanceWidth: lsb + width + rsb,
      leftSideBearing: lsb,
      rightSideBearing: rsb,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
  };
}

test('Phase 1: preserves authentic GPOS mark/mkmk/curs anchors & fills only missing anchors on import', () => {
  const source = createFontProject({
    familyName: 'GposRoundTrip',
    styleName: 'Regular',
    designer: 'Maharif QA',
    foundry: 'Maharif',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  // Assign custom, non-heuristic anchor coordinates to verify authentic binary GPOS preservation
  source.glyphs = source.glyphs.map((g) => {
    if (g.productionName === 'beh') {
      return {
        ...g,
        ...makeRectPatch(500, 260, 50, 50),
        anchors: [
          { id: 'a1', name: 'top', anchorClass: 'top', x: 317, y: 619 },
          { id: 'a2', name: 'bottom', anchorClass: 'bottom', x: 283, y: -147 },
        ],
      };
    }
    if (g.productionName === 'beh.init') {
      return {
        ...g,
        ...makeRectPatch(360, 240, 20, 40),
        anchors: [
          // Intentionally omit `bottom` so we verify selective fallback generation!
          { id: 'a3', name: 'top', anchorClass: 'top', x: 211, y: 587 },
          { id: 'a4', name: 'exit', anchorClass: 'exit', x: 18, y: 14 },
        ],
      };
    }
    if (g.productionName === 'beh.fina') {
      return {
        ...g,
        ...makeRectPatch(460, 260, 50, 20),
        anchors: [
          { id: 'a5', name: 'top', anchorClass: 'top', x: 255, y: 595 },
          { id: 'a6', name: 'entry', anchorClass: 'entry', x: 507, y: 19 },
        ],
      };
    }
    if (g.productionName === 'fatha') {
      return {
        ...g,
        ...makeRectPatch(140, 80, 10, 10),
        metrics: {
          ...g.metrics,
          advanceWidth: 0,
          leftSideBearing: 10,
          rightSideBearing: -150,
        },
        anchors: [
          { id: 'a7', name: '_top', anchorClass: 'mark_top', x: 77, y: -23 },
          { id: 'a8', name: 'top', anchorClass: 'top', x: 81, y: 129 },
        ],
      };
    }
    if (g.productionName === 'kasra') {
      return {
        ...g,
        ...makeRectPatch(140, 80, 10, 10),
        metrics: {
          ...g.metrics,
          advanceWidth: 0,
          leftSideBearing: 10,
          rightSideBearing: -150,
        },
        anchors: [
          { id: 'a9', name: '_bottom', anchorClass: 'mark_bottom', x: 73, y: 103 },
          { id: 'a10', name: 'bottom', anchorClass: 'bottom', x: 79, y: -41 },
        ],
      };
    }
    if (g.productionName === 'shadda') {
      return {
        ...g,
        ...makeRectPatch(160, 110, 10, 10),
        metrics: {
          ...g.metrics,
          advanceWidth: 0,
          leftSideBearing: 10,
          rightSideBearing: -170,
        },
        anchors: [
          { id: 'a11', name: '_top', anchorClass: 'mark_top', x: 89, y: -17 },
          { id: 'a12', name: 'top', anchorClass: 'top', x: 93, y: 163 },
        ],
      };
    }
    if (g.productionName === 'alef') {
      return {
        ...g,
        ...makeRectPatch(120, 720, 60, 60),
        anchors: [{ id: 'a13', name: 'top', anchorClass: 'top', x: 125, y: 765 }],
      };
    }
    return g;
  });

  source.shapingConfig.enableMarkToBase = true;
  source.shapingConfig.enableMarkToMark = true;
  source.shapingConfig.enableCursiveAttachment = true;

  const compiled = compileLocalFont(source, { format: 'otf' });
  const buf = compiled.bytes.buffer.slice(
    compiled.bytes.byteOffset,
    compiled.bytes.byteOffset + compiled.bytes.byteLength,
  ) as ArrayBuffer;

  const inspection = inspectFontBinary(buf, 'gpos-roundtrip.otf');
  assert.equal(inspection.ok, true);
  assert.equal(inspection.importedGposSummary.hasGposTable, true);
  assert.equal(inspection.importedGposSummary.hasCursiveAttachment, true);
  assert.ok(inspection.importedGposSummary.totalImportedAnchors >= 10);

  const reimported = buildProjectFromFontInspection(inspection, {
    coverageMode: 'full_arabic_editorial',
    autoGenerateAnchors: true,
  });

  assert.equal(reimported.shapingConfig.enableCursiveAttachment, true);

  const byName = new Map(reimported.glyphs.map((g) => [g.productionName, g]));
  const beh = byName.get('beh')!;
  const behTop = beh.anchors.find((a) => a.anchorClass === 'top');
  const behBottom = beh.anchors.find((a) => a.anchorClass === 'bottom');
  assert.deepEqual({ x: behTop?.x, y: behTop?.y }, { x: 317, y: 619 });
  assert.deepEqual({ x: behBottom?.x, y: behBottom?.y }, { x: 283, y: -147 });

  const behInit = byName.get('beh.init')!;
  const behInitTop = behInit.anchors.find((a) => a.anchorClass === 'top');
  const behInitExit = behInit.anchors.find((a) => a.anchorClass === 'exit');
  const behInitBottom = behInit.anchors.find((a) => a.anchorClass === 'bottom');
  assert.deepEqual({ x: behInitTop?.x, y: behInitTop?.y }, { x: 211, y: 587 });
  assert.deepEqual({ x: behInitExit?.x, y: behInitExit?.y }, { x: 18, y: 14 });
  assert.ok(behInitBottom, 'missing recommended bottom anchor should be auto-generated');

  const behFina = byName.get('beh.fina')!;
  const behFinaEntry = behFina.anchors.find((a) => a.anchorClass === 'entry');
  assert.deepEqual({ x: behFinaEntry?.x, y: behFinaEntry?.y }, { x: 507, y: 19 });

  const shadda = byName.get('shadda')!;
  const shaddaMarkTop = shadda.anchors.find((a) => a.anchorClass === 'mark_top');
  const shaddaCarrierTop = shadda.anchors.find((a) => a.anchorClass === 'top');
  assert.deepEqual({ x: shaddaMarkTop?.x, y: shaddaMarkTop?.y }, { x: 89, y: -17 });
  assert.deepEqual({ x: shaddaCarrierTop?.x, y: shaddaCarrierTop?.y }, { x: 93, y: 163 });

  const kasra = byName.get('kasra')!;
  const kasraMarkBottom = kasra.anchors.find((a) => a.anchorClass === 'mark_bottom');
  assert.deepEqual({ x: kasraMarkBottom?.x, y: kasraMarkBottom?.y }, { x: 73, y: 103 });
});

test('Phase 1: lossless GSUB round-trip for locl (FAR/URD), ccmp (T2 & T4), custom liga/dlig, and calt/cswh (T6) verified via HarfBuzz WASM', async () => {
  const source = createFontProject({
    familyName: 'GsubLossless',
    styleName: 'Regular',
    designer: 'Maharif QA',
    foundry: 'Maharif',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  const requiredNames = [
    'alef',
    'alef.fina',
    'beh',
    'beh.init',
    'beh.medi',
    'beh.fina',
    'reh',
    'reh.fina',
    'seen',
    'seen.init',
    'seen.medi',
    'seen.fina',
    'meem',
    'meem.init',
    'meem.medi',
    'meem.fina',
    'heh',
    'heh.medi',
    'heh.medi.alt',
    'fatha',
    'shadda',
  ];

  source.glyphs = source.glyphs.map((g) => {
    if (!requiredNames.includes(g.productionName)) return g;
    const width = g.productionName === 'heh.medi.alt' ? 377 : 320;
    return {
      ...g,
      ...makeRectPatch(width, 280, 40, 40),
    };
  });

  // Add custom target glyphs: a Persian locl variant of `reh`, a custom ligature `beh_reh_lig`,
  // and a contextual swash alternate `seen.fina.cswh`
  const now = new Date().toISOString();
  const customGlyphs: GlyphDefinition[] = [
    {
      id: 'glyph_custom_reh_far',
      productionName: 'reh.far',
      category: 'alternates',
      baseChar: 'ر',
      referenceDisplay: 'ر',
      unicode: null,
      baseUnicode: 'U+0631',
      arabicName: 'راء فارسية',
      transliteration: 'Reh FAR',
      joiningType: 'right',
      form: 'isolated',
      openTypeFeature: 'locl',
      required: false,
      ...makeRectPatch(290, 260, 35, 35),
      components: [],
      anchors: [],
      guides: [],
      validationIssues: [],
      notes: '',
      updatedAt: now,
    },
    {
      id: 'glyph_custom_beh_reh_lig',
      productionName: 'lig_beh_reh',
      category: 'ligatures',
      baseChar: 'بر',
      referenceDisplay: 'بر',
      unicode: null,
      baseUnicode: null,
      ligatureComponents: ['beh.init', 'reh.fina'],
      arabicName: 'تركيب باء راء',
      transliteration: 'Beh-Reh Ligature',
      joiningType: 'ligature',
      form: 'ligature',
      openTypeFeature: 'dlig',
      required: false,
      ...makeRectPatch(540, 310, 45, 45),
      components: [],
      anchors: [],
      guides: [],
      validationIssues: [],
      notes: '',
      updatedAt: now,
    },
    {
      id: 'glyph_custom_seen_cswh',
      productionName: 'seen.fina.swsh',
      category: 'alternates',
      baseChar: 'س',
      referenceDisplay: 'ـس',
      unicode: null,
      baseUnicode: 'U+0633',
      arabicName: 'سين نهائية ممدودة',
      transliteration: 'Seen Final Swash',
      joiningType: 'dual',
      form: 'final',
      openTypeFeature: 'cswh',
      required: false,
      ...makeRectPatch(610, 270, 30, 30),
      components: [],
      anchors: [],
      guides: [],
      validationIssues: [],
      notes: '',
      updatedAt: now,
    },
  ];
  source.glyphs.push(...customGlyphs);

  source.shapingConfig = {
    ...source.shapingConfig,
    enablePositionalForms: true,
    enableLocalization: true,
    enableGlyphComposition: true,
    enableContextualAlternates: true,
    enableDiscretionaryLigatures: true,
    localizationRules: [
      {
        id: 'locl_far_reh',
        languageTag: 'FAR ',
        targetGlyphName: 'reh',
        replacementGlyphName: 'reh.far',
        enabled: true,
      },
    ],
    compositionRules: [
      {
        id: 'ccmp_dec_beh',
        mode: 'decompose',
        inputGlyphNames: ['beh'],
        outputGlyphNames: ['beh.init', 'fatha'],
        enabled: true,
      },
      {
        id: 'ccmp_comp_shadda_fatha',
        mode: 'compose',
        inputGlyphNames: ['shadda', 'fatha'],
        outputGlyphNames: ['shadda'],
        enabled: true,
      },
    ],
    customLigatures: [
      {
        id: 'dlig_beh_reh',
        featureTag: 'dlig',
        components: ['beh.init', 'reh.fina'],
        replacementGlyphName: 'lig_beh_reh',
        enabled: true,
      },
    ],
    contextualRules: [
      {
        id: 'calt_beh_heh_meem',
        featureTag: 'calt',
        backtrack: ['beh.init'],
        targetGlyphName: 'heh.medi',
        lookahead: ['meem.fina'],
        replacementGlyphName: 'heh.medi.alt',
        enabled: true,
      },
      {
        id: 'cswh_seen_after_beh',
        featureTag: 'cswh',
        backtrack: ['beh.init'],
        targetGlyphName: 'seen.fina',
        lookahead: [],
        replacementGlyphName: 'seen.fina.swsh',
        enabled: true,
      },
    ],
  };

  const compiled1 = compileLocalFont(source, { format: 'otf' });
  const buf1 = compiled1.bytes.buffer.slice(
    compiled1.bytes.byteOffset,
    compiled1.bytes.byteOffset + compiled1.bytes.byteLength,
  ) as ArrayBuffer;

  const inspection = inspectFontBinary(buf1, 'gsub-lossless.otf');
  assert.equal(inspection.ok, true);

  // Verify all 4 rule families were extracted cleanly from binary GSUB
  assert.ok(
    inspection.importedShapingRules.localizationRules.some(
      (r) => r.languageTag === 'FAR ' && r.targetGlyphName === 'reh' && r.replacementGlyphName === 'reh.far',
    ),
    'locl FAR rule should be extracted from binary GSUB',
  );
  assert.ok(
    inspection.importedShapingRules.compositionRules.some(
      (r) =>
        r.mode === 'decompose' &&
        r.inputGlyphNames[0] === 'beh' &&
        r.outputGlyphNames.join(',') === 'beh.init,fatha',
    ),
    'ccmp LookupType 2 decomposition should be extracted from binary GSUB',
  );
  assert.ok(
    inspection.importedShapingRules.compositionRules.some(
      (r) =>
        r.mode === 'compose' &&
        r.inputGlyphNames.join(',') === 'shadda,fatha' &&
        r.outputGlyphNames[0] === 'shadda',
    ),
    'ccmp LookupType 4 composition should be extracted from binary GSUB',
  );
  assert.ok(
    inspection.importedShapingRules.customLigatures.some(
      (r) =>
        r.featureTag === 'dlig' &&
        r.components.join(',') === 'beh.init,reh.fina' &&
        r.replacementGlyphName === 'lig_beh_reh',
    ),
    'custom dlig ligature rule should be extracted from binary GSUB',
  );
  assert.ok(
    inspection.importedShapingRules.contextualRules.some(
      (r) =>
        r.featureTag === 'calt' &&
        r.backtrack.join(',') === 'beh.init' &&
        r.targetGlyphName === 'heh.medi' &&
        r.lookahead.join(',') === 'meem.fina' &&
        r.replacementGlyphName === 'heh.medi.alt',
    ),
    'calt LookupType 6 rule should be extracted from binary GSUB',
  );
  assert.ok(
    inspection.importedShapingRules.contextualRules.some(
      (r) =>
        r.featureTag === 'cswh' &&
        r.backtrack.join(',') === 'beh.init' &&
        r.targetGlyphName === 'seen.fina' &&
        r.replacementGlyphName === 'seen.fina.swsh',
    ),
    'cswh LookupType 6 rule should be extracted from binary GSUB',
  );

  // Materialize & re-compile the imported project, then verify live shaping in HarfBuzz WASM
  const reimported = buildProjectFromFontInspection(inspection, {
    coverageMode: 'full_arabic_editorial',
    autoGenerateAnchors: true,
  });
  FontProjectSchema.parse(reimported);

  const compiled2 = compileLocalFont(reimported, { format: 'otf' });

  // Verify `calt` fires on "بهم" -> produces `heh.medi.alt` in HarfBuzz WASM
  const caltShaped = await shapeTextWithLocalHarfBuzz(compiled2.bytes, 'بهم', {
    script: 'Arab',
    features: ['calt'],
  });
  const glyphNamesCalt = caltShaped.glyphs.map((g) => g.glyphName);
  assert.ok(
    glyphNamesCalt.includes('heh.medi.alt'),
    `Expected re-imported calt rule to produce heh.medi.alt in HarfBuzz, got: ${glyphNamesCalt.join(', ')}`,
  );

  // Verify `dlig` fires on "بر" -> produces `lig_beh_reh` in HarfBuzz WASM
  const dligShaped = await shapeTextWithLocalHarfBuzz(compiled2.bytes, 'بر', {
    script: 'Arab',
    features: ['dlig'],
  });
  const glyphNamesDlig = dligShaped.glyphs.map((g) => g.glyphName);
  assert.ok(
    glyphNamesDlig.includes('lig_beh_reh'),
    `Expected re-imported dlig rule to produce lig_beh_reh in HarfBuzz, got: ${glyphNamesDlig.join(', ')}`,
  );

  // Verify `locl` under `fa` (FAR ) fires on "ر" -> produces `reh.far` in HarfBuzz WASM
  const loclShaped = await shapeTextWithLocalHarfBuzz(compiled2.bytes, 'ر', {
    script: 'Arab',
    language: 'fa',
    features: ['locl'],
  });
  const glyphNamesLocl = loclShaped.glyphs.map((g) => g.glyphName);
  assert.ok(
    glyphNamesLocl.includes('reh.far'),
    `Expected re-imported locl FAR rule to produce reh.far in HarfBuzz, got: ${glyphNamesLocl.join(', ')}`,
  );
});
