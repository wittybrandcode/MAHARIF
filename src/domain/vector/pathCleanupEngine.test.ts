import assert from 'node:assert/strict';
import test from 'node:test';
import {
  snapPointToSiblingNodes,
  type EditableGlyphGraph,
} from '../nodeToolEngine';
import { createDefaultFontMetrics, createDefaultSnapPreferences } from '../fontUnits';
import { analyzeGlyphWinding } from '../pathGeometry';
import type { GlyphDefinition } from '../types';
import { collectSnapCandidates, snapCoordinate } from '../workspaceEngine';
import {
  cleanUpEditableGlyphGraph,
  formatPathCleanupSummary,
  shouldShowSmartGuides,
} from './pathCleanupEngine';
import { evalCubic } from './vectorShapesAndPen';

function serializeClosedContour(graph: EditableGlyphGraph, contourIdx: number): string {
  const c = graph.contours[contourIdx];
  const parts: string[] = [`M ${c.nodes[0].x} ${c.nodes[0].y}`];
  for (let i = 0; i < c.nodes.length; i += 1) {
    const a = c.nodes[i];
    const b = c.nodes[(i + 1) % c.nodes.length];
    if (a.handleOut || b.handleIn) {
      const c1 = a.handleOut ?? a;
      const c2 = b.handleIn ?? b;
      parts.push(`C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`);
    } else {
      parts.push(`L ${b.x} ${b.y}`);
    }
  }
  parts.push('Z');
  return parts.join(' ');
}

test('cleanUpEditableGlyphGraph strips zero-length handles and merges consecutive + closing duplicate nodes without curve distortion', () => {
  // Closed CCW arch with:
  // - a zero-length handleIn on n0 (0.2u)
  // - a duplicate node n1_dup (0.4u from n1) carrying the outgoing cubic handle!
  // - a closing wrap duplicate node n3_dup (0.3u from n0)
  const pStart = { x: 200, y: 0 };
  const c1 = { x: 260, y: 200 };
  const c2 = { x: 140, y: 340 };
  const pEnd = { x: 0, y: 240 };

  const graph: EditableGlyphGraph = {
    pathEntryCount: 1,
    contours: [
      {
        id: 'c0',
        pathIndex: 0,
        subpathIndex: 0,
        closed: true,
        nodes: [
          { id: 'n0', x: 0, y: 0, handleIn: { x: 0.2, y: 0 }, handleOut: null, nodeType: 'corner' },
          { id: 'n1', x: pStart.x, y: pStart.y, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'n1_dup', x: pStart.x + 0.3, y: pStart.y + 0.2, handleIn: null, handleOut: c1, nodeType: 'corner' },
          { id: 'n2', x: pEnd.x, y: pEnd.y, handleIn: c2, handleOut: null, nodeType: 'corner' },
          { id: 'n3_dup', x: 0.2, y: 0.1, handleIn: null, handleOut: null, nodeType: 'corner' },
        ],
      },
    ],
  };

  const res = cleanUpEditableGlyphGraph(graph);
  assert.equal(res.changed, true);
  assert.equal(res.removedZeroHandles, 1);
  assert.equal(res.removedDuplicateNodes, 2);
  assert.equal(res.reversedContours, 0);

  const cleanedNodes = res.graph.contours[0].nodes;
  assert.equal(cleanedNodes.length, 3, 'Expected 5 nodes minus 2 duplicates => 3 clean nodes');
  assert.equal(cleanedNodes[0].handleIn, null, 'Zero-length handleIn must be removed');
  assert.deepEqual(cleanedNodes[1].handleOut, c1, 'Adopted outgoing cubic handle must survive duplicate merge');
  assert.deepEqual(cleanedNodes[2].handleIn, c2, 'Adjacent incoming cubic handle must stay untouched');

  // Verify curve fidelity along merged segment (n1 -> n2) matches original cubic within 0.01u
  for (let k = 0; k <= 100; k += 1) {
    const t = k / 100;
    const orig = evalCubic(pStart, c1, c2, pEnd, t);
    const cleaned = evalCubic(
      cleanedNodes[1],
      cleanedNodes[1].handleOut!,
      cleanedNodes[2].handleIn!,
      cleanedNodes[2],
      t,
    );
    assert.ok(Math.hypot(orig.x - cleaned.x, orig.y - cleaned.y) < 0.01);
  }

  // Strict idempotency
  const pass2 = cleanUpEditableGlyphGraph(res.graph);
  assert.equal(pass2.changed, false);
  assert.equal(pass2.totalFixes, 0);
  assert.equal(pass2.graph, res.graph);
});

test('cleanUpEditableGlyphGraph auto-fixes reversed outer (CW -> CCW) and inner counter (CCW -> CW) winding while respecting locked contours', () => {
  // Outer square drawn CW (wrong — OpenType CFF expects CCW)
  // Inner counter drawn CCW (wrong — OpenType CFF expects CW)
  const graph: EditableGlyphGraph = {
    pathEntryCount: 2,
    contours: [
      {
        id: 'outer_cw',
        pathIndex: 0,
        subpathIndex: 0,
        closed: true,
        nodes: [
          { id: 'o0', x: 0, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'o1', x: 0, y: 400, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'o2', x: 400, y: 400, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'o3', x: 400, y: 0, handleIn: null, handleOut: null, nodeType: 'corner' },
        ],
      },
      {
        id: 'counter_ccw',
        pathIndex: 1,
        subpathIndex: 0,
        closed: true,
        nodes: [
          { id: 'i0', x: 100, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'i1', x: 300, y: 100, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'i2', x: 300, y: 300, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 'i3', x: 100, y: 300, handleIn: null, handleOut: null, nodeType: 'corner' },
        ],
      },
    ],
  };

  const beforePaths = [serializeClosedContour(graph, 0), serializeClosedContour(graph, 1)];
  const reportBefore = analyzeGlyphWinding(beforePaths);
  assert.equal(reportBefore.hasWindingIssues, true);
  assert.equal(reportBefore.conflictCount, 2);

  const cleaned = cleanUpEditableGlyphGraph(graph);
  assert.equal(cleaned.changed, true);
  assert.equal(cleaned.reversedContours, 2);

  const afterPaths = [
    serializeClosedContour(cleaned.graph, 0),
    serializeClosedContour(cleaned.graph, 1),
  ];
  const reportAfter = analyzeGlyphWinding(afterPaths);
  assert.equal(reportAfter.hasWindingIssues, false, 'All winding conflicts must be resolved');
  assert.equal(reportAfter.contours[0].direction, 'CCW');
  assert.equal(reportAfter.contours[1].direction, 'CW');

  // Verify bilingual summary formatting
  const summaryEn = formatPathCleanupSummary(cleaned, (en) => en);
  const summaryAr = formatPathCleanupSummary(cleaned, (_en, ar) => ar);
  assert.ok(summaryEn.includes('2 reversed windings'));
  assert.ok(summaryAr.includes('2 اتجاهات التفاف معكوسة'));
});

test('smart snapping aligns to Baseline, Arabic Body, Ascender, and sibling nodes when enabled and hides cleanly when disabled or Alt-bypassed', () => {
  const dummyGlyph: GlyphDefinition = {
    id: 'beh.isol',
    productionName: 'beh',
    category: 'arabic_letters',
    baseChar: 'ب',
    referenceDisplay: 'ب',
    unicode: 'U+0628',
    baseUnicode: 'U+0628',
    arabicName: 'باء',
    transliteration: 'beh',
    joiningType: 'dual',
    form: 'isolated',
    openTypeFeature: null,
    required: true,
    status: 'imported',
    asset: null,
    metrics: {
      advanceWidth: 600,
      leftSideBearing: 60,
      rightSideBearing: 60,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: '',
    updatedAt: new Date().toISOString(),
  };

  const fontMetrics = createDefaultFontMetrics(1000);
  const snapPrefs = createDefaultSnapPreferences(1000);
  const candidates = collectSnapCandidates({
    fontMetrics,
    glyph: dummyGlyph,
    projectGuides: [],
    snapPreferences: snapPrefs,
  });

  // Snap to Baseline (0), Arabic Body (560), and Ascender (820)
  const snapBase = snapCoordinate(3, 'y', candidates, snapPrefs, 1.0, false);
  assert.equal(snapBase.snapped, true);
  assert.equal(snapBase.value, fontMetrics.baseline);

  const snapBody = snapCoordinate(
    fontMetrics.arabicBodyHeight - 4,
    'y',
    candidates,
    snapPrefs,
    1.0,
    false,
  );
  assert.equal(snapBody.snapped, true);
  assert.equal(snapBody.value, fontMetrics.arabicBodyHeight);

  const snapAsc = snapCoordinate(
    fontMetrics.ascender + 3,
    'y',
    candidates,
    snapPrefs,
    1.0,
    false,
  );
  assert.equal(snapAsc.snapped, true);
  assert.equal(snapAsc.value, fontMetrics.ascender);

  // Disabled Snap or Alt bypass must suppress snapping AND smart guide visibility
  const disabledPrefs = { ...snapPrefs, enabled: false };
  assert.equal(snapCoordinate(2, 'y', candidates, disabledPrefs, 1.0, false).snapped, false);
  assert.equal(snapCoordinate(2, 'y', candidates, snapPrefs, 1.0, true).snapped, false);
  assert.equal(shouldShowSmartGuides(true, false), true);
  assert.equal(shouldShowSmartGuides(false, false), false);
  assert.equal(shouldShowSmartGuides(true, true), false);

  // Sibling node axis snap works accurately
  const siblingGraph: EditableGlyphGraph = {
    pathEntryCount: 1,
    contours: [
      {
        id: 'c0',
        pathIndex: 0,
        subpathIndex: 0,
        closed: false,
        nodes: [
          { id: 's0', x: 120, y: 240, handleIn: null, handleOut: null, nodeType: 'corner' },
          { id: 's1', x: 400, y: 500, handleIn: null, handleOut: null, nodeType: 'corner' },
        ],
      },
    ],
  };
  const siblingHit = snapPointToSiblingNodes(
    siblingGraph,
    { x: 122, y: 497 },
    's1',
    new Set(['s1']),
    5,
  );
  assert.equal(siblingHit.snappedX, 120);
  assert.equal(siblingHit.snappedY, null);
});
