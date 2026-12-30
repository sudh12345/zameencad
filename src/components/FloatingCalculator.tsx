import { useState } from 'react';
import { Delete } from 'lucide-react';
import { localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import {
  BASE_AREA_UNITS,
  BIHAR_SPLIT_CHAIN,
  formatNumber,
  formatSplitBreakdown,
  getActiveAreaUnits,
  getActiveStandardBadge,
} from '../data/units';
import type { UnitPreferences } from '../types';
import { evaluateSafeExpression } from '../utils/calcParser';
import { AppDialog } from './AppDialog';

interface Props {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  prefs: UnitPreferences;
  onLogHistory: (title: string, summary: string, result: string, areaSqFt?: number) => void;
}

export function FloatingCalculator({ open, lang, onClose, prefs, onLogHistory }: Props) {
  const [mode, setMode] = useState<'simple' | 'units'>('simple');
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState<string>('0');
  const [error, setError] = useState<string>('');

  const activeUnits = getActiveAreaUnits(prefs);
  const chainUnits = BIHAR_SPLIT_CHAIN.unitIds.map(
    (id) => activeUnits.find((u) => u.id === id) ?? BASE_AREA_UNITS[id] ?? BASE_AREA_UNITS.sqft
  );
  const chainLabels = BIHAR_SPLIT_CHAIN.unitIds.map((id, idx) =>
    tr(lang, id === 'katha' ? 'katha' : id) || BIHAR_SPLIT_CHAIN.labels[idx]
  );

  const [unitValues, setUnitValues] = useState<Record<string, string>>({});
  const [activeFieldIdx, setActiveFieldIdx] = useState(0);
  const [unitOp, setUnitOp] = useState<'+' | '-'>('+');
  const [savedAccumulatorSqFt, setSavedAccumulatorSqFt] = useState<number | null>(null);

  const safeFieldIdx = Math.min(Math.max(0, activeFieldIdx), Math.max(0, chainUnits.length - 1));

  const append = (token: string) => {
    setError('');
    setExpr((prev) => prev + token);
  };

  const evaluateSimple = () => {
    try {
      const val = evaluateSafeExpression(expr);
      const formatted = formatNumber(val, 6);
      setResult(formatted);
      setError('');
      onLogHistory(tr(lang, 'calculatorTitle'), expr, formatted);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr(lang, 'geomInvalidInputs'));
    }
  };

  const currentEntrySqFt = chainUnits.reduce((sum, u) => {
    const raw = Number(unitValues[u.id] || 0);
    return sum + (Number.isFinite(raw) ? raw * u.factorToSqFt : 0);
  }, 0);

  const totalUnitsSqFt =
    savedAccumulatorSqFt === null
      ? currentEntrySqFt
      : unitOp === '+'
        ? savedAccumulatorSqFt + currentEntrySqFt
        : Math.max(0, savedAccumulatorSqFt - currentEntrySqFt);

  const appendUnitDigit = (digit: string) => {
    const unit = chainUnits[safeFieldIdx];
    if (!unit) return;
    setUnitValues((prev) => {
      const cur = prev[unit.id] ?? '';
      if (digit === '.' && cur.includes('.')) return prev;
      return { ...prev, [unit.id]: cur + digit };
    });
  };

  const backspaceUnit = () => {
    const unit = chainUnits[safeFieldIdx];
    if (!unit) return;
    setUnitValues((prev) => ({ ...prev, [unit.id]: (prev[unit.id] ?? '').slice(0, -1) }));
  };

  const cycleField = () => setActiveFieldIdx((i) => (i + 1) % Math.max(1, chainUnits.length));

  const commitAccumulator = (op: '+' | '-') => {
    setSavedAccumulatorSqFt(totalUnitsSqFt);
    setUnitOp(op);
    setUnitValues({});
    setActiveFieldIdx(0);
  };

  const stdBadge = getActiveStandardBadge(prefs);

  return (
    <AppDialog open={open} onClose={onClose} title={tr(lang, 'calculatorTitle')}>
      <div className="row-between" style={{ marginBottom: 14 }}>
        <div className="segmented" role="group" aria-label={tr(lang, 'calculatorTitle')}>
          <button
            type="button"
            className="seg-btn"
            aria-pressed={mode === 'simple'}
            onClick={() => setMode('simple')}
          >
            {tr(lang, 'simple')}
          </button>
          <button
            type="button"
            className="seg-btn"
            aria-pressed={mode === 'units'}
            onClick={() => setMode('units')}
          >
            {tr(lang, 'units')} ({stdBadge})
          </button>
        </div>
        <span className="badge">{chainLabels.join(' · ')}</span>
      </div>

      {mode === 'simple' ? (
        <div>
          <div className="calc-display">
            <input
              aria-label="Calculator expression"
              className="calc-expr"
              style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'right', outline: 'none' }}
              value={expr}
              placeholder={tr(lang, 'calcExprPh')}
              onChange={(e) => setExpr(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') evaluateSimple();
              }}
            />
            <div className="calc-res tabular">{result}</div>
            {error && <div style={{ color: 'var(--danger)', fontSize: '0.78rem', marginTop: 4 }}>{error}</div>}
          </div>
          <div className="calc-keypad">
            <button type="button" className="calc-key danger" onClick={() => { setExpr(''); setResult('0'); setError(''); }}>AC</button>
            <button type="button" className="calc-key danger" aria-label="Backspace" onClick={() => setExpr((p) => p.slice(0, -1))}>
              <Delete size={18} />
            </button>
            <button type="button" className="calc-key op" onClick={() => append('%')}>%</button>
            <button type="button" className="calc-key op" onClick={() => append('÷')}>÷</button>

            {['7', '8', '9'].map((d) => <button key={d} type="button" className="calc-key" onClick={() => append(d)}>{d}</button>)}
            <button type="button" className="calc-key op" onClick={() => append('×')}>×</button>

            {['4', '5', '6'].map((d) => <button key={d} type="button" className="calc-key" onClick={() => append(d)}>{d}</button>)}
            <button type="button" className="calc-key op" onClick={() => append('−')}>−</button>

            {['1', '2', '3'].map((d) => <button key={d} type="button" className="calc-key" onClick={() => append(d)}>{d}</button>)}
            <button type="button" className="calc-key op" onClick={() => append('+')}>+</button>

            <button type="button" className="calc-key op" onClick={() => append('√(')}>√(</button>
            <button type="button" className="calc-key" onClick={() => append('0')}>0</button>
            <button type="button" className="calc-key" onClick={() => append('.')}>.</button>
            <button type="button" className="calc-key eq" onClick={evaluateSimple}>=</button>

            <button type="button" className="calc-key op" style={{ minBlockSize: 38, fontSize: '0.88rem' }} onClick={() => append('(')}>(</button>
            <button type="button" className="calc-key op" style={{ minBlockSize: 38, fontSize: '0.88rem' }} onClick={() => append(')')}>)</button>
            <button
              type="button"
              className="calc-key"
              style={{ gridColumn: 'span 2', minBlockSize: 38, fontSize: '0.82rem' }}
              onClick={() => setExpr(result === '0' ? '' : result.replaceAll(',', ''))}
            >
              {tr(lang, 'calcUseResult')}
            </button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(chainUnits.length, 4)}, minmax(0, 1fr))`, gap: 8 }}>
            {chainUnits.map((u, idx) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setActiveFieldIdx(idx)}
                style={{
                  padding: '10px 8px',
                  borderRadius: 10,
                  border: `2px solid ${safeFieldIdx === idx ? 'var(--brand-primary)' : 'var(--border-subtle)'}`,
                  background: safeFieldIdx === idx ? 'var(--bg-subtle)' : '#fff',
                  textAlign: 'left',
                }}
              >
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block' }}>
                  {chainLabels[idx]}
                </span>
                <span className="mono" style={{ fontSize: '1.08rem', fontWeight: 700 }}>
                  {unitValues[u.id] || '0'}
                </span>
              </button>
            ))}
          </div>

          <div className="calc-display" style={{ marginBottom: 4 }}>
            {savedAccumulatorSqFt !== null && (
              <div className="calc-expr">
                {tr(lang, 'calcMem')}: {localizeBreakdown(formatSplitBreakdown(savedAccumulatorSqFt, prefs), lang)} {unitOp}
              </div>
            )}
            <div className="calc-res" style={{ fontSize: '1.12rem' }}>
              {localizeBreakdown(formatSplitBreakdown(totalUnitsSqFt, prefs), lang)}
            </div>
            <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              = {formatNumber(totalUnitsSqFt, 2)} {tr(lang, 'sqft')} · {formatNumber(totalUnitsSqFt / 435.6, 4)} {tr(lang, 'dismil')}
            </div>
          </div>

          <div className="calc-keypad">
            <button
              type="button"
              className="calc-key danger"
              onClick={() => {
                setUnitValues({});
                setSavedAccumulatorSqFt(null);
                setActiveFieldIdx(0);
              }}
            >
              AC
            </button>
            <button type="button" className="calc-key danger" aria-label="Backspace" onClick={backspaceUnit}>
              <Delete size={18} />
            </button>
            <button type="button" className="calc-key op" onClick={() => commitAccumulator('-')}>−</button>
            <button type="button" className="calc-key op" onClick={() => commitAccumulator('+')}>+</button>

            {['7', '8', '9'].map((d) => <button key={d} type="button" className="calc-key" onClick={() => appendUnitDigit(d)}>{d}</button>)}
            <button type="button" className="calc-key op" onClick={cycleField} style={{ fontSize: '0.85rem' }}>{tr(lang, 'calcTab')}</button>

            {['4', '5', '6'].map((d) => <button key={d} type="button" className="calc-key" onClick={() => appendUnitDigit(d)}>{d}</button>)}
            <button
              type="button"
              className="calc-key eq"
              style={{ gridRow: 'span 3' }}
              onClick={() => {
                const res = formatSplitBreakdown(totalUnitsSqFt, prefs);
                onLogHistory(tr(lang, 'units'), `${stdBadge}`, res, totalUnitsSqFt);
                setSavedAccumulatorSqFt(totalUnitsSqFt);
                setUnitValues({});
              }}
            >
              =
            </button>

            {['1', '2', '3'].map((d) => <button key={d} type="button" className="calc-key" onClick={() => appendUnitDigit(d)}>{d}</button>)}
            <button type="button" className="calc-key" style={{ gridColumn: 'span 2' }} onClick={() => appendUnitDigit('0')}>0</button>
            <button type="button" className="calc-key" onClick={() => appendUnitDigit('.')}>.</button>
          </div>
        </div>
      )}
    </AppDialog>
  );
}
