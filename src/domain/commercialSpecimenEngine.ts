import { buildGlyphLookupMap, glyphHasResolvedArtwork } from './componentResolver';
import {
  ARABIC_PREVIEW_TEMPLATES,
  detectActiveProjectOpenTypeFeatures,
  type ActivePreviewOpenTypeFeature,
} from './previewStudioEngine';
import {
  getSpecimenThemePalette,
  type SpecimenTheme,
  type SpecimenThemePalette,
} from './specimenGenerator';
import type { FontProject, GlyphDefinition } from './types';

export type SpecimenTemplateId = 'social_card' | 'a4_sheet';

export interface CommercialSpecimenTemplateSpec {
  id: SpecimenTemplateId;
  labelEn: string;
  labelAr: string;
  badgeEn: string;
  badgeAr: string;
  descriptionEn: string;
  descriptionAr: string;
  widthPx: number;
  heightPx: number;
  aspectRatioLabel: string;
  waterfallSizes: readonly number[];
  maxCharacterCells: number;
}

export const COMMERCIAL_SPECIMEN_TEMPLATES: Record<
  SpecimenTemplateId,
  CommercialSpecimenTemplateSpec
> = {
  social_card: {
    id: 'social_card',
    labelEn: 'Social Showcase Card',
    labelAr: 'بطاقة عرض اجتماعي',
    badgeEn: '16:9 · 1600×900 PNG',
    badgeAr: '16:9 · 1600×900 PNG',
    descriptionEn: 'Crisp high-DPI presentation card for Behance, LinkedIn, X, and client decks',
    descriptionAr: 'بطاقة عرض عالية الدقة للنشر على المنصات وتقديم الخط للعملاء',
    widthPx: 1600,
    heightPx: 900,
    aspectRatioLabel: '16:9',
    waterfallSizes: [48, 30, 18],
    maxCharacterCells: 16,
  },
  a4_sheet: {
    id: 'a4_sheet',
    labelEn: 'A4 Print Specimen',
    labelAr: 'ملف عينة طباعة A4',
    badgeEn: 'ISO A4 · 210×297mm PDF',
    badgeAr: 'ISO A4 · 210×297mm PDF',
    descriptionEn: 'Print-ready ISO A4 foundry sheet with graduated sizes, vocalized text & glyph grid',
    descriptionAr: 'صفحة عينة طباعة A4 رسمية بتدرّج الأحجام والنص المشكّل ومجموعة الحروف',
    widthPx: 1654,
    heightPx: 2339,
    aspectRatioLabel: 'A4',
    waterfallSizes: [72, 52, 36, 26, 18, 13],
    maxCharacterCells: 36,
  },
};

export interface CommercialSpecimenConfig {
  template: SpecimenTemplateId;
  theme: SpecimenTheme;
  headlineText: string;
  subheadText: string;
  waterfallText: string;
  foundryOverride: string;
  showCharacterGrid: boolean;
  showWaterfall: boolean;
}

export interface CommercialSpecimenDataModel {
  templateSpec: CommercialSpecimenTemplateSpec;
  palette: SpecimenThemePalette;
  familyName: string;
  styleName: string;
  fullTitle: string;
  foundryLine: string;
  versionLabel: string;
  upm: number;
  outlinedCount: number;
  totalGlyphCount: number;
  kerningCount: number;
  activeFeatures: readonly ActivePreviewOpenTypeFeature[];
  headlineText: string;
  subheadText: string;
  waterfallText: string;
  waterfallSizes: readonly number[];
  characterSample: readonly GlyphDefinition[];
}

export function createDefaultCommercialSpecimenConfig(
  project: FontProject,
  sampleText?: string,
): CommercialSpecimenConfig {
  const headlineDefault =
    ARABIC_PREVIEW_TEMPLATES.find((t) => t.id === 'headline')?.text ??
    'محارف: جيل جديد من تصميم الحروف العربية المعاصرة';
  const vocalizedDefault =
    ARABIC_PREVIEW_TEMPLATES.find((t) => t.id === 'vocalized')?.text ??
    'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — إِنَّ مَعَ الْعُسْرِ يُسْراً، وَالْخَطُّ الْجَمِيلُ يَزِيدُ الْحَقَّ وُضُوحاً.';
  const foundryDefault = [project.metadata.foundry, project.metadata.designer]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' · ');

  return {
    template: 'social_card',
    theme: 'dark',
    headlineText: sampleText?.trim() && sampleText.trim().length <= 72 ? sampleText.trim() : headlineDefault,
    subheadText: vocalizedDefault,
    waterfallText: sampleText?.trim() || 'بسم الله الرحمن الرحيم — جمال الحرف العربي في توازن الكتلة والفراغ',
    foundryOverride: foundryDefault,
    showCharacterGrid: true,
    showWaterfall: true,
  };
}

/**
 * Pure domain view-model builder for both live preview and offline PNG / A4 PDF export.
 */
export function buildCommercialSpecimenDataModel(
  project: FontProject,
  config: CommercialSpecimenConfig,
): CommercialSpecimenDataModel {
  const templateSpec = COMMERCIAL_SPECIMEN_TEMPLATES[config.template];
  const palette = getSpecimenThemePalette(config.theme);
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const outlinedGlyphs = project.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById));
  const otSummary = detectActiveProjectOpenTypeFeatures(project);

  const familyName = project.metadata.familyName.trim() || 'Untitled Arabic';
  const styleName = project.metadata.styleName.trim() || 'Regular';
  const defaultFoundryLine = [project.metadata.foundry, project.metadata.designer]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' · ');
  const foundryLine = config.foundryOverride.trim() || defaultFoundryLine || 'MAHARIF Arabic Foundry';

  // Prioritize isolated Arabic letters, ligatures, and numerals for a representative character strip
  const prioritizedGlyphs = [...outlinedGlyphs].sort((a, b) => {
    const score = (g: GlyphDefinition): number => {
      if (g.category === 'arabic_letters' && g.form === 'isolated') return 0;
      if (g.category === 'ligatures') return 1;
      if (g.category === 'numerals') return 2;
      if (g.category === 'arabic_letters') return 3;
      if (g.category === 'diacritics') return 4;
      return 5;
    };
    return score(a) - score(b);
  });

  return {
    templateSpec,
    palette,
    familyName,
    styleName,
    fullTitle: `${familyName} ${styleName}`.trim(),
    foundryLine,
    versionLabel: `v${project.metadata.version || '1.000'}`,
    upm: project.metrics.unitsPerEm,
    outlinedCount: outlinedGlyphs.length,
    totalGlyphCount: project.glyphs.length,
    kerningCount: project.kerningPairs.length,
    activeFeatures: otSummary.activeFeatures,
    headlineText: config.headlineText.trim() || familyName,
    subheadText: config.subheadText.trim() || 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
    waterfallText: config.waterfallText.trim() || config.headlineText.trim() || familyName,
    waterfallSizes: templateSpec.waterfallSizes,
    characterSample: prioritizedGlyphs.slice(0, templateSpec.maxCharacterCells),
  };
}

export interface PdfMetadataOptions {
  title?: string;
  author?: string;
  creator?: string;
}

function escapePdfLiteralString(input: string): string {
  // Strip non-ASCII for PDF DocEncoding safety while preserving clean ASCII metadata
  const ascii = input.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Pure, zero-dependency, offline ISO A4 PDF 1.4 binary builder.
 * Embeds a baseline JPEG image (`DCTDecode`) edge-to-edge on an exact A4 page
 * (`595.28 × 841.89 pt` = `210 × 297 mm`) with byte-accurate `xref` offsets.
 */
export function buildSinglePageA4PdfFromJpeg(
  jpegBytes: Uint8Array,
  imageWidthPx: number,
  imageHeightPx: number,
  meta?: PdfMetadataOptions,
): Uint8Array {
  if (
    jpegBytes.byteLength < 4 ||
    jpegBytes[0] !== 0xff ||
    jpegBytes[1] !== 0xd8
  ) {
    throw new Error('Invalid JPEG payload: missing SOI marker (0xFFD8)');
  }
  const wPx = Math.max(1, Math.round(imageWidthPx));
  const hPx = Math.max(1, Math.round(imageHeightPx));

  // ISO A4 portrait in PostScript points (1 pt = 1/72 inch)
  const pageW = 595.28;
  const pageH = 841.89;

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let cursor = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    cursor += b.byteLength;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.byteLength;
  };

  // PDF 1.4 header + binary comment hint
  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const offsets: number[] = [0]; // Object 0 is free entry

  // 1 0 obj: Catalog
  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2 0 obj: Pages
  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3 0 obj: Page (exact ISO A4 portrait)
  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  );

  // 4 0 obj: Embedded DCTDecode JPEG Image XObject
  offsets.push(cursor);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${wPx} /Height ${hPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.byteLength} >>\nstream\n`,
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // 5 0 obj: Page Content Stream drawing /Im0 to fill the A4 page
  const contentStream = `q\n${pageW.toFixed(2)} 0 0 ${pageH.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = encoder.encode(contentStream);
  offsets.push(cursor);
  pushStr(`5 0 obj\n<< /Length ${contentBytes.byteLength} >>\nstream\n`);
  pushBytes(contentBytes);
  pushStr('endstream\nendobj\n');

  // 6 0 obj: Document Info dictionary
  const title = escapePdfLiteralString(meta?.title || 'MAHARIF Arabic Type Specimen');
  const author = escapePdfLiteralString(meta?.author || 'MAHARIF Foundry');
  const creator = escapePdfLiteralString(meta?.creator || 'MAHARIF Font Studio');
  offsets.push(cursor);
  pushStr(
    `6 0 obj\n<< /Title (${title}) /Author (${author}) /Creator (${creator}) /Producer (MAHARIF Offline Specimen Engine) >>\nendobj\n`,
  );

  // Cross-reference table
  const xrefStart = cursor;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    const padded = String(offsets[i]).padStart(10, '0');
    pushStr(`${padded} 00000 n \n`);
  }

  // Trailer
  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  );

  const output = new Uint8Array(cursor);
  let pos = 0;
  for (const chunk of chunks) {
    output.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return output;
}
