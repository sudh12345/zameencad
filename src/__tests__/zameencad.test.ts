import { describe, expect, it } from 'vitest';
import {
  BASE_AREA_UNITS,
  BASE_LENGTH_UNITS,
  BIHAR_UNIT_STANDARDS,
  DEFAULT_PREFERENCES,
  EXACT_CONSTANTS,
  formatSplitBreakdown,
  getActiveAreaUnits,
  getActiveBiharFactors,
  getActiveLengthUnits,
  getBiharLaggiFactors,
} from '../data/units';
import { localizeBreakdown, TRANSLATIONS } from '../data/i18n';
import { evaluateSafeExpression } from '../utils/calcParser';
import { validateBatwaraPartition } from '../utils/batwaraValidation';
import { exportPolygonsToDxf, parseDxfPolygons } from '../utils/dxf';
import { exportLocalPolygonToGeoJson, exportPlotsToGeoJson, parseGeoJsonPolygons } from '../utils/geojson';
import {
  createLandProject,
  duplicateLandProject,
  filterAndSortProjects,
  isValidLandProject,
} from '../utils/projects';
import {
  calcFourSidedPlot,
  calcHeronTriangle,
  calcLatLngPolygonMetrics,
  calcParallelPlot,
  calcRectangle,
  isPolygonConvex,
  isPolygonSelfIntersecting,
  polygonArea2D,
  splitPolygonByShares,
} from '../utils/geometry';
import { HEAVY_STORAGE_KEYS, migrateLegacyHeavyStores } from '../utils/idb';
import { computeScaledDimensions } from '../utils/image';
import {
  buildOverlayTransform,
  clampOverlayOpacity,
  computeInitialOverlayBounds,
  normalizeOverlayBounds,
  normalizeOverlayRotation,
} from '../utils/nakshaOverlay';
import {
  BIHAR_NAKSHA_SCALE_PRESETS,
  calcNakshaDocMetrics,
  calibrateScaleFromTwoPoints,
  clampPanToBounds,
  computeViewportRenderScale,
  createPresetPageScale,
  displayToDoc,
  docToDisplay,
  getNakshaScalePreset,
  getPageScaleForIndex,
  zoomAtViewportPoint,
} from '../utils/nakshaScale';
import { buildBackupPayload, parseBackupPayload, sanitizePreferences } from '../utils/storage';

describe('Bihar Unit Engine', () => {
  it('computes 5.5 Hath Patna standard exactly', () => {
    const f = getBiharLaggiFactors(5.5);
    expect(f.laggiFt).toBeCloseTo(8.25, 6);
    expect(f.dhur).toBeCloseTo(68.0625, 6);
    expect(f.kattha).toBeCloseTo(1361.25, 6);
    expect(f.bigha).toBeCloseTo(27225, 6);
    expect(f.kattha / EXACT_CONSTANTS.SQFT_PER_DECIMAL).toBeCloseTo(3.125, 6);
  });

  it('supports Mithila 1,760 and Tirhut 1,900 rounded belt presets plus exact ladder', () => {
    const mithila = getActiveBiharFactors({ ...DEFAULT_PREFERENCES, standardId: 'kattha_1760' });
    expect(mithila.kattha).toBe(1760);
    expect(mithila.dhur).toBe(88);
    expect(mithila.bigha).toBe(35200);

    const tirhut = getActiveBiharFactors({ ...DEFAULT_PREFERENCES, standardId: 'kattha_1900' });
    expect(tirhut.kattha).toBe(1900);
    expect(tirhut.dhur).toBe(95);
    expect(tirhut.bigha).toBe(38000);

    const exact625 = getActiveBiharFactors({ ...DEFAULT_PREFERENCES, standardId: 'laggi_6.25' });
    expect(exact625.kattha).toBeCloseTo(1757.8125, 4);

    const exact65 = getActiveBiharFactors({ ...DEFAULT_PREFERENCES, standardId: 'laggi_6.5' });
    expect(exact65.kattha).toBeCloseTo(1901.25, 4);
  });

  it('contains only Bihar units and Bihar survey length units', () => {
    const areaIds = Object.keys(BASE_AREA_UNITS);
    for (const removed of ['lecha', 'biswa', 'biswansi', 'guntha', 'cent', 'kanal', 'marla', 'ground']) {
      expect(areaIds).not.toContain(removed);
    }
    expect(areaIds).toEqual(expect.arrayContaining(['bigha', 'katha', 'dhur', 'dhurki', 'furki', 'kanwa', 'dismil', 'sqkadi']));

    const lengthIds = Object.keys(BASE_LENGTH_UNITS);
    expect(lengthIds).toEqual(expect.arrayContaining(['ft', 'kadi', 'jarib', 'hath', 'laggi', 'bitta', 'yard', 'm', 'inch', 'cm']));
    expect(BASE_LENGTH_UNITS.bitta.factorToFt).toBe(0.75);
    expect(BIHAR_UNIT_STANDARDS.length).toBe(14);
  });

  it('supports dual custom overrides (Kattha sq.ft and Laggi Hath) with Furki/Kanwa scaling', () => {
    const byKattha = { ...DEFAULT_PREFERENCES, customKatthaSqFt: 1600, customLaggiHath: null };
    const fK = getActiveBiharFactors(byKattha);
    expect(fK.kattha).toBe(1600);
    expect(fK.dhur).toBe(80);
    expect(fK.dhurki).toBe(4);
    expect(fK.furki).toBeCloseTo(0.2, 6);
    expect(fK.kanwa).toBe(100);

    const units = getActiveAreaUnits(byKattha);
    expect(units.find((u) => u.id === 'furki')?.factorToSqFt).toBeCloseTo(0.2, 6);
    expect(units.find((u) => u.id === 'kanwa')?.factorToSqFt).toBe(100);

    const lenUnits = getActiveLengthUnits({ ...DEFAULT_PREFERENCES, customLaggiHath: 7, customKatthaSqFt: null });
    expect(lenUnits.find((u) => u.id === 'laggi')?.factorToFt).toBe(10.5);
  });

  it('decomposes 4.8 Dismil and enforces carry-over rounding with zero 20 Dhur / 20 Kattha', () => {
    const sqFt48 = 4.8 * EXACT_CONSTANTS.SQFT_PER_DECIMAL; // 2090.88 sq.ft
    expect(formatSplitBreakdown(sqFt48, DEFAULT_PREFERENCES)).toBe('1 Kattha, 10 Dhur, 14.4 Dhurki');

    expect(formatSplitBreakdown(1361.24999, DEFAULT_PREFERENCES)).toBe('1 Kattha, 0 Dhur');
    expect(formatSplitBreakdown(27224.99999, DEFAULT_PREFERENCES)).toBe('1 Bigha, 0 Kattha, 0 Dhur');

    for (let sq = 0; sq <= 30000; sq += 68.0625 - 0.001) {
      const text = formatSplitBreakdown(sq, DEFAULT_PREFERENCES);
      expect(text).not.toMatch(/\b20 Dhur\b/);
      expect(text).not.toMatch(/\b20 Kattha\b/);
    }
  });
});

describe('Storage Migration & Backup Validation', () => {
  it('migrates legacy non-Bihar preferences cleanly', () => {
    const migrated = sanitizePreferences({
      country: 'India',
      stateId: 'assam',
      unitSizeId: 'laggi_6',
      selectedAreaUnitIds: ['lecha', 'biswa', 'dismil'],
      measuringUnitId: 'nonexistent',
      customKatthaSqFt: 1800,
      customLaggiHath: 6,
    });
    expect(migrated.standardId).toBe('laggi_6');
    expect(migrated.selectedAreaUnitIds).toEqual(['dismil']);
    expect(migrated.measuringUnitId).toBe('ft');
    // customKatthaSqFt takes precedence and clears customLaggiHath
    expect(migrated.customKatthaSqFt).toBe(1800);
    expect(migrated.customLaggiHath).toBeNull();
  });

  it('validates backup payload arrays strictly', () => {
    expect(parseBackupPayload('{bad json')).toBeNull();
    expect(parseBackupPayload(JSON.stringify({ format: 'wrong' }))).toBeNull();
    expect(parseBackupPayload(JSON.stringify({ format: 'zameencad_portable_project', plots: 'not-array' }))).toBeNull();

    const parsed = parseBackupPayload(
      JSON.stringify({
        format: 'zameencad_portable_project',
        preferences: { standardId: 'kattha_1760' },
        plots: [{ id: 'p1', name: 'Valid', areaSqFt: 1760 }, { bad: true }],
        batwaraProjects: [{ id: 'b1', name: 'B1', polygon: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }], shares: [] }],
        reports: [{ id: 'r1', title: 'R1', entries: [], maps: [] }],
        history: [{ id: 'h1', title: 'Calc', primaryResult: '1 Kattha' }],
      })
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.plots).toHaveLength(1);
    expect(parsed?.preferences.standardId).toBe('kattha_1760');
  });
});

describe('Safe Calculator Parser', () => {
  it('evaluates arithmetic, unicode operators, sqrt, percent, and parentheses', () => {
    expect(evaluateSafeExpression('(82.5 × 33) + √(1600)')).toBeCloseTo(2762.5, 6);
    expect(evaluateSafeExpression('100 ÷ 4 − 5')).toBe(20);
    expect(evaluateSafeExpression('200 + 10%')).toBeCloseTo(200.1, 6);
    expect(evaluateSafeExpression('√81')).toBe(9);
  });

  it('rejects division by zero, negative sqrt, and injected code', () => {
    expect(() => evaluateSafeExpression('10 / 0')).toThrow(/zero/i);
    expect(() => evaluateSafeExpression('sqrt(-4)')).toThrow(/negative/i);
    expect(() => evaluateSafeExpression('alert(1)')).toThrow();
    expect(() => evaluateSafeExpression('')).toThrow();
  });
});

describe('Geometry, WGS84 Open vs Closed Distance & Batwara CAD', () => {
  it('computes Heron, quad4, rectangle, and Amin parallel plots accurately', () => {
    expect(calcRectangle('82.5', '33', 1).sqFt).toBeCloseTo(2722.5, 6);
    expect(calcHeronTriangle('30', '40', '50', 1).sqFt).toBeCloseTo(600, 6);
    expect(calcFourSidedPlot('40', '30', '40', '30', '50', 'AC', 1).sqFt).toBeCloseTo(1200, 6);
    const amin = calcParallelPlot('80', '76', '40', '44', 1);
    expect(amin.sqFt).toBeCloseTo(3276, 6);
    expect(amin.warnings.length).toBeGreaterThan(0);
  });

  it('distinguishes open-path distance from closed-loop perimeter in WGS84 metrics', () => {
    const pts = [
      { lat: 25.5941, lng: 85.1376 },
      { lat: 25.5941, lng: 85.1376 + 100 / (111319.5 * Math.cos((25.5941 * Math.PI) / 180)) },
      { lat: 25.5941 + 100 / 110785, lng: 85.1376 + 100 / (111319.5 * Math.cos((25.5941 * Math.PI) / 180)) },
      { lat: 25.5941 + 100 / 110785, lng: 85.1376 },
    ];
    const m = calcLatLngPolygonMetrics(pts);
    expect(m.sqM).toBeGreaterThan(9950);
    expect(m.sqM).toBeLessThan(10050);
    // 4-sided 100m square: openPathM omits closing 4th edge (~300m vs ~400m)
    expect(m.openPathM).toBeGreaterThan(295);
    expect(m.openPathM).toBeLessThan(305);
    expect(m.perimeterM).toBeGreaterThan(395);
    expect(m.perimeterM).toBeLessThan(405);
    expect(m.perimeterM - m.openPathM).toBeGreaterThan(95);
  });

  it('detects convex, concave, and self-intersecting polygons', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const lShape = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 50, y: 50 },
      { x: 50, y: 100 },
      { x: 0, y: 100 },
    ];
    const bowtie = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    expect(isPolygonConvex(square)).toBe(true);
    expect(isPolygonConvex(lShape)).toBe(false);
    expect(isPolygonSelfIntersecting(bowtie)).toBe(true);
  });

  it('conserves total area and honors share ratios in Batwara CAD splits', () => {
    const poly = [
      { x: 0, y: 14 },
      { x: 148, y: 0 },
      { x: 162, y: 92 },
      { x: 10, y: 102 },
    ];
    const orig = polygonArea2D(poly);
    const split = splitPolygonByShares(poly, [2, 1, 1], 37, 8);
    const sum = split.areasSqFt.reduce((a, b) => a + b, 0) + split.roadAreaSqFt;
    expect(Math.abs(orig - sum)).toBeLessThan(0.05);
    expect(split.areasSqFt[0] / split.areasSqFt[1]).toBeCloseTo(2, 3);
    expect(split.areasSqFt[1] / split.areasSqFt[2]).toBeCloseTo(1, 3);
  });
});

describe('IndexedDB Legacy Migration', () => {
  it('migrates legacy reports and batwaraProjects from localStorage into IDB and clears heavy keys', async () => {
    const localMap = new Map<string, string>([
      [
        HEAVY_STORAGE_KEYS.reports,
        JSON.stringify([{ id: 'r1', title: 'Old Report', entries: [], maps: [] }]),
      ],
      [
        HEAVY_STORAGE_KEYS.batwara,
        JSON.stringify([
          {
            id: 'b1',
            name: 'Old Batwara',
            polygon: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }],
            shares: [],
          },
        ]),
      ],
    ]);
    const idbMap = new Map<string, unknown>();

    const res = await migrateLegacyHeavyStores({
      readLocal: (k) => localMap.get(k) ?? null,
      removeLocal: (k) => { localMap.delete(k); },
      readIdb: async <T,>(k: string) => idbMap.get(k) as T | undefined,
      writeIdb: async <T,>(k: string, v: T) => { idbMap.set(k, v); return true; },
    });

    expect(res.migratedReports).toBe(true);
    expect(res.migratedBatwara).toBe(true);
    expect(res.reports).toHaveLength(1);
    expect(res.batwaraProjects).toHaveLength(1);
    expect(localMap.has(HEAVY_STORAGE_KEYS.reports)).toBe(false);
    expect(localMap.has(HEAVY_STORAGE_KEYS.batwara)).toBe(false);
    expect(idbMap.get(HEAVY_STORAGE_KEYS.reports)).toHaveLength(1);
  });

  it('does not overwrite non-empty IndexedDB stores with legacy localStorage data', async () => {
    const localMap = new Map<string, string>([
      [HEAVY_STORAGE_KEYS.reports, JSON.stringify([{ id: 'old', title: 'Stale', entries: [], maps: [] }])],
    ]);
    const idbMap = new Map<string, unknown>([
      [HEAVY_STORAGE_KEYS.reports, [{ id: 'fresh', title: 'Newer IDB', entries: [], maps: [] }]],
    ]);

    const res = await migrateLegacyHeavyStores({
      readLocal: (k) => localMap.get(k) ?? null,
      removeLocal: (k) => { localMap.delete(k); },
      readIdb: async <T,>(k: string) => idbMap.get(k) as T | undefined,
      writeIdb: async <T,>(k: string, v: T) => { idbMap.set(k, v); return true; },
    });

    expect(res.migratedReports).toBe(false);
    expect(res.reports[0].id).toBe('fresh');
    expect(localMap.has(HEAVY_STORAGE_KEYS.reports)).toBe(false);
  });
});

describe('Naksha Overlay & Image Scaling Helpers', () => {
  it('clamps opacity, normalizes rotation, and normalizes swapped SW/NE bounds', () => {
    expect(clampOverlayOpacity(0.01)).toBe(0.1);
    expect(clampOverlayOpacity(1.4)).toBe(1);
    expect(clampOverlayOpacity(0.55)).toBe(0.55);

    expect(normalizeOverlayRotation(190)).toBe(-170);
    expect(normalizeOverlayRotation(-200)).toBe(160);
    expect(buildOverlayTransform(45)).toBe('rotate(45deg)');

    const box = normalizeOverlayBounds({ lat: 25.61, lng: 85.15 }, { lat: 25.58, lng: 85.12 });
    expect(box.south).toBe(25.58);
    expect(box.north).toBe(25.61);
    expect(box.west).toBe(85.12);
    expect(box.east).toBe(85.15);
  });

  it('fits initial overlay bounds centered inside viewport while preserving aspect ratio', () => {
    const view = { south: 25.59, north: 25.60, west: 85.13, east: 85.14 };
    const fitted = computeInitialOverlayBounds(view, 2000, 1000, 0.8);
    expect(fitted.south).toBeGreaterThan(view.south);
    expect(fitted.north).toBeLessThan(view.north);
    expect(fitted.west).toBeGreaterThan(view.west);
    expect(fitted.east).toBeLessThan(view.east);
    // Centered
    expect((fitted.south + fitted.north) / 2).toBeCloseTo(25.595, 5);
    expect((fitted.west + fitted.east) / 2).toBeCloseTo(85.135, 5);
  });

  it('scales oversized image dimensions proportionally without upscaling small scans', () => {
    expect(computeScaledDimensions(4000, 2000, 2000)).toEqual({ width: 2000, height: 1000, resized: true });
    expect(computeScaledDimensions(1200, 800, 1600)).toEqual({ width: 1200, height: 800, resized: false });
    expect(computeScaledDimensions(1000, 3000, 1500)).toEqual({ width: 500, height: 1500, resized: true });
  });
});

describe('Bilingual English / Hindi i18n Completeness', () => {
  it('has identical key sets and non-empty strings in EN and HI', () => {
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    const hiKeys = Object.keys(TRANSLATIONS.hi).sort();
    expect(hiKeys).toEqual(enKeys);
    for (const k of enKeys) {
      expect(TRANSLATIONS.en[k].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.hi[k].trim().length).toBeGreaterThan(0);
    }
  });

  it('localizes Bihar split breakdowns into Devanagari when lang is hi', () => {
    expect(localizeBreakdown('1 Bigha, 2 Kattha, 10 Dhur, 14.4 Dhurki', 'hi')).toBe(
      '1 बीघा, 2 कट्ठा, 10 धुर, 14.4 धुरकी'
    );
    expect(localizeBreakdown('1 Kattha, 5 Dhur', 'en')).toBe('1 Kattha, 5 Dhur');
  });
});

describe('Bihar Naksha PDF Scale Engine', () => {
  it('computes exact feetPerPdfPt for all 5 Bihar standard cadastral presets', () => {
    expect(BIHAR_NAKSHA_SCALE_PRESETS.length).toBe(5);
    expect(getNakshaScalePreset('16in_mile').feetPerPdfPt).toBeCloseTo(330 / 72, 10);
    expect(getNakshaScalePreset('64in_mile').feetPerPdfPt).toBeCloseTo(82.5 / 72, 10);
    expect(getNakshaScalePreset('32in_mile').feetPerPdfPt).toBeCloseTo(165 / 72, 10);
    expect(getNakshaScalePreset('1_4000').feetPerPdfPt).toBeCloseTo(4000 / 72 / 12, 10);
    expect(getNakshaScalePreset('1_1000').feetPerPdfPt).toBeCloseTo(1000 / 72 / 12, 10);
  });

  it('computes a 72pt × 72pt (1" × 1") square at 16" = 1 Mile as 108,900 sq.ft = 2.50 acres = 250 dismil', () => {
    const scale = createPresetPageScale('16in_mile');
    const squarePt = [
      { x: 0, y: 0 },
      { x: 72, y: 0 },
      { x: 72, y: 72 },
      { x: 0, y: 72 },
    ];
    const m = calcNakshaDocMetrics(squarePt, scale.feetPerDocUnit);
    expect(m.selfIntersecting).toBe(false);
    expect(m.sqFt).toBeCloseTo(108900, 4);
    expect(m.perimeterFt).toBeCloseTo(1320, 4);
    expect(m.acre).toBeCloseTo(2.5, 6);
    expect(m.dismil).toBeCloseTo(250, 4);
  });

  it('calibrates scale accurately from 2 points (144 pt spanning 10 Jarib = 660 ft)', () => {
    const cal = calibrateScaleFromTwoPoints(
      { x: 100, y: 200 },
      { x: 244, y: 200 },
      10,
      'jarib',
      EXACT_CONSTANTS.FT_PER_JARIB,
      '16in_mile'
    );
    expect(cal).not.toBeNull();
    expect(cal?.mode).toBe('calibrated');
    expect(cal?.feetPerDocUnit).toBeCloseTo(660 / 144, 10);
    expect(cal?.calibration?.realLengthFt).toBeCloseTo(660, 6);
    expect(cal?.calibration?.docDistance).toBeCloseTo(144, 6);
    // Rejects zero-length span
    expect(calibrateScaleFromTwoPoints({ x: 5, y: 5 }, { x: 5, y: 5 }, 10, 'ft', 1)).toBeNull();
  });

  it('persists independent scale state per sheet page index', () => {
    const pageScales = {
      0: createPresetPageScale('16in_mile'),
      1: createPresetPageScale('16in_mile'),
      2: createPresetPageScale('64in_mile'),
    };
    expect(getPageScaleForIndex(pageScales, 0, 'pdf').presetId).toBe('16in_mile');
    expect(getPageScaleForIndex(pageScales, 2, 'pdf').presetId).toBe('64in_mile');
    expect(getPageScaleForIndex(pageScales, 2, 'pdf').feetPerDocUnit).toBeCloseTo(82.5 / 72, 10);
    // Fallback for unvisited page
    expect(getPageScaleForIndex(pageScales, 3, 'pdf').presetId).toBe('16in_mile');
  });

  it('round-trips display/doc rotation transforms and caps viewport render dimensions at 2048px', () => {
    const docW = 1984;
    const docH = 2395;
    const pt = { x: 423.5, y: 981.2 };
    for (const rot of [0, 90, 180, 270] as const) {
      const disp = docToDisplay(pt, docW, docH, rot);
      const back = displayToDoc(disp, docW, docH, rot);
      expect(back.x).toBeCloseTo(pt.x, 6);
      expect(back.y).toBeCloseTo(pt.y, 6);
    }

    const capped = computeViewportRenderScale(0.3, 12, 1400, 900, 3, 2048);
    expect(capped.pixelW).toBeLessThanOrEqual(2048);
    expect(capped.pixelH).toBeLessThanOrEqual(2048);
  });

  it('keeps the focal document coordinate stationary under zoomAtViewportPoint across zooms and pan offsets', () => {
    const stageW = 900;
    const stageH = 600;
    const baseCssW = 480;
    const baseCssH = 580;

    const cases = [
      { curZoom: 1, pan: { x: 0, y: 0 }, nextZoom: 2.5, fx: 540, fy: 320 },
      { curZoom: 2.2, pan: { x: -120, y: -90 }, nextZoom: 5.5, fx: 380, fy: 260 },
      { curZoom: 4, pan: { x: -300, y: -250 }, nextZoom: 1.8, fx: 450, fy: 300 },
      { curZoom: 3, pan: { x: 40, y: -110 }, nextZoom: 9.0, fx: 620, fy: 410 },
    ];

    for (const c of cases) {
      const baseOriginX = (stageW - baseCssW) / 2;
      const baseOriginY = (stageH - baseCssH) / 2;
      const docXBefore = (c.fx - (baseOriginX + c.pan.x)) / c.curZoom;
      const docYBefore = (c.fy - (baseOriginY + c.pan.y)) / c.curZoom;

      const res = zoomAtViewportPoint(stageW, stageH, baseCssW, baseCssH, c.curZoom, c.pan, c.nextZoom, c.fx, c.fy);
      const docXAfter = (c.fx - (baseOriginX + res.pan.x)) / res.zoom;
      const docYAfter = (c.fy - (baseOriginY + res.pan.y)) / res.zoom;

      expect(docXAfter).toBeCloseTo(docXBefore, 5);
      expect(docYAfter).toBeCloseTo(docYBefore, 5);
    }
  });

  it('soft-clamps extreme pan offsets so at least 25% of the stage overlaps the sheet', () => {
    const stageW = 800;
    const stageH = 600;
    const baseCssW = 500;
    const baseCssH = 560;
    const zoom = 2;
    const clampedRight = clampPanToBounds(stageW, stageH, baseCssW, baseCssH, zoom, { x: 99999, y: 99999 });
    const originX = (stageW - baseCssW) / 2 + clampedRight.x;
    const originY = (stageH - baseCssH) / 2 + clampedRight.y;
    expect(originX).toBeLessThanOrEqual(stageW * 0.75 + 1e-6);
    expect(originY).toBeLessThanOrEqual(stageH * 0.75 + 1e-6);

    const clampedLeft = clampPanToBounds(stageW, stageH, baseCssW, baseCssH, zoom, { x: -99999, y: -99999 });
    const rightEdge = (stageW - baseCssW) / 2 + clampedLeft.x + baseCssW * zoom;
    const bottomEdge = (stageH - baseCssH) / 2 + clampedLeft.y + baseCssH * zoom;
    expect(rightEdge).toBeGreaterThanOrEqual(stageW * 0.25 - 1e-6);
    expect(bottomEdge).toBeGreaterThanOrEqual(stageH * 0.25 - 1e-6);
  });
});

describe('DXF R12 import/export interoperability', () => {
  it('round-trips a closed plot polygon while conserving exact area', () => {
    const plot = [
      { x: 0, y: 0 },
      { x: 82.5, y: 0 },
      { x: 82.5, y: 33 },
      { x: 0, y: 33 },
    ];
    const dxf = exportPolygonsToDxf(
      [{ name: 'Khesra_3118', layer: 'BOUNDARY', points: plot, closed: true, areaLabel: '2722.5 sqft', colorIndex: 3 }],
      'ft'
    );
    expect(dxf).toContain('AC1009');
    expect(dxf).toContain('POLYLINE');
    expect(dxf).toContain('SEQEND');

    const parsed = parseDxfPolygons(dxf, true);
    expect(parsed.length).toBe(1);
    expect(parsed[0].closed).toBe(true);
    expect(parsed[0].points.length).toBe(4);
    expect(polygonArea2D(parsed[0].points)).toBeCloseTo(2722.5, 2);
  });
});

describe('GeoJSON RFC 7946 import/export interoperability', () => {
  it('exports and re-imports lat/lng polygon features safely', () => {
    const fc = exportPlotsToGeoJson([
      {
        id: 'p1',
        name: 'Test Plot',
        source: 'satellite',
        createdAt: new Date().toISOString(),
        areaSqFt: 1361.25,
        perimeterFt: 150,
        latLngs: [
          { lat: 25.594, lng: 85.137 },
          { lat: 25.594, lng: 85.138 },
          { lat: 25.595, lng: 85.138 },
          { lat: 25.595, lng: 85.137 },
        ],
      },
    ]);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(1);

    const parsed = parseGeoJsonPolygons(JSON.stringify(fc));
    expect(parsed.length).toBe(1);
    expect(parsed[0].coordinates.length).toBeGreaterThanOrEqual(4);
    expect(parsed[0].name).toBe('Test Plot');
  });

  it('exports local CAD polygon GeoJSON and ignores malformed input', () => {
    const localFc = exportLocalPolygonToGeoJson(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 50 },
      ],
      { name: 'CAD Triangle' }
    );
    expect(localFc.features[0].geometry.type).toBe('Polygon');
    expect(parseGeoJsonPolygons('{not-valid-json')).toEqual([]);
  });
});

describe('Batwara partition reconciliation validator', () => {
  it('reconciles equal and road-deducted splits within ±0.05 sq.ft tolerance', () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 60 },
      { x: 0, y: 60 },
    ];
    const part = splitPolygonByShares(rect, [1, 1, 1], 0, 10);
    const report = validateBatwaraPartition(rect, part, 'equal', 100);
    expect(report.valid).toBe(true);
    expect(report.reconciled).toBe(true);
    expect(Math.abs(report.unassignedDiffSqFt)).toBeLessThanOrEqual(0.05);
    expect(report.roadAreaSqFt).toBeGreaterThan(0);
  });

  it('flags invalid percentage sums and self-intersecting polygons', () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 60 },
      { x: 0, y: 60 },
    ];
    const part = splitPolygonByShares(rect, [40, 40], 0, 0);
    const badPct = validateBatwaraPartition(rect, part, 'percent', 80);
    expect(badPct.invalidPercentages).toBe(true);
    expect(badPct.warningMessages.length).toBeGreaterThan(0);

    const bowtie = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    const badGeom = validateBatwaraPartition(bowtie, null, 'equal', 100);
    expect(badGeom.valid).toBe(false);
    expect(badGeom.hasSelfIntersection).toBe(true);
  });
});

describe('Projects management helpers', () => {
  it('creates, duplicates, validates, filters, and sorts land projects offline', () => {
    const p1 = createLandProject({
      name: 'Alpha Plot',
      district: 'Patna',
      mouza: 'Danapur',
      khesraNo: '3118',
      standardId: 'laggi_5.5',
    });
    const p2 = duplicateLandProject(p1);
    p2.archived = true;
    p2.name = 'Zeta Archived';

    expect(isValidLandProject(p1)).toBe(true);
    expect(isValidLandProject({ id: '', name: '' })).toBe(false);
    expect(p2.id).not.toBe(p1.id);

    expect(filterAndSortProjects([p1, p2], '', 'active', 'name').map((x) => x.id)).toEqual([p1.id]);
    expect(filterAndSortProjects([p1, p2], 'danapur', 'archived', 'name').map((x) => x.id)).toEqual([p2.id]);
    expect(filterAndSortProjects([p1, p2], '', 'all', 'name').map((x) => x.name)).toEqual(['Alpha Plot', 'Zeta Archived']);
  });
});

describe('Portable Backup v3 and v2 compatibility', () => {
  it('round-trips v3 backup with projects and migrates v2 backups without projects', () => {
    const p = createLandProject({ name: 'Backup Project', district: 'Darbhanga', standardId: 'kattha_1760' });
    const v3 = buildBackupPayload({
      preferences: DEFAULT_PREFERENCES,
      projects: [p],
      plots: [],
      batwaraProjects: [],
      reports: [],
      history: [],
    });
    expect(v3.version).toBe(3);
    const parsedV3 = parseBackupPayload(JSON.stringify(v3));
    expect(parsedV3?.projects?.length).toBe(1);
    expect(parsedV3?.projects?.[0].name).toBe('Backup Project');

    const v2Raw = JSON.stringify({
      format: 'zameencad_portable_project',
      version: 2,
      exportedAt: new Date().toISOString(),
      preferences: DEFAULT_PREFERENCES,
      plots: [],
      batwaraProjects: [],
      reports: [],
      history: [],
    });
    const parsedV2 = parseBackupPayload(v2Raw);
    expect(parsedV2).not.toBeNull();
    expect(parsedV2?.plots).toEqual([]);
  });
});



