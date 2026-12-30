import {
  BASE_AREA_UNITS,
  BASE_LENGTH_UNITS,
  BIHAR_UNIT_STANDARDS,
  DEFAULT_PREFERENCES,
  EXACT_CONSTANTS,
} from '../data/units';
import type { Lang } from '../data/i18n';
import type {
  AppBackupPayload,
  HistoryRecord,
  ReportDocument,
  SavedBatwaraProject,
  SavedMapPlot,
  UnitPreferences,
} from '../types';

const KEYS = {
  prefs: 'zameencad_prefs_v1',
  plots: 'zameencad_plots_v1',
  batwara: 'zameencad_batwara_v1',
  reports: 'zameencad_reports_v1',
  history: 'zameencad_history_v1',
  lang: 'zameencad_lang_v1',
};

let quotaWarningHandler: ((message: string) => void) | null = null;

export function registerStorageErrorHandler(fn: (message: string) => void): void {
  quotaWarningHandler = fn;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    const msg = isQuota
      ? 'Local storage is full (QuotaExceededError). Export a backup and remove old items.'
      : 'Could not save data to local storage.';
    if (quotaWarningHandler) quotaWarningHandler(msg);
    return false;
  }
}

export function sanitizePreferences(raw: unknown): UnitPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PREFERENCES, selectedAreaUnitIds: [...DEFAULT_PREFERENCES.selectedAreaUnitIds] };
  }
  const saved = raw as Record<string, unknown>;

  // Migrate legacy unitSizeId (e.g. "laggi_5.5") or stateId into Bihar standardId
  const candidateStdId =
    typeof saved.standardId === 'string'
      ? saved.standardId
      : typeof saved.unitSizeId === 'string'
        ? saved.unitSizeId
        : DEFAULT_PREFERENCES.standardId;
  const standardId = BIHAR_UNIT_STANDARDS.some((s) => s.id === candidateStdId)
    ? candidateStdId
    : DEFAULT_PREFERENCES.standardId;

  const customLengthUnits = Array.isArray(saved.customLengthUnits)
    ? saved.customLengthUnits.filter(
        (u): u is UnitPreferences['customLengthUnits'][number] =>
          Boolean(u && typeof u === 'object' && typeof u.id === 'string' && typeof u.name === 'string' && Number.isFinite(u.factorToBase) && u.factorToBase > 0)
      )
    : [];

  const customAreaUnits = Array.isArray(saved.customAreaUnits)
    ? saved.customAreaUnits.filter(
        (u): u is UnitPreferences['customAreaUnits'][number] =>
          Boolean(u && typeof u === 'object' && typeof u.id === 'string' && typeof u.name === 'string' && Number.isFinite(u.factorToBase) && u.factorToBase > 0)
      )
    : [];

  const validAreaIds = new Set([...Object.keys(BASE_AREA_UNITS), ...customAreaUnits.map((u) => u.id)]);
  const rawSelected = Array.isArray(saved.selectedAreaUnitIds)
    ? saved.selectedAreaUnitIds.filter((id): id is string => typeof id === 'string' && validAreaIds.has(id))
    : [];
  const selectedAreaUnitIds =
    rawSelected.length > 0 ? rawSelected : [...DEFAULT_PREFERENCES.selectedAreaUnitIds];

  const validLengthIds = new Set([...Object.keys(BASE_LENGTH_UNITS), ...customLengthUnits.map((u) => u.id)]);
  const measuringUnitId =
    typeof saved.measuringUnitId === 'string' && validLengthIds.has(saved.measuringUnitId)
      ? saved.measuringUnitId
      : DEFAULT_PREFERENCES.measuringUnitId;

  const rawKattha =
    typeof saved.customKatthaSqFt === 'number' &&
    Number.isFinite(saved.customKatthaSqFt) &&
    saved.customKatthaSqFt >= EXACT_CONSTANTS.MIN_KATTHA_SQFT &&
    saved.customKatthaSqFt <= EXACT_CONSTANTS.MAX_KATTHA_SQFT
      ? saved.customKatthaSqFt
      : null;

  const rawLaggi =
    rawKattha === null &&
    typeof saved.customLaggiHath === 'number' &&
    Number.isFinite(saved.customLaggiHath) &&
    saved.customLaggiHath >= EXACT_CONSTANTS.MIN_LAGGI_HATH &&
    saved.customLaggiHath <= EXACT_CONSTANTS.MAX_LAGGI_HATH
      ? saved.customLaggiHath
      : null;

  return {
    standardId,
    customLaggiHath: rawLaggi,
    customKatthaSqFt: rawKattha,
    measuringUnitId,
    selectedAreaUnitIds,
    splitMode: typeof saved.splitMode === 'boolean' ? saved.splitMode : DEFAULT_PREFERENCES.splitMode,
    customLengthUnits,
    customAreaUnits,
  };
}

export function loadPreferences(): UnitPreferences {
  const saved = readJson<unknown>(KEYS.prefs, null);
  return sanitizePreferences(saved);
}

export function savePreferences(prefs: UnitPreferences): boolean {
  return writeJson(KEYS.prefs, prefs);
}

export function loadLang(): Lang {
  try {
    const val = localStorage.getItem(KEYS.lang);
    return val === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(KEYS.lang, lang);
  } catch {
    // ignore storage errors for simple UI preference
  }
}

export function loadPlots(): SavedMapPlot[] {
  const list = readJson<unknown>(KEYS.plots, []);
  return Array.isArray(list) ? (list as SavedMapPlot[]) : [];
}

export function savePlots(plots: SavedMapPlot[]): boolean {
  return writeJson(KEYS.plots, plots);
}

export function loadBatwaraProjects(): SavedBatwaraProject[] {
  const list = readJson<unknown>(KEYS.batwara, []);
  return Array.isArray(list) ? (list as SavedBatwaraProject[]) : [];
}

export function saveBatwaraProjects(projects: SavedBatwaraProject[]): boolean {
  return writeJson(KEYS.batwara, projects);
}

export function loadReports(): ReportDocument[] {
  const list = readJson<unknown>(KEYS.reports, []);
  return Array.isArray(list) ? (list as ReportDocument[]) : [];
}

export function saveReports(reports: ReportDocument[]): boolean {
  return writeJson(KEYS.reports, reports);
}

export function loadHistory(): HistoryRecord[] {
  const list = readJson<unknown>(KEYS.history, []);
  if (!Array.isArray(list)) return [];
  return list.map((item) => {
    const rec = item as Partial<HistoryRecord> & { stateId?: string };
    return {
      ...rec,
      standardId: rec.standardId || rec.stateId || DEFAULT_PREFERENCES.standardId,
    } as HistoryRecord;
  });
}

export function saveHistory(history: HistoryRecord[]): boolean {
  return writeJson(KEYS.history, history.slice(0, 120));
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadActiveProjectId(): string | null {
  try {
    return localStorage.getItem('zameencad_active_project_v1') || null;
  } catch {
    return null;
  }
}

export function saveActiveProjectId(id: string | null): void {
  try {
    if (id) localStorage.setItem('zameencad_active_project_v1', id);
    else localStorage.removeItem('zameencad_active_project_v1');
  } catch {
    // ignore
  }
}

export function loadSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem('zameencad_sidebar_collapsed_v1') === '1';
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem('zameencad_sidebar_collapsed_v1', collapsed ? '1' : '0');
  } catch {
    // ignore
  }
}

export function buildBackupPayload(data: {
  preferences: UnitPreferences;
  projects?: AppBackupPayload['projects'];
  plots: SavedMapPlot[];
  batwaraProjects: SavedBatwaraProject[];
  reports: ReportDocument[];
  history: HistoryRecord[];
}): AppBackupPayload {
  return {
    format: 'zameencad_portable_project',
    version: 3,
    exportedAt: new Date().toISOString(),
    ...data,
  };
}

function isValidPlot(x: unknown): x is SavedMapPlot {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.areaSqFt === 'number' &&
    Number.isFinite(p.areaSqFt)
  );
}

function isValidBatwara(x: unknown): x is SavedBatwaraProject {
  if (!x || typeof x !== 'object') return false;
  const b = x as Record<string, unknown>;
  return (
    typeof b.id === 'string' &&
    typeof b.name === 'string' &&
    Array.isArray(b.polygon) &&
    b.polygon.length >= 3 &&
    Array.isArray(b.shares)
  );
}

function isValidReport(x: unknown): x is ReportDocument {
  if (!x || typeof x !== 'object') return false;
  const r = x as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.title === 'string' &&
    Array.isArray(r.entries) &&
    Array.isArray(r.maps)
  );
}

function isValidHistory(x: unknown): x is HistoryRecord {
  if (!x || typeof x !== 'object') return false;
  const h = x as Record<string, unknown>;
  return (
    typeof h.id === 'string' &&
    typeof h.title === 'string' &&
    typeof h.primaryResult === 'string'
  );
}

function isValidProjectItem(x: unknown): x is NonNullable<AppBackupPayload['projects']>[number] {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.createdAt === 'string'
  );
}

export function parseBackupPayload(rawText: string): AppBackupPayload | null {
  try {
    const obj = JSON.parse(rawText) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return null;
    if (obj.format !== 'zameencad_portable_project') return null;

    if (
      !Array.isArray(obj.plots) ||
      !Array.isArray(obj.batwaraProjects) ||
      !Array.isArray(obj.reports) ||
      !Array.isArray(obj.history)
    ) {
      return null;
    }

    const projects = Array.isArray(obj.projects) ? obj.projects.filter(isValidProjectItem) : [];
    const plots = obj.plots.filter(isValidPlot);
    const batwaraProjects = obj.batwaraProjects.filter(isValidBatwara);
    const reports = obj.reports.filter(isValidReport);
    const history = obj.history.filter(isValidHistory).map((h) => ({
      ...h,
      standardId: h.standardId || DEFAULT_PREFERENCES.standardId,
    }));

    return {
      format: 'zameencad_portable_project',
      version: 3,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      preferences: sanitizePreferences(obj.preferences),
      projects,
      plots,
      batwaraProjects,
      reports,
      history,
    };
  } catch {
    return null;
  }
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function escapeXml(str: string): string {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function createSamplePlots(): SavedMapPlot[] {
  return [
    {
      id: 'sample_patna_rect',
      name: 'Demo Plot — Patna 2 Kattha (5.5 Hath)',
      source: 'sample',
      createdAt: new Date().toISOString(),
      areaSqFt: 2722.5,
      perimeterFt: 231,
      localPoints: [
        { x: 0, y: 0 },
        { x: 82.5, y: 0 },
        { x: 82.5, y: 33 },
        { x: 0, y: 33 },
      ],
      khataNo: '142',
      khesraNo: '3118',
      mauza: 'Danapur Sample',
      notes: 'Hand-worked Bihar benchmark: 82.5 ft × 33 ft = 2,722.5 sq.ft = 2 Kattha (5.5H) = 6.25 Dismil.',
      color: '#145c43',
    },
    {
      id: 'sample_irreg_field',
      name: 'Demo Plot — Irregular Roadside Field',
      source: 'sample',
      createdAt: new Date().toISOString(),
      areaSqFt: 13644,
      perimeterFt: 472,
      localPoints: [
        { x: 0, y: 14 },
        { x: 148, y: 0 },
        { x: 162, y: 92 },
        { x: 10, y: 102 },
      ],
      khataNo: '89',
      khesraNo: '1637',
      mauza: 'Sample Mauza',
      notes: 'Slightly skewed 4-sided plot suitable for testing Batwara CAD angled partition cuts.',
      color: '#d96b27',
    },
  ];
}
