import type { Point2D } from '../../nodeToolEngine';
import type { LiveSpineStroke } from '../../types';
import { round2 } from '../vectorShapesAndPen';
import {
  LOCKED_CORNER_ARC_STEPS,
  buildCapPoints,
  computeOffsetPoint,
  dedupeRingPoints,
  polygonSignedArea,
  sampleEllipticalArc,
  samplePerpArc,
} from './liveSpineRingGeometry';
import {
  angleBetweenUnitVecs,
  computeSpineMaxHalfWidth,
  evalPreparedProfile,
  prepareProfileTables,
  sampleLiveSpine,
  type SampledSpinePoint,
} from './liveSpineSampling';

export interface ExpandLiveSpineRingsOptions {
  fastPreview?: boolean;
  /** Locks arc step counts, terminal points, and skips distance-based deduplication for Variable Font master compatibility. */
  topologyLock?: boolean;
  /** Optional shared centerline samples so all weight/contrast masters evaluate the exact same spine sample layout. */
  precomputedSamples?: readonly SampledSpinePoint[];
  /** Optional deterministic outer-rail selection for closed spines across masters. */
  outerRailPreference?: 'left' | 'right';
  /** Optional per-ring reversal booleans locked from the default master so non-default masters never flip index order. */
  ringReverseFlags?: readonly boolean[];
}

/**
 * Expands a `LiveSpineStroke` into closed boundary polygon ring(s):
 * - Open spine -> 1 CCW outer ring
 * - Closed spine -> CCW outer ring + CW inner counter ring (when non-degenerate)
 */
export function expandLiveSpineToRings(
  spine: LiveSpineStroke,
  options?: ExpandLiveSpineRingsOptions,
): Point2D[][] {
  if (spine.nodes.length < 2) return [];
  const fastPreview = Boolean(options?.fastPreview);
  const topologyLock = Boolean(options?.topologyLock);
  const lockedArcSteps = topologyLock ? LOCKED_CORNER_ARC_STEPS : undefined;
  const maxHalfWidth = topologyLock ? 48 : computeSpineMaxHalfWidth(spine);
  const samples =
    options?.precomputedSamples ??
    sampleLiveSpine(
      spine,
      fastPreview
        ? {
            maxFlatness: 0.9,
            maxSegmentLen: 26,
            maxTurnRad: 0.15,
            maxOffsetSagitta: 0.7,
            maxOuterChord: 24,
            maxHalfWidth,
            maxDepth: 7,
          }
        : {
            maxFlatness: 0.3,
            maxSegmentLen: 16,
            maxTurnRad: 0.08,
            maxOffsetSagitta: 0.18,
            maxOuterChord: 12,
            maxHalfWidth,
            maxDepth: 9,
          },
    );
  if (samples.length < 2) return [];

  const tables = prepareProfileTables(spine);
  const leftRail: Point2D[] = [];
  const rightRail: Point2D[] = [];
  const nearCuspTurnThreshold = fastPreview ? 0.18 : 0.11;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const prof = evalPreparedProfile(tables, s.u);
    const center: Point2D = { x: s.x, y: s.y };

    if (i > 0) {
      const prev = samples[i - 1];
      if (!prev.isCorner) {
        const prevTan: Point2D = { x: prev.tx, y: prev.ty };
        const curTan: Point2D = s.isCorner && s.tangentIn ? s.tangentIn : { x: s.tx, y: s.ty };
        const turnRad = angleBetweenUnitVecs(prevTan, curTan);
        if (turnRad > nearCuspTurnThreshold) {
          const cross = prevTan.x * curTan.y - prevTan.y * curTan.x;
          const midCenter: Point2D = { x: (prev.x + s.x) * 0.5, y: (prev.y + s.y) * 0.5 };
          const midProf = evalPreparedProfile(tables, (prev.u + s.u) * 0.5);
          const prevNL: Point2D = { x: -prevTan.y, y: prevTan.x };
          const curNL: Point2D = { x: -curTan.y, y: curTan.x };
          if (cross < -1e-4) {
            const arc =
              spine.mode === 'calligraphic'
                ? sampleEllipticalArc(
                    midCenter,
                    prevNL,
                    curNL,
                    false,
                    midProf.widthLeft * 2,
                    midProf.angleDeg,
                    midProf.contrast,
                    lockedArcSteps,
                    fastPreview,
                  )
                : samplePerpArc(
                    midCenter,
                    prevNL,
                    curNL,
                    midProf.widthLeft,
                    false,
                    lockedArcSteps,
                    fastPreview,
                    topologyLock,
                  );
            leftRail.push(...arc);
          } else if (cross > 1e-4) {
            const prevNR: Point2D = { x: -prevNL.x, y: -prevNL.y };
            const curNR: Point2D = { x: -curNL.x, y: -curNL.y };
            const arc =
              spine.mode === 'calligraphic'
                ? sampleEllipticalArc(
                    midCenter,
                    prevNR,
                    curNR,
                    true,
                    midProf.widthRight * 2,
                    midProf.angleDeg,
                    midProf.contrast,
                    lockedArcSteps,
                    fastPreview,
                  )
                : samplePerpArc(
                    midCenter,
                    prevNR,
                    curNR,
                    midProf.widthRight,
                    true,
                    lockedArcSteps,
                    fastPreview,
                    topologyLock,
                  );
            rightRail.push(...arc);
          }
        }
      }
    }

    if (s.isCorner && s.tangentIn && s.tangentOut) {
      const nInL: Point2D = { x: -s.tangentIn.y, y: s.tangentIn.x };
      const nOutL: Point2D = { x: -s.tangentOut.y, y: s.tangentOut.x };
      const nInR: Point2D = { x: -nInL.x, y: -nInL.y };
      const nOutR: Point2D = { x: -nOutL.x, y: -nOutL.y };

      const pInL = computeOffsetPoint(center, nInL, prof.widthLeft, spine.mode, prof.angleDeg, prof.contrast);
      const pOutL = computeOffsetPoint(center, nOutL, prof.widthLeft, spine.mode, prof.angleDeg, prof.contrast);
      const pInR = computeOffsetPoint(center, nInR, prof.widthRight, spine.mode, prof.angleDeg, prof.contrast);
      const pOutR = computeOffsetPoint(center, nOutR, prof.widthRight, spine.mode, prof.angleDeg, prof.contrast);

      const cross = s.tangentIn.x * s.tangentOut.y - s.tangentIn.y * s.tangentOut.x;
      const dotTurn = s.tangentIn.x * s.tangentOut.x + s.tangentIn.y * s.tangentOut.y;
      leftRail.push(pInL);
      rightRail.push(pInR);

      if (cross < -1e-4) {
        const arc =
          spine.mode === 'calligraphic'
            ? sampleEllipticalArc(
                center,
                nInL,
                nOutL,
                false,
                prof.widthLeft * 2,
                prof.angleDeg,
                prof.contrast,
                lockedArcSteps,
                fastPreview,
              )
            : samplePerpArc(
                center,
                nInL,
                nOutL,
                prof.widthLeft,
                false,
                lockedArcSteps,
                fastPreview,
                topologyLock,
              );
        leftRail.push(...arc);
      } else if (cross > 1e-4) {
        const arc =
          spine.mode === 'calligraphic'
            ? sampleEllipticalArc(
                center,
                nInR,
                nOutR,
                true,
                prof.widthRight * 2,
                prof.angleDeg,
                prof.contrast,
                lockedArcSteps,
                fastPreview,
              )
            : samplePerpArc(
                center,
                nInR,
                nOutR,
                prof.widthRight,
                true,
                lockedArcSteps,
                fastPreview,
                topologyLock,
              );
        rightRail.push(...arc);
      } else if (dotTurn < -0.5) {
        const arc =
          spine.mode === 'calligraphic'
            ? sampleEllipticalArc(
                center,
                nInR,
                nOutR,
                true,
                Math.max(prof.widthLeft, prof.widthRight) * 2,
                prof.angleDeg,
                prof.contrast,
                lockedArcSteps,
                fastPreview,
              )
            : samplePerpArc(
                center,
                nInR,
                nOutR,
                Math.max(prof.widthLeft, prof.widthRight),
                true,
                lockedArcSteps,
                fastPreview,
                topologyLock,
              );
        rightRail.push(...arc);
      }

      leftRail.push(pOutL);
      rightRail.push(pOutR);
    } else {
      const nL: Point2D = { x: s.nx, y: s.ny };
      const nR: Point2D = { x: -s.nx, y: -s.ny };
      leftRail.push(
        computeOffsetPoint(center, nL, prof.widthLeft, spine.mode, prof.angleDeg, prof.contrast),
      );
      rightRail.push(
        computeOffsetPoint(center, nR, prof.widthRight, spine.mode, prof.angleDeg, prof.contrast),
      );
    }
  }

  if (spine.closed) {
    if (topologyLock) {
      const lockedLeft = leftRail.map((p) => ({ x: round2(p.x), y: round2(p.y) }));
      const lockedRight = rightRail.map((p) => ({ x: round2(p.x), y: round2(p.y) }));
      const areaLeft = polygonSignedArea(lockedLeft);
      const areaRight = polygonSignedArea(lockedRight);
      const leftIsOuter =
        options?.outerRailPreference === 'left'
          ? true
          : options?.outerRailPreference === 'right'
            ? false
            : Math.abs(areaLeft) >= Math.abs(areaRight);
      const outer = leftIsOuter ? lockedLeft : lockedRight;
      const inner = leftIsOuter ? lockedRight : lockedLeft;
      const outerArea = leftIsOuter ? areaLeft : areaRight;
      const innerArea = leftIsOuter ? areaRight : areaLeft;
      const rings: Point2D[][] = [];
      if (outer.length >= 3) {
        const revOuter =
          options?.ringReverseFlags?.[0] !== undefined
            ? options.ringReverseFlags[0]
            : outerArea < 0;
        rings.push(revOuter ? [...outer].reverse() : outer);
      }
      if (inner.length >= 3) {
        const revInner =
          options?.ringReverseFlags?.[1] !== undefined
            ? options.ringReverseFlags[1]
            : innerArea > 0;
        rings.push(revInner ? [...inner].reverse() : inner);
      }
      return rings;
    }

    const cleanLeft = dedupeRingPoints(leftRail);
    const cleanRight = dedupeRingPoints(rightRail);
    const areaLeft = polygonSignedArea(cleanLeft);
    const areaRight = polygonSignedArea(cleanRight);
    const rings: Point2D[][] = [];
    if (Math.abs(areaLeft) >= Math.abs(areaRight)) {
      if (cleanLeft.length >= 3) {
        rings.push(areaLeft >= 0 ? cleanLeft : [...cleanLeft].reverse());
      }
      if (cleanRight.length >= 3 && Math.abs(areaRight) > 4) {
        rings.push(areaRight <= 0 ? cleanRight : [...cleanRight].reverse());
      }
    } else {
      if (cleanRight.length >= 3) {
        rings.push(areaRight >= 0 ? cleanRight : [...cleanRight].reverse());
      }
      if (cleanLeft.length >= 3 && Math.abs(areaLeft) > 4) {
        rings.push(areaLeft <= 0 ? cleanLeft : [...cleanLeft].reverse());
      }
    }
    return rings;
  }

  const first = samples[0];
  const last = samples[samples.length - 1];
  const firstProf = evalPreparedProfile(tables, first.u);
  const lastProf = evalPreparedProfile(tables, last.u);

  const endCap = buildCapPoints({
    style: spine.endCap,
    config: spine.endCapConfig,
    center: { x: last.x, y: last.y },
    outwardTangent: { x: last.tx, y: last.ty },
    fromPt: rightRail[rightRail.length - 1],
    toPt: leftRail[leftRail.length - 1],
    fromNormal: { x: -last.nx, y: -last.ny },
    toNormal: { x: last.nx, y: last.ny },
    profile: lastProf,
    mode: spine.mode,
    fastPreview,
    topologyLock,
  });

  const startCap = buildCapPoints({
    style: spine.startCap,
    config: spine.startCapConfig,
    center: { x: first.x, y: first.y },
    outwardTangent: { x: -first.tx, y: -first.ty },
    fromPt: leftRail[0],
    toPt: rightRail[0],
    fromNormal: { x: first.nx, y: first.ny },
    toNormal: { x: -first.nx, y: -first.ny },
    profile: firstProf,
    mode: spine.mode,
    fastPreview,
    topologyLock,
  });

  const rawCombined = [
    ...rightRail,
    ...endCap,
    ...[...leftRail].reverse(),
    ...startCap,
  ];
  const combined = topologyLock
    ? rawCombined.map((p) => ({ x: round2(p.x), y: round2(p.y) }))
    : dedupeRingPoints(rawCombined);
  if (combined.length < 3) return [];
  const area = polygonSignedArea(combined);
  const rev =
    topologyLock && options?.ringReverseFlags?.[0] !== undefined
      ? options.ringReverseFlags[0]
      : area < 0;
  return [rev ? [...combined].reverse() : combined];
}
