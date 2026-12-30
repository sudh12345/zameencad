import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Calculator,
  FileText,
  FolderKanban,
  GitBranch,
  Home,
  Languages,
  Map as MapIcon,
  MapPin,
  Triangle,
} from 'lucide-react';
import { BrandLogo } from './components/BrandMark';
import { FloatingCalculator } from './components/FloatingCalculator';
import { GeometryCalculator } from './components/GeometryCalculator';
import { HomeView } from './components/HomeView';
import { UnitConverter } from './components/UnitConverter';
import { UnitSettingsDialog } from './components/UnitSettingsDialog';
import { tr } from './data/i18n';
import type { Lang } from './data/i18n';
import { formatSplitBreakdown, getActiveStandardBadge } from './data/units';
import type {
  AppBackupPayload,
  AppRoute,
  GeometryToolId,
  HistoryRecord,
  MapWorkspaceMode,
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
  registerIdbErrorHandler,
} from './utils/idb';
import {
  createSamplePlots,
  escapeXml,
  loadHistory,
  loadLang,
  loadPlots,
  loadPreferences,
  makeId,
  registerStorageErrorHandler,
  saveHistory,
  saveLang,
  savePlots,
  savePreferences,
} from './utils/storage';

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
      { id: makeId('row'), khata: '142', khesra: '3119', rakba: '1 Kattha 10 Dhur', color: '#d96b27', owner: 'Part B' },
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

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [mapMode, setMapMode] = useState<MapWorkspaceMode>('naksha');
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

  // Hydrate heavy stores from IndexedDB (with one-time migration from legacy localStorage keys)
  useEffect(() => {
    let active = true;
    hydrateHeavyStores().then((res) => {
      if (!active) return;
      setReports(res.reports);
      setBatwaraProjects(res.batwaraProjects);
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
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3400);
    return () => clearTimeout(t);
  }, [toast]);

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
      };
      setHistory((prev) => [rec, ...prev.slice(0, 119)]);
    },
    [prefs.standardId]
  );

  const handleSavePlot = (plot: SavedMapPlot) => {
    setPlots((prev) => [plot, ...prev]);
  };

  const handleOpenInBatwara = (plot: SavedMapPlot) => {
    setIncomingBatwaraProject(null);
    setIncomingBatwaraPlot(plot);
    setRoute('batwara');
  };

  const handleOpenBatwaraProject = (proj: SavedBatwaraProject) => {
    setIncomingBatwaraPlot(null);
    setIncomingBatwaraProject(proj);
    setRoute('batwara');
  };

  const handleClearIncomingBatwara = useCallback(() => {
    setIncomingBatwaraPlot(null);
    setIncomingBatwaraProject(null);
  }, []);

  const handleAddMapToReport = (mapItem: ReportEmbeddedMap) => {
    setActiveReport((prev) => ({
      ...prev,
      maps: [...prev.maps, mapItem],
      updatedAt: new Date().toISOString(),
    }));
    setRoute('report');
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
    setRoute('report');
    notify(tr(lang, 'addToReport'));
  };

  const handleSendToSatelliteOverlay = useCallback((overlay: PreloadedNakshaOverlay) => {
    setPreloadedOverlay(overlay);
    setMapMode('satellite');
  }, []);

  const handleConsumePreloadedOverlay = useCallback(() => {
    setPreloadedOverlay(null);
  }, []);

  const handleSaveReport = (doc: ReportDocument) => {
    setReports((prev) => {
      const idx = prev.findIndex((r) => r.id === doc.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = doc;
        return next;
      }
      return [doc, ...prev];
    });
  };

  const handleRestoreBackup = (payload: AppBackupPayload) => {
    setPrefs(payload.preferences);
    setPlots(payload.plots);
    setBatwaraProjects(payload.batwaraProjects);
    setReports(payload.reports);
    setHistory(payload.history);
    setHeavyReady(true);
  };

  const stdBadge = getActiveStandardBadge(prefs);

  const navItems: Array<{ id: AppRoute; label: string; icon: typeof Home }> = [
    { id: 'home', label: tr(lang, 'navHome'), icon: Home },
    { id: 'geometry', label: tr(lang, 'navGeometry'), icon: Triangle },
    { id: 'converter', label: tr(lang, 'navConverter'), icon: ArrowLeftRight },
    { id: 'map', label: tr(lang, 'navMap'), icon: MapIcon },
    { id: 'batwara', label: tr(lang, 'navBatwara'), icon: GitBranch },
    { id: 'report', label: tr(lang, 'navReport'), icon: FileText },
    { id: 'records', label: tr(lang, 'navRecords'), icon: FolderKanban },
  ];

  return (
    <div className="app-shell">
      <header className="app-header">
        <button type="button" className="brand-btn" onClick={() => setRoute('home')}>
          <BrandLogo size={34} />
          <span>
            <span className="brand-title">{tr(lang, 'appName')}</span>
            <span className="brand-sub">{tr(lang, 'appSubtitle')}</span>
          </span>
        </button>

        <nav className="desktop-nav" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="nav-item"
                aria-current={route === item.id ? 'page' : undefined}
                onClick={() => setRoute(item.id)}
              >
                <Icon size={15} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="header-chip"
            onClick={() => setCalcOpen(true)}
            aria-label={tr(lang, 'openCalculator')}
            title={tr(lang, 'openCalculator')}
          >
            <Calculator size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="header-chip"
            onClick={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
            aria-label={tr(lang, 'toggleLanguage')}
          >
            <Languages size={14} aria-hidden="true" />
            {lang === 'en' ? 'हिन्दी' : 'EN'}
          </button>
          <button
            type="button"
            className="header-chip"
            onClick={() => setSettingsOpen(true)}
            aria-label={tr(lang, 'openSettings')}
          >
            <MapPin size={14} aria-hidden="true" />
            {stdBadge}
          </button>
        </div>
      </header>

      <div className="estimate-bar" role="note">
        <AlertCircle size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
        <span>{tr(lang, 'estimateBanner')}</span>
      </div>

      <main className={`app-main${route === 'map' || route === 'report' || route === 'batwara' ? ' full-bleed' : ''}`}>
        {route === 'home' && (
          <HomeView
            lang={lang}
            prefs={prefs}
            plots={plots}
            historyCount={history.length}
            batwaraCount={batwaraProjects.length}
            reportCount={reports.length}
            onNavigate={(r) => {
              if (r === 'map') setMapMode('naksha');
              setRoute(r);
            }}
            onOpenSatellite={() => {
              setMapMode('satellite');
              setRoute('map');
            }}
            onOpenGeometry={(tool) => {
              setGeomTool(tool);
              setRoute('geometry');
            }}
            onOpenRecords={(tab) => {
              setRecordsTab(tab);
              setRoute('records');
            }}
            onOpenSettings={() => setSettingsOpen(true)}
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

        {route === 'map' && (
          <div>
            <div className="map-mode-switcher">
              <div className="segmented" role="tablist" aria-label={tr(lang, 'navMap')}>
                <button
                  type="button"
                  role="tab"
                  className="seg-btn"
                  aria-selected={mapMode === 'naksha'}
                  onClick={() => setMapMode('naksha')}
                >
                  <FileText size={14} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
                  {tr(lang, 'mapModeNaksha')}
                </button>
                <button
                  type="button"
                  role="tab"
                  className="seg-btn"
                  aria-selected={mapMode === 'satellite'}
                  onClick={() => setMapMode('satellite')}
                >
                  <MapIcon size={14} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
                  {tr(lang, 'mapModeSatellite')}
                </button>
              </div>
            </div>

            <Suspense fallback={<ViewFallback lang={lang} />}>
              {mapMode === 'naksha' ? (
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
              ) : (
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
              )}
            </Suspense>
          </div>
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
              onSaveProject={(proj) => setBatwaraProjects((p) => [proj, ...p])}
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
                setRoute('report');
              }}
              onRestoreBackup={handleRestoreBackup}
              notify={notify}
            />
          </Suspense>
        )}
      </main>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="mobile-nav-btn"
              aria-current={route === item.id ? 'page' : undefined}
              onClick={() => setRoute(item.id)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {route !== 'map' && route !== 'batwara' && (
        <button
          type="button"
          className="calc-fab"
          aria-label={tr(lang, 'openCalculator')}
          title={tr(lang, 'openCalculator')}
          onClick={() => setCalcOpen(true)}
        >
          <Calculator size={22} aria-hidden="true" />
        </button>
      )}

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
