import { DEFAULT_PREFERENCES } from '../data/units';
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
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Handle storage quota silently in caller if needed
  }
}

export function loadPreferences(): UnitPreferences {
  const saved = readJson<Partial<UnitPreferences>>(KEYS.prefs, {});
  return {
    ...DEFAULT_PREFERENCES,
    ...saved,
    selectedAreaUnitIds:
      Array.isArray(saved.selectedAreaUnitIds) && saved.selectedAreaUnitIds.length > 0
        ? saved.selectedAreaUnitIds
        : DEFAULT_PREFERENCES.selectedAreaUnitIds,
    customLengthUnits: Array.isArray(saved.customLengthUnits) ? saved.customLengthUnits : [],
    customAreaUnits: Array.isArray(saved.customAreaUnits) ? saved.customAreaUnits : [],
  };
}

export function savePreferences(prefs: UnitPreferences): void {
  writeJson(KEYS.prefs, prefs);
}

export function loadPlots(): SavedMapPlot[] {
  const list = readJson<SavedMapPlot[]>(KEYS.plots, []);
  return Array.isArray(list) ? list : [];
}

export function savePlots(plots: SavedMapPlot[]): void {
  writeJson(KEYS.plots, plots);
}

export function loadBatwaraProjects(): SavedBatwaraProject[] {
  const list = readJson<SavedBatwaraProject[]>(KEYS.batwara, []);
  return Array.isArray(list) ? list : [];
}

export function saveBatwaraProjects(projects: SavedBatwaraProject[]): void {
  writeJson(KEYS.batwara, projects);
}

export function loadReports(): ReportDocument[] {
  const list = readJson<ReportDocument[]>(KEYS.reports, []);
  return Array.isArray(list) ? list : [];
}

export function saveReports(reports: ReportDocument[]): void {
  writeJson(KEYS.reports, reports);
}

export function loadHistory(): HistoryRecord[] {
  const list = readJson<HistoryRecord[]>(KEYS.history, []);
  return Array.isArray(list) ? list : [];
}

export function saveHistory(history: HistoryRecord[]): void {
  writeJson(KEYS.history, history.slice(0, 120));
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function buildBackupPayload(data: {
  preferences: UnitPreferences;
  plots: SavedMapPlot[];
  batwaraProjects: SavedBatwaraProject[];
  reports: ReportDocument[];
  history: HistoryRecord[];
}): AppBackupPayload {
  return {
    format: 'zameencad_portable_project',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
  };
}

export function parseBackupPayload(rawText: string): AppBackupPayload | null {
  try {
    const obj = JSON.parse(rawText);
    if (!obj || typeof obj !== 'object') return null;
    if (obj.format !== 'zameencad_portable_project') return null;
    return obj as AppBackupPayload;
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
      notes: 'Hand-worked benchmark plot: 82.5 ft × 33 ft = 2,722.5 sq.ft = 2 Kattha (5.5 hath) = 6.25 Dismil.',
      color: '#145c43',
    },
    {
      id: 'sample_irreg_field',
      name: 'Demo Plot — Irregular Roadside Field',
      source: 'sample',
      createdAt: new Date().toISOString(),
      areaSqFt: 13612.5,
      perimeterFt: 472,
      localPoints: [
        { x: 0, y: 12 },
        { x: 148, y: 0 },
        { x: 162, y: 88 },
        { x: 10, y: 98 },
      ],
      khataNo: '89',
      khesraNo: '1637',
      mauza: 'Sample Mauza',
      notes: 'Slightly skewed 4-sided plot suitable for testing Batwara CAD angled partition cuts.',
      color: '#d96b27',
    },
  ];
}
