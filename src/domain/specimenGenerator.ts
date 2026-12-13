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

export type SpecimenTheme = 'dark' | 'light';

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
          `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${sx.toFixed(5)}, ${sy.toFixed(5)})"><path d="${escapeXml(own.d)}" fill="${inkColor}" fill-rule="${own.fillRule}" /></g>`,
        );
      }
      const composite = resolveGlyphComposite(g, glyphsById);
      for (const layer of composite.layers) {
        if (!layer.cycleBlocked && layer.pathData.length > 0) {
          const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
          if (resolved.d) {
            chunks.push(
              `<g transform="translate(${tokenScreenX.toFixed(2)}, ${baselineY.toFixed(2)}) scale(${fitScale.toFixed(5)}, ${(-fitScale).toFixed(5)})"><path d="${escapeXml(resolved.d)}" fill="${inkColor}" fill-rule="${resolved.fillRule}" /></g>`,
            );
          }
        }
      }
    } else if (!isSpace) {
      const fallbackText = escapeXml(tok.glyph?.referenceDisplay ?? tok.sourceText);
      const cx = tokenScreenX + (tok.advanceWidth * fitScale) / 2;
      const fallbackSize = Math.max(8, m.unitsPerEm * 0.52 * fitScale);
      chunks.push(
        `<text x="${cx.toFixed(2)}" y="${baselineY.toFixed(2)}" text-anchor="middle" fill="${mutedColor}" fill-opacity="0.78" font-size="${fallbackSize.toFixed(1)}" font-family="'Noto Naskh Arabic', 'Amiri', serif">${fallbackText}</text>`,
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
            `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${sx.toFixed(5)}, ${sy.toFixed(5)})"><path d="${escapeXml(ownMark.d)}" fill="${fill}" fill-rule="${ownMark.fillRule}" /></g>`,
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
                `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${fitScale.toFixed(5)}, ${(-fitScale).toFixed(5)})"><path d="${escapeXml(resolved.d)}" fill="${fill}" fill-rule="${resolved.fillRule}" /></g>`,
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
 * Generates a self-contained, print-ready A4-proportioned SVG type specimen card
 * containing project metadata, a hero display line, a multi-size waterfall rendered
 * from real shaped vector paths, and an outlined character set grid.
 */
export function buildSpecimenSvgDocument(
  project: FontProject,
  options: BuildSpecimenSvgOptions,
): string {
  const width = 1120;
  const height = 1584;
  const padX = 64;
  const contentWidth = width - padX * 2;
  const rightEdgeX = width - padX;
  const isDark = options.theme === 'dark';

  const palette = isDark
    ? {
        bg: '#14171C',
        panel: '#1C2027',
        border: '#343944',
        ink: '#F2F5FA',
        accent: '#8CC63F',
        muted: '#8E95A2',
        subtle: '#5A6170',
      }
    : {
        bg: '#FAF9F6',
        panel: '#F2F0EB',
        border: '#D8D4CB',
        ink: '#15181E',
        accent: '#4E8219',
        muted: '#4B5260',
        subtle: '#727987',
      };

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const outlinedGlyphs = project.glyphs.filter((g) => glyphHasResolvedArtwork(g, glyphsById));
  const m = project.metrics;
  const meta = project.metadata;

  const sampleText = options.sampleText.trim() || SPECIMEN_PRESETS[0].text;
  const waterfallSizes =
    options.waterfallSizes && options.waterfallSizes.length > 0
      ? options.waterfallSizes
      : [16, 22, 30, 42, 56, 72];

  const parts: string[] = [];
  parts.push(
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${palette.bg}" />`,
    `<rect x="28" y="28" width="${width - 56}" height="${height - 56}" fill="none" stroke="${palette.border}" stroke-width="1" />`,
  );

  // Header metadata block
  parts.push(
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
    parts.push(
      `<text x="${x}" y="178" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="10" letter-spacing="1">${label}</text>`,
      `<text x="${x}" y="198" fill="${palette.ink}" font-family="'IBM Plex Mono', monospace" font-size="14" font-weight="700">${val}</text>`,
    );
  });
  parts.push(
    `<line x1="${padX}" y1="216" x2="${rightEdgeX}" y2="216" stroke="${palette.border}" stroke-width="1" />`,
  );

  // Hero Display Showcase
  parts.push(
    `<rect x="${padX}" y="236" width="${contentWidth}" height="186" fill="${palette.panel}" stroke="${palette.border}" stroke-width="1" />`,
    `<text x="${padX + 18}" y="260" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="10" letter-spacing="1.2">DISPLAY PROOF · 112PX</text>`,
    `<line x1="${padX + 18}" y1="362" x2="${rightEdgeX - 18}" y2="362" stroke="${palette.accent}" stroke-opacity="0.28" stroke-dasharray="6 5" stroke-width="1" />`,
  );
  const heroSnippet = sampleText.split(/\s+/).slice(0, 4).join(' ');
  parts.push(
    renderShapedLineSvgGroup({
      project,
      glyphsById,
      text: heroSnippet,
      targetPx: 112,
      rightEdgeX: rightEdgeX - 24,
      baselineY: 362,
      maxWidth: contentWidth - 48,
      inkColor: palette.ink,
      markColor: palette.accent,
      mutedColor: palette.muted,
      activeFeatures: options.activeFeatures,
      preferAlternates: options.preferAlternates,
    }),
  );

  // Waterfall Section
  let cursorY = 460;
  parts.push(
    `<text x="${padX}" y="${cursorY}" fill="${palette.accent}" font-family="'IBM Plex Mono', monospace" font-size="11" font-weight="700" letter-spacing="1.5">WATERFALL SPECIMEN</text>`,
  );
  cursorY += 16;

  for (const sizePx of waterfallSizes) {
    const rowHeight = Math.max(40, Math.round(sizePx * 1.48));
    if (cursorY + rowHeight > 1130) break;
    const baselineY = cursorY + Math.round(rowHeight * 0.72);
    parts.push(
      `<line x1="${padX}" y1="${cursorY}" x2="${rightEdgeX}" y2="${cursorY}" stroke="${palette.border}" stroke-opacity="0.65" stroke-width="1" />`,
      `<text x="${padX}" y="${baselineY}" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="11">${sizePx}px</text>`,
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
    );
    cursorY += rowHeight;
  }

  // Character Set Specimen Grid
  const gridStartY = Math.max(cursorY + 34, 1148);
  parts.push(
    `<line x1="${padX}" y1="${gridStartY - 22}" x2="${rightEdgeX}" y2="${gridStartY - 22}" stroke="${palette.border}" stroke-width="1" />`,
    `<text x="${padX}" y="${gridStartY}" fill="${palette.accent}" font-family="'IBM Plex Mono', monospace" font-size="11" font-weight="700" letter-spacing="1.5">CHARACTER SET (${outlinedGlyphs.length} OUTLINED)</text>`,
  );

  const cols = 12;
  const maxGridGlyphs = 36;
  const cellW = contentWidth / cols;
  const cellH = 104;
  const gridGlyphs = outlinedGlyphs.slice(0, maxGridGlyphs);

  gridGlyphs.forEach((glyph, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = padX + col * cellW;
    const cellY = gridStartY + 16 + row * cellH;
    if (cellY + cellH > height - 64) return;

    parts.push(
      `<rect x="${cellX.toFixed(1)}" y="${cellY.toFixed(1)}" width="${cellW.toFixed(1)}" height="${cellH}" fill="${palette.panel}" stroke="${palette.border}" stroke-width="0.75" />`,
    );

    const cellScale = Math.min((cellW * 0.62) / Math.max(200, glyph.metrics.advanceWidth || m.unitsPerEm), 46 / Math.max(200, m.unitsPerEm));
    const drawW = (glyph.metrics.advanceWidth || m.unitsPerEm * 0.6) * cellScale;
    const originX = cellX + (cellW - drawW) / 2;
    const baselineY = cellY + 66;

    const ownGrid = resolvePreviewDisplayPathsForGlyph(glyph);
    if (ownGrid.d) {
      const tx = originX + glyph.metrics.offsetX * cellScale;
      const ty = baselineY - glyph.metrics.offsetY * cellScale;
      const sx = glyph.metrics.scaleX * cellScale;
      const sy = -glyph.metrics.scaleY * cellScale;
      parts.push(
        `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${sx.toFixed(5)}, ${sy.toFixed(5)})"><path d="${escapeXml(ownGrid.d)}" fill="${palette.ink}" fill-rule="${ownGrid.fillRule}" /></g>`,
      );
    }
    const composite = resolveGlyphComposite(glyph, glyphsById);
    for (const layer of composite.layers) {
      if (!layer.cycleBlocked && layer.pathData.length > 0) {
        const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
        if (resolved.d) {
          parts.push(
            `<g transform="translate(${originX.toFixed(2)}, ${baselineY.toFixed(2)}) scale(${cellScale.toFixed(5)}, ${(-cellScale).toFixed(5)})"><path d="${escapeXml(resolved.d)}" fill="${palette.ink}" fill-rule="${resolved.fillRule}" /></g>`,
          );
        }
      }
    }

    parts.push(
      `<text x="${(cellX + cellW / 2).toFixed(1)}" y="${(cellY + cellH - 10).toFixed(1)}" text-anchor="middle" fill="${palette.muted}" font-family="'IBM Plex Mono', monospace" font-size="9">${escapeXml(glyph.productionName.slice(0, 12))}</text>`,
    );
  });

  // Footer
  parts.push(
    `<text x="${padX}" y="${height - 40}" fill="${palette.subtle}" font-family="'IBM Plex Mono', monospace" font-size="10">${escapeXml(meta.familyName)} ${escapeXml(meta.styleName)} · ${escapeXml(meta.license || 'OpenType Arabic Specimen')}</text>`,
    `<text x="${rightEdgeX}" y="${height - 40}" text-anchor="end" fill="${palette.subtle}" font-family="'IBM Plex Mono', monospace" font-size="10">GENERATED WITH MAHARIF STUDIO</text>`,
    `</svg>`,
  );

  return parts.join('\n');
}

/**
 * Wraps a generated specimen SVG inside a clean A4 print-ready HTML document
 * suitable for printing or saving as PDF via an embedded print iframe.
 */
export function buildSpecimenPrintHtml(svgMarkup: string, title: string): string {
  const safeTitle = escapeXml(title || 'Font Specimen');
  return `<!DOCTYPE html>
<html lang="ar">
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
    }
    svg {
      width: 100%;
      height: auto;
      max-width: 194mm;
      display: block;
    }
  </style>
</head>
<body>
  ${svgMarkup}
</body>
</html>`;
}

export function buildSpecimenFilename(project: FontProject, ext: 'svg' | 'pdf'): string {
  const slug = `${project.metadata.familyName}-${project.metadata.styleName}`
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'arabic-font'}-specimen.${ext}`;
}
