import { memo } from 'react';
import type { ArabicShapingPreviewResult } from '../../../domain/arabicShapingEngine';
import { fontYToSvgY } from '../../../domain/fontUnits';
import { computeShapedLineViewBox } from '../../../domain/previewViewport';
import type { FontMetrics, GlyphDefinition } from '../../../domain/types';
import { GlyphCompositeLayers } from './GlyphCompositeLayers';

export interface ShapedArabicTokensLayerProps {
  shaped: ArabicShapingPreviewResult;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  fontMetrics: FontMetrics;
  topFontY: number;
  lineStartX?: number;
  inkColor?: string;
  anchoredMarkColor?: string;
  unanchoredMarkColor?: string;
  mutedColor?: string;
  uncoveredColor?: string;
  fallbackFontScale?: number;
  fallbackOpacity?: number;
  showAdvanceBoxes?: boolean;
  ascenderSvgY?: number;
  descenderSvgY?: number;
  showFallbackMarks?: boolean;
  showMarks?: boolean;
  tokenTestIdPrefix?: string;
  onOpenGlyph?: (glyphId: string) => void;
}

/**
 * Canonical SVG `<g>` renderer for shaped Arabic tokens + attached marks.
 * Shared by `PreviewVectorCanvas`, `ProjectSpecimenInspector`, `PreviewSpecimenPanel`,
 * and `SmallSizeProofPanel` so shaping & counter rendering stays 100% identical everywhere.
 */
export const ShapedArabicTokensLayer = memo(function ShapedArabicTokensLayer({
  shaped,
  glyphsById,
  fontMetrics: m,
  topFontY,
  lineStartX = 0,
  inkColor = '#F3F5F8',
  anchoredMarkColor = '#8CC63F',
  unanchoredMarkColor = '#E6C47A',
  mutedColor = '#6D7482',
  uncoveredColor = '#F87171',
  fallbackFontScale = 0.5,
  fallbackOpacity = 0.82,
  showAdvanceBoxes = false,
  ascenderSvgY,
  descenderSvgY,
  showFallbackMarks = false,
  showMarks = true,
  tokenTestIdPrefix,
  onOpenGlyph,
}: ShapedArabicTokensLayerProps) {
  const baselineSvgY = fontYToSvgY(m.baseline, topFontY);
  const resolvedAscY = ascenderSvgY ?? fontYToSvgY(m.ascender, topFontY);
  const resolvedDescY = descenderSvgY ?? fontYToSvgY(m.descender, topFontY);

  return (
    <>
      {shaped.tokens.map((tok) => {
        if (tok.kind === 'whitespace') return null;
        const tokenX = lineStartX + tok.originX;
        const isSpace = tok.glyph?.productionName === 'space';
        const clickable = Boolean(onOpenGlyph && tok.glyph);

        return (
          <g
            key={tok.id}
            data-testid={
              tokenTestIdPrefix ? `${tokenTestIdPrefix}${tok.expectedProductionName}` : undefined
            }
            data-origin-x={tokenTestIdPrefix ? tok.originX : undefined}
            data-kern-to-next={tokenTestIdPrefix ? tok.kernToNext : undefined}
            onClick={
              clickable
                ? () => {
                    if (tok.glyph) onOpenGlyph?.(tok.glyph.id);
                  }
                : undefined
            }
            className={clickable ? 'cursor-pointer' : undefined}
          >
            {showAdvanceBoxes && (
              <g>
                <rect
                  x={tokenX}
                  y={resolvedAscY}
                  width={tok.advanceWidth}
                  height={Math.max(40, resolvedDescY - resolvedAscY)}
                  fill={
                    tok.hasArtwork || isSpace
                      ? 'rgba(255, 255, 255, 0.015)'
                      : 'rgba(255, 255, 255, 0.02)'
                  }
                  stroke={
                    tok.kind === 'uncovered'
                      ? 'rgba(239, 68, 68, 0.65)'
                      : tok.hasArtwork || isSpace
                        ? 'rgba(255, 255, 255, 0.13)'
                        : 'rgba(255, 255, 255, 0.08)'
                  }
                  strokeDasharray={tok.hasArtwork || isSpace ? undefined : '14 10'}
                  strokeWidth={2}
                />
                <text
                  x={tokenX + tok.advanceWidth / 2}
                  y={resolvedDescY + 48}
                  textAnchor="middle"
                  fill={tok.hasArtwork ? '#9FA7B5' : '#6D7482'}
                  fontSize={32}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {tok.expectedProductionName}
                </text>
              </g>
            )}

            {tok.hasArtwork && tok.glyph ? (
              <GlyphCompositeLayers
                glyph={tok.glyph}
                glyphsById={glyphsById}
                originX={tokenX}
                topFontY={topFontY}
                fill={inkColor}
              />
            ) : !isSpace ? (
              <text
                x={tokenX + tok.advanceWidth / 2}
                y={baselineSvgY}
                textAnchor="middle"
                fill={tok.kind === 'uncovered' ? uncoveredColor : mutedColor}
                fillOpacity={fallbackOpacity}
                fontSize={m.unitsPerEm * fallbackFontScale}
                fontFamily="Noto Naskh Arabic, serif"
              >
                {tok.glyph?.referenceDisplay ?? tok.sourceText}
              </text>
            ) : null}

            {showMarks &&
              tok.attachedMarks.map((mark, markIdx) => {
                const fallbackY = mark.glyph?.productionName.includes('kasra')
                  ? m.bottomMarkZoneTop
                  : m.topMarkZoneBottom + markIdx * 90;

                if (mark.hasArtwork && mark.glyph) {
                  const dx = mark.attachmentPreview
                    ? mark.attachmentPreview.deltaX
                    : Math.round(tok.advanceWidth / 2);
                  const dy = mark.attachmentPreview ? mark.attachmentPreview.deltaY : fallbackY;
                  const markFill = mark.anchored ? anchoredMarkColor : unanchoredMarkColor;

                  return (
                    <GlyphCompositeLayers
                      key={`${tok.id}_m_${markIdx}`}
                      glyph={mark.glyph}
                      glyphsById={glyphsById}
                      originX={tokenX + dx}
                      originY={dy}
                      topFontY={topFontY}
                      fill={markFill}
                    />
                  );
                }

                if (!showFallbackMarks) return null;

                const markScreenX = mark.attachmentPreview
                  ? tokenX + mark.attachmentPreview.baseAnchor.x
                  : tokenX + tok.advanceWidth / 2;
                const markScreenY = fontYToSvgY(
                  mark.attachmentPreview ? mark.attachmentPreview.baseAnchor.y : fallbackY,
                  topFontY,
                );

                return (
                  <text
                    key={`${tok.id}_m_${markIdx}`}
                    x={markScreenX}
                    y={markScreenY}
                    textAnchor="middle"
                    fill={mark.anchored ? anchoredMarkColor : '#8E95A2'}
                    fillOpacity={0.8}
                    fontSize={m.unitsPerEm * 0.36}
                    fontFamily="Noto Naskh Arabic, serif"
                  >
                    {mark.char}
                  </text>
                );
              })}
          </g>
        );
      })}
    </>
  );
});

export interface ShapedArabicPreviewLineProps {
  shaped: ArabicShapingPreviewResult;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  fontMetrics: FontMetrics;
  fontSizePx: number;
  inkColor?: string;
  markColor?: string;
  unanchoredMarkColor?: string;
  mutedColor?: string;
  ariaLabel?: string;
  minPixelWidth?: number;
  minPixelHeight?: number;
  wrapperClassName?: string;
}

/**
 * Self-contained RTL scrollable shaped Arabic vector line rendered at a target CSS font size.
 * Used across Specimen waterfalls, Real-World context cards, Joining Matrix rows, and Small-Size proof.
 */
export const ShapedArabicPreviewLine = memo(function ShapedArabicPreviewLine({
  shaped,
  glyphsById,
  fontMetrics,
  fontSizePx,
  inkColor = '#F2F5FA',
  markColor = '#8CC63F',
  unanchoredMarkColor,
  mutedColor = '#9BA2B0',
  ariaLabel,
  minPixelWidth = 120,
  minPixelHeight = 22,
  wrapperClassName = 'flex-1 min-w-0 overflow-x-auto text-right',
}: ShapedArabicPreviewLineProps) {
  const vb = computeShapedLineViewBox(shaped.totalAdvanceWidth, fontMetrics, fontSizePx, {
    minPixelWidth,
    minPixelHeight,
  });

  return (
    <div dir="rtl" className={wrapperClassName}>
      <svg
        direction="ltr"
        width={vb.pixelWidth}
        height={vb.pixelHeight}
        viewBox={vb.viewBox}
        className="inline-block align-top"
        role={ariaLabel ? 'img' : undefined}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : true}
      >
        <ShapedArabicTokensLayer
          shaped={shaped}
          glyphsById={glyphsById}
          fontMetrics={fontMetrics}
          topFontY={vb.topFontY}
          inkColor={inkColor}
          anchoredMarkColor={markColor}
          unanchoredMarkColor={unanchoredMarkColor ?? inkColor}
          mutedColor={mutedColor}
          uncoveredColor={mutedColor}
          fallbackFontScale={0.5}
          fallbackOpacity={0.82}
          showFallbackMarks={false}
        />
      </svg>
    </div>
  );
});
