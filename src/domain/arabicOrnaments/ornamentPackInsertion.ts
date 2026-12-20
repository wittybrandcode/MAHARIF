import { computePathDataBounds, transformPathDataAffine } from '../componentResolver';
import { prepareNormalizedPathsForFontExport } from '../pathGeometry';
import type {
  CustomLigatureRule,
  FontProject,
  GlyphAsset,
  GlyphDefinition,
} from '../types';
import { ALL_ORNAMENT_TEMPLATES } from './ornamentTemplateCatalog';
import type { OrnamentTemplateSpec, TemplateInsertMode } from './ornamentTypesAndBuilders';

export interface TemplateProjectStatus {
  inserted: boolean;
  hasArtwork: boolean;
  glyphId: string | null;
}

export function getTemplateInsertionStatusMap(
  project: FontProject,
): Record<string, TemplateProjectStatus> {
  const byProdName = new Map<string, GlyphDefinition>();
  const byUnicode = new Map<string, GlyphDefinition>();
  for (const g of project.glyphs) {
    byProdName.set(g.productionName, g);
    if (g.unicode) byUnicode.set(g.unicode.toUpperCase(), g);
  }

  const out: Record<string, TemplateProjectStatus> = {};
  for (const tpl of ALL_ORNAMENT_TEMPLATES) {
    const existing =
      byProdName.get(tpl.productionName) ??
      (tpl.unicode ? byUnicode.get(tpl.unicode.toUpperCase()) : undefined) ??
      null;
    out[tpl.id] = {
      inserted: Boolean(existing),
      hasArtwork: Boolean(
        existing &&
          ((existing.asset && existing.asset.normalizedPathData.length > 0) ||
            (existing.components && existing.components.length > 0)),
      ),
      glyphId: existing?.id ?? null,
    };
  }
  return out;
}

function buildStarterAssetForTemplate(
  tpl: OrnamentTemplateSpec,
  unitsPerEm: number,
  timestamp: string,
): { asset: GlyphAsset; advanceWidth: number; lsb: number; rsb: number } | null {
  if (!tpl.starterPaths1000 || tpl.starterPaths1000.length === 0) return null;
  const scale = unitsPerEm / 1000;
  const scaled =
    Math.abs(scale - 1) > 1e-4
      ? transformPathDataAffine([...tpl.starterPaths1000], {
          offsetX: 0,
          offsetY: 0,
          scaleX: scale,
          scaleY: scale,
        })
      : [...tpl.starterPaths1000];

  const prepared = prepareNormalizedPathsForFontExport(scaled);
  const paths = prepared.normalizedPathData.length > 0 ? prepared.normalizedPathData : scaled;
  const bounds = computePathDataBounds(paths);
  if (!bounds) return null;

  const advanceWidth = Math.max(100, Math.round(tpl.advanceWidth1000 * scale));
  const lsb = Math.round(bounds.minX);
  const rsb = Math.round(advanceWidth - bounds.maxX);

  const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${advanceWidth} ${unitsPerEm}">${paths
    .map((d) => `<path d="${d}" fill="currentColor" fill-rule="nonzero" />`)
    .join('')}</svg>`;

  return {
    advanceWidth,
    lsb,
    rsb,
    asset: {
      id: `asset_tpl_${tpl.productionName}`,
      originalFilename: `${tpl.productionName}.svg`,
      rawSvg,
      normalizedPathData: paths,
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: advanceWidth, height: unitsPerEm },
      boundsInFontUnits: bounds,
      warnings: [],
      importedAt: timestamp,
    },
  };
}

export interface InsertTemplatePackResult {
  project: FontProject;
  insertedGlyphIds: string[];
  skippedExistingIds: string[];
  addedLigatureRuleCount: number;
}

/**
 * Inserts selected ornament/honorific/symbol templates into `project` without ever
 * overwriting or modifying existing drawn glyphs. Automatically scales starter vectors
 * to project UPM, updates optional coverage flags (`ornaments`/`symbols`), and registers
 * OpenType `dlig` custom rules for non-Unicode calligraphic ligature templates.
 */
export function insertTemplatePackIntoProject(
  project: FontProject,
  templateIds: readonly string[],
  mode: TemplateInsertMode = 'starter_vector',
  timestamp = new Date().toISOString(),
): InsertTemplatePackResult {
  const wantedSet = new Set(templateIds);
  const selectedSpecs = ALL_ORNAMENT_TEMPLATES.filter((t) => wantedSet.has(t.id));

  const existingByName = new Set(project.glyphs.map((g) => g.productionName));
  const existingByUnicode = new Set(
    project.glyphs.filter((g) => g.unicode).map((g) => g.unicode!.toUpperCase()),
  );

  const newGlyphs: GlyphDefinition[] = [];
  const insertedGlyphIds: string[] = [];
  const skippedExistingIds: string[] = [];
  const nextCustomLigatures: CustomLigatureRule[] = [
    ...(project.shapingConfig.customLigatures ?? []),
  ];
  let addedLigatureRuleCount = 0;

  let hasOrnaments = Boolean(project.coverage.ornaments);
  let hasSymbols = Boolean(project.coverage.symbols);
  let enableDlig = project.shapingConfig.enableDiscretionaryLigatures ?? true;

  const scale = project.metrics.unitsPerEm / 1000;

  for (const tpl of selectedSpecs) {
    const alreadyExists =
      existingByName.has(tpl.productionName) ||
      (tpl.unicode !== null && existingByUnicode.has(tpl.unicode.toUpperCase()));

    if (alreadyExists) {
      skippedExistingIds.push(tpl.id);
      continue;
    }

    const builtStarter =
      mode === 'starter_vector'
        ? buildStarterAssetForTemplate(tpl, project.metrics.unitsPerEm, timestamp)
        : null;

    const advanceWidth = builtStarter
      ? builtStarter.advanceWidth
      : Math.max(100, Math.round(tpl.advanceWidth1000 * scale));
    const lsb = builtStarter ? builtStarter.lsb : project.metrics.defaultSideBearing;
    const rsb = builtStarter ? builtStarter.rsb : project.metrics.defaultSideBearing;

    const glyphId = `glyph_tpl_${tpl.productionName}`;
    const slot: GlyphDefinition = {
      id: glyphId,
      productionName: tpl.productionName,
      category: tpl.category,
      baseChar: tpl.baseChar,
      referenceDisplay: tpl.referenceDisplay,
      unicode: tpl.unicode,
      baseUnicode: tpl.unicode,
      ...(tpl.ligatureRuleComponents
        ? { ligatureComponents: [...tpl.ligatureRuleComponents] }
        : {}),
      arabicName: tpl.arabicName,
      transliteration: tpl.transliteration,
      joiningType: tpl.form === 'ligature' ? 'ligature' : 'non_joining',
      form: tpl.form,
      openTypeFeature: tpl.openTypeFeature,
      required: false,
      status: builtStarter ? 'ready' : 'empty',
      asset: builtStarter ? builtStarter.asset : null,
      components: [],
      metrics: {
        advanceWidth,
        leftSideBearing: lsb,
        rightSideBearing: rsb,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        lockAspectRatio: true,
      },
      anchors: [],
      guides: [],
      pinnedRulers: [],
      validationIssues: [],
      notes: '',
      updatedAt: timestamp,
    };

    newGlyphs.push(slot);
    insertedGlyphIds.push(glyphId);
    existingByName.add(tpl.productionName);
    if (tpl.unicode) existingByUnicode.add(tpl.unicode.toUpperCase());

    if (tpl.category === 'ornaments') hasOrnaments = true;
    if (tpl.category === 'symbols') hasSymbols = true;

    // Register GSUB custom ligature rule for non-Unicode dlig calligraphic templates
    if (
      tpl.openTypeFeature === 'dlig' &&
      tpl.ligatureRuleComponents &&
      tpl.ligatureRuleComponents.length >= 2
    ) {
      const ruleExists = nextCustomLigatures.some(
        (r) => r.replacementGlyphName === tpl.productionName,
      );
      if (!ruleExists) {
        nextCustomLigatures.push({
          id: `rule_tpl_${tpl.productionName}`,
          featureTag: 'dlig',
          components: [...tpl.ligatureRuleComponents],
          replacementGlyphName: tpl.productionName,
          enabled: true,
        });
        addedLigatureRuleCount += 1;
        enableDlig = true;
      }
    }
  }

  if (newGlyphs.length === 0) {
    return {
      project,
      insertedGlyphIds: [],
      skippedExistingIds,
      addedLigatureRuleCount: 0,
    };
  }

  return {
    project: {
      ...project,
      coverage: {
        ...project.coverage,
        ornaments: hasOrnaments,
        symbols: hasSymbols,
      },
      shapingConfig: {
        ...project.shapingConfig,
        enableDiscretionaryLigatures: enableDlig,
        customLigatures: nextCustomLigatures,
      },
      glyphs: [...project.glyphs, ...newGlyphs],
      updatedAt: timestamp,
    },
    insertedGlyphIds,
    skippedExistingIds,
    addedLigatureRuleCount,
  };
}
