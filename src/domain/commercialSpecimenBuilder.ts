import { buildGlyphLookupMap, glyphHasResolvedArtwork } from './componentResolver';
import { resolvePreviewDisplayLayersForComposite } from './previewPathResolver';
import { computeCffHintMetrics } from './sfnt/gaspWriter';
import { inferWeightClassFromStyleName } from './sfnt/os2AndHeadPatcher';
import { getActiveStylisticSetTags } from './stylisticAlternates';
import type { FontProject, GlyphDefinition, StylisticSetTag } from './types';

export const COMMERCIAL_WATERFALL_PT_SIZES = [8, 10, 12, 14, 18, 24, 36, 48, 72, 96] as const;

export interface CommercialSpecimenOptions {
  /** Optional base64-encoded compiled `.woff2` binary for offline @font-face rendering. */
  embeddedWoff2Base64?: string;
  /** Optional base64-encoded compiled `.ttf` binary fallback for offline @font-face rendering. */
  embeddedTtfBase64?: string;
  locale?: 'en' | 'ar';
  waterfallArabicText?: string;
  waterfallBidiText?: string;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Pure, runtime-agnostic Uint8Array -> Base64 encoder (works in Browser & Node).
 */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;

    const c0 = b0 >> 2;
    const c1 = ((b0 & 0x03) << 4) | (b1 >> 4);
    const c2 = ((b1 & 0x0f) << 2) | (b2 >> 6);
    const c3 = b2 & 0x3f;

    out += BASE64_ALPHABET[c0];
    out += BASE64_ALPHABET[c1];
    out += has1 ? BASE64_ALPHABET[c2] : '=';
    out += has2 ? BASE64_ALPHABET[c3] : '=';
  }
  return out;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeCssFontName(raw: string): string {
  return raw
    .replace(/[\r\n\t\\;"'{}<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCommercialSpecimenFilename(project: FontProject): string {
  const slug = `${project.metadata.familyName}-${project.metadata.styleName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'maharif-font'}-commercial-specimen.html`;
}

function describeEmbeddingPermission(
  permission: FontProject['metadata']['embeddingPermission'],
): string {
  switch (permission) {
    case 'restricted':
      return 'Restricted License (fsType 0x0002)';
    case 'preview_print':
      return 'Preview & Print (fsType 0x0004)';
    case 'editable':
      return 'Editable Embedding (fsType 0x0008)';
    case 'installable':
    default:
      return 'Installable Embedding (fsType 0x0000)';
  }
}

function renderGlyphMapSvg(
  glyph: GlyphDefinition,
  project: FontProject,
  glyphById: ReadonlyMap<string, GlyphDefinition>,
): string {
  const layers = resolvePreviewDisplayLayersForComposite(glyph, glyphById);
  const upm = Math.max(256, project.metrics.unitsPerEm || 1000);
  const asc = Math.max(200, project.metrics.ascender || Math.round(upm * 0.8));
  const desc = Math.min(-100, project.metrics.descender || -Math.round(upm * 0.2));
  const padX = Math.round(upm * 0.14);
  const adv = Math.max(Math.round(upm * 0.45), glyph.metrics.advanceWidth || Math.round(upm * 0.6));
  const vbWidth = adv + padX * 2;
  const vbHeight = asc - desc + Math.round(upm * 0.16);
  const baselineY = asc + Math.round(upm * 0.08);

  const pathMarkup = layers
    .map(
      (p) =>
        `<path d="${escapeHtml(p.d)}" fill="currentColor" fill-rule="${p.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'}" />`,
    )
    .join('');

  return `<svg class="glyph-svg" viewBox="${-padX} 0 ${vbWidth} ${vbHeight}" aria-hidden="true">
    <line x1="${-padX}" y1="${baselineY}" x2="${adv + padX}" y2="${baselineY}" stroke="currentColor" stroke-opacity="0.16" stroke-width="${Math.max(4, Math.round(upm * 0.008))}" />
    <g transform="translate(0, ${baselineY}) scale(1, -1)">${pathMarkup}</g>
  </svg>`;
}

interface FeatureShowcaseRow {
  tag: string;
  labelEn: string;
  labelAr: string;
  sample: string;
  defaultOn: boolean;
}

function buildFeatureShowcaseRows(project: FontProject): FeatureShowcaseRow[] {
  const ssLabels = project.shapingConfig.stylisticSetLabels ?? {};
  const activeSs = getActiveStylisticSetTags(project);
  const specimenSsTags: StylisticSetTag[] = Array.from(
    new Set<StylisticSetTag>(['ss01', 'ss02', 'ss03', 'ss04', 'ss05', ...activeSs]),
  );
  return [
    {
      tag: 'calt',
      labelEn: 'Contextual Alternates',
      labelAr: 'البدائل السياقية',
      sample: 'بسم الله الرحمن الرحيم — كتابة عربية متصلة',
      defaultOn: project.shapingConfig.enableContextualAlternates !== false,
    },
    {
      tag: 'rlig',
      labelEn: 'Required Ligatures (Lam-Alef)',
      labelAr: 'التراكيب الإلزامية (لام ألف)',
      sample: 'لا لأ لإ لآ — فلا بلا سلا كلام إسلام',
      defaultOn: project.shapingConfig.enableMandatoryLamAlef,
    },
    {
      tag: 'liga',
      labelEn: 'Standard Ligatures',
      labelAr: 'التراكيب القياسية',
      sample: 'في الله محمد ﷺ ﷲ ﷻ',
      defaultOn: true,
    },
    {
      tag: 'dlig',
      labelEn: 'Discretionary Ligatures',
      labelAr: 'التراكيب الاختيارية',
      sample: 'عليه السلام · رحمه الله · جل جلاله',
      defaultOn: project.shapingConfig.enableDiscretionaryLigatures !== false,
    },
    {
      tag: 'kern',
      labelEn: 'Optical Kerning (GPOS)',
      labelAr: 'التقارب البصري',
      sample: 'دار رادار وادي أدوار أرزاق 2026',
      defaultOn: true,
    },
    ...specimenSsTags.map((tag) => ({
      tag,
      labelEn: ssLabels[tag]?.trim() || `Stylistic Set ${tag.slice(2)}`,
      labelAr: ssLabels[tag]?.trim() || `المجموعة الأسلوبية ${tag.slice(2)}`,
      sample: 'قلم ونور · حروف عربية بديلة · ١٢٣٤٥٦٧٨٩٠',
      defaultOn: false,
    })),
  ];
}

/**
 * Generates a self-contained, print-ready HTML/PDF commercial type specimen (`A4 @media print`)
 * containing:
 * - Bilingual `8pt–96pt` waterfall
 * - Interactive OpenType feature showcase (`calt`, `rlig`, `liga`, `dlig`, `kern`, `ss01–ss05`)
 * - Complete vector Glyph Map (`productionName`, `unicode`, `advanceWidth`)
 * - Commercial Foundry, OS/2, and Screen Hinting (`gasp`, `BlueValues`, `StdHW`, `StdVW`) metadata card
 */
export function buildCommercialSpecimenHtml(
  project: FontProject,
  options: CommercialSpecimenOptions = {},
): string {
  const locale = options.locale ?? 'ar';
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const familyName = project.metadata.familyName.trim() || 'MAHARIF Font';
  const styleName = project.metadata.styleName.trim() || 'Regular';
  const cssFamily = sanitizeCssFontName(`${familyName} Specimen`) || 'MAHARIF Specimen';
  const weightClass =
    project.metadata.weightClassOverride ?? inferWeightClassFromStyleName(styleName);
  const widthClass = project.metadata.widthClass ?? 5;
  const vendorId = (project.metadata.vendorId || 'MHRF').trim().slice(0, 4) || 'MHRF';
  const enableScreenHinting = project.exportConfig?.enableScreenHinting !== false;
  const cffHints = computeCffHintMetrics(project);

  const glyphById = buildGlyphLookupMap(project.glyphs);
  const drawnGlyphs = project.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphById));

  const waterfallArabic =
    options.waterfallArabicText?.trim() ||
    'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — جمال الحرف العربي في توازن الكتلة والفراغ';
  const waterfallBidi =
    options.waterfallBidiText?.trim() ||
    `${familyName} ${styleName} · عام ٢٠٢٦م — OpenType 1.9 / 0123456789`;

  const fontFaceSources: string[] = [];
  if (options.embeddedWoff2Base64) {
    fontFaceSources.push(
      `url("data:font/woff2;base64,${options.embeddedWoff2Base64}") format("woff2")`,
    );
  }
  if (options.embeddedTtfBase64) {
    fontFaceSources.push(
      `url("data:font/ttf;base64,${options.embeddedTtfBase64}") format("truetype")`,
    );
  }

  const fontFaceRule =
    fontFaceSources.length > 0
      ? `@font-face {
  font-family: "${cssFamily}";
  src: ${fontFaceSources.join(',\n       ')};
  font-weight: ${weightClass};
  font-style: normal;
  font-display: swap;
}`
      : '';

  const featureRows = buildFeatureShowcaseRows(project);

  const waterfallRowsHtml = COMMERCIAL_WATERFALL_PT_SIZES.map(
    (pt) => `<div class="waterfall-row">
      <div class="waterfall-meta" dir="ltr">${pt}pt</div>
      <div class="waterfall-samples">
        <div class="specimen-text" dir="rtl" style="font-size:${pt}pt;">${escapeHtml(waterfallArabic)}</div>
        ${pt <= 36 ? `<div class="specimen-text bidi-line" dir="auto" style="font-size:${Math.max(8, Math.round(pt * 0.85))}pt;">${escapeHtml(waterfallBidi)}</div>` : ''}
      </div>
    </div>`,
  ).join('\n');

  const featureTogglesHtml = featureRows
    .map(
      (f) => `<label class="feat-chip">
      <input type="checkbox" data-ot-tag="${escapeHtml(f.tag)}" ${f.defaultOn ? 'checked' : ''} />
      <span class="mono">${escapeHtml(f.tag)}</span>
    </label>`,
    )
    .join('\n');

  const featureProofCardsHtml = featureRows
    .map(
      (f) => `<div class="feature-card">
      <div class="feature-card-head">
        <span class="feature-tag" dir="ltr">${escapeHtml(f.tag)}</span>
        <span class="feature-title">${escapeHtml(locale === 'ar' ? f.labelAr : f.labelEn)}</span>
      </div>
      <div class="feature-sample specimen-text" dir="rtl" style="font-feature-settings: '${escapeHtml(f.tag)}' 1;">${escapeHtml(f.sample)}</div>
    </div>`,
    )
    .join('\n');

  const glyphCellsHtml = drawnGlyphs
    .map((glyph) => {
      const unicodeLabel = glyph.unicode ? `U+${glyph.unicode.toUpperCase()}` : '—';
      return `<div class="glyph-cell">
        <div class="glyph-cell-top" dir="ltr">
          <span>${escapeHtml(unicodeLabel)}</span>
          <span>adv ${Math.round(glyph.metrics.advanceWidth)}</span>
        </div>
        <div class="glyph-cell-art">${renderGlyphMapSvg(glyph, project, glyphById)}</div>
        <div class="glyph-cell-name" dir="ltr">${escapeHtml(glyph.productionName)}</div>
      </div>`;
    })
    .join('\n');

  const metaPairs: Array<[string, string]> = [
    [locale === 'ar' ? 'العائلة والوزن' : 'Family & Style', `${familyName} — ${styleName}`],
    [locale === 'ar' ? 'الإصدار' : 'Version', `v${project.metadata.version || '1.000'}`],
    [
      locale === 'ar' ? 'المسبك / المصمم' : 'Foundry / Designer',
      `${project.metadata.foundry || 'MAHARIF Studio'} · ${project.metadata.designer || '—'}`,
    ],
    [
      locale === 'ar' ? 'معرّف المسبك (OS/2)' : 'Vendor ID / Weight / Width',
      `${vendorId} · Weight ${weightClass} · Width ${widthClass}`,
    ],
    [
      locale === 'ar' ? 'المقاييس (UPM)' : 'Metrics (UPM)',
      `${project.metrics.unitsPerEm} UPM · Asc ${project.metrics.ascender} · Desc ${project.metrics.descender} · Body ${project.metrics.arabicBodyHeight}`,
    ],
    [
      locale === 'ar' ? 'أذونات التضمين (fsType)' : 'Embedding Permission',
      describeEmbeddingPermission(project.metadata.embeddingPermission),
    ],
    [
      locale === 'ar' ? 'تحسين الشاشات (gasp + CFF)' : 'Screen Hinting (gasp + CFF)',
      enableScreenHinting
        ? `gasp v1 ClearType · StdHW ${cffHints.stdHW} · StdVW ${cffHints.stdVW} · BlueValues [${cffHints.blueValues.join(', ')}]`
        : 'Disabled (unhinted outline export)',
    ],
    [
      locale === 'ar' ? 'التغطية المرسومة' : 'Glyph Coverage',
      `${drawnGlyphs.length} / ${project.glyphs.length} glyphs · ${project.kerningPairs.length} kern pairs`,
    ],
    [
      locale === 'ar' ? 'الحقوق والترخيص' : 'Copyright & License',
      [project.metadata.copyright, project.metadata.license].filter(Boolean).join(' · ') || '—',
    ],
  ];

  const metaRowsHtml = metaPairs
    .map(
      ([k, v]) => `<div class="meta-item">
      <div class="meta-label">${escapeHtml(k)}</div>
      <div class="meta-value">${escapeHtml(v)}</div>
    </div>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${locale}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(familyName)} ${escapeHtml(styleName)} — Commercial Type Specimen</title>
  <style>
    ${fontFaceRule}
    :root {
      --paper: #ffffff;
      --ink: #111317;
      --muted: #565d6a;
      --hairline: #d8dce3;
      --surface: #f5f6f8;
      --accent: #0d6efd;
    }
    * { box-sizing: border-box; }
    @page {
      size: A4 portrait;
      margin: 14mm;
    }
    body {
      margin: 0;
      padding: 0;
      background: #e9ecf1;
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: #14171d;
      color: #f3f5f8;
      border-bottom: 1px solid rgba(255,255,255,0.12);
      padding: 10px 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .toolbar-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .feat-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 8px;
      border: 1px solid rgba(255,255,255,0.16);
      background: rgba(255,255,255,0.04);
      font-size: 11px;
      cursor: pointer;
      user-select: none;
    }
    .print-btn {
      background: #ffffff;
      color: #111317;
      border: 1px solid #ffffff;
      padding: 7px 14px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .sheet {
      max-width: 210mm;
      margin: 20px auto;
      background: var(--paper);
      padding: 16mm 14mm;
      border: 1px solid var(--hairline);
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .specimen-text {
      font-family: "${cssFamily}", "Geeza Pro", "Tahoma", sans-serif;
      font-feature-settings: var(--ot-features, "calt" 1, "rlig" 1, "liga" 1, "kern" 1);
      line-height: 1.42;
      word-break: break-word;
    }
    .cover {
      border-bottom: 2px solid var(--ink);
      padding-bottom: 18px;
      margin-bottom: 22px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .cover h1 {
      margin: 0;
      font-size: 32px;
      letter-spacing: -0.02em;
    }
    .cover-sub {
      color: var(--muted);
      font-size: 13px;
      margin-top: 4px;
    }
    .cover-badge {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      border: 1px solid var(--ink);
      padding: 4px 9px;
    }
    .section {
      margin-top: 26px;
      break-inside: avoid;
    }
    .section-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
      border-bottom: 1px solid var(--hairline);
      padding-bottom: 6px;
      margin: 0 0 12px 0;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .meta-item {
      border: 1px solid var(--hairline);
      background: var(--surface);
      padding: 8px 10px;
    }
    .meta-label {
      font-size: 10px;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .meta-value {
      font-size: 12px;
      font-weight: 600;
      margin-top: 3px;
      word-break: break-word;
    }
    .waterfall-row {
      display: grid;
      grid-template-columns: 48px minmax(0, 1fr);
      gap: 12px;
      align-items: baseline;
      padding: 8px 0;
      border-bottom: 1px solid #eceff4;
      break-inside: avoid;
    }
    .waterfall-meta {
      font-size: 10px;
      color: var(--muted);
      font-family: ui-monospace, monospace;
    }
    .bidi-line {
      color: #363d49;
      margin-top: 2px;
    }
    .features-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .feature-card {
      border: 1px solid var(--hairline);
      padding: 10px 12px;
      break-inside: avoid;
    }
    .feature-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
      font-size: 11px;
    }
    .feature-tag {
      font-family: ui-monospace, monospace;
      font-weight: 700;
      background: var(--surface);
      border: 1px solid var(--hairline);
      padding: 1px 6px;
    }
    .feature-title { color: var(--muted); }
    .feature-sample { font-size: 18pt; }
    .glyph-map-grid {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 6px;
    }
    .glyph-cell {
      border: 1px solid var(--hairline);
      padding: 6px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      break-inside: avoid;
    }
    .glyph-cell-top {
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      color: var(--muted);
      font-family: ui-monospace, monospace;
    }
    .glyph-cell-art {
      height: 56px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 4px 0;
    }
    .glyph-svg {
      width: 100%;
      height: 100%;
      color: var(--ink);
    }
    .glyph-cell-name {
      font-size: 9px;
      text-align: center;
      font-family: ui-monospace, monospace;
      color: var(--ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .footer-note {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid var(--hairline);
      font-size: 10px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      gap: 8px;
    }
    @media print {
      body { background: #ffffff; }
      .toolbar { display: none !important; }
      .sheet {
        max-width: none;
        margin: 0;
        padding: 0;
        border: none;
      }
      .section { break-inside: auto; }
      .page-break { page-break-before: always; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-group">
      <strong>${escapeHtml(familyName)} ${escapeHtml(styleName)}</strong>
      <span class="mono" style="opacity:0.7;font-size:11px;">v${escapeHtml(project.metadata.version || '1.000')}</span>
    </div>
    <div class="toolbar-group" id="ot-feature-toggles">
      ${featureTogglesHtml}
      <button type="button" class="print-btn" onclick="window.print()">${locale === 'ar' ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}</button>
    </div>
  </div>

  <main class="sheet">
    <header class="cover">
      <div>
        <h1>${escapeHtml(familyName)} <span style="font-weight:400;">${escapeHtml(styleName)}</span></h1>
        <div class="cover-sub">${escapeHtml(project.metadata.foundry || 'MAHARIF Studio')} · v${escapeHtml(project.metadata.version || '1.000')} · ${project.metrics.unitsPerEm} UPM</div>
      </div>
      <div class="cover-badge">${locale === 'ar' ? 'عينة طباعية تجارية' : 'Commercial Type Specimen'}</div>
    </header>

    <section class="section">
      <h2 class="section-title">${locale === 'ar' ? 'بطاقة المسبك والمواصفات التقنية (Foundry & Hinting Specs)' : 'Foundry, Licensing & Hinting Specifications'}</h2>
      <div class="meta-grid">
        ${metaRowsHtml}
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">${locale === 'ar' ? 'شلال الأحجام الطباعية (8pt – 96pt Waterfall)' : 'Bilingual Print Waterfall (8pt – 96pt)'}</h2>
      ${waterfallRowsHtml}
    </section>

    <section class="section page-break">
      <h2 class="section-title">${locale === 'ar' ? 'استعراض ميزات OpenType العربية الكاملة (locl / ccmp / calt / clig / swsh / jalt / ss01–ss20 / cv01–cv99)' : 'Full Arabic OpenType Feature Showcase'}</h2>
      <div class="features-grid">
        ${featureProofCardsHtml}
      </div>
    </section>

    <section class="section page-break">
      <h2 class="section-title">${locale === 'ar' ? `خريطة الحروف الكاملة (${drawnGlyphs.length} حرفاً مرسوماً)` : `Complete Glyph Map (${drawnGlyphs.length} Drawn Glyphs)`}</h2>
      <div class="glyph-map-grid">
        ${glyphCellsHtml}
      </div>
    </section>

    <footer class="footer-note">
      <span>${escapeHtml(project.metadata.copyright || `${familyName} — ${project.metadata.foundry || 'MAHARIF Studio'}`)}</span>
      <span class="mono" dir="ltr">MAHARIF Font Studio · Commercial Specimen</span>
    </footer>
  </main>

  <script>
    (function () {
      var container = document.getElementById('ot-feature-toggles');
      if (!container) return;
      function applyFeatures() {
        var inputs = container.querySelectorAll('input[data-ot-tag]');
        var parts = [];
        for (var i = 0; i < inputs.length; i++) {
          var tag = inputs[i].getAttribute('data-ot-tag');
          parts.push('"' + tag + '" ' + (inputs[i].checked ? 1 : 0));
        }
        document.documentElement.style.setProperty('--ot-features', parts.join(', '));
      }
      container.addEventListener('change', applyFeatures);
      applyFeatures();
    })();
  </script>
</body>
</html>`;
}
