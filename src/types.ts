export type AppRoute =
  | 'home'
  | 'geometry'
  | 'converter'
  | 'map'
  | 'batwara'
  | 'report'
  | 'records';

export type GeometryToolId =
  | 'heron'
  | 'parallel'
  | 'right'
  | 'square'
  | 'rectangle'
  | 'quad4';

export type RecordsTabId = 'files' | 'cart' | 'batwara' | 'history' | 'img2pdf';

export interface CustomUnit {
  id: string;
  name: string;
  /** Conversion factor to base unit: sq.ft for area, ft for length */
  factorToBase: number;
  baseUnitLabel: string;
  createdAt: string;
}

export interface UnitDefinition {
  id: string;
  label: string;
  shortLabel: string;
  factorToSqFt: number;
  isCustom?: boolean;
}

export interface LengthUnitDefinition {
  id: string;
  label: string;
  shortLabel: string;
  factorToFt: number;
  isCustom?: boolean;
}

export interface SplitChainSpec {
  labels: string[];
  unitIds: string[];
}

export interface StateUnitPreset {
  id: string;
  name: string;
  country: 'India' | 'Global';
  defaultUnitSizeId: string;
  unitSizes: Array<{
    id: string;
    label: string;
    /** Optional laggi length in hath (1 hath = 1.5 ft) for Bihar/Eastern states */
    laggiHath?: number;
    overridesSqFt: Record<string, number>;
  }>;
  availableUnitIds: string[];
  defaultSelectedUnitIds: string[];
  splitChain: SplitChainSpec;
  note?: string;
}

export interface UnitPreferences {
  country: 'India' | 'Global';
  stateId: string;
  unitSizeId: string;
  customLaggiHath: number | null;
  measuringUnitId: string;
  selectedAreaUnitIds: string[];
  splitMode: boolean;
  customLengthUnits: CustomUnit[];
  customAreaUnits: CustomUnit[];
}

export interface Point2D {
  x: number;
  y: number;
}

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface SavedMapPlot {
  id: string;
  name: string;
  source: 'satellite' | 'geometry' | 'sample';
  createdAt: string;
  areaSqFt: number;
  perimeterFt: number;
  latLngs?: LatLngPoint[];
  localPoints?: Point2D[];
  khataNo?: string;
  khesraNo?: string;
  mauza?: string;
  notes?: string;
  color?: string;
  gpsAccuracyM?: number | null;
}

export interface BatwaraShareInput {
  id: string;
  label: string;
  value: number;
  color: string;
}

export interface SavedBatwaraProject {
  id: string;
  name: string;
  createdAt: string;
  polygon: Point2D[];
  angleDeg: number;
  mode: 'equal' | 'ratio' | 'percent';
  roadWidthFt: number;
  shares: BatwaraShareInput[];
  totalAreaSqFt: number;
  computedAreasSqFt: number[];
  snapshotSvg?: string;
}

export interface ReportPlotEntry {
  id: string;
  khata: string;
  khesra: string;
  rakba: string;
  color: string;
  owner: string;
}

export interface ReportEmbeddedMap {
  id: string;
  title: string;
  svgMarkup?: string;
  dataUrl?: string;
  strokeWidthMm: number;
  labelScale: number;
  fillColor: string;
  fillOpacity: number;
  hatchAngle: number;
  widthPct: number;
}

export interface ReportDocument {
  id: string;
  title: string;
  updatedAt: string;
  orientation: 'portrait' | 'landscape';
  pageStyle: 'blank' | 'bordered' | 'grid';
  fontFamily: 'sans' | 'devanagari' | 'mono';
  fontSizePt: number;
  mouza: string;
  thanaAnchal: string;
  district: string;
  khataNo: string;
  plotNo: string;
  areaSummary: string;
  north: string;
  south: string;
  east: string;
  west: string;
  notes: string;
  entries: ReportPlotEntry[];
  maps: ReportEmbeddedMap[];
  sellerName: string;
  buyerName: string;
  surveyorName: string;
  surveyorMobile: string;
  reportDate: string;
  signatures: {
    seller?: string;
    buyer?: string;
    surveyor?: string;
  };
}

export interface HistoryRecord {
  id: string;
  createdAt: string;
  category: 'geometry' | 'converter' | 'calculator' | 'map' | 'batwara';
  title: string;
  inputsSummary: string;
  areaSqFt?: number;
  primaryResult: string;
  stateId: string;
}

export interface AppBackupPayload {
  format: 'zameencad_portable_project';
  version: 1;
  exportedAt: string;
  preferences: UnitPreferences;
  plots: SavedMapPlot[];
  batwaraProjects: SavedBatwaraProject[];
  reports: ReportDocument[];
  history: HistoryRecord[];
}
