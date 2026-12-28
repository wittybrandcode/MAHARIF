import assert from 'node:assert/strict';
import test from 'node:test';
import { screenToFont } from '../workspaceEngine';
import { computeWheelViewportUpdate, resolveCanvasCursor } from './viewportWheelMath';

const BASE_VP = {
  originScreenX: 300,
  originScreenY: 450,
  pixelsPerUnit: 0.5,
};

test('computeWheelViewportUpdate zooms smoothly while keeping the font coordinate under pointer fixed', () => {
  const pointerX = 480;
  const pointerY = 260;
  const fontBefore = screenToFont(BASE_VP, pointerX, pointerY);

  const res = computeWheelViewportUpdate({
    viewport: BASE_VP,
    deltaX: 0,
    deltaY: -100,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    pointerScreenX: pointerX,
    pointerScreenY: pointerY,
    unitsPerEm: 1000,
    invertWheelZoom: false,
  });

  assert.equal(res.mode, 'zoom');
  assert.ok(res.viewport.pixelsPerUnit > BASE_VP.pixelsPerUnit, 'Expected zoom in on negative deltaY');
  const fontAfter = screenToFont(res.viewport, pointerX, pointerY);
  assert.ok(Math.abs(fontAfter.x - fontBefore.x) < 1e-4, 'Anchor X must stay locked under pointer');
  assert.ok(Math.abs(fontAfter.y - fontBefore.y) < 1e-4, 'Anchor Y must stay locked under pointer');
});

test('computeWheelViewportUpdate pans horizontally on Shift+Wheel and 2-finger horizontal swipe', () => {
  const shiftPan = computeWheelViewportUpdate({
    viewport: BASE_VP,
    deltaX: 0,
    deltaY: 60,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: true,
    pointerScreenX: 400,
    pointerScreenY: 300,
    unitsPerEm: 1000,
    invertWheelZoom: false,
  });
  assert.equal(shiftPan.mode, 'pan');
  assert.equal(shiftPan.viewport.pixelsPerUnit, BASE_VP.pixelsPerUnit);
  assert.equal(shiftPan.viewport.originScreenX, BASE_VP.originScreenX - 60);

  const trackpadPan = computeWheelViewportUpdate({
    viewport: BASE_VP,
    deltaX: 45,
    deltaY: 10,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    pointerScreenX: 400,
    pointerScreenY: 300,
    unitsPerEm: 1000,
    invertWheelZoom: false,
  });
  assert.equal(trackpadPan.mode, 'pan');
  assert.equal(trackpadPan.viewport.originScreenX, BASE_VP.originScreenX - 45);
  assert.equal(trackpadPan.viewport.originScreenY, BASE_VP.originScreenY - 10);
});

test('computeWheelViewportUpdate respects invertWheelZoom and trackpad pinch sensitivity', () => {
  const inverted = computeWheelViewportUpdate({
    viewport: BASE_VP,
    deltaX: 0,
    deltaY: -100,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    pointerScreenX: 400,
    pointerScreenY: 300,
    unitsPerEm: 1000,
    invertWheelZoom: true,
  });
  assert.equal(inverted.mode, 'zoom');
  assert.ok(inverted.viewport.pixelsPerUnit < BASE_VP.pixelsPerUnit);

  const pinch = computeWheelViewportUpdate({
    viewport: BASE_VP,
    deltaX: 0,
    deltaY: -12,
    deltaMode: 0,
    ctrlKey: true,
    metaKey: false,
    shiftKey: false,
    pointerScreenX: 400,
    pointerScreenY: 300,
    unitsPerEm: 1000,
    invertWheelZoom: false,
  });
  assert.equal(pinch.mode, 'zoom');
  assert.ok(pinch.viewport.pixelsPerUnit > BASE_VP.pixelsPerUnit);
});

test('resolveCanvasCursor returns consistent CAD cursors across all tools and active drags', () => {
  assert.equal(resolveCanvasCursor('select', 'pan'), 'cursor-grabbing');
  assert.equal(resolveCanvasCursor('pan', null), 'cursor-grab');
  assert.equal(resolveCanvasCursor('width', 'drag_spine_width'), 'cursor-ew-resize');
  assert.equal(resolveCanvasCursor('width', null), 'cursor-crosshair');
  assert.equal(resolveCanvasCursor('calligraphy', null), 'cursor-crosshair');
  assert.equal(resolveCanvasCursor('pen', null), 'cursor-crosshair');
  assert.equal(resolveCanvasCursor('nodes', 'move_handle'), 'cursor-grabbing');
  assert.equal(resolveCanvasCursor('select', null), 'cursor-default');
});
