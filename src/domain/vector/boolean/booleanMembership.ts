import type { EditableContour, Point2D } from '../../nodeToolEngine';
import { AREA_EPSILON, type BooleanOperationKind } from './booleanTypes';
import type { HighResContourPoly } from './planarSubdivision';
import {
  isPolygonStrictlyContained,
  pointWindingNumber,
  type SampledContourEntry,
} from './polygonPredicates';

export interface OperandGroup {
  outerIdx: number;
  holeIndices: number[];
}

export function buildOperandGroups(
  workingRaw: EditableContour[],
  polyEntries: SampledContourEntry[],
  rule: BooleanOperationKind | 'evenodd',
): OperandGroup[] {
  const operandGroups: OperandGroup[] = [];
  if (rule !== 'subtract' && rule !== 'intersect' && rule !== 'exclude') {
    return operandGroups;
  }
  if (workingRaw.length === 2) {
    operandGroups.push({ outerIdx: 0, holeIndices: [] });
    operandGroups.push({ outerIdx: 1, holeIndices: [] });
    return operandGroups;
  }

  const assignedAsHole = new Set<number>();
  const holesByParent = new Map<number, number[]>();
  for (let i = 0; i < polyEntries.length; i += 1) {
    const a = polyEntries[i];
    if (!a.bounds || a.poly.length < 3 || Math.abs(a.area) <= AREA_EPSILON) continue;
    let bestParent = -1;
    let bestParentAbsArea = Infinity;
    for (let j = 0; j < polyEntries.length; j += 1) {
      if (i === j) continue;
      const b = polyEntries[j];
      if (!b.bounds || b.poly.length < 3) continue;
      if (Math.abs(b.area) <= Math.abs(a.area) + AREA_EPSILON) continue;
      if (a.area * b.area >= 0) continue;
      if (
        Math.abs(b.area) < bestParentAbsArea &&
        isPolygonStrictlyContained(a.poly, a.bounds, b.poly, b.bounds)
      ) {
        bestParent = j;
        bestParentAbsArea = Math.abs(b.area);
      }
    }
    if (bestParent >= 0) {
      assignedAsHole.add(i);
      const list = holesByParent.get(bestParent) ?? [];
      list.push(i);
      holesByParent.set(bestParent, list);
    }
  }
  for (let i = 0; i < workingRaw.length; i += 1) {
    if (assignedAsHole.has(i)) continue;
    operandGroups.push({
      outerIdx: i,
      holeIndices: holesByParent.get(i) ?? [],
    });
  }
  return operandGroups;
}

export function createSolidMembershipClassifier(
  workingRaw: EditableContour[],
  contourPolysHighRes: HighResContourPoly[],
  operandGroups: OperandGroup[],
  rule: BooleanOperationKind | 'evenodd',
  groupRules?: Array<'nonzero' | 'evenodd'>,
): (pt: Point2D) => boolean {
  const isPointInContour = (pt: Point2D, k: number): boolean => {
    const c = contourPolysHighRes[k];
    if (
      pt.x < c.bounds.minX - 0.1 ||
      pt.x > c.bounds.maxX + 0.1 ||
      pt.y < c.bounds.minY - 0.1 ||
      pt.y > c.bounds.maxY + 0.1
    ) {
      return false;
    }
    return pointWindingNumber(pt.x, pt.y, c.poly) !== 0;
  };

  const isPointInOperandGroup = (pt: Point2D, grp: OperandGroup): boolean => {
    if (!isPointInContour(pt, grp.outerIdx)) return false;
    for (const hIdx of grp.holeIndices) {
      if (isPointInContour(pt, hIdx)) return false;
    }
    return true;
  };

  const computeEvenOddParity = (pt: Point2D): boolean => {
    let paritySum = 0;
    for (let k = 0; k < contourPolysHighRes.length; k += 1) {
      const c = contourPolysHighRes[k];
      if (
        pt.x < c.bounds.minX - 0.1 ||
        pt.x > c.bounds.maxX + 0.1 ||
        pt.y < c.bounds.minY - 0.1 ||
        pt.y > c.bounds.maxY + 0.1
      ) {
        continue;
      }
      paritySum += Math.abs(pointWindingNumber(pt.x, pt.y, c.poly));
    }
    return (paritySum & 1) === 1;
  };

  return (pt: Point2D): boolean => {
    if (groupRules) {
      for (let gIdx = 0; gIdx < groupRules.length; gIdx += 1) {
        let wnSum = 0;
        for (let k = 0; k < contourPolysHighRes.length; k += 1) {
          if (workingRaw[k].pathIndex !== gIdx) continue;
          const c = contourPolysHighRes[k];
          if (
            pt.x < c.bounds.minX - 0.1 ||
            pt.x > c.bounds.maxX + 0.1 ||
            pt.y < c.bounds.minY - 0.1 ||
            pt.y > c.bounds.maxY + 0.1
          ) {
            continue;
          }
          wnSum += pointWindingNumber(pt.x, pt.y, c.poly);
        }
        const gRule = groupRules[gIdx] ?? 'nonzero';
        if (gRule === 'evenodd' ? (Math.abs(wnSum) & 1) === 1 : wnSum !== 0) {
          return true;
        }
      }
      return false;
    }

    if (rule === 'subtract') {
      if (operandGroups.length < 2) return false;
      if (!isPointInOperandGroup(pt, operandGroups[0])) return false;
      for (let g = 1; g < operandGroups.length; g += 1) {
        if (isPointInOperandGroup(pt, operandGroups[g])) return false;
      }
      return true;
    }

    if (rule === 'intersect') {
      if (operandGroups.length < 2) return false;
      for (let g = 0; g < operandGroups.length; g += 1) {
        if (!isPointInOperandGroup(pt, operandGroups[g])) return false;
      }
      return true;
    }

    if (rule === 'exclude') {
      if (operandGroups.length >= 2) {
        let hitCount = 0;
        for (let g = 0; g < operandGroups.length; g += 1) {
          if (isPointInOperandGroup(pt, operandGroups[g])) hitCount += 1;
        }
        return (hitCount & 1) === 1;
      }
      return computeEvenOddParity(pt);
    }

    if (rule === 'evenodd') {
      return computeEvenOddParity(pt);
    }

    let score = 0;
    for (let k = 0; k < contourPolysHighRes.length; k += 1) {
      const c = contourPolysHighRes[k];
      if (
        pt.x < c.bounds.minX - 0.1 ||
        pt.x > c.bounds.maxX + 0.1 ||
        pt.y < c.bounds.minY - 0.1 ||
        pt.y > c.bounds.maxY + 0.1
      ) {
        continue;
      }
      if (pointWindingNumber(pt.x, pt.y, c.poly) !== 0) {
        score += c.role === 'counter' ? -1 : 1;
      }
    }
    return score > 0;
  };
}
