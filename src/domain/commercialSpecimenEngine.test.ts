import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCommercialSpecimenDataModel,
  buildSinglePageA4PdfFromJpeg,
  COMMERCIAL_SPECIMEN_TEMPLATES,
  createDefaultCommercialSpecimenConfig,
} from './commercialSpecimenEngine';
import {
  buildSpecimenFilename,
  buildSpecimenSvgDocument,
  getSpecimenThemePalette,
  SPECIMEN_THEMES,
} from './specimenGenerator';
import { createSampleDemoFontProject } from './starterSampleProject';

test('Chapter 3.4: Specimen supports dark, light, and paper editorial themes with distinct palettes & valid SVG output', () => {
  const project = createSampleDemoFontProject();
  assert.deepEqual([...SPECIMEN_THEMES], ['dark', 'light', 'paper']);

  const bgSet = new Set<string>();
  for (const theme of SPECIMEN_THEMES) {
    const palette = getSpecimenThemePalette(theme);
    assert.ok(palette.bg.startsWith('#'));
    assert.ok(palette.ink.startsWith('#'));
    assert.ok(palette.accent.startsWith('#'));
    bgSet.add(palette.bg);

    const svg = buildSpecimenSvgDocument(project, {
      sampleText: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
      theme,
    });
    assert.ok(svg.includes('<svg'), `SVG must render for theme ${theme}`);
    assert.ok(svg.includes(palette.bg), `SVG must use theme background ${palette.bg}`);
  }
  assert.equal(bgSet.size, 3, 'Dark, light, and paper themes must have distinct background surfaces');
});

test('Chapter 3.4: Commercial Specimen Data Model covers Social Card & A4 Print templates with foundry, glyphs, and custom text', () => {
  const project = createSampleDemoFontProject();
  const baseConfig = createDefaultCommercialSpecimenConfig(project, 'خط محارف التجاري');

  assert.equal(COMMERCIAL_SPECIMEN_TEMPLATES.social_card.widthPx, 1600);
  assert.equal(COMMERCIAL_SPECIMEN_TEMPLATES.social_card.heightPx, 900);
  assert.equal(COMMERCIAL_SPECIMEN_TEMPLATES.a4_sheet.widthPx, 1654);
  assert.equal(COMMERCIAL_SPECIMEN_TEMPLATES.a4_sheet.heightPx, 2339);

  const socialModel = buildCommercialSpecimenDataModel(project, {
    ...baseConfig,
    template: 'social_card',
    theme: 'paper',
    headlineText: 'محارف: عينة طباعة مخصّصة',
    foundryOverride: 'مسبك محارف للخط العربي',
  });

  assert.equal(socialModel.headlineText, 'محارف: عينة طباعة مخصّصة');
  assert.equal(socialModel.foundryLine, 'مسبك محارف للخط العربي');
  assert.ok(socialModel.outlinedCount > 0);
  assert.ok(socialModel.characterSample.length > 0 && socialModel.characterSample.length <= 16);
  assert.ok(socialModel.waterfallSizes.length === 3);

  const a4Model = buildCommercialSpecimenDataModel(project, {
    ...baseConfig,
    template: 'a4_sheet',
    theme: 'light',
  });
  assert.ok(a4Model.waterfallSizes.length === 6);
  assert.ok(a4Model.characterSample.length > 16 && a4Model.characterSample.length <= 36);

  // Filenames
  assert.equal(
    buildSpecimenFilename(project, 'png', 'social-card'),
    'maharif-starter-regular-social-card.png',
  );
  assert.equal(
    buildSpecimenFilename(project, 'pdf', 'a4-specimen'),
    'maharif-starter-regular-a4-specimen.pdf',
  );
  assert.equal(buildSpecimenFilename(project, 'svg'), 'maharif-starter-regular-specimen.svg');
});

test('Chapter 3.4: Offline ISO A4 PDF 1.4 binary builder emits valid header, A4 MediaBox, DCTDecode stream, and byte-accurate xref table', () => {
  // Minimal valid JPEG SOI + EOI byte stream for deterministic binary structure verification
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  const pdf = buildSinglePageA4PdfFromJpeg(fakeJpeg, 1654, 2339, {
    title: 'Maharif Starter Regular — A4 Specimen',
    author: 'MAHARIF Studio',
  });

  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4\n'), 'Must begin with PDF 1.4 header');
  assert.ok(text.includes('/MediaBox [0 0 595.28 841.89]'), 'Must target exact ISO A4 portrait size');
  assert.ok(text.includes('/Subtype /Image /Width 1654 /Height 2339'), 'Must declare exact high-DPI image dimensions');
  assert.ok(text.includes('/Filter /DCTDecode'), 'Must embed JPEG stream with DCTDecode');
  assert.ok(text.includes('%%EOF\n'), 'Must terminate cleanly with %%EOF');

  // Verify every xref byte offset points directly to its corresponding "N 0 obj"
  const xrefMatch = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(xrefMatch, 'Must include startxref offset');
  const xrefPos = Number(xrefMatch[1]);
  assert.equal(text.slice(xrefPos, xrefPos + 4), 'xref', 'startxref must point exactly to xref keyword');

  const xrefBlock = text.slice(xrefPos);
  const offsetMatches = [...xrefBlock.matchAll(/^(\d{10}) 00000 n $/gm)];
  assert.equal(offsetMatches.length, 6, 'Must index all 6 PDF objects');
  offsetMatches.forEach((m, idx) => {
    const byteOffset = Number(m[1]);
    const expectedPrefix = `${idx + 1} 0 obj`;
    assert.equal(
      text.slice(byteOffset, byteOffset + expectedPrefix.length),
      expectedPrefix,
      `Object ${idx + 1} xref offset must match exact byte position`,
    );
  });

  // Guard against malformed JPEG inputs
  assert.throws(() => buildSinglePageA4PdfFromJpeg(new Uint8Array([0x00, 0x01, 0x02, 0x03]), 100, 100));
});
