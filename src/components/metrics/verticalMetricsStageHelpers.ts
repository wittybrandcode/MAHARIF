import type {
  DraggableVerticalMetricKey,
  MetricSnapModifier,
} from '../../domain/metricsRulerEngine';
import type { FontMetrics } from '../../domain/types';

export type StageZoomMode = 'fit' | '100' | '150';

export interface GuideDefinition {
  key: DraggableVerticalMetricKey;
  shortLabel: string;
  labelEn: string;
  labelAr: string;
  color: string;
  dashed: boolean;
  handleSide: 'left' | 'right';
  isMarkZone: boolean;
}

export const VERTICAL_GUIDES: readonly GuideDefinition[] = [
  {
    key: 'topMarkZoneTop',
    shortLabel: 'TM+',
    labelEn: 'Top Mark Top',
    labelAr: 'أعلى التشكيل العلوي',
    color: '#A3D95B',
    dashed: true,
    handleSide: 'left',
    isMarkZone: true,
  },
  {
    key: 'ascender',
    shortLabel: 'Asc',
    labelEn: 'Ascender',
    labelAr: 'الصاعد',
    color: '#E2E8F0',
    dashed: false,
    handleSide: 'right',
    isMarkZone: false,
  },
  {
    key: 'capHeight',
    shortLabel: 'Cap',
    labelEn: 'Cap Height',
    labelAr: 'ارتفاع الكبيرة',
    color: '#94A3B8',
    dashed: true,
    handleSide: 'left',
    isMarkZone: false,
  },
  {
    key: 'topMarkZoneBottom',
    shortLabel: 'TM−',
    labelEn: 'Top Mark Bottom',
    labelAr: 'أدنى التشكيل العلوي',
    color: '#A3D95B',
    dashed: true,
    handleSide: 'left',
    isMarkZone: true,
  },
  {
    key: 'arabicBodyHeight',
    shortLabel: 'Body',
    labelEn: 'Arabic Body',
    labelAr: 'جسم الحرف',
    color: '#8CC63F',
    dashed: false,
    handleSide: 'right',
    isMarkZone: false,
  },
  {
    key: 'xHeight',
    shortLabel: 'x-H',
    labelEn: 'x-Height',
    labelAr: 'ارتفاع x',
    color: '#7D8596',
    dashed: true,
    handleSide: 'left',
    isMarkZone: false,
  },
  {
    key: 'bottomMarkZoneTop',
    shortLabel: 'BM+',
    labelEn: 'Bottom Mark Top',
    labelAr: 'أعلى التشكيل السفلي',
    color: '#38BDF8',
    dashed: true,
    handleSide: 'left',
    isMarkZone: true,
  },
  {
    key: 'descender',
    shortLabel: 'Desc',
    labelEn: 'Descender',
    labelAr: 'النازل',
    color: '#CBD5E1',
    dashed: false,
    handleSide: 'right',
    isMarkZone: false,
  },
  {
    key: 'bottomMarkZoneBottom',
    shortLabel: 'BM−',
    labelEn: 'Bottom Mark Bottom',
    labelAr: 'أدنى التشكيل السفلي',
    color: '#38BDF8',
    dashed: true,
    handleSide: 'left',
    isMarkZone: true,
  },
];

export const RULER_GUTTER_W = 50;
export const BOTTOM_RULER_H = 22;
export const PLOT_PAD_TOP = 14;
export const PLOT_PAD_BOTTOM = 12;

export interface ActiveSpanInfo {
  fromY: number;
  toY: number;
  shortCode: string;
  deltaText: string;
  color: string;
}

export function resolveModifier(shiftKey: boolean, altKey: boolean): MetricSnapModifier {
  if (altKey) return 'fine';
  if (shiftKey) return 'coarse';
  return 'default';
}

export function computeGuideSpanInfo(
  key: DraggableVerticalMetricKey,
  m: FontMetrics,
): ActiveSpanInfo {
  switch (key) {
    case 'ascender': {
      const diff = m.ascender - m.arabicBodyHeight;
      return {
        fromY: m.arabicBodyHeight,
        toY: m.ascender,
        shortCode: 'Asc−Body',
        deltaText: `${diff >= 0 ? '+' : ''}${diff}u`,
        color: '#E2E8F0',
      };
    }
    case 'arabicBodyHeight':
      return {
        fromY: m.baseline,
        toY: m.arabicBodyHeight,
        shortCode: 'Body',
        deltaText: `${m.arabicBodyHeight - m.baseline}u`,
        color: '#8CC63F',
      };
    case 'descender':
      return {
        fromY: m.descender,
        toY: m.baseline,
        shortCode: 'Desc',
        deltaText: `${m.descender - m.baseline}u`,
        color: '#CBD5E1',
      };
    case 'capHeight':
      return {
        fromY: m.baseline,
        toY: m.capHeight,
        shortCode: 'Cap',
        deltaText: `${m.capHeight}u`,
        color: '#94A3B8',
      };
    case 'xHeight':
      return {
        fromY: m.baseline,
        toY: m.xHeight,
        shortCode: 'x-H',
        deltaText: `${m.xHeight}u`,
        color: '#94A3B8',
      };
    case 'topMarkZoneTop':
    case 'topMarkZoneBottom': {
      const band = m.topMarkZoneTop - m.topMarkZoneBottom;
      return {
        fromY: m.topMarkZoneBottom,
        toY: m.topMarkZoneTop,
        shortCode: 'TM Band',
        deltaText: `${band}u`,
        color: '#A3D95B',
      };
    }
    case 'bottomMarkZoneTop':
    case 'bottomMarkZoneBottom': {
      const band = m.bottomMarkZoneTop - m.bottomMarkZoneBottom;
      return {
        fromY: m.bottomMarkZoneBottom,
        toY: m.bottomMarkZoneTop,
        shortCode: 'BM Band',
        deltaText: `${band}u`,
        color: '#38BDF8',
      };
    }
  }
}

/**
 * Relaxes vertical tag center-Y coordinates per side so adjacent guide labels never overlap,
 * while each guide's hairline remains pinned at its exact true UPM Y coordinate.
 */
export function resolveNonOverlappingTagY(
  items: Array<{ key: DraggableVerticalMetricKey; trueY: number }>,
  minGapPx: number,
  minBoundY: number,
  maxBoundY: number,
): Map<DraggableVerticalMetricKey, number> {
  const sorted = [...items].sort((a, b) => a.trueY - b.trueY);
  const ys = sorted.map((it) => Math.min(maxBoundY, Math.max(minBoundY, it.trueY)));

  for (let i = 1; i < ys.length; i += 1) {
    if (ys[i] - ys[i - 1] < minGapPx) {
      ys[i] = ys[i - 1] + minGapPx;
    }
  }
  if (ys.length > 0 && ys[ys.length - 1] > maxBoundY) {
    ys[ys.length - 1] = maxBoundY;
    for (let i = ys.length - 2; i >= 0; i -= 1) {
      if (ys[i + 1] - ys[i] < minGapPx) {
        ys[i] = Math.max(minBoundY, ys[i + 1] - minGapPx);
      }
    }
  }

  const out = new Map<DraggableVerticalMetricKey, number>();
  sorted.forEach((it, idx) => out.set(it.key, ys[idx]));
  return out;
}
