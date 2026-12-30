import { useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FileImage,
  FileText,
  GitBranch,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import { localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { formatNumber, formatSplitBreakdown } from '../data/units';
import type {
  AppBackupPayload,
  HistoryRecord,
  LandProject,
  RecordsTabId,
  ReportDocument,
  SavedBatwaraProject,
  SavedMapPlot,
  UnitPreferences,
} from '../types';
import { exportPolygonsToDxf } from '../utils/dxf';
import { exportPlotsToGeoJson } from '../utils/geojson';
import { shareOrDownloadFile } from '../utils/share';
import { buildBackupPayload, downloadTextFile, parseBackupPayload } from '../utils/storage';

interface ImgItem {
  id: string;
  name: string;
  dataUrl: string;
}

interface Props {
  lang: Lang;
  activeTab: RecordsTabId;
  onSelectTab: (tab: RecordsTabId) => void;
  prefs: UnitPreferences;
  projects?: LandProject[];
  plots: SavedMapPlot[];
  batwaraProjects: SavedBatwaraProject[];
  reports: ReportDocument[];
  history: HistoryRecord[];
  onDeletePlot: (id: string) => void;
  onDeleteBatwara: (id: string) => void;
  onDeleteReport: (id: string) => void;
  onClearHistory: () => void;
  onOpenPlotInBatwara: (plot: SavedMapPlot) => void;
  onOpenBatwaraProject: (proj: SavedBatwaraProject) => void;
  onAddPlotToReport: (plot: SavedMapPlot) => void;
  onOpenReport: (doc: ReportDocument) => void;
  onRestoreBackup: (payload: AppBackupPayload) => void;
  notify: (msg: string) => void;
}

async function normalizeImageForPdf(dataUrl: string): Promise<{ url: string; format: 'JPEG' | 'PNG'; width: number; height: number }> {
  const imgEl = new Image();
  await new Promise<void>((resolve, reject) => {
    imgEl.onload = () => resolve();
    imgEl.onerror = () => reject(new Error('Failed to decode image file.'));
    imgEl.src = dataUrl;
  });

  if (dataUrl.startsWith('data:image/png')) {
    return { url: dataUrl, format: 'PNG', width: imgEl.width, height: imgEl.height };
  }
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return { url: dataUrl, format: 'JPEG', width: imgEl.width, height: imgEl.height };
  }

  const canvas = document.createElement('canvas');
  canvas.width = imgEl.naturalWidth || imgEl.width;
  canvas.height = imgEl.naturalHeight || imgEl.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable for image conversion.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(imgEl, 0, 0);
  return {
    url: canvas.toDataURL('image/jpeg', 0.92),
    format: 'JPEG',
    width: canvas.width,
    height: canvas.height,
  };
}

export function RecordsView({
  lang,
  activeTab,
  onSelectTab,
  prefs,
  projects = [],
  plots,
  batwaraProjects,
  reports,
  history,
  onDeletePlot,
  onDeleteBatwara,
  onDeleteReport,
  onClearHistory,
  onOpenPlotInBatwara,
  onOpenBatwaraProject,
  onAddPlotToReport,
  onOpenReport,
  onRestoreBackup,
  notify,
}: Props) {
  const importRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const [images, setImages] = useState<ImgItem[]>([]);
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pdfName, setPdfName] = useState('ZameenCAD_Bihar_Documents');
  const [merging, setMerging] = useState(false);

  const exportBackup = () => {
    const payload = buildBackupPayload({ preferences: prefs, projects, plots, batwaraProjects, reports, history });
    downloadTextFile(
      `zameencad_bihar_backup_${new Date().toISOString().slice(0, 10)}.zmap.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    notify(tr(lang, 'recBackupOk'));
  };

  const handleExportGeoJson = () => {
    const fc = exportPlotsToGeoJson(plots);
    if (fc.features.length === 0) {
      notify(tr(lang, 'geoJsonEmpty'));
      return;
    }
    downloadTextFile(
      `zameencad_plots_${new Date().toISOString().slice(0, 10)}.geojson`,
      JSON.stringify(fc, null, 2),
      'application/geo+json'
    );
    notify(tr(lang, 'geoJsonExported'));
  };

  const handleExportDxf = () => {
    const entities = plots
      .filter((p) => p.localPoints && p.localPoints.length >= 3)
      .map((p) => ({
        name: p.khesraNo || p.name,
        layer: 'PLOTS',
        points: p.localPoints!,
        closed: true,
        areaLabel: `${formatNumber(p.areaSqFt, 1)} sqft`,
        colorIndex: 3,
      }));
    if (entities.length === 0) {
      notify(tr(lang, 'batDxfEmpty'));
      return;
    }
    downloadTextFile(
      `zameencad_plots_${new Date().toISOString().slice(0, 10)}.dxf`,
      exportPolygonsToDxf(entities, 'ft'),
      'application/dxf'
    );
    notify(tr(lang, 'batDxfExported'));
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = typeof reader.result === 'string' ? parseBackupPayload(reader.result) : null;
      if (!parsed) {
        notify(tr(lang, 'recBackupErr'));
        return;
      }
      onRestoreBackup(parsed);
      notify(`${tr(lang, 'recRestoredOk')} (${parsed.plots.length} / ${parsed.batwaraProjects.length} / ${parsed.reports.length})`);
    };
    reader.onerror = () => notify(tr(lang, 'recBackupReadErr'));
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImages((prev) => [
            ...prev,
            { id: `${Date.now()}_${Math.random()}`, name: file.name, dataUrl: reader.result as string },
          ]);
        }
      };
      reader.onerror = () => notify(`"${file.name}"`);
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const buildMergedPdfBlob = async (): Promise<{ blob: Blob; filename: string }> => {
    const pdf = new jsPDF({ orientation: pdfOrientation, unit: 'mm', format: 'a4' });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const margin = 10;

    for (let i = 0; i < images.length; i++) {
      if (i > 0) pdf.addPage();
      const normalized = await normalizeImageForPdf(images[i].dataUrl);
      const ratio = Math.min((pw - margin * 2) / normalized.width, (ph - margin * 2) / normalized.height);
      const iw = normalized.width * ratio;
      const ih = normalized.height * ratio;
      pdf.addImage(normalized.url, normalized.format, (pw - iw) / 2, (ph - ih) / 2, iw, ih);
    }
    const filename = `${pdfName.replaceAll(/\s+/g, '_') || 'documents'}.pdf`;
    return { blob: pdf.output('blob'), filename };
  };

  const generateImagesPdf = async (mode: 'download' | 'share') => {
    if (images.length === 0) return;
    setMerging(true);
    try {
      const { blob, filename } = await buildMergedPdfBlob();
      if (mode === 'share') {
        const outcome = await shareOrDownloadFile(blob, filename, pdfName || 'ZameenCAD PDF');
        if (outcome === 'shared') notify(tr(lang, 'sharedOk'));
        else if (outcome === 'downloaded') notify(tr(lang, 'downloadedOk'));
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        notify(`PDF (${images.length})`);
      }
    } catch (err) {
      notify(err instanceof Error ? `PDF error: ${err.message}` : tr(lang, 'repPdfErr'));
    } finally {
      setMerging(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'recTitle')}</h1>
          <p>
            {tr(lang, 'recSubtitlePrefix')}
            <code>.zmap.json</code>
            {tr(lang, 'recSubtitleSuffix')}
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={exportBackup}>
            <Download size={14} aria-hidden="true" /> {tr(lang, 'recExportBackup')}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
            <Upload size={14} aria-hidden="true" /> {tr(lang, 'recImportBackup')}
          </button>
          <input ref={importRef} type="file" accept=".json" hidden onChange={handleImportBackup} />
        </div>
      </div>

      <div className="tablist" role="tablist" aria-label={tr(lang, 'recTitle')}>
        {([
          ['cart', `${tr(lang, 'recTabCart')} (${plots.length})`],
          ['batwara', `${tr(lang, 'recTabBatwara')} (${batwaraProjects.length})`],
          ['files', `${tr(lang, 'recTabFiles')} (${reports.length})`],
          ['img2pdf', tr(lang, 'recTabImg2Pdf')],
          ['history', `${tr(lang, 'recTabHistory')} (${history.length})`],
        ] as Array<[RecordsTabId, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={activeTab === id}
            onClick={() => onSelectTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'cart' && (
        <div className="stack">
          {plots.length > 0 && (
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-sm" onClick={handleExportGeoJson}>
                <Download size={13} aria-hidden="true" /> {tr(lang, 'exportGeoJson')}
              </button>
              <button type="button" className="btn btn-sm" onClick={handleExportDxf}>
                <Download size={13} aria-hidden="true" /> {tr(lang, 'exportDxf')}
              </button>
            </div>
          )}
          {plots.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              {tr(lang, 'recNoPlots')}
            </div>
          ) : (
            plots.map((p) => (
              <div key={p.id} className="card row-between">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{p.name}</div>
                  <div className="mono" style={{ fontSize: '0.84rem', color: 'var(--brand-primary)', marginTop: 2 }}>
                    {localizeBreakdown(formatSplitBreakdown(p.areaSqFt, prefs), lang)} · {formatNumber(p.areaSqFt, 2)} {tr(lang, 'sqft')}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    {tr(lang, 'source')}: {p.source}
                    {p.khataNo ? ` · ${tr(lang, 'khataNo')} ${p.khataNo}` : ''}
                    {p.khesraNo ? ` · ${tr(lang, 'plotNo')} ${p.khesraNo}` : ''}
                    {p.mauza ? ` · ${p.mauza}` : ''}
                  </div>
                </div>
                <div className="row">
                  <button type="button" className="btn btn-sm" onClick={() => onOpenPlotInBatwara(p)}>
                    <GitBranch size={13} aria-hidden="true" /> {tr(lang, 'navBatwara')}
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => onAddPlotToReport(p)}>
                    <FileText size={13} aria-hidden="true" /> {tr(lang, 'navReport')}
                  </button>
                  <button type="button" className="btn btn-danger btn-icon btn-sm" aria-label={`${tr(lang, 'delete')} ${p.name}`} onClick={() => onDeletePlot(p.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'batwara' && (
        <div className="stack">
          {batwaraProjects.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              {tr(lang, 'recNoBatwara')}
            </div>
          ) : (
            batwaraProjects.map((b) => (
              <div key={b.id} className="card row-between">
                <div>
                  <div style={{ fontWeight: 700 }}>{b.name}</div>
                  <div className="mono" style={{ fontSize: '0.83rem', color: 'var(--brand-primary)', marginTop: 2 }}>
                    {b.shares.length} · {b.angleDeg}° · {localizeBreakdown(formatSplitBreakdown(b.totalAreaSqFt, prefs), lang)}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                    {b.mode} · {tr(lang, 'batPassage')}: {b.roadWidthFt} ft · {new Date(b.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenBatwaraProject(b)}>
                    <GitBranch size={13} aria-hidden="true" /> {tr(lang, 'openInBatwara')}
                  </button>
                  <button type="button" className="btn btn-danger btn-icon btn-sm" aria-label={`${tr(lang, 'delete')} ${b.name}`} onClick={() => onDeleteBatwara(b.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'files' && (
        <div className="stack">
          {reports.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              {tr(lang, 'recNoReports')}
            </div>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="card row-between">
                <div>
                  <div style={{ fontWeight: 700 }}>{r.title}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {r.mouza || '—'} · {r.entries.length} · {r.maps.length} · {new Date(r.updatedAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenReport(r)}>
                    {tr(lang, 'recOpenEditor')}
                  </button>
                  <button type="button" className="btn btn-danger btn-icon btn-sm" aria-label={`${tr(lang, 'delete')} ${r.title}`} onClick={() => onDeleteReport(r.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'img2pdf' && (
        <div className="card stack">
          <div className="row-between">
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => imgRef.current?.click()}>
                <FileImage size={16} aria-hidden="true" /> {tr(lang, 'recSelectImages')}
              </button>
              <input ref={imgRef} type="file" accept="image/*" multiple hidden onChange={handleAddImages} />
              <input className="input" style={{ width: 210 }} value={pdfName} onChange={(e) => setPdfName(e.target.value)} aria-label="PDF file name" />
              <select aria-label="PDF page orientation" className="select" style={{ width: 'auto' }} value={pdfOrientation} onChange={(e) => setPdfOrientation(e.target.value as 'portrait' | 'landscape')}>
                <option value="portrait">A4 {tr(lang, 'repPortrait')}</option>
                <option value="landscape">A4 {tr(lang, 'repLandscape')}</option>
              </select>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-terra" disabled={images.length === 0 || merging} onClick={() => generateImagesPdf('download')}>
                <Download size={15} aria-hidden="true" /> {merging ? tr(lang, 'recBuildingPdf') : tr(lang, 'recMergeDownloadPdf')}
              </button>
              <button type="button" className="btn" disabled={images.length === 0 || merging} onClick={() => generateImagesPdf('share')}>
                <Share2 size={15} aria-hidden="true" /> {tr(lang, 'share')}
              </button>
            </div>
          </div>

          {images.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', border: '1.5px dashed var(--border-strong)', borderRadius: 10, color: 'var(--text-secondary)' }}>
              {tr(lang, 'recPdfEmpty')}
            </div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {images.map((im, idx) => (
                <div key={im.id} className="row-between" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)' }}>
                  <div className="row">
                    <img src={im.dataUrl} alt={im.name} style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border-strong)' }} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{tr(lang, 'recPage')} {idx + 1}: {im.name}</div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      disabled={idx === 0}
                      aria-label="Move up"
                      onClick={() => {
                        const next = [...images];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        setImages(next);
                      }}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      disabled={idx === images.length - 1}
                      aria-label="Move down"
                      onClick={() => {
                        const next = [...images];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        setImages(next);
                      }}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button type="button" className="btn btn-danger btn-icon btn-sm" aria-label={tr(lang, 'remove')} onClick={() => setImages((p) => p.filter((x) => x.id !== im.id))}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="stack">
          <div className="row-between">
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {tr(lang, 'recHistoryDesc')}
            </span>
            {history.length > 0 && (
              <button type="button" className="btn btn-danger btn-sm" onClick={onClearHistory}>
                {tr(lang, 'recClearHistory')}
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              {tr(lang, 'recHistoryEmpty')}
            </div>
          ) : (
            <div className="table-wrapper" role="region" tabIndex={0} aria-label={tr(lang, 'recTabHistory')}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{tr(lang, 'time')}</th>
                    <th>{tr(lang, 'tool')}</th>
                    <th>{tr(lang, 'details')}</th>
                    <th>{tr(lang, 'result')}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{new Date(h.createdAt).toLocaleString()}</td>
                      <th>{h.title}</th>
                      <td>{h.inputsSummary}</td>
                      <td className="mono" style={{ fontWeight: 600, color: 'var(--brand-primary)' }}>{localizeBreakdown(h.primaryResult, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
