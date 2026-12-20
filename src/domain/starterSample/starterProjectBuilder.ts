import { getCoveragePresetConfig } from '../arabicInventory';
import { computePathDataBounds } from '../componentResolver';
import {
  analyzeGlyphWinding,
  parseSubpaths,
  prepareNormalizedPathsForFontExport,
  serializeSubpaths,
  type PathSegment,
} from '../pathGeometry';
import { createFontProject } from '../projectFactory';
import type {
  Anchor,
  FontProject,
  GlyphDefinition,
  LiveSpineNode,
  LiveSpineStroke,
} from '../types';
import {
  insertMissingExtremaOnPaths,
  removeMicroContoursFromPaths,
} from '../validation/geometryInspector';
import { syncGlyphAssetLiveSpines } from '../vector/liveSpineSync';
import { unionNormalizedPaths } from '../vector/vectorBooleanOps';
import { STARTER_ALEF_REH_BLUEPRINTS } from './starterAlefRehBlueprints';
import type { SampleGlyphBlueprint, SampleStrokeSpec } from './starterBlueprintTypes';
import { STARTER_LAM_HEH_BLUEPRINTS } from './starterLamHehBlueprints';
import { STARTER_SEEN_KAF_BLUEPRINTS } from './starterSeenKafBlueprints';
import { STARTER_WAW_MARKS_BLUEPRINTS } from './starterWawMarksBlueprints';

export const SAMPLE_DEMO_FAMILY_NAME = 'Maharif Starter';
export const SAMPLE_DEMO_STYLE_NAME = 'Regular';

/**
 * Curated calligraphic Arabic blueprints (1000 UPM, baseline=0, ascender=820, descender=-260).
 * Covers enough connected positional forms, diacritics, and Lam-Alef ligatures to type
 * authentic Arabic proof words ("سلام", "محارف", "نور", "بسم", "كتاب", "لا") right away.
 */
const SAMPLE_GLYPH_BLUEPRINTS: Record<string, SampleGlyphBlueprint> = {
  ...STARTER_ALEF_REH_BLUEPRINTS,
  ...STARTER_SEEN_KAF_BLUEPRINTS,
  ...STARTER_LAM_HEH_BLUEPRINTS,
  ...STARTER_WAW_MARKS_BLUEPRINTS,
};

function buildLiveSpine(
  glyphKey: string,
  index: number,
  spec: SampleStrokeSpec,
): LiveSpineStroke {
  const rawNodes: LiveSpineNode[] = spec.pts.map((p, idx) => ({
    id: `${glyphKey}_sp${index}_n${idx}`,
    x: p.x,
    y: p.y,
    handleIn: p.hi ? { x: p.hi[0], y: p.hi[1] } : null,
    handleOut: p.ho ? { x: p.ho[0], y: p.ho[1] } : null,
    nodeType: p.type ?? (p.hi || p.ho ? 'smooth' : 'corner'),
  }));

  // Collapse coincident closing node on closed loops so no zero-length degenerate closing segment is produced
  const nodes = [...rawNodes];
  if (spec.closed && nodes.length >= 3) {
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) < 1e-3) {
      nodes[0] = {
        ...first,
        handleIn: first.handleIn ?? last.handleIn,
      };
      nodes.pop();
    }
  }

  const width = spec.width ?? 68;
  const half = Math.round(width / 2);

  return {
    id: `${glyphKey}_spine_${index}`,
    name: `${glyphKey} stroke ${index + 1}`,
    nodes,
    closed: spec.closed ?? false,
    mode: spec.widthMode ?? 'calligraphic',
    baseWidth: width,
    baseAngleDeg: spec.nibAngleDeg ?? 38,
    baseContrast: spec.nibMinRatio ?? 0.34,
    startCap: spec.startCap ?? 'chisel',
    endCap: spec.endCap ?? 'chisel',
    fitTolerance: 2,
    visible: true,
    locked: false,
    exportable: true,
    widthStops: [
      { id: `${glyphKey}_sp${index}_w0`, position: 0, widthLeft: half, widthRight: half },
      { id: `${glyphKey}_sp${index}_w1`, position: 1, widthLeft: half, widthRight: half },
    ],
  };
}

function roundExpandedPathsToIntegers(paths: string[]): string[] {
  return paths.map((d) => {
    const parsed = parseSubpaths(d);
    if (parsed.length === 0) return d;
    const rounded = parsed.map((sp) => ({
      startX: Math.round(sp.startX),
      startY: Math.round(sp.startY),
      closed: sp.closed,
      segments: sp.segments.map((seg): PathSegment => {
        if (seg.type === 'L') return { type: 'L', x: Math.round(seg.x), y: Math.round(seg.y) };
        if (seg.type === 'Q') {
          return {
            type: 'Q',
            cx: Math.round(seg.cx),
            cy: Math.round(seg.cy),
            x: Math.round(seg.x),
            y: Math.round(seg.y),
          };
        }
        return {
          type: 'C',
          x1: Math.round(seg.x1),
          y1: Math.round(seg.y1),
          x2: Math.round(seg.x2),
          y2: Math.round(seg.y2),
          x: Math.round(seg.x),
          y: Math.round(seg.y),
        };
      }),
    }));
    return serializeSubpaths(rounded);
  });
}

function polishStarterExpandedOutline(paths: string[]): string[] {
  if (paths.length === 0) return paths;
  let working = paths;

  // Merge overlapping multi-stroke contours cleanly while preserving liveSpines for non-destructive editing
  const windingBefore = analyzeGlyphWinding(working);
  const overlapBefore = windingBefore.overlappingContourCount + windingBefore.selfIntersectingCount;
  if (overlapBefore > 0) {
    const merged = unionNormalizedPaths(working);
    if (merged.normalizedPathData.length > 0) {
      const windingAfter = analyzeGlyphWinding(merged.normalizedPathData);
      const overlapAfter = windingAfter.overlappingContourCount + windingAfter.selfIntersectingCount;
      if (overlapAfter < overlapBefore) {
        working = merged.normalizedPathData;
      }
    }
  }

  const microRemoved = removeMicroContoursFromPaths(working);
  if (microRemoved.removedCount > 0 && microRemoved.normalizedPathData.length > 0) {
    working = microRemoved.normalizedPathData;
  }

  for (let pass = 0; pass < 2; pass += 1) {
    const extrema = insertMissingExtremaOnPaths(working);
    if (extrema.addedExtremaCount > 0 && extrema.normalizedPathData.length > 0) {
      working = roundExpandedPathsToIntegers(extrema.normalizedPathData);
    } else {
      working = roundExpandedPathsToIntegers(working);
      break;
    }
  }

  const prepared = prepareNormalizedPathsForFontExport(working);
  if (prepared.normalizedPathData.length > 0) {
    working = roundExpandedPathsToIntegers(prepared.normalizedPathData);
  }
  return working;
}

function applyBlueprintToGlyph(glyph: GlyphDefinition, bp: SampleGlyphBlueprint): GlyphDefinition {
  const spines = bp.strokes.map((spec, idx) => buildLiveSpine(glyph.productionName, idx, spec));
  const synced = syncGlyphAssetLiveSpines(glyph, spines);
  const anchors: Anchor[] = [];

  if (bp.topAnchor) {
    anchors.push({
      id: `${glyph.id}_anc_top`,
      name: 'top',
      anchorClass: 'top',
      x: bp.topAnchor.x,
      y: bp.topAnchor.y,
    });
  }
  if (bp.bottomAnchor) {
    anchors.push({
      id: `${glyph.id}_anc_bottom`,
      name: 'bottom',
      anchorClass: 'bottom',
      x: bp.bottomAnchor.x,
      y: bp.bottomAnchor.y,
    });
  }
  if (bp.markAnchor) {
    anchors.push({
      id: `${glyph.id}_anc_${bp.markAnchor.anchorClass}`,
      name: bp.markAnchor.anchorClass === 'mark_top' ? '_top' : '_bottom',
      anchorClass: bp.markAnchor.anchorClass,
      x: bp.markAnchor.x,
      y: bp.markAnchor.y,
    });
  }

  let polishedAsset = synced.asset;
  let nextLsb = synced.metrics.leftSideBearing;
  let nextRsb = synced.metrics.rightSideBearing;

  if (polishedAsset && polishedAsset.normalizedPathData.length > 0) {
    const cleanPaths = polishStarterExpandedOutline(polishedAsset.normalizedPathData);
    const cleanBounds = computePathDataBounds(cleanPaths) ?? polishedAsset.boundsInFontUnits;
    polishedAsset = {
      ...polishedAsset,
      normalizedPathData: cleanPaths,
      fillRule: 'nonzero',
      boundsInFontUnits: cleanBounds,
      warnings: [],
    };
    nextLsb = Math.round(cleanBounds.minX);
    nextRsb = Math.round(bp.advanceWidth - cleanBounds.maxX);
  }

  return {
    ...glyph,
    required: true,
    status: 'ready',
    asset: polishedAsset,
    metrics: {
      ...synced.metrics,
      advanceWidth: bp.advanceWidth,
      leftSideBearing: nextLsb,
      rightSideBearing: nextRsb,
    },
    anchors,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Creates a ready-to-explore Arabic Starter Sample project populated with genuine
 * editable Live Spine calligraphic outlines, mark anchors, Lam-Alef ligatures,
 * and kerning pairs so designers can edit, preview with HarfBuzz, and export
 * working OTF/TTF/WOFF2 binaries immediately.
 */
export function createSampleDemoFontProject(): FontProject {
  const coverage = getCoveragePresetConfig('standard_arabic');
  coverage.diacritics = true;
  coverage.ligatures = true;
  coverage.punctuation = true;

  const project = createFontProject({
    familyName: SAMPLE_DEMO_FAMILY_NAME,
    styleName: SAMPLE_DEMO_STYLE_NAME,
    designer: 'MAHARIF Studio',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage,
  });

  project.metadata.description =
    'Interactive Arabic starter typeface featuring editable Live Spine outlines, positional forms, Lam-Alef ligatures, mark anchors, and kerning pairs. Try typing "سلام محارف نور كتاب لا" in Shaping & Preview or export OTF/TTF immediately.';
  project.metadata.license = 'SIL Open Font License 1.1 (Sample)';

  project.glyphs = project.glyphs.map((glyph) => {
    const bp = SAMPLE_GLYPH_BLUEPRINTS[glyph.productionName];
    if (!bp) {
      if (glyph.productionName === 'space') {
        return {
          ...glyph,
          required: true,
          status: 'ready',
          metrics: { ...glyph.metrics, advanceWidth: 260 },
        };
      }
      // Keep undrawn showcase slots open for 1-Click Sibling Generation without blocking starter export
      return {
        ...glyph,
        required: false,
      };
    }
    return applyBlueprintToGlyph(glyph, bp);
  });

  project.kerningPairs = [
    { id: 'kern_sample_1', rightGlyph: 'reh', leftGlyph: 'alef', value: -36 },
    { id: 'kern_sample_2', rightGlyph: 'waw', leftGlyph: 'alef', value: -30 },
    { id: 'kern_sample_3', rightGlyph: 'dal', leftGlyph: 'alef', value: -24 },
  ];

  return project;
}

export const SAMPLE_DEMO_GLYPH_NAMES = Object.keys(SAMPLE_GLYPH_BLUEPRINTS);
