import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { computeContrastRatio, extractCssHexTokens } from './designSystemAudit';

test('Design System WCAG AA Contrast Audit (Chapter 1.4)', async (t) => {
  const cssPath = resolve(process.cwd(), 'src/index.css');
  const cssSource = readFileSync(cssPath, 'utf8');
  const tokens = extractCssHexTokens(cssSource);

  await t.test('verifies primary, secondary, muted, and subtle text tokens clear WCAG AA (>= 4.5:1) on core dark surfaces', () => {
    const coreSurfaces = [
      '--color-surface-canvas',
      '--color-surface-input',
      '--color-surface-base',
      '--color-surface-well',
      '--color-surface-panel',
      '--color-surface-elevated',
    ] as const;

    const readableTextTokens = [
      '--color-ink-bright',
      '--color-ink-primary',
      '--color-ink-secondary',
      '--color-ink-muted',
      '--color-ink-subtle',
      '--color-text-primary',
      '--color-text-secondary',
      '--color-text-muted',
      '--color-text-subtle',
    ] as const;

    for (const surfaceKey of coreSurfaces) {
      const surfaceHex = tokens[surfaceKey];
      assert.ok(surfaceHex, `Missing surface token ${surfaceKey}`);
      for (const textKey of readableTextTokens) {
        const textHex = tokens[textKey];
        assert.ok(textHex, `Missing text token ${textKey}`);
        const ratio = computeContrastRatio(textHex, surfaceHex);
        assert.ok(
          ratio >= 4.5,
          `WCAG AA violation: ${textKey} (${textHex}) on ${surfaceKey} (${surfaceHex}) = ${ratio}:1 (expected >= 4.5:1)`,
        );
      }
    }
  });

  await t.test('verifies dim/placeholder text clears WCAG AA (>= 4.5:1) on input, base, well, and panel surfaces', () => {
    const dimHex = tokens['--color-ink-dim'];
    assert.ok(dimHex, 'Missing --color-ink-dim');
    for (const surfaceKey of [
      '--color-surface-input',
      '--color-surface-base',
      '--color-surface-well',
      '--color-surface-panel',
    ] as const) {
      const ratio = computeContrastRatio(dimHex, tokens[surfaceKey]);
      assert.ok(
        ratio >= 4.5,
        `WCAG AA violation: --color-ink-dim (${dimHex}) on ${surfaceKey} (${tokens[surfaceKey]}) = ${ratio}:1`,
      );
    }
  });

  await t.test('verifies primary accent CTA ink and semantic status soft tones clear WCAG AA (>= 4.5:1)', () => {
    const ctaRatio = computeContrastRatio(tokens['--color-accent-ink'], tokens['--color-accent-primary']);
    assert.ok(ctaRatio >= 7.0, `Primary CTA contrast should be AAA (>= 7:1), got ${ctaRatio}:1`);

    const panelHex = tokens['--color-surface-panel'];
    for (const statusKey of [
      '--color-accent-soft',
      '--color-status-info-soft',
      '--color-status-warn-soft',
      '--color-status-danger-soft',
    ] as const) {
      const ratio = computeContrastRatio(tokens[statusKey], panelHex);
      assert.ok(ratio >= 4.5, `${statusKey} contrast on panel = ${ratio}:1 (expected >= 4.5:1)`);
    }
  });
});
