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
import { tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { EXACT_CONSTANTS, formatAreaPrimary, getEffectiveLaggiHath, getStatePreset } from '../data/units';
import type { AppRoute, GeometryToolId, RecordsTabId, SavedMapPlot, UnitPreferences } from '../types';

interface Props {
  lang: Lang;
  prefs: UnitPreferences;
  plots: SavedMapPlot[];
  historyCount: number;
  batwaraCount: number;
  reportCount: number;
  onNavigate: (route: AppRoute) => void;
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
  onOpenGeometry,
  onOpenRecords,
  onOpenSettings,
  onOpenCalc,
}: Props) {
  const preset = getStatePreset(prefs.stateId);
  const laggi = getEffectiveLaggiHath(prefs);

  const tools = [
    { label: "Heron's Triangle", sub: '3-side irregular plot', icon: Triangle, action: () => onOpenGeometry('heron') },
    { label: '4-Sided + Diagonal', sub: 'Exact AC/BD method', icon: Pentagon, action: () => onOpenGeometry('quad4') },
    { label: 'Parallel Plot', sub: 'Amin average method', icon: Ruler, action: () => onOpenGeometry('parallel') },
    { label: 'Right Triangle', sub: 'Base × Height ÷ 2', icon: TriangleRight, action: () => onOpenGeometry('right') },
    { label: 'Square Area', sub: 'Multi-square sum', icon: Square, action: () => onOpenGeometry('square') },
    { label: 'Rectangle Area', sub: 'Length × Width sum', icon: RectangleHorizontal, action: () => onOpenGeometry('rectangle') },
    { label: 'Unit Conversion', sub: 'All regional units', icon: ArrowLeftRight, action: () => onNavigate('converter') },
    { label: 'Satellite Map', sub: 'ArcGIS imagery & GPS', icon: MapIcon, featured: true, action: () => onNavigate('map') },
    { label: 'Land Calculator', sub: 'Simple & Units (=)', icon: Calculator, featured: true, action: onOpenCalc },
  ];

  return (
    <div>
      <section className="home-hero">
        <div>
          <h1>{tr(lang, 'appName')} Studio</h1>
          <p>
            Offline-first land measurement, regional conversion, satellite pin plotting, CAD Batwara
            division, and printable A4 reports — zero sign-in, zero ads.
          </p>
        </div>
        <div className="home-hero-actions">
          <button type="button" className="btn" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.34)' }} onClick={onOpenSettings}>
            <MapPin size={15} aria-hidden="true" />
            {preset.name}
            {(prefs.stateId === 'bihar' || prefs.stateId === 'jharkhand') && ` · ${laggi}H (${(laggi * EXACT_CONSTANTS.FT_PER_HATH).toFixed(2)} ft)`}
          </button>
          <button type="button" className="btn btn-terra" onClick={() => onNavigate('map')}>
            <MapIcon size={15} aria-hidden="true" /> Open Satellite Map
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

      <section className="feature-banners" aria-label="Core workflows">
        <button type="button" className="feature-banner primary" onClick={() => onNavigate('batwara')}>
          <span className="banner-icon">
            <GitBranch size={22} aria-hidden="true" />
          </span>
          <div>
            <div className="banner-title">Batwara CAD Partition</div>
            <div className="banner-sub">Split irregular plots by equal shares, ratios, or percent with passage strip &amp; SVG/PNG export.</div>
          </div>
        </button>

        <button type="button" className="feature-banner" onClick={() => onNavigate('report')}>
          <span className="banner-icon">
            <FileText size={22} aria-hidden="true" />
          </span>
          <div>
            <div className="banner-title">Make A4 Land Report</div>
            <div className="banner-sub">Word-style ribbon editor with Khata/Khesra/Rakba table, Chauhaddi, compass rose &amp; signature pad.</div>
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
              <div className="tool-tile-label">Map Cart</div>
              <div className="tool-tile-sub tabular">{plots.length} saved plots</div>
            </div>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('batwara')}>
            <span className="tool-tile-icon"><FolderKanban size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">Batwara Projects</div>
              <div className="tool-tile-sub tabular">{batwaraCount} partitions</div>
            </div>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('files')}>
            <span className="tool-tile-icon"><FileText size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">My Reports &amp; Files</div>
              <div className="tool-tile-sub tabular">{reportCount} reports · .zmap</div>
            </div>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('img2pdf')}>
            <span className="tool-tile-icon"><FileImage size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">Image to PDF</div>
              <div className="tool-tile-sub">Merge JPG/PNG locally</div>
            </div>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenRecords('history')}>
            <span className="tool-tile-icon"><History size={18} aria-hidden="true" /></span>
            <div>
              <div className="tool-tile-label">History</div>
              <div className="tool-tile-sub tabular">{historyCount} entries</div>
            </div>
          </button>
        </div>
      </section>

      {plots.length > 0 && (
        <section className="card" style={{ marginTop: 20 }}>
          <div className="card-header">
            <h2 className="card-title">Quick Plots in Map Cart</h2>
            <button type="button" className="btn btn-sm" onClick={() => onOpenRecords('cart')}>
              View All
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
                  {formatAreaPrimary(p.areaSqFt, prefs)}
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
