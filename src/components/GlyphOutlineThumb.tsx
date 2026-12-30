import { memo, useMemo } from 'react';
import type { FontMetrics, GlyphDefinition } from '../domain/types';
import { GlyphVectorPreview } from './preview/primitives';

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
 * a compact thumbnail viewport using the unified `GlyphVectorPreview` primitive.
 */
export const GlyphOutlineThumb = memo(function GlyphOutlineThumb({
  glyph,
  fontMetrics,
  glyphsById,
  className = 'w-full h-full',
  fillColor = '#ECEEF2',
  baselineColor = '#2E3440',
}: GlyphOutlineThumbProps) {
  const source = useMemo(
    () => ({ kind: 'glyph' as const, glyph, glyphsById }),
    [glyph, glyphsById],
  );

  return (
    <GlyphVectorPreview
      source={source}
      framing="metric"
      fontMetrics={fontMetrics}
      className={className}
      fillColor={fillColor}
      baselineColor={baselineColor}
      showBaseline
    />
  );
});
