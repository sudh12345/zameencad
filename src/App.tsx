import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Calculator,
  FileText,
  FolderKanban,
  FolderOpen,
  GitBranch,
  LayoutDashboard,
  Languages,
  Map as MapIcon,
  MapPin,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Ruler,
  ScrollText,
  Search,
  Settings,
  Sun,
  Triangle,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BrandLogo } from './components/BrandMark';
import { CommandPalette } from './components/CommandPalette';
import { FloatingCalculator } from './components/FloatingCalculator';
import { GeometryCalculator } from './components/GeometryCalculator';
import { DashboardView } from './components/DashboardView';
import { MeasureHubView } from './components/MeasureHubView';
import { ProjectsView } from './components/ProjectsView';
import { SettingsView } from './components/SettingsView';
import { UnitConverter } from './components/UnitConverter';
import { UnitSettingsDialog } from './components/UnitSettingsDialog';
import { tr } from './data/i18n';
import type { Lang } from './data/i18n';
import { formatSplitBreakdown, getActiveStandardBadge } from './data/units';
import { applyServiceWorkerUpdate, SW_UPDATE_EVENT } from './main';
import type {
  AppBackupPayload,
  AppRoute,
  GeometryToolId,
  HistoryRecord,
  LandProject,
  PreloadedNakshaOverlay,
  RecordsTabId,
  ReportDocument,
  ReportEmbeddedMap,
  SavedBatwaraProject,
  SavedMapPlot,
  UnitPreferences,
} from './types';
import { normalizeSvgVertices } from './utils/geometry';
import {
  HEAVY_STORAGE_KEYS,
  hydrateHeavyStores,
  idbSet,
  loadProjectsIdb,
  registerIdbErrorHandler,
  saveProjectsIdb,
} from './utils/idb';
import {
  buildBackupPayload,
  createSamplePlots,
  downloadTextFile,
  escapeXml,
  loadActiveProjectId,
  loadHistory,
  loadLang,
  loadPlots,
  loadPreferences,
  loadSidebarCollapsed,
  makeId,
  registerStorageErrorHandler,
  saveActiveProjectId,
  saveHistory,
  saveLang,
  savePlots,
  savePreferences,
  saveSidebarCollapsed,
} from './utils/storage';
import { applyThemePreference, loadThemePreference, THEME_STORAGE_KEY } from './utils/theme';
import type { ThemePreference } from './utils/theme';

// Lazy-load heavy modules to split the production bundle cleanly
const NakshaStudio = lazy(() =>
  import('./components/NakshaStudio').then((m) => ({ default: m.NakshaStudio }))
);
const SatelliteMap = lazy(() =>
  import('./components/SatelliteMap').then((m) => ({ default: m.SatelliteMap }))
);
const BatwaraCAD = lazy(() =>
  import('./components/BatwaraCAD').then((m) => ({ default: m.BatwaraCAD }))
);
const LandReportEditor = lazy(() =>
  import('./components/LandReportEditor').then((m) => ({ default: m.LandReportEditor }))
);
const RecordsView = lazy(() =>
  import('./components/RecordsView').then((m) => ({ default: m.RecordsView }))
);

function createInitialReport(): ReportDocument {
  return {
    id: makeId('rpt'),
    title: 'Bihar Land Measurement Report',
    updatedAt: new Date().toISOString(),
    orientation: 'portrait',
    pageStyle: 'bordered',
    fontFamily: 'sans',
    fontSizePt: 13,
    mouza: 'Sample Mauza',
    thanaAnchal: '',
    district: 'Patna',
    khataNo: '142',
    plotNo: '3118',
    areaSummary: '',
    north: 'Village Road',
    south: 'Plot No 3119',
    east: 'Canal Bank',
    west: 'Plot No 3117',
    notes: 'Field measurements verified using tape and diagonal check. Provisional estimate only.',
    entries: [
      { id: makeId('row'), khata: '142', khesra: '3118', rakba: '2 Kattha (6.25 Dismil)', color: '#145c43', owner: 'Part A' },
      { id: makeId('row'), khata: '142', khesra: '3119', rakba: '1 Kattha 10 Dhur', color: '#c45d2a', owner: 'Part B' },
    ],
    maps: [],
    sellerName: '',
    buyerName: '',
    surveyorName: '',
    surveyorMobile: '',
    reportDate: new Date().toLocaleDateString('en-IN'),
    signatures: {},
  };
}

function ViewFallback({ lang }: { lang: Lang }) {
  return (
    <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>
      {tr(lang, 'loadingModule')}
    </div>
  );
}

interface NavItemDef {
  id: AppRoute;
  labelKey: string;
  group: 'workspace' | 'cad' | 'tools' | 'data';
  icon: LucideIcon;
}

const NAV_DEFS: NavItemDef[] = [
  { id: 'dashboard', labelKey: 'navDashboard', group: 'workspace', icon: LayoutDashboard },
  { id: 'projects', labelKey: 'navProjects', group: 'workspace', icon: FolderKanban },
  { id: 'measure', labelKey: 'navMeasureHub', group: 'workspace', icon: Ruler },
  { id: 'map', labelKey: 'navMapWorkspace', group: 'cad', icon: MapIcon },
  { id: 'naksha', labelKey: 'navNakshaStudio', group: 'cad', icon: ScrollText },
  { id: 'batwara', labelKey: 'navBatwaraCad', group: 'cad', icon: GitBranch },
  { id: 'geometry', labelKey: 'navGeometryTools', group: 'tools', icon: Triangle },
  { id: 'converter', labelKey: 'navUnitConverter', group: 'tools', icon: ArrowLeftRight },
  { id: 'report', labelKey: 'navLandReports', group: 'data', icon: FileText },
  { id: 'records', labelKey: 'navRecordsHistory', group: 'data', icon: FolderOpen },
  { id: 'settings', labelKey: 'navSettings', group: 'data', icon: Settings },
];

export default function App() {
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => loadSidebarCollapsed());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>(() => loadThemePreference());
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const [openCreateProjectSignal, setOpenCreateProjectSignal] = useState(0);

  const [preloadedOverlay, setPreloadedOverlay] = useState<PreloadedNakshaOverlay | null>(null);
  const [lang, setLang] = useState<Lang>(() => loadLang());
  const [geomTool, setGeomTool] = useState<GeometryToolId>('heron');
  const [recordsTab, setRecordsTab] = useState<RecordsTabId>('cart');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [toast, setToast] = useState<string>('');

  const [prefs, setPrefs] = useState<UnitPreferences>(() => loadPreferences());
  const [plots, setPlots] = useState<SavedMapPlot[]>(() => {
    const existing = loadPlots();
    return existing.length > 0 ? existing : createSamplePlots();
  });
  const [projects, setProjects] = useState<LandProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => loadActiveProjectId());
  const [batwaraProjects, setBatwaraProjects] = useState<SavedBatwaraProject[]>([]);
  const [reports, setReports] = useState<ReportDocument[]>([]);
  const [heavyReady, setHeavyReady] = useState(false);

  const [activeReport, setActiveReport] = useState<ReportDocument>(() => createInitialReport());
  const [history, setHistory] = useState<HistoryRecord[]>(() => loadHistory());
  const [incomingBatwaraPlot, setIncomingBatwaraPlot] = useState<SavedMapPlot | null>(null);
  const [incomingBatwaraProject, setIncomingBatwaraProject] = useState<SavedBatwaraProject | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    registerStorageErrorHandler(notify);
    registerIdbErrorHandler(notify);
  }, [notify]);

  // Theme application & cross-tab synchronization
  useEffect(() => {
    applyThemePreference(theme);
  }, [theme]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) {
        setTheme(loadThemePreference());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Online / offline status & safe SW update banner
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const onSwUpdate = () => setSwUpdateAvailable(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener(SW_UPDATE_EVENT, onSwUpdate);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener(SW_UPDATE_EVENT, onSwUpdate);
    };
  }, []);

  // Global keyboard shortcuts (Ctrl/Cmd+K Command Palette, Ctrl+. Calculator)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '.') {
        e.preventDefault();
        setCalcOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Hydrate heavy stores + projects from IndexedDB
  useEffect(() => {
    let active = true;
    Promise.all([hydrateHeavyStores(), loadProjectsIdb<LandProject>()]).then(([res, loadedProjects]) => {
      if (!active) return;
      setReports(res.reports);
      setBatwaraProjects(res.batwaraProjects);
      setProjects(loadedProjects);
      setHeavyReady(true);
      if (res.migratedCount > 0) {
        notify(tr(loadLang(), 'recMigratedNote'));
      }
    });
    return () => {
      active = false;
    };
  }, [notify]);

  useEffect(() => saveLang(lang), [lang]);
  useEffect(() => { savePreferences(prefs); }, [prefs]);
  useEffect(() => { savePlots(plots); }, [plots]);
  useEffect(() => { saveHistory(history); }, [history]);
  useEffect(() => { saveActiveProjectId(activeProjectId); }, [activeProjectId]);
  useEffect(() => { saveSidebarCollapsed(sidebarCollapsed); }, [sidebarCollapsed]);

  // Persist heavy stores only after initial IndexedDB hydration completes
  useEffect(() => {
    if (!heavyReady) return;
    void idbSet(HEAVY_STORAGE_KEYS.batwara, batwaraProjects);
  }, [batwaraProjects, heavyReady]);

  useEffect(() => {
    if (!heavyReady) return;
    void idbSet(HEAVY_STORAGE_KEYS.reports, reports);
  }, [reports, heavyReady]);

  useEffect(() => {
    if (!heavyReady) return;
    void saveProjectsIdb(projects);
  }, [projects, heavyReady]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    setDrawerOpen(false);
  }, []);

  const logHistory = useCallback(
    (category: HistoryRecord['category'], title: string, inputsSummary: string, primaryResult: string, areaSqFt?: number) => {
      const rec: HistoryRecord = {
        id: makeId('hist'),
        createdAt: new Date().toISOString(),
        category,
        title,
        inputsSummary,
        primaryResult,
        areaSqFt,
        standardId: prefs.standardId,
        projectId: activeProjectId ?? undefined,
      };
      setHistory((prev) => [rec, ...prev.slice(0, 149)]);
    },
    [prefs.standardId, activeProjectId]
  );

  const handleSavePlot = (plot: SavedMapPlot) => {
    const stamped: SavedMapPlot = activeProjectId ? { ...plot, projectId: activeProjectId } : plot;
    setPlots((prev) => [stamped, ...prev]);
  };

  const handleOpenInBatwara = (plot: SavedMapPlot) => {
    setIncomingBatwaraProject(null);
    setIncomingBatwaraPlot(plot);
    navigate('batwara');
  };

  const handleOpenBatwaraProject = (proj: SavedBatwaraProject) => {
    setIncomingBatwaraPlot(null);
    setIncomingBatwaraProject(proj);
    navigate('batwara');
  };

  const handleClearIncomingBatwara = useCallback(() => {
    setIncomingBatwaraPlot(null);
    setIncomingBatwaraProject(null);
  }, []);

  const handleSelectActiveProject = useCallback(
    (proj: LandProject) => {
      setActiveProjectId(proj.id);
      setActiveReport((prev) => ({
        ...prev,
        projectId: proj.id,
        district: proj.district || prev.district,
        thanaAnchal: proj.anchal || prev.thanaAnchal,
        mouza: proj.mouza || prev.mouza,
        khataNo: proj.khataNo || prev.khataNo,
        plotNo: proj.khesraNo || prev.plotNo,
      }));
      notify(`${tr(lang, 'projOpened')}: ${proj.name}`);
      navigate('dashboard');
    },
    [lang, navigate, notify]
  );

  const handleCreateProjectFromDashboard = useCallback(() => {
    setOpenCreateProjectSignal((n) => n + 1);
    navigate('projects');
  }, [navigate]);

  const handleAddMapToReport = (mapItem: ReportEmbeddedMap) => {
    setActiveReport((prev) => ({
      ...prev,
      maps: [...prev.maps, mapItem],
      updatedAt: new Date().toISOString(),
    }));
    navigate('report');
  };

  const handleAddPlotToReport = (plot: SavedMapPlot, snapshotDataUrl?: string) => {
    const pts =
      plot.localPoints && plot.localPoints.length >= 3
        ? plot.localPoints
        : [
            { x: 0, y: 0 },
            { x: 80, y: 0 },
            { x: 80, y: 40 },
            { x: 0, y: 40 },
          ];
    const W = 420;
    const H = 260;
    const { transform } = normalizeSvgVertices(pts, W, H, 28);
    const poly = pts
      .map((p) => {
        const q = transform(p);
        return `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
      })
      .join(' ');
    const fillColor = plot.color || '#145c43';
    const label = plot.khesraNo ? `Plot ${plot.khesraNo}` : plot.name;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="background:#f8fbf9">
<polygon points="${poly}" fill="${escapeXml(fillColor)}" fill-opacity="0.22" stroke="${escapeXml(fillColor)}" stroke-width="2.4" stroke-linejoin="round" />
<text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-size="11" font-weight="700" fill="#163b2d">${escapeXml(label)}</text>
</svg>`;
    const mapEntry: ReportEmbeddedMap = snapshotDataUrl
      ? {
          id: makeId('rmap'),
          title: plot.name,
          dataUrl: snapshotDataUrl,
          strokeWidthMm: 0.5,
          labelScale: 1,
          fillColor,
          fillOpacity: 0.45,
          hatchAngle: 45,
          widthPct: 100,
        }
      : {
          id: makeId('rmap'),
          title: plot.name,
          svgMarkup: svg,
          vectorSource: {
            kind: 'plot',
            points: pts.map((p) => ({ ...p })),
            label,
          },
          strokeWidthMm: 0.5,
          labelScale: 1,
          fillColor,
          fillOpacity: 0.22,
          hatchAngle: 45,
          widthPct: 100,
        };
    setActiveReport((prev) => ({
      ...prev,
      mouza: prev.mouza || plot.mauza || '',
      plotNo: plot.khesraNo || prev.plotNo,
      notes: plot.notes ? [prev.notes, `${plot.name}: ${plot.notes}`].filter(Boolean).join('\n') : prev.notes,
      entries: [
        ...prev.entries,
        {
          id: makeId('row'),
          khata: plot.khataNo || prev.khataNo,
          khesra: plot.khesraNo || plot.name,
          rakba: formatSplitBreakdown(plot.areaSqFt, prefs),
          color: fillColor,
          owner: '',
        },
      ],
      maps: [...prev.maps, mapEntry],
      updatedAt: new Date().toISOString(),
    }));
    navigate('report');
    notify(tr(lang, 'addToReport'));
  };

  const handleSendToSatelliteOverlay = useCallback((overlay: PreloadedNakshaOverlay) => {
    setPreloadedOverlay(overlay);
    setRoute('map');
  }, []);

  const handleConsumePreloadedOverlay = useCallback(() => {
    setPreloadedOverlay(null);
  }, []);

  const handleSaveReport = (doc: ReportDocument) => {
    const stamped: ReportDocument = activeProjectId && !doc.projectId ? { ...doc, projectId: activeProjectId } : doc;
    setReports((prev) => {
      const idx = prev.findIndex((r) => r.id === stamped.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = stamped;
        return next;
      }
      return [stamped, ...prev];
    });
  };

  const handleExportBackup = useCallback(() => {
    const payload = buildBackupPayload({
      preferences: prefs,
      projects,
      plots,
      batwaraProjects,
      reports,
      history,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `zameencad-backup-${stamp}.zmap.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    notify(tr(lang, 'recBackupOk'));
  }, [prefs, projects, plots, batwaraProjects, reports, history, lang, notify]);

  const handleRestoreBackup = (payload: AppBackupPayload) => {
    setPrefs(payload.preferences);
    setPlots(payload.plots);
    setBatwaraProjects(payload.batwaraProjects);
    setReports(payload.reports);
    setHistory(payload.history);
    if (Array.isArray(payload.projects)) {
      setProjects(payload.projects);
    }
    setHeavyReady(true);
  };

  const cycleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'));
  }, []);

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  const stdBadge = getActiveStandardBadge(prefs);

  const navGroups = useMemo(() => {
    const labelFor = (g: NavItemDef['group']) => {
      if (g === 'workspace') return lang === 'hi' ? 'कार्यक्षेत्र' : 'Workspace';
      if (g === 'cad') return lang === 'hi' ? 'मैप एवं CAD' : 'Mapping & CAD';
      if (g === 'tools') return lang === 'hi' ? 'माप उपकरण' : 'Survey Tools';
      return lang === 'hi' ? 'रिपोर्ट और डेटा' : 'Records & System';
    };
    return (['workspace', 'cad', 'tools', 'data'] as const).map((group) => ({
      group,
      label: labelFor(group),
      items: NAV_DEFS.filter((n) => n.group === group),
    }));
  }, [lang]);

  const activeNavDef = NAV_DEFS.find((n) => n.id === route) ?? NAV_DEFS[0];
  const activeRouteTitle = tr(lang, activeNavDef.labelKey);

  const cmdNavItems = useMemo(
    () =>
      NAV_DEFS.map((n) => ({
        id: n.id,
        label: tr(lang, n.labelKey),
        group: n.group,
        icon: n.icon,
      })),
    [lang]
  );

  const mobileBottomItems: Array<{ id: AppRoute; label: string; icon: LucideIcon }> = [
    { id: 'dashboard', label: tr(lang, 'navDashboard'), icon: LayoutDashboard },
    { id: 'projects', label: tr(lang, 'navProjects'), icon: FolderKanban },
    { id: 'naksha', label: tr(lang, 'mapModeNaksha'), icon: ScrollText },
    { id: 'batwara', label: tr(lang, 'navBatwara'), icon: GitBranch },
  ];

  const isFullBleed = route === 'map' || route === 'naksha' || route === 'report' || route === 'batwara';

  const renderSidebarLinks = (closeOnPick: boolean) => (
    <nav className="sidebar-nav" aria-label="Primary navigation">
      {navGroups.map((grp) => (
        <div key={grp.group}>
          <div className="sidebar-group-label">{grp.label}</div>
          {grp.items.map((item) => {
            const Icon = item.icon;
            const label = tr(lang, item.labelKey);
            return (
              <button
                key={item.id}
                type="button"
                className="sidebar-link"
                aria-current={route === item.id ? 'page' : undefined}
                title={sidebarCollapsed && !closeOnPick ? label : undefined}
                onClick={() => {
                  setRoute(item.id);
                  if (closeOnPick) setDrawerOpen(false);
                }}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className={`app-shell${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      {/* Desktop Collapsible Sidebar */}
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <button
            type="button"
            className="brand-btn"
            onClick={() => navigate('dashboard')}
            aria-label={tr(lang, 'appName')}
          >
            <BrandLogo size={30} />
            <span className="brand-text">
              <span className="brand-title">{tr(lang, 'appName')}</span>
              <span className="brand-sub">{tr(lang, 'appSubtitle')}</span>
            </span>
          </button>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setSidebarCollapsed(true)}
            aria-label={lang === 'hi' ? 'साइडबार संकुचित करें' : 'Collapse sidebar'}
            title={lang === 'hi' ? 'साइडबार संकुचित करें' : 'Collapse sidebar'}
          >
            <PanelLeftClose size={15} aria-hidden="true" />
          </button>
        </div>

        {renderSidebarLinks(false)}

        <div className="sidebar-footer">
          {sidebarCollapsed && (
            <button
              type="button"
              className="sidebar-expand-btn"
              onClick={() => setSidebarCollapsed(false)}
              aria-label={lang === 'hi' ? 'साइडबार खोलें' : 'Expand sidebar'}
              title={lang === 'hi' ? 'साइडबार खोलें' : 'Expand sidebar'}
            >
              <PanelLeftOpen size={15} aria-hidden="true" />
            </button>
          )}
          <div className="sidebar-status-chip" title={online ? tr(lang, 'statusOnline') : tr(lang, 'statusOffline')}>
            <span className={`online-dot${online ? '' : ' offline'}`} aria-hidden="true" />
            <span>{online ? tr(lang, 'statusOnline') : tr(lang, 'statusOffline')}</span>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {drawerOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <aside className="mobile-drawer" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div className="mobile-drawer-head">
              <span className="brand-btn" style={{ padding: 0 }}>
                <BrandLogo size={28} />
                <span className="brand-text">
                  <span className="brand-title">{tr(lang, 'appName')}</span>
                  <span className="brand-sub">{tr(lang, 'appSubtitle')}</span>
                </span>
              </span>
              <button
                type="button"
                className="sidebar-collapse-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            {renderSidebarLinks(true)}
            <div className="sidebar-footer">
              <div className="sidebar-status-chip">
                {online ? <Wifi size={13} aria-hidden="true" /> : <WifiOff size={13} aria-hidden="true" />}
                <span>{online ? tr(lang, 'statusOnline') : tr(lang, 'statusOffline')}</span>
              </div>
            </div>
          </aside>
        </>
      )}

      {/* Main Column */}
      <div className="app-column">
        <header className="app-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label={lang === 'hi' ? 'मेन्यू खोलें' : 'Open menu'}
            >
              <Menu size={18} aria-hidden="true" />
            </button>
            <div className="topbar-title-wrap">
              <span className="topbar-title">{activeRouteTitle}</span>
              {activeProject && (
                <button
                  type="button"
                  className="topbar-project-chip"
                  onClick={() => navigate('projects')}
                  title={`${tr(lang, 'dashActiveProject')}: ${activeProject.name}`}
                >
                  <FolderKanban size={12} aria-hidden="true" />
                  <span>{activeProject.name}</span>
                </button>
              )}
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="topbar-cmd-btn"
              onClick={() => setCmdOpen(true)}
              aria-label={tr(lang, 'cmdSearch')}
            >
              <Search size={13} aria-hidden="true" />
              <span className="topbar-cmd-label">{tr(lang, 'cmdSearch')}</span>
              <kbd className="kbd-hint">Ctrl K</kbd>
            </button>

            <button
              type="button"
              className="topbar-icon-btn"
              onClick={() => setCalcOpen(true)}
              aria-label={tr(lang, 'openCalculator')}
              title={`${tr(lang, 'openCalculator')} (Ctrl+.)`}
            >
              <Calculator size={15} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="topbar-icon-btn"
              onClick={cycleTheme}
              aria-label={`${tr(lang, 'setTheme')}: ${theme}`}
              title={`${tr(lang, 'setTheme')}: ${theme}`}
            >
              <ThemeIcon size={15} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="topbar-chip"
              onClick={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
              aria-label={tr(lang, 'toggleLanguage')}
            >
              <Languages size={13} aria-hidden="true" />
              <span>{lang === 'en' ? 'हिन्दी' : 'EN'}</span>
            </button>

            <button
              type="button"
              className="topbar-chip"
              onClick={() => setSettingsOpen(true)}
              aria-label={tr(lang, 'openSettings')}
            >
              <MapPin size={13} aria-hidden="true" />
              <span className="chip-text-hide-sm">{stdBadge}</span>
            </button>
          </div>
        </header>

        {swUpdateAvailable && (
          <div className="sw-update-banner" role="alert">
            <span>{tr(lang, 'swUpdateAvailable')}</span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#fff', color: '#145c43', borderColor: '#fff' }}
              onClick={applyServiceWorkerUpdate}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {tr(lang, 'swReloadBtn')}
            </button>
          </div>
        )}

        <div className="estimate-bar" role="note">
          <AlertCircle size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span>{tr(lang, 'estimateBanner')}</span>
        </div>

        <main className={`app-main${isFullBleed ? ' full-bleed' : ''}`}>
          {route === 'dashboard' && (
            <DashboardView
              lang={lang}
              prefs={prefs}
              online={online}
              activeProject={activeProject}
              projects={projects}
              plots={plots}
              batwaraProjects={batwaraProjects}
              reports={reports}
              onNavigate={navigate}
              onCreateProject={handleCreateProjectFromDashboard}
              onOpenProject={handleSelectActiveProject}
              onOpenBatwaraProject={handleOpenBatwaraProject}
              onOpenReport={(doc) => {
                setActiveReport(doc);
                navigate('report');
              }}
              onOpenCalc={() => setCalcOpen(true)}
            />
          )}

          {route === 'projects' && (
            <ProjectsView
              lang={lang}
              projects={projects}
              activeProjectId={activeProjectId}
              defaultStandardId={prefs.standardId}
              onChangeProjects={setProjects}
              onSelectActiveProject={handleSelectActiveProject}
              openCreateSignal={openCreateProjectSignal}
              notify={notify}
            />
          )}

          {route === 'measure' && (
            <MeasureHubView
              lang={lang}
              prefs={prefs}
              plots={plots}
              onNavigate={navigate}
              onOpenCalc={() => setCalcOpen(true)}
            />
          )}

          {route === 'geometry' && (
            <GeometryCalculator
              lang={lang}
              activeTool={geomTool}
              onSelectTool={setGeomTool}
              prefs={prefs}
              onSavePlot={handleSavePlot}
              onOpenInBatwara={handleOpenInBatwara}
              onLogHistory={(title, summary, res, area) => logHistory('geometry', title, summary, res, area)}
              notify={notify}
            />
          )}

          {route === 'converter' && (
            <UnitConverter
              lang={lang}
              prefs={prefs}
              onChangePrefs={setPrefs}
              onOpenSettings={() => setSettingsOpen(true)}
              notify={notify}
            />
          )}

          {route === 'naksha' && (
            <Suspense fallback={<ViewFallback lang={lang} />}>
              <NakshaStudio
                lang={lang}
                prefs={prefs}
                onSavePlot={handleSavePlot}
                onOpenInBatwara={handleOpenInBatwara}
                onAddNakshaPlotToReport={handleAddPlotToReport}
                onSendToSatelliteOverlay={handleSendToSatelliteOverlay}
                onLogHistory={(title, summary, res, area) => logHistory('naksha', title, summary, res, area)}
                notify={notify}
              />
            </Suspense>
          )}

          {route === 'map' && (
            <Suspense fallback={<ViewFallback lang={lang} />}>
              <SatelliteMap
                lang={lang}
                prefs={prefs}
                preloadedOverlay={preloadedOverlay}
                onConsumePreloadedOverlay={handleConsumePreloadedOverlay}
                onOpenSettings={() => setSettingsOpen(true)}
                onSavePlot={handleSavePlot}
                onOpenInBatwara={handleOpenInBatwara}
                onLogHistory={(title, summary, res, area) => logHistory('map', title, summary, res, area)}
                notify={notify}
              />
            </Suspense>
          )}

          {route === 'batwara' && (
            <Suspense fallback={<ViewFallback lang={lang} />}>
              <BatwaraCAD
                lang={lang}
                prefs={prefs}
                savedPlots={plots}
                incomingPlot={incomingBatwaraPlot}
                incomingProject={incomingBatwaraProject}
                onClearIncoming={handleClearIncomingBatwara}
                onSaveProject={(proj) => {
                  const stamped: SavedBatwaraProject = activeProjectId
                    ? { ...proj, projectId: activeProjectId }
                    : proj;
                  setBatwaraProjects((p) => [stamped, ...p]);
                }}
                onAddMapToReport={handleAddMapToReport}
                onLogHistory={(title, summary, res, area) => logHistory('batwara', title, summary, res, area)}
                notify={notify}
              />
            </Suspense>
          )}

          {route === 'report' && (
            <Suspense fallback={<ViewFallback lang={lang} />}>
              <LandReportEditor
                lang={lang}
                prefs={prefs}
                report={activeReport}
                onChangeReport={setActiveReport}
                savedPlots={plots}
                onSaveReport={handleSaveReport}
                notify={notify}
              />
            </Suspense>
          )}

          {route === 'records' && (
            <Suspense fallback={<ViewFallback lang={lang} />}>
              <RecordsView
                lang={lang}
                activeTab={recordsTab}
                onSelectTab={setRecordsTab}
                prefs={prefs}
                projects={projects}
                plots={plots}
                batwaraProjects={batwaraProjects}
                reports={reports}
                history={history}
                onDeletePlot={(id) => setPlots((p) => p.filter((x) => x.id !== id))}
                onDeleteBatwara={(id) => setBatwaraProjects((p) => p.filter((x) => x.id !== id))}
                onDeleteReport={(id) => setReports((p) => p.filter((x) => x.id !== id))}
                onClearHistory={() => setHistory([])}
                onOpenPlotInBatwara={handleOpenInBatwara}
                onOpenBatwaraProject={handleOpenBatwaraProject}
                onAddPlotToReport={handleAddPlotToReport}
                onOpenReport={(doc) => {
                  setActiveReport(doc);
                  navigate('report');
                }}
                onRestoreBackup={handleRestoreBackup}
                notify={notify}
              />
            </Suspense>
          )}

          {route === 'settings' && (
            <SettingsView
              lang={lang}
              onChangeLang={setLang}
              theme={theme}
              onChangeTheme={setTheme}
              online={online}
              prefs={prefs}
              onChangePrefs={setPrefs}
              onExportBackup={handleExportBackup}
              notify={notify}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Quick Nav */}
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="mobile-nav-btn"
              aria-current={route === item.id ? 'page' : undefined}
              onClick={() => navigate(item.id)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className="mobile-nav-btn"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
        >
          <Menu size={17} aria-hidden="true" />
          <span>{lang === 'hi' ? 'अधिक' : 'More'}</span>
        </button>
      </nav>

      {route !== 'map' && route !== 'naksha' && route !== 'batwara' && (
        <button
          type="button"
          className="calc-fab"
          aria-label={tr(lang, 'openCalculator')}
          title={tr(lang, 'openCalculator')}
          onClick={() => setCalcOpen(true)}
        >
          <Calculator size={20} aria-hidden="true" />
        </button>
      )}

      <CommandPalette
        open={cmdOpen}
        lang={lang}
        onClose={() => setCmdOpen(false)}
        navCommands={cmdNavItems}
        projects={projects}
        onNavigate={navigate}
        onOpenProject={handleSelectActiveProject}
        onOpenCalc={() => setCalcOpen(true)}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
        onToggleTheme={cycleTheme}
      />

      <UnitSettingsDialog
        open={settingsOpen}
        lang={lang}
        onClose={() => setSettingsOpen(false)}
        prefs={prefs}
        onChange={setPrefs}
        notify={notify}
      />

      <FloatingCalculator
        open={calcOpen}
        lang={lang}
        onClose={() => setCalcOpen(false)}
        prefs={prefs}
        onLogHistory={(title, summary, res, area) => logHistory('calculator', title, summary, res, area)}
      />

      <p role="status" aria-live="polite" className={toast ? 'toast-banner' : 'sr-only'}>
        {toast}
      </p>
    </div>
  );
}
