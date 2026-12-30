import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  FileText,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  GitBranch,
  HardDrive,
  Map as MapIcon,
  MapPin,
  Ruler,
  ScrollText,
  Triangle,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { formatAreaPrimary, formatNumber, getActiveBiharFactors, getActiveStandardBadge } from '../data/units';
import type {
  AppRoute,
  LandProject,
  ReportDocument,
  SavedBatwaraProject,
  SavedMapPlot,
  UnitPreferences,
} from '../types';
import { EmptyState } from './EmptyState';

interface DashboardViewProps {
  lang: Lang;
  prefs: UnitPreferences;
  online: boolean;
  activeProject: LandProject | null;
  projects: LandProject[];
  plots: SavedMapPlot[];
  batwaraProjects: SavedBatwaraProject[];
  reports: ReportDocument[];
  onNavigate: (route: AppRoute) => void;
  onCreateProject: () => void;
  onOpenProject: (proj: LandProject) => void;
  onOpenBatwaraProject: (proj: SavedBatwaraProject) => void;
  onOpenReport: (doc: ReportDocument) => void;
  onOpenCalc: () => void;
}

export function DashboardView({
  lang,
  prefs,
  online,
  activeProject,
  projects,
  plots,
  batwaraProjects,
  reports,
  onNavigate,
  onCreateProject,
  onOpenProject,
  onOpenBatwaraProject,
  onOpenReport,
  onOpenCalc,
}: DashboardViewProps) {
  const [storageLabel, setStorageLabel] = useState<string>('—');
  const stdBadge = getActiveStandardBadge(prefs);
  const factors = getActiveBiharFactors(prefs);

  useEffect(() => {
    let active = true;
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      navigator.storage
        .estimate()
        .then((est) => {
          if (!active) return;
          const usedMb = ((est.usage ?? 0) / (1024 * 1024)).toFixed(2);
          setStorageLabel(`${usedMb} MB`);
        })
        .catch(() => {
          if (active) setStorageLabel('Local');
        });
    }
    return () => {
      active = false;
    };
  }, [plots.length, batwaraProjects.length, reports.length, projects.length]);

  const activeProjects = projects.filter((p) => !p.archived);
  const totalMeasuredSqFt = plots.reduce((acc, p) => acc + (Number.isFinite(p.areaSqFt) ? p.areaSqFt : 0), 0);

  const quickActions = [
    { label: tr(lang, 'dashActMeasure'), icon: Ruler, onClick: () => onNavigate('measure') },
    { label: tr(lang, 'dashActDrawPlot'), icon: MapIcon, onClick: () => onNavigate('map') },
    { label: tr(lang, 'dashActDivide'), icon: GitBranch, onClick: () => onNavigate('batwara') },
    { label: tr(lang, 'dashActCalcArea'), icon: Triangle, onClick: () => onNavigate('geometry') },
    { label: tr(lang, 'dashActConvert'), icon: ArrowLeftRight, onClick: () => onNavigate('converter') },
    { label: tr(lang, 'dashActNaksha'), icon: ScrollText, onClick: () => onNavigate('naksha') },
    { label: tr(lang, 'dashActReport'), icon: FileText, onClick: () => onNavigate('report') },
    { label: tr(lang, 'calculatorTitle'), icon: Calculator, onClick: onOpenCalc },
  ];

  return (
    <div className="stack-lg">
      {/* Compact Workspace Header */}
      <div className="dash-header">
        <div>
          <h1>{tr(lang, 'dashTitle')}</h1>
          <p>{tr(lang, 'dashSubtitle')}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={onCreateProject}>
            <FolderPlus size={15} aria-hidden="true" />
            {tr(lang, 'dashNewProject')}
          </button>
          <button type="button" className="btn" onClick={() => onNavigate('projects')}>
            <FolderOpen size={15} aria-hidden="true" />
            {tr(lang, 'dashOpenProject')}
          </button>
        </div>
      </div>

      {/* Real Operational Metrics Row */}
      <section className="kpi-grid" aria-label="Workspace statistics">
        <div className="kpi-card">
          <span className="kpi-label">{tr(lang, 'dashStatProjects')}</span>
          <span className="kpi-val tabular">{activeProjects.length}</span>
          <span className="kpi-sub">
            {activeProject ? `${tr(lang, 'projActiveBadge')}: ${activeProject.name}` : tr(lang, 'shellNoActiveProject')}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{tr(lang, 'dashStatPlots')}</span>
          <span className="kpi-val tabular">{plots.length}</span>
          <span className="kpi-sub mono">
            {plots.length > 0 ? `${formatNumber(totalMeasuredSqFt / 435.6, 2)} ${tr(lang, 'dismil')}` : '—'}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{tr(lang, 'dashStatBatwara')}</span>
          <span className="kpi-val tabular">{batwaraProjects.length}</span>
          <span className="kpi-sub">{tr(lang, 'navBatwaraCad')}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{tr(lang, 'dashStatReports')}</span>
          <span className="kpi-val tabular">{reports.length}</span>
          <span className="kpi-sub">{tr(lang, 'navLandReports')}</span>
        </div>
      </section>

      {/* Quick Actions Strip */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">{tr(lang, 'dashQuickActions')}</h2>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate('settings')}>
            <MapPin size={13} aria-hidden="true" /> {stdBadge} ({formatNumber(factors.kattha, 0)} {tr(lang, 'sqft')})
          </button>
        </div>
        <div className="quick-actions-grid">
          {quickActions.map((a) => {
            const Icon = a.icon;
            return (
              <button key={a.label} type="button" className="qa-btn" onClick={a.onClick}>
                <span className="qa-icon" aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span>{a.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Two-column Operational Workspace */}
      <div className="dash-columns">
        <div className="stack">
          {/* Recent Projects */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <FolderKanban size={16} aria-hidden="true" /> {tr(lang, 'dashRecentProjects')}
              </h2>
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('projects')}>
                {tr(lang, 'viewAll')}
              </button>
            </div>
            {activeProjects.length === 0 ? (
              <EmptyState
                icon={FolderKanban}
                title={tr(lang, 'projEmptyTitle')}
                description={tr(lang, 'projEmptyDesc')}
                action={
                  <button type="button" className="btn btn-primary btn-sm" onClick={onCreateProject}>
                    <FolderPlus size={14} aria-hidden="true" /> {tr(lang, 'projCreate')}
                  </button>
                }
              />
            ) : (
              <div className="list-clean">
                {activeProjects.slice(0, 4).map((p) => (
                  <button key={p.id} type="button" className="list-row" onClick={() => onOpenProject(p)}>
                    <div className="list-row-main">
                      <strong>{p.name}</strong>
                      <span>
                        {[p.mouza, p.district, p.khesraNo ? `${tr(lang, 'plotNo')} ${p.khesraNo}` : '']
                          .filter(Boolean)
                          .join(' · ') || new Date(p.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                    {activeProject?.id === p.id && <span className="badge">{tr(lang, 'projActiveBadge')}</span>}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Recently Measured Plots */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <MapIcon size={16} aria-hidden="true" /> {tr(lang, 'dashRecentPlots')}
              </h2>
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('records')}>
                {tr(lang, 'viewAll')}
              </button>
            </div>
            {plots.length === 0 ? (
              <EmptyState
                icon={MapIcon}
                title={tr(lang, 'recNoPlots')}
                description={tr(lang, 'dashOfflineNote')}
              />
            ) : (
              <div className="list-clean">
                {plots.slice(0, 5).map((p) => (
                  <div key={p.id} className="list-row static">
                    <div className="list-row-main">
                      <strong>{p.name}</strong>
                      <span className="mono">
                        {localizeBreakdown(formatAreaPrimary(p.areaSqFt, prefs), lang)} · {formatNumber(p.areaSqFt, 1)} {tr(lang, 'sqft')}
                      </span>
                    </div>
                    <span className="badge badge-muted">{p.source}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="stack">
          {/* System, Unit Standard & Storage Status */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">{tr(lang, 'dashStatusCard')}</h2>
            </div>
            <div className="status-rows">
              <div className="status-row">
                <span className="status-row-label">
                  {online ? <Wifi size={14} aria-hidden="true" /> : <WifiOff size={14} aria-hidden="true" />}
                  {online ? tr(lang, 'shellOnline') : tr(lang, 'shellOffline')}
                </span>
                <span className={`status-dot ${online ? 'ok' : 'warn'}`} aria-hidden="true" />
              </div>
              <div className="status-row">
                <span className="status-row-label">
                  <HardDrive size={14} aria-hidden="true" /> {tr(lang, 'dashStorageEst')}
                </span>
                <span className="mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>{storageLabel}</span>
              </div>
              <div className="status-row">
                <span className="status-row-label">
                  <MapPin size={14} aria-hidden="true" /> {tr(lang, 'dashActiveStd')}
                </span>
                <span className="badge">{stdBadge}</span>
              </div>
            </div>
            <p className="muted-note">{tr(lang, 'dashOfflineNote')}</p>
          </section>

          {/* Saved Batwara Plans */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <GitBranch size={16} aria-hidden="true" /> {tr(lang, 'dashRecentBatwara')}
              </h2>
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('batwara')}>
                {tr(lang, 'navBatwaraCad')}
              </button>
            </div>
            {batwaraProjects.length === 0 ? (
              <p className="muted-note" style={{ marginTop: 0 }}>{tr(lang, 'recNoBatwara')}</p>
            ) : (
              <div className="list-clean">
                {batwaraProjects.slice(0, 3).map((b) => (
                  <button key={b.id} type="button" className="list-row" onClick={() => onOpenBatwaraProject(b)}>
                    <div className="list-row-main">
                      <strong>{b.name}</strong>
                      <span className="mono">
                        {b.shares.length} shares · {b.angleDeg}° · {formatNumber(b.totalAreaSqFt / 435.6, 2)} {tr(lang, 'dismil')}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Report History */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <FileText size={16} aria-hidden="true" /> {tr(lang, 'dashRecentReports')}
              </h2>
              <button type="button" className="btn btn-sm" onClick={() => onNavigate('report')}>
                {tr(lang, 'navLandReports')}
              </button>
            </div>
            {reports.length === 0 ? (
              <p className="muted-note" style={{ marginTop: 0 }}>{tr(lang, 'recNoReports')}</p>
            ) : (
              <div className="list-clean">
                {reports.slice(0, 3).map((r) => (
                  <button key={r.id} type="button" className="list-row" onClick={() => onOpenReport(r)}>
                    <div className="list-row-main">
                      <strong>{r.title}</strong>
                      <span>
                        {r.mouza || '—'} · {new Date(r.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
