import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { computeErrorBoundaryRecoveryPlan } from '../components/ErrorBoundary';
import {
  IndexedDbProjectRepository,
  QUOTA_EXCEEDED_USER_MESSAGE,
  resetIndexedDbConnectionCache,
} from '../persistence/projectRepository';
import {
  canPersistOrMutateProject,
  resolveFallbackActiveProjectAfterDelete,
} from '../state/storeStateDecisions';
import { runBatchAutoFixOnProject } from './batchAutoFix';
import { decodeMftPackage, encodeMftPackage } from './mftPackage';
import { createStarterProject, duplicateFontProject } from './projectFactory';
import {
  buildRestoreProjectFromSnapshot,
  createProjectSnapshotRecord,
  validateStoredSnapshot,
} from './projectSnapshots';
import {
  parseProjectArchive,
  serializeProjectArchive,
  validateStoredProject,
} from './serialization';
import { createSampleDemoFontProject } from './starterSampleProject';
import type { FontProject, GlyphAsset } from './types';
import { evaluateProjectReadiness } from './validation/readinessEngine';
import { applyTargetedValidationFix } from './validation/targetedFixes';

function makeStaticAsset(pathData: string, overrides?: Partial<GlyphAsset>): GlyphAsset {
  return {
    id: `asset_${Math.random().toString(36).slice(2, 8)}`,
    originalFilename: 'test.svg',
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: [pathData],
    fillRule: 'nonzero',
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX: 100, minY: 0, maxX: 400, maxY: 600, width: 300, height: 600 },
    warnings: [],
    ...overrides,
  };
}

// ============================================================================
// 6.1 — Validation ↔ Auto-Fix Alignment
// ============================================================================

test('6.1: Batch Auto-Fix clears every auto-fixable outline, metric, anchor, kerning & OT issue', () => {
  const project = createSampleDemoFontProject();
  project.coverage.ligatures = true;
  project.coverage.diacritics = true;
  project.shapingConfig.enableMandatoryLamAlef = true;
  project.shapingConfig.enableMarkToMark = true;

  // 1. Even-odd fillRule + stale FONT_BINARY_IMPORT_WARNING on alef
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  alef.asset = makeStaticAsset(
    'M 100 0 L 100 600 L 300 600 L 300 0 Z M 150 150 L 250 150 L 250 450 L 150 450 Z',
    {
      fillRule: 'evenodd',
      warnings: ['Imported glyph uses fill-rule="evenodd"'],
    },
  );
  alef.validationIssues = [
    {
      id: 'stale_import_warn',
      code: 'FONT_BINARY_IMPORT_WARNING',
      severity: 'warning',
      category: 'outline',
      message: 'Imported glyph uses fill-rule="evenodd"',
      remediation: 'Convert fill rule to nonzero.',
      glyphId: alef.id,
      productionName: alef.productionName,
    },
  ];

  // 2. Inverted CW outer winding + open contour + fractional coords + missing cubic extrema + stray micro-contour on beh
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  beh.asset = makeStaticAsset(
    'M 100.37 0.25 L 400.61 0.25 L 400.61 300.75 C 320 440 180 440 100.37 300.75 Z ' +
      'M 150 50 L 220 120 L 280 50 ' +
      'M 500 500 L 502 500 L 502 502 L 500 502 Z',
  );
  beh.anchors = [];

  // 3. Space with invalid 0 advanceWidth
  const space = project.glyphs.find((g) => g.productionName === 'space')!;
  space.metrics.advanceWidth = 0;

  // 4. Diacritic fatha with non-zero advance width & missing mark anchor
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha')!;
  fatha.metrics.advanceWidth = 140;
  fatha.anchors = [];

  // 5. Shadda with mark_top ONLY (missing mkmk 'top' anchor!)
  const shadda = project.glyphs.find((g) => g.productionName === 'shadda')!;
  if (!shadda.asset) {
    shadda.asset = makeStaticAsset('M 40 700 L 40 780 L 160 780 L 160 700 Z', {
      boundsInFontUnits: { minX: 40, minY: 700, maxX: 160, maxY: 780, width: 120, height: 80 },
    });
  }
  shadda.anchors = [
    { id: 'a_shadda_mark', name: 'mark_top', anchorClass: 'mark_top', x: 0, y: 760 },
  ];

  // 6. Tatweel shifted off baseline (+280u)
  const tatweel = project.glyphs.find((g) => g.productionName === 'tatweel')!;
  tatweel.asset = makeStaticAsset('M 0 280 L 0 360 L 400 360 L 400 280 Z', {
    boundsInFontUnits: { minX: 0, minY: 280, maxX: 400, maxY: 360, width: 400, height: 80 },
  });

  // 7. Broken lsbLink & rsbLink referencing nonexistent glyphs
  const dal = project.glyphs.find((g) => g.productionName === 'dal')!;
  dal.metrics.lsbLink = { sourceGlyphId: 'nonexistent_glyph_lsb', offset: 10 };
  dal.metrics.rsbLink = { sourceGlyphId: 'nonexistent_glyph_rsb', offset: -5 };

  // 8. Orphan kerning pair + broken custom ligature & contextual rule
  project.kerningPairs.push({
    id: 'kp_orphan',
    rightGlyph: 'alef',
    leftGlyph: 'ghost_glyph_404',
    value: -40,
  });
  project.shapingConfig.customLigatures = [
    ...(project.shapingConfig.customLigatures ?? []),
    {
      id: 'lig_broken',
      featureTag: 'liga',
      components: ['alef', 'ghost_glyph_404'],
      replacementGlyphName: 'also_missing_glyph',
      enabled: true,
      label: 'Broken Lig',
    },
  ];
  project.shapingConfig.contextualRules = [
    ...(project.shapingConfig.contextualRules ?? []),
    {
      id: 'ctx_broken',
      featureTag: 'calt',
      backtrack: ['ghost_back'],
      targetGlyphName: 'alef',
      lookahead: [],
      replacementGlyphName: 'ghost_repl',
      enabled: true,
      label: 'Broken Calt',
    },
  ];

  // Verify Readiness flags all injected issues BEFORE auto-fix
  const before = evaluateProjectReadiness(project);
  const beforeCodes = new Set(before.activeIssues.map((i) => i.code));
  assert.ok(beforeCodes.has('EVENODD_FILL_RULE'), 'Expected EVENODD_FILL_RULE before fix');
  assert.ok(beforeCodes.has('OPEN_CONTOUR'), 'Expected OPEN_CONTOUR before fix');
  assert.ok(beforeCodes.has('DEGENERATE_MICRO_CONTOUR'), 'Expected DEGENERATE_MICRO_CONTOUR before fix');
  assert.ok(beforeCodes.has('FRACTIONAL_COORDINATES'), 'Expected FRACTIONAL_COORDINATES before fix');
  assert.ok(beforeCodes.has('SPACE_GLYPH_ZERO_ADVANCE'), 'Expected SPACE_GLYPH_ZERO_ADVANCE before fix');
  assert.ok(beforeCodes.has('MARK_NONZERO_ADVANCE'), 'Expected MARK_NONZERO_ADVANCE before fix');
  assert.ok(beforeCodes.has('SHADDA_MKMK_MISSING_ANCHORS'), 'Expected SHADDA_MKMK_MISSING_ANCHORS before fix');
  assert.ok(beforeCodes.has('KASHIDA_BASELINE_MISMATCH'), 'Expected KASHIDA_BASELINE_MISMATCH before fix');
  assert.ok(beforeCodes.has('METRIC_LINK_MISSING_SOURCE'), 'Expected METRIC_LINK_MISSING_SOURCE before fix');
  assert.ok(beforeCodes.has('ORPHAN_KERNING_PAIR'), 'Expected ORPHAN_KERNING_PAIR before fix');
  assert.ok(beforeCodes.has('OPENTYPE_RULE_MISSING_GLYPH'), 'Expected OPENTYPE_RULE_MISSING_GLYPH before fix');

  // Run Batch Auto-Fix
  const { nextProject, report } = runBatchAutoFixOnProject(project);
  assert.ok(report.fixedGlyphCount > 0, 'Expected Batch Auto-Fix to repair glyphs');
  assert.ok((report.microContoursRemovedCount ?? 0) >= 1, 'Expected micro-contour removal');
  assert.ok((report.brokenLinksClearedCount ?? 0) >= 1, 'Expected broken metric links cleared');
  assert.ok((report.orphanKerningRemovedCount ?? 0) >= 1, 'Expected orphan kerning pruned');
  assert.ok((report.brokenOtRulesRemovedCount ?? 0) >= 2, 'Expected broken OT rules pruned');

  // Re-evaluate Readiness AFTER Batch Auto-Fix — ZERO auto-fixable issues should remain!
  const after = evaluateProjectReadiness(nextProject);
  const remainingFixable = after.activeIssues.filter((i) => Boolean(i.fixAction));
  assert.equal(
    remainingFixable.length,
    0,
    `Expected 0 remaining auto-fixable issues after Batch Auto-Fix, got: ${remainingFixable
      .map((i) => `${i.code}(${i.productionName ?? 'project'})`)
      .join(', ')}`,
  );

  // Confirm Shadda now has BOTH mark_top and top (mkmk) anchors
  const fixedShadda = nextProject.glyphs.find((g) => g.productionName === 'shadda')!;
  assert.ok(fixedShadda.anchors.some((a) => a.anchorClass === 'mark_top'));
  assert.ok(fixedShadda.anchors.some((a) => a.anchorClass === 'top'));

  // Confirm stale FONT_BINARY_IMPORT_WARNING was cleared on alef
  const fixedAlef = nextProject.glyphs.find((g) => g.productionName === 'alef')!;
  assert.equal(fixedAlef.validationIssues.length, 0);
});

test('6.1: Targeted fix_evenodd preserves recomputed bounds and enable_ligatures_coverage clears mismatch', () => {
  const project = createSampleDemoFontProject();
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  alef.asset = makeStaticAsset(
    'M 120 20 L 120 520 L 320 520 L 320 20 Z M 170 120 L 270 120 L 270 420 L 170 420 Z',
    {
      fillRule: 'evenodd',
      boundsInFontUnits: { minX: 0, minY: 0, maxX: 10, maxY: 10, width: 10, height: 10 },
      warnings: ['Path uses evenodd fill rule'],
    },
  );

  const evenOddRes = applyTargetedValidationFix(project, 'fix_evenodd');
  assert.equal(evenOddRes.fixedCount, 1);
  const fixedAlef = evenOddRes.nextProject.glyphs.find((g) => g.productionName === 'alef')!;
  assert.equal(fixedAlef.asset?.fillRule, 'nonzero');
  assert.ok(
    (fixedAlef.asset?.boundsInFontUnits.maxX ?? 0) >= 310,
    'fix_evenodd must not overwrite newly recomputed boundsInFontUnits with stale bounds',
  );
  assert.equal(fixedAlef.asset?.warnings.length, 0);

  // Test enable_ligatures_coverage
  const ligProject = createSampleDemoFontProject();
  ligProject.coverage.ligatures = false;
  ligProject.shapingConfig.enableMandatoryLamAlef = true;
  const beforeLig = evaluateProjectReadiness(ligProject);
  assert.ok(beforeLig.activeIssues.some((i) => i.code === 'SHAPING_LIGATURES_COVERAGE_MISMATCH'));

  const afterLigFix = applyTargetedValidationFix(ligProject, 'enable_ligatures_coverage');
  assert.equal(afterLigFix.fixedCount, 1);
  assert.equal(afterLigFix.nextProject.coverage.ligatures, true);
  const afterLig = evaluateProjectReadiness(afterLigFix.nextProject);
  assert.ok(!afterLig.activeIssues.some((i) => i.code === 'SHAPING_LIGATURES_COVERAGE_MISMATCH'));
});

// ============================================================================
// 6.2 — .mft Archive & Schema Round-Trip Fidelity + Security
// ============================================================================

function buildMaximalRichProject(): FontProject {
  const project = createSampleDemoFontProject();

  // 1. Live Spines with tarwis & teardrop caps + parametric startCapConfig / endCapConfig
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  assert.ok(alef.asset?.liveSpines && alef.asset.liveSpines.length > 0);
  alef.asset.liveSpines[0].startCap = 'tarwis';
  alef.asset.liveSpines[0].endCap = 'teardrop';
  alef.asset.liveSpines[0].startCapConfig = {
    angleDeg: 38,
    angleMode: 'absolute',
    length: 1.45,
    tipWidth: 0.15,
    curve: -0.35,
    bias: 0.2,
    cornerSoftness: 0.12,
  };
  alef.asset.liveSpines[0].endCapConfig = {
    angleDeg: -12,
    angleMode: 'relative',
    length: 1.2,
    tipWidth: 0.22,
    curve: 0.45,
    bias: -0.15,
    cornerSoftness: 0.08,
  };

  // 2. Linked component with excludeSmartDots + lsbLink/rsbLink + contourMetadata + glyph pinnedRulers
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;
  teh.components = [
    {
      id: 'comp_beh_body',
      sourceGlyphId: beh.id,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      order: 0,
      locked: false,
      visible: true,
      excludeSmartDots: true,
    },
  ];
  teh.metrics.lsbLink = { sourceGlyphId: beh.id, offset: 15 };
  teh.metrics.rsbLink = { sourceGlyphId: beh.id, offset: -10 };
  if (beh.asset) {
    beh.asset.contourMetadata = [
      {
        id: 'cm_primary',
        name: 'Primary Bowl',
        visible: true,
        locked: true,
        exportable: true,
        groupId: 'grp_main',
        groupName: 'Main Body',
      },
    ];
  }
  beh.pinnedRulers = [
    {
      id: 'ruler_1',
      p1: { x: 50, y: 0 },
      p2: { x: 450, y: 600 },
      label: 'Stem Diagonal',
      visible: true,
    },
  ];

  // 3. Shaping customLigatures, contextualRules, stylisticSetLabels
  project.shapingConfig.customLigatures = [
    ...(project.shapingConfig.customLigatures ?? []),
    {
      id: 'lig_test_rich',
      featureTag: 'dlig',
      components: ['beh', 'alef'],
      replacementGlyphName: 'lam_alef',
      enabled: true,
      label: 'Rich Custom Lig',
    },
  ];
  project.shapingConfig.contextualRules = [
    ...(project.shapingConfig.contextualRules ?? []),
    {
      id: 'ctx_test_rich',
      featureTag: 'calt',
      backtrack: ['alef'],
      targetGlyphName: 'beh',
      lookahead: ['teh'],
      replacementGlyphName: 'beh.init',
      enabled: true,
      label: 'Rich Context Rule',
    },
  ];
  project.shapingConfig.stylisticSetLabels = { ss01: 'Swash Finals', ss02: 'Kufic Alef' };

  // 4. Pinned parts, kerning classes, validation config, export config, angled guide
  project.pinnedPartIds = [alef.id, beh.id];
  project.kerningClasses = [
    { id: 'kc_alef', name: 'AlefGroup', members: ['alef', 'alef.fina'] },
  ];
  project.validationConfig = {
    profile: 'strict',
    mutedKeys: ['METRICS_OVERLAPPING_BANDS::project'],
  };
  project.exportConfig = {
    removeOverlapsOnExport: false,
  };
  project.userGuides.push({
    id: 'guide_angled_1',
    orientation: 'angled',
    position: 200,
    originY: 0,
    angleDeg: 68,
    label: 'Qalam 68°',
    locked: false,
    visible: true,
    scope: 'project',
  });

  // 5. Merged Latin companion glyph (uses 'alternates' / 'punctuation' valid schema category with U+0041)
  project.glyphs.push({
    id: 'glyph_latin_A',
    productionName: 'A',
    category: 'alternates',
    baseChar: 'A',
    referenceDisplay: 'A',
    unicode: 'U+0041',
    baseUnicode: 'U+0041',
    arabicName: 'A لاتيني',
    transliteration: 'A',
    joiningType: 'non_joining',
    form: 'isolated',
    openTypeFeature: null,
    required: false,
    status: 'ready',
    asset: makeStaticAsset('M 60 0 L 330 700 L 600 0 L 500 0 L 330 480 L 160 0 Z'),
    components: [],
    metrics: {
      advanceWidth: 660,
      leftSideBearing: 60,
      rightSideBearing: 60,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio: true,
    },
    anchors: [],
    guides: [],
    validationIssues: [],
    notes: 'Merged Latin A',
    updatedAt: new Date().toISOString(),
  });

  return project;
}

test('6.2: .mft archive, .afstudio.json archive & StoredProject preserve 100% of modern FontProject fields', () => {
  const original = buildMaximalRichProject();

  // .mft binary round-trip
  const encoded = encodeMftPackage(original);
  const decoded = decodeMftPackage(encoded.bytes);
  assert.equal(decoded.ok, true, decoded.ok ? '' : decoded.error);
  if (!decoded.ok) return;

  const p = decoded.project;

  // Verify Live Spine tarwis/teardrop + startCapConfig/endCapConfig
  const decAlef = p.glyphs.find((g) => g.productionName === 'alef')!;
  const spine = decAlef.asset?.liveSpines?.[0];
  assert.ok(spine, 'Expected liveSpines on decoded alef');
  assert.equal(spine.startCap, 'tarwis');
  assert.equal(spine.endCap, 'teardrop');
  assert.deepEqual(spine.startCapConfig, {
    angleDeg: 38,
    angleMode: 'absolute',
    length: 1.45,
    tipWidth: 0.15,
    curve: -0.35,
    bias: 0.2,
    cornerSoftness: 0.12,
  });
  assert.deepEqual(spine.endCapConfig, {
    angleDeg: -12,
    angleMode: 'relative',
    length: 1.2,
    tipWidth: 0.22,
    curve: 0.45,
    bias: -0.15,
    cornerSoftness: 0.08,
  });

  // Verify excludeSmartDots, lsbLink/rsbLink, contourMetadata, glyph pinnedRulers
  const decTeh = p.glyphs.find((g) => g.productionName === 'teh')!;
  const origTeh = original.glyphs.find((g) => g.productionName === 'teh')!;
  assert.equal(decTeh.components?.[0]?.excludeSmartDots, true);
  assert.deepEqual(decTeh.metrics.lsbLink, origTeh.metrics.lsbLink);
  assert.deepEqual(decTeh.metrics.rsbLink, origTeh.metrics.rsbLink);

  const decBeh = p.glyphs.find((g) => g.productionName === 'beh')!;
  const origBeh = original.glyphs.find((g) => g.productionName === 'beh')!;
  assert.deepEqual(decBeh.asset?.contourMetadata, origBeh.asset?.contourMetadata);
  assert.deepEqual(decBeh.pinnedRulers, origBeh.pinnedRulers);

  // Verify OpenType shaping, pinned parts, kerning classes, validation/export configs, angled guide, Latin glyph
  assert.deepEqual(p.shapingConfig.customLigatures, original.shapingConfig.customLigatures);
  assert.deepEqual(p.shapingConfig.contextualRules, original.shapingConfig.contextualRules);
  assert.deepEqual(p.shapingConfig.stylisticSetLabels, { ss01: 'Swash Finals', ss02: 'Kufic Alef' });
  assert.deepEqual(p.pinnedPartIds, original.pinnedPartIds);
  assert.deepEqual(p.kerningClasses, original.kerningClasses);
  assert.deepEqual(p.validationConfig, original.validationConfig);
  assert.deepEqual(p.exportConfig, original.exportConfig);
  assert.ok(
    p.userGuides.some((g) => g.id === 'guide_angled_1' && g.orientation === 'angled' && g.angleDeg === 68),
  );
  assert.ok(p.glyphs.some((g) => g.productionName === 'A' && g.unicode === 'U+0041'));

  // .afstudio.json round-trip
  const jsonArchive = serializeProjectArchive(original);
  const parsedJson = parseProjectArchive(jsonArchive);
  assert.equal(parsedJson.ok, true);
  if (parsedJson.ok) {
    const jsonAlef = parsedJson.project.glyphs.find((g) => g.productionName === 'alef')!;
    assert.equal(jsonAlef.asset?.liveSpines?.[0]?.startCap, 'tarwis');
    assert.deepEqual(jsonAlef.asset?.liveSpines?.[0]?.endCapConfig, spine.endCapConfig);
    assert.deepEqual(parsedJson.project.pinnedPartIds, original.pinnedPartIds);
  }

  // validateStoredProject (IndexedDB load path)
  const stored = validateStoredProject(structuredClone(original));
  assert.ok(stored, 'validateStoredProject must accept tarwis/teardrop & modern fields');
  assert.equal(
    stored.glyphs.find((g) => g.productionName === 'alef')?.asset?.liveSpines?.[0]?.startCap,
    'tarwis',
  );
});

test('6.2: .mft decoder cleanly rejects corrupted, tampered, and traversal/prototype-polluting archives', () => {
  const original = createStarterProject();
  const encoded = encodeMftPackage(original);

  // 1. Random non-ZIP bytes
  const randomRes = decodeMftPackage(new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05]));
  assert.equal(randomRes.ok, false);

  // 2. Checksum mismatch
  const entries1 = unzipSync(encoded.bytes);
  const manifest1 = JSON.parse(strFromU8(entries1['manifest.json']));
  manifest1.checksum = '00000000';
  entries1['manifest.json'] = strToU8(JSON.stringify(manifest1));
  const checksumRes = decodeMftPackage(zipSync(entries1));
  assert.equal(checksumRes.ok, false);
  if (!checksumRes.ok) {
    assert.match(checksumRes.error, /checksum/i);
  }

  const fnv1a32Hex = (input: string): string => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  };

  const reSignManifest = (entries: Record<string, Uint8Array>) => {
    const manifest = JSON.parse(strFromU8(entries['manifest.json']));
    manifest.checksum = fnv1a32Hex(
      `${strFromU8(entries['project.json'])}\n${strFromU8(entries['guides.json'])}\n${strFromU8(entries['glyphs/_index.json'])}`,
    );
    entries['manifest.json'] = strToU8(JSON.stringify(manifest));
  };

  // 3. Path traversal in glyphs/_index.json (with valid checksum to specifically exercise path guard)
  const entries2 = unzipSync(encoded.bytes);
  const index2 = JSON.parse(strFromU8(entries2['glyphs/_index.json']));
  index2[0].file = '../manifest.json';
  entries2['glyphs/_index.json'] = strToU8(JSON.stringify(index2));
  reSignManifest(entries2);
  const traversalRes = decodeMftPackage(zipSync(entries2));
  assert.equal(traversalRes.ok, false);

  // 4. Prototype-polluting path segment (__proto__)
  const entries3 = unzipSync(encoded.bytes);
  const index3 = JSON.parse(strFromU8(entries3['glyphs/_index.json']));
  index3[0].file = 'glyphs/__proto__/evil.json';
  entries3['glyphs/_index.json'] = strToU8(JSON.stringify(index3));
  reSignManifest(entries3);
  const protoRes = decodeMftPackage(zipSync(entries3));
  assert.equal(protoRes.ok, false);

  // 5. Truncated glyph index (manifest.glyphCount !== index.length, with valid checksum)
  const entries4 = unzipSync(encoded.bytes);
  const index4 = JSON.parse(strFromU8(entries4['glyphs/_index.json']));
  index4.pop();
  entries4['glyphs/_index.json'] = strToU8(JSON.stringify(index4));
  reSignManifest(entries4);
  const countMismatchRes = decodeMftPackage(zipSync(entries4));
  assert.equal(countMismatchRes.ok, false);
});

// ============================================================================
// 6.3 — Storage, Snapshots, IndexedDB Quota & Tombstone Resilience
// ============================================================================

test('6.3: Snapshots count composite-only glyphs accurately and migrate legacy payloads on validate', () => {
  const project = buildMaximalRichProject();
  // Make teh composite-only (no direct asset, only linked component pointing to beh)
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;
  teh.asset = null;

  const directAssetCount = project.glyphs.filter(
    (g) => g.asset !== null && g.asset.normalizedPathData.length > 0,
  ).length;
  const snap = createProjectSnapshotRecord(project, 'Composite Test', 'manual');

  // Composite-only teh MUST be included in outlinedCount
  assert.ok(
    snap.outlinedCount > directAssetCount,
    `Expected outlinedCount (${snap.outlinedCount}) to exceed direct asset count (${directAssetCount}) because of composite glyph teh`,
  );

  // Restore preserves tarwis/teardrop & startCapConfig
  const restored = buildRestoreProjectFromSnapshot(snap);
  const restoredAlef = restored.glyphs.find((g) => g.productionName === 'alef')!;
  assert.equal(restoredAlef.asset?.liveSpines?.[0]?.startCap, 'tarwis');
  assert.equal(restoredAlef.asset?.liveSpines?.[0]?.endCap, 'teardrop');

  // Legacy snapshot missing modern optional fields migrates cleanly via validateStoredSnapshot
  const legacyRaw = structuredClone(snap) as unknown as Record<string, unknown>;
  const legacyProject = legacyRaw.project as Record<string, unknown>;
  delete legacyProject.kerningClasses;
  delete legacyProject.validationConfig;
  delete legacyProject.pinnedPartIds;
  delete legacyProject.exportConfig;

  const validated = validateStoredSnapshot(legacyRaw);
  assert.ok(validated !== null, 'Expected legacy snapshot to migrate and validate cleanly');
  assert.deepEqual(validated.project.pinnedPartIds, []);
  assert.deepEqual(validated.project.kerningClasses, []);
});

test('6.3: IndexedDbProjectRepository evicts snapshots and retries on QuotaExceededError', async () => {
  const originalIndexedDb = (globalThis as Record<string, unknown>).indexedDB;
  let putProjectCalls = 0;
  let clearSnapshotsCalls = 0;
  let failAllPuts = false;
  const storedProjects = new Map<string, FontProject>();

  const makeMockDb = () => ({
    objectStoreNames: {
      contains: () => true,
    },
    onversionchange: null as null | (() => void),
    onclose: null as null | (() => void),
    close: () => {},
    transaction: (storeName: string | string[]) => {
      const tx: {
        error: unknown;
        oncomplete: null | (() => void);
        onerror: null | (() => void);
        onabort: null | (() => void);
        objectStore: (name: string) => {
          put: (value: FontProject) => void;
          clear: () => void;
        };
      } = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: (name: string) => ({
          put: (value: FontProject) => {
            queueMicrotask(() => {
              if (name === 'projects') {
                putProjectCalls += 1;
                if (failAllPuts || putProjectCalls === 1) {
                  const err = new Error('QuotaExceededError');
                  err.name = 'QuotaExceededError';
                  tx.error = err;
                  tx.onerror?.();
                  return;
                }
                storedProjects.set(value.id, value);
              }
              tx.oncomplete?.();
            });
          },
          clear: () => {
            queueMicrotask(() => {
              if (name === 'maharif_snapshots') {
                clearSnapshotsCalls += 1;
              }
              tx.oncomplete?.();
            });
          },
        }),
      };
      void storeName;
      return tx;
    },
  });

  try {
    resetIndexedDbConnectionCache();
    (globalThis as Record<string, unknown>).indexedDB = {
      open: () => {
        const req: {
          result: ReturnType<typeof makeMockDb> | null;
          error: unknown;
          onupgradeneeded: null | (() => void);
          onsuccess: null | (() => void);
          onerror: null | (() => void);
          onblocked: null | (() => void);
        } = {
          result: null,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        queueMicrotask(() => {
          req.result = makeMockDb();
          req.onsuccess?.();
        });
        return req;
      },
    };

    const repo = new IndexedDbProjectRepository();
    const project = createStarterProject();

    // First attempt throws QuotaExceededError -> clears snapshots -> retry succeeds!
    await repo.saveProject(project);
    assert.equal(clearSnapshotsCalls, 1, 'Expected snapshot store eviction on first QuotaExceededError');
    assert.equal(putProjectCalls, 2, 'Expected retry after evicting snapshots');
    assert.ok(storedProjects.has(project.id), 'Expected project to be saved on retry');

    // When storage remains full even after clearing snapshots -> clear user-actionable QuotaExceededError message
    failAllPuts = true;
    await assert.rejects(
      () => repo.saveProject(project),
      (err: unknown) => err instanceof Error && err.message === QUOTA_EXCEEDED_USER_MESSAGE,
    );
  } finally {
    resetIndexedDbConnectionCache();
    (globalThis as Record<string, unknown>).indexedDB = originalIndexedDb;
  }
});

test('6.3: Tombstone Guard blocks resurrection of deleted projects and resolves fallback project', () => {
  const p1 = createStarterProject();
  const p2 = duplicateFontProject(p1, 'Beta Copy');
  const tombstones = new Set<string>([p1.id]);

  assert.equal(canPersistOrMutateProject(p1.id, tombstones), false);
  assert.equal(canPersistOrMutateProject(p2.id, tombstones), true);

  const fallback = resolveFallbackActiveProjectAfterDelete([p1, p2], p1.id, p1.id);
  assert.equal(fallback.remaining.length, 1);
  assert.equal(fallback.nextActiveProject?.id, p2.id);
});

// ============================================================================
// 6.4 — ErrorBoundary Crash-Loop Guard
// ============================================================================

test('6.4: ErrorBoundary recovery plan detects crash loops within window and resets after cooldown', () => {
  // First crash -> normal recovery offered
  const first = computeErrorBoundaryRecoveryPlan(0, null);
  assert.deepEqual(first, { nextCrashCount: 1, isCrashLoop: false });

  // Second crash 2 seconds later -> crash loop detected, promote Safe Reset
  const second = computeErrorBoundaryRecoveryPlan(first.nextCrashCount, 2_000);
  assert.deepEqual(second, { nextCrashCount: 2, isCrashLoop: true });

  // Crash after cooldown (> 8s) -> counter resets to 1, no crash loop
  const cooled = computeErrorBoundaryRecoveryPlan(second.nextCrashCount, 12_000);
  assert.deepEqual(cooled, { nextCrashCount: 1, isCrashLoop: false });
});
