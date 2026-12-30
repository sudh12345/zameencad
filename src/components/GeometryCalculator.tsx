import { useMemo, useState } from 'react';
import { AlertTriangle, GitBranch, Plus, Save, Trash2 } from 'lucide-react';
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
  activeTool: GeometryToolId;
  onSelectTool: (tool: GeometryToolId) => void;
  prefs: UnitPreferences;
  onSavePlot: (plot: SavedMapPlot) => void;
  onOpenInBatwara: (plot: SavedMapPlot) => void;
  onLogHistory: (title: string, summary: string, result: string, areaSqFt?: number) => void;
  notify: (msg: string) => void;
}

const TOOL_META: Array<{ id: GeometryToolId; label: string; desc: string }> = [
  { id: 'heron', label: "Heron's Triangle", desc: 'Exact area from 3 sides (A, B, C)' },
  { id: 'quad4', label: '4-Sided + Diagonal', desc: 'Exact area from 4 sides + AC or BD diagonal' },
  { id: 'parallel', label: 'Parallel Plot (Amin)', desc: '((North+South)/2) × ((East+West)/2)' },
  { id: 'right', label: 'Right Triangle', desc: '½ × Base × Height' },
  { id: 'square', label: 'Square Area', desc: 'Side × Side (multi-square sum)' },
  { id: 'rectangle', label: 'Rectangle Area', desc: 'Length × Width (multi-plot sum)' },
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
        outputs.push({ rowId: row.id, error: err instanceof Error ? err.message : 'Invalid inputs' });
      }
    }
    const valid = outputs.map((o) => o.result).filter((r): r is ShapeCalcOutput => Boolean(r));
    const totalSqFt = valid.reduce((s, r) => s + r.sqFt, 0);
    const totalPerimFt = valid.reduce((s, r) => s + r.perimeterFt, 0);
    const warnings = [...new Set(valid.flatMap((r) => r.warnings))];
    return { outputs, valid, totalSqFt, totalPerimFt, warnings };
  }, [rows, activeTool, factorToFt]);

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

  const buildPlotFromFirst = (): SavedMapPlot | null => {
    const first = computed.valid[0];
    if (!first) return null;
    const label = TOOL_META.find((t) => t.id === activeTool)?.label ?? 'Plot';
    return {
      id: makeId('plot'),
      name: `${label} (${rows.length > 1 ? `${rows.length} shapes combined` : `${formatNumber(first.sqFt, 1)} sq.ft`})`,
      source: 'geometry',
      createdAt: new Date().toISOString(),
      areaSqFt: computed.totalSqFt,
      perimeterFt: computed.totalPerimFt,
      localPoints: first.vertices.map((v) => ({ x: v.x, y: v.y })),
      notes: `Measured in ${activeLength.shortLabel} (${stdBadge})`,
      color: '#145c43',
    };
  };

  const handleLogCalculation = () => {
    const errs = computed.outputs.map((o) => o.error).filter((e): e is string => Boolean(e));
    setErrors(errs);
    if (computed.valid.length === 0) return;
    const label = TOOL_META.find((t) => t.id === activeTool)?.label ?? activeTool;
    const resultStr = prefs.splitMode
      ? formatSplitBreakdown(computed.totalSqFt, prefs)
      : `${formatNumber(computed.totalSqFt, 2)} Sq.ft`;
    onLogHistory(label, `${rows.length} shape(s) in ${activeLength.shortLabel}`, resultStr, computed.totalSqFt);
    notify('Area calculated and saved to History.');
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Geometry Area Calculators</h1>
          <p>{TOOL_META.find((t) => t.id === activeTool)?.desc}</p>
        </div>
        <div className="row">
          <label htmlFor="geom-unit" className="field-label">Input Unit</label>
          <select
            id="geom-unit"
            className="select"
            style={{ width: 'auto' }}
            value={activeLength.id}
            onChange={(e) => setUnitOverride({ base: prefs.measuringUnitId, value: e.target.value })}
          >
            {lengthUnits.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="tablist" role="tablist" aria-label="Geometry calculator tools">
        {TOOL_META.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={activeTool === t.id}
            onClick={() => handleTabSelect(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="row-between">
          <div className="row">
            <label htmlFor="shape-count" className="field-label">How many shapes?</label>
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
              Generate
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
            <Plus size={14} aria-hidden="true" /> Add Shape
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
                <h2 className="card-title">Shape #{idx + 1}</h2>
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
                    <Trash2 size={14} aria-hidden="true" /> Remove
                  </button>
                )}
              </div>

              <div className="grid-2" style={{ alignItems: 'center' }}>
                <div className="stack" style={{ gap: 10 }}>
                  {activeTool === 'heron' && (
                    <div className="grid-3">
                      <div className="field"><label htmlFor={`${pfx}-a`}>Side A ({activeLength.shortLabel})</label><input id={`${pfx}-a`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-b`}>Side B ({activeLength.shortLabel})</label><input id={`${pfx}-b`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-c`}>Side C ({activeLength.shortLabel})</label><input id={`${pfx}-c`} className="input mono" type="number" step="any" value={row.c} onChange={(e) => updateRow(row.id, { c: e.target.value })} /></div>
                    </div>
                  )}

                  {activeTool === 'quad4' && (
                    <div className="stack" style={{ gap: 8 }}>
                      <div className="grid-2">
                        <div className="field"><label htmlFor={`${pfx}-ab`}>AB North ({activeLength.shortLabel})</label><input id={`${pfx}-ab`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                        <div className="field"><label htmlFor={`${pfx}-bc`}>BC East ({activeLength.shortLabel})</label><input id={`${pfx}-bc`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                        <div className="field"><label htmlFor={`${pfx}-cd`}>CD South ({activeLength.shortLabel})</label><input id={`${pfx}-cd`} className="input mono" type="number" step="any" value={row.c} onChange={(e) => updateRow(row.id, { c: e.target.value })} /></div>
                        <div className="field"><label htmlFor={`${pfx}-da`}>DA West ({activeLength.shortLabel})</label><input id={`${pfx}-da`} className="input mono" type="number" step="any" value={row.d} onChange={(e) => updateRow(row.id, { d: e.target.value })} /></div>
                      </div>
                      <div className="grid-2">
                        <div className="field">
                          <label htmlFor={`${pfx}-dt`}>Diagonal Type</label>
                          <select id={`${pfx}-dt`} className="select" value={row.diagType} onChange={(e) => updateRow(row.id, { diagType: e.target.value as 'AC' | 'BD' })}>
                            <option value="AC">Diagonal AC (A to C)</option>
                            <option value="BD">Diagonal BD (B to D)</option>
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor={`${pfx}-dg`}>Diagonal {row.diagType} ({activeLength.shortLabel})</label>
                          <input id={`${pfx}-dg`} className="input mono" type="number" step="any" value={row.diag} onChange={(e) => updateRow(row.id, { diag: e.target.value })} />
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTool === 'parallel' && (
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`${pfx}-n`}>North ({activeLength.shortLabel})</label><input id={`${pfx}-n`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-s`}>South ({activeLength.shortLabel})</label><input id={`${pfx}-s`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-e`}>East ({activeLength.shortLabel})</label><input id={`${pfx}-e`} className="input mono" type="number" step="any" value={row.c} onChange={(e) => updateRow(row.id, { c: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-w`}>West ({activeLength.shortLabel})</label><input id={`${pfx}-w`} className="input mono" type="number" step="any" value={row.d} onChange={(e) => updateRow(row.id, { d: e.target.value })} /></div>
                    </div>
                  )}

                  {activeTool === 'right' && (
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`${pfx}-base`}>Base ({activeLength.shortLabel})</label><input id={`${pfx}-base`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-ht`}>Height ({activeLength.shortLabel})</label><input id={`${pfx}-ht`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                    </div>
                  )}

                  {activeTool === 'square' && (
                    <div className="field"><label htmlFor={`${pfx}-side`}>Side ({activeLength.shortLabel})</label><input id={`${pfx}-side`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                  )}

                  {activeTool === 'rectangle' && (
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`${pfx}-len`}>Length ({activeLength.shortLabel})</label><input id={`${pfx}-len`} className="input mono" type="number" step="any" value={row.a} onChange={(e) => updateRow(row.id, { a: e.target.value })} /></div>
                      <div className="field"><label htmlFor={`${pfx}-wid`}>Width ({activeLength.shortLabel})</label><input id={`${pfx}-wid`} className="input mono" type="number" step="any" value={row.b} onChange={(e) => updateRow(row.id, { b: e.target.value })} /></div>
                    </div>
                  )}

                  {itemOut?.error && <div className="alert alert-error">{itemOut.error}</div>}
                  {itemOut?.result && (
                    <div className="mono" style={{ fontSize: '0.84rem', color: 'var(--brand-primary)', fontWeight: 600 }}>
                      Area: {formatNumber(itemOut.result.sqFt, 2)} Sq.ft · Perimeter: {formatNumber(itemOut.result.perimeterFt / factorToFt, 2)} {activeLength.shortLabel}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  {itemOut?.result && (
                    <ShapeDiagram result={itemOut.result} unitShort={activeLength.shortLabel} factorToFt={factorToFt} />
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
                ? formatSplitBreakdown(computed.totalSqFt, prefs)
                : `${formatNumber(computed.totalSqFt, 2)} Sq.ft`}
            </h2>
            <div className="mono" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              Total: {formatNumber(computed.totalSqFt, 3)} Sq.ft · {formatNumber(computed.totalPerimFt, 2)} ft perimeter
            </div>
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={handleLogCalculation}>
              Calculate &amp; Log
            </button>
            <button
              type="button"
              className="btn"
              disabled={computed.valid.length === 0}
              onClick={() => {
                const plot = buildPlotFromFirst();
                if (!plot) return;
                onSavePlot(plot);
                notify('Saved plot to Map Cart.');
              }}
            >
              <Save size={15} aria-hidden="true" /> Save to Cart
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
              <GitBranch size={15} aria-hidden="true" /> Batwara
            </button>
          </div>
        </div>

        <div className="conv-grid">
          {selectedUnits.map((u) => (
            <div key={u.id} className="conv-tile" style={{ background: 'var(--bg-subtle)' }}>
              <div className="conv-tile-name">{u.label}</div>
              <div className="conv-tile-val">{formatNumber(computed.totalSqFt / u.factorToSqFt, 4)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
