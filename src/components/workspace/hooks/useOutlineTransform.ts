import { useMemo } from 'react';
import {
  buildGlyphLookupMap,
  glyphHasComponents,
} from '../../../domain/componentResolver';
import {
  calculateAdvanceWidth,
  calculateRightSideBearing,
} from '../../../domain/fontUnits';
import {
  analyzeGlyphWinding,
  autoFixGlyphWinding,
  reverseAllContours,
  type GlyphWindingReport,
} from '../../../domain/pathGeometry';
import type { FontProject, GlyphDefinition } from '../../../domain/types';
import {
  computeOutlineAlignmentMetrics,
  getTransformedGlyphBounds,
  type OutlineAlignmentCommand,
  type WorkspaceSnapshot,
} from '../../../domain/workspaceEngine';

interface UseOutlineTransformParams {
  project: FontProject;
  glyph: GlyphDefinition | null;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onUpdateGlyph: (
    glyphId: string,
    patch: Partial<GlyphDefinition>,
    immediate?: boolean,
  ) => void;
}

export function useOutlineTransform({
  project,
  glyph,
  recordHistoryPoint,
  onUpdateGlyph,
}: UseOutlineTransformParams) {
  const m = project.metrics;
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );
  const transformedBounds = glyph ? getTransformedGlyphBounds(glyph, glyphsById) : null;

  const windingReport = useMemo<GlyphWindingReport | null>(() => {
    if (!glyph?.asset || glyph.asset.normalizedPathData.length === 0) return null;
    return analyzeGlyphWinding(glyph.asset.normalizedPathData);
  }, [glyph]);

  const handleMetricInputChange = (
    field: 'advanceWidth' | 'leftSideBearing' | 'rightSideBearing',
    raw: string,
  ) => {
    if (!glyph) return;
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    recordHistoryPoint();
    const rounded = field === 'advanceWidth' ? Math.max(0, Math.round(val)) : Math.round(val);
    const nextMetrics = { ...glyph.metrics };
    let nextComponentsPatch: Partial<GlyphDefinition> | undefined;

    if (field === 'advanceWidth') {
      nextMetrics.advanceWidth = rounded;
      if (transformedBounds) {
        nextMetrics.rightSideBearing = Math.round(rounded - transformedBounds.maxX);
      }
    } else if (field === 'leftSideBearing') {
      nextMetrics.leftSideBearing = rounded;
      if (glyph.asset && transformedBounds) {
        const deltaX = rounded - transformedBounds.minX;
        nextMetrics.offsetX = Number((glyph.metrics.offsetX + deltaX).toFixed(2));
        nextMetrics.rightSideBearing = calculateRightSideBearing(
          nextMetrics.advanceWidth,
          rounded,
          transformedBounds.width,
        );
      } else if (glyphHasComponents(glyph) && transformedBounds) {
        const deltaX = rounded - transformedBounds.minX;
        nextComponentsPatch = {
          components: (glyph.components ?? []).map((comp) => ({
            ...comp,
            offsetX: Number((comp.offsetX + deltaX).toFixed(2)),
          })),
        };
        nextMetrics.rightSideBearing = calculateRightSideBearing(
          nextMetrics.advanceWidth,
          rounded,
          transformedBounds.width,
        );
      }
    } else if (field === 'rightSideBearing') {
      nextMetrics.rightSideBearing = rounded;
      if (transformedBounds) {
        nextMetrics.advanceWidth = calculateAdvanceWidth(
          nextMetrics.leftSideBearing,
          transformedBounds.width,
          rounded,
        );
      }
    }

    onUpdateGlyph(glyph.id, { metrics: nextMetrics, ...nextComponentsPatch });
  };

  const handleTransformInputChange = (
    field: 'offsetX' | 'offsetY' | 'scaleX' | 'scaleY',
    raw: string,
  ) => {
    if (!glyph) return;
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    recordHistoryPoint();

    const nextMetrics = { ...glyph.metrics };
    if (field === 'scaleX' || field === 'scaleY') {
      const clampedScale = Math.max(0.05, Math.min(20, Number(val.toFixed(4))));
      if (glyph.metrics.lockAspectRatio) {
        nextMetrics.scaleX = clampedScale;
        nextMetrics.scaleY = clampedScale;
      } else {
        nextMetrics[field] = clampedScale;
      }
    } else {
      nextMetrics[field] = Number(val.toFixed(2));
    }

    if (glyph.asset) {
      const rawB = glyph.asset.boundsInFontUnits;
      const newMinX = rawB.minX * nextMetrics.scaleX + nextMetrics.offsetX;
      const newW = rawB.width * nextMetrics.scaleX;
      nextMetrics.leftSideBearing = Math.round(newMinX);
      nextMetrics.rightSideBearing = calculateRightSideBearing(
        nextMetrics.advanceWidth,
        nextMetrics.leftSideBearing,
        newW,
      );
    }

    onUpdateGlyph(glyph.id, { metrics: nextMetrics });
  };

  const handleSnapOutlineToBaselineAndLsb = () => {
    if (!glyph || !glyph.asset || !transformedBounds) return;
    recordHistoryPoint();
    const raw = glyph.asset.boundsInFontUnits;
    const targetLsb = m.defaultSideBearing;
    const nextOffsetX = Number((targetLsb - raw.minX * glyph.metrics.scaleX).toFixed(2));
    const nextOffsetY = Number((m.baseline - raw.minY * glyph.metrics.scaleY).toFixed(2));
    const rsb = calculateRightSideBearing(
      glyph.metrics.advanceWidth,
      targetLsb,
      transformedBounds.width,
    );
    onUpdateGlyph(glyph.id, {
      metrics: {
        ...glyph.metrics,
        offsetX: nextOffsetX,
        offsetY: nextOffsetY,
        leftSideBearing: targetLsb,
        rightSideBearing: rsb,
      },
    });
  };

  const handleAlignOutline = (command: OutlineAlignmentCommand) => {
    if (!glyph) return;
    const nextMetrics = computeOutlineAlignmentMetrics({
      command,
      glyph,
      fontMetrics: m,
    });
    if (!nextMetrics) return;
    recordHistoryPoint();
    onUpdateGlyph(glyph.id, { metrics: nextMetrics });
  };

  const handleResetTransform = () => {
    if (!glyph || !glyph.asset) return;
    recordHistoryPoint();
    const raw = glyph.asset.boundsInFontUnits;
    onUpdateGlyph(glyph.id, {
      metrics: {
        ...glyph.metrics,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        leftSideBearing: Math.round(raw.minX),
        rightSideBearing: calculateRightSideBearing(
          glyph.metrics.advanceWidth,
          Math.round(raw.minX),
          raw.width,
        ),
      },
    });
  };

  const handleReverseContour = () => {
    if (!glyph?.asset || glyph.asset.normalizedPathData.length === 0) return;
    recordHistoryPoint();
    const reversed = reverseAllContours(glyph.asset.normalizedPathData);
    onUpdateGlyph(
      glyph.id,
      {
        asset: {
          ...glyph.asset,
          normalizedPathData: reversed,
        },
      },
      true,
    );
  };

  const handleAutoFixWinding = () => {
    if (!glyph?.asset || glyph.asset.normalizedPathData.length === 0) return;
    const { fixedPathData, changedCount } = autoFixGlyphWinding(glyph.asset.normalizedPathData);
    if (changedCount === 0) return;
    recordHistoryPoint();
    onUpdateGlyph(
      glyph.id,
      {
        asset: {
          ...glyph.asset,
          normalizedPathData: fixedPathData,
        },
      },
      true,
    );
  };

  return {
    transformedBounds,
    windingReport,
    handleMetricInputChange,
    handleTransformInputChange,
    handleSnapOutlineToBaselineAndLsb,
    handleAlignOutline,
    handleResetTransform,
    handleReverseContour,
    handleAutoFixWinding,
  };
}
