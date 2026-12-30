import type { Point2D } from '../types';
import { isPolygonConvex, isPolygonSelfIntersecting, polygonArea2D } from './geometry';
import type { BatwaraStripResult } from './geometry';

export const BATWARA_RECONCILE_TOLERANCE_SQFT = 0.05;

export interface BatwaraValidationReport {
  valid: boolean;
  reconciled: boolean;
  originalAreaSqFt: number;
  sumParcelsSqFt: number;
  roadAreaSqFt: number;
  unassignedDiffSqFt: number;
  toleranceSqFt: number;
  hasSelfIntersection: boolean;
  isConcave: boolean;
  hasZeroAreaParcel: boolean;
  invalidPercentages: boolean;
  impossibleSplit: boolean;
  errorMessages: string[];
  warningMessages: string[];
}

export function validateBatwaraPartition(
  polygon: Point2D[],
  partition: BatwaraStripResult | null,
  mode: 'equal' | 'ratio' | 'percent',
  percentSum: number,
  toleranceSqFt = BATWARA_RECONCILE_TOLERANCE_SQFT
): BatwaraValidationReport {
  const errorMessages: string[] = [];
  const warningMessages: string[] = [];

  const tooFewVertices = polygon.length < 3;
  const hasSelfIntersection = !tooFewVertices && isPolygonSelfIntersecting(polygon);
  const originalAreaSqFt = tooFewVertices || hasSelfIntersection ? 0 : polygonArea2D(polygon);
  const isConcave = !tooFewVertices && !hasSelfIntersection && !isPolygonConvex(polygon);

  if (tooFewVertices) {
    errorMessages.push('Parcel requires at least 3 corner vertices.');
  }
  if (hasSelfIntersection) {
    errorMessages.push('Polygon edges cross each other (self-intersecting geometry).');
  }
  if (originalAreaSqFt < 1e-3 && !tooFewVertices && !hasSelfIntersection) {
    errorMessages.push('Polygon has zero or degenerate area.');
  }
  if (isConcave) {
    warningMessages.push(
      'Concave (inward-bending) parcel detected. Half-plane clipping assumes convexity — verify resulting strip boundaries before finalizing.'
    );
  }

  const invalidPercentages = mode === 'percent' && Math.abs(percentSum - 100) > 0.01;
  if (invalidPercentages) {
    warningMessages.push(
      `Share percentages sum to ${percentSum.toFixed(2)}% (not 100%). Strips are normalized proportionally.`
    );
  }

  const sumParcelsSqFt = partition ? partition.areasSqFt.reduce((a, b) => a + b, 0) : 0;
  const roadAreaSqFt = partition ? partition.roadAreaSqFt : 0;
  const hasZeroAreaParcel = Boolean(partition && partition.areasSqFt.some((a) => a < 0.01));
  const impossibleSplit = Boolean(partition && (originalAreaSqFt > 0 && roadAreaSqFt >= originalAreaSqFt - 0.1));
  const unassignedDiffSqFt = Math.abs(originalAreaSqFt - (sumParcelsSqFt + roadAreaSqFt));
  const reconciled = Boolean(partition && unassignedDiffSqFt <= toleranceSqFt);

  if (impossibleSplit) {
    errorMessages.push('Passage / road deduction equals or exceeds total plot area.');
  } else if (hasZeroAreaParcel && partition) {
    warningMessages.push('One or more resulting parcels have near-zero area — check share weights or passage width.');
  }

  if (partition && !hasSelfIntersection && !reconciled && originalAreaSqFt > 0) {
    warningMessages.push(
      `Area reconciliation delta is ${unassignedDiffSqFt.toFixed(3)} sq.ft (tolerance ±${toleranceSqFt} sq.ft).`
    );
  }

  return {
    valid: errorMessages.length === 0,
    reconciled,
    originalAreaSqFt,
    sumParcelsSqFt,
    roadAreaSqFt,
    unassignedDiffSqFt,
    toleranceSqFt,
    hasSelfIntersection,
    isConcave,
    hasZeroAreaParcel,
    invalidPercentages,
    impossibleSplit,
    errorMessages,
    warningMessages,
  };
}
