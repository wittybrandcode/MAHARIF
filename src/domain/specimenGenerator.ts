import { shapeArabicTextForPreview } from './arabicShapingEngine';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
  resolveGlyphComposite,
} from './componentResolver';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from './previewPathResolver';
import type { FontProject, GlyphDefinition, OpenTypeFeatureTag } from './types';

export const WATERFALL_SIZES = [12, 16, 20, 28, 36, 48, 64, 96] as const;

export type SpecimenTheme = 'dark' | 'light' | 'paper';

export const SPECIMEN_THEMES: readonly SpecimenTheme[] = ['dark', 'light', 'paper'] as const;

export interface SpecimenThemePalette {
  bg: string;
  panel: string;
  border: string;
  ink: string;
  accent: string;
  muted: string;
  subtle: string;
}

export function getSpecimenThemePalette(theme: SpecimenTheme): SpecimenThemePalette {
  if (theme === 'dark') {
    return {
      bg: '#14171C',
      panel: '#1C2027',
      border: '#343944',
      ink: '#F2F5FA',
      accent: '#8CC63F',
      muted: '#8E95A2',
      subtle: '#5A6170',
    };
  }
  if (theme === 'paper') {
    return {
      bg: '#F2E8D5',
      panel: '#E7DAC2',
      border: '#CEBE9F',
      ink: '#241E17',
      accent: '#7A4F22',
      muted: '#5E4F3F',
      subtle: '#84725D',
    };
  }
  return {
    bg: '#FAF9F6',
    panel: '#F2F0EB',
    border: '#D8D4CB',
    ink: '#15181E',
    accent: '#4E8219',
    muted: '#4B5260',
    subtle: '#727987',
  };
}

export interface SpecimenPreset {
  id: string;
  labelEn: string;
  labelAr: string;
  text: string;
}

export const SPECIMEN_PRESETS: readonly SpecimenPreset[] = [
  {
    id: 'editorial',
    labelEn: 'Editorial',
    labelAr: 'تحريري',
    text: 'بسم الله الرحمن الرحيم — جمال الحرف العربي في توازن الكتلة والفراغ',
  },
  {
    id: 'joining_matrix',
    labelEn: 'Joining Matrix',
    labelAr: 'مصفوفة الوصلات',
    text: 'بب بج بد بر بس بص بط بع بف بك بل بم بن به بو بي — حح سس صص طط عع فف كك لل مم نن هه',
  },
  {
    id: 'ui_micro',
    labelEn: 'App UI 14px',
    labelAr: 'واجهة تطبيق',
    text: 'الإعدادات العامة · تفعيل الإشعارات الفورية · حفظ التغييرات ٢٠٢٦',
  },
  {
    id: 'calligraphy',
    labelEn: 'Calligraphy',
    labelAr: 'خط عربي',
    text: 'سلامٌ ونورٌ في تصميم الخطوط العربية الحديثة',
  },
  {
    id: 'diacritics',
    labelEn: 'Diacritics & Lam-Alef',
    labelAr: 'تشكيل ولام ألف',
    text: 'لا إلهَ إلّا اللهُ، بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
  },
  {
    id: 'numerals',
    labelEn: 'Numerals & Punctuation',
    labelAr: 'أرقام وترقيم',
    text: '١٢٣٤٥٦٧٨٩٠ «قلم ونور» — ٢٠٢٦م',
  },
  {
    id: 'mixed_bidi',
    labelEn: 'Mixed BiDi',
    labelAr: 'عربي + لاتيني',
    text: 'خط MAHARIF 2026 — عام ٢٠٢٦م · OpenType 14px',
  },
  {
    id: 'ornaments_honorifics',
    labelEn: 'Ornaments & Honorifics',
    labelAr: 'الزخارف والتشريفات',
    text: '﴿ بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ﴾ ۝ ۞ ◆ ✦ ✽ ﷲ ﷺ ﷻ · ١٠٠ ﷼ · ٩٥٪',
  },
];

export interface JoiningMatrixRow {
  id: string;
  labelEn: string;
  labelAr: string;
  text: string;
}

export const JOINING_MATRIX_ROWS: readonly JoiningMatrixRow[] = [
  { id: 'beh_row', labelEn: 'Beh Family', labelAr: 'عائلة الباء', text: 'بب بت بث بج بح بد بر بس بص بط بع بف بق بك بل بم بن به بو بي' },
  { id: 'hah_row', labelEn: 'Hah Family', labelAr: 'عائلة الحاء', text: 'حب حح حد حر حس حص حط حع حف حق حك حل حم حن حه حو حي' },
  { id: 'seen_sad_row', labelEn: 'Seen & Sad', labelAr: 'السين والصاد', text: 'سب سج سد سر سس صب صح صر صص طب طح طر طط' },
  { id: 'ain_feh_row', labelEn: 'Ain, Feh & Kaf', labelAr: 'العين والفاء والكاف', text: 'عب عج عد عر عع فب فج فر فف كب كج كر كك لم لن له لو لي' },
  { id: 'meem_heh_row', labelEn: 'Meem, Heh & Lam-Alef', labelAr: 'الميم والهاء ولام ألف', text: 'مب مج مد مر مم هب هج هر هه لا لأ لإ لآ فلا بلا سلا' },
];

export interface RealWorldContextCardSpec {
  id: 'mobile_ui' | 'editorial_article' | 'dense_tashkeel';
  titleEn: string;
  titleAr: string;
  sizePx: number;
  headline: string;
  body: string;
}

export const REAL_WORLD_SPECIMEN_CARDS: readonly RealWorldContextCardSpec[] = [
  {
    id: 'mobile_ui',
    titleEn: 'Mobile App UI (14px)',
    titleAr: 'واجهة تطبيق هاتف (14px)',
    sizePx: 14,
    headline: 'إعدادات الخط والعرض',
    body: 'تفعيل الوضع الليلي · مزامنة الخطوط تلقائياً · حفظ النسخة الاحتياطية ٢٠٢٦',
  },
  {
    id: 'editorial_article',
    titleEn: 'Editorial Article (18px)',
    titleAr: 'مقال صحفي وتحريري (18px)',
    sizePx: 18,
    headline: 'إيقاع الحرف العربي في الطباعة المعاصرة',
    body: 'يقوم توازن الخط العربي على انسجام السواد والبياض واتصال الكشيدة بسلاسة بين الحروف.',
  },
  {
    id: 'dense_tashkeel',
    titleEn: 'Full Tashkeel Proof (22px)',
    titleAr: 'اختبار التشكيل الكامل (22px)',
    sizePx: 22,
    headline: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
    body: 'لا إلهَ إلّا اللهُ، سَلامٌ وَنُورٌ وَقَلَمٌ وَكِتَابٌ مُبِينٌ.',
  },
];

export interface BuildSpecimenSvgOptions {
  sampleText: string;
  theme: SpecimenTheme;
  waterfallSizes?: readonly number[];
  activeFeatures?: readonly OpenTypeFeatureTag[];
  preferAlternates?: boolean;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function renderShapedLineSvgGroup(params: {
  project: FontProject;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  text: string;
  targetPx: number;
  rightEdgeX: number;
  baselineY: number;
  maxWidth: number;
  inkColor: string;
  markColor: string;
  mutedColor: string;
  activeFeatures?: readonly OpenTypeFeatureTag[];
  preferAlternates?: boolean;
}): string {
  const {
    project,
    glyphsById,
    text,
    targetPx,
    rightEdgeX,
    baselineY,
    maxWidth,
    inkColor,
    markColor,
    mutedColor,
    activeFeatures,
    preferAlternates,
  } = params;

  const shaped = shapeArabicTextForPreview(text || ' ', project, {
    activeFeatures,
    preferAlternates,
  });
  const m = project.metrics;
  const baseScale = targetPx / Math.max(100, m.unitsPerEm);
  const rawPixelWidth = shaped.totalAdvanceWidth * baseScale;
  const fitScale =
    rawPixelWidth > maxWidth && rawPixelWidth > 0 ? baseScale * (maxWidth / rawPixelWidth) : baseScale;
  const linePixelWidth = shaped.totalAdvanceWidth * fitScale;
  const startX = rightEdgeX - linePixelWidth;

  const chunks: string[] = [];

  const fmt = (n: number, digits = 2): string =>
    Number.isFinite(n) ? n.toFixed(digits) : '0';

  for (const tok of shaped.tokens) {
    if (tok.kind === 'whitespace') continue;
    const isSpace = tok.glyph?.productionName === 'space';
    const tokenScreenX = startX + tok.originX * fitScale;

    if (tok.hasArtwork && tok.glyph) {
      const g = tok.glyph;
      const own = resolvePreviewDisplayPathsForGlyph(g);
      if (own.d) {
        const tx = tokenScreenX + g.metrics.offsetX * fitScale;
        const ty = baselineY - g.metrics.offsetY * fitScale;
        const sx = g.metrics.scaleX * fitScale;
        const sy = -g.metrics.scaleY * fitScale;
        chunks.push(
          `<g transform="translate(${fmt(tx)}, ${fmt(ty)}) scale(${fmt(sx, 5)}, ${fmt(sy, 5)})"><path d="${escapeXml(own.d)}" fill="${inkColor}" fill-rule="${own.fillRule}" /></g>`,
        );
      }
      const composite = resolveGlyphComposite(g, glyphsById);
      for (const layer of composite.layers) {
        if (!layer.cycleBlocked && layer.pathData.length > 0) {
          const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
          if (resolved.d) {
            chunks.push(
              `<g transform="translate(${fmt(tokenScreenX)}, ${fmt(baselineY)}) scale(${fmt(fitScale, 5)}, ${fmt(-fitScale, 5)})"><path d="${escapeXml(resolved.d)}" fill="${inkColor}" fill-rule="${resolved.fillRule}" /></g>`,
            );
          }
        }
      }
    } else if (!isSpace) {
      const fallbackText = escapeXml(tok.glyph?.referenceDisplay ?? tok.sourceText);
      const cx = tokenScreenX + (tok.advanceWidth * fitScale) / 2;
      const fallbackSize = Math.max(8, m.unitsPerEm * 0.52 * fitScale);
      chunks.push(
        `<text x="${fmt(cx)}" y="${fmt(baselineY)}" text-anchor="middle" fill="${mutedColor}" fill-opacity="0.78" font-size="${fmt(fallbackSize, 1)}" font-family="'Noto Naskh Arabic', 'Amiri', serif">${fallbackText}</text>`,
      );
    }

    tok.attachedMarks.forEach((mark, markIdx) => {
      const fallbackY = mark.glyph?.productionName.includes('kasra')
        ? m.bottomMarkZoneTop
        : m.topMarkZoneBottom + markIdx * 90;

      if (mark.hasArtwork && mark.glyph) {
        const dx = mark.attachmentPreview
          ? mark.attachmentPreview.deltaX
          : Math.round(tok.advanceWidth / 2);
        const dy = mark.attachmentPreview ? mark.attachmentPreview.deltaY : fallbackY;
        const fill = mark.anchored ? markColor : inkColor;

        const ownMark = resolvePreviewDisplayPathsForGlyph(mark.glyph);
        if (ownMark.d) {
          const tx = tokenScreenX + (mark.glyph.metrics.offsetX + dx) * fitScale;
          const ty = baselineY - (mark.glyph.metrics.offsetY + dy) * fitScale;
          const sx = mark.glyph.metrics.scaleX * fitScale;
          const sy = -mark.glyph.metrics.scaleY * fitScale;
          chunks.push(
            `<g transform="translate(${fmt(tx)}, ${fmt(ty)}) scale(${fmt(sx, 5)}, ${fmt(sy, 5)})"><path d="${escapeXml(ownMark.d)}" fill="${fill}" fill-rule="${ownMark.fillRule}" /></g>`,
          );
        }

        const composite = resolveGlyphComposite(mark.glyph, glyphsById);
        for (const layer of composite.layers) {
          if (!layer.cycleBlocked && layer.pathData.length > 0) {
            const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
            if (resolved.d) {
              const tx = tokenScreenX + dx * fitScale;
              const ty = baselineY - dy * fitScale;
              chunks.push(
                `<g transform="translate(${fmt(tx)}, ${fmt(ty)}) scale(${fmt(fitScale, 5)}, ${fmt(-fitScale, 5)})"><path d="${escapeXml(resolved.d)}" fill="${fill}" fill-rule="${resolved.fillRule}" /></g>`,
              );
            }
          }
        }
      }
    });
  }

  return `<g>${chunks.join('')}</g>`;
}

/**
 * Generates a self-contained, print-ready SVG type specimen sheet containing
 * project metadata, a hero display line, a multi-size waterfall, Real-World Context
 * proof cards, the Arabic Joining Matrix, and an outlined character set grid —
 * dynamically sized with `<clipPath>` guards so zero lines or cells clip or overlap.
 */
export function buildSpecimenSvgDocument(
  project: FontProject,
  options: BuildSpecimenSvgOptions,
): string {
  const width = 1120;
  const padX = 64;
  const contentWidth = width - padX * 2;
  const rightEdgeX = width - padX;
  const palette = getSpecimenThemePalette(options.theme);

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const outlinedGlyphs = project.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById));
  const m = project.metrics;
  const meta = project.metadata;

  const sampleText = options.sampleText.trim() || SPECIMEN_PRESETS[0].text;
  const waterfallSizes =
    options.waterfallSizes && options.waterfallSizes.length > 0
      ? options.waterfallSizes
      : [16, 22, 30, 42, 56, 72];

  const defs: string[] = [];
  const bodyParts: string[] = [];

  // Header metadata block
  bodyParts.push(
    `<text x="${padX}" y="84" fill="${palette.accent}" font-family="'IBM Plex Mono', monospace" font-size="12" font-weight="700" letter-spacing="2">ARABIC TYPE SPECIMEN</text>`,
    `<text x="${padX}" y="128" fill="${palette.ink}" font-family="'Inter', 'Segoe UI', sans-serif" font-size="38" font-weight="700">${escapeXml(meta.familyName)} ${escapeXml(meta.styleName)}</text>`,
    `<text x="${rightEdgeX}" y="84" text-anchor="end" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="12">v${escapeXml(meta.version)} · ${m.unitsPerEm} UPM · ${outlinedGlyphs.length}/${project.glyphs.length} GLYPHS</text>`,
    `<text x="${rightEdgeX}" y="108" text-anchor="end" fill="${palette.muted}" font-family="'Inter', sans-serif" font-size="13">${escapeXml([meta.designer, meta.foundry].filter(Boolean).join(' · ') || 'MAHARIF Arabic Font Studio')}</text>`,
    `<line x1="${padX}" y1="154" x2="${rightEdgeX}" y2="154" stroke="${palette.border}" stroke-width="1" />`,
  );

  // Metrics strip
  const metricPairs = [
    ['ASCENDER', `${m.ascender}u`],
    ['ARABIC BODY', `${m.arabicBodyHeight}u`],
    ['DESCENDER', `${m.descender}u`],
    ['KERNING PAIRS', `${project.kerningPairs.length}`],
  ];
  metricPairs.forEach(([label, val], idx) => {
    const x = padX + idx * 248;
    bodyParts.push(
      `<text x="${x}" y="178" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="10" letter-spacing="1">${label}</text>`,
      `<text x="${x}" y="198" fill="${palette.ink}" font-family="'IBM Plex Mono', monospace" font-size="14" font-weight="700">${val}</text>`,
    );
  });
  bodyParts.push(
    `<line x1="${padX}" y1="216" x2="${rightEdgeX}" y2="216" stroke="${palette.border}" stroke-width="1" />`,
  );

  // Hero Display Showcase
  const heroY = 236;
  const heroH = 186;
  defs.push(
    `<clipPath id="clip-hero"><rect x="${padX + 10}" y="${heroY + 26}" width="${contentWidth - 20}" height="${heroH - 34}" /></clipPath>`,
  );
  bodyParts.push(
    `<rect x="${padX}" y="${heroY}" width="${contentWidth}" height="${heroH}" fill="${palette.panel}" stroke="${palette.border}" stroke-width="1" />`,
    `<text x="${padX + 18}" y="${heroY + 24}" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="10" letter-spacing="1.2">DISPLAY PROOF · 112PX</text>`,
    `<line x1="${padX + 18}" y1="${heroY + 126}" x2="${rightEdgeX - 18}" y2="${heroY + 126}" stroke="${palette.accent}" stroke-opacity="0.28" stroke-dasharray="6 5" stroke-width="1" />`,
  );
  const heroSnippet = sampleText.split(/\s+/).slice(0, 4).join(' ');
  bodyParts.push(
    `<g clip-path="url(#clip-hero)">`,
    renderShapedLineSvgGroup({
      project,
      glyphsById,
      text: heroSnippet,
      targetPx: 112,
      rightEdgeX: rightEdgeX - 24,
      baselineY: heroY + 126,
      maxWidth: contentWidth - 48,
      inkColor: palette.ink,
      markColor: palette.accent,
      mutedColor: palette.muted,
      activeFeatures: options.activeFeatures,
      preferAlternates: options.preferAlternates,
    }),
    `</g>`,
  );

  // Waterfall Section
  let cursorY = heroY + heroH + 38;
  bodyParts.push(
    `<text x="${padX}" y="${cursorY}" fill="${palette.accent}" font-family="'IBM Plex Mono', monospace" font-size="11" font-weight="700" letter-spacing="1.5">WATERFALL SPECIMEN</text>`,
  );
  cursorY += 16;

  waterfallSizes.forEach((sizePx, wfIdx) => {
    const rowHeight = Math.max(42, Math.round(sizePx * 1.52));
    const baselineY = cursorY + Math.round(rowHeight * 0.72);
    const clipId = `clip-wf-${wfIdx}`;
    defs.push(
      `<clipPath id="${clipId}"><rect x="${padX + 56}" y="${cursorY}" width="${contentWidth - 56}" height="${rowHeight}" /></clipPath>`,
    );
    bodyParts.push(
      `<line x1="${padX}" y1="${cursorY}" x2="${rightEdgeX}" y2="${cursorY}" stroke="${palette.border}" stroke-opacity="0.65" stroke-width="1" />`,
      `<text x="${padX}" y="${baselineY}" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="11">${sizePx}px</text>`,
      `<g clip-path="url(#${clipId})">`,
      renderShapedLineSvgGroup({
        project,
        glyphsById,
        text: sampleText,
        targetPx: sizePx,
        rightEdgeX,
        baselineY,
        maxWidth: contentWidth - 64,
        inkColor: palette.ink,
        markColor: palette.accent,
        mutedColor: palette.muted,
        activeFeatures: options.activeFeatures,
        preferAlternates: options.preferAlternates,
      }),
      `</g>`,
    );
    cursorY += rowHeight;
  });

  // Real-World Context Proof Cards Section
  cursorY += 28;
  bodyParts.push(
    `<line x1="${padX}" y1="${cursorY - 16}" x2="${rightEdgeX}" y2="${cursorY - 16}" stroke="${palette.border}" stroke-width="1" />`,
    `<text x="${padX}" y="${cursorY}" fill="${palette.accent}" font-family="'IBM Plex Mono', monospace" font-size="11" font-weight="700" letter-spacing="1.5">REAL-WORLD CONTEXT PROOF</text>`,
  );
  cursorY += 16;

  const cardGap = 16;
  const cardW = (contentWidth - cardGap * (REAL_WORLD_SPECIMEN_CARDS.length - 1)) / REAL_WORLD_SPECIMEN_CARDS.length;
  const cardH = 156;

  REAL_WORLD_SPECIMEN_CARDS.forEach((card, cardIdx) => {
    const cardX = padX + cardIdx * (cardW + cardGap);
    const clipId = `clip-rw-${card.id}`;
    defs.push(
      `<clipPath id="${clipId}"><rect x="${(cardX + 10).toFixed(1)}" y="${cursorY + 34}" width="${(cardW - 20).toFixed(1)}" height="${cardH - 42}" /></clipPath>`,
    );
    bodyParts.push(
      `<rect x="${cardX.toFixed(1)}" y="${cursorY}" width="${cardW.toFixed(1)}" height="${cardH}" fill="${palette.panel}" stroke="${palette.border}" stroke-width="1" />`,
      `<text x="${(cardX + 14).toFixed(1)}" y="${cursorY + 22}" fill="${palette.ink}" font-family="'Inter', sans-serif" font-size="11" font-weight="600">${escapeXml(card.titleEn)}</text>`,
      `<text x="${(cardX + cardW - 14).toFixed(1)}" y="${cursorY + 22}" text-anchor="end" fill="${palette.accent}" font-family="'IBM Plex Mono', monospace" font-size="10">${card.sizePx}px</text>`,
      `<line x1="${(cardX + 12).toFixed(1)}" y1="${cursorY + 32}" x2="${(cardX + cardW - 12).toFixed(1)}" y2="${cursorY + 32}" stroke="${palette.border}" stroke-opacity="0.7" stroke-width="1" />`,
      `<g clip-path="url(#${clipId})">`,
      renderShapedLineSvgGroup({
        project,
        glyphsById,
        text: card.headline,
        targetPx: Math.max(18, Math.round(card.sizePx * 1.25)),
        rightEdgeX: cardX + cardW - 14,
        baselineY: cursorY + 76,
        maxWidth: cardW - 28,
        inkColor: palette.ink,
        markColor: palette.accent,
        mutedColor: palette.muted,
        activeFeatures: options.activeFeatures,
        preferAlternates: options.preferAlternates,
      }),
      renderShapedLineSvgGroup({
        project,
        glyphsById,
        text: card.body,
        targetPx: Math.max(14, card.sizePx),
        rightEdgeX: cardX + cardW - 14,
        baselineY: cursorY + 126,
        maxWidth: cardW - 28,
        inkColor: palette.ink,
        markColor: palette.accent,
        mutedColor: palette.muted,
        activeFeatures: options.activeFeatures,
        preferAlternates: options.preferAlternates,
      }),
      `</g>`,
    );
  });
  cursorY += cardH + 34;

  // Arabic Joining Matrix Section
  bodyParts.push(
    `<line x1="${padX}" y1="${cursorY - 18}" x2="${rightEdgeX}" y2="${cursorY - 18}" stroke="${palette.border}" stroke-width="1" />`,
    `<text x="${padX}" y="${cursorY}" fill="${palette.accent}" font-family="'IBM Plex Mono', monospace" font-size="11" font-weight="700" letter-spacing="1.5">ARABIC JOINING MATRIX</text>`,
  );
  cursorY += 14;

  const matrixRowH = 48;
  const matrixLabelW = 164;
  JOINING_MATRIX_ROWS.forEach((row, rowIdx) => {
    const rowY = cursorY + rowIdx * matrixRowH;
    const baselineY = rowY + Math.round(matrixRowH * 0.7);
    const clipId = `clip-jm-${row.id}`;
    defs.push(
      `<clipPath id="${clipId}"><rect x="${padX + matrixLabelW}" y="${rowY}" width="${contentWidth - matrixLabelW}" height="${matrixRowH}" /></clipPath>`,
    );
    bodyParts.push(
      `<rect x="${padX}" y="${rowY}" width="${contentWidth}" height="${matrixRowH}" fill="${rowIdx % 2 === 0 ? palette.panel : palette.bg}" stroke="${palette.border}" stroke-width="0.75" />`,
      `<text x="${padX + 12}" y="${rowY + 29}" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="10.5">${escapeXml(row.labelEn)}</text>`,
      `<g clip-path="url(#${clipId})">`,
      renderShapedLineSvgGroup({
        project,
        glyphsById,
        text: row.text,
        targetPx: 26,
        rightEdgeX: rightEdgeX - 14,
        baselineY,
        maxWidth: contentWidth - matrixLabelW - 22,
        inkColor: palette.ink,
        markColor: palette.accent,
        mutedColor: palette.muted,
        activeFeatures: options.activeFeatures,
        preferAlternates: options.preferAlternates,
      }),
      `</g>`,
    );
  });
  cursorY += JOINING_MATRIX_ROWS.length * matrixRowH + 36;

  // Character Set Specimen Grid
  const gridStartY = cursorY;
  bodyParts.push(
    `<line x1="${padX}" y1="${gridStartY - 20}" x2="${rightEdgeX}" y2="${gridStartY - 20}" stroke="${palette.border}" stroke-width="1" />`,
    `<text x="${padX}" y="${gridStartY}" fill="${palette.accent}" font-family="'IBM Plex Mono', monospace" font-size="11" font-weight="700" letter-spacing="1.5">CHARACTER SET (${outlinedGlyphs.length} OUTLINED)</text>`,
  );

  const cols = 12;
  const maxGridGlyphs = 36;
  const cellW = contentWidth / cols;
  const cellH = 104;
  const gridGlyphs = outlinedGlyphs.slice(0, maxGridGlyphs);
  const gridRows = gridGlyphs.length > 0 ? Math.ceil(gridGlyphs.length / cols) : 1;

  gridGlyphs.forEach((glyph, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = padX + col * cellW;
    const cellY = gridStartY + 16 + row * cellH;
    const cellClipId = `clip-cell-${idx}`;
    defs.push(
      `<clipPath id="${cellClipId}"><rect x="${(cellX + 2).toFixed(1)}" y="${(cellY + 2).toFixed(1)}" width="${(cellW - 4).toFixed(1)}" height="${cellH - 22}" /></clipPath>`,
    );

    bodyParts.push(
      `<rect x="${cellX.toFixed(1)}" y="${cellY.toFixed(1)}" width="${cellW.toFixed(1)}" height="${cellH}" fill="${palette.panel}" stroke="${palette.border}" stroke-width="0.75" />`,
    );

    const cellScale = Math.min(
      (cellW * 0.62) / Math.max(200, glyph.metrics.advanceWidth || m.unitsPerEm),
      46 / Math.max(200, m.unitsPerEm),
    );
    const drawW = (glyph.metrics.advanceWidth || m.unitsPerEm * 0.6) * cellScale;
    const originX = cellX + (cellW - drawW) / 2;
    const baselineY = cellY + 62;

    bodyParts.push(`<g clip-path="url(#${cellClipId})">`);
    const ownGrid = resolvePreviewDisplayPathsForGlyph(glyph);
    if (ownGrid.d) {
      const tx = originX + glyph.metrics.offsetX * cellScale;
      const ty = baselineY - glyph.metrics.offsetY * cellScale;
      const sx = glyph.metrics.scaleX * cellScale;
      const sy = -glyph.metrics.scaleY * cellScale;
      bodyParts.push(
        `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${sx.toFixed(5)}, ${sy.toFixed(5)})"><path d="${escapeXml(ownGrid.d)}" fill="${palette.ink}" fill-rule="${ownGrid.fillRule}" /></g>`,
      );
    }
    const composite = resolveGlyphComposite(glyph, glyphsById);
    for (const layer of composite.layers) {
      if (!layer.cycleBlocked && layer.pathData.length > 0) {
        const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
        if (resolved.d) {
          bodyParts.push(
            `<g transform="translate(${originX.toFixed(2)}, ${baselineY.toFixed(2)}) scale(${cellScale.toFixed(5)}, ${(-cellScale).toFixed(5)})"><path d="${escapeXml(resolved.d)}" fill="${palette.ink}" fill-rule="${resolved.fillRule}" /></g>`,
          );
        }
      }
    }
    bodyParts.push(`</g>`);

    bodyParts.push(
      `<text x="${(cellX + cellW / 2).toFixed(1)}" y="${(cellY + cellH - 10).toFixed(1)}" text-anchor="middle" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="9">${escapeXml(glyph.productionName.slice(0, 12))}</text>`,
    );
  });

  const height = Math.max(1584, gridStartY + 16 + gridRows * cellH + 74);

  const parts: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" direction="ltr" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs>${defs.join('')}</defs>`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${palette.bg}" />`,
    `<rect x="28" y="28" width="${width - 56}" height="${height - 56}" fill="none" stroke="${palette.border}" stroke-width="1" />`,
    ...bodyParts,
    `<text x="${padX}" y="${height - 40}" fill="${palette.subtle}" font-family="'IBM Plex Mono', monospace" font-size="10">${escapeXml(meta.familyName)} ${escapeXml(meta.styleName)} · ${escapeXml(meta.license || 'OpenType Arabic Specimen')}</text>`,
    `<text x="${rightEdgeX}" y="${height - 40}" text-anchor="end" fill="${palette.subtle}" font-family="'IBM Plex Mono', monospace" font-size="10">GENERATED WITH MAHARIF STUDIO</text>`,
    `</svg>`,
  ];

  return parts.join('\n');
}

/**
 * Wraps a generated specimen SVG inside a clean A4 print-ready HTML document
 * suitable for printing or saving as PDF via an embedded print iframe.
 */
export function buildSpecimenPrintHtml(svgMarkup: string, title: string): string {
  const safeTitle = escapeXml(title || 'Font Specimen');
  return `<!DOCTYPE html>
<html lang="ar" dir="ltr">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page { size: A4 portrait; margin: 8mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      background: #ffffff;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    svg {
      width: auto;
      height: auto;
      max-width: 194mm;
      max-height: 281mm;
      display: block;
    }
  </style>
</head>
<body>
  ${svgMarkup}
</body>
</html>`;
}

export function buildSpecimenFilename(
  project: FontProject,
  ext: 'svg' | 'pdf' | 'png',
  suffix = 'specimen',
): string {
  const slug = `${project.metadata.familyName}-${project.metadata.styleName}`
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const cleanSuffix = suffix.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'specimen';
  return `${slug || 'arabic-font'}-${cleanSuffix}.${ext}`;
}
