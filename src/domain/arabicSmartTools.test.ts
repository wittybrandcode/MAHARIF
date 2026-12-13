import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applySmartDotComponentsToProject,
  buildMasterDotGlyph,
  computeLiveJoiningDiagnostics,
  computeMarkCloudOverlay,
  detectSmartDotFamilyForGlyph,
  SMART_DOT_COMPONENT_PREFIX,
  SMART_DOT_FAMILIES,
} from './arabicSmartTools';
import { buildGlyphLookupMap, resolveGlyphComposite } from './componentResolver';
import { compileLocalFont } from './localFontCompiler';
import { createStarterProject } from './projectFactory';
import { FontProjectSchema, GlyphDefinitionSchema } from './schemas';
import type { FontProject, GlyphDefinition } from './types';

function makeRectAsset(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): NonNullable<GlyphDefinition['asset']> {
  const path = `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2} L ${x1} ${y2} Z`;
  return {
    id: `asset_rect_${x1}_${y1}_${x2}_${y2}`,
    originalFilename: 'rect.svg',
    importedAt: new Date().toISOString(),
    rawSvg: `<svg><path d="${path}"/></svg>`,
    normalizedPathData: [path],
    fillRule: 'nonzero',
    viewBox: { x: x1, y: y1, width: Math.max(1, x2 - x1), height: Math.max(1, y2 - y1) },
    boundsInFontUnits: {
      minX: x1,
      minY: y1,
      maxX: x2,
      maxY: y2,
      width: Math.max(0, x2 - x1),
      height: Math.max(0, y2 - y1),
    },
    warnings: [],
  };
}

function patchGlyph(
  project: FontProject,
  productionName: string,
  updater: (g: GlyphDefinition) => GlyphDefinition,
): FontProject {
  return {
    ...project,
    glyphs: project.glyphs.map((g) => (g.productionName === productionName ? updater(g) : g)),
  };
}

test('Mark Cloud renders all 8 Arabic diacritics clear above/below when anchors are well placed', () => {
  let project = createStarterProject();
  project = patchGlyph(project, 'beh', (g) => ({
    ...g,
    asset: makeRectAsset(60, 0, 540, 260),
    metrics: {
      ...g.metrics,
      advanceWidth: 600,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
    anchors: [
      { id: 'anc_top', name: 'top', anchorClass: 'top', x: 300, y: 420 },
      { id: 'anc_bot', name: 'bottom', anchorClass: 'bottom', x: 300, y: -140 },
    ],
  }));

  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const result = computeMarkCloudOverlay(beh, project);

  assert.equal(result.applicable, true);
  assert.equal(result.items.length, 8);
  assert.equal(result.topAnchor.estimated, false);
  assert.equal(result.bottomAnchor.estimated, false);
  assert.equal(result.collisionCount, 0);
  assert.ok((result.minClearance ?? 0) > 60, `Expected clear positive gap, got ${result.minClearance}`);
});

test('Mark Cloud detects collisions immediately when top anchor drops into glyph outline', () => {
  let project = createStarterProject();
  project = patchGlyph(project, 'beh', (g) => ({
    ...g,
    asset: makeRectAsset(60, 0, 540, 320),
    metrics: {
      ...g.metrics,
      advanceWidth: 600,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
    },
    anchors: [
      { id: 'anc_top', name: 'top', anchorClass: 'top', x: 300, y: 180 },
      { id: 'anc_bot', name: 'bottom', anchorClass: 'bottom', x: 300, y: -160 },
    ],
  }));

  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const result = computeMarkCloudOverlay(beh, project);

  assert.equal(result.applicable, true);
  assert.ok(result.collisionCount >= 4, `Expected top marks to collide, got ${result.collisionCount}`);
  assert.ok((result.minClearance ?? 0) < 0, `Expected negative clearance on collision, got ${result.minClearance}`);
  const fatha = result.items.find((i) => i.productionName === 'fatha');
  assert.equal(fatha?.colliding, true);
});

test('Mark Cloud uses real drawn project diacritic paths when available and skips mark glyphs', () => {
  let project = createStarterProject();
  project = patchGlyph(project, 'fatha', (g) => ({
    ...g,
    asset: makeRectAsset(40, 20, 200, 70),
    metrics: { ...g.metrics, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
    anchors: [{ id: 'm_top', name: '_top', anchorClass: 'mark_top', x: 120, y: 0 }],
  }));

  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const cloudOnBeh = computeMarkCloudOverlay(beh, project);
  const fathaItem = cloudOnBeh.items.find((i) => i.productionName === 'fatha');
  assert.ok(fathaItem);
  assert.equal(fathaItem.isFallback, false);

  const fathaGlyph = project.glyphs.find((g) => g.productionName === 'fatha')!;
  const cloudOnMark = computeMarkCloudOverlay(fathaGlyph, project);
  assert.equal(cloudOnMark.applicable, false);
  assert.equal(cloudOnMark.items.length, 0);
});

test('Live Joining diagnostics detect gap, Kashida step mismatch, and clean overlap', () => {
  let project = createStarterProject();
  // Prepare a medial glyph and its right/left neighbors
  project = patchGlyph(project, 'beh.init', (g) => ({
    ...g,
    asset: makeRectAsset(-10, 0, 420, 90),
    metrics: { ...g.metrics, advanceWidth: 460, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
    anchors: [],
  }));
  project = patchGlyph(project, 'beh.fina', (g) => ({
    ...g,
    asset: makeRectAsset(40, 0, 510, 90),
    metrics: { ...g.metrics, advanceWidth: 500, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
    anchors: [],
  }));

  // Case A: clean overlap with matching Kashida height [0..90] on both seams
  let okProject = patchGlyph(project, 'beh.medi', (g) => ({
    ...g,
    asset: makeRectAsset(-12, 0, 412, 90),
    metrics: { ...g.metrics, advanceWidth: 400, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
    anchors: [],
  }));
  const mediOk = okProject.glyphs.find((g) => g.productionName === 'beh.medi')!;
  const rightNb = okProject.glyphs.find((g) => g.productionName === 'beh.init')!;
  const leftNb = okProject.glyphs.find((g) => g.productionName === 'beh.fina')!;

  const diagOk = computeLiveJoiningDiagnostics(mediOk, okProject, {
    rightNeighbor: rightNb,
    leftNeighbor: leftNb,
  });
  assert.equal(diagOk.applicable, true);
  assert.equal(diagOk.overallStatus, 'ok');
  assert.equal(diagOk.rightSeam?.status, 'ok');
  assert.equal(diagOk.leftSeam?.status, 'ok');
  assert.ok((diagOk.rightSeam?.overlapUnits ?? 0) > 0);
  assert.ok((diagOk.leftSeam?.overlapUnits ?? 0) > 0);

  // Case B: visible white gap on both sides (outline stops well inside [0..400])
  const gapProject = patchGlyph(project, 'beh.medi', (g) => ({
    ...g,
    asset: makeRectAsset(60, 0, 340, 90),
    metrics: { ...g.metrics, advanceWidth: 400, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
    anchors: [],
  }));
  const mediGap = gapProject.glyphs.find((g) => g.productionName === 'beh.medi')!;
  const diagGap = computeLiveJoiningDiagnostics(mediGap, gapProject, {
    rightNeighbor: rightNb,
    leftNeighbor: leftNb,
  });
  assert.equal(diagGap.overallStatus, 'gap');
  assert.equal(diagGap.rightSeam?.status, 'gap');
  assert.equal(diagGap.leftSeam?.status, 'gap');
  assert.ok((diagGap.rightSeam?.overlapUnits ?? 0) < -30);

  // Case C: seams overlap horizontally, but Kashida band is shifted upward [50..180] vs [0..90]
  const stepProject = patchGlyph(project, 'beh.medi', (g) => ({
    ...g,
    asset: makeRectAsset(-12, 50, 412, 180),
    metrics: { ...g.metrics, advanceWidth: 400, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
    anchors: [],
  }));
  const mediStep = stepProject.glyphs.find((g) => g.productionName === 'beh.medi')!;
  const diagStep = computeLiveJoiningDiagnostics(mediStep, stepProject, {
    rightNeighbor: rightNb,
    leftNeighbor: leftNb,
  });
  assert.equal(diagStep.overallStatus, 'step_mismatch');
  assert.equal(diagStep.rightSeam?.status, 'step_mismatch');
  assert.ok((diagStep.rightSeam?.verticalStepDelta ?? 0) >= 50);

  // Case D: isolated form is non-joining
  const isolated = okProject.glyphs.find((g) => g.productionName === 'beh')!;
  const diagIso = computeLiveJoiningDiagnostics(isolated, okProject, {
    rightNeighbor: null,
    leftNeighbor: null,
  });
  assert.equal(diagIso.applicable, false);
});

test('Smart Dot Components detect rasm families, generate schema-valid master dots, link idempotently, propagate edits, and compile OTF/TTF', () => {
  const project = createStarterProject();

  // Verify family auto-detection across canonical families
  assert.equal(SMART_DOT_FAMILIES.length, 10);
  const tehInit = project.glyphs.find((g) => g.productionName === 'teh.init')!;
  const sheenMedi = project.glyphs.find((g) => g.productionName === 'sheen.medi')!;
  const qaf = project.glyphs.find((g) => g.productionName === 'qaf')!;
  assert.equal(detectSmartDotFamilyForGlyph(tehInit)?.id, 'beh_family');
  assert.equal(detectSmartDotFamilyForGlyph(sheenMedi)?.id, 'seen_family');
  assert.equal(detectSmartDotFamilyForGlyph(qaf)?.id, 'feh_family');

  // Verify every master dot style passes Zod schema validation
  for (const style of ['diamond', 'round', 'square'] as const) {
    for (const kind of ['nuqta1', 'nuqta2', 'nuqta3'] as const) {
      const master = buildMasterDotGlyph(kind, project.metrics, style);
      const parsed = GlyphDefinitionSchema.safeParse(master);
      assert.equal(parsed.success, true, `${kind} (${style}) must satisfy GlyphDefinitionSchema`);
      assert.ok((master.asset?.normalizedPathData.length ?? 0) >= 1);
    }
  }

  // Apply smart dots across entire Beh/Teh/Theh/Noon/Yeh family
  const res1 = applySmartDotComponentsToProject(project, {
    familyId: 'beh_family',
    scope: 'family_all_forms',
    style: 'diamond',
  });

  assert.deepEqual(
    [...res1.createdMasters].sort(),
    ['nuqta1', 'nuqta2', 'nuqta3'],
  );
  assert.ok(res1.linkedGlyphIds.length >= 16, `Expected all positional forms of ب ت ث ن ي linked, got ${res1.linkedGlyphIds.length}`);

  const projAfter1 = res1.nextProject;
  assert.equal(FontProjectSchema.safeParse(projAfter1).success, true);

  // Idempotent re-run: must NOT duplicate smart-dot component links or create duplicate masters
  const res2 = applySmartDotComponentsToProject(projAfter1, {
    familyId: 'beh_family',
    scope: 'family_all_forms',
    style: 'diamond',
  });
  assert.equal(res2.createdMasters.length, 0);
  const tehAfter2 = res2.nextProject.glyphs.find((g) => g.productionName === 'teh')!;
  const smartRefs = (tehAfter2.components ?? []).filter((c) =>
    c.id.startsWith(SMART_DOT_COMPONENT_PREFIX),
  );
  assert.equal(smartRefs.length, 1);

  // Live master sync: editing nuqta2 outline propagates automatically to resolved `teh`
  const beforeResolved = resolveGlyphComposite(
    tehAfter2,
    buildGlyphLookupMap(res2.nextProject.glyphs),
  );
  const editedProject = patchGlyph(res2.nextProject, 'nuqta2', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 260, 110),
  }));
  const tehAfterEdit = editedProject.glyphs.find((g) => g.productionName === 'teh')!;
  const afterResolved = resolveGlyphComposite(
    tehAfterEdit,
    buildGlyphLookupMap(editedProject.glyphs),
  );
  assert.notDeepEqual(beforeResolved.allFontUnitPaths, afterResolved.allFontUnitPaths);

  // Ensure project with Smart Dot master components compiles cleanly to OTF and TTF
  const otf = compileLocalFont(editedProject, { format: 'otf' });
  const ttf = compileLocalFont(editedProject, { format: 'ttf' });
  assert.ok(otf.bytes.byteLength > 500, 'OTF binary should compile cleanly');
  assert.ok(ttf.bytes.byteLength > 500, 'TTF binary should compile cleanly');
});
