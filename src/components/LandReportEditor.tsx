import { useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  ArrowDownToLine,
  Download,
  FilePlus2,
  ImagePlus,
  PenTool,
  Plus,
  Printer,
  Redo2,
  Save,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { formatSplitBreakdown } from '../data/units';
import type {
  ReportDocument,
  ReportEmbeddedMap,
  ReportPlotEntry,
  SavedMapPlot,
  UnitPreferences,
} from '../types';
import { normalizeSvgVertices } from '../utils/geometry';
import { escapeXml, makeId } from '../utils/storage';
import { CompassRose } from './BrandMark';
import { SignaturePadDialog } from './SignaturePadDialog';

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildPlotSvgMarkup(plot: SavedMapPlot, strokeMm: number, fillColor: string, opacity: number): string {
  const pts = plot.localPoints && plot.localPoints.length >= 3
    ? plot.localPoints
    : [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
        { x: 80, y: 50 },
        { x: 0, y: 50 },
      ];
  const W = 420;
  const H = 260;
  const { transform } = normalizeSvgVertices(pts, W, H, 28);
  const poly = pts.map((p) => { const q = transform(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' ');
  const sw = Math.max(1, strokeMm * 4);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="background:#f8fbf9">
<polygon points="${poly}" fill="${escapeXml(fillColor)}" fill-opacity="${opacity}" stroke="${escapeXml(fillColor)}" stroke-width="${sw}" stroke-linejoin="round" />
<text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-size="11" font-weight="700" fill="#163b2d">${escapeXml(plot.khesraNo ? `Plot ${plot.khesraNo}` : plot.name)}</text>
</svg>`;
}

interface Props {
  lang: Lang;
  prefs: UnitPreferences;
  report: ReportDocument;
  onChangeReport: (next: ReportDocument) => void;
  savedPlots: SavedMapPlot[];
  onSaveReport: (doc: ReportDocument) => void;
  notify: (msg: string) => void;
}

type RibbonTab = 'home' | 'insert' | 'map' | 'page';

export function LandReportEditor({
  lang,
  prefs,
  report,
  onChangeReport,
  savedPlots,
  onSaveReport,
  notify,
}: Props) {
  const paperRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('home');
  const [ribbonAtBottom, setRibbonAtBottom] = useState(false);
  const [zoomPct, setZoomPct] = useState(82);
  const [undoStack, setUndoStack] = useState<ReportDocument[]>([]);
  const [redoStack, setRedoStack] = useState<ReportDocument[]>([]);
  const [signRole, setSignRole] = useState<'seller' | 'buyer' | 'surveyor' | null>(null);
  const [exporting, setExporting] = useState(false);

  const [activeStrokeMm, setActiveStrokeMm] = useState(0.5);
  const [activeFillColor, setActiveFillColor] = useState('#145c43');
  const [activeFillOpacity, setActiveFillOpacity] = useState(0.22);

  const update = (patch: Partial<ReportDocument>) => {
    setUndoStack((s) => [...s.slice(-24), report]);
    setRedoStack([]);
    onChangeReport({ ...report, ...patch, updatedAt: new Date().toISOString() });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, report]);
    onChangeReport(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, report]);
    onChangeReport(next);
  };

  const addEntry = () => {
    const newRow: ReportPlotEntry = {
      id: makeId('row'),
      khata: report.khataNo || '',
      khesra: '',
      rakba: '',
      color: ['#dc2626', '#16a34a', '#2563eb', '#d97706'][report.entries.length % 4],
      owner: '',
    };
    update({ entries: [...report.entries, newRow] });
  };

  const insertSavedPlot = (plot: SavedMapPlot) => {
    const newMap: ReportEmbeddedMap = {
      id: makeId('rmap'),
      title: plot.name,
      svgMarkup: buildPlotSvgMarkup(plot, activeStrokeMm, plot.color || activeFillColor, activeFillOpacity),
      strokeWidthMm: activeStrokeMm,
      labelScale: 1,
      fillColor: plot.color || activeFillColor,
      fillOpacity: activeFillOpacity,
      hatchAngle: 45,
      widthPct: 100,
    };
    const nextEntries = [...report.entries];
    if (plot.khesraNo || plot.areaSqFt) {
      nextEntries.push({
        id: makeId('row'),
        khata: plot.khataNo || report.khataNo,
        khesra: plot.khesraNo || plot.name,
        rakba: formatSplitBreakdown(plot.areaSqFt, prefs),
        color: plot.color || '#145c43',
        owner: '',
      });
    }
    update({ maps: [...report.maps, newMap], entries: nextEntries });
    notify(`Inserted "${plot.name}" into report.`);
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        update({
          maps: [
            ...report.maps,
            {
              id: makeId('rmap'),
              title: file.name,
              dataUrl: reader.result,
              strokeWidthMm: activeStrokeMm,
              labelScale: 1,
              fillColor: activeFillColor,
              fillOpacity: activeFillOpacity,
              hatchAngle: 45,
              widthPct: 100,
            },
          ],
        });
        notify(`Attached image "${file.name}".`);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const exportPdf = async () => {
    const node = paperRef.current;
    if (!node) return;
    setExporting(true);
    try {
      const prevTransform = node.style.transform;
      node.style.transform = 'none';
      const canvas = await html2canvas(node, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
      node.style.transform = prevTransform;
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: report.orientation,
        unit: 'mm',
        format: 'a4',
      });
      const pw = pdf.internal.pageSize.getWidth();
      const ph = pdf.internal.pageSize.getHeight();
      const ratio = Math.min(pw / canvas.width, ph / canvas.height);
      const iw = canvas.width * ratio;
      const ih = canvas.height * ratio;
      pdf.addImage(imgData, 'PNG', (pw - iw) / 2, 0, iw, ih);
      pdf.save(`${report.title.replaceAll(/\s+/g, '_') || 'land_report'}.pdf`);
      notify('Exported A4 Land Report PDF.');
    } catch {
      notify('PDF export failed — try Print → Save as PDF.');
    } finally {
      setExporting(false);
    }
  };

  const exportPng = async () => {
    const node = paperRef.current;
    if (!node) return;
    setExporting(true);
    try {
      const prevTransform = node.style.transform;
      node.style.transform = 'none';
      const canvas = await html2canvas(node, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
      node.style.transform = prevTransform;
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${report.title.replaceAll(/\s+/g, '_') || 'land_report'}.png`;
      a.click();
      notify('Exported Land Report PNG.');
    } catch {
      notify('PNG export failed.');
    } finally {
      setExporting(false);
    }
  };

  const fontStyle =
    report.fontFamily === 'devanagari'
      ? 'var(--font-devanagari)'
      : report.fontFamily === 'mono'
        ? 'var(--font-mono)'
        : 'var(--font-sans)';

  const ribbonNode = (
    <div className="ribbon-shell no-print" role="toolbar" aria-label="Land report editor ribbon">
      <div className="ribbon-tabs">
        <div className="ribbon-tab-group" role="tablist" aria-label="Ribbon tabs">
          {(['home', 'insert', 'map', 'page'] as RibbonTab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              className="ribbon-tab"
              aria-selected={ribbonTab === t}
              onClick={() => setRibbonTab(t)}
            >
              {t === 'home' ? 'Home' : t === 'insert' ? 'Insert' : t === 'map' ? 'Map Editing' : 'Page'}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 6, paddingBottom: 5 }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)', minBlockSize: 28, padding: '2px 8px' }}
            onClick={() => {
              onSaveReport(report);
              notify('Report saved to My Reports.');
            }}
          >
            <Save size={13} aria-hidden="true" /> Save
          </button>
          <button
            type="button"
            className="btn btn-sm btn-terra"
            style={{ minBlockSize: 28, padding: '2px 10px' }}
            disabled={exporting}
            onClick={exportPdf}
          >
            <Download size={13} aria-hidden="true" /> {exporting ? 'Exporting…' : 'PDF'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)', minBlockSize: 28, padding: '2px 8px' }}
            onClick={exportPng}
          >
            PNG
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)', minBlockSize: 28, padding: '2px 8px' }}
            onClick={() => window.print()}
            aria-label="Print report"
          >
            <Printer size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="ribbon-body">
        {ribbonTab === 'home' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-icon btn-sm" onClick={handleUndo} disabled={undoStack.length === 0} title="Undo" aria-label="Undo"><Undo2 size={14} /></button>
                <button type="button" className="btn btn-icon btn-sm" onClick={handleRedo} disabled={redoStack.length === 0} title="Redo" aria-label="Redo"><Redo2 size={14} /></button>
              </div>
              <span className="ribbon-group-label">History</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <select aria-label="Report font" className="select" style={{ width: 'auto', minBlockSize: 32, padding: '3px 8px', fontSize: '0.82rem' }} value={report.fontFamily} onChange={(e) => update({ fontFamily: e.target.value as ReportDocument['fontFamily'] })}>
                  <option value="sans">Sans (English + Hindi)</option>
                  <option value="devanagari">Devanagari</option>
                  <option value="mono">Monospace</option>
                </select>
                <select aria-label="Font size" className="select" style={{ width: 'auto', minBlockSize: 32, padding: '3px 8px', fontSize: '0.82rem' }} value={report.fontSizePt} onChange={(e) => update({ fontSizePt: Number(e.target.value) })}>
                  {[11, 12, 13, 14, 15, 16].map((sz) => <option key={sz} value={sz}>{sz} pt</option>)}
                </select>
              </div>
              <span className="ribbon-group-label">Font</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-sm" onClick={addEntry}><Plus size={13} /> Add Plot Row</button>
              </div>
              <span className="ribbon-group-label">Table</span>
            </div>
          </>
        )}

        {ribbonTab === 'insert' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <select
                  aria-label="Insert plot from Map Cart"
                  className="select"
                  style={{ width: 'auto', minBlockSize: 32, padding: '3px 8px', fontSize: '0.82rem' }}
                  defaultValue=""
                  onChange={(e) => {
                    const p = savedPlots.find((x) => x.id === e.target.value);
                    if (p) insertSavedPlot(p);
                    e.target.value = '';
                  }}
                >
                  <option value="">Insert from Map Cart…</option>
                  {savedPlots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <span className="ribbon-group-label">Saved Maps</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-sm" onClick={() => fileInputRef.current?.click()}>
                  <ImagePlus size={14} /> Upload Map Scan
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleUploadImage} />
              </div>
              <span className="ribbon-group-label">Image</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-sm" onClick={() => setSignRole('seller')}><PenTool size={13} /> Seller Sign</button>
                <button type="button" className="btn btn-sm" onClick={() => setSignRole('buyer')}><PenTool size={13} /> Buyer Sign</button>
                <button type="button" className="btn btn-sm" onClick={() => setSignRole('surveyor')}><PenTool size={13} /> Amin Sign</button>
              </div>
              <span className="ribbon-group-label">Signatures</span>
            </div>
          </>
        )}

        {ribbonTab === 'map' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <label className="row" style={{ fontSize: '0.8rem', gap: 5 }}>
                  Boundary:
                  <input type="range" min="0.2" max="1.6" step="0.05" value={activeStrokeMm} onChange={(e) => setActiveStrokeMm(Number(e.target.value))} style={{ width: 90, accentColor: 'var(--brand-primary)' }} />
                  <span className="mono">{activeStrokeMm.toFixed(2)} mm</span>
                </label>
              </div>
              <span className="ribbon-group-label">Stroke</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <input type="color" aria-label="Map highlight tint" value={activeFillColor} onChange={(e) => setActiveFillColor(e.target.value)} style={{ width: 32, height: 30, border: 0, padding: 0, background: 'transparent' }} />
                <label className="row" style={{ fontSize: '0.8rem', gap: 5 }}>
                  Opacity:
                  <input type="range" min="0.08" max="0.6" step="0.02" value={activeFillOpacity} onChange={(e) => setActiveFillOpacity(Number(e.target.value))} style={{ width: 80, accentColor: 'var(--brand-primary)' }} />
                </label>
              </div>
              <span className="ribbon-group-label">Fill / Tint</span>
            </div>
          </>
        )}

        {ribbonTab === 'page' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <div className="segmented">
                  <button type="button" className="seg-btn" style={{ padding: '4px 10px', fontSize: '0.8rem' }} aria-pressed={report.orientation === 'portrait'} onClick={() => update({ orientation: 'portrait' })}>Portrait</button>
                  <button type="button" className="seg-btn" style={{ padding: '4px 10px', fontSize: '0.8rem' }} aria-pressed={report.orientation === 'landscape'} onClick={() => update({ orientation: 'landscape' })}>Landscape</button>
                </div>
              </div>
              <span className="ribbon-group-label">A4 210×297 mm</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                {(['blank', 'bordered', 'grid'] as const).map((st) => (
                  <button key={st} type="button" className="btn btn-sm" aria-pressed={report.pageStyle === st} onClick={() => update({ pageStyle: st })} style={{ textTransform: 'capitalize' }}>
                    {st}
                  </button>
                ))}
              </div>
              <span className="ribbon-group-label">Page Style</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-icon btn-sm" onClick={() => setZoomPct((z) => Math.max(45, z - 10))} aria-label="Zoom out"><ZoomOut size={14} /></button>
                <span className="mono" style={{ fontSize: '0.8rem', minWidth: 40, textAlign: 'center' }}>{zoomPct}%</span>
                <button type="button" className="btn btn-icon btn-sm" onClick={() => setZoomPct((z) => Math.min(130, z + 10))} aria-label="Zoom in"><ZoomIn size={14} /></button>
              </div>
              <span className="ribbon-group-label">Zoom</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-sm" onClick={() => setRibbonAtBottom((b) => !b)}>
                  <ArrowDownToLine size={13} /> {ribbonAtBottom ? 'Ribbon Top' : 'Ribbon Bottom'}
                </button>
              </div>
              <span className="ribbon-group-label">Layout</span>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1>{tr(lang, 'landReport')} Editor</h1>
          <p>Edit directly on the A4 sheet below. Insert plots from Map Cart or Batwara CAD, sign, and export PDF/PNG.</p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() =>
            update({
              id: makeId('rpt'),
              title: 'New Land Report',
              mouza: '',
              khataNo: '',
              plotNo: '',
              areaSummary: '',
              north: '',
              south: '',
              east: '',
              west: '',
              notes: '',
              entries: [{ id: makeId('row'), khata: '', khesra: '', rakba: '', color: '#145c43', owner: '' }],
              maps: [],
              signatures: {},
            })
          }
        >
          <FilePlus2 size={14} aria-hidden="true" /> New Blank Report
        </button>
      </div>

      {!ribbonAtBottom && ribbonNode}

      <div className="report-stage">
        <div
          ref={paperRef}
          className={`a4-paper ${report.orientation} ${report.pageStyle}`}
          style={{
            fontFamily: fontStyle,
            fontSize: `${report.fontSizePt}px`,
            transform: `scale(${zoomPct / 100})`,
          }}
        >
          <div className="a4-title-block">
            <input
              aria-label="Report title"
              value={report.title}
              onChange={(e) => update({ title: e.target.value })}
              style={{
                border: 0,
                background: 'transparent',
                textAlign: 'center',
                fontWeight: 800,
                fontSize: '1.45em',
                width: '100%',
                color: '#103c2c',
              }}
            />
            <div style={{ fontSize: '0.78em', color: '#4d6359' }}>ZameenCAD Draft Survey Sheet</div>
          </div>

          <div className="a4-meta-grid">
            <div className="a4-kv">
              <strong>{tr(lang, 'mouza')}:</strong>
              <input value={report.mouza} placeholder="Village / Mouza" onChange={(e) => update({ mouza: e.target.value })} />
              <strong>{tr(lang, 'khataNo')}:</strong>
              <input value={report.khataNo} placeholder="e.g. 142" onChange={(e) => update({ khataNo: e.target.value })} />
              <strong>{tr(lang, 'plotNo')}:</strong>
              <input value={report.plotNo} placeholder="e.g. 3118" onChange={(e) => update({ plotNo: e.target.value })} />
              <strong>{tr(lang, 'thanaAnchal')}:</strong>
              <input value={report.thanaAnchal} placeholder="Anchal / Circle" onChange={(e) => update({ thanaAnchal: e.target.value })} />
              <strong>{tr(lang, 'district')}:</strong>
              <input value={report.district} placeholder="District" onChange={(e) => update({ district: e.target.value })} />
            </div>

            <div className="a4-kv">
              <strong>{tr(lang, 'north')}:</strong>
              <input value={report.north} placeholder="Boundary North" onChange={(e) => update({ north: e.target.value })} />
              <strong>{tr(lang, 'south')}:</strong>
              <input value={report.south} placeholder="Boundary South" onChange={(e) => update({ south: e.target.value })} />
              <strong>{tr(lang, 'east')}:</strong>
              <input value={report.east} placeholder="Boundary East" onChange={(e) => update({ east: e.target.value })} />
              <strong>{tr(lang, 'west')}:</strong>
              <input value={report.west} placeholder="Boundary West" onChange={(e) => update({ west: e.target.value })} />
              <strong>Date:</strong>
              <input value={report.reportDate} onChange={(e) => update({ reportDate: e.target.value })} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <CompassRose size={78} />
            </div>
          </div>

          <table className="a4-table">
            <thead>
              <tr>
                <th>{tr(lang, 'khataNo')}</th>
                <th>{tr(lang, 'plotNo')}</th>
                <th>{tr(lang, 'rakba')}</th>
                <th>Owner / Share</th>
                <th style={{ width: 68 }}>{tr(lang, 'symbol')}</th>
                <th className="no-print" style={{ width: 42 }} />
              </tr>
            </thead>
            <tbody>
              {report.entries.map((row) => (
                <tr key={row.id}>
                  <td><input value={row.khata} onChange={(e) => update({ entries: report.entries.map((r) => (r.id === row.id ? { ...r, khata: e.target.value } : r)) })} style={{ width: '100%', border: 0, background: 'transparent' }} /></td>
                  <td><input value={row.khesra} onChange={(e) => update({ entries: report.entries.map((r) => (r.id === row.id ? { ...r, khesra: e.target.value } : r)) })} style={{ width: '100%', border: 0, background: 'transparent' }} /></td>
                  <td><input value={row.rakba} onChange={(e) => update({ entries: report.entries.map((r) => (r.id === row.id ? { ...r, rakba: e.target.value } : r)) })} style={{ width: '100%', border: 0, background: 'transparent' }} /></td>
                  <td><input value={row.owner} onChange={(e) => update({ entries: report.entries.map((r) => (r.id === row.id ? { ...r, owner: e.target.value } : r)) })} style={{ width: '100%', border: 0, background: 'transparent' }} /></td>
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="color"
                      aria-label="Legend symbol color"
                      value={row.color}
                      onChange={(e) => update({ entries: report.entries.map((r) => (r.id === row.id ? { ...r, color: e.target.value } : r)) })}
                      style={{ width: 38, height: 18, border: 0, padding: 0, background: 'transparent', cursor: 'pointer' }}
                    />
                  </td>
                  <td className="no-print" style={{ textAlign: 'center' }}>
                    {report.entries.length > 1 && (
                      <button
                        type="button"
                        aria-label="Delete row"
                        onClick={() => update({ entries: report.entries.filter((r) => r.id !== row.id) })}
                        style={{ border: 0, background: 'transparent', color: 'var(--danger)', padding: 2 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {report.maps.length > 0 && (
            <div className="a4-maps-grid">
              {report.maps.map((m) => (
                <div key={m.id} className="a4-map-box">
                  <div className="row-between" style={{ marginBottom: 4 }}>
                    <span style={{ fontSize: '0.78em', fontWeight: 700, color: '#163b2d' }}>{m.title}</span>
                    <button
                      type="button"
                      className="no-print"
                      aria-label={`Remove ${m.title}`}
                      onClick={() => update({ maps: report.maps.filter((x) => x.id !== m.id) })}
                      style={{ border: 0, background: 'transparent', color: 'var(--danger)', padding: 2 }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <img
                    src={m.dataUrl || (m.svgMarkup ? svgToDataUrl(m.svgMarkup) : '')}
                    alt={m.title}
                    style={{ width: '100%', maxHeight: 240, objectFit: 'contain', display: 'block', borderRadius: 2 }}
                  />
                </div>
              ))}
            </div>
          )}

          <div>
            <strong style={{ fontSize: '0.82em', display: 'block', marginBottom: 3 }}>Remarks / Measurement Notes</strong>
            <textarea
              value={report.notes}
              placeholder="Optional site remarks, laggi used, diagonal check, or partition notes…"
              onChange={(e) => update({ notes: e.target.value })}
              style={{
                width: '100%',
                border: '1px dashed #c2d1ca',
                borderRadius: 4,
                padding: 6,
                minHeight: 54,
                resize: 'vertical',
                background: 'transparent',
                font: 'inherit',
                fontSize: '0.85em',
              }}
            />
          </div>

          <div className="a4-sign-row">
            <div className="a4-sign-box">
              <button
                type="button"
                className="a4-sign-line"
                style={{ border: 0, borderBottom: '1px solid #243830', background: 'transparent', width: '100%' }}
                onClick={() => setSignRole('seller')}
                title="Click to draw signature"
              >
                {report.signatures.seller ? (
                  <img src={report.signatures.seller} alt="Seller signature" />
                ) : (
                  <span className="no-print" style={{ fontSize: '0.75em', color: '#789085' }}>Click to sign</span>
                )}
              </button>
              <strong>{tr(lang, 'sellerSign')}</strong>
              <input value={report.sellerName} placeholder="Name" onChange={(e) => update({ sellerName: e.target.value })} style={{ border: 0, fontSize: '0.9em', background: 'transparent' }} />
            </div>

            <div className="a4-sign-box">
              <button
                type="button"
                className="a4-sign-line"
                style={{ border: 0, borderBottom: '1px solid #243830', background: 'transparent', width: '100%' }}
                onClick={() => setSignRole('buyer')}
                title="Click to draw signature"
              >
                {report.signatures.buyer ? (
                  <img src={report.signatures.buyer} alt="Buyer signature" />
                ) : (
                  <span className="no-print" style={{ fontSize: '0.75em', color: '#789085' }}>Click to sign</span>
                )}
              </button>
              <strong>{tr(lang, 'buyerSign')}</strong>
              <input value={report.buyerName} placeholder="Name" onChange={(e) => update({ buyerName: e.target.value })} style={{ border: 0, fontSize: '0.9em', background: 'transparent' }} />
            </div>

            <div className="a4-sign-box">
              <button
                type="button"
                className="a4-sign-line"
                style={{ border: 0, borderBottom: '1px solid #243830', background: 'transparent', width: '100%' }}
                onClick={() => setSignRole('surveyor')}
                title="Click to draw signature"
              >
                {report.signatures.surveyor ? (
                  <img src={report.signatures.surveyor} alt="Surveyor signature" />
                ) : (
                  <span className="no-print" style={{ fontSize: '0.75em', color: '#789085' }}>Click to sign</span>
                )}
              </button>
              <strong>{tr(lang, 'surveyorSign')}</strong>
              <input value={report.surveyorName} placeholder="Amin / Surveyor Name" onChange={(e) => update({ surveyorName: e.target.value })} style={{ border: 0, fontSize: '0.9em', background: 'transparent' }} />
              <input value={report.surveyorMobile} placeholder="Mobile No" onChange={(e) => update({ surveyorMobile: e.target.value })} style={{ border: 0, fontSize: '0.86em', background: 'transparent' }} />
            </div>
          </div>

          <div className="a4-disclaimer">{tr(lang, 'estimateBanner')}</div>
        </div>
      </div>

      {ribbonAtBottom && <div style={{ marginTop: 14 }}>{ribbonNode}</div>}

      <SignaturePadDialog
        open={signRole !== null}
        roleLabel={signRole === 'seller' ? 'Seller Signature' : signRole === 'buyer' ? 'Buyer Signature' : 'Surveyor / Amin Signature'}
        onClose={() => setSignRole(null)}
        onSave={(dataUrl) => {
          if (!signRole) return;
          update({ signatures: { ...report.signatures, [signRole]: dataUrl } });
          notify('Signature applied to Land Report.');
        }}
      />
    </div>
  );
}
