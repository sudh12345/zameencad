import {
  ArrowLeftRight,
  Calculator,
  FileImage,
  FileText,
  FolderKanban,
  GitBranch,
  History,
  Map as MapIcon,
  MapPin,
  Pentagon,
  RectangleHorizontal,
  Ruler,
  ShoppingCart,
  SlidersHorizontal,
  Square,
  Triangle,
  TriangleRight,
} from 'lucide-react';
import { localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { formatAreaPrimary, getActiveBiharFactors, getActiveStandardBadge, formatNumber } from '../data/units';
import type { AppRoute, GeometryToolId, RecordsTabId, SavedMapPlot, UnitPreferences } from '../types';

interface Props {
  lang: Lang;
  prefs: UnitPreferences;
  plots: SavedMapPlot[];
  historyCount: number;
  batwaraCount: number;
  reportCount: number;
  onNavigate: (route: AppRoute) => void;
  onOpenSatellite: () => void;
  onOpenGeometry: (tool: GeometryToolId) => void;
  onOpenRecords: (tab: RecordsTabId) => void;
  onOpenSettings: () => void;
  onOpenCalc: () => void;
}

export function HomeView({
  lang,
  prefs,
  plots,
  historyCount,
  batwaraCount,
  reportCount,
  onNavigate,
  onOpenSatellite,
  onOpenGeometry,
  onOpenRecords,
  onOpenSettings,
  onOpenCalc,
}: Props) {
  const stdBadge = getActiveStandardBadge(prefs);
  const factors = getActiveBiharFactors(prefs);

  const tools = [
    { label: tr(lang, 'mapModeNaksha'), sub: tr(lang, 'nsScalePreset') + ' 16"/64"', icon: FileText, featured: true, action: () => onNavigate('map') },
    { label: tr(lang, 'toolMap'), sub: tr(lang, 'nsSatelliteSub'), icon: MapIcon, action: onOpenSatellite },
    { label: tr(lang, 'toolHeron'), sub: tr(lang, 'toolHeronSub'), icon: Triangle, action: () => onOpenGeometry('heron') },
    { label: tr(lang, 'toolQuad4'), sub: tr(lang, 'toolQuad4Sub'), icon: Pentagon, action: () => onOpenGeometry('quad4') },
    { label: tr(lang, 'toolParallel'), sub: tr(lang, 'toolParallelSub'), icon: Ruler, action: () => onOpenGeometry('parallel') },
    { label: tr(lang, 'toolRight'), sub: tr(lang, 'toolRightSub'), icon: TriangleRight, action: () => onOpenGeometry('right') },
    { label: tr(lang, 'toolSquare'), sub: tr(lang, 'toolSquareSub'), icon: Square, action: () => onOpenGeometry('square') },
    { label: tr(lang, 'toolRect'), sub: tr(lang, 'toolRectSub'), icon: RectangleHorizontal, action: () => onOpenGeometry('rectangle') },
    { label: tr(lang, 'toolConvert'), sub: tr(lang, 'toolConvertSub'), icon: ArrowLeftRight, action: () => onNavigate('converter') },
    { label: tr(lang, 'toolCalc'), sub: tr(lang, 'toolCalcSub'), icon: Calculator, action: onOpenCalc },
  ];

  return (
    <div>
      <section className="home-hero">
        <div>
          <h1>{tr(lang, 'appName')} {lang === 'hi' ? 'बिहार' : 'Bihar'}</h1>
          <p>{tr(lang, 'homeHeroDesc')}</p>
        </div>
        <div className="home-hero-actions">
          <button
            type="button"
            className="btn"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.34)' }}
            onClick={onOpenSettings}
          >
            <MapPin size={15} aria-hidden="true" />
            {stdBadge} ({formatNumber(factors.kattha, 0)} {tr(lang, 'sqft')})
          </button>
          <button type="button" className="btn btn-terra" onClick={() => onNavigate('map')}>
            <FileText size={15} aria-hidden="true" /> {tr(lang, 'openNakshaStudio')}
          </button>
          <button
            type="button"
            className="btn"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.34)' }}
            onClick={onOpenSatellite}
          >
            <MapIcon size={15} aria-hidden="true" /> {tr(lang, 'mapModeSatellite')}
          </button>
        </div>
      </section>

      <section aria-labelledby="tools-heading">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 id="tools-heading" style={{ margin: 0, fontSize: '1.1rem', color: 'var(--brand-primary)' }}>
            {tr(lang, 'measurementTools')}
          </h2>
          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            <SlidersHorizontal size={14} aria-hidden="true" /> {tr(lang, 'selectLocationUnit')}
          </button>
        </div>
        <div className="tool-grid">
          {tools.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.label}
                type="button"
                className={`tool-tile${t.featured ? ' featured' : ''}`}
                onClick={t.action}
              >
                <span className="tool-tile-icon">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <div>
                  <div className="tool-tile-label">{t.label}</div>
                  <div className="tool-tile-sub">{t.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="feature-banners" aria-label={tr(lang, 'measurementTools')}>
        <button type="button" className="feature-banner primary" onClick={() => onNavigate('batwara')}>
          <span className="banner-icon">
            <GitBranch size={22} aria-hidden="true" />
          </span>
          <div>
            <div className="banner-title">{tr(lang, 'bannerBatwaraTitle')}</div>
            <div className="banner-sub">{tr(lang, 'bannerBatwaraSub')}</div>
          </div>
        </button>

        <button type="button" className="feature-banner" onClick={() => onNavigate('report')}>
          <span className="banner-icon">
            <FileText size={22} aria-hidden="true" />
          </span>
          <div>
            <div className="banner-title">{tr(lang, 'bannerReportTitle')}</div>
            <div className="banner-sub">{tr(lang, 'bannerReportSub')}</div>
          </div>
        </button>
      </section>

      <section style={{ marginTop: 22 }} aria-labelledby="records-heading">
        <h2 id="records-heading" style={{ margin: '0 0 12px', fontSize: '1.1rem', color: 'var(--brand-primary)' }}>
          {tr(lang, 'recordsUtilities')}
        </h2>
        <div className="tool-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('cart')}>
            <span className="tool-tile-icon"><ShoppingCart size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">{tr(lang, 'recMapCart')}</div>
              <div className="tool-tile-sub tabular">{plots.length} {tr(lang, 'recSavedPlots')}</div>
            </div>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('batwara')}>
            <span className="tool-tile-icon"><FolderKanban size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">{tr(lang, 'recBatwara')}</div>
              <div className="tool-tile-sub tabular">{batwaraCount} {tr(lang, 'recPartitions')}</div>
            </div>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('files')}>
            <span className="tool-tile-icon"><FileText size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">{tr(lang, 'recReports')}</div>
              <div className="tool-tile-sub tabular">{reportCount} {tr(lang, 'recReportsSub')}</div>
            </div>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('img2pdf')}>
            <span className="tool-tile-icon"><FileImage size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">{tr(lang, 'recImg2Pdf')}</div>
              <div className="tool-tile-sub">{tr(lang, 'recImg2PdfSub')}</div>
            </div>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('history')}>
            <span className="tool-tile-icon"><History size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">{tr(lang, 'recHistory')}</div>
              <div className="tool-tile-sub tabular">{historyCount} {tr(lang, 'recEntries')}</div>
            </div>
          </button>
        </div>
      </section>

      {plots.length > 0 && (
        <section className="card" style={{ marginTop: 20 }}>
          <div className="card-header">
            <h2 className="card-title">{tr(lang, 'quickPlots')}</h2>
            <button type="button" className="btn btn-sm" onClick={() => onOpenRecords('cart')}>
              {tr(lang, 'viewAll')}
            </button>
          </div>
          <div className="grid-2">
            {plots.slice(0, 4).map((p) => (
              <div
                key={p.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{p.name}</div>
                <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--brand-primary)', marginTop: 2 }}>
                  {localizeBreakdown(formatAreaPrimary(p.areaSqFt, prefs), lang)}
                </div>
                {p.notes && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 3 }}>{p.notes}</div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
