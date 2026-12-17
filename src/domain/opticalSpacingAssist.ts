import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  glyphHasResolvedArtwork,
  resolveCompositeFontUnitPathsNonZero,
} from './componentResolver';
import {
  buildKerningLookup,
  normalizeKerningValue,
} from './kerningEngine';
import { computeGlyphStageSidebearings } from './kerningStageEngine';
import {
  buildGlyphHorizontalEnvelope,
  classifyInkGap,
  computeMinimumInkGap,
  type InkGapClassification,
} from './opticalInkCaliper';
import type {
  FontMetrics,
  FontProject,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphMetrics,
} from './types';

export type KerningAuditCategory = 'collision' | 'loose' | 'tight';

export interface KerningAuditFinding {
  id: string;
  rightGlyph: GlyphDefinition;
  leftGlyph: GlyphDefinition;
  rightName: string;
  leftName: string;
  contextWord: string;
  currentKern: number;
  currentGapUnits: number;
  targetGapUnits: number;
  suggestedKern: number;
  projectedGapUnits: number;
  category: KerningAuditCategory;
  classification: InkGapClassification;
  contactY: number;
  isEstimated: boolean;
  hasExistingPair: boolean;
}

export interface ArabicKerningScanOptions {
  /** Desired minimum optical ink gap in font units. Default: 60 */
  targetGapUnits?: number;
  /** Gap above `targetGapUnits + looseExcessThreshold` is flagged as too loose. Default: 80 */
  looseExcessThreshold?: number;
  /** Include tight positive gaps (`0 <= gap < targetGap * 0.45`). Default: false */
  includeTight?: boolean;
  /** Maximum findings returned (sorted by severity). Default: 60 */
  maxFindings?: number;
  /** When project has no drawn vector outlines yet, audit starter Arabic pairs using sidebearings. Default: true */
  fallbackToStarterPairs?: boolean;
}

export interface ArabicKerningScanResult {
  findings: KerningAuditFinding[];
  scannedPairCount: number;
  collisionCount: number;
  looseCount: number;
  tightCount: number;
  usedEstimatedFallback: boolean;
}

/**
 * Arabic right-joining / non-left-joining base names that create optical kerning gaps or
 * collisions with subsequent isolated or initial Arabic letters.
 */
export const ARABIC_RIGHT_JOINING_NAMES = new Set<string>([
  'alef',
  'alef.fina',
  'alefHamzaAbove',
  'alefHamzaBelow',
  'alefMadda',
  'dal',
  'dal.fina',
  'thal',
  'thal.fina',
  'reh',
  'reh.fina',
  'zain',
  'zain.fina',
  'waw',
  'waw.fina',
  'wawHamza',
  'tehMarbuta',
  'tehMarbuta.fina',
  'alefMaksura',
  'alefMaksura.fina',
  'lam_alef',
  'lam_alef.fina',
  'lam_alef_hamza_above',
  'lam_alef_madda',
]);

const STARTER_SCAN_RIGHT_NAMES = [
  'alef',
  'dal',
  'thal',
  'reh',
  'zain',
  'waw',
  'tehMarbuta',
  'alefMaksura',
  'lam_alef',
];

const STARTER_SCAN_LEFT_NAMES = [
  'alef',
  'beh.init',
  'dal',
  'reh',
  'waw',
  'lam.init',
  'meem.init',
  'noon.init',
  'ain.init',
  'feh.init',
  'kaf.init',
  'hah.init',
];

function roundToStep(value: number, step = 5): number {
  return Math.round(value / step) * step;
}

function isArabicRightJoiningCandidate(glyph: GlyphDefinition): boolean {
  if (
    glyph.category === 'diacritics' ||
    glyph.category === 'punctuation' ||
    glyph.category === 'numerals'
  ) {
    return false;
  }
  if (ARABIC_RIGHT_JOINING_NAMES.has(glyph.productionName)) return true;
  if (glyph.joiningType === 'right' && (glyph.form === 'isolated' || glyph.form === 'final')) {
    return true;
  }
  return false;
}

function isArabicLeftFollowerCandidate(glyph: GlyphDefinition): boolean {
  if (
    glyph.category === 'diacritics' ||
    glyph.category === 'punctuation' ||
    glyph.category === 'numerals'
  ) {
    return false;
  }
  return glyph.form === 'isolated' || glyph.form === 'initial';
}

function buildPairContextWord(rightGlyph: GlyphDefinition, leftGlyph: GlyphDefinition): string {
  const r = rightGlyph.baseChar || rightGlyph.referenceDisplay || '';
  const l = leftGlyph.baseChar || leftGlyph.referenceDisplay || '';
  if (r === 'ا' && l === 'ل') return 'الدار';
  if (r === 'د' && l === 'ر') return 'درهم';
  if (r === 'و' && l === 'ا') return 'واحد';
  if (r === 'ر' && l === 'م') return 'رمضان';
  if (r === 'د' && l === 'ا') return 'دار';
  if (r === 'ز' && l === 'و') return 'زورق';
  if (r === 'ذ' && l === 'ا') return 'ذاك';
  if (r === 'لا' && l === 'م') return 'لامس';
  return `${r}${l}`;
}

/**
 * Scans Arabic right-joining + initial/isolated glyph pairs (plus any saved custom pairs)
 * using real horizontal scanline ink envelopes (`computeMinimumInkGap`), classifying ink
 * collisions (`< 0u`) and excessive optical whitespace (`> targetGap + looseExcessThreshold`)
 * with non-destructive suggested kerning values.
 */
export function scanArabicKerningPairs(
  project: FontProject,
  options: ArabicKerningScanOptions = {},
): ArabicKerningScanResult {
  const targetGapUnits = Math.max(10, Math.min(260, Math.round(options.targetGapUnits ?? 60)));
  const looseExcessThreshold = Math.max(20, Math.round(options.looseExcessThreshold ?? 80));
  const includeTight = options.includeTight ?? false;
  const maxFindings = Math.max(1, options.maxFindings ?? 60);
  const fallbackToStarterPairs = options.fallbackToStarterPairs ?? true;

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const glyphsByName = new Map(project.glyphs.map((g) => [g.productionName, g]));
  const kerningLookup = buildKerningLookup(project.kerningPairs, project.kerningClasses);
  const exactPairSet = new Set(
    (project.kerningPairs ?? []).map((p) => `${p.rightGlyph}::${p.leftGlyph}`),
  );

  // Cache resolved non-zero vector paths per glyph for fast scanning
  const pathsByGlyphId = new Map<string, string[]>();
  const drawnGlyphs: GlyphDefinition[] = [];
  for (const g of project.glyphs) {
    if (glyphHasResolvedArtwork(g, glyphsById)) {
      const resolved = resolveCompositeFontUnitPathsNonZero(g, glyphsById);
      if (resolved.length > 0) {
        pathsByGlyphId.set(g.id, resolved);
        drawnGlyphs.push(g);
      }
    }
  }

  const candidatePairs: Array<{ right: GlyphDefinition; left: GlyphDefinition }> = [];
  const seenKeys = new Set<string>();

  const pushPair = (right: GlyphDefinition | undefined, left: GlyphDefinition | undefined) => {
    if (!right || !left) return;
    const key = `${right.productionName}::${left.productionName}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    candidatePairs.push({ right, left });
  };

  // 1. Always audit existing explicit saved glyph-to-glyph kerning pairs
  for (const pair of project.kerningPairs ?? []) {
    if (pair.rightGlyph.startsWith('@') || pair.leftGlyph.startsWith('@')) continue;
    pushPair(glyphsByName.get(pair.rightGlyph), glyphsByName.get(pair.leftGlyph));
  }

  // 2. Scan drawn Arabic right-joining glyphs against drawn initial/isolated followers
  const drawnRightCandidates = drawnGlyphs.filter(isArabicRightJoiningCandidate);
  const drawnLeftCandidates = drawnGlyphs.filter(isArabicLeftFollowerCandidate);

  let usedEstimatedFallback = false;

  if (drawnRightCandidates.length > 0 && drawnLeftCandidates.length > 0) {
    for (const right of drawnRightCandidates) {
      for (const left of drawnLeftCandidates) {
        pushPair(right, left);
      }
    }
  } else if (fallbackToStarterPairs) {
    usedEstimatedFallback = true;
    for (const rName of STARTER_SCAN_RIGHT_NAMES) {
      const right = glyphsByName.get(rName);
      if (!right) continue;
      for (const lName of STARTER_SCAN_LEFT_NAMES) {
        const left = glyphsByName.get(lName);
        if (!left) continue;
        pushPair(right, left);
      }
    }
  }

  const findings: KerningAuditFinding[] = [];
  const looseCutoff = targetGapUnits + looseExcessThreshold;
  const tightCutoff = Math.max(10, Math.round(targetGapUnits * 0.45));

  for (const { right, left } of candidatePairs) {
    const rightAw = right.metrics.advanceWidth || project.metrics.defaultAdvanceWidth;
    const leftAw = left.metrics.advanceWidth || project.metrics.defaultAdvanceWidth;
    const currentKern = kerningLookup(right.productionName, left.productionName);
    const hasExistingPair = exactPairSet.has(`${right.productionName}::${left.productionName}`);

    const rightPaths = pathsByGlyphId.get(right.id);
    const leftPaths = pathsByGlyphId.get(left.id);

    let currentGapUnits: number;
    let contactY: number;
    let isEstimated = false;

    if (rightPaths && leftPaths) {
      const exact = computeMinimumInkGap(
        rightPaths,
        0,
        leftPaths,
        -leftAw,
        currentKern,
        {
          tightThreshold: tightCutoff,
          looseThreshold: looseCutoff,
        },
      );
      if (!exact) continue;
      currentGapUnits = Math.round(exact.minGapUnits);
      contactY = Math.round(exact.contactY);
    } else {
      isEstimated = true;
      const rightSpan = computeGlyphStageSidebearings(right, 0, rightAw, glyphsById);
      const leftSpan = computeGlyphStageSidebearings(
        left,
        -currentKern - leftAw,
        leftAw,
        glyphsById,
      );
      currentGapUnits = Math.round(rightSpan.inkMinX - leftSpan.inkMaxX);
      contactY = Math.round(project.metrics.arabicBodyHeight * 0.52);
    }

    let category: KerningAuditCategory | null = null;
    if (currentGapUnits < 0) {
      category = 'collision';
    } else if (currentGapUnits > looseCutoff) {
      category = 'loose';
    } else if (includeTight && currentGapUnits < tightCutoff) {
      category = 'tight';
    }

    if (!category) continue;

    // Positive kerning widens the gap (+1u -> +1u gap); negative kerning tightens it (-1u -> -1u gap).
    const neededDelta = targetGapUnits - currentGapUnits;
    const rawSuggested = currentKern + neededDelta;
    const suggestedKern = normalizeKerningValue(roundToStep(rawSuggested, 5));
    if (suggestedKern === currentKern) continue;

    const projectedGapUnits = currentGapUnits + (suggestedKern - currentKern);

    findings.push({
      id: `${right.productionName}__${left.productionName}`,
      rightGlyph: right,
      leftGlyph: left,
      rightName: right.productionName,
      leftName: left.productionName,
      contextWord: buildPairContextWord(right, left),
      currentKern,
      currentGapUnits,
      targetGapUnits,
      suggestedKern,
      projectedGapUnits,
      category,
      classification: classifyInkGap(currentGapUnits, tightCutoff, looseCutoff),
      contactY,
      isEstimated,
      hasExistingPair,
    });
  }

  // Sort: collisions first (deepest overlap first), then tight, then loose (widest excess first)
  findings.sort((a, b) => {
    const rank = (c: KerningAuditCategory) => (c === 'collision' ? 0 : c === 'tight' ? 1 : 2);
    const ra = rank(a.category);
    const rb = rank(b.category);
    if (ra !== rb) return ra - rb;
    if (a.category === 'collision') return a.currentGapUnits - b.currentGapUnits;
    if (a.category === 'loose') return b.currentGapUnits - a.currentGapUnits;
    return a.currentGapUnits - b.currentGapUnits;
  });

  const collisionCount = findings.filter((f) => f.category === 'collision').length;
  const looseCount = findings.filter((f) => f.category === 'loose').length;
  const tightCount = findings.filter((f) => f.category === 'tight').length;

  return {
    findings: findings.slice(0, maxFindings),
    scannedPairCount: candidatePairs.length,
    collisionCount,
    looseCount,
    tightCount,
    usedEstimatedFallback,
  };
}

export type OpticalBalanceScope = 'all_outlined' | 'filtered' | 'arabic_isolated';

export interface OpticalBalanceOptions {
  /** Target optical sidebearing around straight-stem reference (font units). Default: 60 */
  targetOpticalSidebearing?: number;
  /** Minimum clamped mechanical sidebearing to prevent collisions. Default: 15 */
  minSidebearing?: number;
  /** Maximum clamped mechanical sidebearing. Default: 220 */
  maxSidebearing?: number;
  /** Rounding step in font units. Default: 5 */
  roundStep?: number;
  /** Keep linked LSB/RSB untouched so propagation continues driving them from masters. Default: true */
  respectMetricLinks?: boolean;
  /** Scope mode used by UI to select candidate glyphs */
  scope?: OpticalBalanceScope;
}

export interface OpticalBalanceGlyphProposal {
  glyphId: string;
  productionName: string;
  arabicName: string;
  referenceDisplay: string;
  beforeLsb: number;
  afterLsb: number;
  beforeRsb: number;
  afterRsb: number;
  beforeAw: number;
  afterAw: number;
  /** Optical recess compensation applied on left/right due to curved/open contours */
  leftOpticalDepth: number;
  rightOpticalDepth: number;
  isEstimated: boolean;
  nextMetrics: GlyphMetrics;
  /** Shifted linked components when a composite glyph's LSB changes */
  nextComponents?: GlyphComponentRef[];
}

export interface OpticalBalancePlan {
  proposals: OpticalBalanceGlyphProposal[];
  evaluatedCount: number;
  skippedMarksCount: number;
  skippedLinkedCount: number;
  usedEstimatedFallback: boolean;
}

/**
 * Computes optical left and right contour recess depths across the primary vertical body
 * (`baseline .. arabicBodyHeight`) of a glyph.
 *
 * - A straight vertical stem (`ا`) has ~0 recess depth -> receives full `targetOpticalSidebearing`.
 * - A curved or tapered contour (`د`, `ر`, `و`, `ن`) has substantial open recess area beside its
 *   bounding box -> receives a proportionally tighter mechanical sidebearing so its perceived
 *   side whitespace matches straight stems optically.
 */
function measureContourOpticalRecess(
  fontUnitPaths: readonly string[],
  metrics: FontMetrics,
): { leftRecess: number; rightRecess: number } {
  const env = buildGlyphHorizontalEnvelope(fontUnitPaths, 10);
  if (!env) return { leftRecess: 0, rightRecess: 0 };

  const minEvalY = Math.max(env.overallMinY, metrics.descender * 0.35);
  const maxEvalY = Math.min(env.overallMaxY, Math.max(metrics.arabicBodyHeight * 1.1, metrics.ascender * 0.85));

  const startBand = Math.max(env.minBandIndex, Math.floor(minEvalY / env.stepY));
  const endBand = Math.min(env.maxBandIndex, Math.ceil(maxEvalY / env.stepY));

  let sumLeftIndent = 0;
  let sumRightIndent = 0;
  let activeBands = 0;

  for (let band = startBand; band <= endBand; band += 1) {
    const slot = band - env.minBandIndex;
    const minX = env.minXByBand[slot];
    const maxX = env.maxXByBand[slot];
    if (!Number.isFinite(minX) || !Number.isFinite(maxX)) continue;
    activeBands += 1;
    sumLeftIndent += Math.max(0, minX - env.overallMinX);
    sumRightIndent += Math.max(0, env.overallMaxX - maxX);
  }

  if (activeBands === 0) return { leftRecess: 0, rightRecess: 0 };

  const avgLeftIndent = sumLeftIndent / activeBands;
  const avgRightIndent = sumRightIndent / activeBands;

  // Optical compensation coefficient (0.35 of average horizontal recess, capped to prevent clipping)
  return {
    leftRecess: Math.round(avgLeftIndent * 0.35),
    rightRecess: Math.round(avgRightIndent * 0.35),
  };
}

/**
 * Computes non-destructive optical sidebearing & advance-width balancing proposals for a
 * family/selection of glyphs. Connecting Arabic joining sides (`initial`/`medial` left side,
 * `medial`/`final` right side) are preserved so cursive joining seams never break!
 */
export function computeOpticalSidebearingBalance(
  candidateGlyphs: readonly GlyphDefinition[],
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  metrics: FontMetrics,
  options: OpticalBalanceOptions = {},
): OpticalBalancePlan {
  const target = Math.max(15, Math.min(220, Math.round(options.targetOpticalSidebearing ?? 60)));
  const minSb = Math.max(0, Math.round(options.minSidebearing ?? 15));
  const maxSb = Math.max(minSb + 10, Math.round(options.maxSidebearing ?? 220));
  const roundStep = Math.max(1, Math.round(options.roundStep ?? 5));
  const respectMetricLinks = options.respectMetricLinks ?? true;

  const proposals: OpticalBalanceGlyphProposal[] = [];
  let evaluatedCount = 0;
  let skippedMarksCount = 0;
  let skippedLinkedCount = 0;
  let usedEstimatedFallback = false;

  const clampSb = (val: number) =>
    Math.max(minSb, Math.min(maxSb, roundToStep(val, roundStep)));

  const SMART_DOT_PREFIX = 'comp_smartdot_';

  for (const glyph of candidateGlyphs) {
    if (glyph.category === 'diacritics' || glyph.form === 'mark') {
      skippedMarksCount += 1;
      continue;
    }

    // Never touch word space or Kashida / join-causing elongation connectors
    if (
      glyph.productionName === 'space' ||
      glyph.unicode === 'U+0020' ||
      glyph.productionName === 'tatweel' ||
      glyph.unicode === 'U+0640' ||
      glyph.joiningType === 'join_causing'
    ) {
      continue;
    }

    const canTouchLsb =
      glyph.form !== 'initial' &&
      glyph.form !== 'medial' &&
      !(respectMetricLinks && glyph.metrics.lsbLink);
    const canTouchRsb =
      glyph.form !== 'final' &&
      glyph.form !== 'medial' &&
      !(respectMetricLinks && glyph.metrics.rsbLink);

    if (!canTouchLsb && !canTouchRsb) {
      if (respectMetricLinks && (glyph.metrics.lsbLink || glyph.metrics.rsbLink)) {
        skippedLinkedCount += 1;
      }
      continue;
    }

    evaluatedCount += 1;
    const hasArt = glyphHasResolvedArtwork(glyph, glyphsById);

    // Measure body-only bounds/paths when smart-dot components exist so overhanging dots
    // never distort cursive sidebearings or optical spacing.
    const comps = glyph.components ?? [];
    const hasSmartDotComp = comps.some((c) => c.id.startsWith(SMART_DOT_PREFIX));
    const nonDotComps = hasSmartDotComp
      ? comps.filter((c) => !c.id.startsWith(SMART_DOT_PREFIX))
      : comps;
    const hasNonDotBody = Boolean(glyph.asset) || nonDotComps.length > 0;
    const measurementGlyph =
      hasSmartDotComp && hasNonDotBody ? { ...glyph, components: nonDotComps } : glyph;

    const bounds = hasArt
      ? computeCompositeBounds(measurementGlyph, glyphsById) ??
        computeCompositeBounds(glyph, glyphsById)
      : null;

    let leftRecess = 0;
    let rightRecess = 0;
    let isEstimated = false;

    if (hasArt && bounds) {
      const paths = resolveCompositeFontUnitPathsNonZero(measurementGlyph, glyphsById);
      const recess = measureContourOpticalRecess(paths, metrics);
      leftRecess = recess.leftRecess;
      rightRecess = recess.rightRecess;
    } else {
      isEstimated = true;
      usedEstimatedFallback = true;
    }

    const beforeLsb = Math.round(glyph.metrics.leftSideBearing);
    const beforeRsb = Math.round(glyph.metrics.rightSideBearing);
    const beforeAw = Math.round(glyph.metrics.advanceWidth);

    let afterLsb = canTouchLsb
      ? clampSb(target - Math.min(target * 0.55, leftRecess))
      : beforeLsb;
    let afterRsb = canTouchRsb
      ? clampSb(target - Math.min(target * 0.55, rightRecess))
      : beforeRsb;

    let afterAw = beforeAw;
    let nextOffsetX = glyph.metrics.offsetX;
    let nextComponents: GlyphComponentRef[] | undefined;

    if (bounds) {
      const inkWidth = Math.max(0, Math.round(bounds.maxX - bounds.minX));
      const rawAw = inkWidth + afterLsb + afterRsb;
      afterAw = Math.max(40, rawAw);

      // Keep inkWidth + afterLsb + afterRsb === afterAw invariant if minimum AW clamp triggered
      if (afterAw > rawAw) {
        const deficit = afterAw - rawAw;
        if (canTouchRsb) {
          afterRsb += deficit;
        } else if (canTouchLsb) {
          afterLsb += deficit;
        }
      }

      const actualDeltaX = canTouchLsb ? Math.round(afterLsb - bounds.minX) : 0;
      if (actualDeltaX !== 0) {
        if (glyph.asset) {
          nextOffsetX = Number((glyph.metrics.offsetX + actualDeltaX).toFixed(2));
        }
        if (comps.length > 0) {
          nextComponents = comps.map((c) => ({
            ...c,
            offsetX: Number((c.offsetX + actualDeltaX).toFixed(2)),
          }));
        }
      }
    } else {
      const bodySpan = Math.max(120, beforeAw - beforeLsb - beforeRsb);
      afterAw = Math.max(120, bodySpan + afterLsb + afterRsb);
    }

    if (
      afterLsb === beforeLsb &&
      afterRsb === beforeRsb &&
      afterAw === beforeAw &&
      Math.abs(nextOffsetX - glyph.metrics.offsetX) <= 1e-4 &&
      !nextComponents
    ) {
      continue;
    }

    proposals.push({
      glyphId: glyph.id,
      productionName: glyph.productionName,
      arabicName: glyph.arabicName,
      referenceDisplay: glyph.referenceDisplay,
      beforeLsb,
      afterLsb,
      beforeRsb,
      afterRsb,
      beforeAw,
      afterAw,
      leftOpticalDepth: leftRecess,
      rightOpticalDepth: rightRecess,
      isEstimated,
      nextMetrics: {
        ...glyph.metrics,
        leftSideBearing: afterLsb,
        rightSideBearing: afterRsb,
        advanceWidth: afterAw,
        offsetX: nextOffsetX,
      },
      ...(nextComponents ? { nextComponents } : {}),
    });
  }

  return {
    proposals,
    evaluatedCount,
    skippedMarksCount,
    skippedLinkedCount,
    usedEstimatedFallback,
  };
}
