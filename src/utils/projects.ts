import type { LandProject } from '../types';
import { makeId } from './storage';

export interface ProjectDraftInput {
  name: string;
  district?: string;
  anchal?: string;
  mouza?: string;
  khataNo?: string;
  khesraNo?: string;
  ownerName?: string;
  notes?: string;
  standardId?: string;
}

export function createLandProject(input: ProjectDraftInput): LandProject {
  const now = new Date().toISOString();
  return {
    id: makeId('proj'),
    name: input.name.trim() || 'Untitled Bihar Survey Project',
    district: (input.district ?? '').trim(),
    anchal: (input.anchal ?? '').trim(),
    mouza: (input.mouza ?? '').trim(),
    khataNo: (input.khataNo ?? '').trim(),
    khesraNo: (input.khesraNo ?? '').trim(),
    ownerName: (input.ownerName ?? '').trim(),
    notes: (input.notes ?? '').trim(),
    archived: false,
    standardId: input.standardId || 'laggi_5.5',
    plotIds: [],
    batwaraIds: [],
    reportIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function duplicateLandProject(source: LandProject): LandProject {
  const now = new Date().toISOString();
  return {
    ...source,
    id: makeId('proj'),
    name: `${source.name} (Copy)`,
    archived: false,
    plotIds: [...source.plotIds],
    batwaraIds: [...source.batwaraIds],
    reportIds: [...source.reportIds],
    createdAt: now,
    updatedAt: now,
  };
}

export type ProjectFilter = 'all' | 'active' | 'archived';
export type ProjectSort = 'updated' | 'created' | 'name';

export function filterAndSortProjects(
  projects: LandProject[],
  query: string,
  filter: ProjectFilter,
  sort: ProjectSort
): LandProject[] {
  const q = query.trim().toLowerCase();
  const filtered = projects.filter((p) => {
    if (filter === 'active' && p.archived) return false;
    if (filter === 'archived' && !p.archived) return false;
    if (!q) return true;
    const hay = [p.name, p.district, p.anchal, p.mouza, p.khataNo, p.khesraNo, p.ownerName, p.notes]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'created') return b.createdAt.localeCompare(a.createdAt);
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function isValidLandProject(x: unknown): x is LandProject {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.createdAt === 'string' &&
    typeof p.updatedAt === 'string'
  );
}
