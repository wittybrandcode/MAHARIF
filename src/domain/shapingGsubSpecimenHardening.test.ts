import assert from 'node:assert/strict';
import test from 'node:test';
import { getCoveragePresetConfig } from './arabicInventory';
import { resolveArabicTextToLigaturePlan } from './arabicLigatureHelper';
import {
  shapeArabicTextForPreview,
  type ArabicShapingPreviewResult,
} from './arabicShapingEngine';
import { orderBidiRunsVisually, splitIntoBidiRuns } from './bidiRuns';
import { compileLocalFont } from './localFontCompiler';
import { createFontProject } from './projectFactory';
import {
  buildSpecimenPrintHtml,
  buildSpecimenSvgDocument,
  JOINING_MATRIX_ROWS,
  REAL_WORLD_SPECIMEN_CARDS,
} from './specimenGenerator';
import { createSampleDemoFontProject } from './starterSampleProject';
import type { FontProject, GlyphAsset, GlyphDefinition } from './types';
import { shapeTextWithLocalHarfBuzz } from '../services/localHarfBuzzShaper';

function makeBoxAsset(x1: number, y1: number, x2: number, y2: number): GlyphAsset {
  return {
    id: `asset_${x1}_${y1}_${x2}_${y2}`,
    originalFilename: 'test-box.svg',
    importedAt: '2026-12-16T00:00:00.000Z',
    rawSvg: `<svg viewBox="0 0 1000 1000"><path d="M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2} L ${x1} ${y2} Z"/></svg>`,
    normalizedPathData: [`M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2} L ${x1} ${y2} Z`],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: {
      minX: x1,
      minY: y1,
      maxX: x2,
      maxY: y2,
      width: x2 - x1,
      height: y2 - y1,
    },
    warnings: [],
  };
}

function makeLatinOrDigitGlyph(
  char: string,
  productionName: string,
  advanceWidth = 520,
): GlyphDefinition {
  const cpHex = char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0');
  const unicode = `U+${cpHex}`;
  return {
    id: `glyph_test_${productionName}`,
    arabicName: char,
    transliteration: productionName,
    productionName,
    referenceDisplay: char,
    unicode,
    baseChar: char,
    baseUnicode: unicode,
    category: /[0-9]/.test(char) ? 'numerals' : 'punctuation',
    joiningType: 'non_joining',
    form: 'isolated',
    openTypeFeature: null,
    required: false,
    status: 'ready',
    asset: makeBoxAsset(40, 0, advanceWidth - 40, 680),
    metrics: {
      advanceWidth,
      leftSideBearing: 40,
      rightSideBearing: 40,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-12-16T00:00:00.000Z',
  };
}

function makeCustomGlyph(
  id: string,
  productionName: string,
  category: GlyphDefinition['category'],
  form: GlyphDefinition['form'],
  openTypeFeature: GlyphDefinition['openTypeFeature'],
  baseChar = '',
  advanceWidth = 600,
): GlyphDefinition {
  return {
    id,
    arabicName: productionName,
    transliteration: productionName,
    productionName,
    referenceDisplay: baseChar || productionName,
    unicode: null,
    baseChar,
    baseUnicode: null,
    category,
    joiningType: category === 'ligatures' ? 'ligature' : 'dual',
    form,
    openTypeFeature,
    required: false,
    status: 'ready',
    asset: makeBoxAsset(40, 0, advanceWidth - 40, 540),
    metrics: {
      advanceWidth,
      leftSideBearing: 40,
      rightSideBearing: 40,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-12-16T00:00:00.000Z',
  };
}

/**
 * Builds a complete, fully outlined Arabic + Latin + Digits + Custom GSUB project
 * so every single glyph in our 10-sentence JS ↔ HarfBuzz parity suite compiles cleanly.
 */
function buildFullParityProject(): FontProject {
  const project = createFontProject({
    familyName: 'Maharif Parity',
    styleName: 'Regular',
    designer: 'MAHARIF QA',
    foundry: 'MAHARIF Studio',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });

  // Outline all inventory glyphs (excluding space) so cmap & GSUB cover 100% of Arabic forms
  project.glyphs = project.glyphs.map((g) => {
    if (g.productionName === 'space') {
      return {
        ...g,
        metrics: { ...g.metrics, advanceWidth: 260 },
      };
    }
    const isMark = g.category === 'diacritics' || g.form === 'mark';
    const aw = isMark ? 0 : g.productionName === 'tatweel' ? 300 : 520;
    return {
      ...g,
      status: 'ready' as const,
      asset: isMark ? makeBoxAsset(20, 620, 140, 720) : makeBoxAsset(40, 0, aw - 40, 560),
      metrics: {
        ...g.metrics,
        advanceWidth: aw,
        leftSideBearing: isMark ? 20 : 40,
        rightSideBearing: isMark ? 0 : 40,
      },
      anchors: isMark
        ? [
            { id: `am_${g.id}`, name: '_top', anchorClass: 'mark_top', x: 80, y: 610 },
            { id: `ac_${g.id}`, name: 'top', anchorClass: 'top', x: 80, y: 740 },
          ]
        : [
            { id: `ab_${g.id}`, name: 'top', anchorClass: 'top', x: 260, y: 580 },
            { id: `abb_${g.id}`, name: 'bottom', anchorClass: 'bottom', x: 260, y: -120 },
          ],
    };
  });

  // Add Latin letters + ASCII digits + common mixed punctuation for BiDi parity
  const latinChars: Array<[string, string]> = [
    ['M', 'M'],
    ['A', 'A'],
    ['H', 'H'],
    ['R', 'R'],
    ['I', 'I'],
    ['F', 'F'],
    ['p', 'p'],
    ['x', 'x'],
    ['0', 'zero'],
    ['1', 'one'],
    ['2', 'two'],
    ['4', 'four'],
    ['6', 'six'],
  ];
  for (const [ch, prod] of latinChars) {
    if (!project.glyphs.some((g) => g.productionName === prod)) {
      project.glyphs.push(makeLatinOrDigitGlyph(ch, prod, 500));
    }
  }

  // Add custom ligatures (`lam_meem.liga`, `allah.liga`) and contextual alternate (`beh.init.beforeHah`)
  project.glyphs.push(
    makeCustomGlyph('g_lig_lm', 'lam_meem.liga', 'ligatures', 'ligature', 'liga', 'لم', 760),
    makeCustomGlyph('g_lig_allah', 'allah.liga', 'ligatures', 'ligature', 'liga', 'لله', 900),
    makeCustomGlyph('g_ctx_bh', 'beh.init.beforeHah', 'alternates', 'initial', 'calt', 'ب', 540),
  );

  project.shapingConfig = {
    ...project.shapingConfig,
    enablePositionalForms: true,
    enableMandatoryLamAlef: true,
    enableMarkToBase: true,
    enableMarkToMark: true,
    enableContextualAlternates: true,
    enableDiscretionaryLigatures: true,
    enableStylisticAlternates: true,
    customLigatures: [
      {
        id: 'lig_lm',
        featureTag: 'liga',
        components: ['lam.init', 'meem.fina'],
        replacementGlyphName: 'lam_meem.liga',
        enabled: true,
      },
      {
        id: 'lig_allah',
        featureTag: 'liga',
        components: ['lam.init', 'lam.medi', 'heh.fina'],
        replacementGlyphName: 'allah.liga',
        enabled: true,
      },
    ],
    contextualRules: [
      {
        id: 'ctx_bh',
        featureTag: 'calt',
        backtrack: [],
        targetGlyphName: 'beh.init',
        lookahead: ['hah.medi'],
        replacementGlyphName: 'beh.init.beforeHah',
        enabled: true,
      },
    ],
  };

  return project;
}

/**
 * Converts JS preview tokens into the exact visual left-to-right glyph sequence
 * that HarfBuzz outputs (including canonical Arabic Shadda-before-vowel mark reordering
 * and RTL base/mark visual reversal vs LTR visual preservation).
 */
function extractJsVisualGlyphSequence(shaped: ArabicShapingPreviewResult): string[] {
  const visible = shaped.tokens
    .map((tok, logicalIdx) => ({ tok, logicalIdx }))
    .filter(({ tok }) => tok.kind !== 'whitespace' && tok.glyph !== null)
    .sort((a, b) => {
      if (a.tok.originX !== b.tok.originX) return a.tok.originX - b.tok.originX;
      return b.logicalIdx - a.logicalIdx;
    });

  const isShadda = (name: string) => name === 'shadda';
  const isShortVowel = (name: string) =>
    name === 'fatha' ||
    name === 'damma' ||
    name === 'kasra' ||
    name === 'fathatan' ||
    name === 'dammatan' ||
    name === 'kasratan';

  const result: string[] = [];
  for (const { tok } of visible) {
    // Canonical Arabic mark order: Shadda precedes short vowels logically
    const marks = tok.attachedMarks
      .map((m) => m.glyph?.productionName)
      .filter((n): n is string => Boolean(n));
    const orderedMarks = [...marks].sort((a, b) => {
      const pa = isShadda(a) ? 0 : isShortVowel(a) ? 1 : 2;
      const pb = isShadda(b) ? 0 : isShortVowel(b) ? 1 : 2;
      return pa - pb;
    });

    if (tok.direction === 'ltr') {
      result.push(tok.glyph!.productionName, ...orderedMarks);
    } else {
      // In RTL visual order, logical [base, mark1, mark2] appears left-to-right as [mark2, mark1, base]
      result.push(...[...orderedMarks].reverse(), tok.glyph!.productionName);
    }
  }
  return result;
}

test('4.1 — 10-sentence JS ↔ HarfBuzz WASM parity across joining, hamzas, Lam-Alef, mkmk, kashida, ZWNJ/ZWJ, custom GSUB, and BiDi', async () => {
  const project = buildFullParityProject();
  const compiled = compileLocalFont(project, { format: 'otf' });

  const referenceSentences: Array<{ id: string; text: string }> = [
    { id: '01_dual_right_joining', text: 'بسم الله الرحمن الرحيم' },
    { id: '02_right_joining_breaks', text: 'دار ورد ارزاق' },
    { id: '03_hamzas_and_marbuta', text: 'إيمان وأمل على شاطئ مدرسة' },
    { id: '04_mandatory_lam_alef_forms', text: 'لا لأ لإ لآ بلا فلا سلا' },
    { id: '05_shadda_and_vowels_mkmk', text: 'بِسْمِ اللَّهِ الرَّحْمَنِ لَا' },
    { id: '06_kashida_tatweel_joining', text: 'سـلام مـحـارف بـسـم' },
    { id: '07_zwnj_zwj_joining_controls', text: 'ب\u200Cب ب\u200D' },
    { id: '08_custom_liga_and_calt', text: 'لم لله بحب' },
    { id: '09_arabic_indic_numerals_bidi', text: 'عام ٢٠٢٦م في ١٢٣٤٥' },
    { id: '10_mixed_arabic_latin_digits_bidi', text: 'خط MAHARIF 2026 في 14px' },
  ];

  assert.equal(referenceSentences.length, 10);

  for (const sentence of referenceSentences) {
    const jsShaped = shapeArabicTextForPreview(sentence.text, project, {
      activeFeatures: ['calt', 'liga', 'dlig'],
    });
    const jsVisual = extractJsVisualGlyphSequence(jsShaped);

    const hbShaped = await shapeTextWithLocalHarfBuzz(compiled.bytes, sentence.text, {
      features: ['calt', 'liga', 'dlig'],
    });
    // HarfBuzz may emit zero-width space glyph for default-ignorable ZWNJ/ZWJ depending on cmap;
    // filter zero-advance invisible control glyphs when comparing joining controls.
    const hbVisual = hbShaped.glyphs
      .filter((g) => !(sentence.id === '07_zwnj_zwj_joining_controls' && g.glyphName === 'space' && g.xAdvance === 0))
      .map((g) => g.glyphName);

    assert.deepEqual(
      jsVisual,
      hbVisual,
      `JS ↔ HarfBuzz parity mismatch on sentence ${sentence.id} ("${sentence.text}"):\n  JS: ${JSON.stringify(jsVisual)}\n  HB: ${JSON.stringify(hbVisual)}`,
    );
  }
});

test('4.2 — Custom ligatures, calt, ss01 contextual isolation, and salt alternate parity', async () => {
  const project = buildFullParityProject();

  // Add a contextual ss01 alternate AND a standalone salt alternate to test strict feature isolation
  project.glyphs.push(
    makeCustomGlyph('g_ss01_ctx', 'beh.init.ss01ctx', 'alternates', 'initial', 'ss01', 'ب', 550),
    makeCustomGlyph('g_salt_beh', 'beh.init.salt', 'alternates', 'initial', 'salt', 'ب', 560),
  );
  project.shapingConfig.contextualRules = [
    ...(project.shapingConfig.contextualRules ?? []),
    {
      id: 'ctx_ss01_only_before_meem',
      featureTag: 'ss01',
      backtrack: [],
      targetGlyphName: 'beh.init',
      lookahead: ['meem.fina'],
      replacementGlyphName: 'beh.init.ss01ctx',
      enabled: true,
    },
  ];

  // 1. resolveArabicTextToLigaturePlan ignores existing custom rules and returns exact positional components
  const lmPlan = resolveArabicTextToLigaturePlan('لم', project);
  assert.equal(lmPlan.ok, true);
  assert.deepEqual(lmPlan.componentGlyphNames, ['lam.init', 'meem.fina']);
  // Since buildFullParityProject already includes lam_meem.liga, collision avoidance yields lam_meem_2.liga
  assert.equal(lmPlan.suggestedProductionName, 'lam_meem_2.liga');

  const projectWithoutLm = {
    ...project,
    glyphs: project.glyphs.filter((g) => g.productionName !== 'lam_meem.liga'),
  };
  const cleanLmPlan = resolveArabicTextToLigaturePlan('لم', projectWithoutLm);
  assert.equal(cleanLmPlan.ok, true);
  assert.equal(cleanLmPlan.suggestedProductionName, 'lam_meem.liga');

  const allahPlan = resolveArabicTextToLigaturePlan('لله', project);
  assert.equal(allahPlan.ok, true);
  assert.deepEqual(allahPlan.componentGlyphNames, ['lam.init', 'lam.medi', 'heh.fina']);

  const compiled = compileLocalFont(project, { format: 'otf' });

  // 2. Enabling salt with calt OFF must trigger beh.init.salt — NEVER beh.init.beforeHah (calt)!
  const jsSalt = extractJsVisualGlyphSequence(
    shapeArabicTextForPreview('بحب', project, {
      preferAlternates: true,
      activeFeatures: ['salt'],
    }),
  );
  const hbSalt = (
    await shapeTextWithLocalHarfBuzz(compiled.bytes, 'بحب', {
      features: ['salt'],
      disabledFeatures: ['calt'],
    })
  ).glyphs.map((g) => g.glyphName);
  assert.deepEqual(jsSalt, ['beh.fina.alt', 'hah.medi', 'beh.init.salt']);
  assert.deepEqual(hbSalt, jsSalt);

  // 3. Contextual ss01 rule fires ONLY on "بم" (before meem.fina), NOT unconditionally on "بب"!
  const jsSs01Match = extractJsVisualGlyphSequence(
    shapeArabicTextForPreview('بم', project, { activeFeatures: ['ss01'] }),
  );
  const hbSs01Match = (
    await shapeTextWithLocalHarfBuzz(compiled.bytes, 'بم', { features: ['ss01'] })
  ).glyphs.map((g) => g.glyphName);
  assert.deepEqual(jsSs01Match, ['meem.fina', 'beh.init.ss01ctx']);
  assert.deepEqual(hbSs01Match, jsSs01Match);

  const jsSs01NonMatch = extractJsVisualGlyphSequence(
    shapeArabicTextForPreview('بب', project, { activeFeatures: ['ss01'] }),
  );
  const hbSs01NonMatch = (
    await shapeTextWithLocalHarfBuzz(compiled.bytes, 'بب', { features: ['ss01'] })
  ).glyphs.map((g) => g.glyphName);
  assert.deepEqual(jsSs01NonMatch, ['beh.fina', 'beh.init']);
  assert.deepEqual(hbSs01NonMatch, jsSs01NonMatch);

  // 4. Custom ligature still works in compiled OTF even when nominal base glyphs have empty outlines
  const sparseProject = createFontProject({
    familyName: 'Sparse Ligature',
    styleName: 'Regular',
    designer: 'QA',
    foundry: 'QA',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('full_arabic_editorial'),
  });
  sparseProject.glyphs.push(
    makeCustomGlyph('g_sparse_lm', 'lam_meem.liga', 'ligatures', 'ligature', 'liga', 'لم', 700),
  );
  sparseProject.shapingConfig.customLigatures = [
    {
      id: 'sparse_lm_rule',
      featureTag: 'liga',
      components: ['lam.init', 'meem.fina'],
      replacementGlyphName: 'lam_meem.liga',
      enabled: true,
    },
  ];
  const sparseCompiled = compileLocalFont(sparseProject, { format: 'otf' });
  const sparseHb = await shapeTextWithLocalHarfBuzz(sparseCompiled.bytes, 'لم', {
    features: ['liga'],
  });
  assert.deepEqual(
    sparseHb.glyphs.map((g) => g.glyphName),
    ['lam_meem.liga'],
  );
});

test('4.3 — Exported SVG & PDF specimen includes Real-World Cards, Arabic Joining Matrix, clipPath guards, and zero NaN', () => {
  const project = createSampleDemoFontProject();
  const svg = buildSpecimenSvgDocument(project, {
    sampleText: 'بسم الله الرحمن الرحيم — MAHARIF 2026',
    theme: 'light',
  });

  assert.ok(svg.startsWith('<?xml version="1.0"'));
  assert.ok(svg.includes('direction="ltr"'), 'SVG specimen must pin LTR coordinate text direction');
  assert.ok(!svg.includes('NaN') && !svg.includes('Infinity'), 'SVG specimen must have zero NaN/Infinity');

  // Verify every required section exists in exported SVG
  assert.ok(svg.includes('WATERFALL SPECIMEN'));
  assert.ok(svg.includes('REAL-WORLD CONTEXT PROOF'));
  assert.ok(svg.includes('ARABIC JOINING MATRIX'));
  assert.ok(svg.includes('CHARACTER SET ('));

  const xmlEscape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  for (const card of REAL_WORLD_SPECIMEN_CARDS) {
    assert.ok(svg.includes(xmlEscape(card.titleEn)), `Missing real-world card "${card.titleEn}" in SVG export`);
    assert.ok(svg.includes(`id="clip-rw-${card.id}"`), `Missing clipPath for card ${card.id}`);
  }
  for (const row of JOINING_MATRIX_ROWS) {
    assert.ok(svg.includes(xmlEscape(row.labelEn)), `Missing joining matrix row "${row.labelEn}" in SVG export`);
    assert.ok(svg.includes(`id="clip-jm-${row.id}"`), `Missing clipPath for matrix row ${row.id}`);
  }

  // Verify sections are laid out strictly top-to-bottom without vertical overlap
  const extractHeadingY = (heading: string): number => {
    const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`y="(\\d+(?:\\.\\d+)?)"[^>]*>${escaped}`).exec(svg);
    assert.ok(match, `Could not find Y coordinate for heading "${heading}"`);
    return Number(match[1]);
  };
  const yWaterfall = extractHeadingY('WATERFALL SPECIMEN');
  const yRealWorld = extractHeadingY('REAL-WORLD CONTEXT PROOF');
  const yMatrix = extractHeadingY('ARABIC JOINING MATRIX');
  const yCharSet = extractHeadingY('CHARACTER SET (');
  assert.ok(yWaterfall < yRealWorld && yRealWorld < yMatrix && yMatrix < yCharSet);

  // Verify print/PDF wrapper HTML
  const printHtml = buildSpecimenPrintHtml(svg, 'Maharif Specimen');
  assert.ok(printHtml.includes('<!DOCTYPE html>'));
  assert.ok(printHtml.includes('dir="ltr"'));
  assert.ok(printHtml.includes('@page { size: A4 portrait;'));
  assert.ok(printHtml.includes('print-color-adjust: exact'));
  assert.ok(printHtml.includes('REAL-WORLD CONTEXT PROOF'));
  assert.ok(printHtml.includes('ARABIC JOINING MATRIX'));
});

test('4.4 — BiDi run segmentation and visual ordering for mixed Arabic + Latin + European/Arabic-Indic digits', () => {
  // 1. Pure Arabic stays a single RTL run
  const pureAr = splitIntoBidiRuns('بسم الله الرحمن الرحيم', 'rtl');
  assert.equal(pureAr.length, 1);
  assert.equal(pureAr[0].direction, 'rtl');
  assert.equal(pureAr[0].script, 'Arab');

  // 2. Arabic + Latin + European digits keeps "MAHARIF 2026" as one LTR Latn run
  const mixed = splitIntoBidiRuns('خط MAHARIF 2026', 'rtl');
  assert.deepEqual(
    mixed.map((r) => ({ text: r.text, dir: r.direction, script: r.script })),
    [
      { text: 'خط ', dir: 'rtl', script: 'Arab' },
      { text: 'MAHARIF 2026', dir: 'ltr', script: 'Latn' },
    ],
  );
  // Visual LTR order puts "MAHARIF 2026" on the left and "خط " on the right
  assert.deepEqual(
    orderBidiRunsVisually(mixed, 'rtl').map((r) => r.text),
    ['MAHARIF 2026', 'خط '],
  );

  // 3. Arabic-Indic numerals inside Arabic sentence keep LTR order inside RTL context
  const arNums = splitIntoBidiRuns('عام ٢٠٢٦م', 'rtl');
  assert.deepEqual(
    arNums.map((r) => ({ text: r.text, dir: r.direction, script: r.script })),
    [
      { text: 'عام ', dir: 'rtl', script: 'Arab' },
      { text: '٢٠٢٦', dir: 'ltr', script: 'Arab' },
      { text: 'م', dir: 'rtl', script: 'Arab' },
    ],
  );

  // 4. Verify originX places Latin & digits strictly left-to-right inside JS preview
  const project = buildFullParityProject();
  const shapedMixed = shapeArabicTextForPreview('خط MAHARIF 2026', project);
  const tokByChar = (ch: string) => shapedMixed.tokens.find((t) => t.sourceText === ch)!;
  assert.ok(tokByChar('M').originX < tokByChar('H').originX);
  assert.ok(tokByChar('H').originX < tokByChar('F').originX);
  assert.ok(tokByChar('F').originX < tokByChar('2').originX);
  assert.ok(tokByChar('2').originX < tokByChar('0').originX);
  assert.ok(tokByChar('6').originX < tokByChar('ط').originX);
  assert.ok(tokByChar('ط').originX < tokByChar('خ').originX);

  const shapedArYear = shapeArabicTextForPreview('عام ٢٠٢٦م', project);
  const yearToks = shapedArYear.tokens.filter((t) => /[٠-٩]/.test(t.sourceText));
  assert.equal(yearToks.length, 4);
  for (let i = 1; i < yearToks.length; i += 1) {
    assert.ok(
      yearToks[i - 1].originX < yearToks[i].originX,
      `Arabic-Indic digits must progress LTR: ${yearToks[i - 1].sourceText} (${yearToks[i - 1].originX}) < ${yearToks[i].sourceText} (${yearToks[i].originX})`,
    );
  }

  // 5. Multiline RTL text must reverse runs WITHIN each line without reversing line order
  const multiLine = splitIntoBidiRuns('خط MAHARIF\nعام 2026', 'rtl');
  const multiVisual = orderBidiRunsVisually(multiLine, 'rtl').map((r) => r.text);
  assert.deepEqual(multiVisual, ['MAHARIF', 'خط ', '\n', '2026', 'عام ']);

  // 6. ZWJ/ZWNJ remain inside Arabic RTL run without splitting adjacent Arabic letters
  const zwjRuns = splitIntoBidiRuns('ب\u200Cب ب\u200D', 'rtl');
  assert.equal(zwjRuns.length, 1);
  assert.equal(zwjRuns[0].direction, 'rtl');
  assert.equal(zwjRuns[0].script, 'Arab');
});
