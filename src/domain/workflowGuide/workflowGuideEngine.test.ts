import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWorkflowProgress,
  matchWorkflowPresetTrack,
  resolveWorkflowStages,
  sanitizeWorkflowBranchSelection,
  searchWorkflowStages,
} from './workflowGuideEngine';
import {
  DEFAULT_WORKFLOW_BRANCH_SELECTION,
  WORKFLOW_PRESET_TRACKS,
} from './workflowGuidePresets';

test('resolveWorkflowStages adapts Stage 02 across all 4 real origin paths and 3 drawing engines', () => {
  const spineStages = resolveWorkflowStages({
    ...DEFAULT_WORKFLOW_BRANCH_SELECTION,
    origin: 'draw_in_studio',
    drawingStyle: 'live_spine',
  });
  assert.equal(spineStages.length, 7);
  assert.equal(spineStages[1].diagram, 'draw_live_spine');
  assert.equal(spineStages[1].launchTarget, 'workspace');

  const qalamStages = resolveWorkflowStages({
    ...DEFAULT_WORKFLOW_BRANCH_SELECTION,
    origin: 'draw_in_studio',
    drawingStyle: 'qalam_brush',
  });
  assert.equal(qalamStages[1].diagram, 'draw_qalam');
  assert.match(qalamStages[1].title.ar, /فرشاة القلم/);

  const bezierStages = resolveWorkflowStages({
    ...DEFAULT_WORKFLOW_BRANCH_SELECTION,
    origin: 'draw_in_studio',
    drawingStyle: 'bezier_nodes',
  });
  assert.equal(bezierStages[1].diagram, 'draw_bezier');

  const bridgeStages = resolveWorkflowStages({
    ...DEFAULT_WORKFLOW_BRANCH_SELECTION,
    origin: 'illustrator_bridge',
  });
  assert.equal(bridgeStages[1].diagram, 'illustrator_bridge');
  assert.equal(bridgeStages[1].launchTarget, 'bridge');
  assert.match(bridgeStages[1].title.ar, /Illustrator/);

  const svgStages = resolveWorkflowStages({
    ...DEFAULT_WORKFLOW_BRANCH_SELECTION,
    origin: 'import_svg',
  });
  assert.equal(svgStages[1].diagram, 'import_svg_pipeline');
  assert.equal(svgStages[1].launchTarget, 'batch_svg');

  const fontStages = resolveWorkflowStages({
    ...DEFAULT_WORKFLOW_BRANCH_SELECTION,
    origin: 'import_font',
  });
  assert.equal(fontStages[1].diagram, 'import_font_binary');
  assert.equal(fontStages[1].launchTarget, 'import_font');
});

test('Stage 05 variable font accurately documents all 4 MAHARIF axes (wght, CNTR, wdth, KASH)', () => {
  const vfStages = resolveWorkflowStages({
    ...DEFAULT_WORKFLOW_BRANCH_SELECTION,
    architecture: 'variable_font',
  });
  const stage5 = vfStages[4];
  assert.equal(stage5.diagram, 'variable_masters');
  assert.equal(stage5.launchTarget, 'build');
  const combined = [
    stage5.title.ar,
    stage5.title.en,
    ...stage5.checklist.map((s) => `${s.title.ar} ${s.detail.ar}`),
  ].join(' ');
  assert.match(combined, /wght/);
  assert.match(combined, /CNTR/);
  assert.match(combined, /wdth/);
  assert.match(combined, /KASH/);
});

test('workflow guide strictly uses Arabic terminology مرتكزات and MarkToLigature', () => {
  const stages = resolveWorkflowStages(DEFAULT_WORKFLOW_BRANCH_SELECTION);
  const allArabic = stages
    .flatMap((s) => [
      s.navLabel.ar,
      s.title.ar,
      s.subtitle.ar,
      ...s.checklist.flatMap((c) => [c.title.ar, c.detail.ar]),
      ...s.tools.flatMap((t) => [t.name.ar, t.purpose.ar]),
      ...s.proTips.map((p) => p.ar),
      ...s.pitfalls.map((p) => p.ar),
    ])
    .join(' ');

  assert.match(allArabic, /مرتكزات/);
  assert.match(allArabic, /MarkToLigature/);
  assert.equal(allArabic.includes('نقاط إرساء'), false);
});

test('computeWorkflowProgress calculates totals and per-stage completion', () => {
  const stages = resolveWorkflowStages(DEFAULT_WORKFLOW_BRANCH_SELECTION);
  const stage1Steps = stages[0].checklist.map((c) => c.id);
  const summary = computeWorkflowProgress(stages, new Set(stage1Steps));

  assert.equal(summary.completedSteps, stage1Steps.length);
  assert.equal(summary.stageCompletion[stages[0].id].isDone, true);
  assert.equal(summary.stageCompletion[stages[1].id].isDone, false);
  assert.ok(summary.percent > 0 && summary.percent < 100);
});

test('sanitizeWorkflowBranchSelection and matchWorkflowPresetTrack handle all presets safely', () => {
  assert.deepEqual(
    sanitizeWorkflowBranchSelection({ origin: 'bad', drawingStyle: 123 }),
    DEFAULT_WORKFLOW_BRANCH_SELECTION,
  );
  assert.equal(
    sanitizeWorkflowBranchSelection({
      origin: 'illustrator_bridge',
      drawingStyle: 'qalam_brush',
    }).origin,
    'illustrator_bridge',
  );

  for (const preset of WORKFLOW_PRESET_TRACKS) {
    assert.equal(matchWorkflowPresetTrack(preset.selection), preset.id);
  }

  const hits = searchWorkflowStages(
    resolveWorkflowStages(DEFAULT_WORKFLOW_BRANCH_SELECTION),
    'HarfBuzz',
  );
  assert.equal(hits.some((s) => s.id === 'stage-06-preview'), true);
});
