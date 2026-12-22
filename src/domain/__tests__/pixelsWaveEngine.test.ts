import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPixelBucketPalette,
  DEFAULT_MAHARIF_PIXELS_CONFIG,
  evaluatePixelCellBucket,
  parseHexColor,
  sampleColorRamp,
} from '../pixelsWaveEngine';
import { APP_RELEASE_INFO } from '../welcomeScreenModel';

test('parseHexColor parses 6-digit, 3-digit, and falls back gracefully', () => {
  assert.deepEqual(parseHexColor('#8CC63F'), { r: 140, g: 198, b: 63 });
  assert.deepEqual(parseHexColor('#0f4'), { r: 0, g: 255, b: 68 });
  assert.deepEqual(parseHexColor('invalid'), { r: 140, g: 198, b: 63 });
});

test('sampleColorRamp interpolates cleanly across multi-stop palettes', () => {
  const palette = [parseHexColor('#000000'), parseHexColor('#8CC63F'), parseHexColor('#FFFFFF')];
  assert.deepEqual(sampleColorRamp(palette, 0), { r: 0, g: 0, b: 0 });
  assert.deepEqual(sampleColorRamp(palette, 0.5), { r: 140, g: 198, b: 63 });
  assert.deepEqual(sampleColorRamp(palette, 1), { r: 255, g: 255, b: 255 });
});

test('buildPixelBucketPalette respects requested discrete level count', () => {
  const result = buildPixelBucketPalette({ ...DEFAULT_MAHARIF_PIXELS_CONFIG, levels: 6 });
  assert.equal(result.bucketCount, 6);
  assert.equal(result.fillStyles.length, 6);
  assert.ok(result.fillStyles.every((s) => s.startsWith('rgba(')));
});

test('evaluatePixelCellBucket is deterministic and stays within [-1, levels - 1]', () => {
  const config = DEFAULT_MAHARIF_PIXELS_CONFIG;
  const rad = (config.angle * Math.PI) / 180;
  const cosAngle = Math.cos(rad);
  const sinAngle = Math.sin(rad);

  let nonCulled = 0;
  for (let r = 0; r < 24; r++) {
    for (let c = 0; c < 40; c++) {
      const b1 = evaluatePixelCellBucket({
        col: c,
        row: r,
        cols: 40,
        rows: 24,
        timeSec: 2.5,
        cosAngle,
        sinAngle,
        config,
      });
      const b2 = evaluatePixelCellBucket({
        col: c,
        row: r,
        cols: 40,
        rows: 24,
        timeSec: 2.5,
        cosAngle,
        sinAngle,
        config,
      });
      assert.equal(b1, b2);
      assert.ok(b1 >= -1 && b1 < config.levels);
      if (b1 >= 0) nonCulled++;
    }
  }
  assert.ok(nonCulled > 50, `Expected visible wave dots, got ${nonCulled}`);
});

test('APP_RELEASE_INFO exposes a replaceable releaseCoverImage asset path', () => {
  assert.ok(APP_RELEASE_INFO.releaseCoverImage.startsWith('/assets/releases/'));
  assert.equal(typeof APP_RELEASE_INFO.releaseCoverStrokeWatermark, 'boolean');
});
