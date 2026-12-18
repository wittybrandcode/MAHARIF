import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGlyphLookupMap, glyphHasResolvedArtwork } from '../componentResolver';
import { createSampleDemoFontProject } from '../starterSampleProject';
import type { LiveSpineStroke, SpineCapStyle, SpineWidthMode } from '../types';
import {
  buildLiveSpineContours,
  expandLiveSpineMastersLocked,
} from '../vector/liveSpineEngine';
import { checkGlyphMasterCompatibility } from './masterCompatibility';
import {
  generateVariableMastersFromSpines,
  resolveMasterGlyphOutline,
  scaleLiveSpineForMaster,
} from './spineMasterGenerator';
import { convertMasterContoursSynchronized } from './synchronizedQuadConverter';
import { getDefaultMaster } from './variableDesignSpace';
import { VariableFontConfigSchema } from '../schemas';
import {
  interpolateTtfContoursAtLocation,
  resolveGlyphMasterVariations,
} from './variationMath';

function makeTestSpine(options: {
  id: string;
  startCap: SpineCapStyle;
  endCap: SpineCapStyle;
  widthMode: SpineWidthMode;
  closed?: boolean;
  tipWidth?: number;
  cornerSoftness?: number;
}): LiveSpineStroke {
  const closed = options.closed ?? false;
  if (closed) {
    return {
      id: options.id,
      nodes: [
        {
          id: 'n0',
          x: 220,
          y: 340,
          handleIn: { x: 140, y: 340 },
          handleOut: { x: 300, y: 340 },
          nodeType: 'smooth',
        },
        {
          id: 'n1',
          x: 360,
          y: 220,
          handleIn: { x: 360, y: 290 },
          handleOut: { x: 360, y: 150 },
          nodeType: 'smooth',
        },
        {
          id: 'n2',
          x: 220,
          y: 100,
          handleIn: { x: 300, y: 100 },
          handleOut: { x: 140, y: 100 },
          nodeType: 'smooth',
        },
        {
          id: 'n3',
          x: 90,
          y: 220,
          handleIn: { x: 90, y: 150 },
          handleOut: { x: 90, y: 290 },
          nodeType: 'smooth',
        },
      ],
      closed: true,
      name: options.id,
      mode: options.widthMode,
      baseWidth: 46,
      baseAngleDeg: 36,
      baseContrast: 0.34,
      widthStops: [
        { id: 'ws0', position: 0, widthLeft: 23, widthRight: 23, angleDeg: 36, contrast: 0.34 },
        { id: 'ws1', position: 0.5, widthLeft: 28, widthRight: 24, angleDeg: 36, contrast: 0.34 },
        { id: 'ws2', position: 1, widthLeft: 23, widthRight: 23, angleDeg: 36, contrast: 0.34 },
      ],
      startCap: options.startCap,
      endCap: options.endCap,
      startCapConfig: {
        tipWidth: options.tipWidth ?? 0.12,
        cornerSoftness: options.cornerSoftness ?? 0,
      },
      endCapConfig: {
        tipWidth: options.tipWidth ?? 0.12,
        cornerSoftness: options.cornerSoftness ?? 0,
      },
      fitTolerance: 1.2,
      visible: true,
      locked: false,
      exportable: true,
    };
  }

  return {
    id: options.id,
    nodes: [
      {
        id: 'n0',
        x: 500,
        y: 260,
        handleIn: null,
        handleOut: { x: 460, y: 160 },
        nodeType: 'corner',
      },
      {
        id: 'n1',
        x: 310,
        y: 80,
        handleIn: { x: 400, y: 80 },
        handleOut: { x: 220, y: 80 },
        nodeType: 'smooth',
      },
      {
        id: 'n2',
        x: 110,
        y: 190,
        handleIn: { x: 145, y: 110 },
        handleOut: null,
        nodeType: 'corner',
      },
    ],
    closed: false,
    name: options.id,
    mode: options.widthMode,
    baseWidth: 52,
    baseAngleDeg: 38,
    baseContrast: 0.32,
    widthStops: [
      { id: 'ws0', position: 0, widthLeft: 24, widthRight: 24, angleDeg: 38, contrast: 0.32 },
      { id: 'ws1', position: 0.5, widthLeft: 32, widthRight: 28, angleDeg: 38, contrast: 0.32 },
      { id: 'ws2', position: 1, widthLeft: 22, widthRight: 22, angleDeg: 38, contrast: 0.32 },
    ],
    startCap: options.startCap,
    endCap: options.endCap,
    startCapConfig: {
      tipWidth: options.tipWidth ?? 0.14,
      cornerSoftness: options.cornerSoftness ?? 0,
    },
    endCapConfig: {
      tipWidth: options.tipWidth ?? 0.14,
      cornerSoftness: options.cornerSoftness ?? 0,
    },
    fitTolerance: 1.2,
    visible: true,
    locked: false,
    exportable: true,
  };
}

test('V2.1 — Topology Lock guarantees 100% identical contour & segment counts across all 6 cap styles, open/closed spines, width 0.4x..2.2x, and contrast 0.12..0.92', () => {
  const capStyles: SpineCapStyle[] = ['flat', 'round', 'chisel', 'taper', 'tarwis', 'teardrop'];
  const widthModes: SpineWidthMode[] = ['calligraphic', 'perpendicular'];
  const masterConfigs = [
    { id: 'm_040', mult: 0.4, contrast: 0.12 },
    { id: 'm_072', mult: 0.72, contrast: 0.25 },
    { id: 'm_100', mult: 1.0, contrast: 0.34 },
    { id: 'm_162', mult: 1.62, contrast: 0.55 },
    { id: 'm_220', mult: 2.2, contrast: 0.92 },
  ];

  const testCases: LiveSpineStroke[] = [];
  for (const cap of capStyles) {
    for (const mode of widthModes) {
      testCases.push(
        makeTestSpine({
          id: `open_${cap}_${mode}`,
          startCap: cap,
          endCap: cap,
          widthMode: mode,
          tipWidth: cap === 'taper' ? 0.08 : 0.15,
          cornerSoftness: cap === 'chisel' ? 0.15 : 0,
        }),
      );
    }
  }
  // Sharp needle taper (`tipWidth = 0`) + closed loop spines (outer & inner ring lock)
  testCases.push(
    makeTestSpine({
      id: 'open_taper_needle',
      startCap: 'taper',
      endCap: 'taper',
      widthMode: 'calligraphic',
      tipWidth: 0,
    }),
    makeTestSpine({
      id: 'closed_calligraphic',
      startCap: 'flat',
      endCap: 'flat',
      widthMode: 'calligraphic',
      closed: true,
    }),
    makeTestSpine({
      id: 'closed_perpendicular',
      startCap: 'round',
      endCap: 'round',
      widthMode: 'perpendicular',
      closed: true,
    }),
  );

  for (const baseSpine of testCases) {
    const variants: Record<string, LiveSpineStroke> = {};
    for (const cfg of masterConfigs) {
      variants[cfg.id] = scaleLiveSpineForMaster(baseSpine, cfg.mult, cfg.contrast);
    }

    const expanded = expandLiveSpineMastersLocked(variants, 'm_100');
    const compat = checkGlyphMasterCompatibility(
      masterConfigs.map((cfg) => ({
        masterId: cfg.id,
        normalizedPathData: expanded.pathStringsByMaster[cfg.id] ?? [],
      })),
      'm_100',
    );

    assert.equal(
      compat.compatible,
      true,
      `Expected topology-locked compatibility for "${baseSpine.id}", got issues: ${compat.issues
        .map((i) => i.message)
        .join('; ')}`,
    );

    const expectedContours = baseSpine.closed ? 2 : 1;
    assert.equal(
      compat.alignedContoursByMaster['m_100'].length,
      expectedContours,
      `Expected ${expectedContours} contour(s) for "${baseSpine.id}"`,
    );

    // Single-spine topologyLock mode should also produce valid non-empty closed contours
    const singleContours = buildLiveSpineContours(variants['m_220'], 0, { topologyLock: true });
    assert.equal(singleContours.length, expectedContours);
  }
});

test('V2.2 — Full starter font (61+ real Arabic live-spine glyphs) generates 4 masters with 100% topological compatibility and <=1u delta recovery across every glyph', () => {
  const starter = createSampleDemoFontProject();
  const result = generateVariableMastersFromSpines(starter);

  assert.equal(result.summary.masterCount, 4);
  assert.ok(
    result.summary.totalOutlinedGlyphs >= 55,
    `Expected >= 55 outlined starter glyphs, got ${result.summary.totalOutlinedGlyphs}`,
  );
  assert.equal(
    result.summary.incompatibleGlyphIds.length,
    0,
    `Incompatible starter glyphs found: ${result.summary.incompatibleGlyphIds.join(', ')}`,
  );
  assert.equal(
    result.summary.compatibleGlyphCount,
    result.summary.totalOutlinedGlyphs,
    'Every single outlined starter glyph must be 100% topologically compatible across all 4 masters',
  );

  // Full Zod schema validation of generated VariableFontConfig
  const schemaCheck = VariableFontConfigSchema.safeParse(result.variableFont);
  assert.equal(
    schemaCheck.success,
    true,
    schemaCheck.success ? '' : `Schema error: ${schemaCheck.error.message}`,
  );

  const glyphsById = buildGlyphLookupMap(result.project.glyphs);
  const { axes, masters } = result.variableFont;
  let verifiedGlyphs = 0;

  for (const glyph of result.project.glyphs) {
    if (!glyphHasResolvedArtwork(glyph, glyphsById) || glyph.productionName === 'space') {
      continue;
    }

    const masterInputs = masters.map((m) => {
      const resolved = resolveMasterGlyphOutline(result.project, m, glyph, glyphsById);
      return {
        masterId: m.id,
        normalizedPathData: resolved.normalizedPathData,
        location: m.location,
        isDefault: m.isDefault,
        advanceWidth: resolved.advanceWidth,
        leftSideBearing: resolved.leftSideBearing,
      };
    });

    const variations = resolveGlyphMasterVariations(axes, masterInputs);
    assert.equal(
      variations.fallbackToStatic,
      false,
      `Glyph "${glyph.productionName}" unexpectedly fell back to static: ${variations.fallbackReason}`,
    );
    assert.ok(variations.compatibilityReport?.compatible);

    // Confirm exact master point recovery (<= 1u) at all 4 master locations (300, 400, 700, 900)
    const synced = convertMasterContoursSynchronized(
      variations.compatibilityReport!.alignedContoursByMaster,
    );
    for (const m of masters) {
      const expectedContours = synced.contoursByMaster[m.id];
      const interpContours = interpolateTtfContoursAtLocation(
        variations.defaultContours,
        variations.deltaXByRegion,
        variations.deltaYByRegion,
        variations.regions,
        axes,
        m.location,
        true,
      );
      assert.equal(interpContours.length, expectedContours.length);
      for (let ci = 0; ci < expectedContours.length; ci += 1) {
        assert.equal(interpContours[ci].length, expectedContours[ci].length);
        for (let pi = 0; pi < expectedContours[ci].length; pi += 1) {
          const exp = expectedContours[ci][pi];
          const got = interpContours[ci][pi];
          assert.ok(
            Math.abs(got.x - exp.x) <= 1 && Math.abs(got.y - exp.y) <= 1,
            `Glyph "${glyph.productionName}" master "${m.id}" pt[${ci}][${pi}] drift > 1u: got (${got.x},${got.y}) vs (${exp.x},${exp.y})`,
          );
        }
      }
    }

    verifiedGlyphs += 1;
  }

  assert.equal(verifiedGlyphs, result.summary.totalOutlinedGlyphs);
});

test('V2.2 — Preserves manual_override masters by default and overwrites only when forceOverwriteManual is true', () => {
  const starter = createSampleDemoFontProject();
  const initial = generateVariableMastersFromSpines(starter);

  const boldMaster = initial.variableFont.masters.find((m) => m.id === 'master_wght_700');
  assert.ok(boldMaster, 'Expected master_wght_700');
  const sampleGlyph = initial.project.glyphs.find(
    (g) => g.asset?.liveSpines && g.asset.liveSpines.length > 0,
  );
  assert.ok(sampleGlyph, 'Expected at least one live-spine glyph');

  // Switch Bold master to manual_override and plant a distinct custom advanceWidth
  boldMaster.sourceMode = 'manual_override';
  const customAdv = 1234;
  boldMaster.glyphLayers[sampleGlyph.id] = {
    ...boldMaster.glyphLayers[sampleGlyph.id],
    advanceWidth: customAdv,
  };

  // Re-run without forceOverwriteManual: Bold master must remain untouched
  const preserved = generateVariableMastersFromSpines(initial.project);
  const boldAfterPreserve = preserved.variableFont.masters.find((m) => m.id === 'master_wght_700');
  assert.equal(boldAfterPreserve?.sourceMode, 'manual_override');
  assert.equal(boldAfterPreserve?.glyphLayers[sampleGlyph.id]?.advanceWidth, customAdv);

  // Re-run with forceOverwriteManual: true: Bold master must regenerate cleanly
  const overwritten = generateVariableMastersFromSpines(initial.project, {
    forceOverwriteManual: true,
  });
  const boldAfterForce = overwritten.variableFont.masters.find((m) => m.id === 'master_wght_700');
  assert.notEqual(boldAfterForce?.glyphLayers[sampleGlyph.id]?.advanceWidth, customAdv);
});

test('V2.3 — Protects Arabic cursive joining seams (init/fina/medi/tatweel), keeps mark 0-advance, and shifts top/bottom anchors across Light -> Black', () => {
  const starter = createSampleDemoFontProject();
  const result = generateVariableMastersFromSpines(starter);
  const glyphsById = buildGlyphLookupMap(result.project.glyphs);

  const lightMaster = result.variableFont.masters.find((m) => m.id === 'master_wght_300')!;
  const regularMaster = getDefaultMaster(result.variableFont)!;
  const blackMaster = result.variableFont.masters.find((m) => m.id === 'master_wght_900')!;
  assert.ok(lightMaster && regularMaster && blackMaster);

  let checkedInitial = 0;
  let checkedFinal = 0;
  let checkedMedial = 0;
  let checkedTatweel = 0;
  let checkedMarks = 0;
  let checkedTopAnchors = 0;
  let checkedBottomAnchors = 0;

  for (const glyph of result.project.glyphs) {
    if (!glyphHasResolvedArtwork(glyph, glyphsById) || glyph.productionName === 'space') {
      continue;
    }

    const reg = resolveMasterGlyphOutline(result.project, regularMaster, glyph, glyphsById);
    const blk = resolveMasterGlyphOutline(result.project, blackMaster, glyph, glyphsById);
    const lgt = resolveMasterGlyphOutline(result.project, lightMaster, glyph, glyphsById);
    if (!reg.bounds || !blk.bounds || !lgt.bounds) continue;

    // 1. Arabic diacritic marks MUST have 0 advanceWidth across ALL 4 masters
    if (glyph.form === 'mark') {
      checkedMarks += 1;
      for (const m of result.variableFont.masters) {
        const res = resolveMasterGlyphOutline(result.project, m, glyph, glyphsById);
        assert.equal(
          res.advanceWidth,
          0,
          `Mark "${glyph.productionName}" must keep 0 advanceWidth in master "${m.id}", got ${res.advanceWidth}`,
        );
      }
      continue;
    }

    // 2. Initial forms: left seam (minX) pinned with <= 1u drift
    if (glyph.form === 'initial') {
      checkedInitial += 1;
      assert.ok(
        Math.abs(blk.bounds.minX - reg.bounds.minX) <= 1,
        `Initial "${glyph.productionName}" left seam drifted in Black 900: reg=${reg.bounds.minX}, black=${blk.bounds.minX}`,
      );
    }

    // 3. Final forms: right seam (advanceWidth - maxX) pinned with <= 1u drift
    if (glyph.form === 'final') {
      checkedFinal += 1;
      const regRsb = reg.advanceWidth - reg.bounds.maxX;
      const blkRsb = blk.advanceWidth - blk.bounds.maxX;
      assert.ok(
        Math.abs(blkRsb - regRsb) <= 1,
        `Final "${glyph.productionName}" right seam drifted in Black 900: regRSB=${regRsb}, blackRSB=${blkRsb}`,
      );
    }

    // 4. Medial forms & Tatweel: BOTH left and right seams pinned with <= 1u drift
    if (glyph.form === 'medial' || glyph.joiningType === 'join_causing') {
      if (glyph.joiningType === 'join_causing') {
        checkedTatweel += 1;
      } else {
        checkedMedial += 1;
      }
      const regRsb = reg.advanceWidth - reg.bounds.maxX;
      const blkRsb = blk.advanceWidth - blk.bounds.maxX;
      assert.ok(
        Math.abs(blk.bounds.minX - reg.bounds.minX) <= 1,
        `Bilateral "${glyph.productionName}" left seam drifted in Black 900: reg=${reg.bounds.minX}, black=${blk.bounds.minX}`,
      );
      assert.ok(
        Math.abs(blkRsb - regRsb) <= 1,
        `Bilateral "${glyph.productionName}" right seam drifted in Black 900: regRSB=${regRsb}, blackRSB=${blkRsb}`,
      );
    }

    // 5. Arabic anchors shift outward in Black 900 and inward/equal in Light 300
    for (const regAnc of reg.anchors) {
      const blkAnc = blk.anchors.find((a) => a.id === regAnc.id);
      const lgtAnc = lgt.anchors.find((a) => a.id === regAnc.id);
      assert.ok(blkAnc && lgtAnc);
      if (regAnc.anchorClass === 'top' || regAnc.anchorClass === 'mark_top') {
        checkedTopAnchors += 1;
        assert.ok(
          blkAnc.y >= regAnc.y,
          `Top anchor on "${glyph.productionName}" moved down in Black 900: ${blkAnc.y} < ${regAnc.y}`,
        );
        assert.ok(
          lgtAnc.y <= regAnc.y,
          `Top anchor on "${glyph.productionName}" moved up in Light 300: ${lgtAnc.y} > ${regAnc.y}`,
        );
      } else if (regAnc.anchorClass === 'bottom' || regAnc.anchorClass === 'mark_bottom') {
        checkedBottomAnchors += 1;
        assert.ok(
          blkAnc.y <= regAnc.y,
          `Bottom anchor on "${glyph.productionName}" moved up in Black 900: ${blkAnc.y} > ${regAnc.y}`,
        );
        assert.ok(
          lgtAnc.y >= regAnc.y,
          `Bottom anchor on "${glyph.productionName}" moved down in Light 300: ${lgtAnc.y} < ${regAnc.y}`,
        );
      }
    }
  }

  assert.ok(checkedInitial >= 5, `Expected >= 5 initial glyphs checked, got ${checkedInitial}`);
  assert.ok(checkedFinal >= 5, `Expected >= 5 final glyphs checked, got ${checkedFinal}`);
  assert.ok(checkedMedial >= 5, `Expected >= 5 medial glyphs checked, got ${checkedMedial}`);
  assert.ok(checkedTatweel >= 1, `Expected >= 1 tatweel glyph checked, got ${checkedTatweel}`);
  assert.ok(checkedMarks >= 4, `Expected >= 4 mark glyphs checked, got ${checkedMarks}`);
  assert.ok(checkedTopAnchors >= 10, `Expected >= 10 top anchors checked, got ${checkedTopAnchors}`);
  assert.ok(
    checkedBottomAnchors >= 5,
    `Expected >= 5 bottom anchors checked, got ${checkedBottomAnchors}`,
  );
});

test('V2.3 — Composite twin glyphs & smart dots stay topologically compatible and maintain vertical clearance across all 4 masters', () => {
  const project = createSampleDemoFontProject();

  // Pick a real live-spine Arabic base glyph (beh) and a real live-spine mark/dot glyph (fatha)
  const baseGlyph = project.glyphs.find(
    (g) => g.productionName === 'beh' && g.asset?.liveSpines && g.asset.liveSpines.length > 0,
  );
  const dotSource = project.glyphs.find(
    (g) => g.productionName === 'fatha' && g.asset?.liveSpines && g.asset.liveSpines.length > 0,
  );
  assert.ok(baseGlyph && dotSource, 'Expected beh and fatha live-spine glyphs in starter project');

  // Create two composite twin glyphs: one with a smart dot ABOVE and one with a smart dot BELOW
  const twinAbove = {
    ...structuredClone(baseGlyph),
    id: 'glyph_comp_twin_above',
    productionName: 'teh.compTwin',
    asset: null,
    components: [
      {
        id: 'comp_base_beh',
        sourceGlyphId: baseGlyph.id,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 0,
        visible: true,
      },
      {
        id: 'comp_smartdot_above_1',
        sourceGlyphId: dotSource.id,
        offsetX: 0,
        offsetY: 160,
        scaleX: 0.65,
        scaleY: 0.65,
        rotationDeg: 0,
        order: 1,
        visible: true,
      },
    ],
  };

  const twinBelow = {
    ...structuredClone(baseGlyph),
    id: 'glyph_comp_twin_below',
    productionName: 'beh.compTwinBelow',
    asset: null,
    components: [
      {
        id: 'comp_base_beh_2',
        sourceGlyphId: baseGlyph.id,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        order: 0,
        visible: true,
      },
      {
        id: 'comp_smartdot_below_1',
        sourceGlyphId: dotSource.id,
        offsetX: 0,
        offsetY: -520,
        scaleX: 0.65,
        scaleY: 0.65,
        rotationDeg: 0,
        order: 1,
        visible: true,
      },
    ],
  };

  project.glyphs.push(twinAbove, twinBelow);
  const result = generateVariableMastersFromSpines(project);
  assert.equal(result.summary.incompatibleGlyphIds.length, 0);
  assert.ok(result.summary.compositeGlyphCount >= 2);

  const glyphsById = buildGlyphLookupMap(result.project.glyphs);
  const regMaster = getDefaultMaster(result.variableFont)!;
  const blkMaster = result.variableFont.masters.find((m) => m.id === 'master_wght_900')!;

  for (const twin of [twinAbove, twinBelow]) {
    const masterInputs = result.variableFont.masters.map((m) => {
      const resolved = resolveMasterGlyphOutline(result.project, m, twin, glyphsById);
      return {
        masterId: m.id,
        normalizedPathData: resolved.normalizedPathData,
        location: m.location,
        isDefault: m.isDefault,
        advanceWidth: resolved.advanceWidth,
        leftSideBearing: resolved.leftSideBearing,
      };
    });

    const variations = resolveGlyphMasterVariations(result.variableFont.axes, masterInputs);
    assert.equal(
      variations.fallbackToStatic,
      false,
      `Composite twin "${twin.productionName}" fell back to static: ${variations.fallbackReason}`,
    );
    assert.ok(
      variations.deltaXByRegion.some((arr) => arr.some((d) => d !== 0)),
      `Composite twin "${twin.productionName}" should have non-zero variation deltas`,
    );
  }

  // Verify vertical clearance shifts: upper smart dot moves UP in Black 900; lower moves DOWN
  const regAbove = resolveMasterGlyphOutline(result.project, regMaster, twinAbove, glyphsById);
  const blkAbove = resolveMasterGlyphOutline(result.project, blkMaster, twinAbove, glyphsById);
  assert.ok(
    blkAbove.bounds && regAbove.bounds && blkAbove.bounds.maxY > regAbove.bounds.maxY,
    `Expected smart-dot above to rise in Black 900: black=${blkAbove.bounds?.maxY}, reg=${regAbove.bounds?.maxY}`,
  );

  const regBelow = resolveMasterGlyphOutline(result.project, regMaster, twinBelow, glyphsById);
  const blkBelow = resolveMasterGlyphOutline(result.project, blkMaster, twinBelow, glyphsById);
  assert.ok(
    blkBelow.bounds && regBelow.bounds && blkBelow.bounds.minY < regBelow.bounds.minY,
    `Expected smart-dot below to drop in Black 900: black=${blkBelow.bounds?.minY}, reg=${regBelow.bounds?.minY}`,
  );
});
