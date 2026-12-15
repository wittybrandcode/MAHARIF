import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultFontMetrics,
  createDefaultGlyphMetrics,
  createDefaultSnapPreferences,
} from './fontUnits';
import type { GlyphDefinition, Guide } from './types';
import {
  collectSnapCandidates,
  computeCaliperMeasurement,
  computeCenteredAnchorX,
  computeContextMenuPosition,
  computeFitGlyphViewport,
  computeHundredPercentViewport,
  computeLeftSideBearingAdjustment,
  computeOutlineAlignmentMetrics,
  computeScaledGlyphMetrics,
  createEmptyHistory,
  extractTransformedOutlineDetails,
  fontToScreen,
  getReferencePixelsPerUnit,
  pushWorkspaceHistory,
  screenToFont,
  snapBoundingBoxTranslation,
  snapCoordinate,
  stepRedoHistory,
  stepUndoHistory,
  zoomViewportAtPoint,
  type WorkspaceViewport,
} from './workspaceEngine';

function createMockGlyph(): GlyphDefinition {
  const fm = createDefaultFontMetrics(1000);
  return {
    id: 'glyph_beh_medi',
    productionName: 'beh.medi',
    category: 'arabic_letters',
    baseChar: 'ب',
    referenceDisplay: 'ـبـ',
    unicode: null,
    baseUnicode: 'U+0628',
    arabicName: 'باء وسطية',
    transliteration: 'Beh',
    joiningType: 'dual',
    form: 'medial',
    openTypeFeature: 'medi',
    required: true,
    status: 'imported',
    asset: {
      id: 'asset_1',
      originalFilename: 'beh_medi.svg',
      importedAt: '2026-11-24T00:00:00.000Z',
      rawSvg: '<svg viewBox="0 0 400 300"><path d="M 0 0 L 400 0 L 400 300 L 0 300 Z"/></svg>',
      normalizedPathData: ['M 60 0 L 460 0 L 460 280 L 60 280 Z'],
      fillRule: 'nonzero',
      viewBox: { x: 0, y: 0, width: 400, height: 300 },
      boundsInFontUnits: { minX: 60, minY: 0, maxX: 460, maxY: 280, width: 400, height: 280 },
      warnings: [],
    },
    metrics: {
      ...createDefaultGlyphMetrics(fm),
      advanceWidth: 520,
      leftSideBearing: 60,
      rightSideBearing: 0,
    },
    anchors: [{ id: 'anc_1', name: 'bottom', anchorClass: 'bottom', x: 180, y: -120 }],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: '2026-11-24T00:00:00.000Z',
  };
}

test('fontToScreen / screenToFont round-trip and cursor-anchored zoom stay exact', () => {
  const vp: WorkspaceViewport = {
    originScreenX: 300,
    originScreenY: 520,
    pixelsPerUnit: 0.45,
  };

  const screenPt = fontToScreen(vp, 240, 560);
  const back = screenToFont(vp, screenPt.x, screenPt.y);
  assert.ok(Math.abs(back.x - 240) < 1e-9);
  assert.ok(Math.abs(back.y - 560) < 1e-9);

  // Zoom anchored at (480, 260) must keep the underlying font coordinate pinned
  const anchorX = 480;
  const anchorY = 260;
  const beforeFont = screenToFont(vp, anchorX, anchorY);
  const zoomed = zoomViewportAtPoint(vp, 0.9, anchorX, anchorY, 1000);
  const afterFont = screenToFont(zoomed, anchorX, anchorY);
  assert.ok(Math.abs(beforeFont.x - afterFont.x) < 1e-6);
  assert.ok(Math.abs(beforeFont.y - afterFont.y) < 1e-6);
});

test('computeFitGlyphViewport & computeHundredPercentViewport calibrate cleanly for 1000 and 2048 UPM', () => {
  const fm1000 = createDefaultFontMetrics(1000);
  const fm2048 = createDefaultFontMetrics(2048);
  const glyph = createMockGlyph();

  const fit = computeFitGlyphViewport(960, 640, fm1000, glyph);
  assert.ok(fit.pixelsPerUnit > 0.2 && fit.pixelsPerUnit < 2);

  const vp100_1000 = computeHundredPercentViewport(960, 640, fm1000, glyph);
  const vp100_2048 = computeHundredPercentViewport(960, 640, fm2048, glyph);
  assert.equal(vp100_1000.pixelsPerUnit, getReferencePixelsPerUnit(1000));
  assert.equal(vp100_2048.pixelsPerUnit, getReferencePixelsPerUnit(2048));
  assert.ok(vp100_1000.pixelsPerUnit > vp100_2048.pixelsPerUnit);
});

test('9-target snapping respects zoom-scaled screen tolerance, priority order, hidden guides, self-exclusion, and Alt bypass', () => {
  const fm = createDefaultFontMetrics(1000);
  const glyph = createMockGlyph();
  const prefs = createDefaultSnapPreferences(1000); // tolerancePx = 8, gridSpacing=50/5=10u

  const projectGuides: Guide[] = [
    { id: 'g_vis', orientation: 'vertical', position: 243, label: 'Stem', locked: false, visible: true, scope: 'project' },
    { id: 'g_hid', orientation: 'vertical', position: 413, label: 'Hidden', locked: false, visible: false, scope: 'project' },
  ];

  const candidates = collectSnapCandidates({
    fontMetrics: fm,
    glyph,
    projectGuides,
    snapPreferences: prefs,
    excludeSelfOutline: true,
  });

  // At 0.5 px/u, 8px = 16 font units -> 254 snaps to visible guide 243 (11u away, guides > grid)
  const lowZoomSnap = snapCoordinate(254, 'x', candidates, prefs, 0.5, false);
  assert.equal(lowZoomSnap.snapped, true);
  assert.equal(lowZoomSnap.target, 'guides');
  assert.equal(lowZoomSnap.value, 243);

  // Anchor at 180 has higher priority than metrics/grid
  const anchorSnap = snapCoordinate(185, 'x', candidates, prefs, 0.5, false);
  assert.equal(anchorSnap.snapped, true);
  assert.equal(anchorSnap.target, 'anchors');
  assert.equal(anchorSnap.value, 180);

  // At 2.5 px/u, 8px = 3.2 font units -> 254 does not snap to 243 (11u) or grid 250 (4u)
  const highZoomNoSnap = snapCoordinate(254, 'x', candidates, prefs, 2.5, false);
  assert.equal(highZoomNoSnap.snapped, false);

  // Hidden guide at 413 must never be snapped to even 1u away (grid 410 is 4u away > 3.2u)
  const hiddenSkip = snapCoordinate(414, 'x', candidates, prefs, 2.5, false);
  assert.equal(hiddenSkip.snapped, false);

  // Alt bypass disables snapping cleanly without altering input
  const bypassed = snapCoordinate(254, 'x', candidates, prefs, 0.5, true);
  assert.equal(bypassed.snapped, false);
  assert.equal(bypassed.value, 254);

  // Toggling snapping off preserves raw coordinates
  const disabledPrefs = { ...prefs, enabled: false };
  const disabledRes = snapCoordinate(254, 'x', candidates, disabledPrefs, 0.5, false);
  assert.equal(disabledRes.snapped, false);
  assert.equal(disabledRes.value, 254);

  // Bounding box translation snaps bottom/minY to baseline (0) when no higher-priority anchor is closer
  const noAnchorGlyph = { ...glyph, anchors: [] };
  const candidatesNoAnchor = collectSnapCandidates({
    fontMetrics: fm,
    glyph: noAnchorGlyph,
    projectGuides,
    snapPreferences: prefs,
    excludeSelfOutline: true,
  });
  const bboxSnap = snapBoundingBoxTranslation({
    proposedOffsetX: 10,
    proposedOffsetY: -4,
    rawBounds: noAnchorGlyph.asset!.boundsInFontUnits,
    scaleX: 1,
    scaleY: 1,
    candidates: candidatesNoAnchor,
    snapPreferences: prefs,
    pixelsPerUnit: 0.8,
  });
  assert.equal(bboxSnap.offsetY, 0);
  assert.equal(bboxSnap.snapY?.target, 'metrics');
});

test('8-handle aspect-locked scaling pins opposite corner and updates LSB/RSB accurately', () => {
  const glyph = createMockGlyph();
  const scaled = computeScaledGlyphMetrics({
    handle: 'ne',
    initialMetrics: glyph.metrics,
    rawBounds: glyph.asset!.boundsInFontUnits,
    pointerFontX: 660, // width becomes 600 instead of 400 (1.5x)
    pointerFontY: 420,
    aspectLocked: true,
  });

  // Opposite SW corner (60, 0) stays pinned -> LSB remains 60
  assert.equal(scaled.leftSideBearing, 60);
  assert.equal(scaled.scaleX, 1.5);
  assert.equal(scaled.scaleY, 1.5);
  assert.equal(scaled.rightSideBearing, 520 - (60 + 600));
});

test('workspace Undo / Redo stack restores and replays snapshots deterministically', () => {
  const glyph = createMockGlyph();
  let history = createEmptyHistory();

  const snap0 = {
    glyphId: glyph.id,
    glyphMetrics: { ...glyph.metrics },
    glyphGuides: [],
    glyphAnchors: [...glyph.anchors],
    projectGuides: [],
  };
  const snap1 = {
    ...snap0,
    glyphMetrics: { ...glyph.metrics, offsetX: 40, advanceWidth: 560 },
  };
  const snap2 = {
    ...snap1,
    glyphMetrics: { ...snap1.glyphMetrics, offsetX: 80, advanceWidth: 600 },
  };

  history = pushWorkspaceHistory(history, snap0);
  history = pushWorkspaceHistory(history, snap1);

  const u1 = stepUndoHistory(history, snap2);
  assert.equal(u1.restored?.glyphMetrics.offsetX, 40);
  history = u1.nextHistory;

  const u2 = stepUndoHistory(history, u1.restored!);
  assert.equal(u2.restored?.glyphMetrics.offsetX, 0);
  history = u2.nextHistory;

  const r1 = stepRedoHistory(history, u2.restored!);
  assert.equal(r1.restored?.glyphMetrics.offsetX, 40);
});

test('extractTransformedOutlineDetails extracts transformed on-curve nodes and cubic Bezier handles', () => {
  const glyph = createMockGlyph();
  glyph.asset!.normalizedPathData = ['M 0 0 C 50 100 150 200 200 100 L 200 0 Z'];
  glyph.metrics.scaleX = 2;
  glyph.metrics.scaleY = 1.5;
  glyph.metrics.offsetX = 100;
  glyph.metrics.offsetY = 50;

  const details = extractTransformedOutlineDetails(glyph);
  assert.equal(details.contourCount, 1);
  assert.equal(details.onCurveNodes.length, 3);
  assert.equal(details.controlHandles.length, 2);

  assert.deepEqual(
    { x: details.onCurveNodes[0].x, y: details.onCurveNodes[0].y, kind: details.onCurveNodes[0].kind },
    { x: 100, y: 50, kind: 'move' },
  );
  assert.deepEqual(
    { x: details.onCurveNodes[1].x, y: details.onCurveNodes[1].y, kind: details.onCurveNodes[1].kind },
    { x: 500, y: 200, kind: 'curve' },
  );
  assert.deepEqual(
    {
      x: details.controlHandles[0].x,
      y: details.controlHandles[0].y,
      anchorX: details.controlHandles[0].anchorX,
      anchorY: details.controlHandles[0].anchorY,
    },
    { x: 200, y: 200, anchorX: 100, anchorY: 50 },
  );
  assert.deepEqual(
    {
      x: details.controlHandles[1].x,
      y: details.controlHandles[1].y,
      anchorX: details.controlHandles[1].anchorX,
      anchorY: details.controlHandles[1].anchorY,
    },
    { x: 400, y: 350, anchorX: 500, anchorY: 200 },
  );
});

test('computeOutlineAlignmentMetrics and computeLeftSideBearingAdjustment maintain LSB + width + RSB = AW', () => {
  const fm = createDefaultFontMetrics(1000); // defaultSideBearing = 50, arabicBodyHeight = 560
  const glyph = createMockGlyph(); // width = 400, height = 280, AW = 520

  const centered = computeOutlineAlignmentMetrics({
    command: 'center_horizontal',
    glyph,
    fontMetrics: fm,
  });
  assert.ok(centered);
  assert.equal(centered.leftSideBearing, 60);
  assert.equal(centered.rightSideBearing, 60);
  assert.equal(centered.leftSideBearing + 400 + centered.rightSideBearing, centered.advanceWidth);

  const balanced = computeOutlineAlignmentMetrics({
    command: 'balance_bearings',
    glyph,
    fontMetrics: fm,
  });
  assert.ok(balanced);
  assert.equal(balanced.leftSideBearing, 50);
  assert.equal(balanced.rightSideBearing, 50);
  assert.equal(balanced.advanceWidth, 500);

  const bodyFit = computeOutlineAlignmentMetrics({
    command: 'fit_arabic_body',
    glyph,
    fontMetrics: fm,
  });
  assert.ok(bodyFit);
  assert.equal(bodyFit.scaleX, 2); // 560 / 280
  assert.equal(bodyFit.scaleY, 2);
  assert.equal(bodyFit.leftSideBearing, 50);
  assert.equal(bodyFit.advanceWidth, 900); // 50 + 800 + 50

  const shiftedLsb = computeLeftSideBearingAdjustment({
    targetLsbFontX: 95,
    initialMetrics: glyph.metrics,
    rawBounds: glyph.asset!.boundsInFontUnits,
  });
  assert.equal(shiftedLsb.leftSideBearing, 95);
  assert.equal(shiftedLsb.rightSideBearing, 520 - (95 + 400));
});

test('computeCaliperMeasurement calculates exact deltas, Euclidean distance, and angle', () => {
  const m = computeCaliperMeasurement({ x: 100, y: 120 }, { x: 400, y: 520 });
  assert.equal(m.dx, 300);
  assert.equal(m.dy, 400);
  assert.equal(m.distance, 500);
  assert.equal(m.midpoint.x, 250);
  assert.equal(m.midpoint.y, 320);
  assert.ok(Math.abs(m.angleDeg - 53.1) < 0.2);
});

test('computeContextMenuPosition keeps menus inside viewport and flips submenus near right edge', () => {
  const nearBottomRight = computeContextMenuPosition({
    clientX: 1380,
    clientY: 840,
    menuWidth: 240,
    menuHeight: 300,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(nearBottomRight.left, 1440 - 240 - 8);
  assert.equal(nearBottomRight.top, 900 - 300 - 8);
  assert.equal(nearBottomRight.openSubmenuLeft, true);

  const normalPos = computeContextMenuPosition({
    clientX: 200,
    clientY: 160,
    menuWidth: 240,
    menuHeight: 300,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(normalPos.left, 200);
  assert.equal(normalPos.top, 160);
  assert.equal(normalPos.openSubmenuLeft, false);
});

test('computeCenteredAnchorX aligns to transformed outline center or advance midpoint', () => {
  const glyph = createMockGlyph(); // bounds [60..460], center = 260
  assert.equal(computeCenteredAnchorX(glyph), 260);

  const emptyGlyph = { ...glyph, asset: null };
  assert.equal(computeCenteredAnchorX(emptyGlyph), 260);
});

test('grid snapping always resolves to exact integer font units without fractions', () => {
  const legacyNonDivisiblePrefs = {
    ...createDefaultSnapPreferences(1000),
    gridSpacing: 50,
    gridSubdivisions: 6, // 50/6 = 8.333 -> resolves to exact 8u integer step
    targets: {
      grid: true,
      guides: false,
      metrics: false,
      advance_width: false,
      side_bearings: false,
      glyph_bounds: false,
      anchors: false,
      nodes: false,
      smart_alignment: false,
    },
  };

  const snapped = snapCoordinate(
    25.2,
    'x',
    { x: [], y: [] },
    legacyNonDivisiblePrefs,
    1.0,
    false,
  );
  assert.equal(snapped.snapped, true);
  assert.equal(snapped.target, 'grid');
  assert.equal(snapped.value, 24);
  assert.equal(Number.isInteger(snapped.value), true);

  // At deep zoom (12 px/u), zoom-adaptive micro-grid automatically snaps to exact 1u integers
  const unitZoomSnap = snapCoordinate(
    253.7,
    'x',
    { x: [], y: [] },
    { ...legacyNonDivisiblePrefs, gridSpacing: 120, gridSubdivisions: 6 },
    12.0,
    false,
  );
  assert.equal(unitZoomSnap.snapped, true);
  assert.equal(unitZoomSnap.target, 'grid');
  assert.equal(unitZoomSnap.value, 254);
  assert.equal(Number.isInteger(unitZoomSnap.value), true);
});

