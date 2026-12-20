import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { createSampleDemoFontProject } from '../starterSampleProject';
import { createDefaultWeightVariableConfig } from '../variable/variableDesignSpace';
import {
  artboardSvgPathToFontPath,
  computeBridgeArtboardSpec,
  computeBridgeWorkbookLayout,
  computeFontPathsBounds,
  computeGlyphGeometryFingerprint,
  computeSheetUtilizationPct,
  fontPathToArtboardSvgPath,
} from './bridgeMath';
import {
  countBridgeScopeGlyphs,
  getArabicFamilyGlyphIds,
  getAvailableArabicFamilyPresets,
  selectGlyphsForBridge,
} from './bridgeSelection';
import {
  analyzeBridgeImportBundle,
  applyBridgeSyncToProject,
} from './bridgeSyncImporter';
import { BRIDGE_SCHEMA_ID, type BridgeKitOptions } from './bridgeTypes';
import {
  extractSvgFromClipboardText,
  parseClipboardSvgForGlyph,
} from './clipboardSvgParser';
import { buildIllustratorBridgeKit } from './illustratorKitBuilder';
import { buildUniversalSvgSheet } from './svgSheetGenerator';
import { parseUniversalSvgSheet } from './svgSheetParser';

const DEFAULT_KIT_OPTIONS: BridgeKitOptions = {
  scope: 'roots_18',
  masterId: null,
  includeExistingOutlines: true,
  includeAnchorLayer: true,
  includeGuideLabels: true,
  gridColumns: 8,
  artboardGapPt: 140,
};

test('B0: 1:1 coordinate transform round-trips lines, quadratic, and cubic Beziers within <= 0.5u', () => {
  const project = createSampleDemoFontProject();
  const spec = computeBridgeArtboardSpec(project.metrics);
  const originalPath = 'M 100 0 L 180 0 C 210 120 220 460 190 680 Q 140 740 100 680 Z';

  const artboardPath = fontPathToArtboardSvgPath(originalPath, spec.baselineFromTop);
  assert.ok(artboardPath.includes(`M 100 ${spec.baselineFromTop}`), 'Baseline Y=0 maps to baselineFromTop');

  const restoredPath = artboardSvgPathToFontPath(artboardPath, spec.baselineFromTop);
  const origBounds = computeFontPathsBounds([originalPath]);
  const restoredBounds = computeFontPathsBounds([restoredPath]);

  assert.ok(origBounds && restoredBounds);
  assert.ok(Math.abs(origBounds.minX - restoredBounds.minX) <= 0.5);
  assert.ok(Math.abs(origBounds.maxX - restoredBounds.maxX) <= 0.5);
  assert.ok(Math.abs(origBounds.minY - restoredBounds.minY) <= 0.5);
  assert.ok(Math.abs(origBounds.maxY - restoredBounds.maxY) <= 0.5);

  const hashA = computeGlyphGeometryFingerprint([originalPath], 320, [{ name: 'top', x: 140, y: 780 }]);
  const hashB = computeGlyphGeometryFingerprint([restoredPath], 320, [{ name: 'top', x: 140, y: 780 }]);
  assert.equal(hashA, hashB, 'Identical round-tripped geometry yields identical fingerprint');
});

test('B0: Bridge scope selection accurately partitions 18 roots, drawn glyphs, and full inventory', () => {
  const project = createSampleDemoFontProject();
  const counts = countBridgeScopeGlyphs(project);
  const roots = selectGlyphsForBridge(project, { scope: 'roots_18' });
  const drawn = selectGlyphsForBridge(project, { scope: 'drawn_only' });
  const full = selectGlyphsForBridge(project, { scope: 'full_inventory' });

  assert.equal(roots.length, counts.roots_18);
  assert.equal(drawn.length, counts.drawn_only);
  assert.equal(full.length, counts.full_inventory);
  assert.ok(roots.length > 30 && roots.length < full.length);
  assert.ok(drawn.length > 0);
});

test('B1: Illustrator Bridge Kit ZIP contains valid ES3-only ExtendScripts and BridgeManifestV1', () => {
  const project = createSampleDemoFontProject();
  const built = buildIllustratorBridgeKit(project, DEFAULT_KIT_OPTIONS);

  assert.ok(built.zipBytes.byteLength > 1000);
  const unzipped = unzipSync(built.zipBytes);
  const filenames = Object.keys(unzipped);

  const createKey = filenames.find((f) => f.endsWith('01_Create_MAHARIF_Artboards.jsx'));
  const exportKey = filenames.find((f) => f.endsWith('02_Export_To_MAHARIF.jsx'));
  const manifestKey = filenames.find((f) => f.endsWith('maharif-bridge.v1.json'));
  const readmeKey = filenames.find((f) => f.endsWith('README_HOW_TO_USE.txt'));

  assert.ok(createKey && exportKey && manifestKey && readmeKey, 'All 4 kit files exist in ZIP');

  const createJsx = strFromU8(unzipped[createKey!]);
  const exportJsx = strFromU8(unzipped[exportKey!]);
  const manifestJson = JSON.parse(strFromU8(unzipped[manifestKey!]));

  assert.equal(manifestJson.schema, BRIDGE_SCHEMA_ID);
  assert.equal(manifestJson.unitsPerEm, project.metrics.unitsPerEm);
  assert.equal(manifestJson.glyphs.length, built.glyphs.length);

  // Strict ES3 safety check: NO const, NO let, NO arrow functions, NO backticks, NO native JSON.*
  for (const [label, src] of [
    ['createJsx', createJsx],
    ['exportJsx', exportJsx],
  ] as const) {
    assert.ok(src.startsWith('#target illustrator'), `${label} declares #target illustrator`);
    assert.equal(/\bconst\s+/.test(src), false, `${label} must not use ES6 const`);
    assert.equal(/\blet\s+/.test(src), false, `${label} must not use ES6 let`);
    assert.equal(/=>/.test(src), false, `${label} must not use ES6 arrow functions`);
    assert.equal(/`/.test(src), false, `${label} must not use ES6 template literals`);
    assert.equal(/\bJSON\.(parse|stringify)\b/.test(src), false, `${label} must not rely on ES5 JSON global`);
  }

  // Round-trip outlines injected into _GLYPHS payload
  assert.ok(createJsx.includes('"subpaths":[{'), 'Existing outlines serialized for Round-Trip editing');
  assert.ok(createJsx.includes('maxPerDoc":1000'), 'Includes CC+ 1000-artboard single-document limit (with CS6 fallback)');
  assert.ok(createJsx.includes('packWorkbookDocuments'), 'Uses variable-width RTL workbook packing');
  assert.ok(createJsx.includes('drawLegendSwatch'), 'Includes visual colored legend swatches in studio header');
  assert.ok(createJsx.includes('snapLayer.visible = false'), 'Starts _MAHARIF_SNAP hidden for a clean sheet on open');
});

test('B2: Universal Scriptless SVG Sheet round-trips outlines and anchors with <= 0.5u precision', () => {
  const project = createSampleDemoFontProject();
  const sheet = buildUniversalSvgSheet(project, {
    ...DEFAULT_KIT_OPTIONS,
    scope: 'drawn_only',
  });

  assert.ok(sheet.svgText.includes(`data-maharif-bridge="${BRIDGE_SCHEMA_ID}"`));
  assert.ok(sheet.svgText.includes('<g id="_GLYPHS">'));
  assert.ok(sheet.svgText.includes('id="guide-zone-card-'), 'Includes high-contrast Drafting Card backdrops');
  assert.ok(sheet.svgText.includes('id="guide-zone-hdr-'), 'Includes dark Drafting Card header strips');

  const parsed = parseUniversalSvgSheet(sheet.svgText, project, sheet.filename);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.isUniversalSheet, true);
  assert.ok(parsed.glyphs.length >= 10, 'Parses drawn glyphs from sheet');

  const alefSlot = project.glyphs.find((g) => g.productionName === 'alef');
  const parsedAlef = parsed.glyphs.find((g) => g.productionName === 'alef');
  assert.ok(alefSlot?.asset && parsedAlef);

  const origBounds = computeFontPathsBounds(alefSlot.asset.normalizedPathData);
  const parsedBounds = parsedAlef.boundsInFontUnits;
  assert.ok(origBounds && parsedBounds);
  assert.ok(Math.abs(origBounds.minX - parsedBounds.minX) <= 0.5);
  assert.ok(Math.abs(origBounds.maxX - parsedBounds.maxX) <= 0.5);
  assert.ok(Math.abs(origBounds.minY - parsedBounds.minY) <= 0.5);
  assert.ok(Math.abs(origBounds.maxY - parsedBounds.maxY) <= 0.5);
});

test('B3: Non-destructive Bridge Sync detects New/Modified/Unchanged, preserves kerning, and syncs Variable Masters', () => {
  const project = createSampleDemoFontProject();
  const vfConfig = createDefaultWeightVariableConfig(project.metrics);
  project.variableFont = {
    ...vfConfig,
    enabled: true,
    activeMasterId: vfConfig.masters[0]?.id ?? null,
  };
  const boldMaster = vfConfig.masters.find((m) => !m.isDefault);
  assert.ok(boldMaster, 'Has a non-default Variable Master');

  const initialKerningCount = project.kerningPairs.length;
  const spec = computeBridgeArtboardSpec(project.metrics);

  // Build a simulated Illustrator export ZIP with 1 modified glyph (alef) and 1 newly drawn empty glyph (jeem)
  const alefSlot = project.glyphs.find((g) => g.productionName === 'alef')!;
  const emptySlot = project.glyphs.find((g) => !g.asset && (!g.components || g.components.length === 0))!;
  assert.ok(emptySlot, 'Found an empty glyph slot');

  const modifiedAlefFontPath = 'M 90 0 L 210 0 L 210 780 L 90 780 Z';
  const newEmptyFontPath = 'M 60 0 L 420 0 L 420 340 L 60 340 Z';

  const alefSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 ${spec.height}"><path d="${fontPathToArtboardSvgPath(modifiedAlefFontPath, spec.baselineFromTop)}" /></svg>`;
  const emptySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 ${spec.height}"><path d="${fontPathToArtboardSvgPath(newEmptyFontPath, spec.baselineFromTop)}" /></svg>`;

  const manifest = {
    schema: BRIDGE_SCHEMA_ID,
    generatedAt: new Date().toISOString(),
    projectId: project.id,
    projectName: project.metadata.familyName,
    styleName: project.metadata.styleName,
    masterId: null,
    masterLabel: 'Regular (Default)',
    unitsPerEm: project.metrics.unitsPerEm,
    scope: 'custom',
    artboard: spec,
    glyphs: [
      {
        glyphId: alefSlot.id,
        productionName: alefSlot.productionName,
        artboardIndex: 0,
        advanceWidth: 300,
        svgFile: 'glyphs/alef.svg',
        anchors: [{ name: 'top', anchorClass: 'top', x: 150, y: 810 }],
      },
      {
        glyphId: emptySlot.id,
        productionName: emptySlot.productionName,
        artboardIndex: 1,
        advanceWidth: 500,
        svgFile: `glyphs/${emptySlot.productionName}.svg`,
        anchors: [],
      },
    ],
  };

  const zipBytes = zipSync({
    'MAHARIF_Sync_Export/maharif-bridge.v1.json': strToU8(JSON.stringify(manifest)),
    'MAHARIF_Sync_Export/glyphs/alef.svg': strToU8(alefSvg),
    [`MAHARIF_Sync_Export/glyphs/${emptySlot.productionName}.svg`]: strToU8(emptySvg),
  });

  const analysis = analyzeBridgeImportBundle(project, [
    { name: 'MAHARIF_Sync_Export.zip', bytes: zipBytes },
  ]);

  assert.equal(analysis.ok, true);
  assert.equal(analysis.sourceKind, 'zip_kit');
  assert.equal(analysis.counts.total, 2);
  assert.equal(analysis.counts.modifiedCount, 1);
  assert.equal(analysis.counts.newCount, 1);

  // 1) Apply to default master
  const appliedDefault = applyBridgeSyncToProject(project, analysis, {
    selectedGlyphIds: [alefSlot.id, emptySlot.id],
    targetMasterId: null,
    updateAdvanceWidth: true,
    importAnchors: true,
    runAutoFix: false,
    generateArabicSiblings: false,
  });

  assert.equal(appliedDefault.summary.appliedCount, 2);
  assert.equal(appliedDefault.summary.anchorsImportedCount, 1);
  assert.equal(appliedDefault.nextProject.kerningPairs.length, initialKerningCount, 'Kerning pairs untouched');

  const syncedAlef = appliedDefault.nextProject.glyphs.find((g) => g.id === alefSlot.id)!;
  assert.equal(syncedAlef.metrics.advanceWidth, 300);
  assert.equal(syncedAlef.anchors[0]?.name, 'top');
  assert.equal(syncedAlef.anchors[0]?.y, 810);

  const syncedEmpty = appliedDefault.nextProject.glyphs.find((g) => g.id === emptySlot.id)!;
  assert.ok(syncedEmpty.asset && syncedEmpty.asset.normalizedPathData.length === 1);
  assert.equal(syncedEmpty.metrics.advanceWidth, 500);

  // 2) Apply to non-default Variable Master (Bold) without mutating default project.glyphs
  const appliedBold = applyBridgeSyncToProject(project, analysis, {
    selectedGlyphIds: [alefSlot.id],
    targetMasterId: boldMaster!.id,
    updateAdvanceWidth: true,
    importAnchors: true,
    runAutoFix: false,
    generateArabicSiblings: false,
  });

  const updatedBoldMaster = appliedBold.nextProject.variableFont!.masters.find(
    (m) => m.id === boldMaster!.id,
  )!;
  assert.ok(updatedBoldMaster.glyphLayers[alefSlot.id], 'Bold master received manual layer override');
  assert.equal(updatedBoldMaster.glyphLayers[alefSlot.id].advanceWidth, 300);
  assert.equal(
    appliedBold.nextProject.glyphs.find((g) => g.id === alefSlot.id)!.metrics.advanceWidth,
    alefSlot.metrics.advanceWidth,
    'Default master glyph untouched when syncing non-default Variable Master',
  );
});

test('B5: Clipboard SVG parser supports both 1:1 Artboard copy and freehand Illustrator Smart Baseline Fit', () => {
  const project = createSampleDemoFontProject();
  const alefSlot = project.glyphs.find((g) => g.productionName === 'alef')!;
  const spec = computeBridgeArtboardSpec(project.metrics);

  // Case A: Exact 1:1 artboard clipboard snippet
  const artboardSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 ${spec.height}"><path d="${fontPathToArtboardSvgPath('M 100 0 L 180 0 L 180 760 L 100 760 Z', spec.baselineFromTop)}" /></svg>`;
  assert.ok(extractSvgFromClipboardText(`  ${artboardSvg}  `));

  const exactRes = parseClipboardSvgForGlyph(artboardSvg, alefSlot, project.metrics, 'auto');
  assert.equal(exactRes.ok, true);
  assert.equal(exactRes.usedMode, 'exact_1to1');
  assert.equal(exactRes.suggestedAdvanceWidth, 280);
  assert.ok(exactRes.boundsInFontUnits);
  assert.ok(Math.abs(exactRes.boundsInFontUnits.minY - 0) <= 0.5);
  assert.ok(Math.abs(exactRes.boundsInFontUnits.maxY - 760) <= 0.5);

  // Case B: Freehand cropped Illustrator copy
  const freehandSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 200"><rect x="10" y="10" width="100" height="180" /></svg>';
  const fittedRes = parseClipboardSvgForGlyph(freehandSvg, alefSlot, project.metrics, 'auto');
  assert.equal(fittedRes.ok, true);
  assert.equal(fittedRes.usedMode, 'fit_baseline');
  assert.ok(fittedRes.normalizedPathData.length > 0);
  assert.ok(fittedRes.boundsInFontUnits && fittedRes.boundsInFontUnits.height > 100);
});

test('B1-AOoC: Generated 01_Create_MAHARIF_Artboards.jsx runs inside Illustrator 16,383pt canvas bounds without AOoC for 1000 & 2048 UPM', async () => {
  const vm = await import('node:vm');

  const runIllustratorSimulation = (upm: 1000 | 2048, scope: 'roots_18' | 'full_inventory') => {
    const project = createSampleDemoFontProject();
    if (upm === 2048) {
      project.metrics = {
        ...project.metrics,
        unitsPerEm: 2048,
        ascender: 1680,
        descender: -520,
        arabicBodyHeight: 1140,
        capHeight: 1480,
        xHeight: 1020,
        topMarkZoneTop: 1960,
        bottomMarkZoneBottom: -620,
      };
      project.glyphs = project.glyphs.map((g) => ({
        ...g,
        metrics: {
          ...g.metrics,
          advanceWidth: Math.round(g.metrics.advanceWidth * 2.048),
        },
      }));
    }

    const built = buildIllustratorBridgeKit(project, {
      ...DEFAULT_KIT_OPTIONS,
      scope,
      gridColumns: 8,
    });

    // Strip #target directive (ExtendScript preprocessor line) before executing in JS sandbox
    const executableJs = built.createArtboardsJsx.replace(/^#target[^\n]*\n/, '');
    const createdDocs: Array<{
      artboards: Array<{ name: string; rect: number[] }>;
      layers: Array<{ name: string; visible: boolean; locked: boolean }>;
      centerX: number;
      centerY: number;
    }> = [];
    const alerts: string[] = [];

    const assertInsideCanvas = (
      rect: number[],
      centerX: number,
      centerY: number,
    ) => {
      const [left, top, right, bottom] = rect;
      assert.ok(right > left, `Artboard width must be positive: ${rect.join(',')}`);
      assert.ok(top > bottom, `Artboard height must be positive (Y-up): ${rect.join(',')}`);
      // Real Adobe Illustrator standard canvas limit: 16,383pt centered on initial artboard (+/-8191pt)
      const MAX_HALF = 8191;
      if (
        left < centerX - MAX_HALF ||
        right > centerX + MAX_HALF ||
        bottom < centerY - MAX_HALF ||
        top > centerY + MAX_HALF
      ) {
        throw new Error(
          `Error 1200: an Illustrator error occurred: 1095724867 ('AOoC') rect=[${rect.join(',')}] center=[${centerX},${centerY}]`,
        );
      }
    };

    const makeMockLayer = () => {
      const createdRects: number[][] = [];
      const createdTexts: string[] = [];
      const createdLines: Array<number[][]> = [];
      let snapGuideCount = 0;
      return {
        name: '',
        visible: true,
        printable: true,
        locked: false,
        _stats: { createdRects, createdTexts, createdLines, getSnapCount: () => snapGuideCount },
        pathItems: {
          add: () => {
            const p = {
              _guides: false,
              set guides(v: boolean) {
                this._guides = v;
                if (v) snapGuideCount += 1;
              },
              get guides() {
                return this._guides;
              },
              setEntirePath: (pts: number[][]) => {
                createdLines.push(pts);
              },
              pathPoints: { add: () => ({}) },
            };
            return p;
          },
          rectangle: (top: number, left: number, width: number, height: number) => {
            createdRects.push([left, top, width, height]);
            return {};
          },
          ellipse: () => ({}),
        },
        compoundPathItems: {
          add: () => ({
            pathItems: {
              add: () => ({
                pathPoints: { add: () => ({}) },
              }),
            },
          }),
        },
        textFrames: {
          add: () => {
            const tf = {
              _contents: '',
              set contents(v: string) {
                this._contents = v;
                createdTexts.push(v);
              },
              get contents() {
                return this._contents;
              },
              textRange: { characterAttributes: {} },
            };
            return tf;
          },
        },
      };
    };

    const createMockDoc = (w: number, h: number) => {
      // Illustrator places initial artboard[0] at [0, h, w, 0] -> pasteboard centered at (w/2, h/2)
      const initRect = [0, h, w, 0];
      const centerX = (initRect[0] + initRect[2]) / 2;
      const centerY = (initRect[1] + initRect[3]) / 2;
      const layersArr: Array<ReturnType<typeof makeMockLayer>> & {
        add?: () => ReturnType<typeof makeMockLayer>;
      } = [makeMockLayer()];
      layersArr.add = () => {
        const l = makeMockLayer();
        layersArr.push(l);
        return l;
      };

      const docRecord = {
        artboards: [] as Array<{ name: string; rect: number[] }>,
        layers: layersArr,
        centerX,
        centerY,
      };
      createdDocs.push(docRecord);

      const makeAbProxy = (initialRect: number[]) => {
        const entry = { name: '', rect: initialRect };
        docRecord.artboards.push(entry);
        return {
          get name() {
            return entry.name;
          },
          set name(v: string) {
            entry.name = v;
          },
          get artboardRect() {
            return entry.rect;
          },
          set artboardRect(r: number[]) {
            assertInsideCanvas(r, centerX, centerY);
            entry.rect = r;
          },
        };
      };

      const artboardsArr: Array<ReturnType<typeof makeAbProxy>> & {
        add?: (r: number[]) => ReturnType<typeof makeAbProxy>;
        setActiveArtboardIndex?: (i: number) => void;
      } = [makeAbProxy(initRect)];

      artboardsArr.add = (r: number[]) => {
        assertInsideCanvas(r, centerX, centerY);
        const ab = makeAbProxy(r);
        artboardsArr.push(ab);
        return ab;
      };
      artboardsArr.setActiveArtboardIndex = () => {};

      return {
        layers: docRecord.layers,
        artboards: artboardsArr,
        activeLayer: docRecord.layers[0],
      };
    };

    const sandbox = {
      DocumentPreset: function DocumentPreset() {},
      RGBColor: function RGBColor() {},
      RulerUnits: { Points: 'Points' },
      DocumentColorSpace: { RGB: 'RGB' },
      PointType: { CORNER: 'CORNER' },
      CoordinateSystem: {
        DOCUMENTCOORDINATESYSTEM: 'DOCUMENT',
        ARTBOARDCOORDINATESYSTEM: 'ARTBOARD',
      },
      app: {
        version: '28.0.0',
        coordinateSystem: 'ARTBOARD',
        documents: {
          addDocument: (_profile: string, preset: { width: number; height: number }) =>
            createMockDoc(preset.width, preset.height),
          add: (_cs: string, w: number, h: number) => createMockDoc(w, h),
        },
      },
      alert: (msg: string) => alerts.push(msg),
    };

    vm.runInNewContext(executableJs, sandbox);

    const totalCreated = createdDocs.reduce((sum, d) => sum + d.artboards.length, 0);
    assert.equal(totalCreated, built.glyphs.length, `All ${built.glyphs.length} artboards created for ${upm} UPM`);
    assert.equal(sandbox.app.coordinateSystem, 'ARTBOARD', 'Restores previous Illustrator coordinateSystem');
    assert.ok(alerts.length === 1 && alerts[0].includes('MAHARIF Bridge Ready!'));
    return createdDocs;
  };

  // Must pack ALL 1000 UPM roots AND ALL 144 full inventory glyphs into ONE single Illustrator document with ZERO AOoC!
  const docs1000Roots = runIllustratorSimulation(1000, 'roots_18');
  assert.equal(docs1000Roots.length, 1, '58 roots at 1000 UPM pack into 1 single document without AOoC');
  const rootSnapLayer = docs1000Roots[0].layers.find((l) => l.name === '_MAHARIF_SNAP');
  assert.ok(rootSnapLayer && rootSnapLayer.visible === false, '_MAHARIF_SNAP starts hidden on open');

  const docs1000Full = runIllustratorSimulation(1000, 'full_inventory');
  assert.equal(docs1000Full.length, 1, '144 glyphs at 1000 UPM pack into 1 single document within 16,383pt canvas');
  const fullSnapLayer = docs1000Full[0].layers.find((l) => l.name === '_MAHARIF_SNAP');
  assert.ok(fullSnapLayer && fullSnapLayer.visible === false, '_MAHARIF_SNAP starts hidden on full inventory doc');

  const docs2048Full = runIllustratorSimulation(2048, 'full_inventory');
  assert.ok(docs2048Full.length >= 1, '144 glyphs at 2048 UPM pack safely without AOoC');

  // Verify the generated workbook includes Drafting Cards, rulers, LSB/RSB bearings, named metrics, header & _MAHARIF_SNAP
  const sampleBuilt = buildIllustratorBridgeKit(createSampleDemoFontProject(), DEFAULT_KIT_OPTIONS);
  assert.ok(sampleBuilt.createArtboardsJsx.includes('_MAHARIF_SNAP'), 'Includes native magnetic snap guide layer');
  assert.ok(sampleBuilt.createArtboardsJsx.includes('drawArtboardRulers'), 'Includes graduated X/Y rulers');
  assert.ok(sampleBuilt.createArtboardsJsx.includes('drawSheetHeaderBlock'), 'Includes workbook title & metric legend');
  assert.ok(sampleBuilt.createArtboardsJsx.includes('drawLegendSwatch'), 'Includes visual color legend swatches');
  assert.ok(sampleBuilt.createArtboardsJsx.includes('drawJoiningIndicators'), 'Includes Arabic joining cues');
  assert.ok(sampleBuilt.createArtboardsJsx.includes('"LSB"') && sampleBuilt.createArtboardsJsx.includes('"RSB"'), 'Includes LSB & RSB bearing guides');
});

test('Audit-1: Universal SVG Sheet survives Illustrator Save As SVG (data-* stripped, _x2E_ IDs, baked transforms)', () => {
  const project = createSampleDemoFontProject();
  const sheet = buildUniversalSvgSheet(project, {
    ...DEFAULT_KIT_OPTIONS,
    scope: 'drawn_only',
  });

  // Simulate Adobe Illustrator Save As SVG:
  // 1) Strip ALL data-* attributes across the entire document
  // 2) Encode '.' in XML id attributes as '_x2E_' (e.g. maharif-cell-beh.init -> maharif-cell-beh_x2E_init)
  const illustratorSavedSvg = sheet.svgText
    .replace(/\sdata-[a-z0-9-]+="[^"]*"/gi, '')
    .replace(/\bid="([^"]*)"/g, (_m, idVal: string) => `id="${idVal.replace(/\./g, '_x2E_')}"`);

  assert.equal(illustratorSavedSvg.includes('data-maharif-bridge'), false, 'All data-* attributes stripped');
  assert.ok(illustratorSavedSvg.includes('_x2E_'), 'Dotted IDs encoded as _x2E_ like Illustrator Save As');

  const parsed = parseUniversalSvgSheet(illustratorSavedSvg, project, 'illustrator-saved-sheet.svg');
  assert.equal(parsed.ok, true, 'Sheet still parses cleanly after Illustrator strips data-*');
  assert.equal(parsed.isUniversalSheet, true);
  assert.ok(parsed.glyphs.length >= 10, 'Recovers drawn glyphs including dotted contextual forms');

  // Verify dotted contextual glyph (e.g., beh.init or similar) round-trips within <= 0.5u
  const dottedSlot = project.glyphs.find(
    (g) => g.productionName.includes('.') && g.asset && g.asset.normalizedPathData.length > 0,
  );
  assert.ok(dottedSlot?.asset, 'Project has a drawn dotted contextual glyph');
  const parsedDotted = parsed.glyphs.find((g) => g.glyphId === dottedSlot!.id);
  assert.ok(parsedDotted, `Recovered ${dottedSlot!.productionName} via _x2E_ ID decoding`);

  const origBounds = computeFontPathsBounds(dottedSlot!.asset!.normalizedPathData);
  const parsedBounds = parsedDotted!.boundsInFontUnits;
  assert.ok(origBounds && parsedBounds);
  assert.ok(Math.abs(origBounds.minX - parsedBounds.minX) <= 0.5);
  assert.ok(Math.abs(origBounds.maxX - parsedBounds.maxX) <= 0.5);
  assert.ok(Math.abs(origBounds.minY - parsedBounds.minY) <= 0.5);
  assert.ok(Math.abs(origBounds.maxY - parsedBounds.maxY) <= 0.5);
});

test('Audit-2: Multi-part manifests (part1 + part2) merge cleanly and match leftover SVGs without losing glyphs', () => {
  const project = createSampleDemoFontProject();
  const spec = computeBridgeArtboardSpec(project.metrics);
  const alefSlot = project.glyphs.find((g) => g.productionName === 'alef')!;
  const behSlot = project.glyphs.find((g) => g.productionName === 'beh')!;
  const dalSlot = project.glyphs.find((g) => g.productionName === 'dal')!;

  const makeSvg = (aw: number, pathFont: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${aw} ${spec.height}"><path d="${fontPathToArtboardSvgPath(pathFont, spec.baselineFromTop)}" /></svg>`;

  const baseManifest = {
    schema: BRIDGE_SCHEMA_ID,
    generatedAt: new Date().toISOString(),
    projectId: project.id,
    projectName: project.metadata.familyName,
    styleName: project.metadata.styleName,
    masterId: null,
    masterLabel: 'Regular (Default)',
    unitsPerEm: project.metrics.unitsPerEm,
    scope: 'full_inventory',
    artboard: spec,
  };

  const part1 = {
    ...baseManifest,
    glyphs: [
      {
        glyphId: alefSlot.id,
        productionName: alefSlot.productionName,
        artboardIndex: 0,
        advanceWidth: 310,
        svgFile: 'glyphs/alef.svg',
        anchors: [],
      },
    ],
  };
  const part2 = {
    ...baseManifest,
    glyphs: [
      {
        glyphId: behSlot.id,
        productionName: behSlot.productionName,
        artboardIndex: 0,
        advanceWidth: 520,
        svgFile: 'glyphs/beh.svg',
        anchors: [{ name: 'bottom', anchorClass: 'bottom', x: 260, y: -120 }],
      },
    ],
  };

  const analysis = analyzeBridgeImportBundle(project, [
    { name: 'MAHARIF_Sync_Export/maharif-bridge-part1.v1.json', text: JSON.stringify(part1) },
    { name: 'MAHARIF_Sync_Export/maharif-bridge-part2.v1.json', text: JSON.stringify(part2) },
    { name: 'MAHARIF_Sync_Export/glyphs/alef.svg', text: makeSvg(310, 'M 90 0 L 220 0 L 220 750 L 90 750 Z') },
    { name: 'MAHARIF_Sync_Export/glyphs/beh.svg', text: makeSvg(520, 'M 60 0 L 460 0 L 460 220 L 60 220 Z') },
    // Extra SVG not listed in either manifest (should still match by filename instead of being discarded)
    { name: 'MAHARIF_Sync_Export/glyphs/dal.svg', text: makeSvg(400, 'M 80 0 L 320 0 L 320 360 L 80 360 Z') },
  ]);

  assert.equal(analysis.ok, true);
  assert.equal(analysis.counts.total, 3, 'Merged Part 1 + Part 2 manifests AND leftover dal.svg');
  assert.equal(analysis.unmatchedFiles.length, 0);
  const behItem = analysis.items.find((it) => it.glyphId === behSlot.id);
  assert.ok(behItem && behItem.nextAdvanceWidth === 520 && behItem.importedAnchors.length === 1);
  assert.ok(analysis.items.some((it) => it.glyphId === dalSlot.id));
});

test('Audit-3: EvenOdd compound counters (e.g. meem/waw hole) convert to OpenType nonzero in sync importer & clipboard', () => {
  const project = createSampleDemoFontProject();
  const spec = computeBridgeArtboardSpec(project.metrics);
  const meemSlot = project.glyphs.find((g) => g.productionName === 'meem') ?? project.glyphs[0];

  // Outer square + inner square wound in the SAME direction with fill-rule="evenodd" (classic Illustrator compound path)
  const outer = fontPathToArtboardSvgPath('M 100 0 L 400 0 L 400 300 L 100 300 Z', spec.baselineFromTop);
  const inner = fontPathToArtboardSvgPath('M 180 80 L 320 80 L 320 220 L 180 220 Z', spec.baselineFromTop);
  const evenOddSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 ${spec.height}"><path fill-rule="evenodd" d="${outer} ${inner}" /></svg>`;

  const clipRes = parseClipboardSvgForGlyph(evenOddSvg, meemSlot, project.metrics, 'auto');
  assert.equal(clipRes.ok, true);
  assert.equal(clipRes.usedMode, 'exact_1to1');
  assert.equal(clipRes.fillRule, 'nonzero', 'Clipboard 1:1 converts evenodd to OpenType nonzero');

  const syncAnalysis = analyzeBridgeImportBundle(project, [
    { name: `${meemSlot.productionName}.svg`, text: evenOddSvg },
  ]);
  assert.equal(syncAnalysis.ok, true);
  assert.equal(syncAnalysis.items.length, 1);
  assert.ok(syncAnalysis.items[0].nextPaths.length > 0);
});

test('Audit-4: Cropped standalone SVG triggers Smart Baseline Fit fallback in bridgeSyncImporter', () => {
  const project = createSampleDemoFontProject();
  // Cropped SVG (height 180 != artboard height ~1280)
  const croppedSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 180"><rect x="10" y="10" width="60" height="160" /></svg>';

  const analysis = analyzeBridgeImportBundle(project, [
    { name: 'alef.svg', text: croppedSvg },
  ]);
  assert.equal(analysis.ok, true);
  assert.equal(analysis.items.length, 1);
  const bounds = computeFontPathsBounds(analysis.items[0].nextPaths);
  assert.ok(bounds, 'Parsed cropped SVG bounds');
  // If the old dead-code bug were present, height would stay tiny (~160u) and hover near top (y ~ 700..900).
  // Smart Baseline Fit scales it cleanly onto the baseline (minY near 0, height > 400u for alef).
  assert.ok(bounds.height > 350, `Cropped alef scaled to font height (got ${bounds.height})`);
  assert.ok(Math.abs(bounds.minY) <= 50, `Cropped alef seated on baseline (minY=${bounds.minY})`);
});

test('Audit-5: Generated 02_Export_To_MAHARIF.jsx runs cleanly in simulated Illustrator VM with locked guides & arbitrary SVG suffixing', async () => {
  const vm = await import('node:vm');
  const project = createSampleDemoFontProject();
  const built = buildIllustratorBridgeKit(project, DEFAULT_KIT_OPTIONS);
  const executableJs = built.exportToMaharifJsx.replace(/^#target[^\n]*\n/, '');

  const filesStore = new Map<string, string>();
  const alerts: string[] = [];

  class MockFile {
    fsName: string;
    encoding = 'UTF-8';
    private mode = 'r';
    constructor(p: string) {
      this.fsName = p;
    }
    get exists() {
      return filesStore.has(this.fsName);
    }
    open(m: string) {
      this.mode = m;
      if (m === 'w') filesStore.set(this.fsName, '');
      return true;
    }
    write(content: string) {
      if (this.mode === 'w') {
        filesStore.set(this.fsName, (filesStore.get(this.fsName) ?? '') + content);
      }
      return true;
    }
    close() {
      return true;
    }
    remove() {
      filesStore.delete(this.fsName);
      return true;
    }
    copy(dest: string | MockFile) {
      const targetPath = typeof dest === 'string' ? dest : dest.fsName;
      const content = filesStore.get(this.fsName) ?? '';
      filesStore.set(targetPath, content);
      return true;
    }
  }

  class MockFolder {
    fsName: string;
    exists = true;
    constructor(p: string) {
      this.fsName = p;
    }
    create() {
      this.exists = true;
      return true;
    }
    remove() {
      return true;
    }
    getFiles(mask?: string) {
      const prefix = this.fsName + '/';
      const out: MockFile[] = [];
      for (const key of filesStore.keys()) {
        if (!key.startsWith(prefix)) continue;
        const rel = key.slice(prefix.length);
        if (rel.includes('/')) continue;
        if (mask === '*.svg' && !rel.endsWith('.svg')) continue;
        out.push(new MockFile(key));
      }
      return out;
    }
    static selectDialog() {
      return new MockFolder('/mock_out');
    }
  }

  const guidesLayer = {
    name: '_MAHARIF_GUIDES',
    visible: true,
    locked: true,
    pageItems: [],
    layers: [],
  };
  const snapLayer = {
    name: '_MAHARIF_SNAP',
    visible: true,
    locked: true,
    pageItems: [{ hidden: false, geometricBounds: [0, 1000, 900, -280] }], // must be ignored during artwork check
    layers: [],
  };
  const glyphsLayer = {
    name: '_GLYPHS',
    visible: true,
    locked: false,
    pageItems: [
      { hidden: false, geometricBounds: [80, 720, 220, 0] }, // inside alef artboard
      { hidden: false, geometricBounds: null }, // empty group edge-case (must not crash)
    ],
    layers: [],
  };
  const anchorsLayer = {
    name: '_ANCHORS',
    visible: true,
    locked: true,
    pageItems: [
      { hidden: false, name: 'top', geometricBounds: [136, 824, 164, 796] },
    ],
    layers: [],
  };

  const mockDoc = {
    name: 'TestFont_Part2_MAHARIF.ai',
    layers: [guidesLayer, snapLayer, glyphsLayer, anchorsLayer],
    artboards: Object.assign(
      [
        { name: 'alef', artboardRect: [0, 1000, 300, -280] },
        { name: 'empty_slot', artboardRect: [500, 1000, 900, -280] },
      ],
      { setActiveArtboardIndex: () => {} },
    ),
    exportFile: (target: MockFile) => {
      // Simulate Illustrator CC suffixing (`ab_alef.svg` instead of `ab.svg`)
      const dir = target.fsName.slice(0, target.fsName.lastIndexOf('/'));
      filesStore.set(`${dir}/ab_alef.svg`, '<svg viewBox="0 0 300 1280"><path d="M 80 0 H 220 V 720 H 80 Z"/></svg>');
    },
  };

  const sandbox = {
    File: MockFile,
    Folder: MockFolder,
    ExportOptionsSVG: function ExportOptionsSVG() {},
    ExportType: { SVG: 'SVG' },
    SVGDocumentEncoding: { UTF8: 'UTF8' },
    SVGFontSubsetting: { None: 'None' },
    SVGCSSPropertyLocation: { PRESENTATIONATTRIBUTES: 'PRESENTATIONATTRIBUTES' },
    CoordinateSystem: {
      DOCUMENTCOORDINATESYSTEM: 'DOCUMENT',
      ARTBOARDCOORDINATESYSTEM: 'ARTBOARD',
    },
    app: {
      coordinateSystem: 'ARTBOARD',
      documents: [mockDoc],
      activeDocument: mockDoc,
    },
    alert: (msg: string) => alerts.push(msg),
  };

  vm.runInNewContext(executableJs, sandbox);

  assert.equal(guidesLayer.locked, true, 'Restores guidesLayer.locked after export');
  assert.equal(guidesLayer.visible, true, 'Restores guidesLayer.visible after export');
  assert.equal(snapLayer.locked, true, 'Restores snapLayer.locked after export');
  assert.equal(snapLayer.visible, true, 'Restores snapLayer.visible after export');
  assert.equal(sandbox.app.coordinateSystem, 'ARTBOARD', 'Restores coordinateSystem after export');
  assert.ok(filesStore.has('/mock_out/MAHARIF_Sync_Export/glyphs/alef.svg'), 'Discovered suffixed SVG & copied cleanly');
  const part2Json = filesStore.get('/mock_out/MAHARIF_Sync_Export/maharif-bridge-part2.v1.json');
  assert.ok(part2Json, 'Wrote part-safe manifest maharif-bridge-part2.v1.json');
  const parsedManifest = JSON.parse(part2Json!);
  assert.equal(parsedManifest.glyphs.length, 1, 'Skipped empty artboard (ignoring _MAHARIF_SNAP) and exported only alef');
  assert.equal(parsedManifest.glyphs[0].productionName, 'alef');
  assert.equal(parsedManifest.glyphs[0].advanceWidth, 300);
  assert.equal(parsedManifest.glyphs[0].anchors.length, 1);
  assert.ok(alerts.length === 1 && alerts[0].includes('Exported 1 glyphs'));
});

test('Wave-1: layoutDensity presets control real RTL packing gaps and corrupt ZIP/JSON report detailed warnings', () => {
  const project = createSampleDemoFontProject();
  const spec = computeBridgeArtboardSpec(project.metrics);
  const sampleWidths = [280, 560, 420, 680, 320, 500, 480, 600];

  const compact = computeBridgeWorkbookLayout(sampleWidths, spec.height, project.metrics.unitsPerEm, {
    layoutDensity: 'compact',
  });
  const balanced = computeBridgeWorkbookLayout(sampleWidths, spec.height, project.metrics.unitsPerEm, {
    layoutDensity: 'balanced',
  });
  const spacious = computeBridgeWorkbookLayout(sampleWidths, spec.height, project.metrics.unitsPerEm, {
    layoutDensity: 'spacious',
  });

  assert.ok(compact.gapX < balanced.gapX && balanced.gapX < spacious.gapX, 'gapX scales with density');
  assert.ok(compact.gapY < balanced.gapY && balanced.gapY < spacious.gapY, 'gapY scales with density');
  assert.ok(
    compact.docs[0].gridWidth < spacious.docs[0].gridWidth,
    'compact packing produces a tighter sheet width than spacious',
  );

  // Confirm JSX payload embeds the selected density gaps
  const compactKit = buildIllustratorBridgeKit(project, {
    ...DEFAULT_KIT_OPTIONS,
    layoutDensity: 'compact',
  });
  const spaciousKit = buildIllustratorBridgeKit(project, {
    ...DEFAULT_KIT_OPTIONS,
    layoutDensity: 'spacious',
  });
  assert.ok(compactKit.createArtboardsJsx.includes(`"gapX":${compact.gapX}`));
  assert.ok(spaciousKit.createArtboardsJsx.includes(`"gapX":${spacious.gapX}`));
  assert.ok(compactKit.readmeText.includes('part1..part4'), 'README documents multi-part folder merge');

  // Confirm Universal SVG sheet reflects density width change
  const svgCompact = buildUniversalSvgSheet(project, {
    ...DEFAULT_KIT_OPTIONS,
    layoutDensity: 'compact',
  });
  const svgSpacious = buildUniversalSvgSheet(project, {
    ...DEFAULT_KIT_OPTIONS,
    layoutDensity: 'spacious',
  });
  assert.ok(svgCompact.sheetWidth < svgSpacious.sheetWidth, 'SVG sheet width reflects density preset');

  // Confirm corrupt ZIP yields a descriptive error message
  const badZip = analyzeBridgeImportBundle(project, [
    { name: 'broken.zip', bytes: new Uint8Array([1, 2, 3, 4, 5]) },
  ]);
  assert.equal(badZip.ok, false);
  assert.ok(
    badZip.errors.length > 0 && badZip.errors[0].includes('Could not unzip'),
    'Reports unzip failure clearly',
  );

  // Confirm malformed manifest JSON emits a descriptive warning and still falls back to SVG filenames
  const badJsonAnalysis = analyzeBridgeImportBundle(project, [
    { name: 'maharif-bridge.v1.json', text: '{not-valid-json' },
    {
      name: 'alef.svg',
      text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 ${spec.height}"><path d="${fontPathToArtboardSvgPath('M 90 0 L 210 0 L 210 760 L 90 760 Z', spec.baselineFromTop)}"/></svg>`,
    },
  ]);
  assert.equal(badJsonAnalysis.ok, true);
  assert.ok(
    badJsonAnalysis.warnings.some((w) => w.includes('maharif-bridge.v1.json') && w.includes('(')),
    'Malformed manifest JSON warning includes parse error detail',
  );
  assert.equal(badJsonAnalysis.items.length, 1);
});

test('Wave-2: Custom 5-glyph selection, family presets, utilization math, and per-root Sibling Sync Assist', () => {
  const project = createSampleDemoFontProject();
  const spec = computeBridgeArtboardSpec(project.metrics);

  // 1) Empty custom selection yields 0 glyphs (never silently dumps full inventory)
  const emptyCustom = selectGlyphsForBridge(project, { scope: 'custom', customGlyphIds: [] });
  assert.equal(emptyCustom.length, 0, 'Empty custom selection returns 0 glyphs');

  // 2) Exact 5-glyph custom selection produces ZIP & SVG containing strictly those 5 glyphs
  const picked5 = project.glyphs.slice(0, 5);
  const picked5Ids = picked5.map((g) => g.id);
  const customSelected = selectGlyphsForBridge(project, {
    scope: 'custom',
    customGlyphIds: picked5Ids,
  });
  assert.equal(customSelected.length, 5);

  const customKit = buildIllustratorBridgeKit(project, {
    ...DEFAULT_KIT_OPTIONS,
    scope: 'custom',
    customGlyphIds: picked5Ids,
  });
  assert.equal(customKit.glyphs.length, 5);
  assert.equal(customKit.manifest.glyphs.length, 5);
  assert.ok(customKit.createArtboardsJsx.includes('Justification.RIGHT'), 'Right-justifies RTL Arabic card headers in Illustrator');
  assert.equal(/\bconst\s+/.test(customKit.createArtboardsJsx), false, 'Still pure ES3 (no const)');
  assert.equal(/\blet\s+/.test(customKit.createArtboardsJsx), false, 'Still pure ES3 (no let)');
  assert.equal(/=>/.test(customKit.createArtboardsJsx), false, 'Still pure ES3 (no arrow functions)');

  const customSheet = buildUniversalSvgSheet(project, {
    ...DEFAULT_KIT_OPTIONS,
    scope: 'custom',
    customGlyphIds: picked5Ids,
  });
  assert.equal(customSheet.glyphs.length, 5);
  assert.ok(
    computeSheetUtilizationPct(customSheet.sheetWidth, customSheet.sheetHeight) > 0 &&
      computeSheetUtilizationPct(customSheet.sheetWidth, customSheet.sheetHeight) < 100,
    'Utilization percentage fits comfortably inside 16,383pt Illustrator pasteboard',
  );

  // 3) Arabic family preset helpers
  const behFamilyIds = getArabicFamilyGlyphIds(project, 'beh');
  assert.ok(behFamilyIds.length >= 4, 'beh family includes root + derived siblings');
  const presets = getAvailableArabicFamilyPresets(project);
  assert.ok(presets.some((p) => p.rootKey === 'beh'), 'Family presets include beh');

  // 4) Per-root Sibling Sync Assist: import beh + dal, regenerate ONLY beh's siblings
  const behSlot = project.glyphs.find((g) => g.productionName === 'beh')!;
  const dalSlot = project.glyphs.find((g) => g.productionName === 'dal')!;
  const behSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 ${spec.height}"><path d="${fontPathToArtboardSvgPath('M 60 0 L 500 0 L 500 180 L 60 180 Z', spec.baselineFromTop)}" /></svg>`;
  const dalSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 ${spec.height}"><path d="${fontPathToArtboardSvgPath('M 80 0 L 340 0 L 340 320 L 80 320 Z', spec.baselineFromTop)}" /></svg>`;

  const analysis = analyzeBridgeImportBundle(project, [
    { name: 'beh.svg', text: behSvg },
    { name: 'dal.svg', text: dalSvg },
  ]);
  assert.equal(analysis.ok, true);

  const behItem = analysis.items.find((it) => it.glyphId === behSlot.id);
  const dalItem = analysis.items.find((it) => it.glyphId === dalSlot.id);
  assert.ok(behItem?.siblingInfo && behItem.siblingInfo.rootKey === 'beh');
  assert.ok(behItem.siblingInfo.targetNames.includes('teh'));
  assert.ok(dalItem?.siblingInfo && dalItem.siblingInfo.rootKey === 'dal');
  assert.ok(dalItem.siblingInfo.targetNames.includes('thal'));

  const applied = applyBridgeSyncToProject(project, analysis, {
    selectedGlyphIds: [behSlot.id, dalSlot.id],
    targetMasterId: null,
    updateAdvanceWidth: true,
    importAnchors: false,
    runAutoFix: false,
    generateArabicSiblings: false,
    regenerateRootKeys: ['beh'],
  });
  assert.ok(applied.summary.siblingsGeneratedCount >= 1, 'Regenerated beh siblings');

  const tehAfter = applied.nextProject.glyphs.find((g) => g.productionName === 'teh');
  const thalBefore = project.glyphs.find((g) => g.productionName === 'thal');
  const thalAfter = applied.nextProject.glyphs.find((g) => g.productionName === 'thal');
  assert.ok(
    tehAfter && tehAfter.components && tehAfter.components.some((c) => c.sourceGlyphId === behSlot.id),
    'teh is linked to updated beh root',
  );
  assert.deepEqual(
    thalAfter?.components ?? [],
    thalBefore?.components ?? [],
    'dal sibling (thal) was NOT regenerated when only beh was checked',
  );
});




