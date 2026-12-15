import { resolveZoomAdaptiveGrid } from '../fontUnits';
import type {
  BoundingBox,
  FontMetrics,
  GlyphDefinition,
  Guide,
  SnapPreferences,
  SnapTarget,
} from '../types';
import {
  snapPointToAngledGuides,
  type AngledGuideSnapResult,
} from './angledGuides';
import {
  extractTransformedPathNodes,
  getTransformedGlyphBounds,
} from './workspaceViewport';

export const SNAP_TARGET_LABELS: Record<SnapTarget, string> = {
  anchors: 'Anchor Points',
  metrics: 'Baseline & Metrics',
  guides: 'User Guides',
  advance_width: 'Advance Width',
  side_bearings: 'Side Bearings',
  glyph_bounds: 'Glyph Bounds',
  smart_alignment: 'Smart Alignment',
  grid: 'Grid',
  nodes: 'Vector Nodes',
};

export interface SnapCandidate {
  axis: 'x' | 'y';
  value: number;
  target: SnapTarget;
  label: string;
  guideId?: string;
}

export interface SnapResult {
  snapped: boolean;
  value: number;
  delta: number;
  target: SnapTarget | null;
  label: string | null;
  guideLineValue: number | null;
  sourceProbeValue: number | null;
}

export function collectSnapCandidates(params: {
  fontMetrics: FontMetrics;
  glyph: GlyphDefinition;
  projectGuides: Guide[];
  snapPreferences: SnapPreferences;
  excludeSelfOutline?: boolean;
  excludeGuideId?: string;
}): { x: SnapCandidate[]; y: SnapCandidate[] } {
  const {
    fontMetrics,
    glyph,
    projectGuides,
    snapPreferences,
    excludeSelfOutline = false,
    excludeGuideId,
  } = params;

  const x: SnapCandidate[] = [];
  const y: SnapCandidate[] = [];

  // 1. Baseline & Global Metric Lines
  if (snapPreferences.targets.metrics) {
    y.push(
      { axis: 'y', value: fontMetrics.baseline, target: 'metrics', label: 'Baseline (0)' },
      {
        axis: 'y',
        value: fontMetrics.arabicBodyHeight,
        target: 'metrics',
        label: `Arabic Body (${fontMetrics.arabicBodyHeight})`,
      },
      {
        axis: 'y',
        value: fontMetrics.ascender,
        target: 'metrics',
        label: `Ascender (${fontMetrics.ascender})`,
      },
      {
        axis: 'y',
        value: fontMetrics.descender,
        target: 'metrics',
        label: `Descender (${fontMetrics.descender})`,
      },
      {
        axis: 'y',
        value: fontMetrics.topMarkZoneBottom,
        target: 'metrics',
        label: `Top Mark Bottom (${fontMetrics.topMarkZoneBottom})`,
      },
      {
        axis: 'y',
        value: fontMetrics.topMarkZoneTop,
        target: 'metrics',
        label: `Top Mark Top (${fontMetrics.topMarkZoneTop})`,
      },
      {
        axis: 'y',
        value: fontMetrics.bottomMarkZoneTop,
        target: 'metrics',
        label: `Bottom Mark Top (${fontMetrics.bottomMarkZoneTop})`,
      },
      {
        axis: 'y',
        value: fontMetrics.bottomMarkZoneBottom,
        target: 'metrics',
        label: `Bottom Mark Bottom (${fontMetrics.bottomMarkZoneBottom})`,
      },
      {
        axis: 'y',
        value: fontMetrics.capHeight,
        target: 'metrics',
        label: `Cap Height (${fontMetrics.capHeight})`,
      },
      {
        axis: 'y',
        value: fontMetrics.xHeight,
        target: 'metrics',
        label: `x-Height (${fontMetrics.xHeight})`,
      },
    );
  }

  // 2. Visible User Guides (Project + Glyph scope)
  if (snapPreferences.targets.guides) {
    const allGuides = [...projectGuides, ...glyph.guides];
    for (const g of allGuides) {
      if (!g.visible || g.id === excludeGuideId) continue;
      if (g.orientation === 'vertical') {
        x.push({
          axis: 'x',
          value: g.position,
          target: 'guides',
          label: g.label || `Guide (${Math.round(g.position)})`,
          guideId: g.id,
        });
      } else if (g.orientation === 'horizontal') {
        y.push({
          axis: 'y',
          value: g.position,
          target: 'guides',
          label: g.label || `Guide (${Math.round(g.position)})`,
          guideId: g.id,
        });
      }
    }
  }

  // 3. Advance Width Boundaries
  if (snapPreferences.targets.advance_width) {
    x.push(
      { axis: 'x', value: 0, target: 'advance_width', label: 'Origin (0)' },
      {
        axis: 'x',
        value: glyph.metrics.advanceWidth,
        target: 'advance_width',
        label: `Advance Width (${glyph.metrics.advanceWidth})`,
      },
    );
  }

  // 4. Side Bearing Boundaries
  if (snapPreferences.targets.side_bearings) {
    const lsbX = glyph.metrics.leftSideBearing;
    const rsbX = glyph.metrics.advanceWidth - glyph.metrics.rightSideBearing;
    x.push(
      {
        axis: 'x',
        value: lsbX,
        target: 'side_bearings',
        label: `LSB (${Math.round(lsbX)})`,
      },
      {
        axis: 'x',
        value: rsbX,
        target: 'side_bearings',
        label: `RSB Boundary (${Math.round(rsbX)})`,
      },
    );
  }

  // 5. Glyph Outline Bounds (skipped when transforming the outline itself)
  if (snapPreferences.targets.glyph_bounds && !excludeSelfOutline) {
    const b = getTransformedGlyphBounds(glyph);
    if (b) {
      x.push(
        { axis: 'x', value: b.minX, target: 'glyph_bounds', label: 'Outline Min X' },
        { axis: 'x', value: (b.minX + b.maxX) / 2, target: 'glyph_bounds', label: 'Outline Center X' },
        { axis: 'x', value: b.maxX, target: 'glyph_bounds', label: 'Outline Max X' },
      );
      y.push(
        { axis: 'y', value: b.minY, target: 'glyph_bounds', label: 'Outline Min Y' },
        { axis: 'y', value: (b.minY + b.maxY) / 2, target: 'glyph_bounds', label: 'Outline Center Y' },
        { axis: 'y', value: b.maxY, target: 'glyph_bounds', label: 'Outline Max Y' },
      );
    }
  }

  // 6. Anchor Points
  if (snapPreferences.targets.anchors) {
    for (const anchor of glyph.anchors) {
      x.push({
        axis: 'x',
        value: anchor.x,
        target: 'anchors',
        label: `Anchor ${anchor.name} X`,
      });
      y.push({
        axis: 'y',
        value: anchor.y,
        target: 'anchors',
        label: `Anchor ${anchor.name} Y`,
      });
    }
  }

  // 7. Vector Nodes (skipped when transforming the outline itself)
  if (snapPreferences.targets.nodes && !excludeSelfOutline) {
    const nodes = extractTransformedPathNodes(glyph);
    for (const n of nodes) {
      x.push({
        axis: 'x',
        value: n.x,
        target: 'nodes',
        label: `Node (${Math.round(n.x)}, ${Math.round(n.y)})`,
      });
      y.push({
        axis: 'y',
        value: n.y,
        target: 'nodes',
        label: `Node (${Math.round(n.x)}, ${Math.round(n.y)})`,
      });
    }
  }

  // 8. Smart Alignment & Equal-Distance Hints
  if (snapPreferences.targets.smart_alignment) {
    const awHalf = glyph.metrics.advanceWidth / 2;
    const bodyHalf = fontMetrics.arabicBodyHeight / 2;
    x.push({
      axis: 'x',
      value: awHalf,
      target: 'smart_alignment',
      label: `Advance Center (${Math.round(awHalf)})`,
    });
    y.push({
      axis: 'y',
      value: bodyHalf,
      target: 'smart_alignment',
      label: `Arabic Body Mid (${Math.round(bodyHalf)})`,
    });
  }

  return { x, y };
}

function getGridStep(snapPreferences: SnapPreferences, pixelsPerUnit: number): number {
  return resolveZoomAdaptiveGrid(
    snapPreferences.gridSpacing,
    snapPreferences.gridSubdivisions,
    pixelsPerUnit,
  ).effectiveSnapStep;
}

export function snapCoordinate(
  rawValue: number,
  axis: 'x' | 'y',
  candidates: { x: SnapCandidate[]; y: SnapCandidate[] },
  snapPreferences: SnapPreferences,
  pixelsPerUnit: number,
  altBypass = false,
): SnapResult {
  if (!snapPreferences.enabled || altBypass) {
    return {
      snapped: false,
      value: rawValue,
      delta: 0,
      target: null,
      label: null,
      guideLineValue: null,
      sourceProbeValue: null,
    };
  }

  const thresholdFontUnits = snapPreferences.tolerancePx / Math.max(0.01, pixelsPerUnit);
  const axisCandidates = axis === 'x' ? candidates.x : candidates.y;
  const gridStep = getGridStep(snapPreferences, pixelsPerUnit);

  for (const target of snapPreferences.priorityOrder) {
    if (!snapPreferences.targets[target]) continue;

    if (target === 'grid') {
      const snappedGrid = Math.round(rawValue / gridStep) * gridStep;
      const dist = Math.abs(snappedGrid - rawValue);
      if (dist <= thresholdFontUnits) {
        return {
          snapped: true,
          value: snappedGrid,
          delta: snappedGrid - rawValue,
          target: 'grid',
          label: `Grid (${Math.round(snappedGrid)})`,
          guideLineValue: snappedGrid,
          sourceProbeValue: rawValue,
        };
      }
      continue;
    }

    let best: SnapCandidate | null = null;
    let bestDist = Infinity;
    for (const c of axisCandidates) {
      if (c.target !== target) continue;
      const d = Math.abs(c.value - rawValue);
      if (d <= thresholdFontUnits && d < bestDist) {
        best = c;
        bestDist = d;
      }
    }

    if (best) {
      return {
        snapped: true,
        value: best.value,
        delta: best.value - rawValue,
        target: best.target,
        label: best.label,
        guideLineValue: best.value,
        sourceProbeValue: rawValue,
      };
    }
  }

  return {
    snapped: false,
    value: rawValue,
    delta: 0,
    target: null,
    label: null,
    guideLineValue: null,
    sourceProbeValue: null,
  };
}

export function snapBoundingBoxTranslation(params: {
  proposedOffsetX: number;
  proposedOffsetY: number;
  rawBounds: BoundingBox;
  scaleX: number;
  scaleY: number;
  candidates: { x: SnapCandidate[]; y: SnapCandidate[] };
  snapPreferences: SnapPreferences;
  pixelsPerUnit: number;
  altBypass?: boolean;
}): {
  offsetX: number;
  offsetY: number;
  snapX: SnapResult | null;
  snapY: SnapResult | null;
} {
  const {
    proposedOffsetX,
    proposedOffsetY,
    rawBounds,
    scaleX,
    scaleY,
    candidates,
    snapPreferences,
    pixelsPerUnit,
    altBypass = false,
  } = params;

  if (!snapPreferences.enabled || altBypass) {
    return {
      offsetX: proposedOffsetX,
      offsetY: proposedOffsetY,
      snapX: null,
      snapY: null,
    };
  }

  const rawMinX = Math.min(rawBounds.minX * scaleX, rawBounds.maxX * scaleX);
  const rawMaxX = Math.max(rawBounds.minX * scaleX, rawBounds.maxX * scaleX);
  const rawMinY = Math.min(rawBounds.minY * scaleY, rawBounds.maxY * scaleY);
  const rawMaxY = Math.max(rawBounds.minY * scaleY, rawBounds.maxY * scaleY);

  const xProbes = [
    rawMinX + proposedOffsetX,
    (rawMinX + rawMaxX) / 2 + proposedOffsetX,
    rawMaxX + proposedOffsetX,
  ];
  const yProbes = [
    rawMinY + proposedOffsetY,
    (rawMinY + rawMaxY) / 2 + proposedOffsetY,
    rawMaxY + proposedOffsetY,
  ];

  const pickBestSnap = (probes: number[], axis: 'x' | 'y'): SnapResult | null => {
    let chosen: SnapResult | null = null;
    let chosenPriorityIdx = Infinity;
    let chosenAbsDelta = Infinity;

    for (const p of probes) {
      const res = snapCoordinate(p, axis, candidates, snapPreferences, pixelsPerUnit, false);
      if (!res.snapped || !res.target) continue;
      const prioIdx = snapPreferences.priorityOrder.indexOf(res.target);
      const absDelta = Math.abs(res.delta);
      if (
        prioIdx < chosenPriorityIdx ||
        (prioIdx === chosenPriorityIdx && absDelta < chosenAbsDelta)
      ) {
        chosen = res;
        chosenPriorityIdx = prioIdx;
        chosenAbsDelta = absDelta;
      }
    }
    return chosen;
  };

  const snapX = pickBestSnap(xProbes, 'x');
  const snapY = pickBestSnap(yProbes, 'y');

  return {
    offsetX: proposedOffsetX + (snapX?.delta ?? 0),
    offsetY: proposedOffsetY + (snapY?.delta ?? 0),
    snapX,
    snapY,
  };
}

export interface SnapPoint2DResult {
  x: number;
  y: number;
  snapX: SnapResult | null;
  snapY: SnapResult | null;
  angledSnap: AngledGuideSnapResult | null;
}

/**
 * Snaps a 2D font-space point against axis-aligned snap candidates AND visible angled guides.
 * When an angled guide snaps and outranks (or fills in for) axis snaps, projects the point
 * cleanly onto the angled guide line.
 */
export function snapPoint2D(params: {
  rawX: number;
  rawY: number;
  candidates: { x: SnapCandidate[]; y: SnapCandidate[] };
  projectGuides: Guide[];
  glyphGuides: Guide[];
  snapPreferences: SnapPreferences;
  pixelsPerUnit: number;
  excludeGuideId?: string;
  altBypass?: boolean;
}): SnapPoint2DResult {
  const {
    rawX,
    rawY,
    candidates,
    projectGuides,
    glyphGuides,
    snapPreferences,
    pixelsPerUnit,
    excludeGuideId,
    altBypass = false,
  } = params;

  const sx = snapCoordinate(rawX, 'x', candidates, snapPreferences, pixelsPerUnit, altBypass);
  const sy = snapCoordinate(rawY, 'y', candidates, snapPreferences, pixelsPerUnit, altBypass);
  const angled = snapPointToAngledGuides({
    rawX,
    rawY,
    projectGuides,
    glyphGuides,
    snapPreferences,
    pixelsPerUnit,
    excludeGuideId,
    altBypass,
  });

  if (angled.snapped) {
    const guidesPrio = snapPreferences.priorityOrder.indexOf('guides');
    const xPrio = sx.snapped && sx.target ? snapPreferences.priorityOrder.indexOf(sx.target) : Infinity;
    const yPrio = sy.snapped && sy.target ? snapPreferences.priorityOrder.indexOf(sy.target) : Infinity;
    const axisBestPrio = Math.min(xPrio, yPrio);

    // Prefer angled guide projection when no axis snapped with higher priority than guides
    if (guidesPrio >= 0 && guidesPrio <= axisBestPrio) {
      return {
        x: angled.x,
        y: angled.y,
        snapX: null,
        snapY: null,
        angledSnap: angled,
      };
    }
  }

  return {
    x: sx.snapped ? sx.value : rawX,
    y: sy.snapped ? sy.value : rawY,
    snapX: sx.snapped ? sx : null,
    snapY: sy.snapped ? sy : null,
    angledSnap: null,
  };
}
