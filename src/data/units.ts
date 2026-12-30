import type {
  CustomUnit,
  LengthUnitDefinition,
  StateUnitPreset,
  UnitDefinition,
  UnitPreferences,
} from '../types';

/** Exact survey constants (matching KhetNaap Phase 0 verified benchmarks) */
export const EXACT_CONSTANTS = Object.freeze({
  FT_PER_M: 1 / 0.3048,
  M_PER_FT: 0.3048,
  FT_PER_YARD: 3,
  FT_PER_INCH: 1 / 12,
  FT_PER_CM: 1 / 30.48,
  FT_PER_KADI: 0.66, // Gunter's link = 7.92 in; 100 kadi = 66 ft
  FT_PER_JARIB: 66, // Gunter's chain = 100 kadi = 22 yards
  FT_PER_HATH: 1.5, // 1 hath (cubit) = 18 in = 1.5 ft
  SQFT_PER_SQM: 1 / (0.3048 * 0.3048),
  SQM_PER_SQFT: 0.3048 * 0.3048,
  SQFT_PER_SQYD: 9,
  SQFT_PER_DECIMAL: 435.6,
  SQFT_PER_ACRE: 43560,
  SQM_PER_ARE: 100,
  SQM_PER_HECTARE: 10000,
  SQFT_PER_HECTARE: 10000 / (0.3048 * 0.3048),
  SQFT_PER_ARE: 100 / (0.3048 * 0.3048),
  SQFT_PER_SQKADI: 0.66 * 0.66,
  DHUR_PER_KATTHA: 20,
  KATTHA_PER_BIGHA: 20,
  DHUR_PER_BIGHA: 400,
  DHURKI_PER_DHUR: 20,
  MIN_LAGGI_HATH: 1,
  MAX_LAGGI_HATH: 20,
  DEFAULT_LAGGI_HATH: 5.5, // 8.25 ft Patna benchmark
});

export const BIHAR_LAGGI_PRESETS = [
  { hath: 4.0, label: '4 Hath (6.00 ft)', note: 'Smaller regional usage' },
  { hath: 4.5, label: '4.5 Hath (6.75 ft)', note: 'Select anchals' },
  { hath: 5.0, label: '5 Hath (7.50 ft)', note: 'Select anchals' },
  { hath: 5.5, label: '5.5 Hath (8.25 ft)', note: 'Patna / common standard' },
  { hath: 6.0, label: '6 Hath (9.00 ft)', note: 'Common in parts of Bihar' },
  { hath: 6.5, label: '6.5 Hath (9.75 ft)', note: 'North Bihar / Tirhut' },
  { hath: 7.0, label: '7 Hath (10.50 ft)', note: 'Select anchals' },
  { hath: 7.5, label: '7.5 Hath (11.25 ft)', note: 'Select anchals' },
  { hath: 8.0, label: '8 Hath (12.00 ft)', note: 'Select anchals' },
  { hath: 8.5, label: '8.5 Hath (12.75 ft)', note: 'Select anchals' },
  { hath: 9.0, label: '9 Hath (13.50 ft)', note: 'Select anchals' },
] as const;

export function getBiharLaggiFactors(laggiHath: number) {
  const safeHath = Number.isFinite(laggiHath)
    ? Math.min(EXACT_CONSTANTS.MAX_LAGGI_HATH, Math.max(EXACT_CONSTANTS.MIN_LAGGI_HATH, laggiHath))
    : EXACT_CONSTANTS.DEFAULT_LAGGI_HATH;
  const laggiFt = safeHath * EXACT_CONSTANTS.FT_PER_HATH;
  const dhur = laggiFt * laggiFt;
  const kattha = dhur * 20;
  const bigha = kattha * 20;
  const dhurki = dhur / 20;
  return { laggiHath: safeHath, laggiFt, dhurki, dhur, kattha, bigha };
}

function biharOverrides(hath: number): Record<string, number> {
  const f = getBiharLaggiFactors(hath);
  return {
    bigha: f.bigha,
    katha: f.kattha,
    dhur: f.dhur,
    dhurki: f.dhurki,
  };
}

export const BASE_AREA_UNITS: Record<string, UnitDefinition> = {
  sqft: { id: 'sqft', label: 'Sq. Ft', shortLabel: 'Sq.ft', factorToSqFt: 1 },
  sqm: { id: 'sqm', label: 'Sq. Meter', shortLabel: 'Sq.Mtr', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_SQM },
  sqyd: { id: 'sqyd', label: 'Sq. Yard (Gaj)', shortLabel: 'Sq.Yd', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_SQYD },
  acre: { id: 'acre', label: 'Acre', shortLabel: 'Acre', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_ACRE },
  hectare: { id: 'hectare', label: 'Hectare', shortLabel: 'Ha', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_HECTARE },
  are: { id: 'are', label: 'Are', shortLabel: 'Are', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_ARE },
  dismil: { id: 'dismil', label: 'Dismil (Decimal)', shortLabel: 'Dismil', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_DECIMAL },
  sqkadi: { id: 'sqkadi', label: 'Sq. Kadi (Link²)', shortLabel: 'Sq.Kadi', factorToSqFt: EXACT_CONSTANTS.SQFT_PER_SQKADI },
  bigha: { id: 'bigha', label: 'Bigha', shortLabel: 'Bigha', factorToSqFt: 27225 },
  katha: { id: 'katha', label: 'Katha (Kattha)', shortLabel: 'Katha', factorToSqFt: 1361.25 },
  dhur: { id: 'dhur', label: 'Dhur', shortLabel: 'Dhur', factorToSqFt: 68.0625 },
  dhurki: { id: 'dhurki', label: 'Dhurki', shortLabel: 'Dhurki', factorToSqFt: 3.403125 },
  lecha: { id: 'lecha', label: 'Lecha', shortLabel: 'Lecha', factorToSqFt: 144 },
  biswa: { id: 'biswa', label: 'Biswa', shortLabel: 'Biswa', factorToSqFt: 1361.25 },
  biswansi: { id: 'biswansi', label: 'Biswansi', shortLabel: 'Biswansi', factorToSqFt: 68.0625 },
  guntha: { id: 'guntha', label: 'Guntha (Guntha)', shortLabel: 'Guntha', factorToSqFt: 1089 },
  cent: { id: 'cent', label: 'Cent', shortLabel: 'Cent', factorToSqFt: 435.6 },
  kanal: { id: 'kanal', label: 'Kanal', shortLabel: 'Kanal', factorToSqFt: 5445 },
  marla: { id: 'marla', label: 'Marla', shortLabel: 'Marla', factorToSqFt: 272.25 },
  ground: { id: 'ground', label: 'Ground', shortLabel: 'Ground', factorToSqFt: 2400 },
};

export const BASE_LENGTH_UNITS: Record<string, LengthUnitDefinition> = {
  ft: { id: 'ft', label: 'Feet (ft)', shortLabel: 'ft', factorToFt: 1 },
  m: { id: 'm', label: 'Meter (m)', shortLabel: 'm', factorToFt: EXACT_CONSTANTS.FT_PER_M },
  yard: { id: 'yard', label: 'Yard / Gaj (yd)', shortLabel: 'yd', factorToFt: EXACT_CONSTANTS.FT_PER_YARD },
  kadi: { id: 'kadi', label: 'Kadi / Link', shortLabel: 'kadi', factorToFt: EXACT_CONSTANTS.FT_PER_KADI },
  jarib: { id: 'jarib', label: 'Jarib / Chain (66 ft)', shortLabel: 'jarib', factorToFt: EXACT_CONSTANTS.FT_PER_JARIB },
  hath: { id: 'hath', label: 'Hath / Cubit (1.5 ft)', shortLabel: 'hath', factorToFt: EXACT_CONSTANTS.FT_PER_HATH },
  laggi: { id: 'laggi', label: 'Laggi (dynamic)', shortLabel: 'laggi', factorToFt: 8.25 },
  inch: { id: 'inch', label: 'Inch (in)', shortLabel: 'in', factorToFt: EXACT_CONSTANTS.FT_PER_INCH },
  cm: { id: 'cm', label: 'Centimeter (cm)', shortLabel: 'cm', factorToFt: EXACT_CONSTANTS.FT_PER_CM },
};

export const STATE_PRESETS: StateUnitPreset[] = [
  {
    id: 'bihar',
    name: 'Bihar',
    country: 'India',
    defaultUnitSizeId: 'laggi_5.5',
    unitSizes: BIHAR_LAGGI_PRESETS.map((p) => ({
      id: `laggi_${p.hath}`,
      label: p.label,
      laggiHath: p.hath,
      overridesSqFt: biharOverrides(p.hath),
    })),
    availableUnitIds: ['bigha', 'katha', 'dhur', 'dhurki', 'dismil', 'acre', 'hectare', 'are', 'sqft', 'sqm', 'sqyd', 'sqkadi'],
    defaultSelectedUnitIds: ['bigha', 'katha', 'dhur', 'dismil', 'sqft'],
    splitChain: { labels: ['Bigha', 'Kattha', 'Dhur', 'Dhurki'], unitIds: ['bigha', 'katha', 'dhur', 'dhurki'] },
    note: '1 Dhur = (Laggi × 1.5 ft)²; 20 Dhurki = 1 Dhur; 20 Dhur = 1 Kattha; 20 Kattha = 1 Bigha.',
  },
  {
    id: 'assam',
    name: 'Assam',
    country: 'India',
    defaultUnitSizeId: 'standard',
    unitSizes: [
      { id: 'standard', label: 'Standard', overridesSqFt: { bigha: 14400, katha: 2880, lecha: 144 } },
    ],
    availableUnitIds: ['acre', 'are', 'bigha', 'dismil', 'hectare', 'katha', 'lecha', 'sqm', 'sqft', 'sqyd'],
    defaultSelectedUnitIds: ['bigha', 'katha', 'lecha', 'sqft'],
    splitChain: { labels: ['Bigha', 'Katha', 'Lecha'], unitIds: ['bigha', 'katha', 'lecha'] },
    note: '1 Lecha = 144 sq.ft; 20 Lecha = 1 Katha; 5 Katha = 1 Bigha (14,400 sq.ft).',
  },
  {
    id: 'up',
    name: 'Uttar Pradesh',
    country: 'India',
    defaultUnitSizeId: 'pucca',
    unitSizes: [
      { id: 'pucca', label: 'Pucca (Standard)', overridesSqFt: { bigha: 27225, biswa: 1361.25, biswansi: 68.0625 } },
      { id: 'kachcha', label: 'Kachcha (1/3 Pucca)', overridesSqFt: { bigha: 9075, biswa: 453.75, biswansi: 22.6875 } },
    ],
    availableUnitIds: ['bigha', 'biswa', 'biswansi', 'acre', 'hectare', 'dismil', 'are', 'sqyd', 'sqft', 'sqm'],
    defaultSelectedUnitIds: ['bigha', 'biswa', 'biswansi', 'sqft'],
    splitChain: { labels: ['Bigha', 'Biswa', 'Biswansi'], unitIds: ['bigha', 'biswa', 'biswansi'] },
  },
  {
    id: 'jharkhand',
    name: 'Jharkhand',
    country: 'India',
    defaultUnitSizeId: 'laggi_5.5',
    unitSizes: [
      { id: 'laggi_5.5', label: '5.5 Hath (8.25 ft)', laggiHath: 5.5, overridesSqFt: biharOverrides(5.5) },
      { id: 'laggi_6', label: '6 Hath (9.00 ft)', laggiHath: 6, overridesSqFt: biharOverrides(6) },
      { id: 'standard_wb', label: 'Standard (720 sq.ft Katha)', overridesSqFt: { bigha: 14400, katha: 720, dhur: 36, dhurki: 1.8 } },
    ],
    availableUnitIds: ['bigha', 'katha', 'dhur', 'dhurki', 'dismil', 'acre', 'hectare', 'sqft', 'sqm', 'sqyd'],
    defaultSelectedUnitIds: ['bigha', 'katha', 'dhur', 'dismil', 'sqft'],
    splitChain: { labels: ['Bigha', 'Kattha', 'Dhur', 'Dhurki'], unitIds: ['bigha', 'katha', 'dhur', 'dhurki'] },
  },
  {
    id: 'wb',
    name: 'West Bengal',
    country: 'India',
    defaultUnitSizeId: 'standard',
    unitSizes: [
      { id: 'standard', label: 'Standard (720 sq.ft Katha)', overridesSqFt: { bigha: 14400, katha: 720, dhur: 45, dhurki: 2.25 } },
    ],
    availableUnitIds: ['bigha', 'katha', 'dhur', 'dismil', 'acre', 'hectare', 'sqft', 'sqm', 'sqyd'],
    defaultSelectedUnitIds: ['bigha', 'katha', 'dismil', 'sqft'],
    splitChain: { labels: ['Bigha', 'Katha', 'Chatak/Dhur'], unitIds: ['bigha', 'katha', 'dhur'] },
  },
  {
    id: 'rajasthan',
    name: 'Rajasthan',
    country: 'India',
    defaultUnitSizeId: 'pucca',
    unitSizes: [
      { id: 'pucca', label: 'Pucca (27,225 sq.ft)', overridesSqFt: { bigha: 27225, biswa: 1361.25, biswansi: 68.0625 } },
      { id: 'kachcha', label: 'Kachcha (17,424 sq.ft)', overridesSqFt: { bigha: 17424, biswa: 871.2, biswansi: 43.56 } },
    ],
    availableUnitIds: ['bigha', 'biswa', 'biswansi', 'acre', 'hectare', 'sqyd', 'sqft', 'sqm'],
    defaultSelectedUnitIds: ['bigha', 'biswa', 'sqft'],
    splitChain: { labels: ['Bigha', 'Biswa', 'Biswansi'], unitIds: ['bigha', 'biswa', 'biswansi'] },
  },
  {
    id: 'mp',
    name: 'Madhya Pradesh',
    country: 'India',
    defaultUnitSizeId: 'standard',
    unitSizes: [
      { id: 'standard', label: 'Standard (12,000 sq.ft Bigha)', overridesSqFt: { bigha: 12000, katha: 600, biswa: 600, dhur: 30 } },
      { id: 'pucca', label: 'Pucca (27,225 sq.ft Bigha)', overridesSqFt: { bigha: 27225, biswa: 1361.25, biswansi: 68.0625 } },
    ],
    availableUnitIds: ['bigha', 'biswa', 'acre', 'hectare', 'dismil', 'are', 'sqft', 'sqm', 'sqyd'],
    defaultSelectedUnitIds: ['bigha', 'biswa', 'acre', 'sqft'],
    splitChain: { labels: ['Bigha', 'Biswa'], unitIds: ['bigha', 'biswa'] },
  },
  {
    id: 'punjab_haryana',
    name: 'Punjab / Haryana',
    country: 'India',
    defaultUnitSizeId: 'standard',
    unitSizes: [
      { id: 'standard', label: 'Standard (272.25 sq.ft Marla)', overridesSqFt: { kanal: 5445, marla: 272.25, bigha: 10890, biswa: 544.5 } },
    ],
    availableUnitIds: ['kanal', 'marla', 'bigha', 'biswa', 'acre', 'hectare', 'sqyd', 'sqft', 'sqm'],
    defaultSelectedUnitIds: ['kanal', 'marla', 'acre', 'sqft'],
    splitChain: { labels: ['Kanal', 'Marla'], unitIds: ['kanal', 'marla'] },
  },
  {
    id: 'maharashtra',
    name: 'Maharashtra',
    country: 'India',
    defaultUnitSizeId: 'standard',
    unitSizes: [
      { id: 'standard', label: 'Standard (1,089 sq.ft Guntha)', overridesSqFt: { guntha: 1089, bigha: 17424 } },
    ],
    availableUnitIds: ['hectare', 'acre', 'guntha', 'are', 'bigha', 'sqft', 'sqm', 'sqyd'],
    defaultSelectedUnitIds: ['hectare', 'are', 'guntha', 'sqft'],
    splitChain: { labels: ['Acre', 'Guntha'], unitIds: ['acre', 'guntha'] },
  },
  {
    id: 'gujarat',
    name: 'Gujarat',
    country: 'India',
    defaultUnitSizeId: 'standard',
    unitSizes: [
      { id: 'standard', label: 'Standard (17,424 sq.ft Vigha)', overridesSqFt: { bigha: 17424, guntha: 1089 } },
      { id: 'saurashtra', label: 'Saurashtra (27,225 sq.ft)', overridesSqFt: { bigha: 27225, guntha: 1089 } },
    ],
    availableUnitIds: ['bigha', 'guntha', 'acre', 'hectare', 'are', 'sqyd', 'sqft', 'sqm'],
    defaultSelectedUnitIds: ['bigha', 'guntha', 'sqft'],
    splitChain: { labels: ['Acre', 'Guntha'], unitIds: ['acre', 'guntha'] },
  },
  {
    id: 'odisha',
    name: 'Odisha',
    country: 'India',
    defaultUnitSizeId: 'standard',
    unitSizes: [
      { id: 'standard', label: 'Standard (435.6 sq.ft Dismil)', overridesSqFt: { guntha: 1742.4 } },
    ],
    availableUnitIds: ['acre', 'dismil', 'guntha', 'hectare', 'are', 'sqft', 'sqm', 'sqyd'],
    defaultSelectedUnitIds: ['acre', 'dismil', 'sqft'],
    splitChain: { labels: ['Acre', 'Dismil'], unitIds: ['acre', 'dismil'] },
  },
  {
    id: 'south_india',
    name: 'Tamil Nadu / Kerala / Karnataka',
    country: 'India',
    defaultUnitSizeId: 'standard',
    unitSizes: [
      { id: 'standard', label: 'Standard (435.6 sq.ft Cent)', overridesSqFt: { cent: 435.6, guntha: 1089, ground: 2400 } },
    ],
    availableUnitIds: ['hectare', 'acre', 'cent', 'guntha', 'ground', 'are', 'sqft', 'sqm', 'sqyd'],
    defaultSelectedUnitIds: ['acre', 'cent', 'ground', 'sqft'],
    splitChain: { labels: ['Acre', 'Cent'], unitIds: ['acre', 'cent'] },
  },
  {
    id: 'global',
    name: 'Global / Metric',
    country: 'Global',
    defaultUnitSizeId: 'standard',
    unitSizes: [{ id: 'standard', label: 'International SI / Imperial', overridesSqFt: {} }],
    availableUnitIds: ['hectare', 'acre', 'are', 'sqm', 'sqft', 'sqyd'],
    defaultSelectedUnitIds: ['sqm', 'sqft', 'acre', 'hectare'],
    splitChain: { labels: ['Hectare', 'Are'], unitIds: ['hectare', 'are'] },
  },
];

export const DEFAULT_PREFERENCES: UnitPreferences = {
  country: 'India',
  stateId: 'bihar',
  unitSizeId: 'laggi_5.5',
  customLaggiHath: null,
  measuringUnitId: 'ft',
  selectedAreaUnitIds: ['bigha', 'katha', 'dhur', 'dismil', 'sqft'],
  splitMode: true,
  customLengthUnits: [],
  customAreaUnits: [],
};

export function getStatePreset(stateId: string): StateUnitPreset {
  return STATE_PRESETS.find((s) => s.id === stateId) ?? STATE_PRESETS[0];
}

export function getEffectiveLaggiHath(prefs: UnitPreferences): number {
  if (prefs.customLaggiHath && Number.isFinite(prefs.customLaggiHath)) {
    return Math.min(EXACT_CONSTANTS.MAX_LAGGI_HATH, Math.max(EXACT_CONSTANTS.MIN_LAGGI_HATH, prefs.customLaggiHath));
  }
  const preset = getStatePreset(prefs.stateId);
  const size = preset.unitSizes.find((u) => u.id === prefs.unitSizeId) ?? preset.unitSizes[0];
  return size.laggiHath ?? EXACT_CONSTANTS.DEFAULT_LAGGI_HATH;
}

export function getActiveAreaUnits(prefs: UnitPreferences): UnitDefinition[] {
  const preset = getStatePreset(prefs.stateId);
  const size = preset.unitSizes.find((u) => u.id === prefs.unitSizeId) ?? preset.unitSizes[0];
  const overrides =
    prefs.customLaggiHath && (prefs.stateId === 'bihar' || prefs.stateId === 'jharkhand')
      ? biharOverrides(getEffectiveLaggiHath(prefs))
      : size.overridesSqFt;

  const builtIn = preset.availableUnitIds
    .map((id) => {
      const base = BASE_AREA_UNITS[id];
      if (!base) return null;
      return {
        ...base,
        factorToSqFt: overrides[id] ?? base.factorToSqFt,
      };
    })
    .filter((u): u is UnitDefinition => u !== null);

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
  const laggiFt = getEffectiveLaggiHath(prefs) * EXACT_CONSTANTS.FT_PER_HATH;
  const builtIn = Object.values(BASE_LENGTH_UNITS).map((u) =>
    u.id === 'laggi' ? { ...u, factorToFt: laggiFt, label: `Laggi (${laggiFt.toFixed(2)} ft)` } : u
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
 * Exact carry-over split decomposition (ported & generalized from KhetNaap splitBiharUnits)
 * so rounded results never show "20 Dhur" or "20 Kattha".
 */
export function formatSplitBreakdown(sqFt: number, prefs: UnitPreferences): string {
  if (!Number.isFinite(sqFt) || sqFt < 0) return '0';
  const preset = getStatePreset(prefs.stateId);
  const chain = preset.splitChain;
  const units = getActiveAreaUnits(prefs);
  const factors = chain.unitIds.map((id) => units.find((u) => u.id === id)?.factorToSqFt ?? BASE_AREA_UNITS[id]?.factorToSqFt ?? 1);

  if (factors.length === 0) return `${formatNumber(sqFt, 2)} Sq.ft`;

  // Compute integer carry ratios between consecutive units
  const smallestFactor = factors[factors.length - 1];
  const roundedSmallestTotal = Math.round((sqFt / smallestFactor) * 100) / 100;
  let wholeSmallest = Math.floor(roundedSmallestTotal + 1e-9);
  const fracSmallest = Math.round((roundedSmallestTotal - wholeSmallest) * 100) / 100;

  const ratiosToSmallest = factors.map((f) => Math.round(f / smallestFactor));
  const counts = new Array<number>(factors.length).fill(0);

  let rem = wholeSmallest;
  for (let i = 0; i < factors.length - 1; i++) {
    const r = ratiosToSmallest[i];
    if (r > 1) {
      counts[i] = Math.floor(rem / r);
      rem -= counts[i] * r;
    }
  }
  let lastVal = Math.round((rem + fracSmallest) * 100) / 100;

  // Carry-over protection upward
  for (let i = factors.length - 1; i > 0; i--) {
    const ratioToParent = Math.round(factors[i - 1] / factors[i]);
    const val = i === factors.length - 1 ? lastVal : counts[i];
    if (ratioToParent > 1 && val >= ratioToParent) {
      const carry = Math.floor(val / ratioToParent);
      if (i === factors.length - 1) lastVal = Math.round((val - carry * ratioToParent) * 100) / 100;
      else counts[i] = val - carry * ratioToParent;
      counts[i - 1] += carry;
    }
  }

  const parts: string[] = [];
  for (let i = 0; i < factors.length; i++) {
    const val = i === factors.length - 1 ? lastVal : counts[i];
    const isLast = i === factors.length - 1;
    if (val > 0 || parts.length > 0 || isLast) {
      if (isLast && Math.abs(val) < 0.005 && parts.length > 0) continue;
      parts.push(`${isLast ? formatNumber(val, 2) : val} ${chain.labels[i]}`);
    }
  }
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
