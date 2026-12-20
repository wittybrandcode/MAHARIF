import { memo, useMemo } from 'react';
import { resolveArtboardSvgDisplayPath } from '../../../domain/bridge/bridgeMath';
import {
  glyphHasComponents,
  glyphHasOwnArtwork,
  resolveGlyphComposite,
} from '../../../domain/componentResolver';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
  type ResolvedGlyphRenderLayer,
} from '../../../domain/previewPathResolver';
import type { GlyphDefinition } from '../../../domain/types';

export interface VectorPaintProps {
  fill?: string;
  fillOpacity?: number;
  stroke?: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  strokeDasharray?: string;
  strokeLinejoin?: 'miter' | 'round' | 'bevel';
  pointerEvents?: React.SVGAttributes<SVGElement>['pointerEvents'];
  className?: string;
}

export interface GlyphCompositeLayersProps extends VectorPaintProps {
  glyph: GlyphDefinition;
  glyphsById?: ReadonlyMap<string, GlyphDefinition>;
  /** Horizontal offset in font units (default 0). */
  originX?: number;
  /** Vertical offset in Y-up font units (default 0). */
  originY?: number;
  /**
   * Top font Y used for Y-up -> SVG Y-down conversion (`translate(x, topFontY - y) scale(sx, -sy)`).
   * When omitted, renders in Y-up font space (suitable inside a parent `scale(1,-1)` group).
   */
  topFontY?: number;
  /** Optional override for own outline visibility (default true). */
  includeOwnOutline?: boolean;
  /** Optional override for composite layers visibility (default true). */
  includeComponents?: boolean;
}

/**
 * Canonical SVG layer renderer for a `GlyphDefinition` (own outline + visible composite layers).
 * Guarantees every glyph contour group renders as one compound `<path>` with resolved winding
 * and `fillRule` so inner counters remain hollow across every screen in the studio.
 */
export const GlyphCompositeLayers = memo(function GlyphCompositeLayers({
  glyph,
  glyphsById,
  originX = 0,
  originY = 0,
  topFontY,
  includeOwnOutline = true,
  includeComponents = true,
  fill = '#F3F5F8',
  fillOpacity,
  stroke,
  strokeWidth,
  strokeOpacity,
  strokeDasharray,
  strokeLinejoin,
  pointerEvents,
  className,
}: GlyphCompositeLayersProps) {
  const hasOwn = includeOwnOutline && glyphHasOwnArtwork(glyph);
  const hasComponents = includeComponents && glyphHasComponents(glyph) && Boolean(glyphsById);

  const ownDisplay = useMemo(
    () => (hasOwn ? resolvePreviewDisplayPathsForGlyph(glyph) : null),
    [glyph, hasOwn],
  );

  const componentLayers = useMemo(() => {
    if (!hasComponents || !glyphsById) return [];
    return resolveGlyphComposite(glyph, glyphsById)
      .layers.filter((layer) => !layer.cycleBlocked && layer.visible && layer.pathData.length > 0)
      .map((layer) => ({
        componentId: layer.componentId,
        resolved: resolvePreviewDisplayPaths(layer.pathData, layer.fillRule),
      }))
      .filter((item) => Boolean(item.resolved.d));
  }, [glyph, glyphsById, hasComponents]);

  if (!ownDisplay?.d && componentLayers.length === 0) {
    return null;
  }

  const isSvgYDown = typeof topFontY === 'number';
  const ownTransform = isSvgYDown
    ? `translate(${originX + glyph.metrics.offsetX}, ${topFontY - (originY + glyph.metrics.offsetY)}) scale(${glyph.metrics.scaleX}, ${-glyph.metrics.scaleY})`
    : `translate(${originX + glyph.metrics.offsetX}, ${originY + glyph.metrics.offsetY}) scale(${glyph.metrics.scaleX}, ${glyph.metrics.scaleY})`;

  const compTransform = isSvgYDown
    ? `translate(${originX}, ${topFontY - originY}) scale(1, -1)`
    : originX !== 0 || originY !== 0
      ? `translate(${originX}, ${originY})`
      : undefined;

  return (
    <g pointerEvents={pointerEvents} className={className}>
      {ownDisplay?.d && (
        <g transform={ownTransform}>
          <path
            d={ownDisplay.d}
            fill={fill}
            fillOpacity={fillOpacity}
            fillRule={ownDisplay.fillRule}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeOpacity={strokeOpacity}
            strokeDasharray={strokeDasharray}
            strokeLinejoin={strokeLinejoin}
          />
        </g>
      )}
      {componentLayers.length > 0 && (
        <g transform={compTransform}>
          {componentLayers.map((layer) => (
            <path
              key={layer.componentId}
              d={layer.resolved.d}
              fill={fill}
              fillOpacity={fillOpacity}
              fillRule={layer.resolved.fillRule}
              stroke={stroke}
              strokeWidth={strokeWidth}
              strokeOpacity={strokeOpacity}
              strokeDasharray={strokeDasharray}
              strokeLinejoin={strokeLinejoin}
            />
          ))}
        </g>
      )}
    </g>
  );
});

export interface ResolvedPathsLayerProps extends VectorPaintProps {
  paths: readonly string[];
  fillRule?: 'nonzero' | 'evenodd';
  transform?: string;
  /**
   * When provided, resolves Y-up font paths into Y-down Illustrator artboard coordinates
   * (`baselineFromTop`) using `resolveArtboardSvgDisplayPath`.
   */
  artboardBaselineFromTop?: number;
}

/**
 * Canonical compound `<path>` renderer for raw normalized path arrays (font Y-up or Bridge artboard Y-down).
 */
export const ResolvedPathsLayer = memo(function ResolvedPathsLayer({
  paths,
  fillRule = 'nonzero',
  transform,
  artboardBaselineFromTop,
  fill = '#ECEEF2',
  fillOpacity,
  stroke,
  strokeWidth,
  strokeOpacity,
  strokeDasharray,
  strokeLinejoin,
  pointerEvents,
  className,
}: ResolvedPathsLayerProps) {
  const resolved = useMemo(() => {
    if (paths.length === 0) return { d: '', fillRule };
    if (typeof artboardBaselineFromTop === 'number') {
      return resolveArtboardSvgDisplayPath(paths, artboardBaselineFromTop, fillRule);
    }
    return resolvePreviewDisplayPaths(paths, fillRule);
  }, [artboardBaselineFromTop, fillRule, paths]);

  if (!resolved.d) return null;

  const pathEl = (
    <path
      d={resolved.d}
      fill={fill}
      fillOpacity={fillOpacity}
      fillRule={resolved.fillRule}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeOpacity={strokeOpacity}
      strokeDasharray={strokeDasharray}
      strokeLinejoin={strokeLinejoin}
      pointerEvents={pointerEvents}
      className={className}
    />
  );

  return transform ? <g transform={transform}>{pathEl}</g> : pathEl;
});

export interface PreResolvedLayersProps extends VectorPaintProps {
  layers: readonly ResolvedGlyphRenderLayer[];
  transform?: string;
  keyPrefix?: string;
}

/**
 * Renders pre-resolved per-glyph compound `ResolvedGlyphRenderLayer[]` (e.g., from Shaping QA audits).
 */
export const PreResolvedLayers = memo(function PreResolvedLayers({
  layers,
  transform,
  keyPrefix = 'rl',
  fill = '#EEF2F8',
  fillOpacity,
  stroke,
  strokeWidth,
  strokeOpacity,
  strokeDasharray,
  strokeLinejoin,
  pointerEvents,
  className,
}: PreResolvedLayersProps) {
  if (layers.length === 0) return null;

  const content = layers.map((layer, idx) =>
    layer.d ? (
      <path
        key={`${keyPrefix}_${idx}`}
        d={layer.d}
        fill={fill}
        fillOpacity={fillOpacity}
        fillRule={layer.fillRule}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeOpacity={strokeOpacity}
        strokeDasharray={strokeDasharray}
        strokeLinejoin={strokeLinejoin}
        pointerEvents={pointerEvents}
        className={className}
      />
    ) : null,
  );

  return transform ? <g transform={transform}>{content}</g> : <>{content}</>;
});
