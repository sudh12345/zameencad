import { useState } from 'react';
import { Copy, SlidersHorizontal } from 'lucide-react';
import { areaUnitLabel, lengthUnitLabel, localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import {
  BIHAR_UNIT_STANDARDS,
  EXACT_CONSTANTS,
  formatNumber,
  formatSplitBreakdown,
  getActiveAreaUnits,
  getActiveBiharFactors,
  getActiveLengthUnits,
  getActiveStandardLabel,
} from '../data/units';
import type { UnitPreferences } from '../types';

interface Props {
  lang: Lang;
  prefs: UnitPreferences;
  onChangePrefs: (next: UnitPreferences) => void;
  onOpenSettings: () => void;
  notify: (msg: string) => void;
}

export function UnitConverter({ lang, prefs, onChangePrefs, onOpenSettings, notify }: Props) {
  const [tab, setTab] = useState<'area' | 'length'>('area');
  const [sourceAreaId, setSourceAreaId] = useState<string>('dismil');
  const [sourceLengthId, setSourceLengthId] = useState<string>('kadi');
  const [rawInput, setRawInput] = useState<string>('4.8');

  const popularStandards = BIHAR_UNIT_STANDARDS.filter((s) => s.group === 'popular');
  const ladderStandards = BIHAR_UNIT_STANDARDS.filter((s) => s.group === 'ladder');
  const factors = getActiveBiharFactors(prefs);
  const areaUnits = getActiveAreaUnits(prefs);
  const lengthUnits = getActiveLengthUnits(prefs);

  const numVal = Number(rawInput);
  const safeVal = Number.isFinite(numVal) && numVal >= 0 ? numVal : 0;

  const activeAreaUnit = areaUnits.find((u) => u.id === sourceAreaId) ?? areaUnits[0];
  const baseSqFt = safeVal * activeAreaUnit.factorToSqFt;

  const activeLengthUnit = lengthUnits.find((u) => u.id === sourceLengthId) ?? lengthUnits[0];
  const baseFt = safeVal * activeLengthUnit.factorToFt;

  const activeAreaDisplay = areaUnitLabel(activeAreaUnit.id, lang, activeAreaUnit.label);
  const activeLengthDisplay = lengthUnitLabel(activeLengthUnit.id, lang, activeLengthUnit.label);

  const copySummary = async () => {
    const text =
      tab === 'area'
        ? `${safeVal} ${activeAreaDisplay} [${getActiveStandardLabel(prefs)}] = ${localizeBreakdown(formatSplitBreakdown(baseSqFt, prefs), lang)} | ${formatNumber(baseSqFt, 2)} ${tr(lang, 'sqft')}`
        : `${safeVal} ${activeLengthDisplay} = ${formatNumber(baseFt, 3)} ft | ${formatNumber(baseFt / EXACT_CONSTANTS.FT_PER_M, 3)} m | ${formatNumber(baseFt / EXACT_CONSTANTS.FT_PER_KADI, 2)} kadi`;
    try {
      await navigator.clipboard.writeText(text);
      notify(tr(lang, 'copiedOk'));
    } catch {
      notify(tr(lang, 'clipboardFail'));
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'convTitle')}</h1>
          <p>
            {tr(lang, 'convActive')}: <strong>{getActiveStandardLabel(prefs)}</strong> · 1 {tr(lang, 'dhur')} = {formatNumber(factors.dhur, 2)} {tr(lang, 'sqft')}.{' '}
            {tr(lang, 'convClickHint')}
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={copySummary}>
            <Copy size={14} aria-hidden="true" /> {tr(lang, 'copySummary')}
          </button>
          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            <SlidersHorizontal size={14} aria-hidden="true" /> {tr(lang, 'convCustomBtn')}
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row-between" style={{ marginBottom: 14 }}>
          <div className="segmented" role="group" aria-label={tr(lang, 'convTitle')}>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={tab === 'area'}
              onClick={() => setTab('area')}
            >
              {tr(lang, 'convAreaTab')}
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={tab === 'length'}
              onClick={() => setTab('length')}
            >
              {tr(lang, 'convLengthTab')}
            </button>
          </div>

          <div className="row" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 6 }}>
              <label htmlFor="conv-std" className="field-label">{tr(lang, 'biharStandard')}</label>
              <select
                id="conv-std"
                className="select"
                style={{ width: 'auto', minBlockSize: 34, padding: '4px 10px', fontSize: '0.82rem' }}
                value={prefs.standardId}
                onChange={(e) =>
                  onChangePrefs({
                    ...prefs,
                    standardId: e.target.value,
                    customLaggiHath: null,
                    customKatthaSqFt: null,
                  })
                }
              >
                <optgroup label={tr(lang, 'convPopularGroup')}>
                  {popularStandards.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortLabel} ({formatNumber(s.katthaSqFt, 2)} {tr(lang, 'sqft')})
                    </option>
                  ))}
                </optgroup>
                <optgroup label={tr(lang, 'convLadderGroup')}>
                  {ladderStandards.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortLabel} ({formatNumber(s.katthaSqFt, 2)} {tr(lang, 'sqft')})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {tab === 'area' && (
              <label className="row" style={{ fontSize: '0.84rem', fontWeight: 600, cursor: 'pointer' }}>
                <span>{tr(lang, 'splitMode')}</span>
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
        </div>

        <div className="grid-2" style={{ alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="conv-val">
              {tr(lang, 'convEnterVal')} ({tab === 'area' ? activeAreaDisplay : activeLengthDisplay})
            </label>
            <input
              id="conv-val"
              className="input mono"
              style={{ fontSize: '1.15rem', minBlockSize: 44 }}
              type="number"
              min="0"
              step="any"
              placeholder={tr(lang, 'convEnterVal')}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
            />
          </div>
          {tab === 'area' && prefs.splitMode && (
            <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
              <span style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block' }}>
                {tr(lang, 'convSplitHeading')}
              </span>
              <span className="mono" style={{ fontSize: '1.06rem', fontWeight: 700, color: 'var(--brand-primary)' }}>
                {localizeBreakdown(formatSplitBreakdown(baseSqFt, prefs), lang)}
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
                  <div className="conv-tile-name">{areaUnitLabel(u.id, lang, u.label)}</div>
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
                  <div className="conv-tile-name">{lengthUnitLabel(u.id, lang, u.label)}</div>
                  <div className="conv-tile-val">{formatNumber(baseFt / u.factorToFt, 4)}</div>
                </button>
              );
            })}
      </div>
    </div>
  );
}
