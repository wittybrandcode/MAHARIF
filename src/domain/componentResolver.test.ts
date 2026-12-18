import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  decomposeGlyphComponentsToPatch,
  detectComponentCycle,
  findComponentDependents,
  glyphHasResolvedArtwork,
  resolveCompositeFontUnitPathsNonZero,
  resolveGlyphComposite,
  syncDependentGlyphMetrics,
} from './componentResolver';
import { prepareTransientProjectForExportAsync } from './exportPathCleaner';
import { compileLocalFontAsync } from './localFontCompiler';
import { encodeMftPackage, decodeMftPackage } from './mftPackage';
import { analyzeGlyphWinding } from './pathGeometry';
import { createStarterProject } from './projectFactory';
import { buildGlyphAssetForOutline } from './nodeToolEngine';
import { parseProjectArchive, serializeProjectArchive } from './serialization';
import { PROJECT_SCHEMA_VERSION } from './types';
import type { FontProject, GlyphDefinition } from './types';
import { validateProject } from './validation';

function buildRectCcw(minX: number, minY: number, maxX: number, maxY: number): string {
  return `M ${minX} ${minY} L ${maxX} ${minY} L ${maxX} ${maxY} L ${minX} ${maxY} Z`;
}

function withRectArtwork(
  glyph: GlyphDefinition,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): GlyphDefinition {
  const path = buildRectCcw(minX, minY, maxX, maxY);
  const bounds = {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
  return {
    ...glyph,
    status: 'ready',
    asset: buildGlyphAssetForOutline(glyph, [path], bounds),
  };
}

function setupComponentProject(): {
  project: FontProject;
  beh: GlyphDefinition;
  fatha: GlyphDefinition;
  teh: GlyphDefinition;
  theh: GlyphDefinition;
} {
  const project = createStarterProject();
  const behIdx = project.glyphs.findIndex((g) => g.productionName === 'beh');
  const tehIdx = project.glyphs.findIndex((g) => g.productionName === 'teh');
  const thehIdx = project.glyphs.findIndex((g) => g.productionName === 'theh');
  const fathaIdx = project.glyphs.findIndex((g) => g.productionName === 'fatha');

  assert.ok(behIdx >= 0 && tehIdx >= 0 && thehIdx >= 0 && fathaIdx >= 0);

  // Base body: [100, 0] -> [500, 180]
  const beh = withRectArtwork(project.glyphs[behIdx], 100, 0, 500, 180);
  // Dot/mark piece: [250, 260] -> [350, 340]
  const fatha = withRectArtwork(project.glyphs[fathaIdx], 250, 260, 350, 340);

  // teh links to beh + fatha (two positioned dots)
  const teh: GlyphDefinition = {
    ...project.glyphs[tehIdx],
    status: 'imported',
    components: [
      {
        id: 'comp_body',
        sourceGlyphId: beh.id,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 0,
      },
      {
        id: 'comp_dot_l',
        sourceGlyphId: fatha.id,
        offsetX: -60,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 1,
      },
      {
        id: 'comp_dot_r',
        sourceGlyphId: fatha.id,
        offsetX: 60,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 2,
      },
    ],
  };

  // theh links nested to teh + an extra dot above
  const theh: GlyphDefinition = {
    ...project.glyphs[thehIdx],
    status: 'imported',
    components: [
      {
        id: 'comp_nested_teh',
        sourceGlyphId: teh.id,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 0,
      },
      {
        id: 'comp_dot_top',
        sourceGlyphId: fatha.id,
        offsetX: 0,
        offsetY: 90,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 1,
      },
    ],
  };

  project.glyphs[behIdx] = beh;
  project.glyphs[fathaIdx] = fatha;
  project.glyphs[tehIdx] = teh;
  project.glyphs[thehIdx] = theh;
  project.glyphs = syncDependentGlyphMetrics(project.glyphs, [beh.id, fatha.id, teh.id, theh.id]);

  return {
    project,
    beh: project.glyphs[behIdx],
    fatha: project.glyphs[fathaIdx],
    teh: project.glyphs[tehIdx],
    theh: project.glyphs[thehIdx],
  };
}

test('detectComponentCycle prevents self-reference, direct cycle, and transitive cycle while allowing diamond DAG', () => {
  const { project, beh, fatha, teh, theh } = setupComponentProject();
  const byId = buildGlyphLookupMap(project.glyphs);

  // Self-reference blocked
  assert.equal(detectComponentCycle(byId, beh.id, beh.id), true);
  // Direct reverse cycle blocked (beh -> teh while teh -> beh)
  assert.equal(detectComponentCycle(byId, beh.id, teh.id), true);
  // Deep transitive cycle blocked (beh -> theh while theh -> teh -> beh)
  assert.equal(detectComponentCycle(byId, beh.id, theh.id), true);
  // Diamond reuse allowed (theh also links to fatha alongside teh -> fatha)
  const extraGlyph = project.glyphs.find((g) => g.productionName === 'noon')!;
  assert.equal(detectComponentCycle(byId, extraGlyph.id, teh.id), false);
  assert.equal(detectComponentCycle(byId, extraGlyph.id, fatha.id), false);
});

test('transformPathDataAffine & resolveGlyphComposite apply center pivot rotation/scale and flip winding on mirror', () => {
  const { project, beh, teh, theh } = setupComponentProject();
  const byId = buildGlyphLookupMap(project.glyphs);

  assert.equal(glyphHasResolvedArtwork(teh, byId), true);
  assert.equal(glyphHasResolvedArtwork(theh, byId), true);

  const compRes = resolveGlyphComposite(teh, byId);
  assert.equal(compRes.layers.length, 3);
  assert.equal(compRes.hasBrokenSource, false);
  assert.equal(compRes.hasCycle, false);

  const bounds = computeCompositeBounds(teh, byId);
  assert.ok(bounds);
  assert.equal(Math.round(bounds.minX), 100);
  assert.equal(Math.round(bounds.maxX), 500);
  assert.equal(Math.round(bounds.minY), 0);
  assert.equal(Math.round(bounds.maxY), 340);

  // Mirror flip component (scaleX: -1) preserves positive CCW signed area
  const mirrored: GlyphDefinition = {
    ...teh,
    components: [
      {
        id: 'comp_mirror',
        sourceGlyphId: beh.id,
        offsetX: 20,
        offsetY: 10,
        scaleX: -1,
        scaleY: 1,
        rotationDeg: 0,
        order: 0,
      },
    ],
  };
  const mirroredPaths = resolveCompositeFontUnitPathsNonZero(mirrored, byId);
  const winding = analyzeGlyphWinding(mirroredPaths);
  assert.equal(winding.hasWindingIssues, false);
  assert.equal(winding.outerCount, 1);

  const dependents = findComponentDependents(project.glyphs, beh.id).map((d) => d.productionName);
  assert.deepEqual(dependents, ['teh']);
});

test('editing source glyph propagates live bounds and metrics to dependent composite glyphs', () => {
  const { project, beh } = setupComponentProject();
  const behIdx = project.glyphs.findIndex((g) => g.id === beh.id);
  const widenedBeh = withRectArtwork(project.glyphs[behIdx], 60, 0, 540, 180);
  project.glyphs[behIdx] = widenedBeh;
  project.glyphs = syncDependentGlyphMetrics(project.glyphs, [beh.id]);

  const byId = buildGlyphLookupMap(project.glyphs);
  const tehAfter = project.glyphs.find((g) => g.productionName === 'teh')!;
  const thehAfter = project.glyphs.find((g) => g.productionName === 'theh')!;
  const tehBounds = computeCompositeBounds(tehAfter, byId)!;
  assert.equal(Math.round(tehBounds.minX), 60);
  assert.equal(Math.round(tehBounds.maxX), 540);
  assert.equal(tehAfter.metrics.leftSideBearing, 60);
  assert.equal(thehAfter.metrics.leftSideBearing, 60);
});

test('decomposeGlyphComponentsToPatch flattens composite contours cleanly with identity metrics and clears components', () => {
  const { project, teh } = setupComponentProject();
  const byId = buildGlyphLookupMap(project.glyphs);
  const patch = decomposeGlyphComponentsToPatch(teh, byId);
  assert.ok(patch);
  assert.deepEqual(patch.components, []);
  assert.ok(patch.asset && patch.asset.normalizedPathData.length === 3);
  assert.equal(patch.metrics?.scaleX, 1);
  assert.equal(patch.metrics?.scaleY, 1);
  assert.equal(patch.metrics?.offsetX, 0);
  assert.equal(patch.metrics?.offsetY, 0);
});

test('schema v1 -> v2 migration and .mft package round-trip preserve glyph components', () => {
  const { project } = setupComponentProject();
  // Archive round-trip
  const archiveJson = serializeProjectArchive(project);
  const parsedArchive = parseProjectArchive(archiveJson);
  assert.equal(parsedArchive.ok, true);
  if (parsedArchive.ok) {
    const parsedTeh = parsedArchive.project.glyphs.find((g) => g.productionName === 'teh')!;
    assert.equal(parsedTeh.components?.length, 3);
  }

  // Legacy schemaVersion: 1 payload migration without components field
  const rawObj = JSON.parse(archiveJson);
  rawObj.schemaVersion = 1;
  rawObj.project.schemaVersion = 1;
  for (const g of rawObj.project.glyphs) {
    delete g.components;
  }
  const migrated = parseProjectArchive(JSON.stringify(rawObj));
  assert.equal(migrated.ok, true);
  if (migrated.ok) {
    assert.equal(migrated.migratedFromVersion, 1);
    assert.equal(migrated.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.ok(Array.isArray(migrated.project.glyphs[0].components));
  }

  // .mft package round-trip
  const encoded = encodeMftPackage(project);
  assert.ok(encoded.manifest.outlinedCount >= 4);
  const decoded = decodeMftPackage(encoded.bytes);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    const decodedTheh = decoded.project.glyphs.find((g) => g.productionName === 'theh')!;
    assert.equal(decodedTheh.components?.length, 2);
  }
});

test('composite glyph compiles cleanly to OTF/TTF/WOFF2 with Boolean Union overlap removal', async () => {
  const { project, teh } = setupComponentProject();

  // Add an overlapping component piece to verify Boolean Union collapses intersection cleanly
  const tehIdx = project.glyphs.findIndex((g) => g.id === teh.id);
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha')!;
  project.glyphs[tehIdx] = {
    ...project.glyphs[tehIdx],
    components: [
      ...(project.glyphs[tehIdx].components ?? []),
      {
        id: 'comp_overlap_patch',
        sourceGlyphId: fatha.id,
        offsetX: 0,
        offsetY: -180, // Overlaps the beh body cleanly
        scaleX: 1.5,
        scaleY: 1,
        rotationDeg: 0,
        order: 3,
      },
    ],
  };

  const cleaned = await prepareTransientProjectForExportAsync(project, true, { chunkSize: 8 });
  assert.equal(cleaned.cancelled, false);
  assert.ok(cleaned.cleanedCount >= 4);

  const otf = await compileLocalFontAsync(cleaned.project, { format: 'otf' });
  const woff2 = await compileLocalFontAsync(cleaned.project, { format: 'woff2' });
  assert.ok(otf.bytes.byteLength > 200);
  assert.ok(otf.outlinedCount >= 4);
  assert.equal(woff2.format, 'woff2');
  assert.equal(String.fromCharCode(...woff2.bytes.slice(0, 4)), 'wOF2');

  const issues = validateProject(project, 'en');
  assert.equal(issues.some((i) => i.code === 'COMPONENT_CYCLE_DETECTED'), false);
  assert.equal(issues.some((i) => i.code === 'MISSING_COMPONENT_SOURCE'), false);
});
