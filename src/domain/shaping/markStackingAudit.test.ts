import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleDemoFontProject } from '../starterSampleProject';
import {
  MARK_AUDIT_BASES,
  MARK_AUDIT_COMBOS,
  runMarkStackingAudit,
} from './markStackingAudit';

test('runMarkStackingAudit detects intentional base+mark collision via rasterOverlapProof', () => {
  const project = createSampleDemoFontProject();
  const behSpec = MARK_AUDIT_BASES.find((b) => b.char === 'ب')!;
  const fathaCombo = MARK_AUDIT_COMBOS.find((c) => c.id === 'fatha')!;

  // First verify clean / non-colliding baseline or normal anchor placement
  const normal = runMarkStackingAudit(project, {
    bases: [behSpec],
    combos: [fathaCombo],
  });
  assert.equal(normal.cells.length, 1);
  assert.equal(normal.cells[0].status, 'pass');
  assert.equal(normal.cells[0].totalOverlapPx, 0);

  // Drop beh's `top` anchor straight onto its baseline stem to force a collision
  const collidingProject = structuredClone(project);
  const behGlyph = collidingProject.glyphs.find(
    (g) => g.unicode !== null && g.baseChar === 'ب',
  )!;
  const topAnchor = behGlyph.anchors.find((a) => a.anchorClass === 'top');
  assert.ok(topAnchor);
  topAnchor.y = 40;

  const collided = runMarkStackingAudit(collidingProject, {
    bases: [behSpec],
    combos: [fathaCombo],
  });
  assert.equal(collided.cells[0].status, 'collision');
  assert.ok(
    collided.cells[0].baseMarkOverlapPx > 0,
    `Expected baseMarkOverlapPx > 0, got ${collided.cells[0].baseMarkOverlapPx}`,
  );
  assert.equal(collided.cells[0].markLayers[0]?.colliding, true);
});

test('runMarkStackingAudit detects intentional mkmk Shadda+Fatha stacking collision', () => {
  const project = createSampleDemoFontProject();
  const behSpec = MARK_AUDIT_BASES.find((b) => b.char === 'ب')!;
  const shaddaFathaCombo = MARK_AUDIT_COMBOS.find((c) => c.id === 'shadda_fatha')!;

  const mkmkProject = structuredClone(project);
  const shaddaGlyph = mkmkProject.glyphs.find(
    (g) => g.unicode === 'U+0651' || g.baseChar === '\u0651',
  );
  const fathaGlyph = mkmkProject.glyphs.find(
    (g) => g.unicode === 'U+064E' || g.baseChar === '\u064E',
  );
  assert.ok(shaddaGlyph && fathaGlyph);

  // Place Shadda's `top` mkmk anchor directly on top of Shadda's own ink center to force mark-mark overlap
  const markTop = shaddaGlyph.anchors.find((a) => a.anchorClass === 'mark_top');
  assert.ok(markTop);
  const existingTop = shaddaGlyph.anchors.find((a) => a.anchorClass === 'top');
  if (existingTop) {
    existingTop.x = markTop.x;
    existingTop.y = markTop.y + 5;
  } else {
    shaddaGlyph.anchors.push({
      id: 'anc_shadda_top_test',
      name: 'top',
      anchorClass: 'top',
      x: markTop.x,
      y: markTop.y + 5,
    });
  }

  const report = runMarkStackingAudit(mkmkProject, {
    bases: [behSpec],
    combos: [shaddaFathaCombo],
  });
  assert.equal(report.cells[0].status, 'collision');
  assert.ok(
    report.cells[0].markMarkOverlapPx > 0,
    `Expected markMarkOverlapPx > 0, got ${report.cells[0].markMarkOverlapPx}`,
  );
});
