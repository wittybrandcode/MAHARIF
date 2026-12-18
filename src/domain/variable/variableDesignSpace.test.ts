import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { decodeMftPackage, encodeMftPackage, parseAnyProjectFile } from '../mftPackage';
import { createStarterProject, duplicateFontProject } from '../projectFactory';
import {
  buildRestoreProjectFromSnapshot,
  createProjectSnapshotRecord,
  validateStoredSnapshot,
} from '../projectSnapshots';
import { VariableFontConfigSchema } from '../schemas';
import {
  migrateProjectPayload,
  parseProjectArchive,
  serializeProjectArchive,
  validateStoredProject,
} from '../serialization';
import { PROJECT_SCHEMA_VERSION, type FontProject, type LiveSpineStroke } from '../types';
import {
  DEFAULT_CNTR_AXIS,
  DEFAULT_MASTER_IDS,
  buildLocationKey,
  createDefaultWeightVariableConfig,
  getActiveMaster,
  getDefaultMaster,
  normalizeLocationForAxes,
  validateVariableFontConfig,
} from './variableDesignSpace';
import type { VariableFontConfig } from './variableTypes';

function buildRichVariableProject(): FontProject {
  const project = createStarterProject();
  const vf = createDefaultWeightVariableConfig(project.metrics, true);

  // Add non-linear avar axisMap to wght
  vf.axes[0].axisMap = [
    { userValue: 300, designValue: 300 },
    { userValue: 400, designValue: 400 },
    { userValue: 700, designValue: 740 },
    { userValue: 900, designValue: 900 },
  ];

  // Populate sparse glyph layer on Bold master with liveSpines (including tarwis cap) + anchors + kerningDeltas
  const behGlyph = project.glyphs.find((g) => g.productionName === 'beh') ?? project.glyphs[0];
  const boldMaster = vf.masters.find((m) => m.id === DEFAULT_MASTER_IDS.bold)!;
  const sampleSpine: LiveSpineStroke = {
    id: 'spine_beh_bold',
    name: 'Beh Main Bowl',
    closed: false,
    mode: 'calligraphic',
    nodes: [
      { id: 'n1', x: 520, y: 220, handleIn: null, handleOut: { x: 480, y: 120 }, nodeType: 'smooth' },
      { id: 'n2', x: 100, y: 120, handleIn: { x: 240, y: 90 }, handleOut: null, nodeType: 'corner' },
    ],
    baseWidth: 78,
    baseAngleDeg: 32,
    baseContrast: 0.42,
    startCap: 'tarwis',
    endCap: 'taper',
    startCapConfig: { length: 1.4, tipWidth: 0.2, curve: 0.35 },
    endCapConfig: { length: 1.1, tipWidth: 0.1 },
    widthStops: [
      { id: 'ws1', position: 0.5, widthLeft: 44, widthRight: 44, angleDeg: 30, contrast: 0.38 },
    ],
    fitTolerance: 1.8,
    visible: true,
    locked: false,
    exportable: true,
  };

  boldMaster.metrics = {
    ...project.metrics,
    ascender: project.metrics.ascender + 20,
    arabicBodyHeight: project.metrics.arabicBodyHeight + 14,
  };
  boldMaster.glyphLayers[behGlyph.id] = {
    glyphId: behGlyph.id,
    normalizedPathData: ['M 80 80 L 540 80 L 540 240 L 80 240 Z'],
    liveSpines: [sampleSpine],
    advanceWidth: 640,
    leftSideBearing: 45,
    anchors: [
      { id: 'anc_top_bold', name: 'top', anchorClass: 'top', x: 310, y: 560 },
      { id: 'anc_bot_bold', name: 'bottom', anchorClass: 'bottom', x: 310, y: -145 },
    ],
    updatedAt: '2026-12-17T00:00:00.000Z',
  };
  boldMaster.kerningDeltas = {
    'reh|alef': -28,
    'waw|beh': -14,
  };
  vf.activeMasterId = DEFAULT_MASTER_IDS.bold;
  vf.previewCoordinates = { wght: 650 };

  return {
    ...project,
    variableFont: vf,
  };
}

test('createDefaultWeightVariableConfig builds a valid 4-master 6-instance wght DesignSpace', () => {
  const project = createStarterProject();
  const vf = createDefaultWeightVariableConfig(project.metrics);

  assert.equal(vf.enabled, true);
  assert.equal(vf.axes.length, 1);
  assert.equal(vf.axes[0].tag, 'wght');
  assert.equal(vf.masters.length, 4);
  assert.equal(vf.instances.length, 6);
  assert.equal(getDefaultMaster(vf)?.id, DEFAULT_MASTER_IDS.regular);
  assert.equal(getActiveMaster(vf)?.id, DEFAULT_MASTER_IDS.regular);

  const check = validateVariableFontConfig(vf);
  assert.equal(check.ok, true, check.errors.join('; '));

  const zodResult = VariableFontConfigSchema.safeParse(vf);
  assert.equal(zodResult.success, true);
});

test('DesignSpace helpers normalize coordinates, build stable location keys, and resolve active/default masters', () => {
  const project = createStarterProject();
  const vf = createDefaultWeightVariableConfig(project.metrics);
  const twoAxes = [...vf.axes, { ...DEFAULT_CNTR_AXIS }];

  const clamped = normalizeLocationForAxes({ wght: 1200, CNTR: -50 }, twoAxes);
  assert.deepEqual(clamped, { wght: 900, CNTR: 0 });

  const defaults = normalizeLocationForAxes(undefined, twoAxes);
  assert.deepEqual(defaults, { wght: 400, CNTR: 50 });

  assert.equal(buildLocationKey({ wght: 700, CNTR: 25.1234 }, twoAxes), 'wght=700;CNTR=25.123');

  vf.activeMasterId = 'non_existent_master';
  assert.equal(getActiveMaster(vf)?.id, DEFAULT_MASTER_IDS.regular);

  vf.activeMasterId = DEFAULT_MASTER_IDS.black;
  assert.equal(getActiveMaster(vf)?.id, DEFAULT_MASTER_IDS.black);
});

test('validateVariableFontConfig & Zod schema reject invalid DesignSpace invariants', () => {
  const project = createStarterProject();
  const base = (): VariableFontConfig => structuredClone(createDefaultWeightVariableConfig(project.metrics));

  // 1. Invalid 4-char ASCII tag
  {
    const cfg = base();
    cfg.axes[0].tag = 'wt';
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }

  // 2. Non-ASCII tag rejected
  {
    const cfg = base();
    cfg.axes[0].tag = 'وزن1';
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }

  // 3. Duplicate axis tag
  {
    const cfg = base();
    cfg.axes.push({ ...cfg.axes[0] });
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }

  // 4. minValue >= maxValue and out-of-bounds defaultValue
  {
    const cfg = base();
    cfg.axes[0].minValue = 500;
    cfg.axes[0].defaultValue = 400;
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }

  // 5. Non-monotonic axisMap
  {
    const cfg = base();
    cfg.axes[0].axisMap = [
      { userValue: 300, designValue: 300 },
      { userValue: 500, designValue: 600 },
      { userValue: 450, designValue: 700 },
    ];
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }

  // 6. Enabled with fewer than 2 masters
  {
    const cfg = base();
    cfg.masters = [cfg.masters.find((m) => m.isDefault)!];
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }

  // 7. Zero default masters or two default masters
  {
    const cfgNone = base();
    cfgNone.masters.forEach((m) => {
      m.isDefault = false;
    });
    assert.equal(validateVariableFontConfig(cfgNone).ok, false);

    const cfgTwo = base();
    cfgTwo.masters[0].isDefault = true;
    assert.equal(validateVariableFontConfig(cfgTwo).ok, false);
  }

  // 8. Default master not at axis defaultValue
  {
    const cfg = base();
    const def = cfg.masters.find((m) => m.isDefault)!;
    def.location.wght = 500;
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }

  // 9. Duplicate master locations
  {
    const cfg = base();
    cfg.masters[0].location.wght = 700; // collides with bold master
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }

  // 10. Out-of-range named instance coordinate
  {
    const cfg = base();
    cfg.instances[0].coordinates.wght = 100; // below minValue=300
    assert.equal(validateVariableFontConfig(cfg).ok, false);
    assert.equal(VariableFontConfigSchema.safeParse(cfg).success, false);
  }
});

test('legacy v1 and v2 static projects migrate cleanly to schemaVersion v3 without variableFont', () => {
  const staticProject = createStarterProject();
  const archiveJson = serializeProjectArchive(staticProject);

  for (const legacyVersion of [1, 2]) {
    const rawArchive = JSON.parse(archiveJson);
    rawArchive.schemaVersion = legacyVersion;
    rawArchive.project.schemaVersion = legacyVersion;
    delete rawArchive.project.variableFont;

    const parsed = parseProjectArchive(JSON.stringify(rawArchive));
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.migratedFromVersion, legacyVersion);
      assert.equal(parsed.project.schemaVersion, PROJECT_SCHEMA_VERSION);
      assert.equal(parsed.project.variableFont, undefined);
    }

    const stored = validateStoredProject(rawArchive.project);
    assert.ok(stored);
    assert.equal(stored.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.equal(stored.variableFont, undefined);
  }

  // Reject future schema version
  const futureArchive = JSON.parse(archiveJson);
  futureArchive.project.schemaVersion = PROJECT_SCHEMA_VERSION + 1;
  const rejected = parseProjectArchive(JSON.stringify(futureArchive));
  assert.equal(rejected.ok, false);
});

test('migrateProjectPayload strips unsafe prototype keys from variableFont records', () => {
  const project = buildRichVariableProject();
  const payload = JSON.parse(JSON.stringify(project)) as Record<string, unknown>;
  const vf = payload.variableFont as Record<string, unknown>;
  const preview = vf.previewCoordinates as Record<string, unknown>;
  preview['constructor'] = 999;

  const { migrated } = migrateProjectPayload(payload);
  const validated = validateStoredProject(migrated);
  assert.ok(validated);
  assert.equal(
    Object.prototype.hasOwnProperty.call(validated.variableFont!.previewCoordinates, 'constructor'),
    false,
  );
  assert.equal(validated.variableFont!.previewCoordinates.wght, 650);
});

test('variableFont round-trips with 100% fidelity across JSON archive, .mft ZIP, snapshots, and project duplication', () => {
  const project = buildRichVariableProject();
  const behGlyph = project.glyphs.find((g) => g.productionName === 'beh') ?? project.glyphs[0];

  // 1. JSON archive (.afstudio.json) round-trip
  const archiveJson = serializeProjectArchive(project);
  const parsedJson = parseProjectArchive(archiveJson);
  assert.equal(parsedJson.ok, true);
  if (parsedJson.ok) {
    assert.equal(parsedJson.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.deepEqual(parsedJson.project.variableFont, project.variableFont);
  }

  // 2. .mft ZIP package round-trip (direct + auto-detect)
  const encoded = encodeMftPackage(project);
  assert.equal(encoded.manifest.schemaVersion, PROJECT_SCHEMA_VERSION);
  const decoded = decodeMftPackage(encoded.bytes);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.deepEqual(decoded.project.variableFont, project.variableFont);
    const bold = decoded.project.variableFont!.masters.find((m) => m.id === DEFAULT_MASTER_IDS.bold)!;
    assert.equal(bold.glyphLayers[behGlyph.id].liveSpines?.[0].startCap, 'tarwis');
    assert.equal(bold.kerningDeltas?.['reh|alef'], -28);
  }

  const unified = parseAnyProjectFile(encoded.bytes);
  assert.equal(unified.ok, true);
  if (unified.ok) {
    assert.equal(unified.sourceFormat, 'mft');
    assert.deepEqual(unified.project.variableFont, project.variableFont);
  }

  // 3. Checksum integrity: tampering with variableFont inside .mft project.json fails checksum
  const unzipped = unzipSync(encoded.bytes);
  const tamperedCore = JSON.parse(strFromU8(unzipped['project.json']));
  tamperedCore.variableFont.previewCoordinates.wght = 900;
  unzipped['project.json'] = strToU8(JSON.stringify(tamperedCore, null, 2));
  const tamperedBytes = zipSync(unzipped, { level: 6 });
  const tamperedResult = decodeMftPackage(tamperedBytes);
  assert.equal(tamperedResult.ok, false);
  if (!tamperedResult.ok) {
    assert.match(tamperedResult.error, /checksum/i);
  }

  // 4. Snapshot round-trip
  const snap = createProjectSnapshotRecord(project, 'Before weight polish', 'manual');
  const validatedSnap = validateStoredSnapshot(JSON.parse(JSON.stringify(snap)));
  assert.ok(validatedSnap);
  const restored = buildRestoreProjectFromSnapshot(validatedSnap);
  assert.deepEqual(restored.variableFont, project.variableFont);

  // 5. duplicateFontProject deep-clones variableFont independently
  const cloned = duplicateFontProject(project);
  assert.deepEqual(cloned.variableFont, project.variableFont);
  cloned.variableFont!.previewCoordinates.wght = 350;
  assert.equal(project.variableFont!.previewCoordinates.wght, 650);
});
