import { shapeArabicTextForPreview } from '../domain/arabicShapingEngine';
import {
  buildCommercialSpecimenDataModel,
  buildSinglePageA4PdfFromJpeg,
  type CommercialSpecimenConfig,
} from '../domain/commercialSpecimenEngine';
import { buildGlyphLookupMap, resolveGlyphComposite } from '../domain/componentResolver';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../domain/previewPathResolver';
import { buildSpecimenFilename } from '../domain/specimenGenerator';
import type { FontProject, GlyphDefinition, OpenTypeFeatureTag } from '../domain/types';
import { downloadBlobFile, downloadBytesFile } from './fileDownloadService';

export interface SpecimenRenderOptions {
  compiledFontFamily?: string | null;
  activeFeatures?: readonly OpenTypeFeatureTag[];
  preferAlternates?: boolean;
}

function drawGlyphVectorOnCanvas(
  ctx: CanvasRenderingContext2D,
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  originX: number,
  baselineY: number,
  scale: number,
  fillColor: string,
): void {
  const own = resolvePreviewDisplayPathsForGlyph(glyph);
  if (own.d) {
    ctx.save();
    ctx.translate(
      originX + glyph.metrics.offsetX * scale,
      baselineY - glyph.metrics.offsetY * scale,
    );
    ctx.scale(glyph.metrics.scaleX * scale, -glyph.metrics.scaleY * scale);
    ctx.fillStyle = fillColor;
    ctx.fill(new Path2D(own.d), own.fillRule);
    ctx.restore();
  }

  const composite = resolveGlyphComposite(glyph, glyphsById);
  for (const layer of composite.layers) {
    if (layer.cycleBlocked || layer.pathData.length === 0) continue;
    const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
    if (!resolved.d) continue;
    ctx.save();
    ctx.translate(originX, baselineY);
    ctx.scale(scale, -scale);
    ctx.fillStyle = fillColor;
    ctx.fill(new Path2D(resolved.d), resolved.fillRule);
    ctx.restore();
  }
}

function drawShapedVectorFallbackLine(
  ctx: CanvasRenderingContext2D,
  project: FontProject,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  text: string,
  targetPx: number,
  rightEdgeX: number,
  baselineY: number,
  maxWidth: number,
  inkColor: string,
  markColor: string,
  options: SpecimenRenderOptions,
): void {
  const shaped = shapeArabicTextForPreview(text || ' ', project, {
    activeFeatures: options.activeFeatures,
    preferAlternates: options.preferAlternates,
  });
  const m = project.metrics;
  const baseScale = targetPx / Math.max(100, m.unitsPerEm);
  const rawW = shaped.totalAdvanceWidth * baseScale;
  const scale = rawW > maxWidth && rawW > 0 ? baseScale * (maxWidth / rawW) : baseScale;
  const startX = rightEdgeX - shaped.totalAdvanceWidth * scale;

  for (const tok of shaped.tokens) {
    if (tok.kind === 'whitespace') continue;
    const tokenX = startX + tok.originX * scale;
    if (tok.hasArtwork && tok.glyph) {
      drawGlyphVectorOnCanvas(ctx, tok.glyph, glyphsById, tokenX, baselineY, scale, inkColor);
    }
    tok.attachedMarks.forEach((mark, idx) => {
      if (!mark.hasArtwork || !mark.glyph) return;
      const fallbackY = mark.glyph.productionName.includes('kasra')
        ? m.bottomMarkZoneTop
        : m.topMarkZoneBottom + idx * 90;
      const dx = mark.attachmentPreview
        ? mark.attachmentPreview.deltaX
        : Math.round(tok.advanceWidth / 2);
      const dy = mark.attachmentPreview ? mark.attachmentPreview.deltaY : fallbackY;
      drawGlyphVectorOnCanvas(
        ctx,
        mark.glyph,
        glyphsById,
        tokenX + dx * scale,
        baselineY - dy * scale,
        scale,
        mark.anchored ? markColor : inkColor,
      );
    });
  }
}

function drawArabicSpecimenLine(
  ctx: CanvasRenderingContext2D,
  project: FontProject,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  text: string,
  sizePx: number,
  rightEdgeX: number,
  baselineY: number,
  maxWidth: number,
  inkColor: string,
  markColor: string,
  options: SpecimenRenderOptions,
): void {
  if (!options.compiledFontFamily) {
    drawShapedVectorFallbackLine(
      ctx,
      project,
      glyphsById,
      text,
      sizePx,
      rightEdgeX,
      baselineY,
      maxWidth,
      inkColor,
      markColor,
      options,
    );
    return;
  }

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = inkColor;

  let activeSize = sizePx;
  ctx.font = `400 ${activeSize}px "${options.compiledFontFamily}", "Cairo", sans-serif`;
  const measured = ctx.measureText(text).width;
  if (measured > maxWidth && measured > 0) {
    activeSize = Math.max(11, Math.floor(activeSize * (maxWidth / measured)));
    ctx.font = `400 ${activeSize}px "${options.compiledFontFamily}", "Cairo", sans-serif`;
  }
  ctx.fillText(text, rightEdgeX, baselineY);
  ctx.restore();
}

function drawCharacterGrid(
  ctx: CanvasRenderingContext2D,
  project: FontProject,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  glyphs: readonly GlyphDefinition[],
  x: number,
  y: number,
  width: number,
  cols: number,
  cellH: number,
  palette: { panel: string; border: string; ink: string; muted: string },
): number {
  const m = project.metrics;
  const cellW = width / cols;
  const rows = Math.max(1, Math.ceil(glyphs.length / cols));

  glyphs.forEach((glyph, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = x + col * cellW;
    const cy = y + row * cellH;

    ctx.fillStyle = palette.panel;
    ctx.fillRect(cx, cy, cellW, cellH);
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 0.5, cy + 0.5, cellW - 1, cellH - 1);

    const scale = Math.min(
      (cellW * 0.56) / Math.max(200, glyph.metrics.advanceWidth || m.unitsPerEm),
      (cellH * 0.44) / Math.max(200, m.unitsPerEm),
    );
    const drawW = (glyph.metrics.advanceWidth || m.unitsPerEm * 0.55) * scale;
    const originX = cx + (cellW - drawW) / 2;
    const baselineY = cy + cellH * 0.63;

    ctx.save();
    ctx.beginPath();
    ctx.rect(cx + 3, cy + 3, cellW - 6, cellH - 22);
    ctx.clip();
    drawGlyphVectorOnCanvas(ctx, glyph, glyphsById, originX, baselineY, scale, palette.ink);
    ctx.restore();

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = palette.muted;
    ctx.font = '500 10px "JetBrains Mono", "IBM Plex Mono", monospace';
    ctx.fillText(glyph.productionName.slice(0, 10), cx + cellW / 2, cy + cellH - 8);
    ctx.restore();
  });

  return rows * cellH;
}

/**
 * Renders either the 16:9 Social Showcase Card (`1600×900`) or the ISO A4 Print Sheet
 * (`1654×2339` at 200 DPI) onto an offscreen high-resolution HTML5 Canvas using the
 * actually compiled `@font-face` and exact vector glyph outlines.
 */
export async function renderCommercialSpecimenCanvas(
  project: FontProject,
  config: CommercialSpecimenConfig,
  options: SpecimenRenderOptions = {},
): Promise<HTMLCanvasElement> {
  const model = buildCommercialSpecimenDataModel(project, config);
  const { widthPx, heightPx } = model.templateSpec;
  const palette = model.palette;
  const glyphsById = buildGlyphLookupMap(project.glyphs);

  if (options.compiledFontFamily && typeof document !== 'undefined' && document.fonts) {
    try {
      await document.fonts.load(`400 64px "${options.compiledFontFamily}"`);
    } catch {
      // Proceed gracefully with available font
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for specimen export');
  }

  // Full background + architectural 0px border frame
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, widthPx, heightPx);
  const frameInset = config.template === 'social_card' ? 32 : 44;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(
    frameInset + 0.5,
    frameInset + 0.5,
    widthPx - frameInset * 2 - 1,
    heightPx - frameInset * 2 - 1,
  );

  const padX = config.template === 'social_card' ? 76 : 96;
  const contentW = widthPx - padX * 2;
  const rightX = widthPx - padX;

  // Header metadata row
  const headerTopY = config.template === 'social_card' ? 88 : 112;
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 13px "JetBrains Mono", "IBM Plex Mono", monospace';
  ctx.fillText('ARABIC TYPE SPECIMEN', padX, headerTopY);

  ctx.fillStyle = palette.ink;
  ctx.font =
    config.template === 'social_card'
      ? '700 36px "Inter", "Segoe UI", sans-serif'
      : '700 44px "Inter", "Segoe UI", sans-serif';
  ctx.fillText(model.fullTitle, padX, headerTopY + 46);

  ctx.fillStyle = palette.muted;
  ctx.font = '500 16px "Cairo", "Inter", sans-serif';
  ctx.fillText(model.foundryLine, padX, headerTopY + 74);

  // Right-aligned technical specs
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.muted;
  ctx.font = '600 14px "JetBrains Mono", "IBM Plex Mono", monospace';
  ctx.fillText(
    `${model.versionLabel}  ·  ${model.upm} UPM  ·  ${model.outlinedCount}/${model.totalGlyphCount} GLYPHS`,
    rightX,
    headerTopY,
  );

  const otTags =
    model.activeFeatures.length > 0
      ? model.activeFeatures.map((f) => f.tag).join('  ·  ')
      : 'init · medi · fina · rlig';
  ctx.fillStyle = palette.accent;
  ctx.font = '600 13px "JetBrains Mono", "IBM Plex Mono", monospace';
  ctx.fillText(`OPENTYPE: ${otTags}`, rightX, headerTopY + 28);

  const dividerY = headerTopY + 94;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, dividerY);
  ctx.lineTo(rightX, dividerY);
  ctx.stroke();

  if (config.template === 'social_card') {
    // ── Social Showcase Card Layout (1600×900) ──
    const heroBoxY = dividerY + 24;
    const heroBoxH = config.showCharacterGrid ? 268 : 370;

    ctx.fillStyle = palette.panel;
    ctx.fillRect(padX, heroBoxY, contentW, heroBoxH);
    ctx.strokeStyle = palette.border;
    ctx.strokeRect(padX + 0.5, heroBoxY + 0.5, contentW - 1, heroBoxH - 1);

    // Subtle baseline guide
    const heroBaselineY = heroBoxY + Math.round(heroBoxH * 0.52);
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.25;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(padX + 24, heroBaselineY);
    ctx.lineTo(rightX - 24, heroBaselineY);
    ctx.stroke();
    ctx.restore();

    drawArabicSpecimenLine(
      ctx,
      project,
      glyphsById,
      model.headlineText,
      86,
      rightX - 36,
      heroBaselineY,
      contentW - 72,
      palette.ink,
      palette.accent,
      options,
    );

    // Vocalized secondary line inside hero box
    drawArabicSpecimenLine(
      ctx,
      project,
      glyphsById,
      model.subheadText,
      30,
      rightX - 36,
      heroBoxY + heroBoxH - 36,
      contentW - 72,
      palette.muted,
      palette.accent,
      options,
    );

    let cursorY = heroBoxY + heroBoxH + 28;

    // Stepped Waterfall Rows
    if (config.showWaterfall) {
      for (const sz of model.waterfallSizes) {
        const rowH = Math.max(44, Math.round(sz * 1.38));
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.fillStyle = palette.subtle;
        ctx.font = '600 13px "JetBrains Mono", monospace';
        ctx.fillText(`${sz}px`, padX, cursorY + Math.round(rowH * 0.68));

        drawArabicSpecimenLine(
          ctx,
          project,
          glyphsById,
          model.waterfallText,
          sz,
          rightX,
          cursorY + Math.round(rowH * 0.72),
          contentW - 76,
          palette.ink,
          palette.accent,
          options,
        );
        cursorY += rowH;
      }
      cursorY += 12;
    }

    // Compact horizontal Character Set strip at bottom
    if (config.showCharacterGrid && model.characterSample.length > 0) {
      const stripH = 104;
      const maxStripY = heightPx - frameInset - stripH - 42;
      const gridY = Math.min(cursorY, maxStripY);
      drawCharacterGrid(
        ctx,
        project,
        glyphsById,
        model.characterSample.slice(0, 16),
        padX,
        gridY,
        contentW,
        16,
        stripH,
        palette,
      );
    }
  } else {
    // ── ISO A4 Print Specimen Sheet Layout (1654×2339, 200 DPI) ──
    let cursorY = dividerY + 34;

    // Technical Metrics Strip (4 architectural columns)
    const metricsPairs = [
      ['ASCENDER', `${project.metrics.ascender}u`],
      ['ARABIC BODY', `${project.metrics.arabicBodyHeight}u`],
      ['DESCENDER', `${project.metrics.descender}u`],
      ['KERNING PAIRS', `${model.kerningCount}`],
    ];
    const colW = contentW / 4;
    metricsPairs.forEach(([label, value], i) => {
      const mx = padX + i * colW;
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.muted;
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText(label, mx, cursorY);
      ctx.fillStyle = palette.ink;
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillText(value, mx, cursorY + 28);
    });
    cursorY += 54;

    // Hero Display Plate
    const heroH = 340;
    ctx.fillStyle = palette.panel;
    ctx.fillRect(padX, cursorY, contentW, heroH);
    ctx.strokeStyle = palette.border;
    ctx.strokeRect(padX + 0.5, cursorY + 0.5, contentW - 1, heroH - 1);

    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.muted;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText('DISPLAY SHOWCASE · VOCALIZED PROOF', padX + 24, cursorY + 32);

    const heroBaseY = cursorY + 176;
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.25;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(padX + 24, heroBaseY);
    ctx.lineTo(rightX - 24, heroBaseY);
    ctx.stroke();
    ctx.restore();

    drawArabicSpecimenLine(
      ctx,
      project,
      glyphsById,
      model.headlineText,
      98,
      rightX - 36,
      heroBaseY,
      contentW - 72,
      palette.ink,
      palette.accent,
      options,
    );

    drawArabicSpecimenLine(
      ctx,
      project,
      glyphsById,
      model.subheadText,
      36,
      rightX - 36,
      cursorY + heroH - 46,
      contentW - 72,
      palette.muted,
      palette.accent,
      options,
    );
    cursorY += heroH + 54;

    // Graduated Waterfall Section
    if (config.showWaterfall) {
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.accent;
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText('GRADUATED WATERFALL SCALE (72PX — 13PX)', padX, cursorY);
      cursorY += 22;

      for (const sz of model.waterfallSizes) {
        const rowH = Math.max(54, Math.round(sz * 1.56));
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, cursorY);
        ctx.lineTo(rightX, cursorY);
        ctx.stroke();

        const baseLine = cursorY + Math.round(rowH * 0.72);
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.fillStyle = palette.muted;
        ctx.font = '600 14px "JetBrains Mono", monospace';
        ctx.fillText(`${sz}px`, padX, baseLine);

        drawArabicSpecimenLine(
          ctx,
          project,
          glyphsById,
          model.waterfallText,
          sz,
          rightX,
          baseLine,
          contentW - 88,
          palette.ink,
          palette.accent,
          options,
        );
        cursorY += rowH;
      }
      cursorY += 56;
    }

    // Character Set Grid Section
    if (config.showCharacterGrid && model.characterSample.length > 0) {
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.accent;
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText(
        `CHARACTER SET (${model.outlinedCount} OUTLINED GLYPHS)`,
        padX,
        cursorY,
      );
      cursorY += 22;

      drawCharacterGrid(
        ctx,
        project,
        glyphsById,
        model.characterSample.slice(0, 36),
        padX,
        cursorY,
        contentW,
        9,
        134,
        palette,
      );
    }
  }

  // Footer Colophon
  const footerY = heightPx - frameInset - 18;
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.subtle;
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `${model.fullTitle}  ·  ${project.metadata.license || 'Commercial Arabic Type Specimen'}`,
    padX,
    footerY,
  );
  ctx.textAlign = 'right';
  ctx.fillText('MAHARIF FONT STUDIO  ·  OFFLINE SPECIMEN', rightX, footerY);

  return canvas;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Failed to encode specimen canvas as ${mimeType}`));
        }
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Exports a crisp high-DPI Social Showcase Card PNG directly through the unified
 * download / Tauri Windows native Save Dialog adapter.
 */
export async function exportCommercialSpecimenPng(
  project: FontProject,
  config: CommercialSpecimenConfig,
  options: SpecimenRenderOptions = {},
): Promise<string> {
  const pngConfig: CommercialSpecimenConfig = {
    ...config,
    template: 'social_card',
  };
  const canvas = await renderCommercialSpecimenCanvas(project, pngConfig, options);
  const blob = await canvasToBlob(canvas, 'image/png');
  const filename = buildSpecimenFilename(project, 'png', 'social-card');
  downloadBlobFile(blob, filename);
  return filename;
}

/**
 * Exports a standalone, print-ready ISO A4 PDF (`210×297mm`, 200 DPI) completely offline
 * and routes directly through the Tauri Windows native Save Dialog adapter.
 */
export async function exportCommercialSpecimenA4Pdf(
  project: FontProject,
  config: CommercialSpecimenConfig,
  options: SpecimenRenderOptions = {},
): Promise<string> {
  const a4Config: CommercialSpecimenConfig = {
    ...config,
    template: 'a4_sheet',
  };
  const canvas = await renderCommercialSpecimenCanvas(project, a4Config, options);
  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.94);
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const pdfBytes = buildSinglePageA4PdfFromJpeg(jpegBytes, canvas.width, canvas.height, {
    title: `${project.metadata.familyName} ${project.metadata.styleName} — A4 Specimen`,
    author: config.foundryOverride || project.metadata.foundry || project.metadata.designer || 'MAHARIF Studio',
    creator: 'MAHARIF Arabic Font Studio',
  });
  const filename = buildSpecimenFilename(project, 'pdf', 'a4-specimen');
  downloadBytesFile(pdfBytes, filename, 'application/pdf');
  return filename;
}
