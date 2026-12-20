import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  findTransitiveDependentGlyphIds,
  syncDependentGlyphMetrics,
} from '../componentResolver';
import { propagateLinkedMetrics } from '../metricsLinking';
import type {
  FontMetrics,
  FontProject,
  GlyphComponentRef,
  GlyphDefinition,
  GlyphForm,
} from '../types';
import {
  SMART_DOT_COMPONENT_PREFIX,
  SMART_DOT_FAMILIES,
  buildMasterDotGlyph,
  extractGlyphBaseProductionName,
  findSmartDotSpecForGlyph,
  type MasterDotKind,
  type SmartDotLetterSpec,
  type SmartDotPosition,
  type SmartDotStyle,
} from './smartDotCatalogAndMasters';

export interface ApplySmartDotsOptions {
  familyId: string;
  scope: 'current_glyph' | 'family_all_forms';
  activeGlyphId?: string;
  style?: SmartDotStyle;
  dotSize?: number;
  regenerateMasters?: boolean;
}

export interface ApplySmartDotsResult {
  nextProject: FontProject;
  createdMasters: MasterDotKind[];
  updatedMasters: MasterDotKind[];
  linkedGlyphIds: string[];
  linkedProductionNames: string[];
}

function getAnatomicalDotXRatio(
  baseName: string,
  form: GlyphForm,
  width: number,
  height: number,
): number {
  const aspect = height > 1e-3 ? width / height : 1;
  if (form === 'isolated' || form === 'final') {
    if (baseName === 'feh' && aspect > 1.05) return 0.68;
    if (baseName === 'qaf' && aspect > 0.95) return 0.56;
    if (baseName === 'sheen' && aspect > 1.05) return 0.62;
    if (baseName === 'dad' && aspect > 1.05) return 0.6;
    if ((baseName === 'jeem' || baseName === 'khah') && aspect > 0.95) return 0.52;
  }
  if (
    form === 'initial' &&
    aspect > 1.1 &&
    (baseName === 'beh' ||
      baseName === 'teh' ||
      baseName === 'theh' ||
      baseName === 'noon' ||
      baseName === 'yeh')
  ) {
    return 0.58;
  }
  return 0.5;
}

export function computeSmartDotPlacement(
  targetGlyph: GlyphDefinition,
  dotMaster: GlyphDefinition,
  position: SmartDotPosition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  fontMetrics: FontMetrics,
): { offsetX: number; offsetY: number } {
  const dotBounds = computeCompositeBounds(dotMaster, glyphsById) ?? {
    minX: 0,
    minY: 0,
    maxX: 100,
    maxY: 100,
    width: 100,
    height: 100,
  };

  // Measure target glyph body bounds EXCLUDING any existing smart dot components
  const nonDotComponents = (targetGlyph.components ?? []).filter(
    (c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX),
  );
  const bodyOnlyGlyph: GlyphDefinition = {
    ...targetGlyph,
    components: nonDotComponents,
  };
  const bodyBounds = computeCompositeBounds(bodyOnlyGlyph, glyphsById);
  const clearance = Math.max(24, Math.round(fontMetrics.unitsPerEm * 0.055));
  const baseName = extractGlyphBaseProductionName(targetGlyph.productionName);

  const anchor = targetGlyph.anchors.find((a) =>
    position === 'above'
      ? a.anchorClass === 'top' || a.name === 'top'
      : a.anchorClass === 'bottom' || a.name === 'bottom',
  );

  let centerX: number;
  if (bodyBounds) {
    const xRatio = getAnatomicalDotXRatio(
      baseName,
      targetGlyph.form,
      bodyBounds.width,
      bodyBounds.height,
    );
    const rawCenterX = bodyBounds.minX + bodyBounds.width * xRatio;
    const margin = Math.min(bodyBounds.width * 0.25, dotBounds.width * 0.2);
    centerX =
      bodyBounds.width > 0
        ? Math.max(bodyBounds.minX + margin, Math.min(bodyBounds.maxX - margin, rawCenterX))
        : rawCenterX;
  } else if (anchor) {
    centerX = anchor.x;
  } else {
    centerX = targetGlyph.metrics.advanceWidth / 2;
  }

  const offsetX = Math.round(centerX - (dotBounds.minX + dotBounds.width / 2));

  let offsetY: number;
  if (position === 'above') {
    if (bodyBounds) {
      offsetY = Math.round(bodyBounds.maxY + clearance - dotBounds.minY);
    } else if (anchor) {
      offsetY = Math.round(anchor.y - dotBounds.height - clearance * 0.4);
    } else {
      offsetY = Math.round(fontMetrics.arabicBodyHeight + clearance);
    }
  } else if (
    baseName === 'jeem' &&
    (targetGlyph.form === 'isolated' || targetGlyph.form === 'final') &&
    bodyBounds &&
    bodyBounds.height > dotBounds.height * 2.1
  ) {
    // Classic Arabic Jeem (ج): dot sits centered inside the curved lower belly cavity
    const bellyCenterY = bodyBounds.minY + bodyBounds.height * 0.34;
    offsetY = Math.round(bellyCenterY - (dotBounds.minY + dotBounds.height / 2));
  } else {
    if (bodyBounds) {
      offsetY = Math.round(bodyBounds.minY - clearance - dotBounds.maxY);
    } else if (anchor) {
      offsetY = Math.round(anchor.y + clearance * 0.4);
    } else {
      offsetY = Math.round(-clearance - dotBounds.height);
    }
  }

  return { offsetX, offsetY };
}

/**
 * Re-aligns unlocked Smart Dot components (`comp_smartdot_*`) on glyphs whose
 * referenced root body changed (width, height, or Live Spine stroke), keeping dots
 * centered and collision-free while preserving `locked: true` dots and direct manual
 * nudges on the touched glyph itself.
 */
export function realignDependentSmartDots(
  glyphs: GlyphDefinition[],
  touchedGlyphIds: readonly string[] | undefined,
  fontMetrics: FontMetrics,
): GlyphDefinition[] {
  let candidateIds: Set<string>;
  if (touchedGlyphIds && touchedGlyphIds.length > 0) {
    const touchedSet = new Set(touchedGlyphIds);
    const transitive = findTransitiveDependentGlyphIds(glyphs, touchedGlyphIds);
    candidateIds = new Set(transitive.filter((id) => !touchedSet.has(id)));
    if (candidateIds.size === 0) return glyphs;
  } else {
    candidateIds = new Set(
      glyphs
        .filter((g) =>
          (g.components ?? []).some(
            (c) =>
              c.id.startsWith(SMART_DOT_COMPONENT_PREFIX) &&
              !c.locked &&
              c.visible !== false,
          ),
        )
        .map((g) => g.id),
    );
    if (candidateIds.size === 0) return glyphs;
  }

  const glyphsById = buildGlyphLookupMap(glyphs);
  const now = new Date().toISOString();
  let changed = false;

  const nextGlyphs = glyphs.map((glyph) => {
    if (!candidateIds.has(glyph.id)) return glyph;
    const comps = glyph.components ?? [];
    const hasUnlockedSmartDot = comps.some(
      (c) =>
        c.id.startsWith(SMART_DOT_COMPONENT_PREFIX) &&
        !c.locked &&
        c.visible !== false,
    );
    if (!hasUnlockedSmartDot) return glyph;

    const nonDotComps = comps.filter((c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX));
    const bodyOnlyGlyph: GlyphDefinition = { ...glyph, components: nonDotComps };
    const bodyBounds = computeCompositeBounds(bodyOnlyGlyph, glyphsById);
    if (!bodyBounds) return glyph;

    const specMatch = findSmartDotSpecForGlyph(glyph);
    let glyphChanged = false;

    const nextComponents = comps.map((comp) => {
      if (
        !comp.id.startsWith(SMART_DOT_COMPONENT_PREFIX) ||
        comp.locked ||
        comp.visible === false
      ) {
        return comp;
      }
      const dotMaster = glyphsById.get(comp.sourceGlyphId);
      if (!dotMaster) return comp;

      let position: SmartDotPosition;
      if (specMatch) {
        position = specMatch.spec.position;
      } else {
        const dotBounds = computeCompositeBounds(dotMaster, glyphsById);
        const dotMidY = dotBounds
          ? (dotBounds.minY + dotBounds.maxY) / 2 + comp.offsetY
          : comp.offsetY;
        const bodyMidY = (bodyBounds.minY + bodyBounds.maxY) / 2;
        position = dotMidY < bodyMidY ? 'below' : 'above';
      }

      const { offsetX, offsetY } = computeSmartDotPlacement(
        glyph,
        dotMaster,
        position,
        glyphsById,
        fontMetrics,
      );

      if (Math.abs(offsetX - comp.offsetX) < 1 && Math.abs(offsetY - comp.offsetY) < 1) {
        return comp;
      }

      glyphChanged = true;
      return {
        ...comp,
        offsetX,
        offsetY,
      };
    });

    if (!glyphChanged) return glyph;
    changed = true;
    return {
      ...glyph,
      components: nextComponents,
      updatedAt: now,
    };
  });

  return changed ? nextGlyphs : glyphs;
}

/**
 * Ensures reusable Arabic master dot glyphs (`nuqta1`, `nuqta2`, `nuqta3`) exist in the
 * project and links them cleanly onto matching dotted letters (active glyph or full family
 * across all positional forms) without creating duplicates on re-run.
 */
export function applySmartDotComponentsToProject(
  project: FontProject,
  options: ApplySmartDotsOptions,
): ApplySmartDotsResult {
  const family =
    SMART_DOT_FAMILIES.find((f) => f.id === options.familyId) ?? SMART_DOT_FAMILIES[0];
  const style = options.style ?? 'diamond';
  const now = new Date().toISOString();

  const targetMatches: Array<{ glyph: GlyphDefinition; spec: SmartDotLetterSpec }> = [];
  for (const glyph of project.glyphs) {
    if (options.scope === 'current_glyph' && glyph.id !== options.activeGlyphId) {
      continue;
    }
    const baseName = extractGlyphBaseProductionName(glyph.productionName);
    const spec = family.dottedLetters.find(
      (item) =>
        item.baseName === baseName &&
        (!item.forms || item.forms.includes(glyph.form)),
    );
    if (spec) {
      targetMatches.push({ glyph, spec });
    }
  }

  const requiredDotKinds = new Set<MasterDotKind>(
    targetMatches.length > 0
      ? targetMatches.map((m) => m.spec.dotKind)
      : family.dottedLetters.map((d) => d.dotKind),
  );

  const createdMasters: MasterDotKind[] = [];
  const updatedMasters: MasterDotKind[] = [];
  let nextGlyphs = [...project.glyphs];

  const masterIdByKind = new Map<MasterDotKind, string>();

  for (const kind of requiredDotKinds) {
    const existingIdx = nextGlyphs.findIndex((g) => g.productionName === kind);
    if (existingIdx === -1) {
      const created = buildMasterDotGlyph(kind, project.metrics, style, options.dotSize);
      nextGlyphs.push(created);
      masterIdByKind.set(kind, created.id);
      createdMasters.push(kind);
    } else if (options.regenerateMasters) {
      const existing = nextGlyphs[existingIdx];
      const fresh = buildMasterDotGlyph(kind, project.metrics, style, options.dotSize);
      nextGlyphs[existingIdx] = {
        ...existing,
        asset: fresh.asset,
        metrics: fresh.metrics,
        status: 'ready',
        updatedAt: now,
      };
      masterIdByKind.set(kind, existing.id);
      updatedMasters.push(kind);
    } else {
      masterIdByKind.set(kind, nextGlyphs[existingIdx].id);
    }
  }

  const glyphsById = buildGlyphLookupMap(nextGlyphs);
  const linkedGlyphIds: string[] = [];
  const linkedProductionNames: string[] = [];

  const targetById = new Map(targetMatches.map((m) => [m.glyph.id, m.spec]));

  nextGlyphs = nextGlyphs.map((glyph) => {
    const spec = targetById.get(glyph.id);
    if (!spec) return glyph;
    const masterId = masterIdByKind.get(spec.dotKind);
    if (!masterId) return glyph;
    const dotMaster = glyphsById.get(masterId);
    if (!dotMaster) return glyph;

    const { offsetX, offsetY } = computeSmartDotPlacement(
      glyph,
      dotMaster,
      spec.position,
      glyphsById,
      project.metrics,
    );

    const existingComponents = [...(glyph.components ?? [])];
    const preserved = existingComponents.filter(
      (c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX),
    );
    const smartCompId = `${SMART_DOT_COMPONENT_PREFIX}${spec.dotKind}`;
    const nextSmartRef: GlyphComponentRef = {
      id: smartCompId,
      sourceGlyphId: masterId,
      offsetX,
      offsetY,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      order: preserved.length,
      locked: false,
      visible: true,
    };

    const nextComponents = [...preserved, nextSmartRef].map((c, idx) => ({
      ...c,
      order: idx,
    }));

    linkedGlyphIds.push(glyph.id);
    linkedProductionNames.push(glyph.productionName);

    return {
      ...glyph,
      components: nextComponents,
      status: glyph.status === 'empty' ? 'imported' : glyph.status,
      updatedAt: now,
    };
  });

  const changedIds = [
    ...Array.from(masterIdByKind.values()),
    ...linkedGlyphIds,
  ];
  const syncedGlyphs =
    changedIds.length > 0
      ? propagateLinkedMetrics(syncDependentGlyphMetrics(nextGlyphs, changedIds)).glyphs
      : nextGlyphs;

  return {
    nextProject: {
      ...project,
      glyphs: syncedGlyphs,
      updatedAt: now,
    },
    createdMasters,
    updatedMasters,
    linkedGlyphIds,
    linkedProductionNames,
  };
}
