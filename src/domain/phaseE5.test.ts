import test from 'node:test';
import assert from 'node:assert/strict';
import { runBatchAutoFixOnProject } from './batchAutoFix';
import { buildGlyphLookupMap } from './componentResolver';
import {
  buildFamilyMetricLinkPatches,
  canLinkGlyphMetric,
  findArabicMetricFamilyMatch,
  formatMetricLinkExpression,
  hasMetricLinkCycle,
  propagateLinkedMetrics,
} from './metricsLinking';
import { createStarterProject } from './projectFactory';
import { parseProjectArchive, serializeProjectArchive } from './serialization';
import {
  buildSpecimenFilename,
  buildSpecimenPrintHtml,
  buildSpecimenSvgDocument,
  WATERFALL_SIZES,
} from './specimenGenerator';

test('metricsLinking: links LSB/RSB with offset and propagates transitively', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;
  const theh = project.glyphs.find((g) => g.productionName === 'theh')!;
  assert.ok(beh && teh && theh);

  const edited = project.glyphs.map((g) => {
    if (g.id === beh.id) {
      return {
        ...g,
        metrics: {
          ...g.metrics,
          leftSideBearing: 95,
          rightSideBearing: 75,
        },
      };
    }
    if (g.id === teh.id) {
      return {
        ...g,
        metrics: {
          ...g.metrics,
          lsbLink: { sourceGlyphId: beh.id, offset: 5 },
          rsbLink: { sourceGlyphId: beh.id, offset: -5 },
        },
      };
    }
    if (g.id === theh.id) {
      return {
        ...g,
        metrics: {
          ...g.metrics,
          lsbLink: { sourceGlyphId: teh.id, offset: 10 },
        },
      };
    }
    return g;
  });

  const { glyphs: propagated, updatedGlyphIds } = propagateLinkedMetrics(edited);
  const nextTeh = propagated.find((g) => g.id === teh.id)!;
  const nextTheh = propagated.find((g) => g.id === theh.id)!;

  assert.equal(nextTeh.metrics.leftSideBearing, 100);
  assert.equal(nextTeh.metrics.rightSideBearing, 70);
  assert.equal(nextTheh.metrics.leftSideBearing, 110);
  assert.ok(updatedGlyphIds.includes(teh.id));
  assert.ok(updatedGlyphIds.includes(theh.id));

  const byId = buildGlyphLookupMap(propagated);
  assert.equal(formatMetricLinkExpression(nextTeh.metrics.lsbLink, byId), '=beh + 5');
  assert.equal(formatMetricLinkExpression(nextTeh.metrics.rsbLink, byId), '=beh - 5');
});

test('metricsLinking: rejects self-links and multi-hop dependency cycles', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;
  const theh = project.glyphs.find((g) => g.productionName === 'theh')!;

  const linked = project.glyphs.map((g) => {
    if (g.id === teh.id) {
      return { ...g, metrics: { ...g.metrics, lsbLink: { sourceGlyphId: beh.id, offset: 0 } } };
    }
    if (g.id === theh.id) {
      return { ...g, metrics: { ...g.metrics, lsbLink: { sourceGlyphId: teh.id, offset: 0 } } };
    }
    return g;
  });
  const byId = buildGlyphLookupMap(linked);

  assert.equal(canLinkGlyphMetric(byId, beh.id, 'lsb', beh.id), false);
  assert.equal(canLinkGlyphMetric(byId, beh.id, 'lsb', teh.id), false);
  assert.equal(canLinkGlyphMetric(byId, beh.id, 'lsb', theh.id), false);
  assert.equal(canLinkGlyphMetric(byId, beh.id, 'rsb', teh.id), true);

  // Force cycle manually and verify cycle detection catches it
  const cyclic = linked.map((g) =>
    g.id === beh.id
      ? { ...g, metrics: { ...g.metrics, lsbLink: { sourceGlyphId: theh.id, offset: 0 } } }
      : g,
  );
  const cyclicById = buildGlyphLookupMap(cyclic);
  assert.equal(hasMetricLinkCycle(cyclicById, beh.id, 'lsb'), true);
});

test('metricsLinking: Arabic family helper matches beh -> teh, theh preserving positional form', () => {
  const project = createStarterProject();
  const behInit = project.glyphs.find((g) => g.productionName === 'beh.init')!;
  assert.ok(behInit);

  const match = findArabicMetricFamilyMatch(behInit, project.glyphs);
  assert.ok(match);
  const siblingNames = match.siblings.map((s) => s.productionName);
  assert.ok(siblingNames.includes('teh.init'));
  assert.ok(siblingNames.includes('theh.init'));

  const patches = buildFamilyMetricLinkPatches(behInit, project.glyphs);
  assert.equal(patches.length, match.siblings.length);
  for (const patch of patches) {
    assert.equal(patch.metrics.lsbLink?.sourceGlyphId, behInit.id);
    assert.equal(patch.metrics.rsbLink?.sourceGlyphId, behInit.id);
  }
});

test('metricsLinking: lsbLink and rsbLink survive archive serialization round-trip', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;

  const modified = {
    ...project,
    glyphs: project.glyphs.map((g) =>
      g.id === teh.id
        ? {
            ...g,
            metrics: {
              ...g.metrics,
              lsbLink: { sourceGlyphId: beh.id, offset: 12 },
              rsbLink: { sourceGlyphId: beh.id, offset: -4 },
            },
          }
        : g,
    ),
  };

  const json = serializeProjectArchive(modified);
  const parsed = parseProjectArchive(json);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const restoredTeh = parsed.project.glyphs.find((g) => g.id === teh.id)!;
  assert.deepEqual(restoredTeh.metrics.lsbLink, { sourceGlyphId: beh.id, offset: 12 });
  assert.deepEqual(restoredTeh.metrics.rsbLink, { sourceGlyphId: beh.id, offset: -4 });
});

test('metricsLinking (BF1.1): shifts Smart Dot components alongside own asset and shifts pure composite glyphs idempotently', () => {
  const project = createStarterProject();
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;
  const theh = project.glyphs.find((g) => g.productionName === 'theh')!;
  const dot = project.glyphs.find((g) => g.productionName === 'alef')!;
  assert.ok(beh && teh && theh && dot);

  const makeBoxAsset = (id: string, minX: number, maxX: number, minY = 0, maxY = 200) => ({
    id,
    originalFilename: `${id}.svg`,
    importedAt: new Date().toISOString(),
    rawSvg: '',
    normalizedPathData: [`M ${minX} ${minY} L ${maxX} ${minY} L ${maxX} ${maxY} L ${minX} ${maxY} Z`],
    fillRule: 'nonzero' as const,
    viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
    boundsInFontUnits: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
    warnings: [],
  });

  const seeded = project.glyphs.map((g) => {
    if (g.id === dot.id) {
      return {
        ...g,
        asset: makeBoxAsset('dot', 0, 60, 400, 460),
        metrics: { ...g.metrics, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 },
      };
    }
    if (g.id === beh.id) {
      return {
        ...g,
        asset: makeBoxAsset('beh', 100, 400),
        metrics: { ...g.metrics, leftSideBearing: 100, rightSideBearing: 60, advanceWidth: 460, offsetX: 0 },
      };
    }
    if (g.id === teh.id) {
      // Hybrid glyph: own body at minX=40 + Smart Dot component at offsetX=180
      return {
        ...g,
        asset: makeBoxAsset('teh', 40, 340),
        components: [
          {
            id: 'comp_dot',
            sourceGlyphId: dot.id,
            offsetX: 180,
            offsetY: 0,
            scaleX: 1,
            scaleY: 1,
            rotationDeg: 0,
            order: 0,
            locked: false,
          },
        ],
        metrics: {
          ...g.metrics,
          leftSideBearing: 40,
          rightSideBearing: 60,
          advanceWidth: 400,
          offsetX: 0,
          lsbLink: { sourceGlyphId: beh.id, offset: 0 },
          rsbLink: { sourceGlyphId: beh.id, offset: 0 },
        },
      };
    }
    if (g.id === theh.id) {
      // Pure composite glyph: no own asset, built only from dot component at offsetX=30
      return {
        ...g,
        asset: null,
        components: [
          {
            id: 'comp_only',
            sourceGlyphId: dot.id,
            offsetX: 30,
            offsetY: 0,
            scaleX: 1,
            scaleY: 1,
            rotationDeg: 0,
            order: 0,
            locked: false,
          },
        ],
        metrics: {
          ...g.metrics,
          leftSideBearing: 30,
          rightSideBearing: 40,
          advanceWidth: 130,
          offsetX: 0,
          lsbLink: { sourceGlyphId: beh.id, offset: 0 },
        },
      };
    }
    return g;
  });

  const first = propagateLinkedMetrics(seeded);
  const nextTeh = first.glyphs.find((g) => g.id === teh.id)!;
  const nextTheh = first.glyphs.find((g) => g.id === theh.id)!;

  // Body shifted by +60 (40 -> 100) AND Smart Dot component shifted by +60 (180 -> 240)
  assert.equal(nextTeh.metrics.leftSideBearing, 100);
  assert.equal(nextTeh.metrics.offsetX, 60);
  assert.equal(nextTeh.components?.[0].offsetX, 240);
  assert.equal(nextTeh.metrics.advanceWidth, 460);

  // Pure composite shifted by +70 (30 -> 100)
  assert.equal(nextTheh.metrics.leftSideBearing, 100);
  assert.equal(nextTheh.components?.[0].offsetX, 100);
  assert.equal(nextTheh.metrics.advanceWidth, 200);

  // Idempotent on second pass
  const second = propagateLinkedMetrics(first.glyphs);
  assert.equal(second.updatedGlyphIds.length, 0);
});

test('batchAutoFix: fixes CW outer winding, open contour, fractional coords, evenodd rule, mark width, and linked metrics', () => {
  const project = createStarterProject();
  const alef = project.glyphs.find((g) => g.productionName === 'alef')!;
  const beh = project.glyphs.find((g) => g.productionName === 'beh')!;
  const teh = project.glyphs.find((g) => g.productionName === 'teh')!;
  const fatha = project.glyphs.find((g) => g.productionName === 'fatha')!;
  assert.ok(alef && beh && teh && fatha);

  const dirtyProject = {
    ...project,
    glyphs: project.glyphs.map((g) => {
      if (g.id === alef.id) {
        return {
          ...g,
          status: 'invalid' as const,
          asset: {
            id: 'dirty_alef',
            originalFilename: 'alef.svg',
            importedAt: new Date().toISOString(),
            rawSvg: '',
            // Clockwise outer rectangle (wrong CFF winding), open (no Z), fractional coords
            normalizedPathData: ['M 50.4 0.2 L 50.4 700.6 L 200.8 700.6 L 200.8 0.2'],
            fillRule: 'evenodd' as const,
            viewBox: { x: 0, y: 0, width: 200, height: 700 },
            boundsInFontUnits: { minX: 0, minY: 0, maxX: 10, maxY: 10, width: 10, height: 10 },
            warnings: ['Path uses evenodd fill rule'],
          },
          metrics: {
            ...g.metrics,
            offsetX: 10.4,
            offsetY: -0.3,
          },
        };
      }
      if (g.id === fatha.id) {
        return {
          ...g,
          metrics: {
            ...g.metrics,
            advanceWidth: 250,
          },
        };
      }
      if (g.id === beh.id) {
        return {
          ...g,
          metrics: {
            ...g.metrics,
            leftSideBearing: 88,
          },
        };
      }
      if (g.id === teh.id) {
        return {
          ...g,
          metrics: {
            ...g.metrics,
            leftSideBearing: 10,
            lsbLink: { sourceGlyphId: beh.id, offset: 0 },
          },
        };
      }
      return g;
    }),
  };

  const { nextProject, report } = runBatchAutoFixOnProject(dirtyProject);

  assert.ok(report.fixedGlyphCount >= 3);
  assert.ok(report.closedContoursCount >= 1);
  assert.ok(report.roundedPathsCount >= 1);
  assert.ok(report.evenOddFixedCount >= 1);
  assert.ok(report.boundsNormalizedCount >= 1);
  assert.ok(report.markZeroAdvanceCount >= 1);
  assert.ok(report.metricsLinkedCount >= 1);

  const cleanedAlef = nextProject.glyphs.find((g) => g.id === alef.id)!;
  assert.equal(cleanedAlef.asset?.fillRule, 'nonzero');
  assert.ok(cleanedAlef.asset?.normalizedPathData[0].endsWith('Z'));
  assert.equal(cleanedAlef.metrics.offsetX, 10);
  assert.equal(cleanedAlef.metrics.offsetY, 0);
  assert.equal(cleanedAlef.status, 'needs_review');
  assert.equal(Math.round(cleanedAlef.asset!.boundsInFontUnits.width), 151);

  const cleanedFatha = nextProject.glyphs.find((g) => g.id === fatha.id)!;
  assert.equal(cleanedFatha.metrics.advanceWidth, 0);

  const cleanedTeh = nextProject.glyphs.find((g) => g.id === teh.id)!;
  assert.equal(cleanedTeh.metrics.leftSideBearing, 88);
});

test('batchAutoFix (BF2.1): normalizes drifted LSB/RSB even on glyphs with clean outlines', () => {
  const base = createStarterProject();
  const alef = base.glyphs.find((g) => g.productionName === 'alef')!;
  const project = {
    ...base,
    glyphs: base.glyphs.map((g) =>
      g.id === alef.id
        ? {
            ...g,
            status: 'ready' as const,
            asset: {
              id: 'clean_alef',
              originalFilename: 'alef.svg',
              importedAt: new Date().toISOString(),
              rawSvg: '',
              // Already CCW, closed, integer coordinates, nonzero fillRule
              normalizedPathData: ['M 80 0 L 200 0 L 200 700 L 80 700 Z'],
              fillRule: 'nonzero' as const,
              viewBox: { x: 0, y: 0, width: 1000, height: 1000 },
              boundsInFontUnits: { minX: 80, minY: 0, maxX: 200, maxY: 700, width: 120, height: 700 },
              warnings: [],
            },
            metrics: {
              ...g.metrics,
              offsetX: 0,
              offsetY: 0,
              scaleX: 1,
              scaleY: 1,
              advanceWidth: 280,
              // Intentionally drifted bearings (true LSB=80, true RSB=80)
              leftSideBearing: 12,
              rightSideBearing: 148,
            },
          }
        : g,
    ),
  };

  const { nextProject, report } = runBatchAutoFixOnProject(project);
  const fixedAlef = nextProject.glyphs.find((g) => g.id === alef.id)!;
  assert.equal(fixedAlef.metrics.leftSideBearing, 80);
  assert.equal(fixedAlef.metrics.rightSideBearing, 80);
  assert.ok(report.boundsNormalizedCount >= 1);
  assert.ok(report.fixedGlyphNames.includes('alef'));
});

test('specimenGenerator: builds valid dark/light SVG specimen and print HTML with waterfall and glyphs', () => {
  const baseProject = createStarterProject();
  const project = {
    ...baseProject,
    glyphs: baseProject.glyphs.map((g) =>
      g.productionName === 'alef'
        ? {
            ...g,
            status: 'ready' as const,
            asset: {
              id: 'spec_alef',
              originalFilename: 'alef.svg',
              importedAt: new Date().toISOString(),
              rawSvg: '',
              normalizedPathData: ['M 80 0 L 200 0 L 200 700 L 80 700 Z'],
              fillRule: 'nonzero' as const,
              viewBox: { x: 0, y: 0, width: 200, height: 700 },
              boundsInFontUnits: { minX: 80, minY: 0, maxX: 200, maxY: 700, width: 120, height: 700 },
              warnings: [],
            },
          }
        : g,
    ),
  };
  assert.deepEqual([...WATERFALL_SIZES], [12, 16, 20, 28, 36, 48, 64, 96]);

  const darkSvg = buildSpecimenSvgDocument(project, {
    sampleText: 'بسم الله الرحمن الرحيم',
    theme: 'dark',
  });
  assert.ok(darkSvg.startsWith('<?xml version="1.0"'));
  assert.ok(darkSvg.includes('<svg '));
  assert.ok(darkSvg.includes('</svg>'));
  assert.ok(darkSvg.includes('#14171C'));
  assert.ok(darkSvg.includes(project.metadata.familyName));
  assert.ok(darkSvg.includes('WATERFALL SPECIMEN'));
  assert.ok(darkSvg.includes('<path d='));

  const lightSvg = buildSpecimenSvgDocument(project, {
    sampleText: 'سلام ونور',
    theme: 'light',
  });
  assert.ok(lightSvg.includes('#FAF9F6'));

  const html = buildSpecimenPrintHtml(lightSvg, 'Test Specimen');
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(html.includes('@page'));
  assert.ok(html.includes('<svg '));

  const filename = buildSpecimenFilename(project, 'svg');
  assert.ok(filename.endsWith('-specimen.svg'));
});
