import { EXACT_CONSTANTS } from '../data/units';
import type { Point2D } from '../types';
import { isPolygonSelfIntersecting, polygonArea2D } from './geometry';

export type NakshaScalePresetId = '16in_mile' | '64in_mile' | '32in_mile' | '1_4000' | '1_1000';
export type SheetRotation = 0 | 90 | 180 | 270;

export interface NakshaScalePreset {
  id: NakshaScalePresetId;
  label: string;
  labelHi: string;
  ratioLabel: string;
  description: string;
  descriptionHi: string;
  /** Exact real-world feet per 1 PDF physical point (where 72 pt = 1 inch) */
  feetPerPdfPt: number;
}

/**
 * Exact Bihar cadastral survey scales derived from physical PDF points (72 pt = 1 inch):
 * - 16" = 1 Mile (1:3960): 5280 / (16 * 72) = 330 / 72 = 4.5833333333 ft/pt
 * - 64" = 1 Mile (1:990):  5280 / (64 * 72) = 82.5 / 72 = 1.1458333333 ft/pt
 * - 32" = 1 Mile (1:1980): 5280 / (32 * 72) = 165 / 72 = 2.2916666667 ft/pt
 * - 1:4000 metric:         (4000 / 72) / 12 = 4.6296296296 ft/pt
 * - 1:1000 metric:         (1000 / 72) / 12 = 1.1574074074 ft/pt
 */
export const BIHAR_NAKSHA_SCALE_PRESETS: NakshaScalePreset[] = [
  {
    id: '16in_mile',
    label: '16" = 1 Mile (1:3960)',
    labelHi: '16" = 1 मील (1:3960)',
    ratioLabel: '1:3960',
    description: 'Standard Bihar farm / cadastral sheet',
    descriptionHi: 'मानक बिहार खेत / कैडस्ट्रल शीट',
    feetPerPdfPt: 330 / 72,
  },
  {
    id: '64in_mile',
    label: '64" = 1 Mile (1:990)',
    labelHi: '64" = 1 मील (1:990)',
    ratioLabel: '1:990',
    description: 'Bihar Abadi / Basti (village residential) sheet',
    descriptionHi: 'बिहार आबादी / बस्ती शीट',
    feetPerPdfPt: 82.5 / 72,
  },
  {
    id: '32in_mile',
    label: '32" = 1 Mile (1:1980)',
    labelHi: '32" = 1 मील (1:1980)',
    ratioLabel: '1:1980',
    description: 'Semi-urban / dense settlement sheet',
    descriptionHi: 'अर्ध-शहरी / सघन बसावट शीट',
    feetPerPdfPt: 165 / 72,
  },
  {
    id: '1_4000',
    label: '1:4000 (Metric Bar)',
    labelHi: '1:4000 (मीट्रिक पैमाना)',
    ratioLabel: '1:4000',
    description: 'Metric cadastral conversion scale bar',
    descriptionHi: 'मीट्रिक कैडस्ट्रल रूपांतरण स्केल',
    feetPerPdfPt: 4000 / 72 / 12,
  },
  {
    id: '1_1000',
    label: '1:1000 (Metric Abadi)',
    labelHi: '1:1000 (मीट्रिक आबादी)',
    ratioLabel: '1:1000',
    description: 'Metric Abadi / Basti scale bar',
    descriptionHi: 'मीट्रिक आबादी स्केल',
    feetPerPdfPt: 1000 / 72 / 12,
  },
];

export const DEFAULT_NAKSHA_PRESET_ID: NakshaScalePresetId = '16in_mile';

export function getNakshaScalePreset(id: NakshaScalePresetId): NakshaScalePreset {
  return BIHAR_NAKSHA_SCALE_PRESETS.find((p) => p.id === id) ?? BIHAR_NAKSHA_SCALE_PRESETS[0];
}

export interface NakshaPageScale {
  mode: 'preset' | 'calibrated';
  presetId: NakshaScalePresetId;
  /** Resolved scale factor: real-world feet per 1 document unit (PDF pt or image px) */
  feetPerDocUnit: number;
  /** Optional 2-point calibration metadata */
  calibration?: {
    p1: Point2D;
    p2: Point2D;
    realLengthValue: number;
    realLengthUnitId: string;
    realLengthFt: number;
    docDistance: number;
  };
}

export function createPresetPageScale(presetId: NakshaScalePresetId = DEFAULT_NAKSHA_PRESET_ID): NakshaPageScale {
  const preset = getNakshaScalePreset(presetId);
  return {
    mode: 'preset',
    presetId: preset.id,
    feetPerDocUnit: preset.feetPerPdfPt,
  };
}

/**
 * Pure 2-point calibration solver for PDFs and scanned Naksha images.
 */
export function calibrateScaleFromTwoPoints(
  p1: Point2D,
  p2: Point2D,
  realLengthValue: number,
  realLengthUnitId: string,
  unitFactorToFt: number,
  fallbackPresetId: NakshaScalePresetId = DEFAULT_NAKSHA_PRESET_ID
): NakshaPageScale | null {
  const docDistance = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (!Number.isFinite(docDistance) || docDistance < 1e-4) return null;
  if (!Number.isFinite(realLengthValue) || realLengthValue <= 0) return null;
  if (!Number.isFinite(unitFactorToFt) || unitFactorToFt <= 0) return null;

  const realLengthFt = realLengthValue * unitFactorToFt;
  return {
    mode: 'calibrated',
    presetId: fallbackPresetId,
    feetPerDocUnit: realLengthFt / docDistance,
    calibration: {
      p1: { x: p1.x, y: p1.y },
      p2: { x: p2.x, y: p2.y },
      realLengthValue,
      realLengthUnitId,
      realLengthFt,
      docDistance,
    },
  };
}

export function getPageScaleForIndex(
  pageScales: Record<number, NakshaPageScale>,
  pageIndex: number,
  docKind: 'pdf' | 'image',
  defaultPresetId: NakshaScalePresetId = DEFAULT_NAKSHA_PRESET_ID
): NakshaPageScale {
  const existing = pageScales[pageIndex];
  if (existing && Number.isFinite(existing.feetPerDocUnit) && existing.feetPerDocUnit > 0) {
    return existing;
  }
  if (docKind === 'image') {
    // Uncalibrated image fallback (user should calibrate with 2-point scale bar)
    return {
      mode: 'preset',
      presetId: defaultPresetId,
      feetPerDocUnit: 1,
    };
  }
  return createPresetPageScale(defaultPresetId);
}

export interface NakshaMeasurementMetrics {
  edgesFt: number[];
  perimeterFt: number;
  openPathFt: number;
  sqFt: number;
  sqM: number;
  dismil: number;
  acre: number;
  selfIntersecting: boolean;
  localPointsFt: Point2D[];
}

/**
 * Computes exact area, perimeter, open-path length, edge lengths, and local
 * feet coordinates from vertices stored in document coordinates (PDF pt or image px).
 */
export function calcNakshaDocMetrics(
  docPoints: Point2D[],
  feetPerDocUnit: number
): NakshaMeasurementMetrics {
  const safeFactor = Number.isFinite(feetPerDocUnit) && feetPerDocUnit > 0 ? feetPerDocUnit : 0;
  if (docPoints.length === 0 || safeFactor === 0) {
    return {
      edgesFt: [],
      perimeterFt: 0,
      openPathFt: 0,
      sqFt: 0,
      sqM: 0,
      dismil: 0,
      acre: 0,
      selfIntersecting: false,
      localPointsFt: [],
    };
  }

  const localPointsFt = docPoints.map((p) => ({
    x: p.x * safeFactor,
    y: p.y * safeFactor,
  }));

  const edgesFt: number[] = [];
  let openPathFt = 0;
  let perimeterFt = 0;

  for (let i = 0; i < localPointsFt.length; i++) {
    const a = localPointsFt[i];
    const b = localPointsFt[(i + 1) % localPointsFt.length];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (localPointsFt.length >= 2) {
      edgesFt.push(d);
      perimeterFt += d;
      if (i < localPointsFt.length - 1) openPathFt += d;
    }
  }

  if (localPointsFt.length === 2) {
    perimeterFt = openPathFt;
  }

  const selfIntersecting = localPointsFt.length >= 4 && isPolygonSelfIntersecting(localPointsFt);
  const sqFt = localPointsFt.length >= 3 && !selfIntersecting ? polygonArea2D(localPointsFt) : 0;

  return {
    edgesFt,
    perimeterFt,
    openPathFt,
    sqFt,
    sqM: sqFt * EXACT_CONSTANTS.SQM_PER_SQFT,
    dismil: sqFt / EXACT_CONSTANTS.SQFT_PER_DECIMAL,
    acre: sqFt / EXACT_CONSTANTS.SQFT_PER_ACRE,
    selfIntersecting,
    localPointsFt,
  };
}

/**
 * Clockwise display rotation helpers keeping traced coordinates locked in
 * unrotated document space (0..docW, 0..docH).
 */
export function getRotatedSize(docW: number, docH: number, rotation: SheetRotation): { width: number; height: number } {
  return rotation === 90 || rotation === 270
    ? { width: docH, height: docW }
    : { width: docW, height: docH };
}

export function docToDisplay(pt: Point2D, docW: number, docH: number, rotation: SheetRotation): Point2D {
  switch (rotation) {
    case 90:
      return { x: docH - pt.y, y: pt.x };
    case 180:
      return { x: docW - pt.x, y: docH - pt.y };
    case 270:
      return { x: pt.y, y: docW - pt.x };
    default:
      return { x: pt.x, y: pt.y };
  }
}

export function displayToDoc(pt: Point2D, docW: number, docH: number, rotation: SheetRotation): Point2D {
  switch (rotation) {
    case 90:
      return { x: pt.y, y: docH - pt.x };
    case 180:
      return { x: docW - pt.x, y: docH - pt.y };
    case 270:
      return { x: docW - pt.y, y: pt.x };
    default:
      return { x: pt.x, y: pt.y };
  }
}

export function formatFtAsKadi(feet: number): number {
  return feet / EXACT_CONSTANTS.FT_PER_KADI;
}

export function computeViewportRenderScale(
  fitScale: number,
  zoom: number,
  visCssW: number,
  visCssH: number,
  devicePixelRatio = 1,
  maxCanvasDim = 2048
): { effectiveDpr: number; pixelW: number; pixelH: number; renderScale: number } {
  const safeDpr = Math.max(1, Math.min(3, devicePixelRatio));
  const rawW = Math.max(1, visCssW * safeDpr);
  const rawH = Math.max(1, visCssH * safeDpr);
  const capRatio = Math.min(1, maxCanvasDim / Math.max(rawW, rawH));
  const effectiveDpr = safeDpr * capRatio;
  const pixelW = Math.max(1, Math.min(maxCanvasDim, Math.round(visCssW * effectiveDpr)));
  const pixelH = Math.max(1, Math.min(maxCanvasDim, Math.round(visCssH * effectiveDpr)));
  return {
    effectiveDpr,
    pixelW,
    pixelH,
    renderScale: fitScale * zoom * effectiveDpr,
  };
}

/**
 * Soft-clamps sheet pan offset so at least `minOverlapRatio` (default 25%) of
 * the stage overlaps the rendered sheet and users can never lose the Naksha off-screen.
 */
export function clampPanToBounds(
  stageW: number,
  stageH: number,
  baseCssW: number,
  baseCssH: number,
  zoom: number,
  pan: Point2D,
  minOverlapRatio = 0.25
): Point2D {
  const safeW = Math.max(1, stageW);
  const safeH = Math.max(1, stageH);
  const sheetW = Math.max(1, baseCssW * zoom);
  const sheetH = Math.max(1, baseCssH * zoom);

  const minOverlapX = Math.min(sheetW * 0.5, safeW * minOverlapRatio);
  const minOverlapY = Math.min(sheetH * 0.5, safeH * minOverlapRatio);

  const baseOriginX = (safeW - baseCssW) / 2;
  const baseOriginY = (safeH - baseCssH) / 2;

  const minOriginX = minOverlapX - sheetW;
  const maxOriginX = safeW - minOverlapX;
  const minOriginY = minOverlapY - sheetH;
  const maxOriginY = safeH - minOverlapY;

  const originX = Math.min(maxOriginX, Math.max(minOriginX, baseOriginX + pan.x));
  const originY = Math.min(maxOriginY, Math.max(minOriginY, baseOriginY + pan.y));

  return {
    x: originX - baseOriginX,
    y: originY - baseOriginY,
  };
}

/**
 * Anchors zooming around an arbitrary viewport pixel `(focalX, focalY)` so the
 * exact sheet coordinate beneath that pixel remains stationary across zoom changes.
 */
export function zoomAtViewportPoint(
  stageW: number,
  stageH: number,
  baseCssW: number,
  baseCssH: number,
  currentZoom: number,
  currentPan: Point2D,
  nextZoom: number,
  focalX: number,
  focalY: number,
  minZoom = 0.5,
  maxZoom = 14
): { zoom: number; pan: Point2D } {
  const safeCurZoom = Math.max(1e-4, currentZoom);
  const clampedNextZoom = Math.min(maxZoom, Math.max(minZoom, nextZoom));

  const baseOriginX = (stageW - baseCssW) / 2;
  const baseOriginY = (stageH - baseCssH) / 2;

  const originX = baseOriginX + currentPan.x;
  const originY = baseOriginY + currentPan.y;

  const localX = (focalX - originX) / safeCurZoom;
  const localY = (focalY - originY) / safeCurZoom;

  const newOriginX = focalX - localX * clampedNextZoom;
  const newOriginY = focalY - localY * clampedNextZoom;

  const rawPan = {
    x: newOriginX - baseOriginX,
    y: newOriginY - baseOriginY,
  };

  return {
    zoom: clampedNextZoom,
    pan: clampPanToBounds(stageW, stageH, baseCssW, baseCssH, clampedNextZoom, rawPan),
  };
}

