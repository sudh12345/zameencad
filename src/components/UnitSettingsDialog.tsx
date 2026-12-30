import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { areaUnitLabel, lengthUnitLabel, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import {
  BASE_AREA_UNITS,
  BASE_LENGTH_UNITS,
  BIHAR_UNIT_STANDARDS,
  EXACT_CONSTANTS,
  formatNumber,
  getActiveAreaUnits,
  getActiveBiharFactors,
  getActiveLengthUnits,
} from '../data/units';
import type { UnitPreferences } from '../types';
import { makeId } from '../utils/storage';
import { AppDialog } from './AppDialog';

interface Props {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  prefs: UnitPreferences;
  onChange: (next: UnitPreferences) => void;
  notify: (msg: string) => void;
}

export function UnitSettingsDialog({ open, lang, onClose, prefs, onChange, notify }: Props) {
  const popularStandards = BIHAR_UNIT_STANDARDS.filter((s) => s.group === 'popular');
  const ladderStandards = BIHAR_UNIT_STANDARDS.filter((s) => s.group === 'ladder');
  const activeAreaUnits = getActiveAreaUnits(prefs);
  const activeLengthUnits = getActiveLengthUnits(prefs);
  const factors = getActiveBiharFactors(prefs);

  const [lenName, setLenName] = useState('');
  const [lenVal, setLenVal] = useState('');
  const [lenBase, setLenBase] = useState('ft');

  const [areaName, setAreaName] = useState('');
  const [areaVal, setAreaVal] = useState('');
  const [areaBase, setAreaBase] = useState('sqft');

  const toggleAreaUnit = (id: string) => {
    const exists = prefs.selectedAreaUnitIds.includes(id);
    if (exists && prefs.selectedAreaUnitIds.length === 1) {
      notify(tr(lang, 'setKeepOneArea'));
      return;
    }
    const next = exists
      ? prefs.selectedAreaUnitIds.filter((x) => x !== id)
      : [...prefs.selectedAreaUnitIds, id];
    onChange({ ...prefs, selectedAreaUnitIds: next });
  };

  const addCustomLength = () => {
    const n = lenName.trim();
    const v = Number(lenVal);
    if (!n || !Number.isFinite(v) || v <= 0) {
      notify(tr(lang, 'geomInvalidInputs'));
      return;
    }
    const baseFactor = BASE_LENGTH_UNITS[lenBase]?.factorToFt ?? 1;
    onChange({
      ...prefs,
      customLengthUnits: [
        ...prefs.customLengthUnits,
        {
          id: makeId('clen'),
          name: n,
          factorToBase: v * baseFactor,
          baseUnitLabel: `${v} ${lenBase}`,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    setLenName('');
    setLenVal('');
    notify(`+ ${n}`);
  };

  const addCustomArea = () => {
    const n = areaName.trim();
    const v = Number(areaVal);
    if (!n || !Number.isFinite(v) || v <= 0) {
      notify(tr(lang, 'geomInvalidInputs'));
      return;
    }
    const baseFactor =
      activeAreaUnits.find((u) => u.id === areaBase)?.factorToSqFt ??
      BASE_AREA_UNITS[areaBase]?.factorToSqFt ??
      1;
    const id = makeId('carea');
    onChange({
      ...prefs,
      customAreaUnits: [
        ...prefs.customAreaUnits,
        {
          id,
          name: n,
          factorToBase: v * baseFactor,
          baseUnitLabel: `${v} ${areaBase}`,
          createdAt: new Date().toISOString(),
        },
      ],
      selectedAreaUnitIds: [...prefs.selectedAreaUnitIds, id],
    });
    setAreaName('');
    setAreaVal('');
    notify(`+ ${n}`);
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={tr(lang, 'selectLocationUnit')}
      wide
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {tr(lang, 'done')}
        </button>
      }
    >
      <div className="stack" style={{ gap: 16 }}>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="pref-bihar-std">{tr(lang, 'setDistrictLabel')}</label>
            <select
              id="pref-bihar-std"
              className="select"
              value={prefs.standardId}
              onChange={(e) =>
                onChange({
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
                    {s.label} — {s.regionHint}
                  </option>
                ))}
              </optgroup>
              <optgroup label={`${tr(lang, 'convLadderGroup')} — (hath × 1.5)² × 20`}>
                {ladderStandards.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="field">
            <label htmlFor="pref-measure-unit">{tr(lang, 'setDefaultMeasure')}</label>
            <select
              id="pref-measure-unit"
              className="select"
              value={prefs.measuringUnitId}
              onChange={(e) => onChange({ ...prefs, measuringUnitId: e.target.value })}
            >
              {activeLengthUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {lengthUnitLabel(u.id, lang, u.label)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="pref-custom-laggi">
              {tr(lang, 'setCustomLaggi')} ({EXACT_CONSTANTS.MIN_LAGGI_HATH}–{EXACT_CONSTANTS.MAX_LAGGI_HATH})
            </label>
            <input
              id="pref-custom-laggi"
              className="input mono"
              type="number"
              step="0.25"
              min={EXACT_CONSTANTS.MIN_LAGGI_HATH}
              max={EXACT_CONSTANTS.MAX_LAGGI_HATH}
              placeholder={`5.75 (${formatNumber(factors.laggiHath, 2)}H)`}
              value={prefs.customLaggiHath ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const val = raw ? Number(raw) : null;
                onChange({
                  ...prefs,
                  customLaggiHath: val !== null && Number.isFinite(val) ? val : null,
                  customKatthaSqFt: null,
                });
              }}
            />
          </div>

          <div className="field">
            <label htmlFor="pref-custom-kattha">
              {tr(lang, 'setCustomKattha')} ({EXACT_CONSTANTS.MIN_KATTHA_SQFT}–{EXACT_CONSTANTS.MAX_KATTHA_SQFT.toLocaleString('en-IN')})
            </label>
            <input
              id="pref-custom-kattha"
              className="input mono"
              type="number"
              step="1"
              min={EXACT_CONSTANTS.MIN_KATTHA_SQFT}
              max={EXACT_CONSTANTS.MAX_KATTHA_SQFT}
              placeholder={`1760 (${formatNumber(factors.kattha, 2)})`}
              value={prefs.customKatthaSqFt ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const val = raw ? Number(raw) : null;
                onChange({
                  ...prefs,
                  customKatthaSqFt: val !== null && Number.isFinite(val) ? val : null,
                  customLaggiHath: null,
                });
              }}
            />
          </div>
        </div>

        {/* Live Bihar Standard Breakdown Banner */}
        <div
          className="alert alert-info"
          role="status"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 10,
            background: 'var(--bg-subtle)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', fontWeight: 700 }}>{tr(lang, 'setOneBigha')}</span>
            <strong className="mono">{formatNumber(factors.bigha, 2)} {tr(lang, 'sqft')}</strong>
          </div>
          <div>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', fontWeight: 700 }}>{tr(lang, 'setOneKattha')}</span>
            <strong className="mono">{formatNumber(factors.kattha, 2)} {tr(lang, 'sqft')}</strong>
          </div>
          <div>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', fontWeight: 700 }}>{tr(lang, 'setOneKatthaDismil')}</span>
            <strong className="mono">{formatNumber(factors.kattha / EXACT_CONSTANTS.SQFT_PER_DECIMAL, 4)} {tr(lang, 'dismil')}</strong>
          </div>
          <div>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', fontWeight: 700 }}>{tr(lang, 'setOneDhur')} ({formatNumber(factors.laggiFt, 2)} ft²)</span>
            <strong className="mono">{formatNumber(factors.dhur, 2)} {tr(lang, 'sqft')}</strong>
          </div>
        </div>

        <div
          className="row-between"
          style={{
            padding: '12px 14px',
            borderRadius: 10,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div>
            <strong style={{ fontSize: '0.9rem', display: 'block' }}>{tr(lang, 'setSplitTitle')}</strong>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {tr(lang, 'setSplitDesc')}
            </span>
          </div>
          <label className="row" style={{ cursor: 'pointer' }}>
            <span className="sr-only">{tr(lang, 'setSplitTitle')}</span>
            <input
              type="checkbox"
              className="switch-input"
              checked={prefs.splitMode}
              onChange={(e) => onChange({ ...prefs, splitMode: e.target.checked })}
              {...({ switch: '' } as Record<string, string>)}
            />
          </label>
        </div>

        <div>
          <span className="field-label" style={{ display: 'block', marginBottom: 8 }}>
            {tr(lang, 'setOutputUnits')}
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))', gap: 8 }}>
            {activeAreaUnits.map((u) => {
              const checked = prefs.selectedAreaUnitIds.includes(u.id);
              return (
                <label
                  key={u.id}
                  className="row-between"
                  style={{
                    flexWrap: 'nowrap',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: `1px solid ${checked ? 'var(--brand-primary)' : 'var(--border-subtle)'}`,
                    background: checked ? 'var(--bg-subtle)' : '#fff',
                    fontSize: '0.83rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ minWidth: 0 }}>{areaUnitLabel(u.id, lang, u.label)}</span>
                  <span className="row" style={{ gap: 6, flexShrink: 0, flexWrap: 'nowrap' }}>
                    {u.isCustom && (
                      <button
                        type="button"
                        className="btn btn-icon btn-sm"
                        aria-label={`${tr(lang, 'remove')} ${u.label}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onChange({
                            ...prefs,
                            customAreaUnits: prefs.customAreaUnits.filter((x) => x.id !== u.id),
                            selectedAreaUnitIds: prefs.selectedAreaUnitIds.filter((x) => x !== u.id),
                          });
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAreaUnit(u.id)}
                      style={{ accentColor: 'var(--brand-primary)', width: 16, height: 16 }}
                    />
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid-2">
          <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
            <strong style={{ fontSize: '0.86rem', display: 'block', marginBottom: 8 }}>{tr(lang, 'setCreateLen')}</strong>
            <div className="stack" style={{ gap: 8 }}>
              <input className="input" aria-label={tr(lang, 'setUnitNamePh')} placeholder={tr(lang, 'setUnitNamePh')} value={lenName} onChange={(e) => setLenName(e.target.value)} />
              <div className="grid-2" style={{ gap: 8 }}>
                <input className="input mono" aria-label={tr(lang, 'setValuePh')} type="number" step="any" placeholder={tr(lang, 'setValuePh')} value={lenVal} onChange={(e) => setLenVal(e.target.value)} />
                <select className="select" aria-label="Base unit" value={lenBase} onChange={(e) => setLenBase(e.target.value)}>
                  <option value="ft">ft</option>
                  <option value="m">m</option>
                  <option value="yard">yard</option>
                  <option value="inch">inch</option>
                  <option value="hath">hath</option>
                </select>
              </div>
              <button type="button" className="btn btn-sm" onClick={addCustomLength}>
                <Plus size={14} aria-hidden="true" /> {tr(lang, 'setAddLenBtn')}
              </button>
            </div>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
            <strong style={{ fontSize: '0.86rem', display: 'block', marginBottom: 8 }}>{tr(lang, 'setCreateArea')}</strong>
            <div className="stack" style={{ gap: 8 }}>
              <input className="input" aria-label={tr(lang, 'setUnitNamePh')} placeholder={tr(lang, 'setUnitNamePh')} value={areaName} onChange={(e) => setAreaName(e.target.value)} />
              <div className="grid-2" style={{ gap: 8 }}>
                <input className="input mono" aria-label={tr(lang, 'setValuePh')} type="number" step="any" placeholder={tr(lang, 'setValuePh')} value={areaVal} onChange={(e) => setAreaVal(e.target.value)} />
                <select className="select" aria-label="Base unit" value={areaBase} onChange={(e) => setAreaBase(e.target.value)}>
                  <option value="sqft">Sq.ft</option>
                  <option value="sqm">Sq.Mtr</option>
                  <option value="sqyd">Sq.Yd</option>
                  <option value="dismil">Dismil</option>
                </select>
              </div>
              <button type="button" className="btn btn-sm" onClick={addCustomArea}>
                <Plus size={14} aria-hidden="true" /> {tr(lang, 'setAddAreaBtn')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppDialog>
  );
}
