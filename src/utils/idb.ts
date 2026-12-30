import type { ReportDocument, SavedBatwaraProject } from '../types';

export const IDB_DB_NAME = 'zameencad_bihar_db';
export const IDB_STORE_NAME = 'kv';
export const IDB_VERSION = 1;

export const HEAVY_STORAGE_KEYS = {
  reports: 'zameencad_reports_v1',
  batwara: 'zameencad_batwara_v1',
  projects: 'zameencad_projects_v1',
  nakshaDoc: 'zameencad_naksha_doc_v1',
  nakshaState: 'zameencad_naksha_state_v1',
} as const;

export interface PersistedNakshaDoc {
  kind: 'pdf' | 'image';
  name: string;
  mimeType: string;
  bytes: ArrayBuffer;
  pageCount: number;
  updatedAt: string;
}

export interface PersistedNakshaTracedPlot {
  id: string;
  pageIndex: number;
  name: string;
  khesraNo?: string;
  color: string;
  docPoints: Array<{ x: number; y: number }>;
  areaSqFt: number;
  perimeterFt: number;
  createdAt: string;
}

export interface PersistedNakshaState {
  currentPage: number;
  rotations: Record<number, 0 | 90 | 180 | 270>;
  pageScales: Record<
    number,
    {
      mode: 'preset' | 'calibrated';
      presetId: '16in_mile' | '64in_mile' | '32in_mile' | '1_4000' | '1_1000';
      feetPerDocUnit: number;
      calibration?: {
        p1: { x: number; y: number };
        p2: { x: number; y: number };
        realLengthValue: number;
        realLengthUnitId: string;
        realLengthFt: number;
        docDistance: number;
      };
    }
  >;
  tracedPlots: PersistedNakshaTracedPlot[];
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let idbErrorHandler: ((message: string) => void) | null = null;

export function registerIdbErrorHandler(fn: (message: string) => void): void {
  idbErrorHandler = fn;
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_DB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        idbErrorHandler?.('IndexedDB unavailable — using temporary in-memory storage.');
        resolve(null);
      };
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise<T | undefined>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => {
        idbErrorHandler?.('Failed to save heavy data to IndexedDB.');
        resolve(false);
      };
    } catch {
      idbErrorHandler?.('Failed to save heavy data to IndexedDB.');
      resolve(false);
    }
  });
}

export async function idbDelete(key: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export interface MigrationAdapters {
  readLocal: (key: string) => string | null;
  removeLocal: (key: string) => void;
  readIdb: <T>(key: string) => Promise<T | undefined>;
  writeIdb: <T>(key: string, value: T) => Promise<boolean>;
}

function parseArray<T>(raw: string | null): T[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

async function migrateOneKey<T>(key: string, adapters: MigrationAdapters): Promise<{ items: T[]; migrated: boolean }> {
  const existing = await adapters.readIdb<T[]>(key);
  const localRaw = adapters.readLocal(key);
  const localItems = parseArray<T>(localRaw);

  const idbEmpty = existing === undefined || (Array.isArray(existing) && existing.length === 0);

  if (idbEmpty && localItems && localItems.length > 0) {
    const ok = await adapters.writeIdb(key, localItems);
    if (ok) {
      adapters.removeLocal(key);
    }
    return { items: localItems, migrated: ok };
  }

  // If IDB already has data (or localStorage only had an empty/invalid payload), clean up lingering heavy key
  if (localRaw !== null && !idbEmpty) {
    adapters.removeLocal(key);
  } else if (localRaw !== null && localItems && localItems.length === 0) {
    adapters.removeLocal(key);
  }

  return { items: Array.isArray(existing) ? existing : [], migrated: false };
}

/**
 * Pure, testable one-time migration from localStorage to IndexedDB for
 * reports and Batwara CAD projects.
 */
export async function migrateLegacyHeavyStores(adapters: MigrationAdapters): Promise<{
  reports: ReportDocument[];
  batwaraProjects: SavedBatwaraProject[];
  migratedReports: boolean;
  migratedBatwara: boolean;
}> {
  const [reportsRes, batwaraRes] = await Promise.all([
    migrateOneKey<ReportDocument>(HEAVY_STORAGE_KEYS.reports, adapters),
    migrateOneKey<SavedBatwaraProject>(HEAVY_STORAGE_KEYS.batwara, adapters),
  ]);
  return {
    reports: reportsRes.items,
    batwaraProjects: batwaraRes.items,
    migratedReports: reportsRes.migrated,
    migratedBatwara: batwaraRes.migrated,
  };
}

export async function hydrateHeavyStores(): Promise<{
  reports: ReportDocument[];
  batwaraProjects: SavedBatwaraProject[];
  migratedCount: number;
}> {
  const result = await migrateLegacyHeavyStores({
    readLocal: (key) => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    removeLocal: (key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        // ignore
      }
    },
    readIdb: idbGet,
    writeIdb: idbSet,
  });

  const migratedCount =
    (result.migratedReports ? result.reports.length : 0) +
    (result.migratedBatwara ? result.batwaraProjects.length : 0);

  return {
    reports: result.reports,
    batwaraProjects: result.batwaraProjects,
    migratedCount,
  };
}

export async function saveNakshaDoc(doc: PersistedNakshaDoc): Promise<boolean> {
  return idbSet(HEAVY_STORAGE_KEYS.nakshaDoc, doc);
}

export async function loadNakshaDoc(): Promise<PersistedNakshaDoc | null> {
  const val = await idbGet<PersistedNakshaDoc>(HEAVY_STORAGE_KEYS.nakshaDoc);
  if (!val || !(val.bytes instanceof ArrayBuffer || ArrayBuffer.isView(val.bytes))) {
    return null;
  }
  const bytes =
    val.bytes instanceof ArrayBuffer
      ? val.bytes
      : (val.bytes as ArrayBufferView).buffer.slice(
          (val.bytes as ArrayBufferView).byteOffset,
          (val.bytes as ArrayBufferView).byteOffset + (val.bytes as ArrayBufferView).byteLength
        );
  return { ...val, bytes: bytes as ArrayBuffer };
}

export async function saveNakshaState(state: PersistedNakshaState): Promise<boolean> {
  return idbSet(HEAVY_STORAGE_KEYS.nakshaState, state);
}

export async function loadNakshaState(): Promise<PersistedNakshaState | null> {
  const val = await idbGet<PersistedNakshaState>(HEAVY_STORAGE_KEYS.nakshaState);
  if (!val || typeof val !== 'object') return null;
  return val;
}

export async function clearNakshaSession(): Promise<void> {
  await Promise.all([
    idbDelete(HEAVY_STORAGE_KEYS.nakshaDoc),
    idbDelete(HEAVY_STORAGE_KEYS.nakshaState),
  ]);
}

export async function loadProjectsIdb<T>(): Promise<T[]> {
  const val = await idbGet<T[]>(HEAVY_STORAGE_KEYS.projects);
  return Array.isArray(val) ? val : [];
}

export async function saveProjectsIdb<T>(projects: T[]): Promise<boolean> {
  return idbSet(HEAVY_STORAGE_KEYS.projects, projects);
}


