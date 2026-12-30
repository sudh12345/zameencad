export type AppRoute =
  | 'dashboard'
  | 'projects'
  | 'measure'
  | 'map'
  | 'naksha'
  | 'batwara'
  | 'geometry'
  | 'converter'
  | 'report'
  | 'records'
  | 'settings';

export type MapWorkspaceMode = 'naksha' | 'satellite';

export interface PreloadedNakshaOverlay {
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

export type GeometryToolId =
  | 'heron'
  | 'parallel'
  | 'right'
  | 'square'
  | 'rectangle'
  | 'quad4';

export type RecordsTabId = 'files' | 'cart' | 'batwara' | 'history' | 'img2pdf';

export interface LandProject {
  id: string;
  name: string;
  district: string;
  anchal: string;
  mouza: string;
  khataNo: string;
  khesraNo: string;
  ownerName: string;
  notes: string;
  archived: boolean;
  standardId: string;
  plotIds: string[];
  batwaraIds: string[];
  reportIds: string[];
  createdAt: string;
  updatedAt: string;
}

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

export interface BiharUnitStandard {
  id: string;
  group: 'popular' | 'ladder';
  label: string;
  shortLabel: string;
  regionHint: string;
  /** Exact Laggi in Hath when formula-derived; approximate when using a rounded Kattha sq.ft standard */
  laggiHath?: number;
  /** Fixed Kattha area in sq.ft (used for rounded Mithila/Tirhut belt standards) */
  fixedKatthaSqFt?: number;
  /** Exact resolved Kattha sq.ft */
  katthaSqFt: number;
}

export interface UnitPreferences {
  standardId: string;
  /** Optional custom Laggi override in Hath (1–20); clears customKatthaSqFt when set */
  customLaggiHath: number | null;
  /** Optional custom Kattha override in sq.ft (100–20,000); clears customLaggiHath when set */
  customKatthaSqFt: number | null;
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
  source: 'satellite' | 'naksha' | 'geometry' | 'sample' | 'import';
  projectId?: string;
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
  projectId?: string;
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
  /** Optional source plot/polygon metadata so vector map styling can regenerate live */
  vectorSource?: {
    kind: 'plot' | 'batwara';
    points: Point2D[];
    label: string;
  };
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
  projectId?: string;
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
  category: 'geometry' | 'converter' | 'calculator' | 'map' | 'naksha' | 'batwara' | 'project';
  title: string;
  inputsSummary: string;
  areaSqFt?: number;
  primaryResult: string;
  standardId: string;
  projectId?: string;
}

export interface AppBackupPayload {
  format: 'zameencad_portable_project';
  version: 2 | 3;
  exportedAt: string;
  preferences: UnitPreferences;
  projects?: LandProject[];
  plots: SavedMapPlot[];
  batwaraProjects: SavedBatwaraProject[];
  reports: ReportDocument[];
  history: HistoryRecord[];
}
