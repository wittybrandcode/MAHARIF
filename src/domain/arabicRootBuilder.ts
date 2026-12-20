import {
  applySmartDotComponentsToProject,
  findSmartDotSpecForGlyph,
  SMART_DOT_COMPONENT_PREFIX,
  type SmartDotStyle,
} from './arabicSmartTools';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  createComponentRefId,
  detectComponentCycle,
  glyphHasResolvedArtwork,
  syncDependentGlyphMetrics,
} from './componentResolver';
import { calculateRightSideBearing } from './fontUnits';
import { propagateLinkedMetrics } from './metricsLinking';
import type {
  FontProject,
  GlyphComponentRef,
  GlyphDefinition,
} from './types';

export interface ArabicCoreRootSpec {
  /** Base production key (matches isolated productionName) */
  rootKey: string;
  labelEn: string;
  labelAr: string;
  sampleChar: string;
  /** Positional suffixes that belong to this root */
  forms: readonly ('' | '.init' | '.medi' | '.fina')[];
  /**
   * Sibling target productionNames derived from each positional form of this root.
   * For example, `beh` -> `teh`, `theh`; `beh.init` -> `teh.init`, `theh.init`, `noon.init`, `yeh.init`.
   */
  derivedSiblingsBySuffix: Partial<Record<'' | '.init' | '.medi' | '.fina', readonly string[]>>;
}

/**
 * The 18 canonical Arabic skeletal roots that generate ~85% of the Arabic glyph inventory
 * through linked components + Smart Dots + Hamza marks.
 */
export const ARABIC_CORE_ROOT_SPECS: readonly ArabicCoreRootSpec[] = [
  {
    rootKey: 'alef',
    labelEn: 'Alef',
    labelAr: 'ألف',
    sampleChar: 'ا',
    forms: ['', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['alefHamzaAbove', 'alefHamzaBelow', 'alefMadda'],
      '.fina': ['alefHamzaAbove.fina', 'alefHamzaBelow.fina', 'alefMadda.fina'],
    },
  },
  {
    rootKey: 'beh',
    labelEn: 'Beh',
    labelAr: 'باء',
    sampleChar: 'ب',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['teh', 'theh'],
      '.init': ['teh.init', 'theh.init', 'noon.init', 'yeh.init', 'yehHamza.init'],
      '.medi': ['teh.medi', 'theh.medi', 'noon.medi', 'yeh.medi', 'yehHamza.medi'],
      '.fina': ['teh.fina', 'theh.fina'],
    },
  },
  {
    rootKey: 'hah',
    labelEn: 'Hah',
    labelAr: 'حاء',
    sampleChar: 'ح',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['jeem', 'khah'],
      '.init': ['jeem.init', 'khah.init'],
      '.medi': ['jeem.medi', 'khah.medi'],
      '.fina': ['jeem.fina', 'khah.fina'],
    },
  },
  {
    rootKey: 'dal',
    labelEn: 'Dal',
    labelAr: 'دال',
    sampleChar: 'د',
    forms: ['', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['thal'],
      '.fina': ['thal.fina'],
    },
  },
  {
    rootKey: 'reh',
    labelEn: 'Reh',
    labelAr: 'راء',
    sampleChar: 'ر',
    forms: ['', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['zain'],
      '.fina': ['zain.fina'],
    },
  },
  {
    rootKey: 'seen',
    labelEn: 'Seen',
    labelAr: 'سين',
    sampleChar: 'س',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['sheen'],
      '.init': ['sheen.init'],
      '.medi': ['sheen.medi'],
      '.fina': ['sheen.fina'],
    },
  },
  {
    rootKey: 'sad',
    labelEn: 'Sad',
    labelAr: 'صاد',
    sampleChar: 'ص',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['dad'],
      '.init': ['dad.init'],
      '.medi': ['dad.medi'],
      '.fina': ['dad.fina'],
    },
  },
  {
    rootKey: 'tah',
    labelEn: 'Tah',
    labelAr: 'طاء',
    sampleChar: 'ط',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['zah'],
      '.init': ['zah.init'],
      '.medi': ['zah.medi'],
      '.fina': ['zah.fina'],
    },
  },
  {
    rootKey: 'ain',
    labelEn: 'Ain',
    labelAr: 'عين',
    sampleChar: 'ع',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['ghain'],
      '.init': ['ghain.init'],
      '.medi': ['ghain.medi'],
      '.fina': ['ghain.fina'],
    },
  },
  {
    rootKey: 'feh',
    labelEn: 'Feh',
    labelAr: 'فاء',
    sampleChar: 'ف',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {
      '.init': ['qaf.init'],
      '.medi': ['qaf.medi'],
    },
  },
  {
    rootKey: 'qaf',
    labelEn: 'Qaf (Bowl)',
    labelAr: 'قاف (كأس)',
    sampleChar: 'ق',
    forms: ['', '.fina'],
    derivedSiblingsBySuffix: {},
  },
  {
    rootKey: 'kaf',
    labelEn: 'Kaf',
    labelAr: 'كاف',
    sampleChar: 'ك',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {},
  },
  {
    rootKey: 'lam',
    labelEn: 'Lam',
    labelAr: 'لام',
    sampleChar: 'ل',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {},
  },
  {
    rootKey: 'meem',
    labelEn: 'Meem',
    labelAr: 'ميم',
    sampleChar: 'م',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {},
  },
  {
    rootKey: 'noon',
    labelEn: 'Noon (Bowl)',
    labelAr: 'نون (كأس)',
    sampleChar: 'ن',
    forms: ['', '.fina'],
    derivedSiblingsBySuffix: {},
  },
  {
    rootKey: 'heh',
    labelEn: 'Heh',
    labelAr: 'هاء',
    sampleChar: 'ه',
    forms: ['', '.init', '.medi', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['tehMarbuta'],
      '.fina': ['tehMarbuta.fina'],
    },
  },
  {
    rootKey: 'waw',
    labelEn: 'Waw',
    labelAr: 'واو',
    sampleChar: 'و',
    forms: ['', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['wawHamza'],
      '.fina': ['wawHamza.fina'],
    },
  },
  {
    rootKey: 'yeh',
    labelEn: 'Yeh (Bowl)',
    labelAr: 'ياء (كأس)',
    sampleChar: 'ي',
    forms: ['', '.fina'],
    derivedSiblingsBySuffix: {
      '': ['alefMaksura', 'yehHamza'],
      '.fina': ['alefMaksura.fina', 'yehHamza.fina'],
    },
  },
];

const CORE_ROOT_PRODUCTION_NAMES = new Set<string>(
  ARABIC_CORE_ROOT_SPECS.flatMap((spec) =>
    spec.forms.map((suffix) => `${spec.rootKey}${suffix}`),
  ),
);

/**
 * Returns true if the glyph belongs to the 18 core Arabic skeletal root forms.
 */
export function isCoreArabicRootGlyph(glyph: Pick<GlyphDefinition, 'productionName'>): boolean {
  return CORE_ROOT_PRODUCTION_NAMES.has(glyph.productionName);
}

/**
 * Returns the canonical ordered list of all sibling derivations `(sourceName -> targetName)`
 * across the 18 Arabic roots.
 */
export function getArabicSiblingDerivationPairs(): Array<{
  rootKey: string;
  sourceName: string;
  targetName: string;
}> {
  const pairs: Array<{ rootKey: string; sourceName: string; targetName: string }> = [];
  for (const spec of ARABIC_CORE_ROOT_SPECS) {
    for (const suffix of spec.forms) {
      const sourceName = `${spec.rootKey}${suffix}`;
      const targets = spec.derivedSiblingsBySuffix[suffix] ?? [];
      for (const targetName of targets) {
        pairs.push({ rootKey: spec.rootKey, sourceName, targetName });
      }
    }
  }
  return pairs;
}

export interface RootSiblingDerivationInfo {
  rootKey: string;
  labelEn: string;
  labelAr: string;
  sampleChar: string;
  sourceProductionName: string;
  targetNames: string[];
  targetIds: string[];
  emptyTargetCount: number;
  existingTargetCount: number;
}

/**
 * Returns the dotted/hamza Arabic siblings derived directly from a given root glyph slot
 * (e.g. `beh` -> `teh`, `theh`; `beh.init` -> `teh.init`, `theh.init`, `noon.init`, `yeh.init`, `yehHamza.init`).
 */
export function getRootSiblingDerivationInfo(
  project: FontProject,
  sourceProductionName: string,
): RootSiblingDerivationInfo | null {
  for (const spec of ARABIC_CORE_ROOT_SPECS) {
    for (const suffix of spec.forms) {
      const candidateName = `${spec.rootKey}${suffix}`;
      if (candidateName !== sourceProductionName) continue;
      const targets = spec.derivedSiblingsBySuffix[suffix] ?? [];
      if (targets.length === 0) return null;

      const glyphsById = buildGlyphLookupMap(project.glyphs);
      const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));
      const targetNames: string[] = [];
      const targetIds: string[] = [];
      let emptyTargetCount = 0;
      let existingTargetCount = 0;

      for (const name of targets) {
        const dst = byName.get(name);
        if (!dst) continue;
        targetNames.push(dst.productionName);
        targetIds.push(dst.id);
        if (glyphHasResolvedArtwork(dst, glyphsById)) {
          existingTargetCount += 1;
        } else {
          emptyTargetCount += 1;
        }
      }

      if (targetNames.length === 0) return null;
      return {
        rootKey: spec.rootKey,
        labelEn: spec.labelEn,
        labelAr: spec.labelAr,
        sampleChar: spec.sampleChar,
        sourceProductionName: candidateName,
        targetNames,
        targetIds,
        emptyTargetCount,
        existingTargetCount,
      };
    }
  }
  return null;
}

export interface ArabicRootProgressSummary {
  totalRootSlots: number;
  drawnRootSlots: number;
  completedRootLetters: number;
  totalRootLetters: number;
  percent: number;
  nextUndrawnRootGlyph: GlyphDefinition | null;
  siblingsReadyToGenerateCount: number;
  totalSiblingSlots: number;
}

/**
 * Computes progress across the 18 core Arabic root letters and counts how many
 * empty sibling slots can currently be auto-generated from already-drawn roots.
 */
export function computeArabicRootProgress(project: FontProject): ArabicRootProgressSummary {
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));

  let totalRootSlots = 0;
  let drawnRootSlots = 0;
  let completedRootLetters = 0;
  let nextUndrawnRootGlyph: GlyphDefinition | null = null;

  for (const spec of ARABIC_CORE_ROOT_SPECS) {
    let letterSlotCount = 0;
    let letterDrawnCount = 0;
    for (const suffix of spec.forms) {
      const slot = byName.get(`${spec.rootKey}${suffix}`);
      if (!slot) continue;
      totalRootSlots += 1;
      letterSlotCount += 1;
      if (glyphHasResolvedArtwork(slot, glyphsById)) {
        drawnRootSlots += 1;
        letterDrawnCount += 1;
      } else if (!nextUndrawnRootGlyph) {
        nextUndrawnRootGlyph = slot;
      }
    }
    if (letterSlotCount > 0 && letterDrawnCount === letterSlotCount) {
      completedRootLetters += 1;
    }
  }

  const pairs = getArabicSiblingDerivationPairs();
  let totalSiblingSlots = 0;
  let siblingsReadyToGenerateCount = 0;
  for (const pair of pairs) {
    const src = byName.get(pair.sourceName);
    const dst = byName.get(pair.targetName);
    if (!dst) continue;
    totalSiblingSlots += 1;
    if (
      src &&
      glyphHasResolvedArtwork(src, glyphsById) &&
      !glyphHasResolvedArtwork(dst, glyphsById)
    ) {
      siblingsReadyToGenerateCount += 1;
    }
  }

  return {
    totalRootSlots,
    drawnRootSlots,
    completedRootLetters,
    totalRootLetters: ARABIC_CORE_ROOT_SPECS.length,
    percent: totalRootSlots > 0 ? Math.round((drawnRootSlots / totalRootSlots) * 100) : 0,
    nextUndrawnRootGlyph,
    siblingsReadyToGenerateCount,
    totalSiblingSlots,
  };
}

export interface GenerateArabicSiblingsOptions {
  /** Only populate sibling slots that currently have no artwork (default: true). */
  overwriteEmptyOnly?: boolean;
  /** Automatically attach Smart Dot components onto dotted generated siblings (default: true). */
  attachSmartDots?: boolean;
  /** Dot style used if master nuqta glyphs need to be created (default: 'diamond'). */
  dotStyle?: SmartDotStyle;
  /** Optional filter: restrict generation to specific root keys (e.g. `['beh', 'hah']`). */
  onlyRootKeys?: string[];
  /** Optional filter: restrict generation to specific source glyph productionNames (e.g. `['beh.init']`). */
  onlySourceNames?: string[];
}

export interface GenerateArabicSiblingsResult {
  nextProject: FontProject;
  generatedGlyphIds: string[];
  generatedGlyphNames: string[];
  dottedGlyphCount: number;
  skippedExistingCount: number;
}

const HAMZA_ABOVE_TARGETS = new Set([
  'alefHamzaAbove',
  'alefHamzaAbove.fina',
  'wawHamza',
  'wawHamza.fina',
  'yehHamza',
  'yehHamza.init',
  'yehHamza.medi',
  'yehHamza.fina',
]);
const HAMZA_BELOW_TARGETS = new Set(['alefHamzaBelow', 'alefHamzaBelow.fina']);
const MADDA_ABOVE_TARGETS = new Set(['alefMadda', 'alefMadda.fina']);

/**
 * Generates empty Arabic sibling glyphs from drawn core 18-root skeletons as live
 * linked components, preserving metrics and automatically attaching Smart Dots
 * (and Hamza / Madda components when drawn).
 */
export function generateArabicSiblingsFromRoots(
  project: FontProject,
  options: GenerateArabicSiblingsOptions = {},
): GenerateArabicSiblingsResult {
  const overwriteEmptyOnly = options.overwriteEmptyOnly ?? true;
  const attachSmartDots = options.attachSmartDots ?? true;
  const dotStyle: SmartDotStyle = options.dotStyle ?? 'diamond';
  const now = new Date().toISOString();

  const initialById = buildGlyphLookupMap(project.glyphs);
  const byName = new Map(project.glyphs.map((g) => [g.productionName, g]));
  const hamzaGlyph = byName.get('hamza') ?? null;
  const hamzaHasArt = Boolean(hamzaGlyph && glyphHasResolvedArtwork(hamzaGlyph, initialById));
  const hamzaBounds =
    hamzaGlyph && hamzaHasArt ? computeCompositeBounds(hamzaGlyph, initialById) : null;

  const maddaGlyph = byName.get('maddahAbove') ?? null;
  const maddaHasArt = Boolean(maddaGlyph && glyphHasResolvedArtwork(maddaGlyph, initialById));
  const maddaBounds =
    maddaGlyph && maddaHasArt ? computeCompositeBounds(maddaGlyph, initialById) : null;

  const pairs = getArabicSiblingDerivationPairs();
  const generatedGlyphIds: string[] = [];
  const generatedGlyphNames: string[] = [];
  const generatedIdSet = new Set<string>();
  let skippedExistingCount = 0;

  const patchByTargetId = new Map<string, GlyphDefinition>();

  const onlyRootKeySet =
    options.onlyRootKeys && options.onlyRootKeys.length > 0
      ? new Set(options.onlyRootKeys)
      : null;
  const onlySourceNameSet =
    options.onlySourceNames && options.onlySourceNames.length > 0
      ? new Set(options.onlySourceNames)
      : null;

  for (const pair of pairs) {
    if (onlyRootKeySet && !onlyRootKeySet.has(pair.rootKey)) continue;
    if (onlySourceNameSet && !onlySourceNameSet.has(pair.sourceName)) continue;
    const src = byName.get(pair.sourceName);
    const dst = byName.get(pair.targetName);
    if (!src || !dst) continue;
    if (!glyphHasResolvedArtwork(src, initialById)) continue;

    const dstHasArt = glyphHasResolvedArtwork(dst, initialById);
    if (dstHasArt && overwriteEmptyOnly) {
      skippedExistingCount += 1;
      continue;
    }

    if (detectComponentCycle(initialById, dst.id, src.id)) continue;

    const srcBodyOnly: GlyphDefinition =
      src.components && src.components.some((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))
        ? {
            ...src,
            components: src.components.filter(
              (c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX),
            ),
          }
        : src;
    const srcBounds =
      computeCompositeBounds(srcBodyOnly, initialById) ??
      computeCompositeBounds(src, initialById);
    const components: GlyphComponentRef[] = [
      {
        id: createComponentRefId(),
        sourceGlyphId: src.id,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 0,
        locked: false,
        excludeSmartDots: true,
      },
    ];

    // Attach Hamza or Madda component when drawn in the project
    if (srcBounds) {
      const centerX = (srcBounds.minX + srcBounds.maxX) / 2;
      const gap = Math.max(45, Math.round(project.metrics.unitsPerEm * 0.055));

      if (HAMZA_ABOVE_TARGETS.has(dst.productionName) && hamzaGlyph && hamzaBounds) {
        const markCenterX = (hamzaBounds.minX + hamzaBounds.maxX) / 2;
        components.push({
          id: createComponentRefId(),
          sourceGlyphId: hamzaGlyph.id,
          offsetX: Math.round(centerX - markCenterX),
          offsetY: Math.round(srcBounds.maxY + gap - hamzaBounds.minY),
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
          order: 1,
          locked: false,
        });
      } else if (HAMZA_BELOW_TARGETS.has(dst.productionName) && hamzaGlyph && hamzaBounds) {
        const markCenterX = (hamzaBounds.minX + hamzaBounds.maxX) / 2;
        components.push({
          id: createComponentRefId(),
          sourceGlyphId: hamzaGlyph.id,
          offsetX: Math.round(centerX - markCenterX),
          offsetY: Math.round(srcBounds.minY - gap - hamzaBounds.maxY),
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
          order: 1,
          locked: false,
        });
      } else if (MADDA_ABOVE_TARGETS.has(dst.productionName) && maddaGlyph && maddaBounds) {
        const markCenterX = (maddaBounds.minX + maddaBounds.maxX) / 2;
        components.push({
          id: createComponentRefId(),
          sourceGlyphId: maddaGlyph.id,
          offsetX: Math.round(centerX - markCenterX),
          offsetY: Math.round(srcBounds.maxY + gap - maddaBounds.minY),
          scaleX: 1,
          scaleY: 1,
          rotationDeg: 0,
          order: 1,
          locked: false,
        });
      }
    }

    const advanceWidth = src.metrics.advanceWidth;
    const nextLsb = srcBounds ? Math.round(srcBounds.minX) : src.metrics.leftSideBearing;
    const nextRsb = srcBounds
      ? calculateRightSideBearing(advanceWidth, nextLsb, srcBounds.width)
      : src.metrics.rightSideBearing;

    patchByTargetId.set(dst.id, {
      ...dst,
      status: dst.status === 'empty' ? 'imported' : dst.status,
      components,
      metrics: {
        ...dst.metrics,
        advanceWidth,
        leftSideBearing: nextLsb,
        rightSideBearing: nextRsb,
        lsbLink: { sourceGlyphId: src.id, offset: 0 },
        rsbLink: { sourceGlyphId: src.id, offset: 0 },
      },
      anchors:
        dst.anchors.length === 0 && src.anchors.length > 0
          ? src.anchors.map((a, idx) => ({ ...a, id: `anc_gen_${dst.id}_${idx}` }))
          : dst.anchors,
      updatedAt: now,
    });
    generatedGlyphIds.push(dst.id);
    generatedGlyphNames.push(dst.productionName);
    generatedIdSet.add(dst.id);
  }

  if (generatedGlyphIds.length === 0) {
    return {
      nextProject: project,
      generatedGlyphIds: [],
      generatedGlyphNames: [],
      dottedGlyphCount: 0,
      skippedExistingCount,
    };
  }

  const updatedGlyphs = project.glyphs.map((g) => patchByTargetId.get(g.id) ?? g);
  const syncedGlyphs = syncDependentGlyphMetrics(updatedGlyphs);

  let workingProject: FontProject = {
    ...project,
    glyphs: syncedGlyphs,
    updatedAt: now,
  };

  let dottedGlyphCount = 0;

  if (attachSmartDots) {
    // Only apply Smart Dots onto the newly generated dotted siblings
    for (const targetId of generatedGlyphIds) {
      const targetGlyph = workingProject.glyphs.find((g) => g.id === targetId);
      if (!targetGlyph) continue;
      const spec = findSmartDotSpecForGlyph(targetGlyph);
      if (!spec) continue;
      const dotRes = applySmartDotComponentsToProject(workingProject, {
        familyId: spec.family.id,
        scope: 'current_glyph',
        activeGlyphId: targetGlyph.id,
        style: dotStyle,
        regenerateMasters: false,
      });
      if (dotRes.linkedGlyphIds.includes(targetGlyph.id)) {
        dottedGlyphCount += 1;
        workingProject = dotRes.nextProject;
      }
    }
  }

  // Final sync + metric link propagation pass after dots were added so bounds/bearings are exact
  workingProject = {
    ...workingProject,
    glyphs: propagateLinkedMetrics(syncDependentGlyphMetrics(workingProject.glyphs)).glyphs,
    updatedAt: now,
  };

  return {
    nextProject: workingProject,
    generatedGlyphIds,
    generatedGlyphNames,
    dottedGlyphCount,
    skippedExistingCount,
  };
}
