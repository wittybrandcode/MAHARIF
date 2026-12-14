import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustCubicSegmentCurve, buildEditableGraphFromGlyph } from '../../../domain/nodeToolEngine';
import { createStarterProject } from '../../../domain/projectFactory';
import { inspectAndNormalizeSvg } from '../../../domain/svgImporter';
import type { FontProject, GlyphDefinition, Guide } from '../../../domain/types';
import type { WorkspaceSnapshot, WorkspaceViewport } from '../../../domain/workspaceEngine';
import type { ActiveTool, InspectorTab, PenDraftPoint } from '../workspaceTypes';
import { commitDragMouseUp, type DragCommitContext } from './dragCommitHandler';
import { computeTransientDragBadgeModel } from './dragReadoutModel';
import { processDragMouseMove } from './dragSessionHandlers';
import {
  handleWorkspaceKeyDown,
  type WorkspaceKeyHandlerContext,
  type WorkspaceKeyboardEventLike,
} from './useWorkspaceKeyboardShortcuts';
import {
  computeOutlineScreenBoxAndHandles,
  computeRulerTicks,
  getTrackedAxisFontValues,
} from './useWorkspaceViewport';

function buildSnapshot(project: FontProject, glyph: GlyphDefinition): WorkspaceSnapshot {
  return {
    glyphId: glyph.id,
    glyphMetrics: { ...glyph.metrics },
    glyphGuides: glyph.guides.map((g) => ({ ...g })),
    glyphAnchors: glyph.anchors.map((a) => ({ ...a })),
    projectGuides: project.userGuides.map((g) => ({ ...g })),
    normalizedPathData: glyph.asset ? [...glyph.asset.normalizedPathData] : undefined,
    boundsInFontUnits: glyph.asset ? { ...glyph.asset.boundsInFontUnits } : undefined,
  };
}

function makeGlyphProjectFixture(): { project: FontProject; glyph: GlyphDefinition } {
  const project = createStarterProject();
  const target = project.glyphs.find((g) => g.productionName === 'beh') ?? project.glyphs[0];
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 100 100 L 400 100 L 400 400 L 100 400 Z"/></svg>';
  const analysis = inspectAndNormalizeSvg(svg, target, project.metrics);
  assert.equal(analysis.ok, true);
  target.asset = {
    id: 'asset_beh',
    originalFilename: 'beh.svg',
    importedAt: new Date().toISOString(),
    rawSvg: svg,
    normalizedPathData: analysis.normalizedPathData,
    fillRule: 'nonzero',
    viewBox: analysis.viewBox,
    boundsInFontUnits: analysis.boundsInFontUnits!,
    warnings: [],
  };
  target.anchors = [{ id: 'anc_top', name: 'top', anchorClass: 'top', x: 250, y: 520 }];
  target.status = 'ready';
  return { project, glyph: target };
}

test('useWorkspaceViewport helpers compute screen handle coordinates, ticks, and tracked drag axes', () => {
  const viewport: WorkspaceViewport = {
    originScreenX: 200,
    originScreenY: 500,
    pixelsPerUnit: 0.5,
  };

  const { outlineScreenBox, handlePositions } = computeOutlineScreenBoxAndHandles(viewport, {
    minX: 100,
    minY: 100,
    maxX: 400,
    maxY: 400,
    width: 300,
    height: 300,
  });
  assert.ok(outlineScreenBox);
  assert.equal(outlineScreenBox.x, 250);
  assert.equal(outlineScreenBox.y, 300);
  assert.equal(outlineScreenBox.width, 150);
  assert.equal(outlineScreenBox.height, 150);
  assert.equal(handlePositions.length, 8);
  assert.deepEqual(
    handlePositions.find((h) => h.handle === 'se'),
    { handle: 'se', cx: 400, cy: 450 },
  );

  const tiny = computeOutlineScreenBoxAndHandles(viewport, {
    minX: 0,
    minY: 0,
    maxX: 1,
    maxY: 1,
    width: 1,
    height: 1,
  });
  assert.equal(tiny.outlineScreenBox?.width, 4);
  assert.equal(tiny.outlineScreenBox?.height, 4);

  const empty = computeOutlineScreenBoxAndHandles(viewport, null);
  assert.equal(empty.outlineScreenBox, null);
  assert.equal(empty.handlePositions.length, 0);

  const ticks = computeRulerTicks(viewport, 0, 200, 100, 50, 'x');
  assert.deepEqual(
    ticks.map((t) => ({ fontX: t.fontX, tier: t.tier })),
    [
      { fontX: 0, tier: 'major' },
      { fontX: 50, tier: 'mid' },
      { fontX: 100, tier: 'major' },
      { fontX: 150, tier: 'mid' },
      { fontX: 200, tier: 'major' },
    ],
  );

  const { project, glyph } = makeGlyphProjectFixture();
  const guides: Guide[] = [
    { id: 'vg1', orientation: 'vertical', position: 320, label: 'Stem', locked: false, visible: true, scope: 'project' },
    { id: 'hg1', orientation: 'horizontal', position: 440, label: 'Bar', locked: false, visible: true, scope: 'project' },
  ];
  assert.deepEqual(
    getTrackedAxisFontValues(
      {
        kind: 'move_guide',
        guideId: 'vg1',
        scope: 'project',
        orientation: 'vertical',
        hasMoved: true,
        initialSnapshot: buildSnapshot(project, glyph),
      },
      guides,
      glyph,
      { x: 10, y: 20 },
    ),
    { trackedFontX: 320, trackedFontY: 20 },
  );
  assert.deepEqual(
    getTrackedAxisFontValues(
      {
        kind: 'drag_new_guide',
        orientation: 'horizontal',
        currentPosition: 615,
        insideCanvas: true,
        initialSnapshot: buildSnapshot(project, glyph),
      },
      guides,
      glyph,
      { x: 10, y: 20 },
    ),
    { trackedFontX: 10, trackedFontY: 615 },
  );
});

test('commitDragMouseUp commits draw_shape, knife_cut, marquee_nodes, measure_caliper, and canvas-only guides', () => {
  const { project, glyph } = makeGlyphProjectFixture();
  const updates: Array<{ id: string; patch: Partial<GlyphDefinition> }> = [];
  const state = {
    updatedGuides: null as Guide[] | null,
    selectedGuide: null as string | null,
    measurement: null as { p1: { x: number; y: number }; p2: { x: number; y: number } } | null,
    selectedNodes: [] as string[],
    historyCalls: 0,
  };

  const makeCtx = (overrides: Partial<DragCommitContext>): DragCommitContext => ({
    dragState: { kind: 'measure_caliper', p1: { x: 0, y: 0 }, p2: { x: 0, y: 0 } },
    overlay: null,
    pendingProjectGuides: null,
    rawGlyph: glyph,
    glyph,
    project,
    recordHistoryPoint: () => {
      state.historyCalls += 1;
    },
    onUpdateGlyph: (id, patch) => updates.push({ id, patch }),
    onUpdateUserGuides: (g) => {
      state.updatedGuides = g;
    },
    setSelectedGuideId: (next) => {
      state.selectedGuide = typeof next === 'function' ? next(state.selectedGuide) : next;
    },
    setMeasurementSegment: (next) => {
      state.measurement = typeof next === 'function' ? next(state.measurement) : next;
    },
    setSelectedNodeIds: (next) => {
      state.selectedNodes = typeof next === 'function' ? next(state.selectedNodes) : next;
    },
    setSelectedHandle: () => {},
    ...overrides,
  });

  // 1. New guide inside vs outside canvas
  commitDragMouseUp(
    makeCtx({
      dragState: {
        kind: 'drag_new_guide',
        orientation: 'vertical',
        currentPosition: 250,
        insideCanvas: false,
        initialSnapshot: buildSnapshot(project, glyph),
      },
    }),
  );
  assert.equal(state.updatedGuides, null);

  commitDragMouseUp(
    makeCtx({
      dragState: {
        kind: 'drag_new_guide',
        orientation: 'vertical',
        currentPosition: 250,
        insideCanvas: true,
        initialSnapshot: buildSnapshot(project, glyph),
      },
    }),
  );
  const updatedGuidesAfterInside = state.updatedGuides as Guide[] | null;
  assert.ok(updatedGuidesAfterInside);
  assert.equal(updatedGuidesAfterInside.length, project.userGuides.length + 1);
  assert.ok(state.selectedGuide);
  assert.equal(state.historyCalls, 1);

  // 2. Measure caliper sets segment only above >2 unit drag
  commitDragMouseUp(
    makeCtx({
      dragState: { kind: 'measure_caliper', p1: { x: 10, y: 10 }, p2: { x: 11, y: 11 } },
    }),
  );
  assert.equal(state.measurement, null);
  commitDragMouseUp(
    makeCtx({
      dragState: { kind: 'measure_caliper', p1: { x: 10, y: 10 }, p2: { x: 110, y: 10 } },
    }),
  );
  assert.deepEqual(state.measurement, { p1: { x: 10, y: 10 }, p2: { x: 110, y: 10 } });

  // 3. Draw shape appends contour & selects newly drawn nodes
  commitDragMouseUp(
    makeCtx({
      dragState: {
        kind: 'draw_shape',
        shapeKind: 'rect',
        startFontX: 450,
        startFontY: 100,
        currentFontX: 600,
        currentFontY: 300,
        constrainSquare: false,
      },
    }),
  );
  assert.equal(updates.length, 1);
  assert.ok(updates[0].patch.asset);
  assert.equal(state.selectedNodes.length, 4);

  // 4. Knife cut splits existing square contour cleanly
  const bounds = glyph.asset!.boundsInFontUnits;
  const midY = (bounds.minY + bounds.maxY) / 2;
  commitDragMouseUp(
    makeCtx({
      dragState: {
        kind: 'knife_cut',
        p1: { x: bounds.minX - 50, y: midY },
        p2: { x: bounds.maxX + 50, y: midY },
      },
    }),
  );
  assert.equal(updates.length, 2);
  assert.equal(state.selectedNodes.length, 0);

  // 5. Marquee selects enclosed nodes
  commitDragMouseUp(
    makeCtx({
      dragState: {
        kind: 'marquee_nodes',
        startFontX: bounds.minX - 20,
        startFontY: bounds.minY - 20,
        currentFontX: bounds.maxX + 20,
        currentFontY: bounds.maxY + 20,
        additive: false,
      },
    }),
  );
  assert.ok(state.selectedNodes.length >= 4);
});

test('handleWorkspaceKeyDown respects typing guards, tool switches, Undo/Redo, Shift+Arrow nudge, and Escape', () => {
  const { project, glyph } = makeGlyphProjectFixture();
  const state = {
    activeTool: 'select' as ActiveTool,
    inspectorTab: 'transform' as InspectorTab,
    undoCount: 0,
    redoCount: 0,
    zoomFactorCalls: [] as number[],
    selectedGlyphId: glyph.id,
    selectedAnchorId: glyph.anchors[0].id as string | null,
    selectedNodeIds: ['n1'] as string[],
    dragCleared: 0,
    latestPatch: null as Partial<GlyphDefinition> | null,
    prevented: 0,
    unionCount: 0,
  };

  const makeCtx = (): WorkspaceKeyHandlerContext => ({
    project,
    glyph,
    activeTool: state.activeTool,
    setActiveTool: (next) => {
      state.activeTool = typeof next === 'function' ? next(state.activeTool) : next;
    },
    setSpacePressed: () => {},
    inspectorTab: state.inspectorTab,
    setInspectorTab: (next) => {
      state.inspectorTab = typeof next === 'function' ? next(state.inspectorTab) : next;
    },
    selectedAnchorId: state.selectedAnchorId,
    setSelectedAnchorId: (next) => {
      state.selectedAnchorId = typeof next === 'function' ? next(state.selectedAnchorId) : next;
    },
    selectedNodeIds: state.selectedNodeIds,
    setSelectedNodeIds: (next) => {
      state.selectedNodeIds = typeof next === 'function' ? next(state.selectedNodeIds) : next;
    },
    selectedHandle: null,
    setSelectedHandle: () => {},
    penDraftPoints: [],
    setPenDraftPoints: () => {},
    setShowNodes: () => {},
    setShowDimensions: () => {},
    setWireframeMode: () => {},
    setShowCrosshair: () => {},
    setShowContextPreview: () => {},
    setMeasurementSegment: () => {},
    onClearDrag: () => {
      state.dragCleared += 1;
    },
    onClearContextMenu: () => {},
    handleUndo: () => {
      state.undoCount += 1;
    },
    handleRedo: () => {
      state.redoCount += 1;
    },
    handleZoomByFactor: (f) => {
      state.zoomFactorCalls.push(f);
    },
    handleFitGlyph: () => {},
    handleZoomHundredPercent: () => {},
    toggleGrid: () => {},
    toggleMasterSnap: () => {},
    recordHistoryPoint: () => {},
    onSelectGlyph: (id) => {
      state.selectedGlyphId = id;
    },
    onUpdateGlyph: (_id, patch) => {
      state.latestPatch = patch;
    },
    handleUnionContours: () => {
      state.unionCount += 1;
    },
    setAltPressed: () => {},
    setShiftPressed: () => {},
  });

  const makeKeyEvent = (
    key: string,
    opts: Partial<WorkspaceKeyboardEventLike> = {},
  ): WorkspaceKeyboardEventLike => ({
    key,
    code: opts.code ?? `Key${key.toUpperCase()}`,
    ctrlKey: opts.ctrlKey ?? false,
    metaKey: opts.metaKey ?? false,
    altKey: opts.altKey ?? false,
    shiftKey: opts.shiftKey ?? false,
    target: opts.target ?? null,
    preventDefault: () => {
      state.prevented += 1;
    },
  });

  // 1. Typing target ignores shortcuts including Ctrl+Z
  const fakeInput = { tagName: 'INPUT', isContentEditable: false } as unknown as EventTarget;
  handleWorkspaceKeyDown(makeKeyEvent('z', { ctrlKey: true, target: fakeInput }), makeCtx());
  handleWorkspaceKeyDown(makeKeyEvent('p', { target: fakeInput }), makeCtx());
  assert.equal(state.undoCount, 0);
  assert.equal(state.activeTool, 'select');

  // 2. Ctrl+Z & Ctrl+Shift+Z trigger Undo and Redo
  handleWorkspaceKeyDown(makeKeyEvent('z', { ctrlKey: true }), makeCtx());
  handleWorkspaceKeyDown(makeKeyEvent('z', { ctrlKey: true, shiftKey: true }), makeCtx());
  assert.equal(state.undoCount, 1);
  assert.equal(state.redoCount, 1);

  // 3. Tool switch keys (`p`, `n`)
  handleWorkspaceKeyDown(makeKeyEvent('p'), makeCtx());
  assert.equal(state.activeTool, 'pen');
  handleWorkspaceKeyDown(makeKeyEvent('n'), makeCtx());
  assert.equal(state.activeTool, 'nodes');

  // 4. Shift+ArrowRight nudges outline by +10 and keeps LSB + width + RSB = advanceWidth
  state.activeTool = 'select';
  handleWorkspaceKeyDown(makeKeyEvent('ArrowRight', { shiftKey: true }), makeCtx());
  assert.ok(state.latestPatch?.metrics);
  assert.equal(state.latestPatch.metrics.offsetX, glyph.metrics.offsetX + 10);

  // 5. Zoom + and glyph cycling ]
  handleWorkspaceKeyDown(makeKeyEvent('+'), makeCtx());
  assert.deepEqual(state.zoomFactorCalls, [1.25]);
  handleWorkspaceKeyDown(makeKeyEvent(']'), makeCtx());
  assert.notEqual(state.selectedGlyphId, glyph.id);

  // 6. Escape clears node selection & drag
  handleWorkspaceKeyDown(makeKeyEvent('Escape'), makeCtx());
  assert.equal(state.selectedNodeIds.length, 0);
  assert.equal(state.dragCleared, 1);

  // 7. Shift+U triggers Union Contours (ignored while typing)
  handleWorkspaceKeyDown(makeKeyEvent('U', { shiftKey: true, target: fakeInput }), makeCtx());
  assert.equal(state.unionCount, 0);
  handleWorkspaceKeyDown(makeKeyEvent('U', { shiftKey: true }), makeCtx());
  assert.equal(state.unionCount, 1);
  assert.ok(state.prevented >= 5);
});

test('processDragMouseMove & commitDragMouseUp support drag_segment, Shift handle lock, and Pen Alt/Shift/Space', () => {
  const { project, glyph } = makeGlyphProjectFixture();
  const snapshot = buildSnapshot(project, glyph);
  const graph = buildEditableGraphFromGlyph(glyph);

  let transientOverlay: any = null;
  let penPoints: PenDraftPoint[] = [
    { x: 100, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
    { x: 300, y: 200, handleIn: { x: 240, y: 200 }, handleOut: { x: 360, y: 200 }, nodeType: 'smooth' },
  ];
  const penAnchorRef = { current: { x: 300, y: 200 } };
  const penLastFpRef = { current: { x: 360, y: 200 } };

  // 1. Direct drag_segment promotes straight line to curve and commits with 1 history point
  const segDragState = {
    kind: 'drag_segment' as const,
    contourId: graph.contours[0].id,
    segmentIndex: 0,
    t: 0.5,
    startFontX: 250,
    startFontY: 100,
    initialGraph: graph,
    initialSnapshot: snapshot,
    hasMoved: true,
  };
  processDragMouseMove({
    e: { clientX: 0, clientY: 0, shiftKey: false, altKey: false } as MouseEvent,
    dragState: segDragState,
    rawGlyph: glyph,
    glyph,
    project,
    viewport: { originScreenX: 0, originScreenY: 600, pixelsPerUnit: 1 },
    projectGuides: project.userGuides,
    fp: { x: 250, y: 20 },
    inside: true,
    bypassSnap: false,
    setViewport: () => {},
    setActiveSnapX: () => {},
    setActiveSnapY: () => {},
    setDragState: () => {},
    setPenDraftPoints: () => {},
    applyTransientGlyphOverlay: (o) => {
      transientOverlay = o;
    },
    applyTransientProjectGuides: () => {},
  });
  assert.ok(transientOverlay?.normalizedPathData);
  assert.ok(transientOverlay.normalizedPathData[0].includes('C '), 'segment pull converted L segment to C');

  let historyCommitted = 0;
  let updatedAssetPath: string[] | undefined;
  commitDragMouseUp({
    dragState: segDragState,
    overlay: transientOverlay,
    pendingProjectGuides: null,
    rawGlyph: glyph,
    glyph,
    project,
    recordHistoryPoint: () => {
      historyCommitted += 1;
    },
    onUpdateGlyph: (_id, patch) => {
      updatedAssetPath = patch.asset?.normalizedPathData;
    },
    onUpdateUserGuides: () => {},
    setSelectedGuideId: () => {},
    setMeasurementSegment: () => {},
    setSelectedNodeIds: () => {},
    setSelectedHandle: () => {},
  });
  assert.equal(historyCommitted, 1);
  assert.deepEqual(updatedAssetPath, transientOverlay.normalizedPathData);

  // 2. Pen pull handle: Space moves anchor, Shift snaps angle to 45deg, Alt breaks symmetry
  processDragMouseMove({
    e: { clientX: 0, clientY: 0, shiftKey: false, altKey: false } as MouseEvent,
    dragState: { kind: 'pen_pull_handle', pointIndex: 1, anchorX: 300, anchorY: 200, dragged: true },
    rawGlyph: glyph,
    glyph,
    project,
    viewport: { originScreenX: 0, originScreenY: 600, pixelsPerUnit: 1 },
    projectGuides: project.userGuides,
    fp: { x: 380, y: 210 },
    inside: true,
    bypassSnap: false,
    spacePressed: true,
    penAnchorRef,
    penLastFpRef,
    setViewport: () => {},
    setActiveSnapX: () => {},
    setActiveSnapY: () => {},
    setDragState: () => {},
    setPenDraftPoints: (updater) => {
      penPoints = typeof updater === 'function' ? updater(penPoints) : updater;
    },
    applyTransientGlyphOverlay: () => {},
    applyTransientProjectGuides: () => {},
  });
  assert.deepEqual(penAnchorRef.current, { x: 320, y: 210 });
  assert.equal(penPoints[1].x, 320);
  assert.equal(penPoints[1].y, 210);

  // Release Space, hold Alt + Shift -> breaks symmetry ('corner'), preserves handleIn, snaps handleOut to 45°
  const preservedIn = { ...penPoints[1].handleIn! };
  processDragMouseMove({
    e: { clientX: 0, clientY: 0, shiftKey: true, altKey: true } as MouseEvent,
    dragState: { kind: 'pen_pull_handle', pointIndex: 1, anchorX: 320, anchorY: 210, dragged: true },
    rawGlyph: glyph,
    glyph,
    project,
    viewport: { originScreenX: 0, originScreenY: 600, pixelsPerUnit: 1 },
    projectGuides: project.userGuides,
    fp: { x: 420, y: 218 },
    inside: true,
    bypassSnap: true,
    spacePressed: false,
    penAnchorRef,
    penLastFpRef,
    setViewport: () => {},
    setActiveSnapX: () => {},
    setActiveSnapY: () => {},
    setDragState: () => {},
    setPenDraftPoints: (updater) => {
      penPoints = typeof updater === 'function' ? updater(penPoints) : updater;
    },
    applyTransientGlyphOverlay: () => {},
    applyTransientProjectGuides: () => {},
  });
  assert.equal(penPoints[1].nodeType, 'corner');
  assert.deepEqual(penPoints[1].handleIn, preservedIn);
  assert.equal(penPoints[1].handleOut!.y, 210);
});

test('computeTransientDragBadgeModel computes exact handle L/deg, pen pull, and node delta readouts only during active drag', () => {
  const { glyph } = makeGlyphProjectFixture();
  const baseGraph = buildEditableGraphFromGlyph(glyph);
  const c = baseGraph.contours[0];
  c.nodes[0].handleOut = { x: c.nodes[0].x + 118, y: c.nodes[0].y };
  const viewport: WorkspaceViewport = { originScreenX: 100, originScreenY: 600, pixelsPerUnit: 1 };
  const canvasSize = { width: 900, height: 600 };

  // Null when idle or before threshold move
  assert.equal(
    computeTransientDragBadgeModel({
      dragState: null,
      editableGraph: baseGraph,
      penDraftPoints: [],
      viewport,
      canvasSize,
    }),
    null,
  );
  assert.equal(
    computeTransientDragBadgeModel({
      dragState: {
        kind: 'move_handle',
        nodeId: c.nodes[0].id,
        which: 'out',
        initialGraph: baseGraph,
        initialSnapshot: buildSnapshot(createStarterProject(), glyph),
        hasMoved: false,
      },
      editableGraph: baseGraph,
      penDraftPoints: [],
      viewport,
      canvasSize,
    }),
    null,
  );

  // Active move_handle -> length + orthogonal angle flag
  const handleBadge = computeTransientDragBadgeModel({
    dragState: {
      kind: 'move_handle',
      nodeId: c.nodes[0].id,
      which: 'out',
      initialGraph: baseGraph,
      initialSnapshot: buildSnapshot(createStarterProject(), glyph),
      hasMoved: true,
    },
    editableGraph: baseGraph,
    penDraftPoints: [],
    viewport,
    canvasSize,
  });
  assert.ok(handleBadge);
  assert.equal(handleBadge.primaryText, 'L 118u · 0°');
  assert.equal(handleBadge.axisAligned, true);

  // Active pen_pull_handle -> L + angle
  const penBadge = computeTransientDragBadgeModel({
    dragState: {
      kind: 'pen_pull_handle',
      pointIndex: 0,
      anchorX: 100,
      anchorY: 100,
      dragged: true,
    },
    editableGraph: baseGraph,
    penDraftPoints: [
      { x: 100, y: 100, handleIn: { x: 100, y: 50 }, handleOut: { x: 100, y: 150 }, nodeType: 'smooth' },
    ],
    viewport,
    canvasSize,
  });
  assert.ok(penBadge);
  assert.equal(penBadge.primaryText, 'L 50u · 90°');
  assert.equal(penBadge.axisAligned, true);

  // Active move_nodes -> signed delta X/Y
  const movedGraph = {
    ...baseGraph,
    contours: [
      {
        ...c,
        nodes: c.nodes.map((n, idx) => (idx === 0 ? { ...n, x: n.x + 12, y: n.y - 4 } : n)),
      },
    ],
  };
  const nodesBadge = computeTransientDragBadgeModel({
    dragState: {
      kind: 'move_nodes',
      startFontX: c.nodes[0].x,
      startFontY: c.nodes[0].y,
      initialGraph: baseGraph,
      initialSnapshot: buildSnapshot(createStarterProject(), glyph),
      selectedNodeIds: [c.nodes[0].id],
      primaryNodeId: c.nodes[0].id,
      hasMoved: true,
    },
    editableGraph: movedGraph,
    penDraftPoints: [],
    viewport,
    canvasSize,
  });
  assert.ok(nodesBadge);
  assert.equal(nodesBadge.primaryText, 'ΔX +12 · ΔY -4');

  // Active drag_segment -> ΔX/ΔY at curve point t
  const n0 = c.nodes[0];
  const n1 = c.nodes[1];
  const mx = (n0.x + n1.x) / 2;
  const my = (n0.y + n1.y) / 2;
  const curvedGraph = adjustCubicSegmentCurve(baseGraph, c.id, 0, 0.5, 0, -60, false);
  const segBadge = computeTransientDragBadgeModel({
    dragState: {
      kind: 'drag_segment',
      contourId: c.id,
      segmentIndex: 0,
      t: 0.5,
      startFontX: mx,
      startFontY: my,
      initialGraph: baseGraph,
      initialSnapshot: buildSnapshot(createStarterProject(), glyph),
      hasMoved: true,
    },
    editableGraph: curvedGraph,
    penDraftPoints: [],
    viewport,
    canvasSize,
  });
  assert.ok(segBadge);
  assert.equal(segBadge.primaryText, 'ΔX 0 · ΔY -60');
});

test('handleWorkspaceKeyDown nudges active Bezier handle with Arrows (1u/10u) preserving smooth symmetry and supports M/Enter & B', () => {
  const project = createStarterProject();
  const target = project.glyphs.find((g) => g.productionName === 'beh') ?? project.glyphs[0];
  target.asset = {
    id: 'asset_curve',
    originalFilename: 'beh.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: ['M 100 100 C 100 220 220 300 300 300 C 380 300 500 220 500 100 Z'],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 100, minY: 100, maxX: 500, maxY: 300, width: 400, height: 200 },
    warnings: [],
  };
  target.metrics.offsetX = 0;
  target.metrics.offsetY = 0;
  target.metrics.scaleX = 1;
  target.metrics.scaleY = 1;

  let currentGlyph = target;
  const initialGraph = buildEditableGraphFromGlyph(currentGlyph);
  const apexNodeId = initialGraph.contours[0].nodes[1].id;
  const initialInY = initialGraph.contours[0].nodes[1].handleIn!.y;
  const initialOutY = initialGraph.contours[0].nodes[1].handleOut!.y;
  assert.equal(initialInY, 300);
  assert.equal(initialOutY, 300);

  let selectedNodeIds: string[] = [apexNodeId];
  let selectedHandle: { nodeId: string; which: 'in' | 'out' } | null = {
    nodeId: apexNodeId,
    which: 'out',
  };
  let activeTool: ActiveTool = 'nodes';
  let historyCount = 0;

  const buildCtx = (): WorkspaceKeyHandlerContext => ({
    project,
    glyph: currentGlyph,
    activeTool,
    setActiveTool: (next) => {
      activeTool = typeof next === 'function' ? next(activeTool) : next;
    },
    setSpacePressed: () => {},
    inspectorTab: 'transform',
    setInspectorTab: () => {},
    selectedAnchorId: null,
    setSelectedAnchorId: () => {},
    selectedNodeIds,
    setSelectedNodeIds: (next) => {
      selectedNodeIds = typeof next === 'function' ? next(selectedNodeIds) : next;
    },
    selectedHandle,
    setSelectedHandle: (next) => {
      selectedHandle = typeof next === 'function' ? next(selectedHandle) : next;
    },
    penDraftPoints: [],
    setPenDraftPoints: () => {},
    setShowNodes: () => {},
    setShowDimensions: () => {},
    setWireframeMode: () => {},
    setShowCrosshair: () => {},
    setShowContextPreview: () => {},
    setMeasurementSegment: () => {},
    onClearDrag: () => {},
    onClearContextMenu: () => {},
    handleUndo: () => {},
    handleRedo: () => {},
    handleZoomByFactor: () => {},
    handleFitGlyph: () => {},
    handleZoomHundredPercent: () => {},
    toggleGrid: () => {},
    toggleMasterSnap: () => {},
    recordHistoryPoint: () => {
      historyCount += 1;
    },
    onSelectGlyph: () => {},
    onUpdateGlyph: (_id, patch) => {
      currentGlyph = {
        ...currentGlyph,
        ...patch,
        asset: patch.asset ?? currentGlyph.asset,
        metrics: patch.metrics ?? currentGlyph.metrics,
      };
    },
    handleUnionContours: () => {},
    setAltPressed: () => {},
    setShiftPressed: () => {},
  });

  const makeKey = (key: string, shiftKey = false): WorkspaceKeyboardEventLike => ({
    key,
    code: key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey,
    target: null,
    preventDefault: () => {},
  });

  // 1. ArrowUp + Shift nudges handleOut by +10u and tilts smooth opposite handleIn down cleanly
  handleWorkspaceKeyDown(makeKey('ArrowUp', true), buildCtx());
  assert.equal(historyCount, 1);
  assert.equal(activeTool, 'nodes');
  const afterHandleNudge = buildEditableGraphFromGlyph(currentGlyph);
  const apexAfterNudge = afterHandleNudge.contours[0].nodes[1];
  assert.equal(apexAfterNudge.handleOut!.y, 310);
  assert.ok(apexAfterNudge.handleIn!.y < 300, 'smooth opposite handle remained collinear');

  // 2. Press 'm' in Nodes mode on selected node toggles Smooth -> Corner (does NOT switch to measure)
  handleWorkspaceKeyDown(makeKey('m'), buildCtx());
  assert.equal(activeTool, 'nodes');
  const afterToggle = buildEditableGraphFromGlyph(currentGlyph);
  assert.equal(afterToggle.contours[0].nodes[1].nodeType, 'corner');

  // 3. Press 'Enter' toggles back Corner -> Smooth
  handleWorkspaceKeyDown(makeKey('Enter'), buildCtx());
  const afterEnter = buildEditableGraphFromGlyph(currentGlyph);
  assert.equal(afterEnter.contours[0].nodes[1].nodeType, 'smooth');

  // 4. Press 'b' balances handles on touching segments cleanly
  handleWorkspaceKeyDown(makeKey('b'), buildCtx());
  assert.ok(historyCount >= 3);

  // 5. Delete invokes Smart Delete (preserving curved arc handles) vs Alt+Delete triggers raw delete, plus Undo/Redo triggers cleanly
  let undoCalls = 0;
  let redoCalls = 0;
  const ctxWithUndoRedo = (): WorkspaceKeyHandlerContext => ({
    ...buildCtx(),
    handleUndo: () => {
      undoCalls += 1;
    },
    handleRedo: () => {
      redoCalls += 1;
    },
  });

  // Reset to smooth curved contour where apex is node 1
  currentGlyph = {
    ...currentGlyph,
    asset: {
      ...currentGlyph.asset!,
      normalizedPathData: ['M 0 0 C 0 165.68 134.32 300 300 300 C 465.68 300 600 165.68 600 0 L 600 -100 L 0 -100 Z'],
      boundsInFontUnits: { minX: 0, minY: -100, maxX: 600, maxY: 300, width: 600, height: 400 },
      cornerNodeKeys: undefined,
    },
  };
  const curveGraph = buildEditableGraphFromGlyph(currentGlyph);
  selectedNodeIds = [curveGraph.contours[0].nodes[1].id];
  selectedHandle = null;

  handleWorkspaceKeyDown(makeKey('Delete'), ctxWithUndoRedo());
  const smartAfterDelete = buildEditableGraphFromGlyph(currentGlyph);
  assert.equal(smartAfterDelete.contours[0].nodes.length, 4);
  assert.ok(
    smartAfterDelete.contours[0].nodes[0].handleOut &&
      smartAfterDelete.contours[0].nodes[1].handleIn,
    'Delete uses Smart Delete and fits bridging cubic handles',
  );

  // Undo + Redo keybindings in Nodes mode
  handleWorkspaceKeyDown(
    { key: 'z', code: 'KeyZ', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    ctxWithUndoRedo(),
  );
  handleWorkspaceKeyDown(
    { key: 'z', code: 'KeyZ', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true, target: null, preventDefault: () => {} },
    ctxWithUndoRedo(),
  );
  assert.equal(undoCalls, 1);
  assert.equal(redoCalls, 1);

  // Alt+Delete runs non-curve-fitting direct delete on a square vertex
  currentGlyph = {
    ...currentGlyph,
    asset: {
      ...currentGlyph.asset!,
      normalizedPathData: ['M 0 0 L 300 0 L 300 300 L 0 300 Z'],
      boundsInFontUnits: { minX: 0, minY: 0, maxX: 300, maxY: 300, width: 300, height: 300 },
    },
  };
  const rectGraph = buildEditableGraphFromGlyph(currentGlyph);
  selectedNodeIds = [rectGraph.contours[0].nodes[1].id];
  handleWorkspaceKeyDown(
    { key: 'Delete', code: 'Delete', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false, target: null, preventDefault: () => {} },
    ctxWithUndoRedo(),
  );
  const rawAfterDelete = buildEditableGraphFromGlyph(currentGlyph);
  assert.equal(rawAfterDelete.contours[0].nodes.length, 3);
});

test('Pro node & handle UX: Delete retracts active handle only, Tab cycles nodes, click collapses multi-select & selects segment endpoints, handle deadzone & parent-axis snap', () => {
  const { project, glyph: baseGlyph } = makeGlyphProjectFixture();
  let currentGlyph: GlyphDefinition = {
    ...baseGlyph,
    asset: {
      ...baseGlyph.asset!,
      normalizedPathData: [
        'M 0 0 C 0 150 150 300 300 300 C 450 300 600 150 600 0 L 600 -100 L 0 -100 Z',
      ],
      boundsInFontUnits: { minX: 0, minY: -100, maxX: 600, maxY: 300, width: 600, height: 400 },
    },
  };
  const graph = buildEditableGraphFromGlyph(currentGlyph);
  const c = graph.contours[0];
  const apex = c.nodes[1];
  const snapshot = buildSnapshot(project, currentGlyph);

  // 1. Handle 2px deadzone prevents accidental mutation on click-to-select; dragging > 2px snaps to parent node Y=300
  let transientOverlay: { normalizedPathData?: string[] } | null = null;
  const handleDrag = {
    kind: 'move_handle' as const,
    nodeId: apex.id,
    which: 'out' as const,
    initialGraph: graph,
    initialSnapshot: snapshot,
    hasMoved: false,
    startFontX: 450,
    startFontY: 300,
    initialHandleX: 450,
    initialHandleY: 300,
  };
  processDragMouseMove({
    e: { clientX: 0, clientY: 0, shiftKey: false, altKey: false } as MouseEvent,
    dragState: handleDrag,
    rawGlyph: currentGlyph,
    glyph: currentGlyph,
    project,
    viewport: { originScreenX: 0, originScreenY: 600, pixelsPerUnit: 1 },
    projectGuides: project.userGuides,
    fp: { x: 451, y: 300.5 }, // < 2px deadzone
    inside: true,
    bypassSnap: false,
    setViewport: () => {},
    setActiveSnapX: () => {},
    setActiveSnapY: () => {},
    setDragState: () => {},
    setPenDraftPoints: () => {},
    applyTransientGlyphOverlay: (o) => {
      transientOverlay = o;
    },
    applyTransientProjectGuides: () => {},
  });
  assert.equal(transientOverlay, null, 'sub-2px handle click tremor must not mutate path');

  processDragMouseMove({
    e: { clientX: 0, clientY: 0, shiftKey: false, altKey: false } as MouseEvent,
    dragState: handleDrag,
    rawGlyph: currentGlyph,
    glyph: currentGlyph,
    project,
    viewport: { originScreenX: 0, originScreenY: 600, pixelsPerUnit: 1 },
    projectGuides: project.userGuides,
    fp: { x: 480, y: 303 }, // > 2px drag, within 5u of parent node Y=300
    inside: true,
    bypassSnap: false,
    setViewport: () => {},
    setActiveSnapX: () => {},
    setActiveSnapY: () => {},
    setDragState: () => {},
    setPenDraftPoints: () => {},
    applyTransientGlyphOverlay: (o) => {
      transientOverlay = o;
    },
    applyTransientProjectGuides: () => {},
  });
  const capturedOverlay = transientOverlay as { normalizedPathData?: string[] } | null;
  assert.ok(capturedOverlay?.normalizedPathData);
  const snappedGraph = buildEditableGraphFromGlyph({
    ...currentGlyph,
    asset: { ...currentGlyph.asset!, normalizedPathData: capturedOverlay.normalizedPathData },
  });
  assert.equal(snappedGraph.contours[0].nodes[1].handleOut!.y, 300, 'handle snapped cleanly to parent node Y-axis');

  // 2. Click-without-drag on multi-selected node collapses selection to primaryNodeId
  let selectedNodeIds: string[] = [c.nodes[0].id, c.nodes[1].id, c.nodes[2].id];
  let selectedHandle: { nodeId: string; which: 'in' | 'out' } | null = null;
  commitDragMouseUp({
    dragState: {
      kind: 'move_nodes',
      startFontX: apex.x,
      startFontY: apex.y,
      initialGraph: graph,
      initialSnapshot: snapshot,
      selectedNodeIds,
      primaryNodeId: apex.id,
      hasMoved: false,
      collapseOnClick: true,
    },
    overlay: null,
    pendingProjectGuides: null,
    rawGlyph: currentGlyph,
    glyph: currentGlyph,
    project,
    recordHistoryPoint: () => {},
    onUpdateGlyph: () => {},
    onUpdateUserGuides: () => {},
    setSelectedGuideId: () => {},
    setMeasurementSegment: () => {},
    setSelectedNodeIds: (u) => {
      selectedNodeIds = typeof u === 'function' ? u(selectedNodeIds) : u;
    },
    setSelectedHandle: (u) => {
      selectedHandle = typeof u === 'function' ? u(selectedHandle) : u;
    },
  });
  assert.deepEqual(selectedNodeIds, [apex.id]);

  // 3. Click-without-drag on a curve segment selects both endpoint nodes
  commitDragMouseUp({
    dragState: {
      kind: 'drag_segment',
      contourId: c.id,
      segmentIndex: 0,
      t: 0.5,
      startFontX: 150,
      startFontY: 200,
      initialGraph: graph,
      initialSnapshot: snapshot,
      hasMoved: false,
      additive: false,
    },
    overlay: null,
    pendingProjectGuides: null,
    rawGlyph: currentGlyph,
    glyph: currentGlyph,
    project,
    recordHistoryPoint: () => {},
    onUpdateGlyph: () => {},
    onUpdateUserGuides: () => {},
    setSelectedGuideId: () => {},
    setMeasurementSegment: () => {},
    setSelectedNodeIds: (u) => {
      selectedNodeIds = typeof u === 'function' ? u(selectedNodeIds) : u;
    },
    setSelectedHandle: (u) => {
      selectedHandle = typeof u === 'function' ? u(selectedHandle) : u;
    },
  });
  assert.deepEqual(selectedNodeIds, [c.nodes[0].id, c.nodes[1].id]);

  // 4. Delete while selectedHandle is active retracts ONLY that handle without deleting the node, and Tab cycles nodes
  selectedNodeIds = [apex.id];
  selectedHandle = { nodeId: apex.id, which: 'out' };
  const buildCtx = (): WorkspaceKeyHandlerContext => ({
    project,
    glyph: currentGlyph,
    activeTool: 'nodes',
    setActiveTool: () => {},
    setSpacePressed: () => {},
    inspectorTab: 'transform',
    setInspectorTab: () => {},
    selectedAnchorId: null,
    setSelectedAnchorId: () => {},
    selectedNodeIds,
    setSelectedNodeIds: (u) => {
      selectedNodeIds = typeof u === 'function' ? u(selectedNodeIds) : u;
    },
    selectedHandle,
    setSelectedHandle: (u) => {
      selectedHandle = typeof u === 'function' ? u(selectedHandle) : u;
    },
    penDraftPoints: [],
    setPenDraftPoints: () => {},
    setShowNodes: () => {},
    setShowDimensions: () => {},
    setWireframeMode: () => {},
    setShowCrosshair: () => {},
    setShowContextPreview: () => {},
    setMeasurementSegment: () => {},
    onClearDrag: () => {},
    onClearContextMenu: () => {},
    handleUndo: () => {},
    handleRedo: () => {},
    handleZoomByFactor: () => {},
    handleFitGlyph: () => {},
    handleZoomHundredPercent: () => {},
    toggleGrid: () => {},
    toggleMasterSnap: () => {},
    recordHistoryPoint: () => {},
    onSelectGlyph: () => {},
    onUpdateGlyph: (_id, patch) => {
      currentGlyph = { ...currentGlyph, ...patch };
    },
    setAltPressed: () => {},
    setShiftPressed: () => {},
  });

  handleWorkspaceKeyDown(
    { key: 'Delete', code: 'Delete', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    buildCtx(),
  );
  const afterHandleDelete = buildEditableGraphFromGlyph(currentGlyph);
  assert.equal(afterHandleDelete.contours[0].nodes.length, 5, 'anchor node must NOT be deleted when a handle is active');
  assert.equal(afterHandleDelete.contours[0].nodes[1].handleOut, null, 'only selected handleOut was retracted');
  assert.ok(afterHandleDelete.contours[0].nodes[1].handleIn, 'opposite handleIn was preserved');
  assert.equal(selectedHandle, null);

  handleWorkspaceKeyDown(
    { key: 'Tab', code: 'Tab', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    buildCtx(),
  );
  assert.deepEqual(selectedNodeIds, [afterHandleDelete.contours[0].nodes[2].id]);
});

test('handleWorkspaceKeyDown (BF1.3 & BF1.4): supports Arabic keyboard layout via e.code, Ctrl+Y redo, and Shift+M Mark Cloud', () => {
  const { project, glyph } = makeGlyphProjectFixture();
  let activeTool: ActiveTool = 'select';
  let markCloud = false;
  let undoCount = 0;
  let redoCount = 0;
  let selectedGlyphId = glyph.id;

  const ctx = (): WorkspaceKeyHandlerContext => ({
    project,
    glyph: project.glyphs.find((g) => g.id === selectedGlyphId) ?? glyph,
    activeTool,
    setActiveTool: (u) => {
      activeTool = typeof u === 'function' ? u(activeTool) : u;
    },
    setSpacePressed: () => {},
    inspectorTab: 'transform',
    setInspectorTab: () => {},
    selectedAnchorId: null,
    setSelectedAnchorId: () => {},
    selectedNodeIds: [],
    setSelectedNodeIds: () => {},
    selectedHandle: null,
    setSelectedHandle: () => {},
    penDraftPoints: [],
    setPenDraftPoints: () => {},
    setShowNodes: () => {},
    setShowDimensions: () => {},
    setWireframeMode: () => {},
    setShowCrosshair: () => {},
    setShowContextPreview: () => {},
    setShowMarkCloud: (u) => {
      markCloud = typeof u === 'function' ? u(markCloud) : u;
    },
    setMeasurementSegment: () => {},
    onClearDrag: () => {},
    onClearContextMenu: () => {},
    handleUndo: () => {
      undoCount += 1;
    },
    handleRedo: () => {
      redoCount += 1;
    },
    handleZoomByFactor: () => {},
    handleFitGlyph: () => {},
    handleZoomHundredPercent: () => {},
    toggleGrid: () => {},
    toggleMasterSnap: () => {},
    recordHistoryPoint: () => {},
    onSelectGlyph: (id) => {
      selectedGlyphId = id;
    },
    onUpdateGlyph: () => {},
    setAltPressed: () => {},
    setShiftPressed: () => {},
  });

  // Arabic keyboard: physical KeyP ('ح') activates Pen tool
  handleWorkspaceKeyDown(
    { key: 'ح', code: 'KeyP', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    ctx(),
  );
  assert.equal(activeTool, 'pen');

  // Arabic keyboard: Shift + physical KeyM ('’') toggles Mark Cloud
  handleWorkspaceKeyDown(
    { key: '’', code: 'KeyM', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true, target: null, preventDefault: () => {} },
    ctx(),
  );
  assert.equal(markCloud, true);

  // Arabic keyboard: Ctrl + physical KeyZ ('ئ') triggers Undo, Ctrl + physical KeyY ('غ') triggers Redo
  handleWorkspaceKeyDown(
    { key: 'ئ', code: 'KeyZ', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    ctx(),
  );
  assert.equal(undoCount, 1);

  handleWorkspaceKeyDown(
    { key: 'غ', code: 'KeyY', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    ctx(),
  );
  assert.equal(redoCount, 1);

  // Arabic keyboard: BracketRight ('د') advances to next glyph
  const prevId = selectedGlyphId;
  handleWorkspaceKeyDown(
    { key: 'د', code: 'BracketRight', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    ctx(),
  );
  assert.notEqual(selectedGlyphId, prevId);
});

test('BF2.3: committing pinned ruler clears phantom measurementSegment and Delete removes latest pinned ruler in Measure tool', () => {
  const { project, glyph } = makeGlyphProjectFixture();
  const addedRulers: Array<{ p1: { x: number; y: number }; p2: { x: number; y: number } }> = [];
  let phantomSegment: { p1: { x: number; y: number }; p2: { x: number; y: number } } | null = {
    p1: { x: 1, y: 1 },
    p2: { x: 50, y: 50 },
  };

  commitDragMouseUp({
    dragState: {
      kind: 'measure_caliper',
      p1: { x: 100, y: 100 },
      p2: { x: 300, y: 200 },
    },
    overlay: null,
    pendingProjectGuides: null,
    rawGlyph: glyph,
    glyph,
    project,
    recordHistoryPoint: () => {},
    onUpdateGlyph: () => {},
    onUpdateUserGuides: () => {},
    setSelectedGuideId: () => {},
    setMeasurementSegment: (next) => {
      phantomSegment = typeof next === 'function' ? next(phantomSegment) : next;
    },
    onAddPinnedRuler: (p1, p2) => {
      addedRulers.push({ p1, p2 });
    },
    setSelectedNodeIds: () => {},
    setSelectedHandle: () => {},
  });

  assert.equal(addedRulers.length, 1);
  assert.equal(phantomSegment, null, 'pinned ruler commit must clear phantom measurementSegment');

  const deletedRulerIds: string[] = [];
  const glyphWithRulers: GlyphDefinition = {
    ...glyph,
    pinnedRulers: [
      { id: 'r1', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, visible: true },
      { id: 'r2', p1: { x: 100, y: 100 }, p2: { x: 300, y: 200 }, visible: true },
    ],
  };

  handleWorkspaceKeyDown(
    {
      key: 'Delete',
      code: 'Delete',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      target: null,
      preventDefault: () => {},
    },
    {
      project,
      glyph: glyphWithRulers,
      activeTool: 'measure',
      setActiveTool: () => {},
      setSpacePressed: () => {},
      inspectorTab: 'layers',
      setInspectorTab: () => {},
      selectedAnchorId: null,
      setSelectedAnchorId: () => {},
      selectedNodeIds: [],
      setSelectedNodeIds: () => {},
      selectedHandle: null,
      setSelectedHandle: () => {},
      penDraftPoints: [],
      setPenDraftPoints: () => {},
      setShowNodes: () => {},
      setShowDimensions: () => {},
      setWireframeMode: () => {},
      setShowCrosshair: () => {},
      setShowContextPreview: () => {},
      setMeasurementSegment: () => {},
      onDeletePinnedRuler: (id) => {
        deletedRulerIds.push(id);
      },
      onClearDrag: () => {},
      onClearContextMenu: () => {},
      handleUndo: () => {},
      handleRedo: () => {},
      handleZoomByFactor: () => {},
      handleFitGlyph: () => {},
      handleZoomHundredPercent: () => {},
      toggleGrid: () => {},
      toggleMasterSnap: () => {},
      recordHistoryPoint: () => {},
      onSelectGlyph: () => {},
      onUpdateGlyph: () => {},
      setAltPressed: () => {},
      setShiftPressed: () => {},
    },
  );

  assert.deepEqual(deletedRulerIds, ['r2']);
});

test('LS3 Width Tool: W activates width tool, Shift+W toggles wireframe, Delete removes selected width stop, and drag_spine_width / drag_spine_stop_slide commit cleanly', async () => {
  const { createLiveSpineFromDraftPoints } = await import('../../../domain/vector/liveSpineEngine');
  const { updateLiveSpineInGlyph, getGlyphLiveSpinesInFontSpace } = await import(
    '../../../domain/vector/liveSpineSync'
  );

  const { project, glyph: baseGlyph } = makeGlyphProjectFixture();
  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 500, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { baseWidth: 60 },
  );
  const normalizedBase = {
    ...baseGlyph,
    metrics: { ...baseGlyph.metrics, scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 },
  };
  const glyphWithSpine = {
    ...normalizedBase,
    ...updateLiveSpineInGlyph(normalizedBase, spine),
  };

  // 1. Shortcuts: W -> width, Shift+W -> wireframe, Delete in width -> onDeleteSelectedWidthStop
  let activeTool: ActiveTool = 'select';
  let wireframe = false;
  let deletedStops = 0;

  const keyCtx = (): WorkspaceKeyHandlerContext => ({
    project,
    glyph: glyphWithSpine,
    activeTool,
    setActiveTool: (u) => {
      activeTool = typeof u === 'function' ? u(activeTool) : u;
    },
    setSpacePressed: () => {},
    inspectorTab: 'transform',
    setInspectorTab: () => {},
    selectedAnchorId: null,
    setSelectedAnchorId: () => {},
    selectedNodeIds: [],
    setSelectedNodeIds: () => {},
    selectedHandle: null,
    setSelectedHandle: () => {},
    penDraftPoints: [],
    setPenDraftPoints: () => {},
    setShowNodes: () => {},
    setShowDimensions: () => {},
    setWireframeMode: (u) => {
      wireframe = typeof u === 'function' ? u(wireframe) : u;
    },
    setShowCrosshair: () => {},
    setShowContextPreview: () => {},
    setMeasurementSegment: () => {},
    selectedWidthStopId: spine.widthStops[0].id,
    onDeleteSelectedWidthStop: () => {
      deletedStops += 1;
    },
    onClearDrag: () => {},
    onClearContextMenu: () => {},
    handleUndo: () => {},
    handleRedo: () => {},
    handleZoomByFactor: () => {},
    handleFitGlyph: () => {},
    handleZoomHundredPercent: () => {},
    toggleGrid: () => {},
    toggleMasterSnap: () => {},
    recordHistoryPoint: () => {},
    onSelectGlyph: () => {},
    onUpdateGlyph: () => {},
    setAltPressed: () => {},
    setShiftPressed: () => {},
  });

  handleWorkspaceKeyDown(
    { key: 'w', code: 'KeyW', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    keyCtx(),
  );
  assert.equal(activeTool, 'width');
  assert.equal(wireframe, false);

  handleWorkspaceKeyDown(
    { key: 'W', code: 'KeyW', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true, target: null, preventDefault: () => {} },
    keyCtx(),
  );
  assert.equal(wireframe, true);

  handleWorkspaceKeyDown(
    { key: 'Delete', code: 'Delete', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: () => {} },
    keyCtx(),
  );
  assert.equal(deletedStops, 1);

  // 2. Drag spine width handle: symmetric default, Alt asymmetric, Shift 5u snap, and commit on mouseup
  const fontSpines = getGlyphLiveSpinesInFontSpace(glyphWithSpine);
  const stop0 = fontSpines[0].widthStops[0];
  let overlay: any = null;
  const widthDrag = {
    kind: 'drag_spine_width' as const,
    spineId: fontSpines[0].id,
    stopId: stop0.id,
    side: 'left' as const,
    anchorPoint: { x: 100, y: 200 },
    normal: { x: 0, y: 1 },
    initialSpines: fontSpines,
    initialSnapshot: buildSnapshot(project, glyphWithSpine),
    hasMoved: true,
  };

  // Symmetric drag with Shift snap (fp.y = 263 -> delta = 63 -> snapped to 65u on both sides)
  processDragMouseMove({
    e: { clientX: 0, clientY: 0, shiftKey: true, altKey: false } as MouseEvent,
    dragState: widthDrag,
    rawGlyph: glyphWithSpine,
    glyph: glyphWithSpine,
    project,
    viewport: { originScreenX: 0, originScreenY: 600, pixelsPerUnit: 1 },
    projectGuides: project.userGuides,
    fp: { x: 100, y: 263 },
    inside: true,
    bypassSnap: false,
    setViewport: () => {},
    setActiveSnapX: () => {},
    setActiveSnapY: () => {},
    setDragState: () => {},
    setPenDraftPoints: () => {},
    applyTransientGlyphOverlay: (o) => {
      overlay = o;
    },
    applyTransientProjectGuides: () => {},
  });
  assert.ok(overlay?.fontLiveSpines);
  assert.equal(overlay.fastPreviewSpineId, fontSpines[0].id);
  assert.ok(typeof overlay.fastPreviewPath === 'string' && overlay.fastPreviewPath.startsWith('M '));
  const symStop = overlay.fontLiveSpines[0].widthStops.find((s: any) => s.id === stop0.id);
  assert.equal(symStop.widthLeft, 65);
  assert.equal(symStop.widthRight, 65);

  // Asymmetric drag with Alt held (left changes to 90, right remains initial 30)
  processDragMouseMove({
    e: { clientX: 0, clientY: 0, shiftKey: false, altKey: true } as MouseEvent,
    dragState: widthDrag,
    rawGlyph: glyphWithSpine,
    glyph: glyphWithSpine,
    project,
    viewport: { originScreenX: 0, originScreenY: 600, pixelsPerUnit: 1 },
    projectGuides: project.userGuides,
    fp: { x: 100, y: 290 },
    inside: true,
    bypassSnap: false,
    setViewport: () => {},
    setActiveSnapX: () => {},
    setActiveSnapY: () => {},
    setDragState: () => {},
    setPenDraftPoints: () => {},
    applyTransientGlyphOverlay: (o) => {
      overlay = o;
    },
    applyTransientProjectGuides: () => {},
  });
  const asymStop = overlay.fontLiveSpines[0].widthStops.find((s: any) => s.id === stop0.id);
  assert.equal(asymStop.widthLeft, 90);
  assert.equal(asymStop.widthRight, 30);

  let committedHistory = 0;
  let committedPatch: Partial<GlyphDefinition> | null = null;
  commitDragMouseUp({
    dragState: widthDrag,
    overlay,
    pendingProjectGuides: null,
    rawGlyph: glyphWithSpine,
    glyph: glyphWithSpine,
    project,
    recordHistoryPoint: () => {
      committedHistory += 1;
    },
    onUpdateGlyph: (_id, patch) => {
      committedPatch = patch;
    },
    onUpdateUserGuides: () => {},
    setSelectedGuideId: () => {},
    setMeasurementSegment: () => {},
    setSelectedNodeIds: () => {},
    setSelectedHandle: () => {},
  });
  assert.equal(committedHistory, 1);
  assert.ok((committedPatch as any)?.asset?.liveSpines?.length === 1);
  assert.equal((committedPatch as any).asset.liveSpines[0].widthStops[0].widthLeft, 90);
  assert.equal((committedPatch as any).asset.liveSpines[0].widthStops[0].widthRight, 30);

  // 3. Slide width stop along spine centerline
  const slideDrag = {
    kind: 'drag_spine_stop_slide' as const,
    spineId: fontSpines[0].id,
    stopId: stop0.id,
    initialSpines: fontSpines,
    initialSnapshot: buildSnapshot(project, glyphWithSpine),
    hasMoved: true,
  };
  let slideOverlay: any = null;
  processDragMouseMove({
    e: { clientX: 0, clientY: 0, shiftKey: false, altKey: false } as MouseEvent,
    dragState: slideDrag,
    rawGlyph: glyphWithSpine,
    glyph: glyphWithSpine,
    project,
    viewport: { originScreenX: 0, originScreenY: 600, pixelsPerUnit: 1 },
    projectGuides: project.userGuides,
    fp: { x: 300, y: 205 },
    inside: true,
    bypassSnap: false,
    setViewport: () => {},
    setActiveSnapX: () => {},
    setActiveSnapY: () => {},
    setDragState: () => {},
    setPenDraftPoints: () => {},
    applyTransientGlyphOverlay: (o) => {
      slideOverlay = o;
    },
    applyTransientProjectGuides: () => {},
  });
  const movedStop = slideOverlay.fontLiveSpines[0].widthStops.find((s: any) => s.id === stop0.id);
  assert.ok(Math.abs(movedStop.position - 0.5) < 0.05, `Expected stop position near 0.5, got ${movedStop.position}`);
});

test('Live Spine non-baked workflow: Calligraphy/Pen Enter commits Live Spine, W opens Transform, spine node Delete/M work, and marquee ignores sourceSpineId contours', async () => {
  const { createLiveSpineFromDraftPoints } = await import('../../../domain/vector/liveSpineEngine');
  const { syncGlyphAssetLiveSpines } = await import('../../../domain/vector/liveSpineSync');

  const { project, glyph: baseGlyph } = makeGlyphProjectFixture();
  const spineOnlyBase: GlyphDefinition = {
    ...baseGlyph,
    asset: null,
    metrics: { ...baseGlyph.metrics, scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 },
  };
  const spine = createLiveSpineFromDraftPoints(
    [
      { x: 100, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 300, y: 250, handleIn: null, handleOut: null, nodeType: 'smooth' },
      { x: 500, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    { baseWidth: 64 },
  )!;
  const glyphWithOnlySpine: GlyphDefinition = {
    ...spineOnlyBase,
    ...syncGlyphAssetLiveSpines(spineOnlyBase, [spine]),
  };

  let activeTool: ActiveTool = 'select';
  let inspectorTab: InspectorTab = 'layers';
  let penSpineCommitCount = 0;
  let calligSpineCommitCount = 0;
  let calligBakedCount = 0;
  let deletedSpineNodeCount = 0;
  let toggledSpineNodeCount = 0;

  const makeCtx = (overrides: Partial<WorkspaceKeyHandlerContext> = {}): WorkspaceKeyHandlerContext => ({
    project,
    glyph: glyphWithOnlySpine,
    activeTool,
    setActiveTool: (u) => {
      activeTool = typeof u === 'function' ? u(activeTool) : u;
    },
    setSpacePressed: () => {},
    inspectorTab,
    setInspectorTab: (u) => {
      inspectorTab = typeof u === 'function' ? u(inspectorTab) : u;
    },
    selectedAnchorId: null,
    setSelectedAnchorId: () => {},
    selectedNodeIds: [],
    setSelectedNodeIds: () => {},
    selectedHandle: null,
    setSelectedHandle: () => {},
    penDraftPoints: [
      { x: 100, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
      { x: 300, y: 200, handleIn: null, handleOut: null, nodeType: 'corner' },
    ],
    setPenDraftPoints: () => {},
    setShowNodes: () => {},
    setShowDimensions: () => {},
    setWireframeMode: () => {},
    setShowCrosshair: () => {},
    setShowContextPreview: () => {},
    setMeasurementSegment: () => {},
    onClearDrag: () => {},
    onClearContextMenu: () => {},
    handleCommitCalligraphyDraft: () => {
      calligBakedCount += 1;
    },
    penDrawMode: 'live_spine',
    onCommitPenAsLiveSpine: () => {
      penSpineCommitCount += 1;
    },
    onCommitCalligraphyAsLiveSpine: () => {
      calligSpineCommitCount += 1;
    },
    selectedSpineNode: { spineId: spine.id, nodeId: spine.nodes[1].id },
    onDeleteSelectedSpineNode: () => {
      deletedSpineNodeCount += 1;
    },
    onToggleSelectedSpineNodeType: () => {
      toggledSpineNodeCount += 1;
    },
    handleUndo: () => {},
    handleRedo: () => {},
    handleZoomByFactor: () => {},
    handleFitGlyph: () => {},
    handleZoomHundredPercent: () => {},
    toggleGrid: () => {},
    toggleMasterSnap: () => {},
    recordHistoryPoint: () => {},
    onSelectGlyph: () => {},
    onUpdateGlyph: () => {},
    setAltPressed: () => {},
    setShiftPressed: () => {},
    ...overrides,
  });

  const makeKey = (key: string, code = key): WorkspaceKeyboardEventLike => ({
    key,
    code,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    preventDefault: () => {},
  });

  // 1. W activates Width Tool AND switches inspectorTab to 'transform'
  handleWorkspaceKeyDown(makeKey('w', 'KeyW'), makeCtx());
  assert.equal(activeTool, 'width');
  assert.equal(inspectorTab, 'transform');

  // 2. Enter in Pen (live_spine mode) commits Live Spine
  activeTool = 'pen';
  handleWorkspaceKeyDown(makeKey('Enter', 'Enter'), makeCtx());
  assert.equal(penSpineCommitCount, 1);

  // 3. Enter in Calligraphy prefers Calligraphic Live Spine (does NOT bake!)
  activeTool = 'calligraphy';
  handleWorkspaceKeyDown(makeKey('Enter', 'Enter'), makeCtx());
  assert.equal(calligSpineCommitCount, 1);
  assert.equal(calligBakedCount, 0);

  // 4. Delete and M in Nodes mode operate on selectedSpineNode
  activeTool = 'nodes';
  handleWorkspaceKeyDown(makeKey('Delete', 'Delete'), makeCtx({ penDraftPoints: [] }));
  assert.equal(deletedSpineNodeCount, 1);
  handleWorkspaceKeyDown(makeKey('m', 'KeyM'), makeCtx({ penDraftPoints: [] }));
  assert.equal(toggledSpineNodeCount, 1);
  assert.equal(activeTool, 'nodes');

  // 5. Marquee selection in Nodes mode must NOT select nodes from sourceSpineId generated contours
  let selectedNodes: string[] = ['stale'];
  commitDragMouseUp({
    dragState: {
      kind: 'marquee_nodes',
      startFontX: -100,
      startFontY: -100,
      currentFontX: 900,
      currentFontY: 900,
      additive: false,
    },
    overlay: null,
    pendingProjectGuides: null,
    rawGlyph: glyphWithOnlySpine,
    glyph: glyphWithOnlySpine,
    project,
    recordHistoryPoint: () => {},
    onUpdateGlyph: () => {},
    onUpdateUserGuides: () => {},
    setSelectedGuideId: () => {},
    setMeasurementSegment: () => {},
    setSelectedNodeIds: (u) => {
      selectedNodes = typeof u === 'function' ? u(selectedNodes) : u;
    },
    setSelectedHandle: () => {},
  });
  assert.deepEqual(
    selectedNodes,
    [],
    'marquee selection must skip contours generated by a live spine (sourceSpineId)',
  );
});




