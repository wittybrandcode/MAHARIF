import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  WORKSPACE_TOOL_DOCK_SPEC,
  WORKSPACE_TOOL_GROUPS,
  resolveWorkspaceInspectorContext,
  shouldToggleFocusModeOnTab,
} from './workspaceContextModel';

describe('workspaceContextModel (Chapter 1.2)', () => {
  it('orders the tool dock cleanly across Select → Draw → Edit → Measure groups', () => {
    assert.deepEqual(
      WORKSPACE_TOOL_GROUPS.map((g) => g.key),
      ['select', 'draw', 'edit', 'measure'],
    );
    assert.deepEqual(
      WORKSPACE_TOOL_DOCK_SPEC.map((t) => `${t.group}:${t.id}:${t.shortcut}`),
      [
        'select:select:V',
        'draw:pen:P',
        'draw:calligraphy:Q',
        'draw:shapes:R',
        'edit:nodes:N',
        'edit:width:W',
        'edit:knife:K',
        'measure:anchor:A',
        'measure:measure:M',
        'measure:pan:H',
      ],
    );
  });

  it('switches Inspector to focused stroke mode for Pen, Qalam, and Width tools', () => {
    for (const tool of ['pen', 'calligraphy', 'width'] as const) {
      const plan = resolveWorkspaceInspectorContext({
        effectiveTool: tool,
        hasOutlineAsset: true,
        selectedNodeCount: 0,
        selectedObjectCount: 0,
        hasLiveSpines: false,
      });
      assert.equal(plan.mode, 'stroke');
      assert.equal(plan.showStrokePanel, true);
      assert.equal(plan.showNodePanel, false);
      assert.equal(plan.showTransformSection, false);
      assert.equal(plan.showHorizontalMetrics, false);
      assert.equal(plan.showComponentsSection, false);
      assert.equal(plan.isFiltered, true);
    }
  });

  it('switches Inspector to focused Bezier nodes mode when Nodes tool or nodes are selected', () => {
    const plan = resolveWorkspaceInspectorContext({
      effectiveTool: 'nodes',
      hasOutlineAsset: true,
      selectedNodeCount: 1,
      selectedObjectCount: 0,
      hasLiveSpines: false,
    });
    assert.equal(plan.mode, 'nodes');
    assert.equal(plan.showNodePanel, true);
    assert.equal(plan.showTransformSection, false);
    assert.equal(plan.showHorizontalMetrics, false);
    assert.equal(plan.showComponentsSection, false);
    assert.equal(plan.showGeometryAccordion, true);
  });

  it('defaults to calm Glyph Metrics & Quick Anchors summary when idle with no selection', () => {
    const plan = resolveWorkspaceInspectorContext({
      effectiveTool: 'select',
      hasOutlineAsset: true,
      selectedNodeCount: 0,
      selectedObjectCount: 0,
      hasLiveSpines: false,
    });
    assert.equal(plan.mode, 'metrics');
    assert.equal(plan.showHorizontalMetrics, true);
    assert.equal(plan.showQuickAnchorsSummary, true);
    assert.equal(plan.showTransformSection, false);
    assert.equal(plan.showStrokePanel, false);
    assert.equal(plan.showNodePanel, false);
  });

  it('exposes Transform & Winding in selection/shapes mode and supports showAllOverride', () => {
    const shapesPlan = resolveWorkspaceInspectorContext({
      effectiveTool: 'shapes',
      hasOutlineAsset: true,
      selectedNodeCount: 0,
      selectedObjectCount: 0,
      hasLiveSpines: false,
    });
    assert.equal(shapesPlan.mode, 'selection');
    assert.equal(shapesPlan.showTransformSection, true);
    assert.equal(shapesPlan.showWindingAccordion, true);

    const expanded = resolveWorkspaceInspectorContext({
      effectiveTool: 'pen',
      hasOutlineAsset: true,
      selectedNodeCount: 0,
      selectedObjectCount: 0,
      hasLiveSpines: true,
      showAllOverride: true,
    });
    assert.equal(expanded.isFiltered, false);
    assert.equal(expanded.showTransformSection, true);
    assert.equal(expanded.showHorizontalMetrics, true);
  });

  it('guards Tab Focus Mode cleanly against typing inputs, modifiers, and active node cycling', () => {
    assert.equal(
      shouldToggleFocusModeOnTab({
        key: 'Tab',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isTyping: false,
        effectiveTool: 'pen',
        hasOutlineAsset: true,
      }),
      true,
    );
    assert.equal(
      shouldToggleFocusModeOnTab({
        key: 'Tab',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isTyping: true,
        effectiveTool: 'select',
        hasOutlineAsset: false,
      }),
      false,
    );
    assert.equal(
      shouldToggleFocusModeOnTab({
        key: 'Tab',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isTyping: false,
        effectiveTool: 'nodes',
        hasOutlineAsset: true,
      }),
      false,
    );
    assert.equal(
      shouldToggleFocusModeOnTab({
        key: 'Tab',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        isTyping: false,
        effectiveTool: 'select',
        hasOutlineAsset: false,
      }),
      false,
    );
  });
});
