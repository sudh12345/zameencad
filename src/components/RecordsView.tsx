import { useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FileImage,
  FileText,
  GitBranch,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatNumber, formatSplitBreakdown } from '../data/units';
import type {
  AppBackupPayload,
  HistoryRecord,
  RecordsTabId,
  ReportDocument,
  SavedBatwaraProject,
  SavedMapPlot,
  UnitPreferences,
} from '../types';
import { buildBackupPayload, downloadTextFile, parseBackupPayload } from '../utils/storage';

interface ImgItem {
  id: string;
  name: string;
  dataUrl: string;
}

interface Props {
  activeTab: RecordsTabId;
  onSelectTab: (tab: RecordsTabId) => void;
  prefs: UnitPreferences;
  plots: SavedMapPlot[];
  batwaraProjects: SavedBatwaraProject[];
  reports: ReportDocument[];
  history: HistoryRecord[];
  onDeletePlot: (id: string) => void;
  onDeleteBatwara: (id: string) => void;
  onDeleteReport: (id: string) => void;
  onClearHistory: () => void;
  onOpenPlotInBatwara: (plot: SavedMapPlot) => void;
  onAddPlotToReport: (plot: SavedMapPlot) => void;
  onOpenReport: (doc: ReportDocument) => void;
  onRestoreBackup: (payload: AppBackupPayload) => void;
  notify: (msg: string) => void;
}

export function RecordsView({
  activeTab,
  onSelectTab,
  prefs,
  plots,
  batwaraProjects,
  reports,
  history,
  onDeletePlot,
  onDeleteBatwara,
  onDeleteReport,
  onClearHistory,
  onOpenPlotInBatwara,
  onAddPlotToReport,
  onOpenReport,
  onRestoreBackup,
  notify,
}: Props) {
  const importRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const [images, setImages] = useState<ImgItem[]>([]);
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pdfName, setPdfName] = useState('ZameenCAD_Documents');

  const exportBackup = () => {
    const payload = buildBackupPayload({ preferences: prefs, plots, batwaraProjects, reports, history });
    downloadTextFile(
      `zameencad_backup_${new Date().toISOString().slice(0, 10)}.zmap.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    notify('Exported portable .zmap.json backup.');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = typeof reader.result === 'string' ? parseBackupPayload(reader.result) : null;
      if (!parsed) {
        notify('Invalid .zmap.json backup file.');
        return;
      }
      onRestoreBackup(parsed);
      notify(`Restored backup (${parsed.plots.length} plots, ${parsed.reports.length} reports).`);
    };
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
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const generateImagesPdf = async () => {
    if (images.length === 0) return;
    const pdf = new jsPDF({ orientation: pdfOrientation, unit: 'mm', format: 'a4' });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const margin = 10;

    for (let i = 0; i < images.length; i++) {
      if (i > 0) pdf.addPage();
      const imgEl = new Image();
      await new Promise<void>((resolve) => {
        imgEl.onload = () => resolve();
        imgEl.src = images[i].dataUrl;
      });
      const ratio = Math.min((pw - margin * 2) / imgEl.width, (ph - margin * 2) / imgEl.height);
      const iw = imgEl.width * ratio;
      const ih = imgEl.height * ratio;
      const format = images[i].dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      pdf.addImage(images[i].dataUrl, format, (pw - iw) / 2, (ph - ih) / 2, iw, ih);
    }
    pdf.save(`${pdfName.replaceAll(/\s+/g, '_') || 'documents'}.pdf`);
    notify(`Created PDF with ${images.length} page(s).`);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Records &amp; Utilities</h1>
          <p>Offline local storage — export or restore portable <code>.zmap.json</code> backups anytime.</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={exportBackup}>
            <Download size={14} aria-hidden="true" /> Export .zmap.json
          </button>
          <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
            <Upload size={14} aria-hidden="true" /> Import Backup
          </button>
          <input ref={importRef} type="file" accept=".json" hidden onChange={handleImportBackup} />
        </div>
      </div>

      <div className="tablist" role="tablist" aria-label="Records sections">
        {([
          ['cart', `Map Cart (${plots.length})`],
          ['batwara', `Batwara Projects (${batwaraProjects.length})`],
          ['files', `My Reports (${reports.length})`],
          ['img2pdf', 'Image to PDF'],
          ['history', `History (${history.length})`],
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
          {plots.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              No saved plots yet. Save a measurement from the Satellite Map or Geometry Calculators.
            </div>
          ) : (
            plots.map((p) => (
              <div key={p.id} className="card row-between">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{p.name}</div>
                  <div className="mono" style={{ fontSize: '0.84rem', color: 'var(--brand-primary)', marginTop: 2 }}>
                    {formatSplitBreakdown(p.areaSqFt, prefs)} · {formatNumber(p.areaSqFt, 2)} Sq.ft
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    Source: {p.source}
                    {p.khataNo ? ` · Khata ${p.khataNo}` : ''}
                    {p.khesraNo ? ` · Khesra ${p.khesraNo}` : ''}
                    {p.mauza ? ` · ${p.mauza}` : ''}
                  </div>
                </div>
                <div className="row">
                  <button type="button" className="btn btn-sm" onClick={() => onOpenPlotInBatwara(p)}>
                    <GitBranch size={13} aria-hidden="true" /> Batwara
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => onAddPlotToReport(p)}>
                    <FileText size={13} aria-hidden="true" /> Report
                  </button>
                  <button type="button" className="btn btn-danger btn-icon btn-sm" aria-label={`Delete ${p.name}`} onClick={() => onDeletePlot(p.id)}>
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
              No saved Batwara projects yet.
            </div>
          ) : (
            batwaraProjects.map((b) => (
              <div key={b.id} className="card row-between">
                <div>
                  <div style={{ fontWeight: 700 }}>{b.name}</div>
                  <div className="mono" style={{ fontSize: '0.83rem', color: 'var(--brand-primary)', marginTop: 2 }}>
                    {b.shares.length} shares · {b.angleDeg}° cut · {formatSplitBreakdown(b.totalAreaSqFt, prefs)}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                    {new Date(b.createdAt).toLocaleString()}
                  </div>
                </div>
                <button type="button" className="btn btn-danger btn-icon btn-sm" aria-label={`Delete ${b.name}`} onClick={() => onDeleteBatwara(b.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'files' && (
        <div className="stack">
          {reports.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              No saved Land Reports yet. Click Save in the Land Report Editor to keep snapshots here.
            </div>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="card row-between">
                <div>
                  <div style={{ fontWeight: 700 }}>{r.title}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {r.mouza || 'Untitled Mouza'} · {r.entries.length} table rows · {r.maps.length} maps · Updated {new Date(r.updatedAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenReport(r)}>
                    Open in Editor
                  </button>
                  <button type="button" className="btn btn-danger btn-icon btn-sm" aria-label={`Delete ${r.title}`} onClick={() => onDeleteReport(r.id)}>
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
                <FileImage size={16} aria-hidden="true" /> Select Images (JPG / PNG / WebP)
              </button>
              <input ref={imgRef} type="file" accept="image/*" multiple hidden onChange={handleAddImages} />
              <input className="input" style={{ width: 200 }} value={pdfName} onChange={(e) => setPdfName(e.target.value)} aria-label="PDF file name" />
              <select className="select" style={{ width: 'auto' }} value={pdfOrientation} onChange={(e) => setPdfOrientation(e.target.value as 'portrait' | 'landscape')}>
                <option value="portrait">A4 Portrait</option>
                <option value="landscape">A4 Landscape</option>
              </select>
            </div>
            <button type="button" className="btn btn-terra" disabled={images.length === 0} onClick={generateImagesPdf}>
              <Download size={15} aria-hidden="true" /> Merge &amp; Download PDF
            </button>
          </div>

          {images.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', border: '1.5px dashed var(--border-strong)', borderRadius: 10, color: 'var(--text-secondary)' }}>
              Add scanned Khatiyan, map photos, or deeds to combine into one A4 PDF completely offline.
            </div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {images.map((im, idx) => (
                <div key={im.id} className="row-between" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)' }}>
                  <div className="row">
                    <img src={im.dataUrl} alt={im.name} style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border-strong)' }} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Page {idx + 1}: {im.name}</div>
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
                    <button type="button" className="btn btn-danger btn-icon btn-sm" aria-label="Remove image" onClick={() => setImages((p) => p.filter((x) => x.id !== im.id))}>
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
              Recent calculations across Geometry, Calculator, Satellite Map, and Batwara CAD.
            </span>
            {history.length > 0 && (
              <button type="button" className="btn btn-danger btn-sm" onClick={onClearHistory}>
                Clear History
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              History is empty.
            </div>
          ) : (
            <div className="table-wrapper" role="region" tabIndex={0} aria-label="Calculation history table">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Tool</th>
                    <th>Details</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{new Date(h.createdAt).toLocaleString()}</td>
                      <th>{h.title}</th>
                      <td>{h.inputsSummary}</td>
                      <td className="mono" style={{ fontWeight: 600, color: 'var(--brand-primary)' }}>{h.primaryResult}</td>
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
