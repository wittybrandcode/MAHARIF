import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTracingImageCssFilter,
  cloneTracingImageConfig,
  computeTracingImageBounds,
  createDefaultTracingImageConfig,
  isSupportedTracingImageFile,
  patchTracingImageConfig,
} from './tracingImage';
import { createStarterProject } from './projectFactory';
import { GlyphBackgroundLayerSchema, TracingImageConfigSchema } from './schemas';
import {
  copyForegroundToBackground,
  swapForegroundAndBackground,
} from './glyphLayers';
import {
  cloneWorkspaceSnapshot,
  type WorkspaceSnapshot,
} from './workspaceEngine';
import { applyWorkspaceSnapshotToProject } from '../state/storeStateDecisions';

test('isSupportedTracingImageFile accepts PNG/JPG/WebP and rejects SVG/PDF/TXT', () => {
  assert.equal(isSupportedTracingImageFile({ type: 'image/png', name: 'beh.png' }), true);
  assert.equal(isSupportedTracingImageFile({ type: 'image/jpeg', name: 'sketch.jpg' }), true);
  assert.equal(isSupportedTracingImageFile({ type: 'image/webp', name: 'ref.webp' }), true);
  assert.equal(isSupportedTracingImageFile({ type: '', name: 'calligraphy.JPEG' }), true);

  assert.equal(isSupportedTracingImageFile({ type: 'image/svg+xml', name: 'beh.svg' }), false);
  assert.equal(isSupportedTracingImageFile({ type: 'application/pdf', name: 'sheet.pdf' }), false);
  assert.equal(isSupportedTracingImageFile({ type: 'text/plain', name: 'notes.txt' }), false);
});

test('createDefaultTracingImageConfig centers sketch in advance width and computes valid bounds', () => {
  const project = createStarterProject();
  const cfg = createDefaultTracingImageConfig({
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    filename: 'beh-sketch.png',
    naturalWidth: 1000,
    naturalHeight: 500,
    fontMetrics: project.metrics,
    advanceWidth: 800,
  });

  assert.equal(cfg.filename, 'beh-sketch.png');
  assert.equal(cfg.visible, true);
  assert.equal(cfg.locked, false);
  assert.equal(cfg.invert, false);
  assert.equal(cfg.scale, 1);

  const bounds = computeTracingImageBounds(cfg);
  assert.ok(bounds.width > 100);
  assert.ok(bounds.height > 100);
  // Aspect ratio 2:1 preserved
  assert.ok(Math.abs(bounds.width / bounds.height - 2) < 0.05);
  // Centered around advanceWidth / 2 = 400
  const cx = (bounds.minX + bounds.maxX) / 2;
  assert.ok(Math.abs(cx - 400) < 2, `Expected center X near 400, got ${cx}`);
});

test('patchTracingImageConfig clamps values and preserves visual center when scaling', () => {
  const project = createStarterProject();
  const cfg = createDefaultTracingImageConfig({
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    filename: 'alef.png',
    naturalWidth: 400,
    naturalHeight: 800,
    fontMetrics: project.metrics,
    advanceWidth: 600,
  });
  const oldBounds = computeTracingImageBounds(cfg);
  const oldCx = (oldBounds.minX + oldBounds.maxX) / 2;
  const oldCy = (oldBounds.minY + oldBounds.maxY) / 2;

  const scaled = patchTracingImageConfig(cfg, {
    scale: 1.5,
    opacity: 99,
    contrast: 0.1,
    invert: true,
    locked: true,
  });
  assert.equal(scaled.scale, 1.5);
  assert.equal(scaled.opacity, 1);
  assert.equal(scaled.contrast, 0.5);
  assert.equal(scaled.invert, true);
  assert.equal(scaled.locked, true);

  const newBounds = computeTracingImageBounds(scaled);
  const newCx = (newBounds.minX + newBounds.maxX) / 2;
  const newCy = (newBounds.minY + newBounds.maxY) / 2;
  assert.ok(Math.abs(newCx - oldCx) < 1.5, 'Center X must remain anchored on scale');
  assert.ok(Math.abs(newCy - oldCy) < 1.5, 'Center Y must remain anchored on scale');
});

test('buildTracingImageCssFilter generates invert and contrast CSS filters cleanly', () => {
  const project = createStarterProject();
  const base = createDefaultTracingImageConfig({
    dataUrl: 'data:image/png;base64,AAAA',
    filename: 'kaf.png',
    naturalWidth: 500,
    naturalHeight: 500,
    fontMetrics: project.metrics,
    advanceWidth: 700,
  });

  assert.equal(buildTracingImageCssFilter(base), undefined);
  assert.equal(
    buildTracingImageCssFilter({ ...base, invert: true }),
    'invert(1)',
  );
  assert.equal(
    buildTracingImageCssFilter({ ...base, contrast: 1.65 }),
    'contrast(1.65)',
  );
  assert.equal(
    buildTracingImageCssFilter({ ...base, invert: true, contrast: 1.4 }),
    'invert(1) contrast(1.40)',
  );
});

test('TracingImageConfig validates through Zod schema and survives Undo/Redo & BG swap', () => {
  const project = createStarterProject();
  const glyph = project.glyphs.find((g) => g.asset) ?? project.glyphs[0];
  const img = createDefaultTracingImageConfig({
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    filename: 'seen.png',
    naturalWidth: 600,
    naturalHeight: 400,
    fontMetrics: project.metrics,
    advanceWidth: glyph.metrics.advanceWidth,
  });

  const parsedImg = TracingImageConfigSchema.parse(img);
  assert.equal(parsedImg.filename, 'seen.png');

  const parsedBg = GlyphBackgroundLayerSchema.parse({
    pathData: ['M 0 0 L 100 0 L 100 100 Z'],
    visible: true,
    opacity: 0.35,
    tracingImage: parsedImg,
  });
  assert.equal(parsedBg.tracingImage?.filename, 'seen.png');

  // Preserve tracingImage across copyForegroundToBackground and swapForegroundAndBackground
  const glyphWithTracing = { ...glyph, backgroundLayer: parsedBg };
  if (glyphWithTracing.asset) {
    const copiedBg = copyForegroundToBackground(glyphWithTracing);
    assert.equal(copiedBg?.tracingImage?.filename, 'seen.png');

    const swapped = swapForegroundAndBackground(glyphWithTracing);
    assert.equal(swapped?.backgroundLayer?.tracingImage?.filename, 'seen.png');
  }

  // Preserve tracingImage across WorkspaceSnapshot clone + applyWorkspaceSnapshotToProject
  const snap: WorkspaceSnapshot = {
    glyphId: glyph.id,
    glyphMetrics: { ...glyph.metrics },
    glyphAnchors: glyph.anchors.map((a) => ({ ...a })),
    glyphGuides: glyph.guides.map((g) => ({ ...g })),
    projectGuides: project.userGuides.map((g) => ({ ...g })),
    normalizedPathData: glyph.asset?.normalizedPathData ? [...glyph.asset.normalizedPathData] : undefined,
    boundsInFontUnits: glyph.asset?.boundsInFontUnits ? { ...glyph.asset.boundsInFontUnits } : undefined,
    backgroundLayer: parsedBg,
  };
  const cloned = cloneWorkspaceSnapshot(snap);
  assert.equal(cloned.backgroundLayer?.tracingImage?.filename, 'seen.png');
  assert.notEqual(cloned.backgroundLayer?.tracingImage, snap.backgroundLayer?.tracingImage);

  const clonedCopy = cloneTracingImageConfig(img);
  assert.deepEqual(clonedCopy, img);

  const restoredProject = applyWorkspaceSnapshotToProject(project, cloned);
  const restoredGlyph = restoredProject.glyphs.find((g) => g.id === glyph.id);
  assert.equal(restoredGlyph?.backgroundLayer?.tracingImage?.filename, 'seen.png');
});
