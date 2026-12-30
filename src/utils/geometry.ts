import { EXACT_CONSTANTS } from '../data/units';
import type { LatLngPoint, Point2D } from '../types';

export class ValidationError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
  }
}

export interface ShapeCalcOutput {
  shape: 'rectangle' | 'square' | 'right' | 'heron' | 'parallel' | 'quad4';
  sqFt: number;
  perimeterFt: number;
  diagonalFt?: number;
  hypotenuseFt?: number;
  vertices: Array<{ x: number; y: number; label: string }>;
  sidesFt: number[];
  diagType?: 'AC' | 'BD';
  warnings: string[];
}

export function parsePos(raw: string | number, label: string): number {
  const s = String(raw).trim();
  if (!s) throw new ValidationError('REQUIRED', `Please enter ${label}.`);
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) throw new ValidationError('POSITIVE', `${label} must be greater than zero.`);
  if (n > 1e9) throw new ValidationError('TOO_LARGE', `${label} is unrealistically large.`);
  return n;
}

export function heronAreaRaw(a: number, b: number, c: number, prefix = ''): number {
  const p = prefix ? `${prefix}: ` : '';
  if (a + b <= c + 1e-12 || a + c <= b + 1e-12 || b + c <= a + 1e-12) {
    throw new ValidationError(
      'TRIANGLE_INEQUALITY',
      `${p}Invalid triangle sides — sum of any two sides must exceed the third.`
    );
  }
  const s = (a + b + c) / 2;
  const radicand = s * (s - a) * (s - b) * (s - c);
  if (radicand <= 1e-9 * s * s * s * s) {
    throw new ValidationError('DEGENERATE', `${p}Sides form a nearly flat line with zero practical area.`);
  }
  return Math.sqrt(radicand);
}

function triangleThirdVertex(a: number, b: number, c: number, sign = 1): Point2D {
  const x = (a * a + c * c - b * b) / (2 * a);
  const ySq = Math.max(0, c * c - x * x);
  return { x, y: sign * Math.sqrt(ySq) };
}

export function calcRectangle(length: string, width: string, factorToFt: number): ShapeCalcOutput {
  const lFt = parsePos(length, 'Length') * factorToFt;
  const wFt = parsePos(width, 'Width') * factorToFt;
  return {
    shape: 'rectangle',
    sqFt: lFt * wFt,
    perimeterFt: 2 * (lFt + wFt),
    diagonalFt: Math.hypot(lFt, wFt),
    sidesFt: [lFt, wFt, lFt, wFt],
    vertices: [
      { x: 0, y: 0, label: 'A' },
      { x: lFt, y: 0, label: 'B' },
      { x: lFt, y: wFt, label: 'C' },
      { x: 0, y: wFt, label: 'D' },
    ],
    warnings: [],
  };
}

export function calcSquare(side: string, factorToFt: number): ShapeCalcOutput {
  const sFt = parsePos(side, 'Side') * factorToFt;
  return {
    shape: 'square',
    sqFt: sFt * sFt,
    perimeterFt: 4 * sFt,
    diagonalFt: sFt * Math.SQRT2,
    sidesFt: [sFt, sFt, sFt, sFt],
    vertices: [
      { x: 0, y: 0, label: 'A' },
      { x: sFt, y: 0, label: 'B' },
      { x: sFt, y: sFt, label: 'C' },
      { x: 0, y: sFt, label: 'D' },
    ],
    warnings: [],
  };
}

export function calcRightTriangle(base: string, height: string, factorToFt: number): ShapeCalcOutput {
  const bFt = parsePos(base, 'Base') * factorToFt;
  const hFt = parsePos(height, 'Height') * factorToFt;
  const hyp = Math.hypot(bFt, hFt);
  return {
    shape: 'right',
    sqFt: 0.5 * bFt * hFt,
    perimeterFt: bFt + hFt + hyp,
    hypotenuseFt: hyp,
    sidesFt: [bFt, hyp, hFt],
    vertices: [
      { x: 0, y: hFt, label: 'A' },
      { x: bFt, y: hFt, label: 'B' },
      { x: 0, y: 0, label: 'C' },
    ],
    warnings: [],
  };
}

export function calcHeronTriangle(a: string, b: string, c: string, factorToFt: number): ShapeCalcOutput {
  const aFt = parsePos(a, 'Side A') * factorToFt;
  const bFt = parsePos(b, 'Side B') * factorToFt;
  const cFt = parsePos(c, 'Side C') * factorToFt;
  const sqFt = heronAreaRaw(aFt, bFt, cFt);
  const p2 = triangleThirdVertex(aFt, bFt, cFt, -1);
  return {
    shape: 'heron',
    sqFt,
    perimeterFt: aFt + bFt + cFt,
    sidesFt: [aFt, bFt, cFt],
    vertices: [
      { x: 0, y: 0, label: 'A' },
      { x: aFt, y: 0, label: 'B' },
      { x: p2.x, y: p2.y, label: 'C' },
    ],
    warnings: [],
  };
}

export function calcParallelPlot(
  north: string,
  south: string,
  east: string,
  west: string,
  factorToFt: number
): ShapeCalcOutput {
  const nFt = parsePos(north, 'North side') * factorToFt;
  const sFt = parsePos(south, 'South side') * factorToFt;
  const eFt = parsePos(east, 'East side') * factorToFt;
  const wFt = parsePos(west, 'West side') * factorToFt;
  const avgNS = (nFt + sFt) / 2;
  const avgEW = (eFt + wFt) / 2;
  const warnings = [
    'Amin average method approximates irregular plots and can overestimate skewed shapes. Prefer 4-Sided + Diagonal for higher accuracy.',
  ];
  const nsSkew = Math.abs(nFt - sFt) / avgNS;
  const ewSkew = Math.abs(eFt - wFt) / avgEW;
  if (nsSkew > 0.1 || ewSkew > 0.1) {
    warnings.push(
      `High skew detected (N/S diff ${(nsSkew * 100).toFixed(1)}%, E/W diff ${(ewSkew * 100).toFixed(1)}%). Measure a diagonal before finalizing.`
    );
  }
  const maxNS = Math.max(nFt, sFt);
  const offN = (maxNS - nFt) / 2;
  const offS = (maxNS - sFt) / 2;
  return {
    shape: 'parallel',
    sqFt: avgNS * avgEW,
    perimeterFt: nFt + sFt + eFt + wFt,
    sidesFt: [nFt, eFt, sFt, wFt],
    vertices: [
      { x: offN, y: 0, label: 'NW' },
      { x: offN + nFt, y: 0, label: 'NE' },
      { x: offS + sFt, y: avgEW, label: 'SE' },
      { x: offS, y: avgEW, label: 'SW' },
    ],
    warnings,
  };
}

export function calcFourSidedPlot(
  ab: string,
  bc: string,
  cd: string,
  da: string,
  diag: string,
  diagType: 'AC' | 'BD',
  factorToFt: number
): ShapeCalcOutput {
  const abFt = parsePos(ab, 'Side AB (North)') * factorToFt;
  const bcFt = parsePos(bc, 'Side BC (East)') * factorToFt;
  const cdFt = parsePos(cd, 'Side CD (South)') * factorToFt;
  const daFt = parsePos(da, 'Side DA (West)') * factorToFt;
  const dFt = parsePos(diag, `Diagonal ${diagType}`) * factorToFt;

  let t1: number;
  let t2: number;
  let vertices: Array<{ x: number; y: number; label: string }>;

  if (diagType === 'AC') {
    t1 = heronAreaRaw(abFt, bcFt, dFt, 'Triangle ABC');
    t2 = heronAreaRaw(cdFt, daFt, dFt, 'Triangle ACD');
    const B = triangleThirdVertex(dFt, bcFt, abFt, -1);
    const D = triangleThirdVertex(dFt, cdFt, daFt, 1);
    vertices = [
      { x: 0, y: 0, label: 'A' },
      { x: B.x, y: B.y, label: 'B' },
      { x: dFt, y: 0, label: 'C' },
      { x: D.x, y: D.y, label: 'D' },
    ];
  } else {
    t1 = heronAreaRaw(abFt, daFt, dFt, 'Triangle ABD');
    t2 = heronAreaRaw(bcFt, cdFt, dFt, 'Triangle BCD');
    const A = triangleThirdVertex(dFt, daFt, abFt, -1);
    const C = triangleThirdVertex(dFt, cdFt, bcFt, 1);
    vertices = [
      { x: A.x, y: A.y, label: 'A' },
      { x: 0, y: 0, label: 'B' },
      { x: C.x, y: C.y, label: 'C' },
      { x: dFt, y: 0, label: 'D' },
    ];
  }

  const total = t1 + t2;
  const aminApprox = ((abFt + cdFt) / 2) * ((bcFt + daFt) / 2);
  const warnings: string[] = [];
  if (total > 0) {
    const diffPct = (Math.abs(aminApprox - total) / total) * 100;
    if (diffPct > 5) {
      warnings.push(
        `Exact diagonal area differs by ${diffPct.toFixed(1)}% from the rough Amin average method — trust this diagonal method for skewed plots.`
      );
    }
  }
  return {
    shape: 'quad4',
    sqFt: total,
    perimeterFt: abFt + bcFt + cdFt + daFt,
    diagonalFt: dFt,
    diagType,
    sidesFt: [abFt, bcFt, cdFt, daFt],
    vertices,
    warnings,
  };
}

/* ================= WGS84 Ellipsoidal Tangent-Plane GPS (from KhetNaap) ================= */

const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);

export function wgs84EdgeMeters(p1: LatLngPoint, p2: LatLngPoint): number {
  const latMid = (((p1.lat + p2.lat) / 2) * Math.PI) / 180;
  const sinPhi = Math.sin(latMid);
  const denom = Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  const N = WGS84_A / denom;
  const M = (WGS84_A * (1 - WGS84_E2)) / (denom * denom * denom);
  const dN = (p2.lat - p1.lat) * ((M * Math.PI) / 180);
  const dE = (p2.lng - p1.lng) * ((N * Math.cos(latMid) * Math.PI) / 180);
  return Math.hypot(dN, dE);
}

export function projectLatLngToLocalFt(points: LatLngPoint[]): Point2D[] {
  if (points.length === 0) return [];
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lng0 = points.reduce((s, p) => s + p.lng, 0) / points.length;
  const phi0 = (lat0 * Math.PI) / 180;
  const sinPhi = Math.sin(phi0);
  const denom = Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  const N = WGS84_A / denom;
  const M = (WGS84_A * (1 - WGS84_E2)) / (denom * denom * denom);
  const mPerDegLat = (M * Math.PI) / 180;
  const mPerDegLng = (N * Math.cos(phi0) * Math.PI) / 180;

  return points.map((p) => ({
    x: (p.lng - lng0) * mPerDegLng * EXACT_CONSTANTS.FT_PER_M,
    y: -(p.lat - lat0) * mPerDegLat * EXACT_CONSTANTS.FT_PER_M,
  }));
}

function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const orient = (p: Point2D, q: Point2D, r: Point2D) =>
    (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

export function isPolygonSelfIntersecting(xy: Point2D[]): boolean {
  const n = xy.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a1 = xy[i];
    const a2 = xy[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = xy[j];
      const b2 = xy[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

export function isPolygonConvex(pts: Point2D[]): boolean {
  const n = pts.length;
  if (n < 3) return false;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const c = pts[(i + 2) % n];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) continue;
    const currSign = cross > 0 ? 1 : -1;
    if (sign === 0) sign = currSign;
    else if (currSign !== sign) return false;
  }
  return sign !== 0;
}

export function polygonArea2D(pts: Point2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function polygonPerimeter2D(pts: Point2D[]): number {
  if (pts.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}

export function polygonCentroid2D(pts: Point2D[]): Point2D {
  if (pts.length === 0) return { x: 0, y: 0 };
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const cross = p1.x * p2.y - p2.x * p1.y;
    a += cross;
    cx += (p1.x + p2.x) * cross;
    cy += (p1.y + p2.y) * cross;
  }
  if (Math.abs(a) < 1e-6) {
    return {
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

export function calcLatLngPolygonMetrics(points: LatLngPoint[]) {
  const edgesM: number[] = [];
  let perimeterM = 0;
  let openPathM = 0;
  for (let i = 0; i < points.length; i++) {
    if (points.length >= 2) {
      const next = (i + 1) % points.length;
      if (points.length === 2 && i === 1) break;
      const d = wgs84EdgeMeters(points[i], points[next]);
      edgesM.push(d);
      perimeterM += d;
      if (i < points.length - 1) openPathM += d;
    }
  }
  const localFt = projectLatLngToLocalFt(points);
  const selfIntersecting = isPolygonSelfIntersecting(localFt);
  const sqFt = points.length >= 3 && !selfIntersecting ? polygonArea2D(localFt) : 0;
  return {
    sqFt,
    sqM: sqFt * EXACT_CONSTANTS.SQM_PER_SQFT,
    perimeterM,
    perimeterFt: perimeterM * EXACT_CONSTANTS.FT_PER_M,
    openPathM,
    openPathFt: openPathM * EXACT_CONSTANTS.FT_PER_M,
    edgesM,
    localFt,
    selfIntersecting,
  };
}

/* ================= Batwara CAD Polygon Clipping & Binary-Search Solver ================= */

/**
 * Clips a polygon against half-plane dot(p, normal) <= d (Sutherland-Hodgman).
 * Works cleanly on convex plots and produces accurate strips for simple polygons.
 */
export function clipHalfPlane(poly: Point2D[], normal: Point2D, d: number, keepLess: boolean): Point2D[] {
  if (poly.length === 0) return [];
  const out: Point2D[] = [];
  const eps = 1e-9;
  const dist = (p: Point2D) => (p.x * normal.x + p.y * normal.y - d) * (keepLess ? 1 : -1);

  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const next = poly[(i + 1) % poly.length];
    const dc = dist(curr);
    const dn = dist(next);
    const cIn = dc <= eps;
    const nIn = dn <= eps;

    if (cIn && nIn) {
      out.push(next);
    } else if (cIn && !nIn) {
      const t = dc / (dc - dn);
      out.push({ x: curr.x + t * (next.x - curr.x), y: curr.y + t * (next.y - curr.y) });
    } else if (!cIn && nIn) {
      const t = dc / (dc - dn);
      out.push({ x: curr.x + t * (next.x - curr.x), y: curr.y + t * (next.y - curr.y) });
      out.push(next);
    }
  }
  return out;
}

export interface BatwaraStripResult {
  polygons: Point2D[][];
  roadPolygon: Point2D[] | null;
  areasSqFt: number[];
  roadAreaSqFt: number;
  cutPositions: number[];
}

/**
 * Splits a polygon into parallel strips along cut angle (degrees, 0 = vertical cuts along X axis)
 * matching exact requested share weights, with optional road/passage strip along one edge.
 */
export function splitPolygonByShares(
  inputPoly: Point2D[],
  weights: number[],
  angleDeg: number,
  roadWidthFt = 0
): BatwaraStripResult {
  if (inputPoly.length < 3 || weights.length === 0) {
    return { polygons: [], roadPolygon: null, areasSqFt: [], roadAreaSqFt: 0, cutPositions: [] };
  }

  const rad = (angleDeg * Math.PI) / 180;
  const normal: Point2D = { x: Math.cos(rad), y: Math.sin(rad) };
  const perp: Point2D = { x: -Math.sin(rad), y: Math.cos(rad) };

  let workPoly = inputPoly;
  let roadPolygon: Point2D[] | null = null;
  let roadAreaSqFt = 0;

  // Optional road strip along minimum perpendicular projection (top/edge passage)
  if (roadWidthFt > 0.25) {
    const minP = Math.min(...workPoly.map((p) => p.x * perp.x + p.y * perp.y));
    const maxP = Math.max(...workPoly.map((p) => p.x * perp.x + p.y * perp.y));
    if (roadWidthFt < (maxP - minP) * 0.45) {
      const cutD = minP + roadWidthFt;
      roadPolygon = clipHalfPlane(workPoly, perp, cutD, true);
      workPoly = clipHalfPlane(workPoly, perp, cutD, false);
      roadAreaSqFt = polygonArea2D(roadPolygon);
    }
  }

  const totalArea = polygonArea2D(workPoly);
  const weightSum = weights.reduce((s, w) => s + Math.max(0.0001, w), 0);
  if (totalArea <= 0 || weightSum <= 0) {
    return { polygons: [], roadPolygon, areasSqFt: [], roadAreaSqFt, cutPositions: [] };
  }

  const minN = Math.min(...workPoly.map((p) => p.x * normal.x + p.y * normal.y));
  const maxN = Math.max(...workPoly.map((p) => p.x * normal.x + p.y * normal.y));

  // Binary search each cumulative cut position
  const cutPositions: number[] = [];
  let cumulative = 0;
  for (let i = 0; i < weights.length - 1; i++) {
    cumulative += (Math.max(0.0001, weights[i]) / weightSum) * totalArea;
    let lo = cutPositions.length > 0 ? cutPositions[cutPositions.length - 1] : minN;
    let hi = maxN;
    for (let iter = 0; iter < 42; iter++) {
      const mid = (lo + hi) / 2;
      const leftArea = polygonArea2D(clipHalfPlane(workPoly, normal, mid, true));
      if (leftArea < cumulative) lo = mid;
      else hi = mid;
    }
    cutPositions.push((lo + hi) / 2);
  }

  const polygons: Point2D[][] = [];
  const areasSqFt: number[] = [];
  let remaining = workPoly;
  for (let i = 0; i < cutPositions.length; i++) {
    const d = cutPositions[i];
    const strip = clipHalfPlane(remaining, normal, d, true);
    remaining = clipHalfPlane(remaining, normal, d, false);
    polygons.push(strip);
    areasSqFt.push(polygonArea2D(strip));
  }
  polygons.push(remaining);
  areasSqFt.push(polygonArea2D(remaining));

  return { polygons, roadPolygon, areasSqFt, roadAreaSqFt, cutPositions };
}

export function normalizeSvgVertices(
  pts: Point2D[],
  width: number,
  height: number,
  pad: number
): { transform: (p: Point2D) => Point2D; scale: number } {
  if (pts.length === 0) {
    return { transform: (p) => p, scale: 1 };
  }
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const w = Math.max(1e-3, maxX - minX);
  const h = Math.max(1e-3, maxY - minY);
  const scale = Math.min((width - pad * 2) / w, (height - pad * 2) / h);
  const offX = (width - w * scale) / 2;
  const offY = (height - h * scale) / 2;
  return {
    scale,
    transform: (p: Point2D) => ({
      x: offX + (p.x - minX) * scale,
      y: offY + (p.y - minY) * scale,
    }),
  };
}
