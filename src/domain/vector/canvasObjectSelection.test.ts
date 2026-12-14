import test from 'node:test';
import assert from 'node:assert/strict';
import type { GlyphDefinition, LiveSpineStroke } from '../types';
import {
  buildEditableGraphFromGlyph,
  type EditableContour,
} from '../nodeTool/nodeGraphCodec';
import { createLiveSpineFromDraftPoints } from './liveSpineEngine';
import { getGlyphLiveSpinesInFontSpace } from './liveSpineSync';
import {
  alignCanvasObjects,
  buildCombinedGraphAndSpinesPatch,
  collectSiblingObjectSnapGuides,
  computeClipboardPayloadBounds,
  computeObjectsBoundingBox,
  deleteCanvasObjects,
  extractCanvasSelectableObjects,
  extractClipboardPayload,
  flipCanvasObjects,
  makeSpineObjectId,
  pasteClipboardPayload,
  pasteClipboardPayloadAtPoint,
  scaleCanvasObjects,
  selectObjectsInMarquee,
  translateCanvasObjects,
} from './canvasObjectSelection';

function makeRectContour(
  id: string,
  pathIndex: number,
  x: number,
  y: number,
  w: number,
  h: number,
  name: string,
  opts?: { locked?: boolean; visible?: boolean },
): EditableContour {
  return {
    id,
    pathIndex,
    subpathIndex: 0,
    closed: true,
    layerMeta: {
      id: `meta_${id}`,
      name,
      visible: opts?.visible ?? true,
      locked: opts?.locked ?? false,
      exportable: true,
    },
    nodes: [
      { id: `${id}_n0`, x, y, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: `${id}_n1`, x: x + w, y, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: `${id}_n2`, x: x + w, y: y + h, handleIn: null, handleOut: null, nodeType: 'corner' },
      { id: `${id}_n3`, x, y: y + h, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
  };
}

function makeBaseGlyph(id = 'glyph_teh'): GlyphDefinition {
  return {
    id,
    productionName: id,
    category: 'arabic_letters',
    baseChar: 'ت',
    referenceDisplay: 'ت',
    unicode: 'U+062A',
    baseUnicode: 'U+062A',
    arabicName: 'تاء',
    transliteration: 'Teh',
    joiningType: 'dual',
    form: 'isolated',
    openTypeFeature: null,
    required: true,
    status: 'empty',
    asset: null,
    metrics: {
      advanceWidth: 600,
      leftSideBearing: 50,
      rightSideBearing: 50,
      scaleX: 1,
      scaleY: 1,
      offsetX: 0,
      offsetY: 0,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    components: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function buildTestGlyphWithSpineAndDots(): {
  glyph: GlyphDefinition;
  spine: LiveSpineStroke;
} {
  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 80, y: 180, handleIn: null, handleOut: { x: 140, y: 40 }, nodeType: 'smooth' },
      { x: 460, y: 180, handleIn: { x: 380, y: 40 }, handleOut: null, nodeType: 'smooth' },
    ],
    { id: 'spine_body', name: 'Spine 1', baseWidth: 44, mode: 'calligraphic', baseAngleDeg: 55 },
  );
  const dot1 = makeRectContour('contour_1_0', 1, 200, 260, 50, 50, 'Dot 1');
  const dot2 = makeRectContour('contour_2_0', 2, 290, 290, 50, 50, 'Dot 2');

  const rawGlyph = makeBaseGlyph();
  const patch = buildCombinedGraphAndSpinesPatch(
    rawGlyph,
    { contours: [dot1, dot2], pathEntryCount: 2 },
    [spine],
    { resyncSpineIds: new Set([spine.id]) },
  );

  const glyph: GlyphDefinition = {
    ...rawGlyph,
    ...patch,
  };
  return { glyph, spine };
}

test('extractCanvasSelectableObjects groups Live Spine contours and manual contours cleanly', () => {
  const { glyph, spine } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);

  assert.equal(objects.length, 3);
  const spineObj = objects.find((o) => o.kind === 'spine');
  const contourObjs = objects.filter((o) => o.kind === 'contour');
  assert.ok(spineObj, 'Expected 1 Live Spine object');
  assert.equal(spineObj.id, makeSpineObjectId(spine.id));
  assert.equal(contourObjs.length, 2);
  assert.ok(spineObj.svgPathD.startsWith('M '), 'Expected valid SVG path D');
  assert.ok(contourObjs[0].bounds.width > 40);
});

test('selectObjectsInMarquee selects intersecting unlocked visible objects and skips locked ones', () => {
  const { glyph } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  // Lock Dot 2
  const dot2Contour = graph.contours.find((c) => c.layerMeta?.name === 'Dot 2')!;
  dot2Contour.layerMeta = { ...dot2Contour.layerMeta!, locked: true };

  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);

  // Marquee covering both dots (x: 180..360, y: 240..360)
  const selected = selectObjectsInMarquee(objects, 180, 240, 360, 360);
  assert.equal(selected.length, 1, 'Locked Dot 2 must be skipped');
  const dot1Obj = objects.find((o) => o.name === 'Dot 1')!;
  assert.deepEqual(selected, [dot1Obj.id]);
});

test('translateCanvasObjects moves only selected object and leaves siblings untouched', () => {
  const { glyph } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const dot1 = objects.find((o) => o.name === 'Dot 1')!;
  const dot2Before = objects.find((o) => o.name === 'Dot 2')!;

  const res = translateCanvasObjects({
    rawGlyph: glyph,
    baseGraph: graph,
    baseSpines: spines,
    selectedObjectIds: new Set([dot1.id]),
    dx: 40,
    dy: -20,
  });

  assert.equal(res.changed, true);
  const updatedGlyph: GlyphDefinition = { ...glyph, ...res.patch };
  const afterObjects = extractCanvasSelectableObjects(
    buildEditableGraphFromGlyph(updatedGlyph),
    getGlyphLiveSpinesInFontSpace(updatedGlyph),
  );
  const dot1After = afterObjects.find((o) => o.id === res.resultObjectIds[0])!;
  const dot2After = afterObjects.find((o) => o.name === 'Dot 2')!;

  assert.equal(dot1After.bounds.minX, dot1.bounds.minX + 40);
  assert.equal(dot1After.bounds.minY, dot1.bounds.minY - 20);
  assert.equal(dot2After.bounds.minX, dot2Before.bounds.minX);
  assert.equal(dot2After.bounds.minY, dot2Before.bounds.minY);
});

test('translateCanvasObjects with duplicate=true clones both manual contours and Live Spines without baking', () => {
  const { glyph, spine } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const dot1 = objects.find((o) => o.name === 'Dot 1')!;
  const spineObj = objects.find((o) => o.kind === 'spine')!;

  const res = translateCanvasObjects({
    rawGlyph: glyph,
    baseGraph: graph,
    baseSpines: spines,
    selectedObjectIds: new Set([dot1.id, spineObj.id]),
    dx: 120,
    dy: 30,
    duplicate: true,
    stamp: 'clone1',
  });

  assert.equal(res.changed, true);
  assert.equal(res.nextSpines.length, 2, 'Cloned Live Spine must remain a live spine');
  assert.equal(res.resultObjectIds.length, 2);

  const updatedGlyph: GlyphDefinition = { ...glyph, ...res.patch };
  const afterGraph = buildEditableGraphFromGlyph(updatedGlyph);
  const afterSpines = getGlyphLiveSpinesInFontSpace(updatedGlyph);
  const afterObjects = extractCanvasSelectableObjects(afterGraph, afterSpines);

  assert.equal(afterSpines.length, 2, 'Serialized glyph must preserve both Live Spines');
  assert.equal(afterObjects.length, 5, '3 original + 2 cloned objects');

  // Verify returned resultObjectIds match re-parsed canvas object IDs exactly!
  for (const resId of res.resultObjectIds) {
    assert.ok(
      afterObjects.some((o) => o.id === resId),
      `Result ID ${resId} must exist after buildEditableGraphFromGlyph re-parse`,
    );
  }

  // Original spine stayed put, cloned spine shifted by (+120, +30)
  const origSpine = afterSpines.find((s) => s.id === spine.id)!;
  const clonedSpine = afterSpines.find((s) => s.id !== spine.id)!;
  assert.equal(origSpine.nodes[0].x, 80);
  assert.equal(clonedSpine.nodes[0].x, 200);
  assert.equal(clonedSpine.nodes[0].y, 210);
});

test('scaleCanvasObjects scales selected manual contour & Live Spine and resyncs spine outline', () => {
  const { glyph, spine } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const spineObj = objects.find((o) => o.kind === 'spine')!;
  const dot1Before = objects.find((o) => o.name === 'Dot 1')!;

  const res = scaleCanvasObjects({
    rawGlyph: glyph,
    baseGraph: graph,
    baseSpines: spines,
    selectedObjectIds: new Set([spineObj.id]),
    handle: 'e',
    initialBounds: spineObj.bounds,
    pointerFontX: spineObj.bounds.minX + spineObj.bounds.width * 1.5,
    pointerFontY: spineObj.bounds.maxY,
    aspectLocked: false,
    resyncLiveSpines: true,
  });

  assert.equal(res.changed, true);
  const updatedGlyph: GlyphDefinition = { ...glyph, ...res.patch };
  const afterSpines = getGlyphLiveSpinesInFontSpace(updatedGlyph);
  const afterObjects = extractCanvasSelectableObjects(
    buildEditableGraphFromGlyph(updatedGlyph),
    afterSpines,
  );
  const spineAfter = afterObjects.find((o) => o.id === makeSpineObjectId(spine.id))!;
  const dot1After = afterObjects.find((o) => o.name === 'Dot 1')!;

  assert.ok(spineAfter.bounds.width > spineObj.bounds.width * 1.35, 'Spine width should grow ~1.5x');
  assert.equal(dot1After.bounds.minX, dot1Before.bounds.minX, 'Unselected dot must remain untouched');
});

test('flipCanvasObjects mirrors selected objects horizontally without moving siblings', () => {
  const { glyph } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const spineObj = objects.find((o) => o.kind === 'spine')!;
  const origAngle = spines[0].baseAngleDeg;

  const res = flipCanvasObjects({
    rawGlyph: glyph,
    baseGraph: graph,
    baseSpines: spines,
    selectedObjectIds: new Set([spineObj.id]),
    axis: 'horizontal',
  });

  assert.equal(res.changed, true);
  assert.equal(res.nextSpines[0].baseAngleDeg, 180 - origAngle);
});

test('alignCanvasObjects aligns two dots to identical centerY', () => {
  const { glyph } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const dot1 = objects.find((o) => o.name === 'Dot 1')!;
  const dot2 = objects.find((o) => o.name === 'Dot 2')!;

  const res = alignCanvasObjects({
    rawGlyph: glyph,
    baseGraph: graph,
    baseSpines: spines,
    selectedObjectIds: new Set([dot1.id, dot2.id]),
    alignment: 'centerY',
  });

  assert.equal(res.changed, true);
  const updatedGlyph: GlyphDefinition = { ...glyph, ...res.patch };
  const afterObjects = extractCanvasSelectableObjects(
    buildEditableGraphFromGlyph(updatedGlyph),
    getGlyphLiveSpinesInFontSpace(updatedGlyph),
  );
  const d1 = afterObjects.find((o) => o.name === 'Dot 1')!;
  const d2 = afterObjects.find((o) => o.name === 'Dot 2')!;
  const cy1 = (d1.bounds.minY + d1.bounds.maxY) * 0.5;
  const cy2 = (d2.bounds.minY + d2.bounds.maxY) * 0.5;
  assert.ok(Math.abs(cy1 - cy2) < 0.1, `Expected aligned centerY, got ${cy1} vs ${cy2}`);
});

test('deleteCanvasObjects removes selected objects and yields empty status when all deleted', () => {
  const { glyph } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const dot1 = objects.find((o) => o.name === 'Dot 1')!;

  const partial = deleteCanvasObjects({
    rawGlyph: glyph,
    baseGraph: graph,
    baseSpines: spines,
    selectedObjectIds: new Set([dot1.id]),
  });
  assert.equal(partial.changed, true);
  const midGlyph: GlyphDefinition = { ...glyph, ...partial.patch };
  const midObjects = extractCanvasSelectableObjects(
    buildEditableGraphFromGlyph(midGlyph),
    getGlyphLiveSpinesInFontSpace(midGlyph),
  );
  assert.equal(midObjects.length, 2, 'Remaining spine + Dot 2 should stay intact');

  // Delete remaining objects -> status should become 'empty'
  const delAll = deleteCanvasObjects({
    rawGlyph: midGlyph,
    baseGraph: buildEditableGraphFromGlyph(midGlyph),
    baseSpines: getGlyphLiveSpinesInFontSpace(midGlyph),
    selectedObjectIds: new Set(midObjects.map((o) => o.id)),
  });
  assert.equal(delAll.changed, true);
  assert.equal(delAll.patch.status, 'empty');
  assert.equal(delAll.patch.asset?.normalizedPathData.length ?? 0, 0);
  assert.equal(delAll.patch.asset?.liveSpines, undefined);
});

test('extractClipboardPayload and pasteClipboardPayload copy across glyphs preserving Live Spines', () => {
  const { glyph } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const dot1 = objects.find((o) => o.name === 'Dot 1')!;
  const spineObj = objects.find((o) => o.kind === 'spine')!;

  const payload = extractClipboardPayload(
    glyph.id,
    graph,
    spines,
    new Set([dot1.id, spineObj.id]),
  );
  assert.ok(payload);
  assert.equal(payload.contours.length, 1);
  assert.equal(payload.spines.length, 1);

  const emptyTarget = makeBaseGlyph('glyph_beh');
  const pasted = pasteClipboardPayload({
    targetGlyph: emptyTarget,
    payload,
    dx: 0,
    dy: 0,
    stamp: 'paste1',
  });

  assert.equal(pasted.changed, true);
  assert.equal(pasted.patch.status, 'imported');
  const targetAfter: GlyphDefinition = { ...emptyTarget, ...pasted.patch };
  const targetObjects = extractCanvasSelectableObjects(
    buildEditableGraphFromGlyph(targetAfter),
    getGlyphLiveSpinesInFontSpace(targetAfter),
  );
  assert.equal(targetObjects.length, 2);
  assert.equal(getGlyphLiveSpinesInFontSpace(targetAfter).length, 1);
  for (const resId of pasted.resultObjectIds) {
    assert.ok(
      targetObjects.some((o) => o.id === resId),
      `Pasted ID ${resId} must match re-parsed canvas object`,
    );
  }
});

test('collectSiblingObjectSnapGuides and computeObjectsBoundingBox return accurate geometry', () => {
  const { glyph } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const dot1 = objects.find((o) => o.name === 'Dot 1')!;
  const dot2 = objects.find((o) => o.name === 'Dot 2')!;

  const union = computeObjectsBoundingBox(objects, new Set([dot1.id, dot2.id]))!;
  assert.equal(union.minX, 200);
  assert.equal(union.maxX, 340);
  assert.equal(union.minY, 260);
  assert.equal(union.maxY, 340);

  const guides = collectSiblingObjectSnapGuides(objects, new Set([dot1.id]));
  assert.ok(guides.x.includes(290), 'Expected Dot 2 left edge in sibling X snap guides');
  assert.ok(guides.y.includes(315), 'Expected Dot 2 center Y in sibling Y snap guides');
  assert.ok(!guides.x.includes(200), 'Selected Dot 1 must be excluded from its own sibling guides');
});

test('computeClipboardPayloadBounds and pasteClipboardPayloadAtPoint center pasted shapes at cursor', () => {
  const { glyph } = buildTestGlyphWithSpineAndDots();
  const graph = buildEditableGraphFromGlyph(glyph);
  const spines = getGlyphLiveSpinesInFontSpace(glyph);
  const objects = extractCanvasSelectableObjects(graph, spines);
  const dot1 = objects.find((o) => o.name === 'Dot 1')!;

  const payload = extractClipboardPayload(glyph.id, graph, spines, new Set([dot1.id]));
  assert.ok(payload);
  const bounds = computeClipboardPayloadBounds(payload)!;
  assert.equal(bounds.minX, 200);
  assert.equal(bounds.maxX, 250);
  assert.equal(bounds.minY, 260);
  assert.equal(bounds.maxY, 310);

  const pasted = pasteClipboardPayloadAtPoint({
    targetGlyph: glyph,
    payload,
    targetCenter: { x: 500, y: 400 },
    stamp: 'atpt',
  });
  assert.equal(pasted.changed, true);
  assert.equal(pasted.resultObjectIds.length, 1);

  const afterGlyph: GlyphDefinition = { ...glyph, ...pasted.patch };
  const afterObjs = extractCanvasSelectableObjects(
    buildEditableGraphFromGlyph(afterGlyph),
    getGlyphLiveSpinesInFontSpace(afterGlyph),
  );
  const pastedObj = afterObjs.find((o) => o.id === pasted.resultObjectIds[0])!;
  assert.ok(pastedObj);
  const cx = (pastedObj.bounds.minX + pastedObj.bounds.maxX) * 0.5;
  const cy = (pastedObj.bounds.minY + pastedObj.bounds.maxY) * 0.5;
  assert.ok(Math.abs(cx - 500) <= 0.5, `Expected pasted center X ~500, got ${cx}`);
  assert.ok(Math.abs(cy - 400) <= 0.5, `Expected pasted center Y ~400, got ${cy}`);
});
