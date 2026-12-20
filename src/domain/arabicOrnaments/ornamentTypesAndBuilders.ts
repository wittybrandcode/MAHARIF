import { transformPathDataAffine } from '../componentResolver';
import type { GlyphCategory, GlyphForm, OpenTypeFeatureTag } from '../types';

export type OrnamentPackId = 'quranic_borders' | 'honorifics_ligatures' | 'typography_symbols';
export type TemplateInsertMode = 'starter_vector' | 'empty';

export interface OrnamentTemplateSpec {
  id: string;
  packId: OrnamentPackId;
  productionName: string;
  unicode: string | null;
  baseChar: string;
  referenceDisplay: string;
  arabicName: string;
  transliteration: string;
  category: Extract<GlyphCategory, 'ornaments' | 'symbols'>;
  form: Extract<GlyphForm, 'symbol' | 'ligature'>;
  openTypeFeature: Extract<OpenTypeFeatureTag, 'dlig' | 'salt' | 'ss01'> | null;
  /** Optional GSUB custom ligature components (2–4 glyph production names) for non-Unicode calligraphic ligatures. */
  ligatureRuleComponents?: readonly string[];
  previewText: string;
  /** Default advance width at 1000 UPM. Scaled automatically for 2048 UPM projects. */
  advanceWidth1000: number;
  /** Optional clean geometric / calligraphic starter vector paths at 1000 UPM (Y-up font coords). */
  starterPaths1000?: readonly string[];
}

export interface OrnamentTemplatePack {
  id: OrnamentPackId;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  category: Extract<GlyphCategory, 'ornaments' | 'symbols'>;
  templates: readonly OrnamentTemplateSpec[];
}

// ─── Procedural 1000-UPM Geometric Vector Builders ─────────────────────────

export function buildRegularPolygonPath(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotationDeg = 0,
): string {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = ((rotationDeg + (i * 360) / sides) * Math.PI) / 180;
    pts.push([Math.round(cx + Math.cos(angle) * radius), Math.round(cy + Math.sin(angle) * radius)]);
  }
  return `M ${pts[0][0]} ${pts[0][1]} ${pts
    .slice(1)
    .map(([x, y]) => `L ${x} ${y}`)
    .join(' ')} Z`;
}

export function buildStarPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rotationDeg = 90,
): string {
  const total = points * 2;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < total; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = ((rotationDeg + (i * 360) / total) * Math.PI) / 180;
    pts.push([Math.round(cx + Math.cos(angle) * r), Math.round(cy + Math.sin(angle) * r)]);
  }
  return `M ${pts[0][0]} ${pts[0][1]} ${pts
    .slice(1)
    .map(([x, y]) => `L ${x} ${y}`)
    .join(' ')} Z`;
}

export function buildRingPaths(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  sides = 16,
): string[] {
  const outer = buildRegularPolygonPath(cx, cy, outerR, sides, 0);
  // Reverse winding for inner cutout hole
  const pts: Array<[number, number]> = [];
  for (let i = sides - 1; i >= 0; i -= 1) {
    const angle = (((i * 360) / sides) * Math.PI) / 180;
    pts.push([Math.round(cx + Math.cos(angle) * innerR), Math.round(cy + Math.sin(angle) * innerR)]);
  }
  const inner = `M ${pts[0][0]} ${pts[0][1]} ${pts
    .slice(1)
    .map(([x, y]) => `L ${x} ${y}`)
    .join(' ')} Z`;
  return [outer, inner];
}

export function buildRectPath(x: number, y: number, w: number, h: number): string {
  const x1 = Math.round(x);
  const y1 = Math.round(y);
  const x2 = Math.round(x + w);
  const y2 = Math.round(y + h);
  return `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2} L ${x1} ${y2} Z`;
}

export function buildOrnateParenthesis(mirrorLeft: boolean): string[] {
  // Classic Quranic floral parenthesis curve (U+FD3E / U+FD3F)
  const raw =
    'M 210 740 C 120 680 70 530 70 350 C 70 170 120 20 210 -40 L 245 0 C 175 65 145 190 145 350 C 145 510 175 635 245 700 Z';
  const diamond = buildRegularPolygonPath(215, 350, 42, 4, 0);
  const paths = [raw, diamond];
  if (!mirrorLeft) return paths;
  // Mirror horizontally across x = 180 (advanceWidth 360)
  return transformPathDataAffine(paths, {
    offsetX: 360,
    offsetY: 0,
    scaleX: -1,
    scaleY: 1,
  });
}

export function buildChevronPath(pointRight: boolean): string {
  if (pointRight) {
    return 'M 90 540 L 265 340 L 90 140 L 145 100 L 340 340 L 145 580 Z';
  }
  return 'M 290 540 L 115 340 L 290 140 L 235 100 L 40 340 L 235 580 Z';
}

export function buildSlashPath(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  halfThickness: number,
): string {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * halfThickness;
  const ny = (dx / len) * halfThickness;
  return `M ${Math.round(x0 + nx)} ${Math.round(y0 + ny)} L ${Math.round(x1 + nx)} ${Math.round(
    y1 + ny,
  )} L ${Math.round(x1 - nx)} ${Math.round(y1 - ny)} L ${Math.round(x0 - nx)} ${Math.round(
    y0 - ny,
  )} Z`;
}
