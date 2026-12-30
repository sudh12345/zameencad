import { useState } from 'react';
import { Copy, SlidersHorizontal } from 'lucide-react';
import {
  EXACT_CONSTANTS,
  formatNumber,
  formatSplitBreakdown,
  getActiveAreaUnits,
  getActiveLengthUnits,
  getEffectiveLaggiHath,
  getStatePreset,
} from '../data/units';
import type { UnitPreferences } from '../types';

interface Props {
  prefs: UnitPreferences;
  onChangePrefs: (next: UnitPreferences) => void;
  onOpenSettings: () => void;
  notify: (msg: string) => void;
}

export function UnitConverter({ prefs, onChangePrefs, onOpenSettings, notify }: Props) {
  const [tab, setTab] = useState<'area' | 'length'>('area');
  const [sourceAreaId, setSourceAreaId] = useState<string>('dismil');
  const [sourceLengthId, setSourceLengthId] = useState<string>('kadi');
  const [rawInput, setRawInput] = useState<string>('10');

  const preset = getStatePreset(prefs.stateId);
  const laggi = getEffectiveLaggiHath(prefs);
  const areaUnits = getActiveAreaUnits(prefs);
  const lengthUnits = getActiveLengthUnits(prefs);

  const numVal = Number(rawInput);
  const safeVal = Number.isFinite(numVal) && numVal >= 0 ? numVal : 0;

  const activeAreaUnit = areaUnits.find((u) => u.id === sourceAreaId) ?? areaUnits[0];
  const baseSqFt = safeVal * activeAreaUnit.factorToSqFt;

  const activeLengthUnit = lengthUnits.find((u) => u.id === sourceLengthId) ?? lengthUnits[0];
  const baseFt = safeVal * activeLengthUnit.factorToFt;

  const copySummary = async () => {
    const text =
      tab === 'area'
        ? `${safeVal} ${activeAreaUnit.label} (${preset.name}) = ${formatSplitBreakdown(baseSqFt, prefs)} | ${formatNumber(baseSqFt, 2)} Sq.ft`
        : `${safeVal} ${activeLengthUnit.label} = ${formatNumber(baseFt, 3)} ft | ${formatNumber(baseFt / EXACT_CONSTANTS.FT_PER_M, 3)} m | ${formatNumber(baseFt / EXACT_CONSTANTS.FT_PER_KADI, 2)} kadi`;
    try {
      await navigator.clipboard.writeText(text);
      notify('Conversion copied to clipboard.');
    } catch {
      notify('Clipboard unavailable in this browser context.');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Unit Conversion</h1>
          <p>
            {preset.name}
            {(prefs.stateId === 'bihar' || prefs.stateId === 'jharkhand') &&
              ` · Laggi ${laggi} hath (${(laggi * EXACT_CONSTANTS.FT_PER_HATH).toFixed(2)} ft)`}
            {' · '}Click any unit card to change input source.
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={copySummary}>
            <Copy size={14} aria-hidden="true" /> Copy Summary
          </button>
          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            <SlidersHorizontal size={14} aria-hidden="true" /> Change State / Laggi
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row-between" style={{ marginBottom: 14 }}>
          <div className="segmented" role="group" aria-label="Conversion category">
            <button
              type="button"
              className="seg-btn"
              aria-pressed={tab === 'area'}
              onClick={() => setTab('area')}
            >
              Area Unit
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={tab === 'length'}
              onClick={() => setTab('length')}
            >
              Measuring Unit
            </button>
          </div>

          {tab === 'area' && (
            <label className="row" style={{ fontSize: '0.84rem', fontWeight: 600, cursor: 'pointer' }}>
              <span>Split Mode</span>
              <input
                type="checkbox"
                className="switch-input"
                checked={prefs.splitMode}
                onChange={(e) => onChangePrefs({ ...prefs, splitMode: e.target.checked })}
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>
          )}
        </div>

        <div className="grid-2" style={{ alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="conv-val">
              Enter value ({tab === 'area' ? activeAreaUnit.label : activeLengthUnit.label})
            </label>
            <input
              id="conv-val"
              className="input mono"
              style={{ fontSize: '1.15rem', minBlockSize: 44 }}
              type="number"
              min="0"
              step="any"
              placeholder="Enter value"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
            />
          </div>
          {tab === 'area' && prefs.splitMode && (
            <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
              <span style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block' }}>
                Split Connected Result ({preset.splitChain.labels.join(' → ')})
              </span>
              <span className="mono" style={{ fontSize: '1.06rem', fontWeight: 700, color: 'var(--brand-primary)' }}>
                {formatSplitBreakdown(baseSqFt, prefs)}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="conv-grid">
        {tab === 'area'
          ? areaUnits.map((u) => {
              const isActive = u.id === activeAreaUnit.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  className={`conv-tile${isActive ? ' active' : ''}`}
                  onClick={() => setSourceAreaId(u.id)}
                >
                  <div className="conv-tile-name">{u.label}</div>
                  <div className="conv-tile-val">{formatNumber(baseSqFt / u.factorToSqFt, 4)}</div>
                </button>
              );
            })
          : lengthUnits.map((u) => {
              const isActive = u.id === activeLengthUnit.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  className={`conv-tile${isActive ? ' active' : ''}`}
                  onClick={() => setSourceLengthId(u.id)}
                >
                  <div className="conv-tile-name">{u.label}</div>
                  <div className="conv-tile-val">{formatNumber(baseFt / u.factorToFt, 4)}</div>
                </button>
              );
            })}
      </div>
    </div>
  );
}
