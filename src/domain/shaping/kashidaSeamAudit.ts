import { KASHIDA_CHAR, shapeArabicTextForPreview } from '../arabicShapingEngine';
import {
  buildGlyphLookupMap,
  computePathDataBounds,
  resolveGlyphComposite,
  transformPathDataAffine,
} from '../componentResolver';
import { parseSubpaths } from '../pathGeometry';
import {
  resolvePreviewDisplayLayersForComposite,
  type ResolvedGlyphRenderLayer,
} from '../previewPathResolver';
import type { BoundingBox, FontProject, GlyphDefinition } from '../types';

export type KashidaStretchLevel = 0 | 1 | 3;

export interface KashidaAuditPairSpec {
  id: string;
  rightChar: string;
  leftChar: string;
  labelEn: string;
  labelAr: string;
}

export const PRIORITY_KASHIDA_PAIRS: readonly KashidaAuditPairSpec[] = [
  { id: 'beh_alef', rightChar: 'ب', leftChar: 'ا', labelEn: 'Beh + Alef', labelAr: 'باء + ألف' },
  { id: 'teh_noon', rightChar: 'ت', leftChar: 'ن', labelEn: 'Teh + Noon', labelAr: 'تاء + نون' },
  { id: 'jeem_meem', rightChar: 'ج', leftChar: 'م', labelEn: 'Jeem + Meem', labelAr: 'جيم + ميم' },
  { id: 'seen_meem', rightChar: 'س', leftChar: 'م', labelEn: 'Seen + Meem', labelAr: 'سين + ميم' },
  { id: 'sad_dal', rightChar: 'ص', leftChar: 'د', labelEn: 'Sad + Dal', labelAr: 'صاد + دال' },
  { id: 'tah_heh', rightChar: 'ط', leftChar: 'ه', labelEn: 'Tah + Heh', labelAr: 'طاء + هاء' },
  { id: 'ain_yeh', rightChar: 'ع', leftChar: 'ي', labelEn: 'Ain + Yeh', labelAr: 'عين + ياء' },
  { id: 'feh_qaf', rightChar: 'ف', leftChar: 'ق', labelEn: 'Feh + Qaf', labelAr: 'فاء + قاف' },
  { id: 'kaf_lam', rightChar: 'ك', leftChar: 'ل', labelEn: 'Kaf + Lam', labelAr: 'كاف + لام' },
  { id: 'meem_reh', rightChar: 'م', leftChar: 'ر', labelEn: 'Meem + Reh', labelAr: 'ميم + راء' },
  { id: 'noon_waw', rightChar: 'ن', leftChar: 'و', labelEn: 'Noon + Waw', labelAr: 'نون + واو' },
  { id: 'heh_alef', rightChar: 'ه', leftChar: 'ا', labelEn: 'Heh + Alef', labelAr: 'هاء + ألف' },
] as const;

export type KashidaSeamStatus = 'pass' | 'warning' | 'fail' | 'missing';

export interface KashidaSeamIssue {
  code: 'SEAM_GAP' | 'BASELINE_DRIFT' | 'STROKE_THICKNESS_DELTA' | 'MISSING_GLYPH';
  severity: 'warning' | 'fail' | 'missing';
  messageEn: string;
  messageAr: string;
}

export interface KashidaSeamAuditCell {
  id: string;
  pairId: string;
  text: string;
  labelEn: string;
  labelAr: string;
  kashidaCount: KashidaStretchLevel;
  status: KashidaSeamStatus;
  /** Worst positive gap in font units across seams (>0 = visible white break, <=0 = overlap/flush). */
  seamGapU: number | null;
  /** Maximum vertical joining-band center drift vs tatweel / baseline in font units. */
  baselineDriftU: number | null;
  /** Maximum joining-arm vertical thickness difference vs tatweel in font units. */
  strokeHeightDeltaU: number | null;
  issues: KashidaSeamIssue[];
  /** Primary glyph ID to open in Workspace when clicking this cell (prioritizes offending/missing glyph). */
  primaryGlyphId: string | null;
  glyphIds: string[];
  glyphNames: string[];
  /** Laid-out Y-up font-unit paths ready for bounds & legacy inspection. */
  previewPaths: string[];
  /** Per-glyph/layer compound SVG `<path>` payloads with normalized winding so counters punch out cleanly. */
  previewGlyphLayers: ResolvedGlyphRenderLayer[];
  previewTotalAdvance: number;
}

export interface KashidaSeamAuditReport {
  kashidaCount: KashidaStretchLevel;
  tatweelPresent: boolean;
  tatweelGlyphId: string | null;
  tatweelBand: { minY: number; maxY: number; thickness: number; centerY: number } | null;
  cells: KashidaSeamAuditCell[];
  counts: {
    total: number;
    pass: number;
    warning: number;
    fail: number;
    missing: number;
  };
}

interface VerticalBand {
  minY: number;
  maxY: number;
  thickness: number;
  centerY: number;
}

interface Edge2D {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function flattenPathsToEdges(paths: readonly string[]): Edge2D[] {
  const edges: Edge2D[] = [];
  for (const d of paths) {
    for (const sp of parseSubpaths(d)) {
      let cx = sp.startX;
      let cy = sp.startY;
      for (const seg of sp.segments) {
        if (seg.type === 'L') {
          edges.push({ x0: cx, y0: cy, x1: seg.x, y1: seg.y });
          cx = seg.x;
          cy = seg.y;
        } else if (seg.type === 'Q') {
          const steps = 10;
          let px = cx;
          let py = cy;
          for (let i = 1; i <= steps; i += 1) {
            const t = i / steps;
            const mt = 1 - t;
            const nx = mt * mt * cx + 2 * mt * t * seg.cx + t * t * seg.x;
            const ny = mt * mt * cy + 2 * mt * t * seg.cy + t * t * seg.y;
            edges.push({ x0: px, y0: py, x1: nx, y1: ny });
            px = nx;
            py = ny;
          }
          cx = seg.x;
          cy = seg.y;
        } else if (seg.type === 'C') {
          const steps = 12;
          let px = cx;
          let py = cy;
          for (let i = 1; i <= steps; i += 1) {
            const t = i / steps;
            const mt = 1 - t;
            const nx =
              mt * mt * mt * cx +
              3 * mt * mt * t * seg.x1 +
              3 * mt * t * t * seg.x2 +
              t * t * t * seg.x;
            const ny =
              mt * mt * mt * cy +
              3 * mt * mt * t * seg.y1 +
              3 * mt * t * t * seg.y2 +
              t * t * t * seg.y;
            edges.push({ x0: px, y0: py, x1: nx, y1: ny });
            px = nx;
            py = ny;
          }
          cx = seg.x;
          cy = seg.y;
        }
      }
      if (sp.closed && (Math.abs(cx - sp.startX) > 1e-4 || Math.abs(cy - sp.startY) > 1e-4)) {
        edges.push({ x0: cx, y0: cy, x1: sp.startX, y1: sp.startY });
      }
    }
  }
  return edges;
}

/**
 * Samples the vertical ink band `(minY..maxY)` of a joining arm at a vertical slice near
 * either the left edge (exit seam) or right edge (entry seam) of a glyph's ink bounds.
 */
function sampleJoiningArmBand(
  paths: readonly string[],
  bounds: BoundingBox,
  side: 'left' | 'right',
  referenceBaseline: number,
  referenceUpperLimit: number,
): VerticalBand {
  const edges = flattenPathsToEdges(paths);
  const stripDepth = Math.max(18, Math.min(60, bounds.width * 0.22));
  const xMin = side === 'left' ? bounds.minX - 1 : bounds.maxX - stripDepth;
  const xMax = side === 'left' ? bounds.minX + stripDepth : bounds.maxX + 1;

  // Intersect vertical scanlines inside the joining strip and filter out floating dots/ascenders far from baseline
  const sampleXs = [
    xMin + (xMax - xMin) * 0.15,
    xMin + (xMax - xMin) * 0.5,
    xMin + (xMax - xMin) * 0.85,
  ];
  const ys: number[] = [];

  for (const sx of sampleXs) {
    for (const e of edges) {
      const loX = Math.min(e.x0, e.x1);
      const hiX = Math.max(e.x0, e.x1);
      if (sx < loX - 1e-4 || sx > hiX + 1e-4) continue;
      if (Math.abs(e.x1 - e.x0) < 1e-5) {
        ys.push(e.y0, e.y1);
      } else {
        const t = (sx - e.x0) / (e.x1 - e.x0);
        if (t >= -1e-4 && t <= 1 + 1e-4) {
          ys.push(e.y0 + t * (e.y1 - e.y0));
        }
      }
    }
  }

  // Filter candidate Y intersections to the baseline corridor (ignoring high dots or deep descenders when baseline stroke exists)
  const corridorYs = ys.filter(
    (y) => y >= referenceBaseline - 140 && y <= referenceUpperLimit + 180,
  );
  const activeYs = corridorYs.length >= 2 ? corridorYs : ys;

  if (activeYs.length < 2) {
    const thickness = Math.max(0, bounds.maxY - bounds.minY);
    return {
      minY: bounds.minY,
      maxY: bounds.maxY,
      thickness,
      centerY: (bounds.minY + bounds.maxY) * 0.5,
    };
  }

  let minY = Infinity;
  let maxY = -Infinity;
  for (const y of activeYs) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const thickness = Math.max(0, maxY - minY);
  return {
    minY,
    maxY,
    thickness,
    centerY: (minY + maxY) * 0.5,
  };
}

/**
 * Audits Arabic cursive seams & Kashida (`U+0640`) elongation continuity across priority
 * connecting letter pairs at 0, 1, or 3 tatweels.
 */
export function runKashidaSeamAudit(
  project: FontProject,
  options: {
    kashidaCount?: KashidaStretchLevel;
    pairs?: readonly KashidaAuditPairSpec[];
  } = {},
): KashidaSeamAuditReport {
  const kashidaCount: KashidaStretchLevel = options.kashidaCount ?? 1;
  const pairs = options.pairs ?? PRIORITY_KASHIDA_PAIRS;
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const baseline = project.metrics.baseline;

  const tatweelGlyph =
    project.glyphs.find((g) => g.productionName === 'tatweel' || g.unicode === 'U+0640') ?? null;
  const tatweelResolved = tatweelGlyph ? resolveGlyphComposite(tatweelGlyph, glyphsById) : null;
  const tatweelBounds =
    tatweelResolved && tatweelResolved.allFontUnitPaths.length > 0
      ? computePathDataBounds(tatweelResolved.allFontUnitPaths)
      : null;

  const tatweelBand: VerticalBand | null = tatweelBounds
    ? {
        minY: tatweelBounds.minY,
        maxY: tatweelBounds.maxY,
        thickness: Math.max(0, tatweelBounds.maxY - tatweelBounds.minY),
        centerY: (tatweelBounds.minY + tatweelBounds.maxY) * 0.5,
      }
    : null;

  const refMinY = tatweelBand ? tatweelBand.minY : baseline;
  const refMaxY = tatweelBand ? tatweelBand.maxY : baseline + Math.round(project.metrics.unitsPerEm * 0.08);
  const refCenterY = (refMinY + refMaxY) * 0.5;
  const refThickness = Math.max(20, refMaxY - refMinY);

  const gapWarnThreshold = 4;
  const gapFailThreshold = 14;
  const driftWarnThreshold = Math.max(22, Math.round(project.metrics.unitsPerEm * 0.025));
  const driftFailThreshold = Math.max(45, Math.round(project.metrics.unitsPerEm * 0.05));
  const thicknessWarnThreshold = Math.max(26, Math.round(refThickness * 0.45));

  const resolvedCache = new Map<
    string,
    { paths: string[]; bounds: BoundingBox | null }
  >();
  const getGlyphResolved = (glyph: GlyphDefinition) => {
    let cached = resolvedCache.get(glyph.id);
    if (!cached) {
      const res = resolveGlyphComposite(glyph, glyphsById);
      cached = {
        paths: res.allFontUnitPaths,
        bounds: res.allFontUnitPaths.length > 0 ? computePathDataBounds(res.allFontUnitPaths) : null,
      };
      resolvedCache.set(glyph.id, cached);
    }
    return cached;
  };

  const cells: KashidaSeamAuditCell[] = [];

  for (const pair of pairs) {
    const kashidaRun = kashidaCount > 0 ? KASHIDA_CHAR.repeat(kashidaCount) : '';
    const text = `${pair.rightChar}${kashidaRun}${pair.leftChar}`;
    const shaped = shapeArabicTextForPreview(text, project, { ignoreCustomRules: true });
    const renderTokens = shaped.tokens.filter((t) => t.kind !== 'whitespace');

    const issues: KashidaSeamIssue[] = [];
    const previewPaths: string[] = [];
    const previewGlyphLayers: ResolvedGlyphRenderLayer[] = [];
    const glyphIds: string[] = [];
    const glyphNames: string[] = [];
    let primaryGlyphId: string | null = null;
    let missingGlyph = false;

    const tokenInfos: Array<{
      glyph: GlyphDefinition;
      originX: number;
      paths: string[];
      bounds: BoundingBox;
    }> = [];

    for (const tok of renderTokens) {
      if (tok.glyph) {
        if (!glyphIds.includes(tok.glyph.id)) glyphIds.push(tok.glyph.id);
        glyphNames.push(tok.glyph.productionName);
      }
      if (!tok.glyph || !tok.hasArtwork) {
        missingGlyph = true;
        if (!primaryGlyphId && tok.glyph) primaryGlyphId = tok.glyph.id;
        issues.push({
          code: 'MISSING_GLYPH',
          severity: 'missing',
          messageEn: `Missing outline for "${tok.expectedProductionName}".`,
          messageAr: `ينقص مسار المحرف "${tok.expectedProductionName}".`,
        });
        continue;
      }

      const resolved = getGlyphResolved(tok.glyph);
      if (!resolved.bounds) {
        missingGlyph = true;
        if (!primaryGlyphId) primaryGlyphId = tok.glyph.id;
        continue;
      }

      const laidOut = transformPathDataAffine(resolved.paths, {
        offsetX: tok.originX,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
      });
      previewPaths.push(...laidOut);
      previewGlyphLayers.push(
        ...resolvePreviewDisplayLayersForComposite(tok.glyph, glyphsById, {
          x: tok.originX,
          y: 0,
        }),
      );
      tokenInfos.push({
        glyph: tok.glyph,
        originX: tok.originX,
        paths: resolved.paths,
        bounds: resolved.bounds,
      });
    }

    if (missingGlyph || tokenInfos.length < 2) {
      cells.push({
        id: `${pair.id}_k${kashidaCount}`,
        pairId: pair.id,
        text,
        labelEn: pair.labelEn,
        labelAr: pair.labelAr,
        kashidaCount,
        status: 'missing',
        seamGapU: null,
        baselineDriftU: null,
        strokeHeightDeltaU: null,
        issues,
        primaryGlyphId: primaryGlyphId ?? glyphIds[0] ?? tatweelGlyph?.id ?? null,
        glyphIds,
        glyphNames,
        previewPaths,
        previewGlyphLayers,
        previewTotalAdvance: shaped.totalAdvanceWidth,
      });
      continue;
    }

    // Measure every adjacent seam in logical RTL order: tokenInfos[i] sits to the RIGHT of tokenInfos[i+1]
    let worstGap = -Infinity;
    let worstDrift = 0;
    let worstThicknessDelta = 0;
    let worstGlyphId: string | null = null;

    for (let i = 0; i < tokenInfos.length - 1; i += 1) {
      const rightTok = tokenInfos[i];
      const leftTok = tokenInfos[i + 1];

      // In layout space: rightTok left edge meets leftTok right edge
      const rightInkLeftEdge = rightTok.originX + rightTok.bounds.minX;
      const leftInkRightEdge = leftTok.originX + leftTok.bounds.maxX;
      const gap = Math.round(rightInkLeftEdge - leftInkRightEdge);
      if (gap > worstGap) {
        worstGap = gap;
        if (gap > gapWarnThreshold) {
          worstGlyphId =
            rightTok.glyph.productionName === 'tatweel' ? leftTok.glyph.id : rightTok.glyph.id;
        }
      }

      const rightExitBand = sampleJoiningArmBand(
        rightTok.paths,
        rightTok.bounds,
        'left',
        refMinY,
        refMaxY,
      );
      const leftEntryBand = sampleJoiningArmBand(
        leftTok.paths,
        leftTok.bounds,
        'right',
        refMinY,
        refMaxY,
      );

      // Compare joining bands against tatweel / each other
      const driftVsRefRight = Math.abs(rightExitBand.centerY - refCenterY);
      const driftVsRefLeft = Math.abs(leftEntryBand.centerY - refCenterY);
      const driftBetween = Math.abs(rightExitBand.centerY - leftEntryBand.centerY);
      const seamDrift = Math.round(Math.max(driftVsRefRight, driftVsRefLeft, driftBetween));
      if (seamDrift > worstDrift) {
        worstDrift = seamDrift;
        if (seamDrift > driftWarnThreshold && !worstGlyphId) {
          worstGlyphId =
            driftVsRefRight >= driftVsRefLeft ? rightTok.glyph.id : leftTok.glyph.id;
        }
      }

      if (tatweelBand) {
        const deltaRight =
          rightTok.glyph.id === tatweelGlyph?.id
            ? 0
            : Math.abs(rightExitBand.thickness - tatweelBand.thickness);
        const deltaLeft =
          leftTok.glyph.id === tatweelGlyph?.id
            ? 0
            : Math.abs(leftEntryBand.thickness - tatweelBand.thickness);
        const seamDelta = Math.round(Math.max(deltaRight, deltaLeft));
        if (seamDelta > worstThicknessDelta) {
          worstThicknessDelta = seamDelta;
        }
      }
    }

    const seamGapU = Number.isFinite(worstGap) ? worstGap : 0;

    if (seamGapU > gapFailThreshold) {
      issues.push({
        code: 'SEAM_GAP',
        severity: 'fail',
        messageEn: `Visible white seam gap of +${seamGapU}u between connecting strokes.`,
        messageAr: `فراغ أبيض واضح بمقدار +${seamGapU}u يكسر اتصال الوصلة.`,
      });
    } else if (seamGapU > gapWarnThreshold) {
      issues.push({
        code: 'SEAM_GAP',
        severity: 'warning',
        messageEn: `Slight seam gap of +${seamGapU}u; extend sidebearing overlap slightly.`,
        messageAr: `فراغ طفيف بمقدار +${seamGapU}u؛ يُنصح بزيادة تداخل الوصلة قليلاً.`,
      });
    }

    if (worstDrift > driftFailThreshold) {
      issues.push({
        code: 'BASELINE_DRIFT',
        severity: 'fail',
        messageEn: `Joining arm drifts ${worstDrift}u vertically from the Kashida baseline band.`,
        messageAr: `ذراع الوصل ينحرف رأسياً بمقدار ${worstDrift}u عن شريط خط أساس الكشيدة.`,
      });
    } else if (worstDrift > driftWarnThreshold) {
      issues.push({
        code: 'BASELINE_DRIFT',
        severity: 'warning',
        messageEn: `Minor vertical baseline drift of ${worstDrift}u at the seam.`,
        messageAr: `انزياح رأسي طفيف بمقدار ${worstDrift}u عند نقطة الاتصال.`,
      });
    }

    if (tatweelBand && worstThicknessDelta > thicknessWarnThreshold) {
      issues.push({
        code: 'STROKE_THICKNESS_DELTA',
        severity: 'warning',
        messageEn: `Joining arm height differs from tatweel by ${worstThicknessDelta}u.`,
        messageAr: `سماكة ذراع الاتصال تختلف عن الكشيدة بمقدار ${worstThicknessDelta}u.`,
      });
    }

    let status: KashidaSeamStatus = 'pass';
    if (issues.some((iss) => iss.severity === 'fail')) {
      status = 'fail';
    } else if (issues.some((iss) => iss.severity === 'warning')) {
      status = 'warning';
    }

    cells.push({
      id: `${pair.id}_k${kashidaCount}`,
      pairId: pair.id,
      text,
      labelEn: pair.labelEn,
      labelAr: pair.labelAr,
      kashidaCount,
      status,
      seamGapU,
      baselineDriftU: worstDrift,
      strokeHeightDeltaU: tatweelBand ? worstThicknessDelta : null,
      issues,
      primaryGlyphId: worstGlyphId ?? tokenInfos[0]?.glyph.id ?? null,
      glyphIds,
      glyphNames,
      previewPaths,
      previewGlyphLayers,
      previewTotalAdvance: shaped.totalAdvanceWidth,
    });
  }

  return {
    kashidaCount,
    tatweelPresent: Boolean(tatweelBand),
    tatweelGlyphId: tatweelGlyph?.id ?? null,
    tatweelBand,
    cells,
    counts: {
      total: cells.length,
      pass: cells.filter((c) => c.status === 'pass').length,
      warning: cells.filter((c) => c.status === 'warning').length,
      fail: cells.filter((c) => c.status === 'fail').length,
      missing: cells.filter((c) => c.status === 'missing').length,
    },
  };
}
