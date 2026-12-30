import {
  AlertCircle,
  ArrowLeftRight,
  Calculator,
  GitBranch,
  Map as MapIcon,
  ScrollText,
  SlidersHorizontal,
  Triangle,
} from 'lucide-react';
import { localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import {
  EXACT_CONSTANTS,
  formatNumber,
  formatSplitBreakdown,
  getActiveBiharFactors,
  getActiveStandardLabel,
} from '../data/units';
import type { AppRoute, SavedMapPlot, UnitPreferences } from '../types';
import { EmptyState } from './EmptyState';

interface MeasureHubViewProps {
  lang: Lang;
  prefs: UnitPreferences;
  plots: SavedMapPlot[];
  onNavigate: (route: AppRoute) => void;
  onOpenCalc: () => void;
}

export function MeasureHubView({ lang, prefs, plots, onNavigate, onOpenCalc }: MeasureHubViewProps) {
  const factors = getActiveBiharFactors(prefs);
  const stdLabel = getActiveStandardLabel(prefs);

  const workflows = [
    { id: 'naksha' as AppRoute, title: tr(lang, 'navNakshaStudio'), desc: tr(lang, 'nsSubtitle'), icon: ScrollText },
    { id: 'map' as AppRoute, title: tr(lang, 'navMapWorkspace'), desc: tr(lang, 'mapDesc'), icon: MapIcon },
    { id: 'geometry' as AppRoute, title: tr(lang, 'navGeometryTools'), desc: tr(lang, 'geomHeronDesc'), icon: Triangle },
    { id: 'batwara' as AppRoute, title: tr(lang, 'navBatwaraCad'), desc: tr(lang, 'batDesc'), icon: GitBranch },
    { id: 'converter' as AppRoute, title: tr(lang, 'navUnitConverter'), desc: tr(lang, 'convTitle'), icon: ArrowLeftRight },
  ];

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'mhTitle')}</h1>
          <p>{tr(lang, 'mhSubtitle')}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={onOpenCalc}>
            <Calculator size={14} aria-hidden="true" /> {tr(lang, 'calculatorTitle')}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('settings')}>
            <SlidersHorizontal size={14} aria-hidden="true" /> {tr(lang, 'selectLocationUnit')}
          </button>
        </div>
      </div>

      {/* Bihar Regional Intelligence Formula Card */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">{tr(lang, 'mhFormulaTitle')}</h2>
          <span className="badge">{stdLabel}</span>
        </div>
        <div className="kpi-grid">
          <div className="kpi-card">
            <span className="kpi-label">1 {tr(lang, 'bigha')}</span>
            <span className="kpi-val mono">{formatNumber(factors.bigha, 2)}</span>
            <span className="kpi-sub">{tr(lang, 'sqft')} (20 {tr(lang, 'katha')})</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">1 {tr(lang, 'katha')}</span>
            <span className="kpi-val mono">{formatNumber(factors.kattha, 2)}</span>
            <span className="kpi-sub">{formatNumber(factors.kattha / EXACT_CONSTANTS.SQFT_PER_DECIMAL, 4)} {tr(lang, 'dismil')}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">1 {tr(lang, 'dhur')}</span>
            <span className="kpi-val mono">{formatNumber(factors.dhur, 2)}</span>
            <span className="kpi-sub">{tr(lang, 'sqft')} (1/20 {tr(lang, 'katha')})</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Laggi</span>
            <span className="kpi-val mono">{formatNumber(factors.laggiHath, 2)}H</span>
            <span className="kpi-sub">{formatNumber(factors.laggiFt, 2)} ft · {factors.isCustomKattha ? 'Fixed Kattha' : '(H×1.5)²×20'}</span>
          </div>
        </div>
        <div className="alert alert-warn" style={{ marginTop: 12 }}>
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>{tr(lang, 'mhFormulaNotice')}</span>
        </div>
      </section>

      {/* Workflow Launchers */}
      <section className="tool-grid">
        {workflows.map((w) => {
          const Icon = w.icon;
          return (
            <button key={w.id} type="button" className="tool-tile" onClick={() => onNavigate(w.id)}>
              <span className="tool-tile-icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <div>
                <div className="tool-tile-label">{w.title}</div>
                <div className="tool-tile-sub">{w.desc}</div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Side-by-Side Parcel Comparison Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{tr(lang, 'mhParcelCompare')}</h2>
            <p className="muted-note" style={{ marginTop: 2 }}>{tr(lang, 'mhCompareHint')}</p>
          </div>
        </div>
        {plots.length === 0 ? (
          <EmptyState icon={MapIcon} title={tr(lang, 'mhParcelCompare')} description={tr(lang, 'mhNoPlotsCompare')} />
        ) : (
          <div className="table-wrapper" role="region" tabIndex={0} aria-label={tr(lang, 'mhParcelCompare')}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tr(lang, 'name')}</th>
                  <th>{tr(lang, 'source')}</th>
                  <th>{tr(lang, 'sqft')}</th>
                  <th>{tr(lang, 'dismil')}</th>
                  <th>{tr(lang, 'perimeter')} (ft)</th>
                  <th>{tr(lang, 'splitMode')}</th>
                </tr>
              </thead>
              <tbody>
                {plots.map((p) => (
                  <tr key={p.id}>
                    <th>{p.name}</th>
                    <td><span className="badge badge-muted">{p.source}</span></td>
                    <td className="mono">{formatNumber(p.areaSqFt, 2)}</td>
                    <td className="mono">{formatNumber(p.areaSqFt / EXACT_CONSTANTS.SQFT_PER_DECIMAL, 4)}</td>
                    <td className="mono">{formatNumber(p.perimeterFt, 1)}</td>
                    <td style={{ fontWeight: 600 }}>{localizeBreakdown(formatSplitBreakdown(p.areaSqFt, prefs), lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
