import { generateArabicGlyphInventory, getCoveragePresetConfig } from './arabicInventory';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from './componentResolver';
import {
  createDefaultFontMetrics,
  createDefaultSnapPreferences,
  createMetricsForTemplate,
} from './fontUnits';
import { NewProjectInputSchema, type NewProjectInput } from './schemas';
import {
  PROJECT_SCHEMA_VERSION,
  type FontProject,
  type GlyphDefinition,
  type GlyphStatus,
} from './types';

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export interface CreateProjectDefaults {
  defaultShowGrid?: boolean;
  defaultGridSpacing?: number;
}

export function createFontProject(
  rawInput: NewProjectInput,
  defaults?: CreateProjectDefaults,
): FontProject {
  const input = NewProjectInputSchema.parse(rawInput);
  const now = new Date().toISOString();
  const metrics = input.templateId
    ? createMetricsForTemplate(input.templateId, input.customMetrics, input.unitsPerEm)
    : input.customMetrics
      ? { ...input.customMetrics }
      : createDefaultFontMetrics(input.unitsPerEm);
  const resolvedUnitsPerEm = metrics.unitsPerEm;
  const glyphs = generateArabicGlyphInventory(input.coverage, metrics, now);
  const baseSnap = createDefaultSnapPreferences(resolvedUnitsPerEm);
  const snapPreferences = {
    ...baseSnap,
    ...(typeof defaults?.defaultShowGrid === 'boolean'
      ? { showGrid: defaults.defaultShowGrid }
      : {}),
    ...(typeof defaults?.defaultGridSpacing === 'number' && defaults.defaultGridSpacing > 0
      ? { gridSpacing: defaults.defaultGridSpacing }
      : {}),
  };

  return {
    id: generateId('proj'),
    schemaVersion: PROJECT_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    archived: false,
    metadata: {
      familyName: input.familyName,
      styleName: input.styleName,
      designer: input.designer,
      foundry: input.foundry,
      version: input.version,
      copyright: '',
      license: '',
      description: '',
    },
    metrics,
    coverage: input.coverage,
    glyphs,
    userGuides: [],
    snapPreferences,
    shapingConfig: {
      preset:
        input.coverage.diacritics && input.coverage.ligatures
          ? 'editorial_arabic'
          : 'standard_arabic',
      enablePositionalForms: true,
      enableMandatoryLamAlef: input.coverage.ligatures,
      enableMarkToBase: input.coverage.diacritics,
      enableMarkToMark: input.coverage.diacritics,
      enableCursiveAttachment: false,
      enableStylisticAlternates: input.coverage.alternates,
      enableAccessAllAlternates: true,
      enableContextualAlternates: true,
      enableDiscretionaryLigatures: true,
      customLigatures: [],
      contextualRules: [],
      stylisticSetLabels: {},
    },
    exportConfig: {
      removeOverlapsOnExport: true,
      enableScreenHinting: true,
    },
    kerningPairs: [],
    kerningClasses: [],
    buildJobs: [],
  };
}

export function duplicateFontProject(source: FontProject, newFamilyName?: string): FontProject {
  const now = new Date().toISOString();
  const cloned: FontProject = structuredClone(source);
  cloned.id = generateId('proj');
  cloned.createdAt = now;
  cloned.updatedAt = now;
  cloned.archived = false;
  cloned.metadata.familyName = newFamilyName?.trim() || `${source.metadata.familyName} Copy`;
  cloned.buildJobs = [];
  return cloned;
}

/**
 * Deterministic starter project seeded on first launch so designers can immediately
 * inspect a real Arabic Extended inventory without creating a project first.
 * All glyph slots remain honestly Empty until SVG artwork is imported in Phase 2.
 */
export function createStarterProject(): FontProject {
  const project = createFontProject({
    familyName: 'Noor Naskh',
    styleName: 'Regular',
    designer: 'Studio Specimen',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage: getCoveragePresetConfig('arabic_extended'),
  });
  project.id = 'proj_starter_noor_naskh';
  project.metadata.description =
    'Starter Arabic Extended project (UPM 1000) initialized with joining-aware positional slots, Hamza variants, diacritics, Arabic-Indic numerals, punctuation, and mandatory Lam-Alef ligatures.';
  return project;
}

export interface ProjectProgressSummary {
  total: number;
  requiredTotal: number;
  counts: Record<GlyphStatus, number>;
  requiredReady: number;
  percentReady: number;
}

export function computeProjectProgress(project: FontProject): ProjectProgressSummary {
  const counts: Record<GlyphStatus, number> = {
    empty: 0,
    imported: 0,
    needs_review: 0,
    invalid: 0,
    ready: 0,
  };

  let requiredTotal = 0;
  let requiredReady = 0;

  for (const glyph of project.glyphs) {
    counts[glyph.status] += 1;
    if (glyph.required) {
      requiredTotal += 1;
      if (glyph.status === 'ready') {
        requiredReady += 1;
      }
    }
  }

  const percentReady =
    requiredTotal === 0 ? 0 : Math.round((requiredReady / requiredTotal) * 100);

  return {
    total: project.glyphs.length,
    requiredTotal,
    counts,
    requiredReady,
    percentReady,
  };
}

/**
 * Selects up to `maxCount` representative outlined glyphs for the Projects Dashboard live vector strip.
 * Prioritizes primary Arabic letters/ligatures over diacritic marks and space.
 */
export function getProjectPreviewGlyphs(
  project: FontProject,
  maxCount = 6,
): GlyphDefinition[] {
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const outlined = project.glyphs.filter(
    (g) => glyphHasResolvedArtwork(g, glyphsById) && g.productionName !== 'space',
  );
  if (outlined.length === 0) return [];

  const nonMarks = outlined.filter((g) => g.form !== 'mark');
  const marks = outlined.filter((g) => g.form === 'mark');
  return [...nonMarks, ...marks].slice(0, Math.max(1, maxCount));
}
