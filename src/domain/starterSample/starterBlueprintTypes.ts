import type { SpineCapStyle } from '../types';

export interface SamplePointSpec {
  x: number;
  y: number;
  hi?: [number, number];
  ho?: [number, number];
  type?: 'corner' | 'smooth' | 'symmetric';
}

export interface SampleStrokeSpec {
  pts: SamplePointSpec[];
  width?: number;
  nibAngleDeg?: number;
  nibMinRatio?: number;
  startCap?: SpineCapStyle;
  endCap?: SpineCapStyle;
  widthMode?: 'calligraphic' | 'perpendicular';
  closed?: boolean;
}

export interface SampleGlyphBlueprint {
  advanceWidth: number;
  strokes: SampleStrokeSpec[];
  topAnchor?: { x: number; y: number };
  bottomAnchor?: { x: number; y: number };
  markAnchor?: { anchorClass: 'mark_top' | 'mark_bottom'; x: number; y: number };
}

export function makeDiamondDot(cx: number, cy: number, size = 34): SampleStrokeSpec {
  const half = Math.round(size * 0.55);
  return {
    pts: [
      { x: cx - half, y: cy + Math.round(half * 0.25), type: 'corner' },
      { x: cx + half, y: cy - Math.round(half * 0.25), type: 'corner' },
    ],
    width: size,
    nibAngleDeg: 38,
    nibMinRatio: 0.72,
    startCap: 'chisel',
    endCap: 'chisel',
    widthMode: 'calligraphic',
  };
}
