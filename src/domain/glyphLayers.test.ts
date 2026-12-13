import assert from 'node:assert/strict';
import test from 'node:test';
import {
  batchUpdateContourLayersInGraph,
  computeContourWindingInfo,
  copyForegroundToBackground,
  deleteSingleContourInGraph,
  duplicateSingleContourInGraph,
  getContourLayerMeta,
  getExportableGlyphPathData,
  getVisibleGlyphOutlineBuckets,
  glyphHasNonExportableContours,
  reorderContourInGraph,
  reverseSingleContourInGraph,
  soloContourInGraph,
  swapForegroundAndBackground,
  updateContourLayerMetaInGraph,
} from './glyphLayers';
import {
  buildDrawnGlyphPatch,
  buildEditableGraphFromGlyph,
  cycleNodeSelection,
  findClosestSegmentHit,
  selectNodesInMarquee,
  serializeGraphToGlyphAssetUpdate,
} from './nodeToolEngine';
import { resolveExportNormalizedPathsForGlyph } from './localFontCompiler';
import { sliceGraphWithLine } from './vector/vectorKnife';
import type { GlyphDefinition } from './types';

function makeTwoContourGlyph(): GlyphDefinition {
  // Contour 0: CCW square [100..300] x [100..300] (CFF outer fill)
  // Contour 1: CW hole [150..250] x [150..250] (CFF inner counter)
  const dOuter = 'M 100 100 L 300 100 L 300 300 L 100 300 Z';
  const dInner = 'M 150 150 L 150 250 L 250 250 L 250 150 Z';
  return {
    id: 'g_beh',
    productionName: 'beh-ar',
    category: 'arabic_letters',
    baseChar: 'ب',
    referenceDisplay: 'ب',
    unicode: 'U+0628',
    baseUnicode: 'U+0628',
    arabicName: 'باء',
    transliteration: 'Beh',
    joiningType: 'dual',
    form: 'isolated',
    openTypeFeature: null,
    required: true,
    status: 'imported',
    validationIssues: [],
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    metrics: {
      advanceWidth: 600,
      leftSideBearing: 100,
      rightSideBearing: 300,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    asset: {
      id: 'asset_beh',
      originalFilename: 'beh.svg',
      importedAt: '2026-01-01T00:00:00.000Z',
      rawSvg: '',
      normalizedPathData: [dOuter, dInner],
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
      boundsInFontUnits: {
        minX: 100,
        minY: 100,
        maxX: 300,
        maxY: 300,
        width: 200,
        height: 200,
      },
      warnings: [],
    },
  };
}

test('contour metadata round-trips through editable graph and glyph asset serialization', () => {
  const glyph = makeTwoContourGlyph();
  const graph = buildEditableGraphFromGlyph(glyph);
  assert.equal(graph.contours.length, 2);

  // Default graph omits contourMetadata so legacy archives stay minimal
  const defaultUpdate = serializeGraphToGlyphAssetUpdate(graph, glyph);
  assert.equal(defaultUpdate.contourMetadata, undefined);

  // Rename contour 0 and mark contour 1 as construction (non-exportable) + locked
  let edited = updateContourLayerMetaInGraph(graph, graph.contours[0].id, {
    name: 'Main Stem',
  });
  edited = updateContourLayerMetaInGraph(edited, edited.contours[1].id, {
    name: 'Helper Grid',
    locked: true,
    exportable: false,
  });

  const patch = buildDrawnGlyphPatch(edited, glyph);
  assert.ok(patch.asset?.contourMetadata);
  assert.equal(patch.asset.contourMetadata.length, 2);
  assert.equal(patch.asset.contourMetadata[0].name, 'Main Stem');
  assert.equal(patch.asset.contourMetadata[0].exportable, true);
  assert.equal(patch.asset.contourMetadata[1].name, 'Helper Grid');
  assert.equal(patch.asset.contourMetadata[1].locked, true);
  assert.equal(patch.asset.contourMetadata[1].exportable, false);

  // Rebuild graph from updated glyph and confirm metadata survived 1:1
  const updatedGlyph: GlyphDefinition = { ...glyph, ...patch };
  const rebuilt = buildEditableGraphFromGlyph(updatedGlyph);
  assert.equal(getContourLayerMeta(rebuilt.contours[0], 0).name, 'Main Stem');
  assert.equal(getContourLayerMeta(rebuilt.contours[1], 1).name, 'Helper Grid');
  assert.equal(getContourLayerMeta(rebuilt.contours[1], 1).locked, true);
  assert.equal(getContourLayerMeta(rebuilt.contours[1], 1).exportable, false);
});

test('export path filtering excludes non-exportable construction contours without mutating glyph', () => {
  const glyph = makeTwoContourGlyph();
  const graph = buildEditableGraphFromGlyph(glyph);
  const edited = updateContourLayerMetaInGraph(graph, graph.contours[1].id, {
    exportable: false,
  });
  const updatedGlyph: GlyphDefinition = {
    ...glyph,
    ...buildDrawnGlyphPatch(edited, glyph),
  };

  assert.equal(glyphHasNonExportableContours(updatedGlyph), true);

  const exportablePaths = getExportableGlyphPathData(updatedGlyph);
  assert.equal(exportablePaths.length, 1);

  const resolvedExport = resolveExportNormalizedPathsForGlyph(updatedGlyph, false, new Map());
  assert.equal(resolvedExport.length, 1);

  const buckets = getVisibleGlyphOutlineBuckets(updatedGlyph);
  assert.equal(buckets.solidPathData.length, 1);
  assert.equal(buckets.constructionPathData.length, 1);
  assert.equal(buckets.constructionCount, 1);
  assert.equal(buckets.allVisibleLocked, false);
});

test('solo, batch update, reorder, reverse winding, duplicate, and delete contour operations', () => {
  const glyph = makeTwoContourGlyph();
  const graph = buildEditableGraphFromGlyph(glyph);
  const c0 = graph.contours[0].id;
  const c1 = graph.contours[1].id;

  // Winding check: c0 is CCW (CFF outer fill), c1 is CW (CFF inner hole)
  assert.equal(computeContourWindingInfo(graph.contours[0]).role, 'fill');
  assert.equal(computeContourWindingInfo(graph.contours[1]).role, 'hole');

  // Reverse c1 winding -> flips to fill
  const reversed = reverseSingleContourInGraph(graph, c1);
  assert.equal(computeContourWindingInfo(reversed.contours[1]).role, 'fill');

  // Solo c0 hides c1; calling solo on c0 again restores all
  const soloed = soloContourInGraph(graph, c0);
  assert.equal(soloed.contours[0].layerMeta?.visible, true);
  assert.equal(soloed.contours[1].layerMeta?.visible, false);
  const unsoloed = soloContourInGraph(soloed, c0);
  assert.equal(unsoloed.contours[0].layerMeta?.visible, true);
  assert.equal(unsoloed.contours[1].layerMeta?.visible, true);

  // Batch lock all -> allVisibleLocked becomes true
  const allLocked = batchUpdateContourLayersInGraph(graph, { locked: true });
  const lockedGlyph: GlyphDefinition = { ...glyph, ...buildDrawnGlyphPatch(allLocked, glyph) };
  assert.equal(getVisibleGlyphOutlineBuckets(lockedGlyph).allVisibleLocked, true);

  // Reorder moves contour 0 down to index 1
  const named = updateContourLayerMetaInGraph(graph, c0, { name: 'Alpha' });
  const reordered = reorderContourInGraph(named, c0, 1);
  assert.equal(reordered.contours[1].layerMeta?.name, 'Alpha');

  // Duplicate contour 0 creates a 3rd contour with offset and Copy suffix
  const dup = duplicateSingleContourInGraph(named, c0, { x: 40, y: 0 });
  assert.equal(dup.graph.contours.length, 3);
  assert.equal(dup.duplicatedNodeIds.length, 4);
  assert.equal(dup.graph.contours[2].layerMeta?.name, 'Alpha Copy');
  assert.equal(dup.graph.contours[2].nodes[0].x, named.contours[0].nodes[0].x + 40);

  // Delete single contour removes only target and preserves others
  const deleted = deleteSingleContourInGraph(dup.graph, dup.duplicatedContourId!);
  assert.equal(deleted.contours.length, 2);
});

test('hidden and locked contours are ignored by segment hit, marquee, Tab cycling, and Knife slicing', () => {
  const glyph = makeTwoContourGlyph();
  let graph = buildEditableGraphFromGlyph(glyph);

  // Lock contour 0 (outer [100..300]) and hide contour 1 (inner [150..250])
  graph = updateContourLayerMetaInGraph(graph, graph.contours[0].id, { locked: true });
  graph = updateContourLayerMetaInGraph(graph, graph.contours[1].id, { visible: false });

  // Marquee over entire glyph selects 0 nodes
  const marquee = selectNodesInMarquee(graph, 0, 0, 500, 500);
  assert.equal(marquee.length, 0);

  // Tab cycling skips all locked/hidden contours
  assert.equal(cycleNodeSelection(graph, [], 1), null);

  // Segment hit on outer square edge returns null because contour 0 is locked
  assert.equal(findClosestSegmentHit(graph, { x: 200, y: 300 }, 20), null);

  // Knife slice across the entire glyph skips locked and hidden contours
  const sliced = sliceGraphWithLine(graph, { x: 50, y: 200 }, { x: 350, y: 200 });
  assert.equal(sliced.splitContourCount, 0);
  assert.equal(sliced.graph.contours.length, 2);
});

test('background sketch layer copy and swap preserve foreground geometry cleanly', () => {
  const glyph = makeTwoContourGlyph();

  const bg = copyForegroundToBackground(glyph);
  assert.ok(bg);
  assert.equal(bg.visible, true);
  assert.equal(bg.pathData.length, 2);

  // Modify foreground to a single contour, keep old 2-contour sketch in background
  const singleContourGraph = deleteSingleContourInGraph(
    buildEditableGraphFromGlyph(glyph),
    buildEditableGraphFromGlyph(glyph).contours[1].id,
  );
  const modifiedGlyph: GlyphDefinition = {
    ...glyph,
    ...buildDrawnGlyphPatch(singleContourGraph, glyph),
    backgroundLayer: bg,
  };
  assert.equal(modifiedGlyph.asset?.normalizedPathData.length, 1);

  // Swap foreground (1 contour) and background (2 contours)
  const swapPatch = swapForegroundAndBackground(modifiedGlyph);
  assert.ok(swapPatch);
  assert.equal(swapPatch.asset?.normalizedPathData.length, 2);
  assert.equal(swapPatch.backgroundLayer?.pathData.length, 1);
});
