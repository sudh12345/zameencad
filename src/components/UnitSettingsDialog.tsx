import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  BASE_AREA_UNITS,
  BASE_LENGTH_UNITS,
  EXACT_CONSTANTS,
  STATE_PRESETS,
  getActiveAreaUnits,
  getActiveLengthUnits,
  getEffectiveLaggiHath,
  getStatePreset,
} from '../data/units';
import type { UnitPreferences } from '../types';
import { makeId } from '../utils/storage';
import { AppDialog } from './AppDialog';

interface Props {
  open: boolean;
  onClose: () => void;
  prefs: UnitPreferences;
  onChange: (next: UnitPreferences) => void;
  notify: (msg: string) => void;
}

export function UnitSettingsDialog({ open, onClose, prefs, onChange, notify }: Props) {
  const preset = getStatePreset(prefs.stateId);
  const activeAreaUnits = getActiveAreaUnits(prefs);
  const activeLengthUnits = getActiveLengthUnits(prefs);
  const effectiveLaggi = getEffectiveLaggiHath(prefs);

  const [lenName, setLenName] = useState('');
  const [lenVal, setLenVal] = useState('');
  const [lenBase, setLenBase] = useState('ft');

  const [areaName, setAreaName] = useState('');
  const [areaVal, setAreaVal] = useState('');
  const [areaBase, setAreaBase] = useState('sqft');

  const handleStateChange = (stateId: string) => {
    const nextPreset = getStatePreset(stateId);
    onChange({
      ...prefs,
      country: nextPreset.country,
      stateId: nextPreset.id,
      unitSizeId: nextPreset.defaultUnitSizeId,
      customLaggiHath: null,
      selectedAreaUnitIds: [...nextPreset.defaultSelectedUnitIds],
    });
  };

  const toggleAreaUnit = (id: string) => {
    const exists = prefs.selectedAreaUnitIds.includes(id);
    if (exists && prefs.selectedAreaUnitIds.length === 1) {
      notify('Keep at least one area unit selected.');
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
      notify('Enter a valid custom measuring unit name and positive value.');
      return;
    }
    const baseFactor = BASE_LENGTH_UNITS[lenBase]?.factorToFt ?? 1;
    onChange({
      ...prefs,
      customLengthUnits: [
        ...prefs.customLengthUnits,
        { id: makeId('clen'), name: n, factorToBase: v * baseFactor, baseUnitLabel: `${v} ${lenBase}`, createdAt: new Date().toISOString() },
      ],
    });
    setLenName('');
    setLenVal('');
    notify(`Added custom measuring unit "${n}".`);
  };

  const addCustomArea = () => {
    const n = areaName.trim();
    const v = Number(areaVal);
    if (!n || !Number.isFinite(v) || v <= 0) {
      notify('Enter a valid custom area unit name and positive value.');
      return;
    }
    const baseFactor = activeAreaUnits.find((u) => u.id === areaBase)?.factorToSqFt ?? BASE_AREA_UNITS[areaBase]?.factorToSqFt ?? 1;
    const id = makeId('carea');
    onChange({
      ...prefs,
      customAreaUnits: [
        ...prefs.customAreaUnits,
        { id, name: n, factorToBase: v * baseFactor, baseUnitLabel: `${v} ${areaBase}`, createdAt: new Date().toISOString() },
      ],
      selectedAreaUnitIds: [...prefs.selectedAreaUnitIds, id],
    });
    setAreaName('');
    setAreaVal('');
    notify(`Added custom area unit "${n}".`);
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title="Select Location & Units"
      wide
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div className="stack" style={{ gap: 16 }}>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="pref-state">State / Region</label>
            <select
              id="pref-state"
              className="select"
              value={prefs.stateId}
              onChange={(e) => handleStateChange(e.target.value)}
            >
              {STATE_PRESETS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.country})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="pref-measure-unit">Default Measuring Unit</label>
            <select
              id="pref-measure-unit"
              className="select"
              value={prefs.measuringUnitId}
              onChange={(e) => onChange({ ...prefs, measuringUnitId: e.target.value })}
            >
              {activeLengthUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="pref-unit-size">Unit Size / Laggi Standard</label>
            <select
              id="pref-unit-size"
              className="select"
              value={prefs.unitSizeId}
              onChange={(e) => onChange({ ...prefs, unitSizeId: e.target.value, customLaggiHath: null })}
            >
              {preset.unitSizes.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>

          {(prefs.stateId === 'bihar' || prefs.stateId === 'jharkhand') && (
            <div className="field">
              <label htmlFor="pref-custom-laggi">
                Custom Laggi in Hath (1–20; active: {effectiveLaggi} hath = {(effectiveLaggi * EXACT_CONSTANTS.FT_PER_HATH).toFixed(2)} ft)
              </label>
              <input
                id="pref-custom-laggi"
                className="input mono"
                type="number"
                step="0.25"
                min="1"
                max="20"
                placeholder={`Default ${effectiveLaggi}`}
                value={prefs.customLaggiHath ?? ''}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  onChange({ ...prefs, customLaggiHath: val ? Number(val) : null });
                }}
              />
            </div>
          )}
        </div>

        {preset.note && <div className="alert alert-info">{preset.note}</div>}

        <div className="row-between" style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
          <div>
            <strong style={{ fontSize: '0.9rem', display: 'block' }}>Split connected units (Display Mode)</strong>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Show chained result as {preset.splitChain.labels.join(' → ')} with exact carry-over rounding
            </span>
          </div>
          <label className="row" style={{ cursor: 'pointer' }}>
            <span className="sr-only">Enable split connected units</span>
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
            Output Area Units (multiple allowed)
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
                  <span style={{ minWidth: 0 }}>{u.label}</span>
                  <span className="row" style={{ gap: 6, flexShrink: 0, flexWrap: 'nowrap' }}>
                    {u.isCustom && (
                      <button
                        type="button"
                        className="btn btn-icon btn-sm"
                        aria-label={`Remove ${u.label}`}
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
            <strong style={{ fontSize: '0.86rem', display: 'block', marginBottom: 8 }}>Create Custom Measuring Unit</strong>
            <div className="stack" style={{ gap: 8 }}>
              <input className="input" placeholder="Unit Name (e.g. Bam)" value={lenName} onChange={(e) => setLenName(e.target.value)} />
              <div className="grid-2" style={{ gap: 8 }}>
                <input className="input mono" type="number" step="any" placeholder="Value" value={lenVal} onChange={(e) => setLenVal(e.target.value)} />
                <select className="select" value={lenBase} onChange={(e) => setLenBase(e.target.value)}>
                  <option value="ft">ft</option>
                  <option value="m">m</option>
                  <option value="yard">yard</option>
                  <option value="inch">inch</option>
                </select>
              </div>
              <button type="button" className="btn btn-sm" onClick={addCustomLength}>
                <Plus size={14} aria-hidden="true" /> Add Measuring Unit
              </button>
            </div>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
            <strong style={{ fontSize: '0.86rem', display: 'block', marginBottom: 8 }}>Create Custom Area Unit</strong>
            <div className="stack" style={{ gap: 8 }}>
              <input className="input" placeholder="Unit Name (e.g. Local Dhur)" value={areaName} onChange={(e) => setAreaName(e.target.value)} />
              <div className="grid-2" style={{ gap: 8 }}>
                <input className="input mono" type="number" step="any" placeholder="Value" value={areaVal} onChange={(e) => setAreaVal(e.target.value)} />
                <select className="select" value={areaBase} onChange={(e) => setAreaBase(e.target.value)}>
                  <option value="sqft">Sq.ft</option>
                  <option value="sqm">Sq.Mtr</option>
                  <option value="sqyd">Sq.Yd</option>
                  <option value="dismil">Dismil</option>
                </select>
              </div>
              <button type="button" className="btn btn-sm" onClick={addCustomArea}>
                <Plus size={14} aria-hidden="true" /> Add Area Unit
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppDialog>
  );
}
