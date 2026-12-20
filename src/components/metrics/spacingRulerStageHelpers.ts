import type { MetricSnapModifier } from '../../domain/metricsRulerEngine';
import type { PreviewMarkPresetId } from '../../domain/spacingRulerEngine';
import type { FontMetrics } from '../../domain/types';

export type StageZoomMode = 'fit' | '100' | '150';

export const TOP_RULER_H = 24;
export const LEFT_RULER_W = 48;
export const STAGE_HEIGHT_PX = 288;

export interface SpacingViewport {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  plotW: number;
  plotH: number;
  scale: number;
  originPxX: number;
  baselinePxY: number;
}

export const PREVIEW_MARK_BUTTONS: readonly {
  id: PreviewMarkPresetId;
  sample: string;
  labelEn: string;
  labelAr: string;
}[] = [
  { id: 'fatha', sample: 'بَ', labelEn: 'Fatha', labelAr: 'فتحة' },
  { id: 'kasra', sample: 'بِ', labelEn: 'Kasra', labelAr: 'كسرة' },
  { id: 'damma', sample: 'بُ', labelEn: 'Damma', labelAr: 'ضمة' },
  { id: 'shadda', sample: 'بّ', labelEn: 'Shadda', labelAr: 'شدة' },
];

export function getModifierFromEvent(e: { shiftKey?: boolean; altKey?: boolean }): MetricSnapModifier {
  if (e.altKey) return 'fine';
  if (e.shiftKey) return 'coarse';
  return 'default';
}

export function computeSpacingViewport(params: {
  stageWidth: number;
  metrics: FontMetrics;
  zoomMode: StageZoomMode;
  activeAdvanceWidth: number;
  contextTokens: readonly { originX: number; advanceWidth: number }[];
}): SpacingViewport {
  const { stageWidth, metrics, zoomMode, activeAdvanceWidth, contextTokens } = params;
  const plotW = Math.max(240, stageWidth - LEFT_RULER_W);
  const plotH = Math.max(160, STAGE_HEIGHT_PX - TOP_RULER_H);

  const topBound = Math.max(metrics.ascender, metrics.topMarkZoneTop) + metrics.unitsPerEm * 0.12;
  const bottomBound =
    Math.min(metrics.descender, metrics.bottomMarkZoneBottom) - metrics.unitsPerEm * 0.1;
  const baseVerticalSpan = Math.max(metrics.unitsPerEm * 1.1, topBound - bottomBound);

  const zoomFactor = zoomMode === '150' ? 1.55 : zoomMode === '100' ? 1.25 : 1.05;

  let minTokenX = -metrics.defaultAdvanceWidth * 1.3;
  let maxTokenX = activeAdvanceWidth + metrics.defaultAdvanceWidth * 1.3;
  for (const tok of contextTokens) {
    minTokenX = Math.min(minTokenX, tok.originX);
    maxTokenX = Math.max(maxTokenX, tok.originX + tok.advanceWidth);
  }
  const contentSpanX = Math.max(metrics.unitsPerEm * 1.6, maxTokenX - minTokenX + 200);

  const fitScaleY = plotH / baseVerticalSpan;
  const fitScaleX = plotW / contentSpanX;
  const baseScale = Math.min(fitScaleY, Math.max(fitScaleX, fitScaleY * 0.72));
  const scale = Math.max(0.06, baseScale * zoomFactor);

  const activeCenterFontX = activeAdvanceWidth / 2;
  const centerFontY = (topBound + bottomBound) / 2;

  const originPxX = LEFT_RULER_W + plotW / 2 - activeCenterFontX * scale;
  const baselinePxY = TOP_RULER_H + plotH / 2 + centerFontY * scale;

  const xMin = (LEFT_RULER_W - originPxX) / scale;
  const xMax = (LEFT_RULER_W + plotW - originPxX) / scale;
  const yMax = (baselinePxY - TOP_RULER_H) / scale;
  const yMin = (baselinePxY - (TOP_RULER_H + plotH)) / scale;

  return {
    xMin,
    xMax,
    yMin,
    yMax,
    plotW,
    plotH,
    scale,
    originPxX,
    baselinePxY,
  };
}
