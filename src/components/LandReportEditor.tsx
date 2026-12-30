import { useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  ArrowDownToLine,
  Copy,
  Download,
  FilePlus2,
  ImagePlus,
  PenTool,
  Plus,
  Printer,
  Redo2,
  Save,
  Share2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { formatSplitBreakdown } from '../data/units';
import type {
  Point2D,
  ReportDocument,
  ReportEmbeddedMap,
  ReportPlotEntry,
  SavedMapPlot,
  UnitPreferences,
} from '../types';
import { normalizeSvgVertices } from '../utils/geometry';
import { compressImageFile } from '../utils/image';
import { shareOrDownloadFile } from '../utils/share';
import { escapeXml, makeId } from '../utils/storage';
import { CompassRose } from './BrandMark';
import { SignaturePadDialog } from './SignaturePadDialog';

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildVectorSvgMarkup(
  points: Point2D[],
  label: string,
  strokeMm: number,
  fillColor: string,
  opacity: number
): string {
  const safePts =
    points.length >= 3
      ? points
      : [
          { x: 0, y: 0 },
          { x: 80, y: 0 },
          { x: 80, y: 50 },
          { x: 0, y: 50 },
        ];
  const W = 420;
  const H = 260;
  const { transform } = normalizeSvgVertices(safePts, W, H, 28);
  const poly = safePts
    .map((p) => {
      const q = transform(p);
      return `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
    })
    .join(' ');
  const sw = Math.max(0.8, strokeMm * 4);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="background:#f8fbf9">
<polygon points="${poly}" fill="${escapeXml(fillColor)}" fill-opacity="${opacity}" stroke="${escapeXml(fillColor)}" stroke-width="${sw}" stroke-linejoin="round" />
<text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-size="11" font-weight="700" fill="#163b2d">${escapeXml(label)}</text>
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
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null);

  const [defaultStrokeMm, setDefaultStrokeMm] = useState(0.5);
  const [defaultFillColor, setDefaultFillColor] = useState('#145c43');
  const [defaultFillOpacity, setDefaultFillOpacity] = useState(0.22);

  const selectedMap = report.maps.find((m) => m.id === selectedMapId) ?? null;

  const update = (patch: Partial<ReportDocument>) => {
    setUndoStack((s) => [...s.slice(-24), report]);
    setRedoStack([]);
    onChangeReport({ ...report, ...patch, updatedAt: new Date().toISOString() });
  };

  const updateSelectedMap = (patch: Partial<Pick<ReportEmbeddedMap, 'strokeWidthMm' | 'fillColor' | 'fillOpacity' | 'widthPct'>>) => {
    if (!selectedMap) {
      if (patch.strokeWidthMm !== undefined) setDefaultStrokeMm(patch.strokeWidthMm);
      if (patch.fillColor !== undefined) setDefaultFillColor(patch.fillColor);
      if (patch.fillOpacity !== undefined) setDefaultFillOpacity(patch.fillOpacity);
      return;
    }

    const updatedMaps = report.maps.map((m) => {
      if (m.id !== selectedMap.id) return m;
      const next: ReportEmbeddedMap = { ...m, ...patch };
      if (next.vectorSource && next.vectorSource.kind === 'plot') {
        next.svgMarkup = buildVectorSvgMarkup(
          next.vectorSource.points,
          next.vectorSource.label,
          next.strokeWidthMm,
          next.fillColor,
          next.fillOpacity
        );
      }
      return next;
    });
    update({ maps: updatedMaps });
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
    const pts =
      plot.localPoints && plot.localPoints.length >= 3
        ? plot.localPoints
        : [
            { x: 0, y: 0 },
            { x: 80, y: 0 },
            { x: 80, y: 50 },
            { x: 0, y: 50 },
          ];
    const label = plot.khesraNo ? `Plot ${plot.khesraNo}` : plot.name;
    const fillColor = plot.color || defaultFillColor;
    const newMap: ReportEmbeddedMap = {
      id: makeId('rmap'),
      title: plot.name,
      svgMarkup: buildVectorSvgMarkup(pts, label, defaultStrokeMm, fillColor, defaultFillOpacity),
      vectorSource: {
        kind: 'plot',
        points: pts.map((p) => ({ ...p })),
        label,
      },
      strokeWidthMm: defaultStrokeMm,
      labelScale: 1,
      fillColor,
      fillOpacity: defaultFillOpacity,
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
        color: fillColor,
        owner: '',
      });
    }
    update({ maps: [...report.maps, newMap], entries: nextEntries });
    setSelectedMapId(newMap.id);
    notify(`${plot.name}`);
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1600, 0.82, 'jpeg');
      const id = makeId('rmap');
      update({
        maps: [
          ...report.maps,
          {
            id,
            title: file.name,
            dataUrl: compressed.dataUrl,
            strokeWidthMm: defaultStrokeMm,
            labelScale: 1,
            fillColor: defaultFillColor,
            fillOpacity: defaultFillOpacity,
            hatchAngle: 45,
            widthPct: 100,
          },
        ],
      });
      setSelectedMapId(id);
      notify(tr(lang, 'repImageAttached'));
    } catch {
      notify(tr(lang, 'repImageErr'));
    }
  };

  const buildPdfBlob = async (): Promise<{ blob: Blob; filename: string } | null> => {
    const node = paperRef.current;
    if (!node) return null;
    const prevTransform = node.style.transform;
    try {
      node.style.transform = 'none';
      const canvas = await html2canvas(node, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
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
      const filename = `${report.title.replaceAll(/\s+/g, '_') || 'land_report'}.pdf`;
      return { blob: pdf.output('blob'), filename };
    } finally {
      node.style.transform = prevTransform;
    }
  };

  const exportPdf = async () => {
    setExporting(true);
    try {
      const built = await buildPdfBlob();
      if (!built) return;
      const url = URL.createObjectURL(built.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = built.filename;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify(tr(lang, 'repPdfOk'));
    } catch {
      notify(tr(lang, 'repPdfErr'));
    } finally {
      setExporting(false);
    }
  };

  const sharePdf = async () => {
    setExporting(true);
    try {
      const built = await buildPdfBlob();
      if (!built) return;
      const outcome = await shareOrDownloadFile(built.blob, built.filename, report.title || tr(lang, 'landReport'));
      if (outcome === 'shared') notify(tr(lang, 'sharedOk'));
      else if (outcome === 'downloaded') notify(tr(lang, 'downloadedOk'));
    } catch {
      notify(tr(lang, 'repPdfErr'));
    } finally {
      setExporting(false);
    }
  };

  const exportPng = async () => {
    const node = paperRef.current;
    if (!node) return;
    const prevTransform = node.style.transform;
    setExporting(true);
    try {
      node.style.transform = 'none';
      const canvas = await html2canvas(node, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${report.title.replaceAll(/\s+/g, '_') || 'land_report'}.png`;
      a.click();
      notify(tr(lang, 'repPngOk'));
    } catch {
      notify(tr(lang, 'repPngErr'));
    } finally {
      node.style.transform = prevTransform;
      setExporting(false);
    }
  };

  const fontStyle =
    report.fontFamily === 'devanagari'
      ? 'var(--font-devanagari)'
      : report.fontFamily === 'mono'
        ? 'var(--font-mono)'
        : 'var(--font-sans)';

  const activeStrokeMm = selectedMap ? selectedMap.strokeWidthMm : defaultStrokeMm;
  const activeFillColor = selectedMap ? selectedMap.fillColor : defaultFillColor;
  const activeFillOpacity = selectedMap ? selectedMap.fillOpacity : defaultFillOpacity;
  const activeWidthPct = selectedMap ? selectedMap.widthPct : 100;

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
              {t === 'home'
                ? tr(lang, 'repTabHome')
                : t === 'insert'
                  ? tr(lang, 'repTabInsert')
                  : t === 'map'
                    ? tr(lang, 'repTabMap')
                    : tr(lang, 'repTabPage')}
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
              notify(tr(lang, 'repSavedOk'));
            }}
          >
            <Save size={13} aria-hidden="true" /> {tr(lang, 'save')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)', minBlockSize: 28, padding: '2px 8px' }}
            onClick={() => {
              const copy: ReportDocument = {
                ...report,
                id: makeId('rpt'),
                title: `${report.title} (Copy)`,
                updatedAt: new Date().toISOString(),
                entries: report.entries.map((en) => ({ ...en, id: makeId('row') })),
                maps: report.maps.map((mp) => ({ ...mp, id: makeId('rmap') })),
              };
              onChangeReport(copy);
              onSaveReport(copy);
              notify(tr(lang, 'repDuplicatedMsg'));
            }}
            title={tr(lang, 'repDuplicate')}
          >
            <Copy size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-terra"
            style={{ minBlockSize: 28, padding: '2px 10px' }}
            disabled={exporting}
            onClick={exportPdf}
          >
            <Download size={13} aria-hidden="true" /> {exporting ? tr(lang, 'exporting') : tr(lang, 'pdf')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={exporting}
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)', minBlockSize: 28, padding: '2px 8px' }}
            onClick={exportPng}
          >
            {tr(lang, 'png')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={exporting}
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)', minBlockSize: 28, padding: '2px 8px' }}
            onClick={sharePdf}
          >
            <Share2 size={13} aria-hidden="true" /> {tr(lang, 'share')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)', minBlockSize: 28, padding: '2px 8px' }}
            onClick={() => window.print()}
            aria-label={tr(lang, 'print')}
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
                <button type="button" className="btn btn-icon btn-sm" onClick={handleUndo} disabled={undoStack.length === 0} title={tr(lang, 'undo')} aria-label={tr(lang, 'undo')}><Undo2 size={14} /></button>
                <button type="button" className="btn btn-icon btn-sm" onClick={handleRedo} disabled={redoStack.length === 0} title={tr(lang, 'redo')} aria-label={tr(lang, 'redo')}><Redo2 size={14} /></button>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repHistory')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <select aria-label={tr(lang, 'repFont')} className="select" style={{ width: 'auto', minBlockSize: 32, padding: '3px 8px', fontSize: '0.82rem' }} value={report.fontFamily} onChange={(e) => update({ fontFamily: e.target.value as ReportDocument['fontFamily'] })}>
                  <option value="sans">Sans (EN + हिन्दी)</option>
                  <option value="devanagari">Devanagari</option>
                  <option value="mono">Monospace</option>
                </select>
                <select aria-label="Font size" className="select" style={{ width: 'auto', minBlockSize: 32, padding: '3px 8px', fontSize: '0.82rem' }} value={report.fontSizePt} onChange={(e) => update({ fontSizePt: Number(e.target.value) })}>
                  {[11, 12, 13, 14, 15, 16].map((sz) => <option key={sz} value={sz}>{sz} pt</option>)}
                </select>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repFont')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-sm" onClick={addEntry}><Plus size={13} /> {tr(lang, 'repAddRow')}</button>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repTable')}</span>
            </div>
          </>
        )}

        {ribbonTab === 'insert' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <select
                  aria-label={tr(lang, 'repInsertFromCart')}
                  className="select"
                  style={{ width: 'auto', minBlockSize: 32, padding: '3px 8px', fontSize: '0.82rem' }}
                  defaultValue=""
                  onChange={(e) => {
                    const p = savedPlots.find((x) => x.id === e.target.value);
                    if (p) insertSavedPlot(p);
                    e.target.value = '';
                  }}
                >
                  <option value="">{tr(lang, 'repInsertFromCart')}</option>
                  {savedPlots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repSavedMaps')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-sm" onClick={() => fileInputRef.current?.click()}>
                  <ImagePlus size={14} /> {tr(lang, 'repUploadScan')}
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleUploadImage} />
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repImage')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-sm" onClick={() => setSignRole('seller')}><PenTool size={13} /> {tr(lang, 'repSellerBtn')}</button>
                <button type="button" className="btn btn-sm" onClick={() => setSignRole('buyer')}><PenTool size={13} /> {tr(lang, 'repBuyerBtn')}</button>
                <button type="button" className="btn btn-sm" onClick={() => setSignRole('surveyor')}><PenTool size={13} /> {tr(lang, 'repAminBtn')}</button>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repSignatures')}</span>
            </div>
          </>
        )}

        {ribbonTab === 'map' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <span className="badge">{selectedMap ? `${tr(lang, 'repEditingMap')}: ${selectedMap.title.slice(0, 20)}` : tr(lang, 'repDefaultMaps')}</span>
                {selectedMap && (
                  <button type="button" className="btn btn-sm" onClick={() => setSelectedMapId(null)}>
                    {tr(lang, 'clear')}
                  </button>
                )}
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repTarget')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <label className="row" style={{ fontSize: '0.8rem', gap: 5 }}>
                  {tr(lang, 'repBoundary')}:
                  <input
                    type="range"
                    min="0.2"
                    max="1.6"
                    step="0.05"
                    value={activeStrokeMm}
                    onChange={(e) => updateSelectedMap({ strokeWidthMm: Number(e.target.value) })}
                    style={{ width: 90, accentColor: 'var(--brand-primary)' }}
                  />
                  <span className="mono">{activeStrokeMm.toFixed(2)} mm</span>
                </label>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repStroke')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <input
                  type="color"
                  aria-label={tr(lang, 'repFillTint')}
                  value={activeFillColor}
                  onChange={(e) => updateSelectedMap({ fillColor: e.target.value })}
                  style={{ width: 32, height: 30, border: 0, padding: 0, background: 'transparent' }}
                />
                <label className="row" style={{ fontSize: '0.8rem', gap: 5 }}>
                  {tr(lang, 'repOpacity')}:
                  <input
                    type="range"
                    min="0.08"
                    max="0.7"
                    step="0.02"
                    value={activeFillOpacity}
                    onChange={(e) => updateSelectedMap({ fillOpacity: Number(e.target.value) })}
                    style={{ width: 80, accentColor: 'var(--brand-primary)' }}
                  />
                </label>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repFillTint')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <label className="row" style={{ fontSize: '0.8rem', gap: 5 }}>
                  {tr(lang, 'repWidth')}:
                  <input
                    type="range"
                    min="40"
                    max="100"
                    step="5"
                    disabled={!selectedMap}
                    value={activeWidthPct}
                    onChange={(e) => updateSelectedMap({ widthPct: Number(e.target.value) })}
                    style={{ width: 80, accentColor: 'var(--brand-primary)' }}
                  />
                  <span className="mono">{activeWidthPct}%</span>
                </label>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repSize')}</span>
            </div>
          </>
        )}

        {ribbonTab === 'page' && (
          <>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <div className="segmented">
                  <button type="button" className="seg-btn" style={{ padding: '4px 10px', fontSize: '0.8rem' }} aria-pressed={report.orientation === 'portrait'} onClick={() => update({ orientation: 'portrait' })}>{tr(lang, 'repPortrait')}</button>
                  <button type="button" className="seg-btn" style={{ padding: '4px 10px', fontSize: '0.8rem' }} aria-pressed={report.orientation === 'landscape'} onClick={() => update({ orientation: 'landscape' })}>{tr(lang, 'repLandscape')}</button>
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
              <span className="ribbon-group-label">{tr(lang, 'repPageStyle')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-icon btn-sm" onClick={() => setZoomPct((z) => Math.max(45, z - 10))} aria-label="Zoom out"><ZoomOut size={14} /></button>
                <span className="mono" style={{ fontSize: '0.8rem', minWidth: 40, textAlign: 'center' }}>{zoomPct}%</span>
                <button type="button" className="btn btn-icon btn-sm" onClick={() => setZoomPct((z) => Math.min(130, z + 10))} aria-label="Zoom in"><ZoomIn size={14} /></button>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repZoom')}</span>
            </div>
            <div className="ribbon-group">
              <div className="ribbon-group-controls">
                <button type="button" className="btn btn-sm" onClick={() => setRibbonAtBottom((b) => !b)}>
                  <ArrowDownToLine size={13} /> {ribbonAtBottom ? tr(lang, 'repRibbonTop') : tr(lang, 'repRibbonBottom')}
                </button>
              </div>
              <span className="ribbon-group-label">{tr(lang, 'repLayout')}</span>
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
          <h1>{tr(lang, 'repEditorTitle')}</h1>
          <p>{tr(lang, 'repEditorDesc')}</p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setSelectedMapId(null);
            update({
              id: makeId('rpt'),
              title: lang === 'hi' ? 'नई बिहार भूमि रिपोर्ट' : 'New Bihar Land Report',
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
            });
          }}
        >
          <FilePlus2 size={14} aria-hidden="true" /> {tr(lang, 'repNewBlank')}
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
            <div style={{ fontSize: '0.78em', color: '#4d6359' }}>{tr(lang, 'repDraftSheet')}</div>
          </div>

          <div className="a4-meta-grid">
            <div className="a4-kv">
              <strong>{tr(lang, 'mouza')}:</strong>
              <input value={report.mouza} placeholder={tr(lang, 'mouza')} onChange={(e) => update({ mouza: e.target.value })} />
              <strong>{tr(lang, 'khataNo')}:</strong>
              <input value={report.khataNo} placeholder="142" onChange={(e) => update({ khataNo: e.target.value })} />
              <strong>{tr(lang, 'plotNo')}:</strong>
              <input value={report.plotNo} placeholder="3118" onChange={(e) => update({ plotNo: e.target.value })} />
              <strong>{tr(lang, 'thanaAnchal')}:</strong>
              <input value={report.thanaAnchal} placeholder={tr(lang, 'thanaAnchal')} onChange={(e) => update({ thanaAnchal: e.target.value })} />
              <strong>{tr(lang, 'district')}:</strong>
              <input value={report.district} placeholder={tr(lang, 'district')} onChange={(e) => update({ district: e.target.value })} />
            </div>

            <div className="a4-kv">
              <strong>{tr(lang, 'north')}:</strong>
              <input value={report.north} placeholder={tr(lang, 'north')} onChange={(e) => update({ north: e.target.value })} />
              <strong>{tr(lang, 'south')}:</strong>
              <input value={report.south} placeholder={tr(lang, 'south')} onChange={(e) => update({ south: e.target.value })} />
              <strong>{tr(lang, 'east')}:</strong>
              <input value={report.east} placeholder={tr(lang, 'east')} onChange={(e) => update({ east: e.target.value })} />
              <strong>{tr(lang, 'west')}:</strong>
              <input value={report.west} placeholder={tr(lang, 'west')} onChange={(e) => update({ west: e.target.value })} />
              <strong>{tr(lang, 'date')}:</strong>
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
                <th>{tr(lang, 'ownerShare')}</th>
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
                        aria-label={tr(lang, 'delete')}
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
              {report.maps.map((m) => {
                const isSelected = m.id === selectedMapId;
                return (
                  <div
                    key={m.id}
                    role="button"
                    tabIndex={0}
                    className="a4-map-box"
                    onClick={() => {
                      setSelectedMapId(m.id);
                      setRibbonTab('map');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedMapId(m.id);
                        setRibbonTab('map');
                      }
                    }}
                    style={{
                      width: `${m.widthPct ?? 100}%`,
                      marginInline: 'auto',
                      borderColor: isSelected ? '#d96b27' : m.fillColor || '#2b4a3e',
                      borderWidth: isSelected ? 2 : 1,
                      cursor: 'pointer',
                    }}
                  >
                    <div className="row-between" style={{ marginBottom: 4 }}>
                      <span style={{ fontSize: '0.78em', fontWeight: 700, color: '#163b2d' }}>{m.title}</span>
                      <button
                        type="button"
                        className="no-print"
                        aria-label={`${tr(lang, 'remove')} ${m.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (selectedMapId === m.id) setSelectedMapId(null);
                          update({ maps: report.maps.filter((x) => x.id !== m.id) });
                        }}
                        style={{ border: 0, background: 'transparent', color: 'var(--danger)', padding: 2 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <img
                      src={m.dataUrl || (m.svgMarkup ? svgToDataUrl(m.svgMarkup) : '')}
                      alt={m.title}
                      style={{
                        width: '100%',
                        maxHeight: 240,
                        objectFit: 'contain',
                        display: 'block',
                        borderRadius: 2,
                        opacity: m.vectorSource?.kind === 'plot' ? 1 : Math.min(1, m.fillOpacity + 0.55),
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <strong style={{ fontSize: '0.82em', display: 'block', marginBottom: 3 }}>{tr(lang, 'repRemarks')}</strong>
            <textarea
              value={report.notes}
              placeholder={tr(lang, 'repRemarksPh')}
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
              >
                {report.signatures.seller ? (
                  <img src={report.signatures.seller} alt={tr(lang, 'sellerSign')} />
                ) : (
                  <span className="no-print" style={{ fontSize: '0.75em', color: '#789085' }}>{tr(lang, 'repClickToSign')}</span>
                )}
              </button>
              <strong>{tr(lang, 'sellerSign')}</strong>
              <input value={report.sellerName} placeholder={tr(lang, 'name')} onChange={(e) => update({ sellerName: e.target.value })} style={{ border: 0, fontSize: '0.9em', background: 'transparent' }} />
            </div>

            <div className="a4-sign-box">
              <button
                type="button"
                className="a4-sign-line"
                style={{ border: 0, borderBottom: '1px solid #243830', background: 'transparent', width: '100%' }}
                onClick={() => setSignRole('buyer')}
              >
                {report.signatures.buyer ? (
                  <img src={report.signatures.buyer} alt={tr(lang, 'buyerSign')} />
                ) : (
                  <span className="no-print" style={{ fontSize: '0.75em', color: '#789085' }}>{tr(lang, 'repClickToSign')}</span>
                )}
              </button>
              <strong>{tr(lang, 'buyerSign')}</strong>
              <input value={report.buyerName} placeholder={tr(lang, 'name')} onChange={(e) => update({ buyerName: e.target.value })} style={{ border: 0, fontSize: '0.9em', background: 'transparent' }} />
            </div>

            <div className="a4-sign-box">
              <button
                type="button"
                className="a4-sign-line"
                style={{ border: 0, borderBottom: '1px solid #243830', background: 'transparent', width: '100%' }}
                onClick={() => setSignRole('surveyor')}
              >
                {report.signatures.surveyor ? (
                  <img src={report.signatures.surveyor} alt={tr(lang, 'surveyorSign')} />
                ) : (
                  <span className="no-print" style={{ fontSize: '0.75em', color: '#789085' }}>{tr(lang, 'repClickToSign')}</span>
                )}
              </button>
              <strong>{tr(lang, 'surveyorSign')}</strong>
              <input value={report.surveyorName} placeholder={tr(lang, 'repSurveyorNamePh')} onChange={(e) => update({ surveyorName: e.target.value })} style={{ border: 0, fontSize: '0.9em', background: 'transparent' }} />
              <input value={report.surveyorMobile} placeholder={tr(lang, 'repMobilePh')} onChange={(e) => update({ surveyorMobile: e.target.value })} style={{ border: 0, fontSize: '0.86em', background: 'transparent' }} />
            </div>
          </div>

          <div className="a4-disclaimer">{tr(lang, 'estimateBanner')}</div>
        </div>
      </div>

      {ribbonAtBottom && <div style={{ marginTop: 14 }}>{ribbonNode}</div>}

      <SignaturePadDialog
        open={signRole !== null}
        lang={lang}
        roleLabel={
          signRole === 'seller'
            ? tr(lang, 'sellerSign')
            : signRole === 'buyer'
              ? tr(lang, 'buyerSign')
              : tr(lang, 'surveyorSign')
        }
        onClose={() => setSignRole(null)}
        onSave={(dataUrl) => {
          if (!signRole) return;
          update({ signatures: { ...report.signatures, [signRole]: dataUrl } });
          notify(tr(lang, 'repSignApplied'));
        }}
      />
    </div>
  );
}
