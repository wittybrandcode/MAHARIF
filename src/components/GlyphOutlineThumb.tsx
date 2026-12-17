import { memo, useMemo } from 'react';
import {
  glyphHasComponents,
  glyphHasOwnArtwork,
  resolveGlyphComposite,
} from '../domain/componentResolver';
import { fontYToSvgY } from '../domain/fontUnits';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../domain/previewPathResolver';
import type { FontMetrics, GlyphDefinition } from '../domain/types';
import { getTransformedGlyphBounds } from '../domain/workspaceEngine';

interface GlyphOutlineThumbProps {
  glyph: GlyphDefinition;
  fontMetrics: FontMetrics;
  glyphsById?: ReadonlyMap<string, GlyphDefinition>;
  className?: string;
  fillColor?: string;
  baselineColor?: string;
}

/**
 * Renders an imported or component-linked glyph's font-unit vector outline cleanly inside
 * a compact thumbnail viewport using the canonical Y-up -> Y-down transform.
 */
export const GlyphOutlineThumb = memo(function GlyphOutlineThumb({
  glyph,
  fontMetrics,
  glyphsById,
  className = 'w-full h-full',
  fillColor = '#ECEEF2',
  baselineColor = '#2E3440',
}: GlyphOutlineThumbProps) {
  const hasOwn = glyphHasOwnArtwork(glyph);
  const hasComponents = glyphHasComponents(glyph);

  const compositeLayers = useMemo(() => {
    if (!hasComponents || !glyphsById) return [];
    return resolveGlyphComposite(glyph, glyphsById)
      .layers.filter((layer) => !layer.cycleBlocked && layer.pathData.length > 0)
      .map((layer) => ({
        componentId: layer.componentId,
        bounds: layer.bounds,
        resolved: resolvePreviewDisplayPaths(layer.pathData, layer.fillRule),
      }));
  }, [glyph, glyphsById, hasComponents]);

  const ownDisplay = useMemo(
    () => (hasOwn ? resolvePreviewDisplayPathsForGlyph(glyph) : null),
    [glyph, hasOwn],
  );

  const bounds = useMemo(
    () =>
      getTransformedGlyphBounds(glyph, glyphsById) ??
      glyph.asset?.boundsInFontUnits ??
      compositeLayers[0]?.bounds ??
      null,
    [compositeLayers, glyph, glyphsById],
  );

  if ((!hasOwn && compositeLayers.length === 0) || !bounds) {
    return null;
  }

  const m = fontMetrics;
  const topFontY = Math.max(m.ascender, m.topMarkZoneTop, bounds.maxY) + m.unitsPerEm * 0.14;
  const bottomFontY =
    Math.min(m.descender, m.bottomMarkZoneBottom, bounds.minY) - m.unitsPerEm * 0.12;
  const viewHeight = Math.max(100, topFontY - bottomFontY);

  const contentMinX = Math.min(0, bounds.minX);
  const contentMaxX = Math.max(glyph.metrics.advanceWidth, bounds.maxX, m.unitsPerEm * 0.45);
  const padX = Math.max(m.unitsPerEm * 0.18, (contentMaxX - contentMinX) * 0.18);
  const viewMinX = contentMinX - padX;
  const viewWidth = Math.max(100, contentMaxX - contentMinX + padX * 2);

  const baselineSvgY = fontYToSvgY(m.baseline, topFontY);

  return (
    <svg
      viewBox={`${viewMinX} 0 ${viewWidth} ${viewHeight}`}
      className={className}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {/* Subtle baseline reference */}
      <line
        x1={viewMinX}
        y1={baselineSvgY}
        x2={viewMinX + viewWidth}
        y2={baselineSvgY}
        stroke={baselineColor}
        strokeWidth={Math.max(4, m.unitsPerEm * 0.008)}
        strokeDasharray={`${m.unitsPerEm * 0.025} ${m.unitsPerEm * 0.025}`}
      />

      {/* Own SVG outline transformed from SVG coords to SVG Y-down */}
      {ownDisplay?.d && (
        <g
          transform={`translate(${glyph.metrics.offsetX}, ${topFontY - glyph.metrics.offsetY}) scale(${glyph.metrics.scaleX}, ${-glyph.metrics.scaleY})`}
        >
          <path
            d={ownDisplay.d}
            fill={fillColor}
            fillRule={ownDisplay.fillRule}
          />
        </g>
      )}

      {/* Linked component layers already resolved in Y-up font units */}
      {compositeLayers.length > 0 && (
        <g transform={`translate(0, ${topFontY}) scale(1, -1)`}>
          {compositeLayers.map((layer) => {
            if (!layer.resolved.d) return null;
            return (
              <path
                key={layer.componentId}
                d={layer.resolved.d}
                fill={fillColor}
                fillRule={layer.resolved.fillRule}
              />
            );
          })}
        </g>
      )}
    </svg>
  );
});
