import { buildGlyphLookupMap, computeCompositeBounds } from './componentResolver';
import type { GlyphDefinition, GlyphMetrics, MetricSideLink } from './types';

export type MetricLinkSide = 'lsb' | 'rsb';

export interface ArabicMetricFamilySpec {
  id: string;
  labelEn: string;
  labelAr: string;
  masterBaseName: string;
  siblingBaseNames: readonly string[];
}

/**
 * Standard Arabic rasm families that share identical horizontal side-bearing geometry
 * across positional forms (isolated, initial, medial, final).
 */
export const ARABIC_METRIC_LINK_FAMILIES: readonly ArabicMetricFamilySpec[] = [
  {
    id: 'beh_family',
    labelEn: 'Beh family (ب ← ت ث)',
    labelAr: 'عائلة الباء (ب ← ت ث)',
    masterBaseName: 'beh',
    siblingBaseNames: ['teh', 'theh'],
  },
  {
    id: 'jeem_family',
    labelEn: 'Jeem family (ج ← ح خ)',
    labelAr: 'عائلة الجيم (ج ← ح خ)',
    masterBaseName: 'jeem',
    siblingBaseNames: ['hah', 'khah'],
  },
  {
    id: 'dal_family',
    labelEn: 'Dal family (د ← ذ)',
    labelAr: 'عائلة الدال (د ← ذ)',
    masterBaseName: 'dal',
    siblingBaseNames: ['thal'],
  },
  {
    id: 'reh_family',
    labelEn: 'Reh family (ر ← ز)',
    labelAr: 'عائلة الراء (ر ← ز)',
    masterBaseName: 'reh',
    siblingBaseNames: ['zain'],
  },
  {
    id: 'seen_family',
    labelEn: 'Seen family (س ← ش)',
    labelAr: 'عائلة السين (س ← ش)',
    masterBaseName: 'seen',
    siblingBaseNames: ['sheen'],
  },
  {
    id: 'sad_family',
    labelEn: 'Sad family (ص ← ض)',
    labelAr: 'عائلة الصاد (ص ← ض)',
    masterBaseName: 'sad',
    siblingBaseNames: ['dad'],
  },
  {
    id: 'tah_family',
    labelEn: 'Tah family (ط ← ظ)',
    labelAr: 'عائلة الطاء (ط ← ظ)',
    masterBaseName: 'tah',
    siblingBaseNames: ['zah'],
  },
  {
    id: 'ain_family',
    labelEn: 'Ain family (ع ← غ)',
    labelAr: 'عائلة العين (ع ← غ)',
    masterBaseName: 'ain',
    siblingBaseNames: ['ghain'],
  },
  {
    id: 'feh_family',
    labelEn: 'Feh family (ف ← ق)',
    labelAr: 'عائلة الفاء (ف ← ق)',
    masterBaseName: 'feh',
    siblingBaseNames: ['qaf'],
  },
];

function getLinkForSide(
  metrics: GlyphMetrics,
  side: MetricLinkSide,
): MetricSideLink | null | undefined {
  return side === 'lsb' ? metrics.lsbLink : metrics.rsbLink;
}

/**
 * Checks whether linking `targetGlyphId`'s `side` metric to `candidateSourceGlyphId`
 * is valid (source exists, not self-linking, and does not create a dependency cycle).
 */
export function canLinkGlyphMetric(
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  targetGlyphId: string,
  side: MetricLinkSide,
  candidateSourceGlyphId: string,
): boolean {
  if (!candidateSourceGlyphId || targetGlyphId === candidateSourceGlyphId) return false;
  if (!glyphsById.has(candidateSourceGlyphId)) return false;

  const visited = new Set<string>([targetGlyphId]);
  let cursor: string | undefined = candidateSourceGlyphId;

  while (cursor) {
    if (visited.has(cursor)) return false;
    visited.add(cursor);
    const current = glyphsById.get(cursor);
    if (!current) break;
    const nextLink = getLinkForSide(current.metrics, side);
    cursor = nextLink?.sourceGlyphId;
  }

  return true;
}

/**
 * Detects whether a glyph's existing `side` link participates in a cycle (e.g. from hand-edited JSON).
 */
export function hasMetricLinkCycle(
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  glyphId: string,
  side: MetricLinkSide,
): boolean {
  const start = glyphsById.get(glyphId);
  if (!start) return false;
  const firstLink = getLinkForSide(start.metrics, side);
  if (!firstLink) return false;
  return !canLinkGlyphMetric(glyphsById, glyphId, side, firstLink.sourceGlyphId);
}

/**
 * Finds all glyphs that directly reference `sourceGlyphId` via `lsbLink` or `rsbLink`.
 */
export function findMetricLinkDependents(
  glyphs: readonly GlyphDefinition[],
  sourceGlyphId: string,
): GlyphDefinition[] {
  return glyphs.filter(
    (g) =>
      g.metrics.lsbLink?.sourceGlyphId === sourceGlyphId ||
      g.metrics.rsbLink?.sourceGlyphId === sourceGlyphId,
  );
}

/**
 * Formats a concise human-readable metric link expression (e.g. `=beh`, `=beh + 10`, `=beh - 5`).
 */
export function formatMetricLinkExpression(
  link: MetricSideLink | null | undefined,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
): string | null {
  if (!link) return null;
  const src = glyphsById.get(link.sourceGlyphId);
  const name = src?.productionName ?? link.sourceGlyphId.replace(/^glyph_/, '');
  if (!link.offset) return `=${name}`;
  return link.offset > 0 ? `=${name} + ${link.offset}` : `=${name} - ${Math.abs(link.offset)}`;
}

/**
 * Returns the Arabic rasm family master match for a given glyph (preserving positional suffix
 * such as `.init`, `.medi`, `.fina`), along with all matching sibling glyphs in the project.
 */
export function findArabicMetricFamilyMatch(
  glyph: GlyphDefinition,
  glyphs: readonly GlyphDefinition[],
): {
  family: ArabicMetricFamilySpec;
  suffix: string;
  siblings: GlyphDefinition[];
} | null {
  const dotIdx = glyph.productionName.indexOf('.');
  const baseName = dotIdx === -1 ? glyph.productionName : glyph.productionName.slice(0, dotIdx);
  const suffix = dotIdx === -1 ? '' : glyph.productionName.slice(dotIdx);

  const family = ARABIC_METRIC_LINK_FAMILIES.find((f) => f.masterBaseName === baseName);
  if (!family) return null;

  const byName = new Map(glyphs.map((g) => [g.productionName, g]));
  const siblings: GlyphDefinition[] = [];
  for (const sibBase of family.siblingBaseNames) {
    const candidate = byName.get(`${sibBase}${suffix}`);
    if (candidate && candidate.id !== glyph.id) {
      siblings.push(candidate);
    }
  }

  if (siblings.length === 0) return null;
  return { family, suffix, siblings };
}

/**
 * Builds metric link update patches linking all matching Arabic family siblings
 * (same positional form) to `masterGlyph`.
 */
export function buildFamilyMetricLinkPatches(
  masterGlyph: GlyphDefinition,
  glyphs: readonly GlyphDefinition[],
  sides: { lsb?: boolean; rsb?: boolean } = { lsb: true, rsb: true },
): Array<{ glyphId: string; metrics: GlyphMetrics }> {
  const match = findArabicMetricFamilyMatch(masterGlyph, glyphs);
  if (!match) return [];
  const glyphsById = buildGlyphLookupMap(glyphs);
  const patches: Array<{ glyphId: string; metrics: GlyphMetrics }> = [];

  for (const sibling of match.siblings) {
    const nextMetrics: GlyphMetrics = { ...sibling.metrics };
    let touched = false;

    if (sides.lsb && canLinkGlyphMetric(glyphsById, sibling.id, 'lsb', masterGlyph.id)) {
      nextMetrics.lsbLink = { sourceGlyphId: masterGlyph.id, offset: 0 };
      touched = true;
    }
    if (sides.rsb && canLinkGlyphMetric(glyphsById, sibling.id, 'rsb', masterGlyph.id)) {
      nextMetrics.rsbLink = { sourceGlyphId: masterGlyph.id, offset: 0 };
      touched = true;
    }

    if (touched) {
      patches.push({ glyphId: sibling.id, metrics: nextMetrics });
    }
  }

  return patches;
}

export interface ArabicMetricFamilyMemberStatus {
  glyph: GlyphDefinition;
  isMaster: boolean;
  isActive: boolean;
  lsbLinkedToMaster: boolean;
  rsbLinkedToMaster: boolean;
  isFullyLinked: boolean;
}

export interface ArabicMetricFamilyContext {
  family: ArabicMetricFamilySpec;
  suffix: string;
  masterGlyph: GlyphDefinition;
  siblings: GlyphDefinition[];
  isActiveMaster: boolean;
  members: ArabicMetricFamilyMemberStatus[];
  linkedCount: number;
  unlinkedCount: number;
}

/**
 * Resolves the Arabic rasm metric family context for ANY member glyph — whether
 * the user is currently inspecting the master (`beh`, `beh.medi`) or one of its
 * dotted siblings (`teh`, `theh.medi`).
 */
export function resolveArabicMetricFamilyContext(
  glyph: GlyphDefinition,
  glyphs: readonly GlyphDefinition[],
): ArabicMetricFamilyContext | null {
  const dotIdx = glyph.productionName.indexOf('.');
  const baseName = dotIdx === -1 ? glyph.productionName : glyph.productionName.slice(0, dotIdx);
  const suffix = dotIdx === -1 ? '' : glyph.productionName.slice(dotIdx);

  const family = ARABIC_METRIC_LINK_FAMILIES.find(
    (f) => f.masterBaseName === baseName || f.siblingBaseNames.includes(baseName),
  );
  if (!family) return null;

  const byName = new Map(glyphs.map((g) => [g.productionName, g]));
  const masterGlyph = byName.get(`${family.masterBaseName}${suffix}`);
  if (!masterGlyph) return null;

  const siblings: GlyphDefinition[] = [];
  for (const sibBase of family.siblingBaseNames) {
    const candidate = byName.get(`${sibBase}${suffix}`);
    if (candidate && candidate.id !== masterGlyph.id) {
      siblings.push(candidate);
    }
  }
  if (siblings.length === 0) return null;

  const members: ArabicMetricFamilyMemberStatus[] = [
    {
      glyph: masterGlyph,
      isMaster: true,
      isActive: masterGlyph.id === glyph.id,
      lsbLinkedToMaster: false,
      rsbLinkedToMaster: false,
      isFullyLinked: true,
    },
    ...siblings.map((sib) => {
      const lsbLinked = sib.metrics.lsbLink?.sourceGlyphId === masterGlyph.id;
      const rsbLinked = sib.metrics.rsbLink?.sourceGlyphId === masterGlyph.id;
      return {
        glyph: sib,
        isMaster: false,
        isActive: sib.id === glyph.id,
        lsbLinkedToMaster: lsbLinked,
        rsbLinkedToMaster: rsbLinked,
        isFullyLinked: lsbLinked && rsbLinked,
      };
    }),
  ];

  const linkedCount = members.filter((m) => !m.isMaster && m.isFullyLinked).length;
  const unlinkedCount = siblings.length - linkedCount;

  return {
    family,
    suffix,
    masterGlyph,
    siblings,
    isActiveMaster: masterGlyph.id === glyph.id,
    members,
    linkedCount,
    unlinkedCount,
  };
}

/**
 * Builds metric patches unlinking all siblings in `masterGlyph`'s Arabic family
 * whose LSB/RSB links currently point to `masterGlyph`.
 */
export function buildFamilyMetricUnlinkPatches(
  masterGlyph: GlyphDefinition,
  glyphs: readonly GlyphDefinition[],
): Array<{ glyphId: string; metrics: GlyphMetrics }> {
  const match = findArabicMetricFamilyMatch(masterGlyph, glyphs);
  if (!match) return [];
  const patches: Array<{ glyphId: string; metrics: GlyphMetrics }> = [];

  for (const sibling of match.siblings) {
    const clearsLsb = sibling.metrics.lsbLink?.sourceGlyphId === masterGlyph.id;
    const clearsRsb = sibling.metrics.rsbLink?.sourceGlyphId === masterGlyph.id;
    if (!clearsLsb && !clearsRsb) continue;
    patches.push({
      glyphId: sibling.id,
      metrics: {
        ...sibling.metrics,
        ...(clearsLsb ? { lsbLink: null } : {}),
        ...(clearsRsb ? { rsbLink: null } : {}),
      },
    });
  }

  return patches;
}

/**
 * Builds one-click batch patches linking every unlinked sibling across all
 * 9 standard Arabic rasm families (and all positional suffixes) to its family master.
 */
export function buildAllArabicFamiliesLinkPatches(
  glyphs: readonly GlyphDefinition[],
): Array<{ glyphId: string; metrics: GlyphMetrics }> {
  const glyphsById = buildGlyphLookupMap(glyphs);
  const byName = new Map(glyphs.map((g) => [g.productionName, g]));
  const suffixes = ['', '.init', '.medi', '.fina'] as const;
  const patches: Array<{ glyphId: string; metrics: GlyphMetrics }> = [];

  for (const family of ARABIC_METRIC_LINK_FAMILIES) {
    for (const suffix of suffixes) {
      const masterGlyph = byName.get(`${family.masterBaseName}${suffix}`);
      if (!masterGlyph) continue;

      for (const sibBase of family.siblingBaseNames) {
        const sibling = byName.get(`${sibBase}${suffix}`);
        if (!sibling || sibling.id === masterGlyph.id) continue;

        const needsLsb =
          sibling.metrics.lsbLink?.sourceGlyphId !== masterGlyph.id &&
          canLinkGlyphMetric(glyphsById, sibling.id, 'lsb', masterGlyph.id);
        const needsRsb =
          sibling.metrics.rsbLink?.sourceGlyphId !== masterGlyph.id &&
          canLinkGlyphMetric(glyphsById, sibling.id, 'rsb', masterGlyph.id);

        if (!needsLsb && !needsRsb) continue;
        patches.push({
          glyphId: sibling.id,
          metrics: {
            ...sibling.metrics,
            ...(needsLsb ? { lsbLink: { sourceGlyphId: masterGlyph.id, offset: 0 } } : {}),
            ...(needsRsb ? { rsbLink: { sourceGlyphId: masterGlyph.id, offset: 0 } } : {}),
          },
        });
      }
    }
  }

  return patches;
}

/**
 * Propagates linked `LSB` and `RSB` values from source glyphs to dependent glyphs across
 * the entire project (supporting transitive chains up to `maxPasses` hops with cycle protection).
 *
 * When a glyph has an active `lsbLink`, its outline `offsetX` is shifted so its rendered left
 * boundary aligns cleanly with the linked LSB. Advance width is updated to keep RSB coherent.
 */
export function propagateLinkedMetrics(
  glyphs: GlyphDefinition[],
  maxPasses = 8,
): { glyphs: GlyphDefinition[]; updatedGlyphIds: string[] } {
  let working = glyphs;
  const updatedIds = new Set<string>();
  const now = new Date().toISOString();

  for (let pass = 0; pass < maxPasses; pass += 1) {
    const glyphsById = buildGlyphLookupMap(working);
    let passChanged = false;

    const nextPass = working.map((glyph) => {
      const lsbLink = glyph.metrics.lsbLink ?? null;
      const rsbLink = glyph.metrics.rsbLink ?? null;
      if (!lsbLink && !rsbLink) return glyph;

      let targetLsb: number | null = null;
      if (lsbLink && canLinkGlyphMetric(glyphsById, glyph.id, 'lsb', lsbLink.sourceGlyphId)) {
        const src = glyphsById.get(lsbLink.sourceGlyphId);
        if (src) {
          targetLsb = Math.round(src.metrics.leftSideBearing + lsbLink.offset);
        }
      }

      let targetRsb: number | null = null;
      if (rsbLink && canLinkGlyphMetric(glyphsById, glyph.id, 'rsb', rsbLink.sourceGlyphId)) {
        const src = glyphsById.get(rsbLink.sourceGlyphId);
        if (src) {
          targetRsb = Math.round(src.metrics.rightSideBearing + rsbLink.offset);
        }
      }

      if (targetLsb === null && targetRsb === null) return glyph;

      const SMART_DOT_PREFIX = 'comp_smartdot_';
      const comps = glyph.components ?? [];
      const hasSmartDotComp = comps.some((c) => c.id.startsWith(SMART_DOT_PREFIX));
      const nonDotComps = hasSmartDotComp
        ? comps.filter((c) => !c.id.startsWith(SMART_DOT_PREFIX))
        : comps;
      const hasNonDotBody = Boolean(glyph.asset) || nonDotComps.length > 0;
      const bodyOnlyBounds =
        hasSmartDotComp && hasNonDotBody
          ? computeCompositeBounds({ ...glyph, components: nonDotComps }, glyphsById)
          : null;
      const bounds = bodyOnlyBounds ?? computeCompositeBounds(glyph, glyphsById);
      const prevLsb = glyph.metrics.leftSideBearing;
      const prevRsb = glyph.metrics.rightSideBearing;
      const prevAw = glyph.metrics.advanceWidth;
      const prevOffsetX = glyph.metrics.offsetX;

      const nextLsb = targetLsb !== null ? targetLsb : prevLsb;
      const nextRsb = targetRsb !== null ? targetRsb : prevRsb;

      let nextOffsetX = prevOffsetX;
      let nextComponents = glyph.components;
      let componentsChanged = false;
      if (targetLsb !== null && bounds) {
        const deltaX = targetLsb - bounds.minX;
        if (Math.round(bounds.minX) !== targetLsb && Math.abs(deltaX) > 1e-4) {
          if (glyph.asset) {
            nextOffsetX = Number((prevOffsetX + deltaX).toFixed(2));
          }
          if (glyph.components && glyph.components.length > 0) {
            nextComponents = glyph.components.map((comp) => ({
              ...comp,
              offsetX: Number((comp.offsetX + deltaX).toFixed(2)),
            }));
            componentsChanged = true;
          }
        }
      }

      let nextAw = prevAw;
      if (bounds) {
        nextAw = Math.max(0, Math.round(nextLsb + bounds.width + nextRsb));
      } else {
        const dLsb = nextLsb - prevLsb;
        const dRsb = nextRsb - prevRsb;
        nextAw = Math.max(0, Math.round(prevAw + dLsb + dRsb));
      }

      if (
        nextLsb === prevLsb &&
        nextRsb === prevRsb &&
        nextAw === prevAw &&
        Math.abs(nextOffsetX - prevOffsetX) <= 1e-4 &&
        !componentsChanged
      ) {
        return glyph;
      }

      passChanged = true;
      updatedIds.add(glyph.id);
      return {
        ...glyph,
        ...(componentsChanged ? { components: nextComponents } : {}),
        metrics: {
          ...glyph.metrics,
          leftSideBearing: nextLsb,
          rightSideBearing: nextRsb,
          advanceWidth: nextAw,
          offsetX: nextOffsetX,
        },
        updatedAt: now,
      };
    });

    if (!passChanged) break;
    working = nextPass;
  }

  return {
    glyphs: working,
    updatedGlyphIds: Array.from(updatedIds),
  };
}
