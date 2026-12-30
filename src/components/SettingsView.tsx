import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  HardDrive,
  Languages,
  Monitor,
  Moon,
  Plus,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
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
import type { ThemePreference } from '../utils/theme';

interface SettingsViewProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  theme: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  online: boolean;
  prefs: UnitPreferences;
  onChangePrefs: (next: UnitPreferences) => void;
  onExportBackup: () => void;
  notify: (msg: string) => void;
}

export function SettingsView({
  lang,
  onChangeLang,
  theme,
  onChangeTheme,
  online,
  prefs,
  onChangePrefs,
  onExportBackup,
  notify,
}: SettingsViewProps) {
  const popularStandards = BIHAR_UNIT_STANDARDS.filter((s) => s.group === 'popular');
  const ladderStandards = BIHAR_UNIT_STANDARDS.filter((s) => s.group === 'ladder');
  const activeAreaUnits = getActiveAreaUnits(prefs);
  const activeLengthUnits = getActiveLengthUnits(prefs);
  const factors = getActiveBiharFactors(prefs);

  const [storageInfo, setStorageInfo] = useState<{ usage: number; quota: number } | null>(null);
  const [lenName, setLenName] = useState('');
  const [lenVal, setLenVal] = useState('');
  const [lenBase, setLenBase] = useState('ft');
  const [areaName, setAreaName] = useState('');
  const [areaVal, setAreaVal] = useState('');
  const [areaBase, setAreaBase] = useState('sqft');

  useEffect(() => {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      navigator.storage
        .estimate()
        .then((est) => setStorageInfo({ usage: est.usage ?? 0, quota: est.quota ?? 0 }))
        .catch(() => {});
    }
  }, []);

  const toggleAreaUnit = (id: string) => {
    const exists = prefs.selectedAreaUnitIds.includes(id);
    if (exists && prefs.selectedAreaUnitIds.length === 1) {
      notify(tr(lang, 'setKeepOneArea'));
      return;
    }
    const next = exists
      ? prefs.selectedAreaUnitIds.filter((x) => x !== id)
      : [...prefs.selectedAreaUnitIds, id];
    onChangePrefs({ ...prefs, selectedAreaUnitIds: next });
  };

  const addCustomLength = () => {
    const n = lenName.trim();
    const v = Number(lenVal);
    if (!n || !Number.isFinite(v) || v <= 0) {
      notify(tr(lang, 'geomInvalidInputs'));
      return;
    }
    const baseFactor = BASE_LENGTH_UNITS[lenBase]?.factorToFt ?? 1;
    onChangePrefs({
      ...prefs,
      customLengthUnits: [
        ...prefs.customLengthUnits,
        { id: makeId('clen'), name: n, factorToBase: v * baseFactor, baseUnitLabel: `${v} ${lenBase}`, createdAt: new Date().toISOString() },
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
    const baseFactor = activeAreaUnits.find((u) => u.id === areaBase)?.factorToSqFt ?? BASE_AREA_UNITS[areaBase]?.factorToSqFt ?? 1;
    const id = makeId('carea');
    onChangePrefs({
      ...prefs,
      customAreaUnits: [
        ...prefs.customAreaUnits,
        { id, name: n, factorToBase: v * baseFactor, baseUnitLabel: `${v} ${areaBase}`, createdAt: new Date().toISOString() },
      ],
      selectedAreaUnitIds: [...prefs.selectedAreaUnitIds, id],
    });
    setAreaName('');
    setAreaVal('');
    notify(`+ ${n}`);
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'setTitle')}</h1>
          <p>{tr(lang, 'setSubtitle')}</p>
        </div>
      </div>

      {/* Appearance & Language */}
      <section className="card stack">
        <h2 className="card-title">{tr(lang, 'setAppearance')}</h2>
        <div className="grid-2">
          <div className="field">
            <span className="field-label">{tr(lang, 'setTheme')}</span>
            <div className="segmented" role="group" aria-label={tr(lang, 'setTheme')}>
              <button type="button" className="seg-btn" aria-pressed={theme === 'system'} onClick={() => onChangeTheme('system')}>
                <Monitor size={13} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
                {tr(lang, 'setThemeSystem')}
              </button>
              <button type="button" className="seg-btn" aria-pressed={theme === 'light'} onClick={() => onChangeTheme('light')}>
                <Sun size={13} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
                {tr(lang, 'setThemeLight')}
              </button>
              <button type="button" className="seg-btn" aria-pressed={theme === 'dark'} onClick={() => onChangeTheme('dark')}>
                <Moon size={13} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
                {tr(lang, 'setThemeDark')}
              </button>
            </div>
          </div>

          <div className="field">
            <span className="field-label">{tr(lang, 'setLanguage')}</span>
            <div className="segmented" role="group" aria-label={tr(lang, 'setLanguage')}>
              <button type="button" className="seg-btn" aria-pressed={lang === 'en'} onClick={() => onChangeLang('en')}>
                <Languages size={13} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
                English
              </button>
              <button type="button" className="seg-btn" aria-pressed={lang === 'hi'} onClick={() => onChangeLang('hi')}>
                हिन्दी
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Bihar Unit Standards & Custom Overrides */}
      <section className="card stack">
        <h2 className="card-title">{tr(lang, 'selectLocationUnit')}</h2>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="sv-bihar-std">{tr(lang, 'setDistrictLabel')}</label>
            <select
              id="sv-bihar-std"
              className="select"
              value={prefs.standardId}
              onChange={(e) => onChangePrefs({ ...prefs, standardId: e.target.value, customLaggiHath: null, customKatthaSqFt: null })}
            >
              <optgroup label={tr(lang, 'convPopularGroup')}>
                {popularStandards.map((s) => (
                  <option key={s.id} value={s.id}>{s.label} — {s.regionHint}</option>
                ))}
              </optgroup>
              <optgroup label={`${tr(lang, 'convLadderGroup')} — (hath × 1.5)² × 20`}>
                {ladderStandards.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="field">
            <label htmlFor="sv-measure-unit">{tr(lang, 'setDefaultMeasure')}</label>
            <select id="sv-measure-unit" className="select" value={prefs.measuringUnitId} onChange={(e) => onChangePrefs({ ...prefs, measuringUnitId: e.target.value })}>
              {activeLengthUnits.map((u) => (
                <option key={u.id} value={u.id}>{lengthUnitLabel(u.id, lang, u.label)}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="sv-laggi">{tr(lang, 'setCustomLaggi')} ({EXACT_CONSTANTS.MIN_LAGGI_HATH}–{EXACT_CONSTANTS.MAX_LAGGI_HATH})</label>
            <input
              id="sv-laggi"
              className="input mono"
              type="number"
              step="0.25"
              value={prefs.customLaggiHath ?? ''}
              placeholder={`5.5 (${formatNumber(factors.laggiHath, 2)}H)`}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const val = raw ? Number(raw) : null;
                onChangePrefs({ ...prefs, customLaggiHath: val !== null && Number.isFinite(val) ? val : null, customKatthaSqFt: null });
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="sv-kattha">{tr(lang, 'setCustomKattha')} ({EXACT_CONSTANTS.MIN_KATTHA_SQFT}–20,000)</label>
            <input
              id="sv-kattha"
              className="input mono"
              type="number"
              step="1"
              value={prefs.customKatthaSqFt ?? ''}
              placeholder={`1760 (${formatNumber(factors.kattha, 2)})`}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const val = raw ? Number(raw) : null;
                onChangePrefs({ ...prefs, customKatthaSqFt: val !== null && Number.isFinite(val) ? val : null, customLaggiHath: null });
              }}
            />
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <span className="kpi-label">{tr(lang, 'setOneBigha')}</span>
            <span className="kpi-val mono">{formatNumber(factors.bigha, 2)}</span>
            <span className="kpi-sub">{tr(lang, 'sqft')}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">{tr(lang, 'setOneKattha')}</span>
            <span className="kpi-val mono">{formatNumber(factors.kattha, 2)}</span>
            <span className="kpi-sub">{tr(lang, 'sqft')}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">{tr(lang, 'setOneKatthaDismil')}</span>
            <span className="kpi-val mono">{formatNumber(factors.kattha / EXACT_CONSTANTS.SQFT_PER_DECIMAL, 4)}</span>
            <span className="kpi-sub">{tr(lang, 'dismil')}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">{tr(lang, 'setOneDhur')}</span>
            <span className="kpi-val mono">{formatNumber(factors.dhur, 2)}</span>
            <span className="kpi-sub">({formatNumber(factors.laggiFt, 2)} ft)²</span>
          </div>
        </div>

        <div className="alert alert-warn">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>{tr(lang, 'mhFormulaNotice')}</span>
        </div>

        <div className="row-between" style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
          <div>
            <strong style={{ fontSize: '0.88rem', display: 'block' }}>{tr(lang, 'setSplitTitle')}</strong>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{tr(lang, 'setSplitDesc')}</span>
          </div>
          <input type="checkbox" className="switch-input" checked={prefs.splitMode} onChange={(e) => onChangePrefs({ ...prefs, splitMode: e.target.checked })} {...({ switch: '' } as Record<string, string>)} />
        </div>

        <div>
          <span className="field-label" style={{ display: 'block', marginBottom: 8 }}>{tr(lang, 'setOutputUnits')}</span>
          <div className="unit-check-grid">
            {activeAreaUnits.map((u) => {
              const checked = prefs.selectedAreaUnitIds.includes(u.id);
              return (
                <label key={u.id} className={`unit-check-item${checked ? ' checked' : ''}`}>
                  <span>{areaUnitLabel(u.id, lang, u.label)}</span>
                  <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    {u.isCustom && (
                      <button
                        type="button"
                        className="btn btn-icon btn-sm"
                        aria-label={`${tr(lang, 'remove')} ${u.label}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onChangePrefs({
                            ...prefs,
                            customAreaUnits: prefs.customAreaUnits.filter((x) => x.id !== u.id),
                            selectedAreaUnitIds: prefs.selectedAreaUnitIds.filter((x) => x !== u.id),
                          });
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                    <input type="checkbox" checked={checked} onChange={() => toggleAreaUnit(u.id)} />
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid-2">
          <div className="subpanel stack" style={{ gap: 8 }}>
            <strong style={{ fontSize: '0.86rem' }}>{tr(lang, 'setCreateLen')}</strong>
            <input className="input" placeholder={tr(lang, 'setUnitNamePh')} value={lenName} onChange={(e) => setLenName(e.target.value)} />
            <div className="grid-2" style={{ gap: 8 }}>
              <input className="input mono" type="number" step="any" placeholder={tr(lang, 'setValuePh')} value={lenVal} onChange={(e) => setLenVal(e.target.value)} />
              <select className="select" value={lenBase} onChange={(e) => setLenBase(e.target.value)}>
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
          <div className="subpanel stack" style={{ gap: 8 }}>
            <strong style={{ fontSize: '0.86rem' }}>{tr(lang, 'setCreateArea')}</strong>
            <input className="input" placeholder={tr(lang, 'setUnitNamePh')} value={areaName} onChange={(e) => setAreaName(e.target.value)} />
            <div className="grid-2" style={{ gap: 8 }}>
              <input className="input mono" type="number" step="any" placeholder={tr(lang, 'setValuePh')} value={areaVal} onChange={(e) => setAreaVal(e.target.value)} />
              <select className="select" value={areaBase} onChange={(e) => setAreaBase(e.target.value)}>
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
      </section>

      {/* Offline & Storage Diagnostics */}
      <section className="card stack">
        <h2 className="card-title">{tr(lang, 'setOfflineStorage')}</h2>
        <div className="status-rows">
          <div className="status-row">
            <span className="status-row-label">
              {online ? <Wifi size={15} aria-hidden="true" /> : <WifiOff size={15} aria-hidden="true" />}
              {online ? tr(lang, 'shellOnline') : tr(lang, 'shellOffline')}
            </span>
            <span className="badge">{online ? tr(lang, 'shellOnline') : tr(lang, 'shellOffline')}</span>
          </div>
          <div className="status-row">
            <span className="status-row-label">
              <HardDrive size={15} aria-hidden="true" /> IndexedDB + LocalStorage
            </span>
            <span className="mono" style={{ fontSize: '0.84rem' }}>
              {storageInfo
                ? `${(storageInfo.usage / (1024 * 1024)).toFixed(2)} MB / ${(storageInfo.quota / (1024 * 1024)).toFixed(0)} MB`
                : 'Available'}
            </span>
          </div>
        </div>
        <p className="muted-note">{tr(lang, 'dashOfflineNote')}</p>
        <div className="row">
          <button type="button" className="btn btn-primary btn-sm" onClick={onExportBackup}>
            <Download size={14} aria-hidden="true" /> {tr(lang, 'recExportBackup')}
          </button>
        </div>
      </section>
    </div>
  );
}
