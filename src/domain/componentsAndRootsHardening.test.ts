import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARABIC_CORE_ROOT_SPECS,
  computeArabicRootProgress,
  generateArabicSiblingsFromRoots,
} from './arabicRootBuilder';
import {
  applySmartDotComponentsToProject,
  computeSmartDotPlacement,
  realignDependentSmartDots,
  SMART_DOT_COMPONENT_PREFIX,
} from './arabicSmartTools';
import {
  buildGlyphLookupMap,
  computeCompositeBounds,
  computePathDataBounds,
  createComponentRefId,
  decomposeGlyphComponentsToPatch,
  detectComponentCycle,
  glyphHasComponentCycle,
  glyphHasResolvedArtwork,
  resolveCompositeFontUnitPathsNonZero,
  resolveGlyphComposite,
  syncDependentGlyphMetrics,
  transformPathDataAffine,
} from './componentResolver';
import { compileLocalFontAsync } from './localFontCompiler';
import { propagateLinkedMetrics } from './metricsLinking';
import { parseSubpaths } from './pathGeometry';
import { createStarterProject } from './projectFactory';
import { FontProjectSchema } from './schemas';
import type { FontProject, GlyphAsset, GlyphComponentRef, GlyphDefinition } from './types';
import { createLiveSpineFromDraftPoints } from './vector/liveSpineEngine';
import {
  scaleProjectLiveSpinesWeight,
  syncGlyphAssetLiveSpines,
} from './vector/liveSpineSync';
import { applyWorkspaceSnapshotToProject } from '../state/storeStateDecisions';
import type { WorkspaceSnapshot } from './workspaceEngine';

function makeRectPathCCW(minX: number, minY: number, maxX: number, maxY: number): string {
  return `M ${minX} ${minY} L ${maxX} ${minY} L ${maxX} ${maxY} L ${minX} ${maxY} Z`;
}

function makeRectAsset(minX: number, minY: number, maxX: number, maxY: number, id = 'rect'): GlyphAsset {
  const path = makeRectPathCCW(minX, minY, maxX, maxY);
  return {
    id: `asset_${id}`,
    originalFilename: `${id}.svg`,
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: [path],
    fillRule: 'nonzero',
    viewBox: { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) },
    boundsInFontUnits: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
    warnings: [],
    contourMetadata: [
      {
        id: `contour_${id}_0`,
        name: `${id} body`,
        visible: true,
        locked: false,
        exportable: true,
      },
    ],
  };
}

function signedAreaOfPath(d: string): number {
  const subs = parseSubpaths(d);
  let total = 0;
  for (const sp of subs) {
    const pts: Array<{ x: number; y: number }> = [{ x: sp.startX, y: sp.startY }];
    for (const seg of sp.segments) {
      pts.push({ x: seg.x, y: seg.y });
    }
    let area2 = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area2 += a.x * b.y - b.x * a.y;
    }
    total += area2 / 2;
  }
  return total;
}

function patchGlyphByName(
  project: FontProject,
  productionName: string,
  updater: (g: GlyphDefinition) => GlyphDefinition,
): FontProject {
  return {
    ...project,
    glyphs: project.glyphs.map((g) => (g.productionName === productionName ? updater(g) : g)),
  };
}

function findGlyph(project: FontProject, productionName: string): GlyphDefinition {
  const g = project.glyphs.find((item) => item.productionName === productionName);
  assert.ok(g, `Expected glyph "${productionName}" in project`);
  return g;
}

test('2.1a Cycle Guard blocks direct/transitive cycles, allows diamond DAG, and safely resolves corrupted cycles', () => {
  let project = createStarterProject();
  project = patchGlyphByName(project, 'alef', (g) => ({
    ...g,
    asset: makeRectAsset(100, 0, 220, 700, 'alef'),
    status: 'imported',
  }));

  const alef = findGlyph(project, 'alef');
  const beh = findGlyph(project, 'beh');
  const teh = findGlyph(project, 'teh');
  const theh = findGlyph(project, 'theh');

  // Diamond DAG: beh -> alef, teh -> alef, theh -> [beh, teh]
  project = patchGlyphByName(project, 'beh', (g) => ({
    ...g,
    components: [
      { id: 'c_ba', sourceGlyphId: alef.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0 },
    ],
  }));
  project = patchGlyphByName(project, 'teh', (g) => ({
    ...g,
    components: [
      { id: 'c_ta', sourceGlyphId: alef.id, offsetX: 200, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0 },
    ],
  }));

  const mapDag = buildGlyphLookupMap(project.glyphs);
  assert.equal(detectComponentCycle(mapDag, theh.id, beh.id), false);
  assert.equal(detectComponentCycle(mapDag, theh.id, teh.id), false);
  assert.equal(detectComponentCycle(mapDag, alef.id, beh.id), true, 'Adding beh inside alef would create 2-hop cycle');
  assert.equal(detectComponentCycle(mapDag, alef.id, alef.id), true, 'Self-reference must be blocked');

  project = patchGlyphByName(project, 'theh', (g) => ({
    ...g,
    components: [
      { id: 'c_th_b', sourceGlyphId: beh.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0 },
      { id: 'c_th_t', sourceGlyphId: teh.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 1 },
    ],
  }));
  const mapDag2 = buildGlyphLookupMap(project.glyphs);
  assert.equal(detectComponentCycle(mapDag2, alef.id, theh.id), true, '3-hop cycle alef -> theh -> beh -> alef must be blocked');
  const diamondRes = resolveGlyphComposite(findGlyph(project, 'theh'), mapDag2);
  assert.equal(diamondRes.hasCycle, false, 'Diamond DAG must resolve without false cycle flag');
  assert.equal(diamondRes.allFontUnitPaths.length, 2);

  // Hand-corrupted circular JSON: alef -> theh -> beh -> alef
  project = patchGlyphByName(project, 'alef', (g) => ({
    ...g,
    components: [
      { id: 'c_corrupt', sourceGlyphId: theh.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0 },
    ],
  }));
  const mapCorrupt = buildGlyphLookupMap(project.glyphs);
  assert.equal(glyphHasComponentCycle(mapCorrupt, alef.id), true);
  assert.equal(glyphHasComponentCycle(mapCorrupt, theh.id), true);
  const corruptRes = resolveGlyphComposite(findGlyph(project, 'theh'), mapCorrupt);
  assert.equal(corruptRes.hasCycle, true);
  assert.ok(corruptRes.allFontUnitPaths.length >= 1, 'Non-cyclic own paths inside cycle still resolve cleanly');
});

test('2.1b Deep 3-level nested transforms (offset + scale + rotation + mirror flip) preserve winding and sanitize NaN', () => {
  let project = createStarterProject();
  // Level 0: asymmetric L-like rectangle [0..100] x [0..200] (CCW area = +20000)
  project = patchGlyphByName(project, 'alef', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 100, 200, 'alef'),
    status: 'imported',
  }));
  const alef = findGlyph(project, 'alef');

  // Level 1: beh embeds alef with mirror flip (scaleX: -1) and offset (+50, +100)
  project = patchGlyphByName(project, 'beh', (g) => ({
    ...g,
    components: [
      { id: 'c_l1', sourceGlyphId: alef.id, offsetX: 50, offsetY: 100, scaleX: -1, scaleY: 1, rotationDeg: 0, order: 0 },
    ],
  }));
  const beh = findGlyph(project, 'beh');

  // Level 2: teh embeds beh rotated 90 deg around its center and scaled by 2x in X
  project = patchGlyphByName(project, 'teh', (g) => ({
    ...g,
    components: [
      { id: 'c_l2', sourceGlyphId: beh.id, offsetX: 10, offsetY: -20, scaleX: 2, scaleY: 1, rotationDeg: 90, order: 0 },
    ],
  }));
  const teh = findGlyph(project, 'teh');

  // Level 3: theh embeds teh with another negative scaleY (-1) + translation
  project = patchGlyphByName(project, 'theh', (g) => ({
    ...g,
    components: [
      { id: 'c_l3', sourceGlyphId: teh.id, offsetX: 100, offsetY: 50, scaleX: 1, scaleY: -1, rotationDeg: 0, order: 0 },
    ],
  }));

  const byId = buildGlyphLookupMap(project.glyphs);
  const pathsL3 = resolveCompositeFontUnitPathsNonZero(findGlyph(project, 'theh'), byId);
  assert.equal(pathsL3.length, 1);
  // After mirror + scaleX=2 + rotate 90deg + mirrorY:
  // Original w=100, h=200 -> scaleX=2 gives w=200, h=200 -> rotate 90 gives w=200, h=200!
  const bL3 = computePathDataBounds(pathsL3);
  assert.ok(bL3);
  assert.ok(Math.abs(bL3.width - 200) < 0.5, `Expected width ~200, got ${bL3.width}`);
  assert.ok(Math.abs(bL3.height - 200) < 0.5, `Expected height ~200, got ${bL3.height}`);
  // Signed area must remain POSITIVE (CCW outer contour) despite two mirror flips at different nesting depths!
  const area = signedAreaOfPath(pathsL3[0]);
  assert.ok(area > 0, `Expected CCW positive winding area after nested flips, got ${area}`);

  // Non-finite affine transform guard must never emit NaN/Infinity into SVG paths
  const safePaths = transformPathDataAffine([makeRectPathCCW(0, 0, 100, 100)], {
    offsetX: Number.NaN,
    offsetY: Number.POSITIVE_INFINITY,
    scaleX: Number.NaN,
    scaleY: 0,
    rotationDeg: Number.NaN,
    pivotX: Number.NaN,
    pivotY: Number.NEGATIVE_INFINITY,
  });
  assert.equal(safePaths.length, 1);
  assert.equal(safePaths[0].includes('NaN'), false);
  assert.equal(safePaths[0].includes('Infinity'), false);
});

test('2.1c Hidden components (visible: false) and hidden own contours are excluded from bounds, export paths, and decompose', () => {
  let project = createStarterProject();
  project = patchGlyphByName(project, 'alef', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 100, 600, 'alef'),
    status: 'imported',
  }));
  project = patchGlyphByName(project, 'dal', (g) => ({
    ...g,
    asset: makeRectAsset(500, 0, 900, 300, 'dal'),
    status: 'imported',
  }));
  const alef = findGlyph(project, 'alef');
  const dal = findGlyph(project, 'dal');

  // teh links alef (visible) + dal (HIDDEN)
  project = patchGlyphByName(project, 'teh', (g) => ({
    ...g,
    components: [
      { id: 'c_vis', sourceGlyphId: alef.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0, visible: true },
      { id: 'c_hid', sourceGlyphId: dal.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 1, visible: false },
    ],
  }));

  const byId = buildGlyphLookupMap(project.glyphs);
  const teh = findGlyph(project, 'teh');
  const composite = resolveGlyphComposite(teh, byId);
  assert.equal(composite.layers.length, 2, 'Inspector still sees both layers');
  assert.equal(composite.layers[1].visible, false);
  assert.equal(composite.allFontUnitPaths.length, 1, 'Hidden component excluded from allFontUnitPaths');

  const nonZero = resolveCompositeFontUnitPathsNonZero(teh, byId);
  assert.equal(nonZero.length, 1, 'Hidden component excluded from export paths');

  const bounds = computeCompositeBounds(teh, byId);
  assert.ok(bounds);
  assert.equal(bounds.maxX, 100, 'Bounds must ignore hidden dal [500..900]');

  const decomposed = decomposeGlyphComponentsToPatch(teh, byId);
  assert.ok(decomposed?.asset);
  assert.equal(decomposed.asset.normalizedPathData.length, 1, 'Decompose must not bake hidden components');

  // Glyph with ONLY a hidden component reports no resolved visible artwork
  project = patchGlyphByName(project, 'theh', (g) => ({
    ...g,
    components: [
      { id: 'c_only_hid', sourceGlyphId: alef.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0, visible: false },
    ],
  }));
  assert.equal(glyphHasResolvedArtwork(findGlyph(project, 'theh'), buildGlyphLookupMap(project.glyphs)), false);

  // Non-exportable construction contour excluded from computeCompositeBounds
  project = patchGlyphByName(project, 'reh', (g) => ({
    ...g,
    asset: {
      ...makeRectAsset(0, 0, 800, 400, 'reh'),
      normalizedPathData: [makeRectPathCCW(0, 0, 200, 400), makeRectPathCCW(600, 0, 800, 400)],
      contourMetadata: [
        { id: 'm0', name: 'exportable', visible: true, locked: false, exportable: true },
        { id: 'm1', name: 'construction', visible: true, locked: false, exportable: false },
      ],
    },
    status: 'imported',
  }));
  const rehBounds = computeCompositeBounds(findGlyph(project, 'reh'), buildGlyphLookupMap(project.glyphs));
  assert.ok(rehBounds);
  assert.equal(rehBounds.maxX, 200, 'Non-exportable construction contour must not inflate computeCompositeBounds');
});

test('2.2a Dotted roots (beh, feh.init, yeh with smart dots) never leak dots into derived siblings via excludeSmartDots', () => {
  let project = createStarterProject();
  // Draw roots beh, feh.init, yeh
  project = patchGlyphByName(project, 'beh', (g) => ({
    ...g,
    asset: makeRectAsset(40, 0, 560, 200, 'beh'),
    metrics: { ...g.metrics, advanceWidth: 600, leftSideBearing: 40, rightSideBearing: 40 },
    status: 'imported',
  }));
  project = patchGlyphByName(project, 'feh.init', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 320, 360, 'feh_init'),
    metrics: { ...g.metrics, advanceWidth: 360, leftSideBearing: 0, rightSideBearing: 40 },
    status: 'imported',
  }));
  project = patchGlyphByName(project, 'yeh', (g) => ({
    ...g,
    asset: makeRectAsset(40, -180, 540, 280, 'yeh'),
    metrics: { ...g.metrics, advanceWidth: 580, leftSideBearing: 40, rightSideBearing: 40 },
    status: 'imported',
  }));

  // Attach Smart Dots to the 3 dotted roots BEFORE generating siblings!
  project = applySmartDotComponentsToProject(project, {
    familyId: 'beh_family',
    scope: 'current_glyph',
    activeGlyphId: findGlyph(project, 'beh').id,
  }).nextProject;
  project = applySmartDotComponentsToProject(project, {
    familyId: 'feh_family',
    scope: 'current_glyph',
    activeGlyphId: findGlyph(project, 'feh.init').id,
  }).nextProject;
  project = applySmartDotComponentsToProject(project, {
    familyId: 'beh_family',
    scope: 'current_glyph',
    activeGlyphId: findGlyph(project, 'yeh').id,
  }).nextProject;

  // Generate siblings from those dotted roots
  const gen = generateArabicSiblingsFromRoots(project, {
    overwriteEmptyOnly: true,
    attachSmartDots: true,
    dotStyle: 'diamond',
  });
  const next = gen.nextProject;
  const byId = buildGlyphLookupMap(next.glyphs);

  // teh: 1 body contour (from beh) + 2 dots (from nuqta2) = 3 contours (NOT 4!)
  const tehPaths = resolveCompositeFontUnitPathsNonZero(findGlyph(next, 'teh'), byId);
  assert.equal(tehPaths.length, 3, `teh should have 1 body + 2 dots, got ${tehPaths.length}`);

  // theh: 1 body contour + 3 dots (from nuqta3) = 4 contours (NOT 5!)
  const thehPaths = resolveCompositeFontUnitPathsNonZero(findGlyph(next, 'theh'), byId);
  assert.equal(thehPaths.length, 4, `theh should have 1 body + 3 dots, got ${thehPaths.length}`);

  // qaf.init: 1 body contour (from feh.init) + 2 dots (from nuqta2) = 3 contours (NOT 4!)
  const qafInitPaths = resolveCompositeFontUnitPathsNonZero(findGlyph(next, 'qaf.init'), byId);
  assert.equal(qafInitPaths.length, 3, `qaf.init should have 1 body + 2 dots, got ${qafInitPaths.length}`);

  // alefMaksura (ى): dotless sibling derived from dotted yeh -> MUST have ONLY 1 body contour (0 dots!)
  const alefMaksuraPaths = resolveCompositeFontUnitPathsNonZero(findGlyph(next, 'alefMaksura'), byId);
  assert.equal(alefMaksuraPaths.length, 1, `alefMaksura must be dotless (1 body contour), got ${alefMaksuraPaths.length}`);
});

test('2.2b Form-aware Smart Dots align anatomically across isol/init/medi/fina without collision when root sizes vary', () => {
  let project = createStarterProject();

  // Tall isolated/final jeem vs baseline initial/medial jeem
  project = patchGlyphByName(project, 'jeem', (g) => ({
    ...g,
    asset: makeRectAsset(50, -220, 550, 320, 'jeem'),
    status: 'imported',
  }));
  project = patchGlyphByName(project, 'jeem.init', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 420, 260, 'jeem_init'),
    status: 'imported',
  }));
  // Wide isolated feh & sheen & wide initial teh.init
  project = patchGlyphByName(project, 'feh', (g) => ({
    ...g,
    asset: makeRectAsset(40, 0, 680, 340, 'feh'),
    status: 'imported',
  }));
  project = patchGlyphByName(project, 'sheen', (g) => ({
    ...g,
    asset: makeRectAsset(40, -140, 820, 260, 'sheen'),
    status: 'imported',
  }));
  project = patchGlyphByName(project, 'teh.init', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 440, 200, 'teh_init'),
    status: 'imported',
  }));
  project = patchGlyphByName(project, 'tehMarbuta', (g) => ({
    ...g,
    asset: makeRectAsset(60, 0, 380, 340, 'tehMarbuta'),
    status: 'imported',
  }));

  // Apply smart dots for each family
  for (const familyId of ['jeem_family', 'feh_family', 'seen_family', 'beh_family', 'heh_family']) {
    project = applySmartDotComponentsToProject(project, {
      familyId,
      scope: 'family_all_forms',
      style: 'diamond',
    }).nextProject;
  }

  const byId = buildGlyphLookupMap(project.glyphs);
  const nuqta1 = findGlyph(project, 'nuqta1');
  const nuqta2 = findGlyph(project, 'nuqta2');
  const nuqta3 = findGlyph(project, 'nuqta3');

  // 1. jeem (isolated) dot must sit INSIDE the curved lower belly cavity (between minY=-220 and maxY=320)
  const jeem = findGlyph(project, 'jeem');
  const jeemDot = jeem.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  const jeemDotBounds = computeCompositeBounds(nuqta1, byId)!;
  const jeemDotMidY = jeemDot.offsetY + (jeemDotBounds.minY + jeemDotBounds.maxY) / 2;
  assert.ok(
    jeemDotMidY > -220 && jeemDotMidY < 160,
    `Expected jeem isolated dot inside lower belly cavity (-220..160), got midY=${jeemDotMidY}`,
  );

  // 2. jeem.init dot must sit strictly BELOW the baseline (maxY < 0)
  const jeemInit = findGlyph(project, 'jeem.init');
  const jeemInitDot = jeemInit.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  const jeemInitDotTop = jeemInitDot.offsetY + jeemDotBounds.maxY;
  assert.ok(jeemInitDotTop < -20, `Expected jeem.init dot below baseline, got top=${jeemInitDotTop}`);

  // 3. feh (wide isolated) dot must sit right of geometric center (over right head loop)
  const feh = findGlyph(project, 'feh');
  const fehDot = feh.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  const fehDotCenterX = fehDot.offsetX + (jeemDotBounds.minX + jeemDotBounds.maxX) / 2;
  const fehBodyMidX = (40 + 680) / 2;
  assert.ok(
    fehDotCenterX > fehBodyMidX + 40,
    `Expected feh dot shifted right over head loop (> ${fehBodyMidX + 40}), got ${fehDotCenterX}`,
  );

  // 4. sheen (wide isolated) 3 dots must sit right of geometric center (over right teeth) and strictly above maxY
  const sheen = findGlyph(project, 'sheen');
  const sheenDot = sheen.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  const n3Bounds = computeCompositeBounds(nuqta3, byId)!;
  const sheenDotCenterX = sheenDot.offsetX + (n3Bounds.minX + n3Bounds.maxX) / 2;
  assert.ok(sheenDotCenterX > (40 + 820) / 2 + 40, `Expected sheen dots over right teeth, got ${sheenDotCenterX}`);
  assert.ok(sheenDot.offsetY + n3Bounds.minY > 260 + 20, 'Sheen dots must have positive vertical clearance');

  // 5. teh.init (wide initial form) dots shift right toward the initial tooth
  const tehInit = findGlyph(project, 'teh.init');
  const tehInitDot = tehInit.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  const n2Bounds = computeCompositeBounds(nuqta2, byId)!;
  const tehInitDotCenterX = tehInitDot.offsetX + (n2Bounds.minX + n2Bounds.maxX) / 2;
  assert.ok(tehInitDotCenterX > 220 + 15, `Expected teh.init dots biased right toward tooth, got ${tehInitDotCenterX}`);

  // 6. tehMarbuta dots stay centered cleanly above the loop
  const tehMarbuta = findGlyph(project, 'tehMarbuta');
  const tmDot = tehMarbuta.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  const tmCenterX = tmDot.offsetX + (n2Bounds.minX + n2Bounds.maxX) / 2;
  assert.ok(Math.abs(tmCenterX - (60 + 380) / 2) <= 2, `Expected tehMarbuta dots centered at 220, got ${tmCenterX}`);
  assert.ok(tmDot.offsetY + n2Bounds.minY >= 340 + 50);
});

test('2.3 Live Propagation: editing beh/beh.init or Live Spine updates teh/theh/noon.init/yeh.init with zero dot or bearing drift', () => {
  let project = createStarterProject();

  // Draw beh (with Live Spine) and beh.init (narrow cursive tooth at x=0)
  const behSpine = createLiveSpineFromDraftPoints(
    [
      { x: 50, y: 180, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 250, y: 80, handleIn: null, handleOut: null, nodeType: 'smooth' },
      { x: 450, y: 180, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { baseWidth: 64, mode: 'calligraphic', baseAngleDeg: 35, baseContrast: 0.35 },
  );
  const behOrig = findGlyph(project, 'beh');
  const behSpinePatch = syncGlyphAssetLiveSpines(behOrig, [behSpine]);
  project = patchGlyphByName(project, 'beh', (g) => ({
    ...g,
    ...behSpinePatch,
    metrics: { ...g.metrics, advanceWidth: 540, leftSideBearing: 50, rightSideBearing: 40 },
    status: 'imported',
  }));

  // Narrow beh.init [0..180] so 3-dot pyramid on theh.init overhangs left of x=0
  project = patchGlyphByName(project, 'beh.init', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 180, 180, 'beh_init'),
    metrics: { ...g.metrics, advanceWidth: 180, leftSideBearing: 0, rightSideBearing: 0 },
    status: 'imported',
  }));

  // Generate siblings + smart dots
  const gen = generateArabicSiblingsFromRoots(project, {
    overwriteEmptyOnly: true,
    attachSmartDots: true,
    dotStyle: 'diamond',
  });
  project = gen.nextProject;

  // Verify cursive seam protection on narrow theh.init immediately after generation:
  // beh.init component MUST remain at offsetX === 0 and advanceWidth === 180 despite overhanging nuqta3!
  const thehInit0 = findGlyph(project, 'theh.init');
  const thehInitRootComp0 = thehInit0.components!.find((c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  assert.equal(thehInitRootComp0.offsetX, 0, 'Overhanging smart dots must not shift cursive rasm off x = 0');
  assert.equal(thehInit0.metrics.advanceWidth, 180, 'Overhanging smart dots must not inflate linked advanceWidth');

  // Lock smart dot on `theh` so we verify locked dots are preserved while unlocked `teh` realigns
  project = patchGlyphByName(project, 'theh', (g) => ({
    ...g,
    components: (g.components ?? []).map((c) =>
      c.id.startsWith(SMART_DOT_COMPONENT_PREFIX) ? { ...c, locked: true, offsetX: 999, offsetY: 888 } : c,
    ),
  }));

  // Edit `beh` directly: widen to [80..760], heighten to 380, advanceWidth = 840 (LSB=80, RSB=80)
  const behId = findGlyph(project, 'beh').id;
  project = patchGlyphByName(project, 'beh', (g) => ({
    ...g,
    asset: makeRectAsset(80, 0, 760, 380, 'beh_widened'),
    metrics: { ...g.metrics, advanceWidth: 840, leftSideBearing: 80, rightSideBearing: 80 },
  }));

  // Run the exact live propagation pipeline used by updateGlyphSlot
  let nextGlyphs = syncDependentGlyphMetrics(project.glyphs, [behId]);
  nextGlyphs = propagateLinkedMetrics(nextGlyphs).glyphs;
  nextGlyphs = realignDependentSmartDots(nextGlyphs, [behId], project.metrics);
  project = { ...project, glyphs: nextGlyphs };

  const byId = buildGlyphLookupMap(project.glyphs);
  const teh = findGlyph(project, 'teh');
  const nuqta2 = findGlyph(project, 'nuqta2');
  const tehDot = teh.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  const expectedTehDot = computeSmartDotPlacement(teh, nuqta2, 'above', byId, project.metrics);

  assert.equal(tehDot.offsetX, expectedTehDot.offsetX, 'teh smart dot X must track widened beh with zero drift');
  assert.equal(tehDot.offsetY, expectedTehDot.offsetY, 'teh smart dot Y must track taller beh with zero collision');
  assert.equal(teh.metrics.advanceWidth, 840, 'teh advanceWidth must track beh linked metrics');
  assert.equal(teh.metrics.leftSideBearing, 80, 'teh LSB must track beh');
  assert.equal(teh.metrics.rightSideBearing, 80, 'teh RSB must track beh');

  // Locked dot on `theh` must stay at manual (999, 888)
  const theh = findGlyph(project, 'theh');
  const thehDot = theh.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  assert.equal(thehDot.offsetX, 999, 'Locked smart dot offsetX must be preserved');
  assert.equal(thehDot.offsetY, 888, 'Locked smart dot offsetY must be preserved');

  // Direct manual nudge on `teh` itself must NOT be snapped back by realignDependentSmartDots([teh.id])
  const nudgedGlyphs = project.glyphs.map((g) =>
    g.id === teh.id
      ? {
          ...g,
          components: (g.components ?? []).map((c) =>
            c.id.startsWith(SMART_DOT_COMPONENT_PREFIX) ? { ...c, offsetX: c.offsetX + 35 } : c,
          ),
        }
      : g,
  );
  const afterManualNudge = realignDependentSmartDots(nudgedGlyphs, [teh.id], project.metrics);
  const tehAfterNudge = afterManualNudge.find((g) => g.id === teh.id)!;
  const tehDotAfterNudge = tehAfterNudge.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
  assert.equal(tehDotAfterNudge.offsetX, expectedTehDot.offsetX + 35, 'Direct manual dot nudge on teh must persist');

  // Edit `beh.init`: widen from [0..180] to [0..360] (aw=360) and verify teh.init, noon.init, yeh.init update immediately!
  const behInitId = findGlyph(project, 'beh.init').id;
  project = patchGlyphByName(project, 'beh.init', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 360, 260, 'beh_init_wide'),
    metrics: { ...g.metrics, advanceWidth: 360, leftSideBearing: 0, rightSideBearing: 0 },
  }));
  let initGlyphs = syncDependentGlyphMetrics(project.glyphs, [behInitId]);
  initGlyphs = propagateLinkedMetrics(initGlyphs).glyphs;
  initGlyphs = realignDependentSmartDots(initGlyphs, [behInitId], project.metrics);
  project = { ...project, glyphs: initGlyphs };

  const initById = buildGlyphLookupMap(project.glyphs);
  for (const name of ['teh.init', 'theh.init', 'noon.init', 'yeh.init']) {
    const sib = findGlyph(project, name);
    assert.equal(sib.metrics.advanceWidth, 360, `${name} advanceWidth must propagate from beh.init`);
    assert.equal(sib.metrics.leftSideBearing, 0, `${name} LSB must stay at 0`);
    const rootComp = sib.components!.find((c) => !c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
    assert.equal(rootComp.offsetX, 0, `${name} cursive join root must remain at x=0`);
    const dotComp = sib.components!.find((c) => c.id.startsWith(SMART_DOT_COMPONENT_PREFIX))!;
    const dotMaster = initById.get(dotComp.sourceGlyphId)!;
    const pos = name === 'yeh.init' ? 'below' : 'above';
    const expectedDot = computeSmartDotPlacement(sib, dotMaster, pos, initById, project.metrics);
    assert.equal(dotComp.offsetX, expectedDot.offsetX, `${name} dot X must realign with beh.init`);
    assert.equal(dotComp.offsetY, expectedDot.offsetY, `${name} dot Y must realign with beh.init`);
  }

  // Also test global Live Spine weight scaling propagates into dependent smart dots + linked metrics
  let spineProj = createStarterProject();
  const sBeh = findGlyph(spineProj, 'beh');
  const sPatch = syncGlyphAssetLiveSpines(sBeh, [behSpine]);
  spineProj = patchGlyphByName(spineProj, 'beh', (g) => ({ ...g, ...sPatch, status: 'imported' }));
  spineProj = generateArabicSiblingsFromRoots(spineProj, { attachSmartDots: true }).nextProject;
  const tehDotBeforeScale = findGlyph(spineProj, 'teh').components!.find((c) =>
    c.id.startsWith(SMART_DOT_COMPONENT_PREFIX),
  )!;
  const scaledRes = scaleProjectLiveSpinesWeight(spineProj, 1.8);
  const tehAfterScale = findGlyph(scaledRes.project, 'teh');
  const tehDotAfterScale = tehAfterScale.components!.find((c) =>
    c.id.startsWith(SMART_DOT_COMPONENT_PREFIX),
  )!;
  assert.ok(
    tehDotAfterScale.offsetY > tehDotBeforeScale.offsetY,
    'Scaling Live Spine weight thicker must raise dependent smart dots to prevent collision',
  );
});

test('2.4 Decompose produces 0u-error standalone contours with contourMetadata, empty liveSpines, and restores in 1 Undo step', () => {
  let project = createStarterProject();
  project = patchGlyphByName(project, 'beh', (g) => ({
    ...g,
    asset: makeRectAsset(40, 0, 520, 180, 'beh'),
    metrics: { ...g.metrics, advanceWidth: 560, leftSideBearing: 40, rightSideBearing: 40 },
    status: 'imported',
  }));
  project = patchGlyphByName(project, 'hamza', (g) => ({
    ...g,
    asset: makeRectAsset(0, 0, 120, 140, 'hamza'),
    status: 'imported',
  }));

  const beh = findGlyph(project, 'beh');
  const hamza = findGlyph(project, 'hamza');
  const compRefs: GlyphComponentRef[] = [
    { id: createComponentRefId(), sourceGlyphId: beh.id, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotationDeg: 0, order: 0 },
    { id: createComponentRefId(), sourceGlyphId: hamza.id, offsetX: 200, offsetY: 260, scaleX: -1, scaleY: 1, rotationDeg: 15, order: 1 },
  ];

  project = patchGlyphByName(project, 'teh', (g) => ({
    ...g,
    components: compRefs,
    metrics: { ...g.metrics, advanceWidth: 560 },
    status: 'imported',
  }));

  const preById = buildGlyphLookupMap(project.glyphs);
  const tehBefore = findGlyph(project, 'teh');
  const preBounds = computeCompositeBounds(tehBefore, preById)!;
  const preSnapshot: WorkspaceSnapshot = {
    glyphId: tehBefore.id,
    glyphMetrics: { ...tehBefore.metrics },
    glyphGuides: tehBefore.guides.map((g) => ({ ...g })),
    glyphAnchors: tehBefore.anchors.map((a) => ({ ...a })),
    projectGuides: project.userGuides.map((g) => ({ ...g })),
    glyphComponents: tehBefore.components?.map((c) => ({ ...c })),
    normalizedPathData: undefined,
    boundsInFontUnits: undefined,
  };

  const patch = decomposeGlyphComponentsToPatch(tehBefore, preById);
  assert.ok(patch?.asset);
  assert.deepEqual(patch.components, []);
  assert.deepEqual(patch.asset.liveSpines, []);
  assert.equal(patch.asset.normalizedPathData.length, 2);
  assert.equal(patch.asset.contourMetadata?.length, 2);
  assert.equal(patch.asset.contourMetadata?.[0].name, 'beh');
  assert.equal(patch.asset.contourMetadata?.[1].name, 'hamza');

  // Verify 0u position error and CCW winding after decompose
  const postBounds = computePathDataBounds(patch.asset.normalizedPathData)!;
  assert.ok(Math.abs(postBounds.minX - preBounds.minX) < 0.5);
  assert.ok(Math.abs(postBounds.maxX - preBounds.maxX) < 0.5);
  assert.ok(Math.abs(postBounds.minY - preBounds.minY) < 0.5);
  assert.ok(Math.abs(postBounds.maxY - preBounds.maxY) < 0.5);
  for (const d of patch.asset.normalizedPathData) {
    assert.ok(signedAreaOfPath(d) > 0, 'Decomposed mirrored/rotated contour must keep CCW positive winding');
  }

  // Apply decompose patch to project
  const afterDecompose: FontProject = patchGlyphByName(project, 'teh', (g) => ({
    ...g,
    ...patch,
  }));
  assert.equal(findGlyph(afterDecompose, 'teh').components?.length ?? 0, 0);
  assert.ok(findGlyph(afterDecompose, 'teh').asset !== null);

  // 1-Step Undo restores exact pre-decompose composite state
  const restored = applyWorkspaceSnapshotToProject(afterDecompose, preSnapshot);
  const tehRestored = findGlyph(restored, 'teh');
  assert.equal(tehRestored.asset, null, 'Undo must remove baked own asset');
  assert.equal(tehRestored.components?.length, 2, 'Undo must restore both linked component refs');
  assert.equal(tehRestored.components?.[1].scaleX, -1);
  assert.equal(tehRestored.components?.[1].rotationDeg, 15);
});

test('Phase 2 Full Lifecycle: draw all 18 roots -> generate siblings -> edit root -> decompose -> compile OTF & TTF', async () => {
  let project = createStarterProject();

  // 1. Draw all 18 canonical Arabic core roots (all positional forms) + hamza + maddahAbove
  const rootNamesToDraw = new Set<string>(['hamza', 'maddahAbove']);
  for (const spec of ARABIC_CORE_ROOT_SPECS) {
    for (const suffix of spec.forms) {
      rootNamesToDraw.add(`${spec.rootKey}${suffix}`);
    }
  }

  project = {
    ...project,
    glyphs: project.glyphs.map((g) => {
      if (!rootNamesToDraw.has(g.productionName)) return g;
      const isInitOrMedi = g.form === 'initial' || g.form === 'medial';
      const minX = isInitOrMedi ? 0 : 40;
      const maxX = isInitOrMedi ? 360 : 520;
      const maxY = g.productionName.startsWith('alef') || g.productionName.startsWith('lam') ? 680 : 280;
      const aw = isInitOrMedi ? 360 : 560;
      return {
        ...g,
        asset: makeRectAsset(minX, 0, maxX, maxY, g.productionName),
        metrics: {
          ...g.metrics,
          advanceWidth: aw,
          leftSideBearing: minX,
          rightSideBearing: aw - maxX,
        },
        status: 'imported',
      };
    }),
  };

  // Verify 18/18 root readiness
  const progress = computeArabicRootProgress(project);
  assert.equal(progress.completedRootLetters, 18, `Expected all 18 core roots drawn, got ${progress.completedRootLetters}`);
  assert.equal(progress.totalRootLetters, 18);
  assert.equal(progress.percent, 100);
  assert.ok(progress.siblingsReadyToGenerateCount >= 40);

  // 2. Generate all Arabic siblings + Smart Dots + Hamza/Madda components
  const gen = generateArabicSiblingsFromRoots(project, {
    overwriteEmptyOnly: true,
    attachSmartDots: true,
    dotStyle: 'diamond',
  });
  assert.ok(gen.generatedGlyphIds.length >= 40);
  assert.ok(gen.dottedGlyphCount >= 25);
  project = gen.nextProject;
  assert.equal(FontProjectSchema.safeParse(project).success, true);

  // 3. Edit root `beh` and verify instant live propagation to `teh` & `theh`
  const behId = findGlyph(project, 'beh').id;
  project = patchGlyphByName(project, 'beh', (g) => ({
    ...g,
    asset: makeRectAsset(60, 0, 620, 320, 'beh_v2'),
    metrics: { ...g.metrics, advanceWidth: 680, leftSideBearing: 60, rightSideBearing: 60 },
  }));
  let liveGlyphs = realignDependentSmartDots(project.glyphs, [behId], project.metrics);
  liveGlyphs = syncDependentGlyphMetrics(liveGlyphs, [behId]);
  liveGlyphs = propagateLinkedMetrics(liveGlyphs).glyphs;
  project = { ...project, glyphs: liveGlyphs };

  assert.equal(findGlyph(project, 'teh').metrics.advanceWidth, 680);
  assert.equal(findGlyph(project, 'theh').metrics.advanceWidth, 680);

  // 4. Decompose `teh` into standalone contours before export
  const byId = buildGlyphLookupMap(project.glyphs);
  const decompPatch = decomposeGlyphComponentsToPatch(findGlyph(project, 'teh'), byId);
  assert.ok(decompPatch?.asset);
  project = patchGlyphByName(project, 'teh', (g) => ({ ...g, ...decompPatch }));

  // 5. Compile both OTF and TTF binaries end-to-end
  const otfRes = await compileLocalFontAsync(project, { format: 'otf' });
  assert.ok(otfRes.bytes.byteLength > 2000, 'Expected valid non-empty OTF binary');

  const ttfRes = await compileLocalFontAsync(project, { format: 'ttf' });
  assert.ok(ttfRes.bytes.byteLength > 2000, 'Expected valid non-empty TTF binary');
});
