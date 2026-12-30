import type {
  BiharUnitStandard,
  CustomUnit,
  LengthUnitDefinition,
  UnitDefinition,
  UnitPreferences,
} from '../types';

/** Exact survey constants (international foot & Gunter's chain) */
export const EXACT_CONSTANTS = Object.freeze({
  FT_PER_M: 1 / 0.3048,
  M_PER_FT: 0.3048,
  FT_PER_YARD: 3,
  FT_PER_INCH: 1 / 12,
  FT_PER_CM: 1 / 30.48,
  FT_PER_BITTA: 0.75, // 1 Bitta = 9 inches = 0.75 ft (½ Hath)
  FT_PER_KADI: 0.66, // Gunter's link = 7.92 in; 100 kadi = 66 ft
  FT_PER_JARIB: 66, // Gunter's chain = 100 kadi = 22 yards
  FT_PER_HATH: 1.5, // 1 Hath (cubit) = 18 in = 1.5 ft
  SQFT_PER_SQM: 1 / (0.3048 * 0.3048),
  SQM_PER_SQFT: 0.3048 * 0.3048,
  SQFT_PER_SQYD: 9,
  SQFT_PER_DECIMAL: 435.6, // 1 Dismil = 1/100 Acre exact
  SQFT_PER_ACRE: 43560,
  SQM_PER_ARE: 100,
  SQM_PER_HECTARE: 10000,
  SQFT_PER_HECTARE: 10000 / (0.3048 * 0.3048),
  SQFT_PER_ARE: 100 / (0.3048 * 0.3048),
  SQFT_PER_SQKADI: 0.66 * 0.66, // 0.4356 sq.ft (1000 sq.kadi = 1 Dismil)
  DHUR_PER_KATTHA: 20,
  KATTHA_PER_BIGHA: 20,
  DHUR_PER_BIGHA: 400,
  DHURKI_PER_DHUR: 20,
  FURKI_PER_DHURKI: 20,
  KANWA_PER_KATTHA: 16,
  MIN_LAGGI_HATH: 1,
  MAX_LAGGI_HATH: 20,
  DEFAULT_LAGGI_HATH: 5.5,
  MIN_KATTHA_SQFT: 100,
  MAX_KATTHA_SQFT: 20000,
});

export function katthaFromLaggiHath(hath: number): number {
  const laggiFt = hath * EXACT_CONSTANTS.FT_PER_HATH;
  return laggiFt * laggiFt * EXACT_CONSTANTS.DHUR_PER_KATTHA;
}

export function getBiharLaggiFactors(laggiHath: number) {
  const safeHath = Number.isFinite(laggiHath)
    ? Math.min(EXACT_CONSTANTS.MAX_LAGGI_HATH, Math.max(EXACT_CONSTANTS.MIN_LAGGI_HATH, laggiHath))
    : EXACT_CONSTANTS.DEFAULT_LAGGI_HATH;
  const laggiFt = safeHath * EXACT_CONSTANTS.FT_PER_HATH;
  const dhur = laggiFt * laggiFt;
  const kattha = dhur * EXACT_CONSTANTS.DHUR_PER_KATTHA;
  const bigha = kattha * EXACT_CONSTANTS.KATTHA_PER_BIGHA;
  const dhurki = dhur / EXACT_CONSTANTS.DHURKI_PER_DHUR;
  const furki = dhurki / EXACT_CONSTANTS.FURKI_PER_DHURKI;
  const kanwa = kattha / EXACT_CONSTANTS.KANWA_PER_KATTHA;
  return {
    laggiHath: safeHath,
    laggiFt,
    bigha,
    kattha,
    dhur,
    dhurki,
    furki,
    kanwa,
    isCustomKattha: false,
  };
}

export function getBiharFactorsFromKatthaSqFt(katthaSqFt: number) {
  const safeKattha = Number.isFinite(katthaSqFt)
    ? Math.min(EXACT_CONSTANTS.MAX_KATTHA_SQFT, Math.max(EXACT_CONSTANTS.MIN_KATTHA_SQFT, katthaSqFt))
    : katthaFromLaggiHath(EXACT_CONSTANTS.DEFAULT_LAGGI_HATH);
  const dhur = safeKattha / EXACT_CONSTANTS.DHUR_PER_KATTHA;
  const bigha = safeKattha * EXACT_CONSTANTS.KATTHA_PER_BIGHA;
  const dhurki = dhur / EXACT_CONSTANTS.DHURKI_PER_DHUR;
  const furki = dhurki / EXACT_CONSTANTS.FURKI_PER_DHURKI;
  const kanwa = safeKattha / EXACT_CONSTANTS.KANWA_PER_KATTHA;
  const laggiFt = Math.sqrt(dhur);
  const laggiHath = laggiFt / EXACT_CONSTANTS.FT_PER_HATH;
  return {
    laggiHath,
    laggiFt,
    bigha,
    kattha: safeKattha,
    dhur,
    dhurki,
    furki,
    kanwa,
    isCustomKattha: true,
  };
}

export const BIHAR_UNIT_STANDARDS: BiharUnitStandard[] = [
  // Popular District / Belt Standards
  {
    id: 'laggi_5.5',
    group: 'popular',
    label: '5.5 Hath (8.25 ft) · 1,361.25 sq.ft',
    shortLabel: '5.5H · Patna',
    regionHint: 'Patna / Bihar standard (3.125 Dismil)',
    laggiHath: 5.5,
    katthaSqFt: katthaFromLaggiHath(5.5),
  },
  {
    id: 'kattha_1760',
    group: 'popular',
    label: '1,760 sq.ft Kattha (~6.25 Hath · 88/Dhur)',
    shortLabel: '1,760 · Mithila',
    regionHint: 'Mithila / Darbhanga / Madhubani',
    fixedKatthaSqFt: 1760,
    katthaSqFt: 1760,
  },
  {
    id: 'kattha_1900',
    group: 'popular',
    label: '1,900 sq.ft Kattha (~6.5 Hath · 95/Dhur)',
    shortLabel: '1,900 · Tirhut',
    regionHint: 'Tirhut / Muzaffarpur / Vaishali',
    fixedKatthaSqFt: 1900,
    katthaSqFt: 1900,
  },
  {
    id: 'laggi_6',
    group: 'popular',
    label: '6 Hath (9.00 ft) · 1,620 sq.ft',
    shortLabel: '6H · Bhojpur',
    regionHint: 'Bhojpur / Saran / Siwan',
    laggiHath: 6,
    katthaSqFt: katthaFromLaggiHath(6),
  },
  {
    id: 'laggi_5',
    group: 'popular',
    label: '5 Hath (7.50 ft) · 1,125 sq.ft',
    shortLabel: '5H · Seemanchal',
    regionHint: 'Seemanchal / Kosi',
    laggiHath: 5,
    katthaSqFt: katthaFromLaggiHath(5),
  },
  {
    id: 'laggi_4',
    group: 'popular',
    label: '4 Hath (6.00 ft) · 720 sq.ft',
    shortLabel: '4H · Small',
    regionHint: 'Small laggi pockets',
    laggiHath: 4,
    katthaSqFt: katthaFromLaggiHath(4),
  },

  // Full Exact Laggi Formula Ladder: (hath × 1.5)² × 20
  ...[4.5, 6.25, 6.5, 7, 7.5, 8, 8.5, 9].map((hath): BiharUnitStandard => {
    const k = katthaFromLaggiHath(hath);
    const ft = hath * EXACT_CONSTANTS.FT_PER_HATH;
    return {
      id: `laggi_${hath}`,
      group: 'ladder',
      label: `${hath} Hath (${ft.toFixed(2)} ft) · ${Number(k.toFixed(2)).toLocaleString('en-IN')} sq.ft`,
      shortLabel: `${hath}H Exact`,
      regionHint: `Exact formula: (${hath} × 1.5)² × 20`,
      laggiHath: hath,
      katthaSqFt: k,
    };
  }),
];

export const BIHAR_SPLIT_CHAIN = {
  labels: ['Bigha', 'Kattha', 'Dhur', 'Dhurki'],
  unitIds: ['bigha', 'katha', 'dhur', 'dhurki'],
} as const;

export const BIHAR_AREA_UNIT_ORDER = [
  'bigha',
  'katha',
  'dhur',
  'dhurki',
  'furki',
  'kanwa',
  'dismil',
  'acre',
  'hectare',
  'are',
  'sqft',
  'sqm',
  'sqyd',
  'sqkadi',
] as const;

export const BASE_AREA_UNITS: Record<string, UnitDefinition> = {
  bigha: { id: 'bigha', label: 'Bigha', shortLabel: 'Bigha', factorToSqFt: 27225 },
  katha: { id: 'katha', label: 'Kattha', shortLabel: 'Kattha', factorToSqFt: 1361.25 },
  dhur: { id: 'dhur', label: 'Dhur', shortLabel: 'Dhur', factorToSqFt: 68.0625 },
  dhurki: { id: 'dhurki', label: 'Dhurki (1/20 Dhur)', shortLabel: 'Dhurki', factorToSqFt: 3.403125 },
  furki: { id: 'furki', label: 'Furki (1/20 Dhurki)', shortLabel: 'Furki', factorToSqFt: 0.17015625 },
  kanwa: { id: 'kanwa', label: 'Kanwa (1/16 Kattha)', shortLabel: 'Kanwa', factorToSqFt: 85.078125 },
  dismil: { id: 'dismil', label: 'Dismil (Decimal)', shortLabel: 'Dismil', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_DECIMAL },
  acre: { id: 'acre', label: 'Acre', shortLabel: 'Acre', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_ACRE },
  hectare: { id: 'hectare', label: 'Hectare', shortLabel: 'Ha', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_HECTARE },
  are: { id: 'are', label: 'Are', shortLabel: 'Are', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_ARE },
  sqft: { id: 'sqft', label: 'Sq. Ft', shortLabel: 'Sq.ft', factorToSqFt: 1 },
  sqm: { id: 'sqm', label: 'Sq. Meter', shortLabel: 'Sq.Mtr', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_SQM },
  sqyd: { id: 'sqyd', label: 'Sq. Yard (Gaj)', shortLabel: 'Sq.Yd', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_SQYD },
  sqkadi: { id: 'sqkadi', label: 'Sq. Kadi (Link²)', shortLabel: 'Sq.Kadi', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_SQKADI },
};

export const BASE_LENGTH_UNITS: Record<string, LengthUnitDefinition> = {
  ft: { id: 'ft', label: 'Feet (ft)', shortLabel: 'ft', factorToFt: 1 },
  kadi: { id: 'kadi', label: 'Kadi / Link (0.66 ft)', shortLabel: 'kadi', factorToFt: EXACT_CONSTANTS.FT_PER_KADI },
  jarib: { id: 'jarib', label: 'Jarib / Chain (66 ft)', shortLabel: 'jarib', factorToFt: EXACT_CONSTANTS.FT_PER_JARIB },
  hath: { id: 'hath', label: 'Hath / Cubit (1.5 ft)', shortLabel: 'hath', factorToFt: EXACT_CONSTANTS.FT_PER_HATH },
  laggi: { id: 'laggi', label: 'Laggi (dynamic)', shortLabel: 'laggi', factorToFt: 8.25 },
  bitta: { id: 'bitta', label: 'Bitta / Span (0.75 ft)', shortLabel: 'bitta', factorToFt: EXACT_CONSTANTS.FT_PER_BITTA },
  yard: { id: 'yard', label: 'Yard / Gaj (3 ft)', shortLabel: 'yd', factorToFt: EXACT_CONSTANTS.FT_PER_YARD },
  m: { id: 'm', label: 'Meter (m)', shortLabel: 'm', factorToFt: EXACT_CONSTANTS.FT_PER_M },
  inch: { id: 'inch', label: 'Inch (in)', shortLabel: 'in', factorToFt: EXACT_CONSTANTS.FT_PER_INCH },
  cm: { id: 'cm', label: 'Centimeter (cm)', shortLabel: 'cm', factorToFt: EXACT_CONSTANTS.FT_PER_CM },
};

export const DEFAULT_PREFERENCES: UnitPreferences = {
  standardId: 'laggi_5.5',
  customLaggiHath: null,
  customKatthaSqFt: null,
  measuringUnitId: 'ft',
  selectedAreaUnitIds: ['bigha', 'katha', 'dhur', 'dismil', 'sqft'],
  splitMode: true,
  customLengthUnits: [],
  customAreaUnits: [],
};

export function getBiharStandard(standardId: string): BiharUnitStandard {
  return BIHAR_UNIT_STANDARDS.find((s) => s.id === standardId) ?? BIHAR_UNIT_STANDARDS[0];
}

export function getActiveBiharFactors(prefs: UnitPreferences) {
  if (
    prefs.customKatthaSqFt !== null &&
    Number.isFinite(prefs.customKatthaSqFt) &&
    prefs.customKatthaSqFt >= EXACT_CONSTANTS.MIN_KATTHA_SQFT &&
    prefs.customKatthaSqFt <= EXACT_CONSTANTS.MAX_KATTHA_SQFT
  ) {
    return getBiharFactorsFromKatthaSqFt(prefs.customKatthaSqFt);
  }
  if (
    prefs.customLaggiHath !== null &&
    Number.isFinite(prefs.customLaggiHath) &&
    prefs.customLaggiHath >= EXACT_CONSTANTS.MIN_LAGGI_HATH &&
    prefs.customLaggiHath <= EXACT_CONSTANTS.MAX_LAGGI_HATH
  ) {
    return getBiharLaggiFactors(prefs.customLaggiHath);
  }
  const std = getBiharStandard(prefs.standardId);
  if (std.fixedKatthaSqFt !== undefined) {
    return getBiharFactorsFromKatthaSqFt(std.fixedKatthaSqFt);
  }
  return getBiharLaggiFactors(std.laggiHath ?? EXACT_CONSTANTS.DEFAULT_LAGGI_HATH);
}

export function getActiveStandardBadge(prefs: UnitPreferences): string {
  if (prefs.customKatthaSqFt !== null && Number.isFinite(prefs.customKatthaSqFt)) {
    return `Custom · ${formatNumber(prefs.customKatthaSqFt, 2)} sq.ft`;
  }
  if (prefs.customLaggiHath !== null && Number.isFinite(prefs.customLaggiHath)) {
    return `Custom · ${formatNumber(prefs.customLaggiHath, 2)}H`;
  }
  return getBiharStandard(prefs.standardId).shortLabel;
}

export function getActiveStandardLabel(prefs: UnitPreferences): string {
  const f = getActiveBiharFactors(prefs);
  if (prefs.customKatthaSqFt !== null && Number.isFinite(prefs.customKatthaSqFt)) {
    return `Custom Kattha (${formatNumber(f.kattha, 2)} sq.ft · ~${formatNumber(f.laggiHath, 2)}H)`;
  }
  if (prefs.customLaggiHath !== null && Number.isFinite(prefs.customLaggiHath)) {
    return `Custom Laggi (${formatNumber(f.laggiHath, 2)}H · ${formatNumber(f.kattha, 2)} sq.ft)`;
  }
  return getBiharStandard(prefs.standardId).label;
}

export function getActiveAreaUnits(prefs: UnitPreferences): UnitDefinition[] {
  const f = getActiveBiharFactors(prefs);
  const overrides: Record<string, number> = {
    bigha: f.bigha,
    katha: f.kattha,
    dhur: f.dhur,
    dhurki: f.dhurki,
    furki: f.furki,
    kanwa: f.kanwa,
  };

  const builtIn: UnitDefinition[] = BIHAR_AREA_UNIT_ORDER.map((id) => ({
    ...BASE_AREA_UNITS[id],
    factorToSqFt: overrides[id] ?? BASE_AREA_UNITS[id].factorToSqFt,
  }));

  const custom: UnitDefinition[] = prefs.customAreaUnits.map((c: CustomUnit) => ({
    id: c.id,
    label: c.name,
    shortLabel: c.name,
    factorToSqFt: c.factorToBase,
    isCustom: true,
  }));

  return [...builtIn, ...custom];
}

export function getActiveLengthUnits(prefs: UnitPreferences): LengthUnitDefinition[] {
  const { laggiFt } = getActiveBiharFactors(prefs);
  const builtIn = Object.values(BASE_LENGTH_UNITS).map((u) =>
    u.id === 'laggi'
      ? { ...u, factorToFt: laggiFt, label: `Laggi (${laggiFt.toFixed(2)} ft)` }
      : u
  );
  const custom: LengthUnitDefinition[] = prefs.customLengthUnits.map((c) => ({
    id: c.id,
    label: c.name,
    shortLabel: c.name,
    factorToFt: c.factorToBase,
    isCustom: true,
  }));
  return [...builtIn, ...custom];
}

export function getLengthFactorToFt(unitId: string, prefs: UnitPreferences): number {
  const found = getActiveLengthUnits(prefs).find((u) => u.id === unitId);
  return found?.factorToFt ?? 1;
}

export function getAreaFactorToSqFt(unitId: string, prefs: UnitPreferences): number {
  const found = getActiveAreaUnits(prefs).find((u) => u.id === unitId);
  if (found) return found.factorToSqFt;
  return BASE_AREA_UNITS[unitId]?.factorToSqFt ?? 1;
}

export function formatNumber(n: number, maxDecimals = 4): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs === 0) return '0';
  if (abs < 0.0001) return n.toExponential(3);
  const rounded = Number(n.toFixed(maxDecimals));
  return rounded.toLocaleString('en-IN', { maximumFractionDigits: maxDecimals });
}

/**
 * Exact carry-over Bihar split decomposition (Bigha → Kattha → Dhur → Dhurki)
 * so rounded results never display "20 Kattha" or "20 Dhur".
 */
export function formatSplitBreakdown(sqFt: number, prefs: UnitPreferences): string {
  if (!Number.isFinite(sqFt) || sqFt < 0) return '0 Dhur';
  const f = getActiveBiharFactors(prefs);
  const exactTotalDhurki = sqFt / f.dhurki;
  const roundedDhurki = Math.round(exactTotalDhurki * 100) / 100;
  const totalWholeDhurki = Math.floor(roundedDhurki + 1e-9);
  const dhurkiFrac = Math.round((roundedDhurki - totalWholeDhurki) * 100) / 100;

  let bigha = Math.floor(totalWholeDhurki / 8000);
  let rem = totalWholeDhurki - bigha * 8000;
  let kattha = Math.floor(rem / 400);
  rem -= kattha * 400;
  let dhur = Math.floor(rem / 20);
  let dhurki = Math.round((rem - dhur * 20 + dhurkiFrac) * 100) / 100;

  // Carry-over protection
  if (dhurki >= 20) {
    dhurki = Math.round((dhurki - 20) * 100) / 100;
    dhur += 1;
  }
  if (dhur >= 20) {
    dhur -= 20;
    kattha += 1;
  }
  if (kattha >= 20) {
    kattha -= 20;
    bigha += 1;
  }

  const parts: string[] = [];
  if (bigha > 0) parts.push(`${bigha} Bigha`);
  if (kattha > 0 || bigha > 0) parts.push(`${kattha} Kattha`);
  parts.push(`${dhur} Dhur`);
  if (dhurki >= 0.01) parts.push(`${formatNumber(dhurki, 2)} Dhurki`);
  return parts.join(', ');
}

export function formatAreaPrimary(sqFt: number, prefs: UnitPreferences): string {
  if (prefs.splitMode) {
    return formatSplitBreakdown(sqFt, prefs);
  }
  const firstUnitId = prefs.selectedAreaUnitIds[0] ?? 'sqft';
  const unit = getActiveAreaUnits(prefs).find((u) => u.id === firstUnitId) ?? BASE_AREA_UNITS.sqft;
  return `${formatNumber(sqFt / unit.factorToSqFt, 4)} ${unit.shortLabel}`;
}
