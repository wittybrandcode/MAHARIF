import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyFoundryProfileToProject,
  createFoundryProfile,
  resolveFoundryProfile,
} from './foundryProfiles';
import { createStarterProject } from './projectFactory';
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

  it('persists multi-foundry profiles, geometry, export QA, preview, and motion preferences', () => {
    const clientProfile = createFoundryProfile({
      id: 'foundry_client_kufi',
      name: 'Kufi Press',
      designer: 'Tarek',
      manufacturer: 'Kufi Press Foundry',
      vendorId: 'kfp1',
      copyright: 'Copyright © 2026 Kufi Press',
      trademark: 'Kufi Press™',
      licensePreset: 'commercial',
      defaultUpm: 2048,
    });
    assert.equal(clientProfile.vendorId, 'KFP1');
    assert.equal(clientProfile.embeddingPermission, 'preview_print');

    const updated = mergeStudioPreferences(DEFAULT_STUDIO_PREFERENCES, {
      general: { reduceMotion: true, showPreferencesInTopBar: false },
      foundry: {
        profiles: [...DEFAULT_STUDIO_PREFERENCES.foundry.profiles, clientProfile],
        defaultProfileId: clientProfile.id,
      },
      canvas: {
        roundCoordinatesToIntegers: false,
        defaultSnapTolerancePx: 12,
        defaultShowDirectionArrows: false,
        defaultShowOpenContourWarnings: false,
        defaultShowContextualNeighbors: false,
      },
      export: {
        defaultFormat: 'woff2',
        preferredFormats: ['otf', 'woff2'],
        defaultRemoveOverlapsOnExport: false,
        autoRunCommercialAuditBeforeExport: true,
        blockExportOnCriticalErrors: true,
      },
      preview: {
        defaultSampleText: 'أبجد هوز حطي كلمن',
        defaultFontSize: 96,
        defaultOpenTypeFeatures: ['calt', 'liga', 'salt'],
      },
    });

    const roundTripped = parseStudioPreferences(JSON.parse(serializePreferencesForExport(updated)));
    assert.equal(roundTripped.general.reduceMotion, true);
    assert.equal(roundTripped.general.showPreferencesInTopBar, false);
    assert.equal(roundTripped.foundry.profiles.length, 2);
    assert.equal(roundTripped.foundry.defaultProfileId, 'foundry_client_kufi');
    assert.equal(roundTripped.canvas.roundCoordinatesToIntegers, false);
    assert.equal(roundTripped.canvas.defaultSnapTolerancePx, 12);
    assert.equal(roundTripped.canvas.defaultShowDirectionArrows, false);
    assert.equal(roundTripped.canvas.defaultShowOpenContourWarnings, false);
    assert.equal(roundTripped.canvas.defaultShowContextualNeighbors, false);
    assert.equal(roundTripped.export.defaultFormat, 'woff2');
    assert.deepEqual(roundTripped.export.preferredFormats, ['otf', 'woff2']);
    assert.equal(roundTripped.export.blockExportOnCriticalErrors, true);
    assert.equal(roundTripped.preview.defaultSampleText, 'أبجد هوز حطي كلمن');
    assert.equal(roundTripped.preview.defaultFontSize, 96);
    assert.deepEqual(roundTripped.preview.defaultOpenTypeFeatures, ['calt', 'liga', 'salt']);

    const resolved = resolveFoundryProfile(
      roundTripped.foundry.profiles,
      'foundry_client_kufi',
      roundTripped.foundry.defaultProfileId,
    );
    assert.equal(resolved?.manufacturer, 'Kufi Press Foundry');

    const project = createStarterProject();
    const stamped = applyFoundryProfileToProject(project, resolved);
    assert.equal(stamped.metadata.familyName, project.metadata.familyName);
    assert.equal(stamped.metadata.designer, 'Tarek');
    assert.equal(stamped.metadata.foundry, 'Kufi Press Foundry');
    assert.equal(stamped.metadata.vendorId, 'KFP1');
    assert.equal(stamped.metadata.trademark, 'Kufi Press™');
    assert.equal(stamped.metadata.embeddingPermission, 'preview_print');
    // Original project remains untouched (non-destructive)
    assert.equal(project.metadata.foundry, 'MAHARIF');
  });

  it('stamps Foundry Profile metadata onto new projects and compiled OTF binaries non-destructively', async () => {
    const [{ getCoveragePresetConfig }, { createFontProject }, { compileLocalFont }, opentypeMod] =
      await Promise.all([
        import('./arabicInventory'),
        import('./projectFactory'),
        import('./localFontCompiler'),
        import('opentype.js'),
      ]);
    const opentype = (opentypeMod as unknown as { default?: typeof opentypeMod }).default ?? opentypeMod;

    const customProfile = createFoundryProfile({
      id: 'foundry_al_andalus',
      name: 'Al-Andalus Type',
      designer: 'Nadia Mansour',
      manufacturer: 'Al-Andalus Foundry',
      vendorId: 'ANDL',
      copyright: 'Copyright © 2026 Al-Andalus Foundry',
      licensePreset: 'commercial',
      defaultUpm: 2048,
    });

    const created = createFontProject(
      {
        familyName: 'Cordoba Sans',
        styleName: 'Regular',
        designer: '',
        foundry: '',
        version: '1.000',
        unitsPerEm: 2048,
        coverage: getCoveragePresetConfig('standard_arabic'),
      },
      {
        defaultShowGrid: false,
        defaultGridSpacing: 20,
        defaultSnapTolerancePx: 12,
        defaultRemoveOverlapsOnExport: false,
        foundryProfile: customProfile,
      },
    );

    assert.equal(created.snapPreferences.showGrid, false);
    assert.equal(created.snapPreferences.gridSpacing, 20);
    assert.equal(created.snapPreferences.tolerancePx, 12);
    assert.equal(created.exportConfig?.removeOverlapsOnExport, false);
    assert.equal(created.metadata.designer, 'Nadia Mansour');
    assert.equal(created.metadata.foundry, 'Al-Andalus Foundry');
    assert.equal(created.metadata.vendorId, 'ANDL');

    // Now compile a project with a DIFFERENT foundryProfile at export time and verify binary name/OS2 tables
    const [{ parseSfntContainer }, { inspectNameTableBinary }] = await Promise.all([
      import('./sfnt/sfntContainer'),
      import('./sfnt/namePatcher'),
    ]);
    const baseProject = createStarterProject();
    const compiled = compileLocalFont(baseProject, {
      format: 'otf',
      foundryProfile: customProfile,
    });
    const parsedSfnt = parseSfntContainer(compiled.bytes);
    const nameTable = parsedSfnt.tables.get('name');
    assert.ok(nameTable, 'Compiled OTF must contain a binary name table');
    const inspectedNames = inspectNameTableBinary(nameTable);
    assert.equal(inspectedNames.entriesById[8]?.en, 'Al-Andalus Foundry');
    assert.equal(inspectedNames.entriesById[9]?.en, 'Nadia Mansour');
    assert.equal(inspectedNames.entriesById[0]?.en, 'Copyright © 2026 Al-Andalus Foundry');
    assert.ok(inspectedNames.entriesById[13]?.en?.includes('Commercial'));

    const parsedFont = opentype.parse(compiled.arrayBuffer);
    assert.equal(parsedFont.tables.os2?.achVendID, 'ANDL');
    // Source project remains untouched
    assert.equal(baseProject.metadata.foundry, 'MAHARIF');
  });
});


