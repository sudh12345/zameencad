import { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  Pencil,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { BIHAR_UNIT_STANDARDS } from '../data/units';
import type { LandProject } from '../types';
import {
  createLandProject,
  duplicateLandProject,
  filterAndSortProjects,
  isValidLandProject,
} from '../utils/projects';
import type { ProjectFilter, ProjectSort } from '../utils/projects';
import { downloadTextFile } from '../utils/storage';
import { AppDialog } from './AppDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState } from './EmptyState';

interface ProjectsViewProps {
  lang: Lang;
  projects: LandProject[];
  activeProjectId: string | null;
  defaultStandardId: string;
  onChangeProjects: (next: LandProject[]) => void;
  onSelectActiveProject: (proj: LandProject) => void;
  openCreateSignal?: number;
  notify: (msg: string) => void;
}

interface DraftForm {
  id: string | null;
  name: string;
  district: string;
  anchal: string;
  mouza: string;
  khataNo: string;
  khesraNo: string;
  ownerName: string;
  notes: string;
  standardId: string;
}

function emptyDraft(standardId: string): DraftForm {
  return {
    id: null,
    name: '',
    district: '',
    anchal: '',
    mouza: '',
    khataNo: '',
    khesraNo: '',
    ownerName: '',
    notes: '',
    standardId,
  };
}

export function ProjectsView({
  lang,
  projects,
  activeProjectId,
  defaultStandardId,
  onChangeProjects,
  onSelectActiveProject,
  notify,
}: ProjectsViewProps) {
  const importRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ProjectFilter>('active');
  const [sort, setSort] = useState<ProjectSort>('updated');
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<DraftForm>(() => emptyDraft(defaultStandardId));
  const [pendingDelete, setPendingDelete] = useState<LandProject | null>(null);

  const visible = useMemo(
    () => filterAndSortProjects(projects, query, filter, sort),
    [projects, query, filter, sort]
  );

  const openCreate = () => {
    setDraft(emptyDraft(defaultStandardId));
    setModalOpen(true);
  };

  const openEdit = (p: LandProject) => {
    setDraft({
      id: p.id,
      name: p.name,
      district: p.district,
      anchal: p.anchal,
      mouza: p.mouza,
      khataNo: p.khataNo,
      khesraNo: p.khesraNo,
      ownerName: p.ownerName,
      notes: p.notes,
      standardId: p.standardId,
    });
    setModalOpen(true);
  };

  const saveDraft = () => {
    const trimmedName = draft.name.trim();
    if (!trimmedName) {
      notify(tr(lang, 'geomInvalidInputs'));
      return;
    }

    if (draft.id) {
      const updated = projects.map((p) =>
        p.id === draft.id
          ? {
              ...p,
              name: trimmedName,
              district: draft.district.trim(),
              anchal: draft.anchal.trim(),
              mouza: draft.mouza.trim(),
              khataNo: draft.khataNo.trim(),
              khesraNo: draft.khesraNo.trim(),
              ownerName: draft.ownerName.trim(),
              notes: draft.notes.trim(),
              standardId: draft.standardId,
              updatedAt: new Date().toISOString(),
            }
          : p
      );
      onChangeProjects(updated);
      notify(`${trimmedName}`);
    } else {
      const created = createLandProject({ ...draft, name: trimmedName });
      onChangeProjects([created, ...projects]);
      onSelectActiveProject(created);
      notify(`${created.name}`);
    }
    setModalOpen(false);
  };

  const exportSingleProject = (p: LandProject) => {
    downloadTextFile(
      `${p.name.replaceAll(/\s+/g, '_') || 'project'}.zproj.json`,
      JSON.stringify({ format: 'zameencad_project_v1', exportedAt: new Date().toISOString(), project: p }, null, 2),
      'application/json'
    );
    notify(tr(lang, 'recBackupOk'));
  };

  const handleImportProject = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Record<string, unknown>;
        const candidate = parsed.project ?? parsed;
        if (!isValidLandProject(candidate)) {
          notify(tr(lang, 'recBackupErr'));
          return;
        }
        const imported: LandProject = {
          ...candidate,
          id: candidate.id,
          updatedAt: new Date().toISOString(),
          archived: Boolean(candidate.archived),
          plotIds: Array.isArray(candidate.plotIds) ? candidate.plotIds : [],
          batwaraIds: Array.isArray(candidate.batwaraIds) ? candidate.batwaraIds : [],
          reportIds: Array.isArray(candidate.reportIds) ? candidate.reportIds : [],
        };
        const exists = projects.some((p) => p.id === imported.id);
        onChangeProjects(exists ? projects.map((p) => (p.id === imported.id ? imported : p)) : [imported, ...projects]);
        notify(`${imported.name}`);
      } catch {
        notify(tr(lang, 'recBackupErr'));
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'projTitle')}</h1>
          <p>{tr(lang, 'projSubtitle')}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
            <Upload size={14} aria-hidden="true" /> {tr(lang, 'projImportJson')}
          </button>
          <input ref={importRef} type="file" accept=".json" hidden onChange={handleImportProject} />
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <FolderPlus size={14} aria-hidden="true" /> {tr(lang, 'projCreate')}
          </button>
        </div>
      </div>

      {/* Filter / Search / Sort Toolbar */}
      <div className="card toolbar-strip">
        <div className="search-field">
          <Search size={15} aria-hidden="true" />
          <input
            className="search-input"
            placeholder={tr(lang, 'projSearchPh')}
            aria-label={tr(lang, 'projSearchPh')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="row" style={{ gap: 8 }}>
          <div className="segmented" role="group" aria-label="Filter projects">
            {(['active', 'archived', 'all'] as ProjectFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                className="seg-btn"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {f === 'active'
                  ? tr(lang, 'projFilterActive')
                  : f === 'archived'
                    ? tr(lang, 'projFilterArchived')
                    : tr(lang, 'projFilterAll')}
              </button>
            ))}
          </div>
          <select
            className="select"
            aria-label="Sort projects"
            style={{ width: 'auto', minBlockSize: 34, fontSize: '0.82rem' }}
            value={sort}
            onChange={(e) => setSort(e.target.value as ProjectSort)}
          >
            <option value="updated">{tr(lang, 'projSortUpdated')}</option>
            <option value="created">{tr(lang, 'projSortCreated')}</option>
            <option value="name">{tr(lang, 'projSortName')}</option>
          </select>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title={tr(lang, 'projEmptyTitle')}
          description={tr(lang, 'projEmptyDesc')}
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
              <FolderPlus size={14} aria-hidden="true" /> {tr(lang, 'projCreate')}
            </button>
          }
        />
      ) : (
        <div className="projects-grid">
          {visible.map((p) => {
            const isActive = p.id === activeProjectId;
            return (
              <article key={p.id} className={`card project-card${isActive ? ' active' : ''}`}>
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <h2 className="project-card-title">{p.name}</h2>
                    <div className="project-card-meta">
                      {[p.mouza, p.anchal, p.district].filter(Boolean).join(' · ') || 'Bihar'}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    {isActive && <span className="badge">{tr(lang, 'projActiveBadge')}</span>}
                    {p.archived && <span className="badge badge-warn">{tr(lang, 'projArchivedBadge')}</span>}
                  </div>
                </div>

                <div className="project-kv">
                  {p.khataNo && (
                    <span>
                      <strong>{tr(lang, 'khataNo')}:</strong> {p.khataNo}
                    </span>
                  )}
                  {p.khesraNo && (
                    <span>
                      <strong>{tr(lang, 'plotNo')}:</strong> {p.khesraNo}
                    </span>
                  )}
                  {p.ownerName && (
                    <span>
                      <strong>{tr(lang, 'projOwner')}:</strong> {p.ownerName}
                    </span>
                  )}
                </div>

                {p.notes && <p className="project-card-notes">{p.notes}</p>}

                <div className="project-card-foot">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onSelectActiveProject(p)}
                  >
                    <FolderOpen size={13} aria-hidden="true" /> {tr(lang, 'projSetActive')}
                  </button>
                  <div className="row" style={{ gap: 4 }}>
                    <button type="button" className="btn btn-icon btn-sm" title={tr(lang, 'projEdit')} aria-label={tr(lang, 'projEdit')} onClick={() => openEdit(p)}>
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      title={tr(lang, 'projDuplicate')}
                      aria-label={tr(lang, 'projDuplicate')}
                      onClick={() => onChangeProjects([duplicateLandProject(p), ...projects])}
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      title={p.archived ? tr(lang, 'projUnarchive') : tr(lang, 'projArchive')}
                      aria-label={p.archived ? tr(lang, 'projUnarchive') : tr(lang, 'projArchive')}
                      onClick={() =>
                        onChangeProjects(
                          projects.map((x) =>
                            x.id === p.id ? { ...x, archived: !x.archived, updatedAt: new Date().toISOString() } : x
                          )
                        )
                      }
                    >
                      {p.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
                    </button>
                    <button type="button" className="btn btn-icon btn-sm" title={tr(lang, 'projExportJson')} aria-label={tr(lang, 'projExportJson')} onClick={() => exportSingleProject(p)}>
                      <Download size={13} />
                    </button>
                    <button type="button" className="btn btn-danger btn-icon btn-sm" title={tr(lang, 'delete')} aria-label={`${tr(lang, 'delete')} ${p.name}`} onClick={() => setPendingDelete(p)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Project Modal */}
      <AppDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={draft.id ? tr(lang, 'projEdit') : tr(lang, 'projCreate')}
        wide
        footer={
          <>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              {tr(lang, 'cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={saveDraft}>
              {tr(lang, 'save')}
            </button>
          </>
        }
      >
        <div className="stack">
          <div className="grid-2">
            <div className="field">
              <label htmlFor="pf-name">{tr(lang, 'projName')}</label>
              <input id="pf-name" className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Danapur Khata 142 Survey" />
            </div>
            <div className="field">
              <label htmlFor="pf-std">{tr(lang, 'biharStandard')}</label>
              <select id="pf-std" className="select" value={draft.standardId} onChange={(e) => setDraft({ ...draft, standardId: e.target.value })}>
                {BIHAR_UNIT_STANDARDS.map((s) => (
                  <option key={s.id} value={s.id}>{s.shortLabel} — {s.regionHint}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid-3">
            <div className="field">
              <label htmlFor="pf-dist">{tr(lang, 'district')}</label>
              <input id="pf-dist" className="input" value={draft.district} onChange={(e) => setDraft({ ...draft, district: e.target.value })} placeholder="Patna" />
            </div>
            <div className="field">
              <label htmlFor="pf-anchal">{tr(lang, 'thanaAnchal')}</label>
              <input id="pf-anchal" className="input" value={draft.anchal} onChange={(e) => setDraft({ ...draft, anchal: e.target.value })} placeholder="Danapur" />
            </div>
            <div className="field">
              <label htmlFor="pf-mouza">{tr(lang, 'mouza')}</label>
              <input id="pf-mouza" className="input" value={draft.mouza} onChange={(e) => setDraft({ ...draft, mouza: e.target.value })} placeholder="Village / Mauza" />
            </div>
          </div>

          <div className="grid-3">
            <div className="field">
              <label htmlFor="pf-khata">{tr(lang, 'khataNo')}</label>
              <input id="pf-khata" className="input" value={draft.khataNo} onChange={(e) => setDraft({ ...draft, khataNo: e.target.value })} placeholder="142" />
            </div>
            <div className="field">
              <label htmlFor="pf-khesra">{tr(lang, 'plotNo')}</label>
              <input id="pf-khesra" className="input" value={draft.khesraNo} onChange={(e) => setDraft({ ...draft, khesraNo: e.target.value })} placeholder="3118" />
            </div>
            <div className="field">
              <label htmlFor="pf-owner">{tr(lang, 'projOwner')}</label>
              <input id="pf-owner" className="input" value={draft.ownerName} onChange={(e) => setDraft({ ...draft, ownerName: e.target.value })} />
            </div>
          </div>

          <div className="field">
            <label htmlFor="pf-notes">{tr(lang, 'projNotes')}</label>
            <textarea id="pf-notes" className="textarea" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
          </div>
        </div>
      </AppDialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={tr(lang, 'projDeleteConfirmTitle')}
        message={tr(lang, 'projDeleteConfirmMsg')}
        confirmLabel={tr(lang, 'delete')}
        cancelLabel={tr(lang, 'cancel')}
        onConfirm={() => {
          if (pendingDelete) {
            onChangeProjects(projects.filter((p) => p.id !== pendingDelete.id));
            notify(`${tr(lang, 'delete')}: ${pendingDelete.name}`);
          }
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
