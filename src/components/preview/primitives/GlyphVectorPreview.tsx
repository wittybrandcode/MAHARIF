import { memo, useMemo, type ReactNode } from 'react';
import {
  computeCompositeBounds,
  computePathDataBounds,
  glyphHasComponents,
  glyphHasOwnArtwork,
  resolveGlyphComposite,
} from '../../../domain/componentResolver';
import type { ResolvedGlyphRenderLayer } from '../../../domain/previewPathResolver';
import {
  computeMetricGlyphViewBox,
  computeProofBoxYUpViewBox,
  computeTightYUpViewBox,
} from '../../../domain/previewViewport';
import type { BoundingBox, FontMetrics, GlyphDefinition } from '../../../domain/types';
import { getTransformedGlyphBounds } from '../../../domain/workspaceEngine';
import {
  GlyphCompositeLayers,
  PreResolvedLayers,
  ResolvedPathsLayer,
} from './GlyphCompositeLayers';

export type GlyphPreviewSource =
  | {
      kind: 'glyph';
      glyph: GlyphDefinition;
      glyphsById?: ReadonlyMap<string, GlyphDefinition>;
    }
  | {
      kind: 'paths';
      paths: readonly string[];
      fillRule?: 'nonzero' | 'evenodd';
      bounds?: BoundingBox | null;
      advanceWidth?: number;
    }
  | {
      kind: 'layers';
      layers: readonly ResolvedGlyphRenderLayer[];
      bounds?: BoundingBox | null;
      advanceWidth?: number;
    };

export interface GlyphVectorPreviewProps {
  source: GlyphPreviewSource;
  /**
   * Framing mode:
   * - `metric`: Uses `fontMetrics` vertical bounds + dashed baseline (thumbnails, import grids).
   * - `tight`: Auto-fits vector bounding box with configurable padding (templates, micro badges).
   * - `proof`: Baseline-anchored Y-up proof box (Kashida / Mark / QA cards).
   */
  framing: 'metric' | 'tight' | 'proof';
  fontMetrics?: FontMetrics;
  baseline?: number;
  unitsPerEm?: number;
  totalAdvance?: number;
  showBaseline?: boolean;
  baselineColor?: string;
  baselineOpacity?: number;
  fillColor?: string;
  className?: string;
  ariaLabel?: string;
  dataTestId?: string;
  /** Tight-framing options */
  padRatio?: number;
  minPad?: number;
  uniformPad?: boolean;
  minWidth?: number;
  minHeight?: number;
  /** Proof-framing options */
  proofPadX?: number;
  proofPadY?: number;
  proofMinBelowBaseline?: number;
  proofMinAboveBaseline?: number;
  proofIncludeOriginZero?: boolean;
  /** Metric-framing options */
  metricMinPadXRatio?: number;
  /** Optional SVG elements rendered behind/above the vector layers in the active coordinate space */
  beforeLayers?: (ctx: { minX: number; width: number; height: number }) => ReactNode;
  afterLayers?: (ctx: { minX: number; width: number; height: number }) => ReactNode;
  /** Rendered when the source has no drawable geometry */
  emptyFallback?: ReactNode;
}

/**
 * Unified single-glyph / vector proof `<svg>` component for thumbnails, template packs,
 * project badges, import tables, and shaping QA cards.
 */
export const GlyphVectorPreview = memo(function GlyphVectorPreview({
  source,
  framing,
  fontMetrics,
  baseline,
  unitsPerEm,
  totalAdvance,
  showBaseline = framing !== 'tight',
  baselineColor = '#2E3440',
  baselineOpacity,
  fillColor = '#ECEEF2',
  className = 'w-full h-full',
  ariaLabel,
  dataTestId,
  padRatio,
  minPad,
  uniformPad,
  minWidth,
  minHeight,
  proofPadX,
  proofPadY,
  proofMinBelowBaseline,
  proofMinAboveBaseline,
  proofIncludeOriginZero,
  metricMinPadXRatio,
  beforeLayers,
  afterLayers,
  emptyFallback = null,
}: GlyphVectorPreviewProps) {
  const hasDrawable = useMemo(() => {
    if (source.kind === 'glyph') {
      const hasOwn = glyphHasOwnArtwork(source.glyph);
      if (hasOwn) return true;
      if (glyphHasComponents(source.glyph) && source.glyphsById) {
        return resolveGlyphComposite(source.glyph, source.glyphsById).layers.some(
          (l) => !l.cycleBlocked && l.visible && l.pathData.length > 0,
        );
      }
      return false;
    }
    if (source.kind === 'paths') {
      return source.paths.length > 0;
    }
    return source.layers.some((l) => Boolean(l.d));
  }, [source]);

  const resolvedBounds = useMemo<BoundingBox | null>(() => {
    if (!hasDrawable) return null;
    if (source.kind === 'glyph') {
      return (
        getTransformedGlyphBounds(source.glyph, source.glyphsById) ??
        source.glyph.asset?.boundsInFontUnits ??
        (source.glyphsById ? computeCompositeBounds(source.glyph, source.glyphsById) : null)
      );
    }
    if (source.kind === 'paths') {
      return source.bounds ?? computePathDataBounds(source.paths);
    }
    if (source.bounds !== undefined) {
      return source.bounds;
    }
    const allDs = source.layers.map((l) => l.d).filter(Boolean);
    return allDs.length > 0 ? computePathDataBounds(allDs) : null;
  }, [hasDrawable, source]);

  if (!hasDrawable) {
    return <>{emptyFallback}</>;
  }

  const effectiveBaseline = baseline ?? fontMetrics?.baseline ?? 0;
  const effectiveUpm = unitsPerEm ?? fontMetrics?.unitsPerEm ?? 1000;
  const advanceWidth =
    source.kind === 'glyph'
      ? source.glyph.metrics.advanceWidth
      : (source.advanceWidth ?? totalAdvance ?? effectiveUpm * 0.5);

  if (framing === 'metric' && fontMetrics && resolvedBounds) {
    const vb = computeMetricGlyphViewBox(resolvedBounds, fontMetrics, advanceWidth, {
      minPadXRatio: metricMinPadXRatio,
    });

    return (
      <svg
        data-testid={dataTestId}
        viewBox={vb.viewBox}
        className={className}
        preserveAspectRatio="xMidYMid meet"
        role={ariaLabel ? 'img' : undefined}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : true}
      >
        {showBaseline && (
          <line
            x1={vb.minX}
            y1={vb.baselineSvgY}
            x2={vb.minX + vb.width}
            y2={vb.baselineSvgY}
            stroke={baselineColor}
            strokeOpacity={baselineOpacity}
            strokeWidth={Math.max(4, fontMetrics.unitsPerEm * 0.008)}
            strokeDasharray={`${fontMetrics.unitsPerEm * 0.025} ${fontMetrics.unitsPerEm * 0.025}`}
          />
        )}
        {beforeLayers?.({ minX: vb.minX, width: vb.width, height: vb.height })}
        {source.kind === 'glyph' ? (
          <GlyphCompositeLayers
            glyph={source.glyph}
            glyphsById={source.glyphsById}
            topFontY={vb.topFontY}
            fill={fillColor}
          />
        ) : source.kind === 'paths' ? (
          <ResolvedPathsLayer
            paths={source.paths}
            fillRule={source.fillRule}
            transform={`translate(0, ${vb.topFontY}) scale(1, -1)`}
            fill={fillColor}
          />
        ) : (
          <PreResolvedLayers
            layers={source.layers}
            transform={`translate(0, ${vb.topFontY}) scale(1, -1)`}
            fill={fillColor}
          />
        )}
        {afterLayers?.({ minX: vb.minX, width: vb.width, height: vb.height })}
      </svg>
    );
  }

  const vb =
    framing === 'proof'
      ? computeProofBoxYUpViewBox(resolvedBounds, {
          baseline: effectiveBaseline,
          totalAdvance: totalAdvance ?? advanceWidth,
          unitsPerEm: effectiveUpm,
          padX: proofPadX,
          padY: proofPadY,
          minBelowBaseline: proofMinBelowBaseline,
          minAboveBaseline: proofMinAboveBaseline,
          minWidth,
          minHeight,
          includeOriginZero: proofIncludeOriginZero,
        })
      : computeTightYUpViewBox(resolvedBounds, {
          padRatio,
          minPad,
          uniformPad,
          minWidth,
          minHeight,
        });

  return (
    <svg
      data-testid={dataTestId}
      viewBox={vb.viewBox}
      className={className}
      preserveAspectRatio="xMidYMid meet"
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      <g transform="scale(1,-1)">
        {beforeLayers?.({ minX: vb.minX, width: vb.width, height: vb.height })}
        {showBaseline && (
          <line
            x1={vb.minX}
            y1={effectiveBaseline}
            x2={vb.minX + vb.width}
            y2={effectiveBaseline}
            stroke={baselineColor}
            strokeOpacity={baselineOpacity ?? 0.16}
            strokeWidth={Math.max(4, vb.height * 0.008)}
            strokeDasharray="18 14"
          />
        )}
        {source.kind === 'glyph' ? (
          <GlyphCompositeLayers
            glyph={source.glyph}
            glyphsById={source.glyphsById}
            fill={fillColor}
          />
        ) : source.kind === 'paths' ? (
          <ResolvedPathsLayer
            paths={source.paths}
            fillRule={source.fillRule}
            fill={fillColor}
          />
        ) : (
          <PreResolvedLayers layers={source.layers} fill={fillColor} />
        )}
        {afterLayers?.({ minX: vb.minX, width: vb.width, height: vb.height })}
      </g>
    </svg>
  );
});
