import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { PRIORITY_KASHIDA_PAIRS, runKashidaSeamAudit } from './kashidaSeamAudit';

test('runKashidaSeamAudit evaluates priority pairs across 0, 1, and 3 kashidas cleanly on starter project', () => {
  const project = createSampleDemoFontProject();
  for (const level of [0, 1, 3] as const) {
    const report = runKashidaSeamAudit(project, { kashidaCount: level });
    assert.equal(report.kashidaCount, level);
    assert.equal(report.cells.length, PRIORITY_KASHIDA_PAIRS.length);
    assert.equal(report.tatweelPresent, true);
    const drawnCells = report.cells.filter((c) => c.status !== 'missing');
    assert.ok(drawnCells.length >= 6, `Expected drawn priority pairs at k=${level}`);
    for (const cell of drawnCells) {
      assert.ok(cell.previewPaths.length > 0);
      assert.equal(typeof cell.seamGapU, 'number');
      assert.equal(typeof cell.baselineDriftU, 'number');
    }
  }
});

test('runKashidaSeamAudit detects intentional white seam gap and vertical baseline drift', () => {
  const project = createSampleDemoFontProject();
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init');
  assert.ok(behInit);

  // Baseline clean check for beh + alef with 1 kashida
  const before = runKashidaSeamAudit(project, {
    kashidaCount: 1,
    pairs: [PRIORITY_KASHIDA_PAIRS[0]],
  });
  const beforeCell = before.cells[0];
  assert.ok(beforeCell && beforeCell.status !== 'missing');

  // Inject an intentional white seam gap by pulling beh.init right (+110u offsetX)
  const gappedProject = structuredClone(project);
  const gBeh = gappedProject.glyphs.find((g) => g.productionName === 'beh.init')!;
  gBeh.metrics.offsetX += 110;
  const gapped = runKashidaSeamAudit(gappedProject, {
    kashidaCount: 1,
    pairs: [PRIORITY_KASHIDA_PAIRS[0]],
  });
  assert.equal(gapped.cells[0].status, 'fail');
  assert.ok((gapped.cells[0].seamGapU ?? 0) > 40);
  assert.ok(gapped.cells[0].issues.some((i) => i.code === 'SEAM_GAP'));

  // Inject an intentional 95u vertical drift on beh.init
  const driftedProject = structuredClone(project);
  const dBeh = driftedProject.glyphs.find((g) => g.productionName === 'beh.init')!;
  dBeh.metrics.offsetY += 95;
  const drifted = runKashidaSeamAudit(driftedProject, {
    kashidaCount: 1,
    pairs: [PRIORITY_KASHIDA_PAIRS[0]],
  });
  assert.equal(drifted.cells[0].status, 'fail');
  assert.ok((drifted.cells[0].baselineDriftU ?? 0) >= 60);
  assert.ok(drifted.cells[0].issues.some((i) => i.code === 'BASELINE_DRIFT'));
});
