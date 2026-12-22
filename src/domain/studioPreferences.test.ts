import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_STUDIO_PREFERENCES,
  detectShortcutConflicts,
  getCanvasHandleScale,
  mergeStudioPreferences,
  parseStudioPreferences,
  resetPreferencesSection,
  resolveNudgeStep,
  serializePreferencesForExport,
  validateExternalEngineUrl,
} from './studioPreferences';

describe('studioPreferences (Wave 1)', () => {
  it('returns clean defaults when raw input is null, invalid, or empty', () => {
    const parsed = parseStudioPreferences(null);
    assert.deepEqual(parsed, DEFAULT_STUDIO_PREFERENCES);

    const legacyFalse = parseStudioPreferences(undefined, false);
    assert.equal(legacyFalse.general.showWelcomeOnStartup, false);
    assert.equal(legacyFalse.canvas.nudgeMedium, 10);
  });

  it('recovers valid fields while replacing only corrupted values', () => {
    const parsed = parseStudioPreferences({
      version: 99,
      general: {
        showTooltips: false,
        uiDensity: 'compact',
        showWelcomeOnStartup: 'not-a-bool',
      },
      canvas: {
        nudgeSmall: 2,
        nudgeMedium: 9999, // invalid > 200 -> fallback 10
        nudgeLarge: 50,
        handleSize: 'large',
        invertWheelZoom: true,
        defaultGridSpacing: 20,
      },
      persistence: {
        autosaveDebounceMs: 1200,
        autoSnapshotBeforeExport: true,
        autoSnapshotIntervalMinutes: 15, // invalid -> fallback 0
        maxSnapshotsPerProject: 20,
      },
      advanced: {
        customShortcutOverrides: {
          'tool-pen': 'B',
          __proto__: 'X',
          'bad-val': '$$$',
        },
        externalFontEngineUrl: 'https://engine.maharif.studio',
      },
    });

    assert.equal(parsed.general.showTooltips, false);
    assert.equal(parsed.general.uiDensity, 'compact');
    assert.equal(parsed.general.showWelcomeOnStartup, true);
    assert.equal(parsed.canvas.nudgeSmall, 2);
    assert.equal(parsed.canvas.nudgeMedium, 10);
    assert.equal(parsed.canvas.nudgeLarge, 50);
    assert.equal(parsed.canvas.handleSize, 'large');
    assert.equal(parsed.canvas.invertWheelZoom, true);
    assert.equal(parsed.canvas.defaultGridSpacing, 20);
    assert.equal(parsed.persistence.autosaveDebounceMs, 1200);
    assert.equal(parsed.persistence.autoSnapshotBeforeExport, true);
    assert.equal(parsed.persistence.autoSnapshotIntervalMinutes, 0);
    assert.equal(parsed.persistence.maxSnapshotsPerProject, 20);
    assert.deepEqual(parsed.advanced.customShortcutOverrides, { 'tool-pen': 'B' });
    assert.equal(parsed.advanced.externalFontEngineUrl, 'https://engine.maharif.studio');
  });

  it('merges partial patches and resets individual sections cleanly', () => {
    const updated = mergeStudioPreferences(DEFAULT_STUDIO_PREFERENCES, {
      general: { showTooltips: false },
      canvas: { nudgeSmall: 5, handleSize: 'compact' },
      persistence: { maxSnapshotsPerProject: 30 },
    });

    assert.equal(updated.general.showTooltips, false);
    assert.equal(updated.canvas.nudgeSmall, 5);
    assert.equal(updated.canvas.handleSize, 'compact');
    assert.equal(updated.persistence.maxSnapshotsPerProject, 30);

    const resetCanvas = resetPreferencesSection(updated, 'canvas');
    assert.equal(resetCanvas.canvas.nudgeSmall, 1);
    assert.equal(resetCanvas.canvas.handleSize, 'standard');
    assert.equal(resetCanvas.general.showTooltips, false);
    assert.equal(resetCanvas.persistence.maxSnapshotsPerProject, 30);
  });

  it('resolves canvas handle scales and keyboard nudge steps accurately', () => {
    assert.equal(getCanvasHandleScale('compact'), 0.82);
    assert.equal(getCanvasHandleScale('standard'), 1);
    assert.equal(getCanvasHandleScale('large'), 1.28);

    const prefs = { nudgeSmall: 2, nudgeMedium: 15, nudgeLarge: 80 };
    assert.equal(resolveNudgeStep(prefs, {}), 2);
    assert.equal(resolveNudgeStep(prefs, { shiftKey: true }), 15);
    assert.equal(resolveNudgeStep(prefs, { altKey: true }), 80);
    assert.equal(resolveNudgeStep(prefs, { shiftKey: true, altKey: true }), 80);
  });

  it('detects custom shortcut binding conflicts reliably', () => {
    const sampleShortcuts = [
      { id: 'tool-select', keys: ['V'] },
      { id: 'tool-pen', keys: ['P'] },
      { id: 'tool-node', keys: ['N'] },
    ];

    assert.equal(detectShortcutConflicts({}, sampleShortcuts).length, 0);

    const conflicts = detectShortcutConflicts({ 'tool-pen': 'v' }, sampleShortcuts);
    assert.equal(conflicts.length, 1);
    assert.deepEqual(conflicts[0].shortcutIds, ['tool-select', 'tool-pen']);
  });

  it('validates external engine URLs and round-trips serialized JSON', () => {
    assert.equal(validateExternalEngineUrl(''), true);
    assert.equal(validateExternalEngineUrl('https://font-engine.local:8080'), true);
    assert.equal(validateExternalEngineUrl('javascript:alert(1)'), false);
    assert.equal(validateExternalEngineUrl('not a url'), false);

    const json = serializePreferencesForExport(
      mergeStudioPreferences(DEFAULT_STUDIO_PREFERENCES, {
        canvas: { invertWheelZoom: true },
      }),
    );
    const roundTripped = parseStudioPreferences(JSON.parse(json));
    assert.equal(roundTripped.canvas.invertWheelZoom, true);
  });
});
