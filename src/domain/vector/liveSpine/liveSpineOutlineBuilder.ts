import type {
  EditableContour,
  EditableNode,
  Point2D,
} from '../../nodeToolEngine';
import type { LiveSpineStroke } from '../../types';
import { applyBooleanOpToGraph } from '../vectorBooleanOps';
import {
  computeContourSignedArea,
  inferNodeType,
  reverseEditableContour,
  round2,
} from '../vectorShapesAndPen';
import { simplifyContour } from '../vectorSimplify';
import {
  fitSynchronizedRingsToPathStrings,
  type SynchronizedFittedRingsResult,
} from './liveSpineMasterSync';
import { expandLiveSpineToRings } from './liveSpineRingExpander';
import {
  computeOffsetPoint,
  polygonSignedArea,
  ringHasSelfIntersection,
} from './liveSpineRingGeometry';
import {
  clampSpineNumber as clamp,
  computeSpineMaxHalfWidth,
  evalPreparedProfile,
  prepareProfileTables,
  sampleLiveSpine,
} from './liveSpineSampling';

function ringToRawContour(
  ring: readonly Point2D[],
  pathIndex: number,
  spineId: string,
  subIdx: number,
): EditableContour {
  const nodes: EditableNode[] = ring.map((pt, i) => ({
    id: `ls_${spineId}_${subIdx}_n${i}`,
    x: round2(pt.x),
    y: round2(pt.y),
    handleIn: null,
    handleOut: null,
    nodeType: 'corner',
  }));
  return {
    id: `contour_ls_${spineId}_${subIdx}`,
    pathIndex,
    subpathIndex: subIdx,
    closed: true,
    nodes,
  };
}

/**
 * Full commit-grade expansion of a `LiveSpineStroke` into clean, self-intersection-free,
 * cubic-Bézier-fitted `EditableContour[]` tagged with `layerMeta.sourceSpineId`.
 */
export function buildLiveSpineContours(
  spine: LiveSpineStroke,
  basePathIndex = 0,
  options?: { topologyLock?: boolean },
): EditableContour[] {
  const topologyLock = Boolean(options?.topologyLock);
  const rings = expandLiveSpineToRings(spine, { fastPreview: false, topologyLock });
  if (rings.length === 0) return [];

  if (topologyLock) {
    const synced = fitSynchronizedRingsToPathStrings({ single: rings }, 'single', {
      fitTolerance: Math.min(clamp(spine.fitTolerance ?? 0.85, 0.35, 12), 1.1),
      closedSpine: spine.closed,
    });
    const contours = synced.contoursByMaster.single ?? [];
    return contours.map((c, idx) => ({
      ...c,
      id: `contour_ls_${spine.id}_${idx}`,
      pathIndex: basePathIndex + idx,
      subpathIndex: 0,
      nodes: c.nodes.map((n, nIdx) => ({
        ...n,
        id: `ls_${spine.id}_${idx}_n${nIdx}`,
      })),
      layerMeta: {
        id: `layer_ls_${spine.id}_${idx}`,
        name: idx === 0 ? spine.name : `${spine.name} ${idx + 1}`,
        visible: spine.visible,
        locked: spine.locked,
        exportable: spine.exportable,
        sourceSpineId: spine.id,
      },
    }));
  }

  const safeTol = clamp(spine.fitTolerance ?? 0.85, 0.35, 12);
  const fitTol = Math.min(safeTol, 0.9);
  const fitted: EditableContour[] = [];

  for (let i = 0; i < rings.length; i += 1) {
    const ring = rings[i];
    if (ring.length < 3) continue;
    const isHole = spine.closed && i > 0;
    const raw = ringToRawContour(ring, basePathIndex + i, spine.id, i);

    let cleanedContours: EditableContour[] = [raw];
    if (ring.length <= 1600 && ringHasSelfIntersection(ring)) {
      const unionRes = applyBooleanOpToGraph(
        { contours: [raw], pathEntryCount: 1 },
        'union',
      );
      if (unionRes.changed && unionRes.graph.contours.length > 0) {
        cleanedContours = unionRes.graph.contours;
      } else if (isHole) {
        cleanedContours = [];
      }
    }

    for (let j = 0; j < cleanedContours.length; j += 1) {
      const candidate = cleanedContours[j];
      const simp = simplifyContour(candidate, fitTol, 36, { preserveLongStems: false });
      let contour = simp.contour;
      const area = computeContourSignedArea(contour);
      if (!Number.isFinite(area) || Math.abs(area) < (isHole ? 4 : 0.5)) {
        continue;
      }
      if (isHole && area > 0) {
        contour = reverseEditableContour(contour);
      } else if (!isHole && cleanedContours.length === 1 && area < 0) {
        contour = reverseEditableContour(contour);
      }

      const nextIdx = basePathIndex + fitted.length;
      const contourId = `contour_ls_${spine.id}_${fitted.length}`;
      const normalizedNodes = contour.nodes
        .filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y))
        .map((n, nIdx) => {
          const node: EditableNode = {
            ...n,
            id: `ls_${spine.id}_${fitted.length}_n${nIdx}`,
            x: round2(n.x),
            y: round2(n.y),
            handleIn:
              n.handleIn && Number.isFinite(n.handleIn.x) && Number.isFinite(n.handleIn.y)
                ? { x: round2(n.handleIn.x), y: round2(n.handleIn.y) }
                : null,
            handleOut:
              n.handleOut && Number.isFinite(n.handleOut.x) && Number.isFinite(n.handleOut.y)
                ? { x: round2(n.handleOut.x), y: round2(n.handleOut.y) }
                : null,
          };
          node.nodeType = inferNodeType(node);
          return node;
        });
      const hasCurve = normalizedNodes.some((n) => Boolean(n.handleIn || n.handleOut));
      if (normalizedNodes.length < (hasCurve ? 2 : 3)) {
        continue;
      }

      fitted.push({
        ...contour,
        id: contourId,
        pathIndex: nextIdx,
        subpathIndex: 0,
        closed: true,
        nodes: normalizedNodes,
        layerMeta: {
          id: `layer_ls_${spine.id}_${fitted.length}`,
          name:
            fitted.length === 0
              ? spine.name
              : `${spine.name} ${fitted.length + 1}`,
          visible: spine.visible,
          locked: spine.locked,
          exportable: spine.exportable,
          sourceSpineId: spine.id,
        },
      });
    }
  }

  return fitted;
}

/**
 * Expands a family of per-master `LiveSpineStroke` variants (sharing centerline structure
 * across weights/contrasts) into 100% topologically compatible normalized cubic SVG paths.
 */
export function expandLiveSpineMastersLocked(
  masterSpinesById: Record<string, LiveSpineStroke>,
  defaultMasterId: string,
  options?: { fitTolerance?: number; cornerAngleDeg?: number },
): SynchronizedFittedRingsResult {
  const masterIds = Object.keys(masterSpinesById);
  const defaultSpine = masterSpinesById[defaultMasterId];
  if (!defaultSpine || defaultSpine.nodes.length < 2) {
    const emptyPaths: Record<string, string[]> = {};
    const emptyContours: Record<string, EditableContour[]> = {};
    for (const id of masterIds) {
      emptyPaths[id] = [];
      emptyContours[id] = [];
    }
    return { pathStringsByMaster: emptyPaths, contoursByMaster: emptyContours };
  }

  let maxHalfWidth = 24;
  for (const id of masterIds) {
    const hw = computeSpineMaxHalfWidth(masterSpinesById[id]);
    if (hw > maxHalfWidth) maxHalfWidth = hw;
  }

  const sharedSamples = sampleLiveSpine(defaultSpine, {
    maxFlatness: 0.35,
    maxSegmentLen: 16,
    maxTurnRad: 0.085,
    maxOffsetSagitta: 0.22,
    maxOuterChord: 14,
    maxHalfWidth,
    maxDepth: 8,
  });

  const defaultRingsRaw = expandLiveSpineToRings(defaultSpine, {
    topologyLock: true,
    precomputedSamples: sharedSamples,
  });

  let outerRailPreference: 'left' | 'right' | undefined;
  let ringReverseFlags: boolean[] = [];

  if (defaultSpine.closed && sharedSamples.length >= 2) {
    const tables = prepareProfileTables(defaultSpine);
    const leftTest: Point2D[] = [];
    const rightTest: Point2D[] = [];
    for (const s of sharedSamples) {
      const prof = evalPreparedProfile(tables, s.u);
      leftTest.push(
        computeOffsetPoint({ x: s.x, y: s.y }, { x: s.nx, y: s.ny }, prof.widthLeft, defaultSpine.mode, prof.angleDeg, prof.contrast),
      );
      rightTest.push(
        computeOffsetPoint({ x: s.x, y: s.y }, { x: -s.nx, y: -s.ny }, prof.widthRight, defaultSpine.mode, prof.angleDeg, prof.contrast),
      );
    }
    const areaL = polygonSignedArea(leftTest);
    const areaR = polygonSignedArea(rightTest);
    const leftIsOuter = Math.abs(areaL) >= Math.abs(areaR);
    outerRailPreference = leftIsOuter ? 'left' : 'right';
    const outerArea = leftIsOuter ? areaL : areaR;
    const innerArea = leftIsOuter ? areaR : areaL;
    ringReverseFlags = [outerArea < 0, innerArea > 0];
  } else if (defaultRingsRaw.length > 0) {
    const unreversed = expandLiveSpineToRings(defaultSpine, {
      topologyLock: true,
      precomputedSamples: sharedSamples,
      ringReverseFlags: [false],
    });
    const rawArea = unreversed[0] ? polygonSignedArea(unreversed[0]) : 1;
    ringReverseFlags = [rawArea < 0];
  }

  const ringsByMaster: Record<string, Point2D[][]> = {};
  for (const id of masterIds) {
    ringsByMaster[id] = expandLiveSpineToRings(masterSpinesById[id], {
      topologyLock: true,
      precomputedSamples: sharedSamples,
      outerRailPreference,
      ringReverseFlags,
    });
  }

  return fitSynchronizedRingsToPathStrings(ringsByMaster, defaultMasterId, {
    fitTolerance:
      options?.fitTolerance ??
      Math.min(clamp(defaultSpine.fitTolerance ?? 0.9, 0.45, 12), 1.15),
    cornerAngleDeg: options?.cornerAngleDeg ?? 36,
    closedSpine: defaultSpine.closed,
  });
}
