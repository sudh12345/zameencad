import { useMemo, useState } from 'react';
import { AlertTriangle, GitBranch, Plus, Save, Trash2 } from 'lucide-react';
import {
  areaUnitLabel,
  lengthUnitLabel,
  lengthUnitShort,
  localizeBreakdown,
  tr,
} from '../data/i18n';
import type { Lang } from '../data/i18n';
import {
  formatNumber,
  formatSplitBreakdown,
  getActiveAreaUnits,
  getActiveLengthUnits,
  getActiveStandardBadge,
  getLengthFactorToFt,
} from '../data/units';
import type { GeometryToolId, SavedMapPlot, UnitPreferences } from '../types';
import {
  calcFourSidedPlot,
  calcHeronTriangle,
  calcParallelPlot,
  calcRectangle,
  calcRightTriangle,
  calcSquare,
} from '../utils/geometry';
import type { ShapeCalcOutput } from '../utils/geometry';
import { makeId } from '../utils/storage';
import { ShapeDiagram } from './ShapeDiagram';

interface ShapeRow {
  id: string;
  a: string;
  b: string;
  c: string;
  d: string;
  diag: string;
  diagType: 'AC' | 'BD';
}

interface Props {
  lang: Lang;
  activeTool: GeometryToolId;
  onSelectTool: (tool: GeometryToolId) => void;
  prefs: UnitPreferences;
  onSavePlot: (plot: SavedMapPlot) => void;
  onOpenInBatwara: (plot: SavedMapPlot) => void;
  onLogHistory: (title: string, summary: string, result: string, areaSqFt?: number) => void;
  notify: (msg: string) => void;
}

const TOOL_KEYS: Array<{ id: GeometryToolId; labelKey: string; descKey: string }> = [
  { id: 'heron', labelKey: 'toolHeron', descKey: 'geomHeronDesc' },
  { id: 'quad4', labelKey: 'toolQuad4', descKey: 'geomQuad4Desc' },
  { id: 'parallel', labelKey: 'toolParallel', descKey: 'geomParallelDesc' },
  { id: 'right', labelKey: 'toolRight', descKey: 'geomRightDesc' },
  { id: 'square', labelKey: 'toolSquare', descKey: 'geomSquareDesc' },
  { id: 'rectangle', labelKey: 'toolRect', descKey: 'geomRectDesc' },
];

function defaultRow(tool: GeometryToolId): ShapeRow {
  if (tool === 'heron') return { id: makeId('sh'), a: '30', b: '40', c: '50', d: '', diag: '', diagType: 'AC' };
  if (tool === 'quad4') return { id: makeId('sh'), a: '80', b: '40', c: '76', d: '44', diag: '90', diagType: 'AC' };
  if (tool === 'parallel') return { id: makeId('sh'), a: '80', b: '76', c: '40', d: '44', diag: '', diagType: 'AC' };
  if (tool === 'right') return { id: makeId('sh'), a: '66', b: '33', c: '', d: '', diag: '', diagType: 'AC' };
  if (tool === 'square') return { id: makeId('sh'), a: '33', b: '', c: '', d: '', diag: '', diagType: 'AC' };
  return { id: makeId('sh'), a: '82.5', b: '33', c: '', d: '', diag: '', diagType: 'AC' };
}

export function GeometryCalculator({
  lang,
  activeTool,
  onSelectTool,
  prefs,
  onSavePlot,
  onOpenInBatwara,
  onLogHistory,
  notify,
}: Props) {
  const [unitOverride, setUnitOverride] = useState<{ base: string; value: string } | null>(null);
  const [countInput, setCountInput] = useState('1');
  const [rows, setRows] = useState<ShapeRow[]>(() => [defaultRow(activeTool)]);
  const [errors, setErrors] = useState<string[]>([]);

  const handleTabSelect = (tool: GeometryToolId) => {
    if (tool !== activeTool) {
      setRows([defaultRow(tool)]);
      setCountInput('1');
      setErrors([]);
      onSelectTool(tool);
    }
  };

  const unitId = unitOverride?.base === prefs.measuringUnitId ? unitOverride.value : prefs.measuringUnitId;
  const lengthUnits = getActiveLengthUnits(prefs);
  const activeLength = lengthUnits.find((u) => u.id === unitId) ?? lengthUnits[0];
  const factorToFt = getLengthFactorToFt(activeLength.id, prefs);
  const unitShort = lengthUnitShort(activeLength.id, lang, activeLength.shortLabel);
  const areaUnits = getActiveAreaUnits(prefs);
  const selectedUnits = areaUnits.filter((u) => prefs.selectedAreaUnitIds.includes(u.id));
  const stdBadge = getActiveStandardBadge(prefs);

  const computed = useMemo(() => {
    const outputs: Array<{ rowId: string; result?: ShapeCalcOutput; error?: string }> = [];
    for (const row of rows) {
      try {
        let result: ShapeCalcOutput;
        if (activeTool === 'heron') result = calcHeronTriangle(row.a, row.b, row.c, factorToFt);
        else if (activeTool === 'quad4') result = calcFourSidedPlot(row.a, row.b, row.c, row.d, row.diag, row.diagType, factorToFt);
        else if (activeTool === 'parallel') result = calcParallelPlot(row.a, row.b, row.c, row.d, factorToFt);
        else if (activeTool === 'right') result = calcRightTriangle(row.a, row.b, factorToFt);
        else if (activeTool === 'square') result = calcSquare(row.a, factorToFt);
        else result = calcRectangle(row.a, row.b, factorToFt);
        outputs.push({ rowId: row.id, result });
      } catch (err) {
        outputs.push({ rowId: row.id, error: err instanceof Error ? err.message : tr(lang, 'geomInvalidInputs') });
      }
    }
    const valid = outputs.map((o) => o.result).filter((r): r is ShapeCalcOutput => Boolean(r));
    const totalSqFt = valid.reduce((s, r) => s + r.sqFt, 0);
    const totalPerimFt = valid.reduce((s, r) => s + r.perimeterFt, 0);
    const warnings = [...new Set(valid.flatMap((r) => r.warnings))];
    return { outputs, valid, totalSqFt, totalPerimFt, warnings };
  }, [rows, activeTool, factorToFt, lang]);

  const handleGenerate = () => {
    const n = Math.min(20, Math.max(1, Math.floor(Number(countInput) || 1)));
    setRows((prev) => {
      if (prev.length === n) return prev;
      if (prev.length > n) return prev.slice(0, n);
      const next = [...prev];
      while (next.length < n) next.push(defaultRow(activeTool));
      return next;
    });
    setErrors([]);
  };

  const updateRow = (id: string, patch: Partial<ShapeRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const activeMeta = TOOL_KEYS.find((t) => t.id === activeTool) ?? TOOL_KEYS[0];

  const buildPlotFromFirst = (): SavedMapPlot | null => {
    const first = computed.valid[0];
    if (!first) return null;
    const label = tr(lang, activeMeta.labelKey);
    return {
      id: makeId('plot'),
      name: `${label} (${rows.length > 1 ? `${rows.length}` : `${formatNumber(first.sqFt, 1)} sq.ft`})`,
      source: 'geometry',
      createdAt: new Date().toISOString(),
      areaSqFt: computed.totalSqFt,
      perimeterFt: computed.totalPerimFt,
      localPoints: first.vertices.map((v) => ({ x: v.x, y: v.y })),
      notes: `${activeLength.shortLabel} (${stdBadge})`,
      color: '#145c43',
    };
  };

  const handleLogCalculation = () => {
    const errs = computed.outputs.map((o) => o.error).filter((e): e is string => Boolean(e));
    setErrors(errs);
    if (computed.valid.length === 0) return;
    const label = tr(lang, activeMeta.labelKey);
    const resultStr = prefs.splitMode
      ? formatSplitBreakdown(computed.totalSqFt, prefs)
      : `${formatNumber(computed.totalSqFt, 2)} Sq.ft`;
    onLogHistory(label, `${rows.length} × ${activeLength.shortLabel}`, resultStr, computed.totalSqFt);
    notify(tr(lang, 'geomLogged'));
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'geomTitle')}</h1>
          <p>{tr(lang, activeMeta.descKey)}</p>
        </div>
        <div className="row">
          <label htmlFor="geom-unit" className="field-label">{tr(lang, 'geomInputUnit')}</label>
          <select
            id="geom-unit"
            className="select"
            style={{ width: 'auto' }}
            value={activeLength.id}
            onChange={(e) => setUnitOverride({ base: prefs.measuringUnitId, value: e.target.value })}
          >
            {lengthUnits.map((u) => (
              <option key={u.id} value={u.id}>{lengthUnitLabel(u.id, lang, u.label)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="tablist" role="tablist" aria-label={tr(lang, 'geomTitle')}>
        {TOOL_KEYS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={activeTool === t.id}
            onClick={() => handleTabSelect(t.id)}
          >
            {tr(lang, t.labelKey)}
          </button>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="row-between">
          <div className="row">
            <label htmlFor="shape-count" className="field-label">{tr(lang, 'geomShapeCount')}</label>
            <input
              id="shape-count"
              className="input mono"
              type="number"
              min="1"
              max="20"
              style={{ width: 90 }}
              value={countInput}
              onChange={(e) => setCountInput(e.target.value)}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerate}>
              {tr(lang, 'geomGenerate')}
            </button>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setRows((p) => [...p, defaultRow(activeTool)]);
              setCountInput(String(rows.length + 1));
            }}
          >
            <Plus size={14} aria-hidden="true" /> {tr(lang, 'geomAddShape')}
          </button>
        </div>
      </div>

      <div className="stack">
        {rows.map((row, idx) => {
          const itemOut = computed.outputs[idx];
          const pfx = `shape-${row.id}`;
          return (
            <div className="card" key={row.id}>
              <div className="card-header">
                <h2 className="card-title">{tr(lang, 'geomShapeNum')} #{idx + 1}</h2>
                {rows.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      const next = rows.filter((r) => r.id !== row.id);
                      setRows(next);
                      setCountInput(String(next.length));
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" /> {tr(lang, 'remove')}
                  </button>
                )}
              </div>

              <div className="grid-2" style={{ alignItems: 'center' }}>
                <div className="stack" style={{ gap: 10 }}>
                  {activeTool === 'heron' && (
                    <div className="grid-3">
                      <div className="field"><label htmlFor={`${pfx}-a`}>{tr(lang, 'geomSideA')} ({unitShort})</label><input id={`${pfx}-a`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-b`}>{tr(lang, 'geomSideB')} ({unitShort})</label><input id={`${pfx}-b`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-c`}>{tr(lang, 'geomSideC')} ({unitShort})</label><input id={`${pfx}-c`} className="input mono" type="number" step="any" value={row.c} onChange={(e) => updateRow(row.id, { c: e.target.value })} /></div>
                    </div>
                  )}

                  {activeTool === 'quad4' && (
                    <div className="stack" style={{ gap: 8 }}>
                      <div className="grid-2">
                        <div className="field"><label htmlFor={`${pfx}-ab`}>AB {tr(lang, 'north')} ({unitShort})</label><input id={`${pfx}-ab`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                        <div className="field"><label htmlFor={`${pfx}-bc`}>BC {tr(lang, 'east')} ({unitShort})</label><input id={`${pfx}-bc`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                        <div className="field"><label htmlFor={`${pfx}-cd`}>CD {tr(lang, 'south')} ({unitShort})</label><input id={`${pfx}-cd`} className="input mono" type="number" step="any" value={row.c} onChange={(e) => updateRow(row.id, { c: e.target.value })} /></div>
                        <div className="field"><label htmlFor={`${pfx}-da`}>DA {tr(lang, 'west')} ({unitShort})</label><input id={`${pfx}-da`} className="input mono" type="number" step="any" value={row.d} onChange={(e) => updateRow(row.id, { d: e.target.value })} /></div>
                      </div>
                      <div className="grid-2">
                        <div className="field">
                          <label htmlFor={`${pfx}-dt`}>{tr(lang, 'geomDiagType')}</label>
                          <select id={`${pfx}-dt`} className="select" value={row.diagType} onChange={(e) => updateRow(row.id, { diagType: e.target.value as 'AC' | 'BD' })}>
                            <option value="AC">{tr(lang, 'geomDiagAC')}</option>
                            <option value="BD">{tr(lang, 'geomDiagBD')}</option>
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor={`${pfx}-dg`}>{tr(lang, 'geomDiag')} {row.diagType} ({unitShort})</label>
                          <input id={`${pfx}-dg`} className="input mono" type="number" step="any" value={row.diag} onChange={(e) => updateRow(row.id, { diag: e.target.value })} />
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTool === 'parallel' && (
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`${pfx}-n`}>{tr(lang, 'north')} ({unitShort})</label><input id={`${pfx}-n`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-s`}>{tr(lang, 'south')} ({unitShort})</label><input id={`${pfx}-s`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-e`}>{tr(lang, 'east')} ({unitShort})</label><input id={`${pfx}-e`} className="input mono" type="number" step="any" value={row.c} onChange={(e) => updateRow(row.id, { c: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-w`}>{tr(lang, 'west')} ({unitShort})</label><input id={`${pfx}-w`} className="input mono" type="number" step="any" value={row.d} onChange={(e) => updateRow(row.id, { d: e.target.value })} /></div>
                    </div>
                  )}

                  {activeTool === 'right' && (
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`${pfx}-base`}>{tr(lang, 'geomBase')} ({unitShort})</label><input id={`${pfx}-base`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-ht`}>{tr(lang, 'geomHeight')} ({unitShort})</label><input id={`${pfx}-ht`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                    </div>
                  )}

                  {activeTool === 'square' && (
                    <div className="field"><label htmlFor={`${pfx}-side`}>{tr(lang, 'geomSide')} ({unitShort})</label><input id={`${pfx}-side`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                  )}

                  {activeTool === 'rectangle' && (
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`${pfx}-len`}>{tr(lang, 'geomLength')} ({unitShort})</label><input id={`${pfx}-len`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-wid`}>{tr(lang, 'geomWidth')} ({unitShort})</label><input id={`${pfx}-wid`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                    </div>
                  )}

                  {itemOut?.error && <div className="alert alert-error">{itemOut.error}</div>}
                  {itemOut?.result && (
                    <div className="mono" style={{ fontSize: '0.84rem', color: 'var(--brand-primary)', fontWeight: 600 }}>
                      {tr(lang, 'area')}: {formatNumber(itemOut.result.sqFt, 2)} {tr(lang, 'sqft')} · {tr(lang, 'perimeter')}: {formatNumber(itemOut.result.perimeterFt / factorToFt, 2)} {unitShort}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  {itemOut?.result && (
                    <ShapeDiagram result={itemOut.result} unitShort={unitShort} factorToFt={factorToFt} />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {errors.length > 0 && (
        <div className="alert alert-error" style={{ marginTop: 12 }}>
          {errors[0]}
        </div>
      )}

      {computed.warnings.map((w) => (
        <div key={w} className="alert alert-warn" style={{ marginTop: 12 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>{w}</span>
        </div>
      ))}

      <div className="card" style={{ marginTop: 14, borderColor: 'var(--brand-primary)' }}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div>
            <span className="badge">{stdBadge}</span>
            <h2 style={{ margin: '6px 0 0', fontSize: '1.3rem', color: 'var(--brand-primary)' }}>
              {prefs.splitMode
                ? localizeBreakdown(formatSplitBreakdown(computed.totalSqFt, prefs), lang)
                : `${formatNumber(computed.totalSqFt, 2)} ${tr(lang, 'sqft')}`}
            </h2>
            <div className="mono" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              {tr(lang, 'total')}: {formatNumber(computed.totalSqFt, 3)} {tr(lang, 'sqft')} · {formatNumber(computed.totalPerimFt, 2)} {lengthUnitShort('ft', lang, 'ft')} {tr(lang, 'perimeter')}
            </div>
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={handleLogCalculation}>
              {tr(lang, 'geomCalcLog')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={computed.valid.length === 0}
              onClick={() => {
                const plot = buildPlotFromFirst();
                if (!plot) return;
                onSavePlot(plot);
                notify(tr(lang, 'geomSavedCart'));
              }}
            >
              <Save size={15} aria-hidden="true" /> {tr(lang, 'saveToCart')}
            </button>
            <button
              type="button"
              className="btn btn-terra"
              disabled={computed.valid.length === 0}
              onClick={() => {
                const plot = buildPlotFromFirst();
                if (plot) onOpenInBatwara(plot);
              }}
            >
              <GitBranch size={15} aria-hidden="true" /> {tr(lang, 'navBatwara')}
            </button>
          </div>
        </div>

        <div className="conv-grid">
          {selectedUnits.map((u) => (
            <div key={u.id} className="conv-tile" style={{ background: 'var(--bg-subtle)' }}>
              <div className="conv-tile-name">{areaUnitLabel(u.id, lang, u.label)}</div>
              <div className="conv-tile-val">{formatNumber(computed.totalSqFt / u.factorToSqFt, 4)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
