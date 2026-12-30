import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Maximize2,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Share2,
  Square,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { lengthUnitShort, localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { formatNumber, formatSplitBreakdown, getActiveStandardBadge } from '../data/units';
import type {
  BatwaraShareInput,
  Point2D,
  ReportEmbeddedMap,
  SavedBatwaraProject,
  SavedMapPlot,
  UnitPreferences,
} from '../types';
import { validateBatwaraPartition } from '../utils/batwaraValidation';
import { exportPolygonsToDxf, parseDxfPolygons } from '../utils/dxf';
import { exportLocalPolygonToGeoJson } from '../utils/geojson';
import {
  isPolygonConvex,
  isPolygonSelfIntersecting,
  normalizeSvgVertices,
  polygonArea2D,
  polygonCentroid2D,
  splitPolygonByShares,
} from '../utils/geometry';
import { downloadBlobFile, shareOrDownloadFile } from '../utils/share';
import { downloadTextFile, escapeXml, makeId } from '../utils/storage';

const SHARE_COLORS = ['#145c43', '#d96b27', '#2563eb', '#0d9488', '#b45309', '#6b7280', '#be185d', '#4f46e5'];

const PRESET_PLOTS: Array<{ id: string; label: string; pts: Point2D[] }> = [
  {
    id: 'rect',
    label: 'Patna 2 Kattha Rect (82.5 × 33 ft)',
    pts: [
      { x: 0, y: 0 },
      { x: 82.5, y: 0 },
      { x: 82.5, y: 33 },
      { x: 0, y: 33 },
    ],
  },
  {
    id: 'skew',
    label: 'Skewed Roadside Field',
    pts: [
      { x: 0, y: 14 },
      { x: 148, y: 0 },
      { x: 162, y: 92 },
      { x: 10, y: 102 },
    ],
  },
  {
    id: 'pentagon',
    label: '5-Corner Village Plot',
    pts: [
      { x: 18, y: 0 },
      { x: 120, y: 6 },
      { x: 146, y: 58 },
      { x: 96, y: 108 },
      { x: 0, y: 80 },
    ],
  },
];

interface DragSnapshot {
  minX: number;
  minY: number;
  offX: number;
  offY: number;
  scale: number;
}

interface Props {
  lang: Lang;
  prefs: UnitPreferences;
  savedPlots: SavedMapPlot[];
  incomingPlot: SavedMapPlot | null;
  incomingProject: SavedBatwaraProject | null;
  onClearIncoming: () => void;
  onSaveProject: (proj: SavedBatwaraProject) => void;
  onAddMapToReport: (mapItem: ReportEmbeddedMap) => void;
  onLogHistory: (title: string, summary: string, result: string, areaSqFt?: number) => void;
  notify: (msg: string) => void;
}

export function BatwaraCAD({
  lang,
  prefs,
  savedPlots,
  incomingPlot,
  incomingProject,
  onClearIncoming,
  onSaveProject,
  onAddMapToReport,
  onLogHistory,
  notify,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dxfInputRef = useRef<HTMLInputElement>(null);
  const dragSnapRef = useRef<DragSnapshot | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const [projectName, setProjectName] = useState('Family Plot Batwara');
  const [polygon, setPolygon] = useState<Point2D[]>(PRESET_PLOTS[1].pts);
  const [undoStack, setUndoStack] = useState<Point2D[][]>([]);
  const [redoStack, setRedoStack] = useState<Point2D[][]>([]);
  const [angleDeg, setAngleDeg] = useState<number>(0);
  const [mode, setMode] = useState<'equal' | 'ratio' | 'percent'>('equal');
  const [roadWidthFt, setRoadWidthFt] = useState<number>(0);
  const [snapFt, setSnapFt] = useState<number>(1);
  const [snapVertex, setSnapVertex] = useState<boolean>(true);
  const [cadZoom, setCadZoom] = useState<number>(1);
  const [cadPan, setCadPan] = useState<Point2D>({ x: 0, y: 0 });
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [activeSnapshot, setActiveSnapshot] = useState<DragSnapshot | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shares, setShares] = useState<BatwaraShareInput[]>([
    { id: makeId('sh'), label: 'Share A', value: 1, color: SHARE_COLORS[0] },
    { id: makeId('sh'), label: 'Share B', value: 1, color: SHARE_COLORS[1] },
    { id: makeId('sh'), label: 'Share C', value: 1, color: SHARE_COLORS[2] },
  ]);

  const commitPolygon = (next: Point2D[]) => {
    setUndoStack((u) => [...u.slice(-24), polygon.map((p) => ({ ...p }))]);
    setRedoStack([]);
    setPolygon(next);
  };

  const handleUndoPoly = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, polygon.map((p) => ({ ...p }))]);
    setUndoStack((u) => u.slice(0, -1));
    setPolygon(prev);
  };

  const handleRedoPoly = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, polygon.map((p) => ({ ...p }))]);
    setRedoStack((r) => r.slice(0, -1));
    setPolygon(next);
  };

  const resetCadView = () => {
    setCadZoom(1);
    setCadPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (incomingProject && incomingProject.polygon.length >= 3) {
      setProjectName(incomingProject.name);
      setPolygon(incomingProject.polygon.map((p) => ({ ...p })));
      setAngleDeg(incomingProject.angleDeg);
      setMode(incomingProject.mode);
      setRoadWidthFt(incomingProject.roadWidthFt);
      if (incomingProject.shares.length >= 2) {
        setShares(incomingProject.shares.map((s) => ({ ...s })));
      }
      setUndoStack([]);
      setRedoStack([]);
      resetCadView();
      onClearIncoming();
      notify(`"${incomingProject.name}"`);
    } else if (incomingPlot && incomingPlot.localPoints && incomingPlot.localPoints.length >= 3) {
      setPolygon(incomingPlot.localPoints.map((p) => ({ ...p })));
      setProjectName(`${incomingPlot.name} — Batwara`);
      setUndoStack([]);
      setRedoStack([]);
      resetCadView();
      onClearIncoming();
      notify(`"${incomingPlot.name}"`);
    }
  }, [incomingPlot, incomingProject, onClearIncoming, notify]);

  const stdBadge = getActiveStandardBadge(prefs);
  const selfIntersecting = useMemo(() => isPolygonSelfIntersecting(polygon), [polygon]);
  const isConvex = useMemo(() => (selfIntersecting ? false : isPolygonConvex(polygon)), [polygon, selfIntersecting]);
  const rawTotalSqFt = useMemo(() => (selfIntersecting ? 0 : polygonArea2D(polygon)), [polygon, selfIntersecting]);

  const effectiveWeights = useMemo(
    () => shares.map((s) => (mode === 'equal' ? 1 : Math.max(0.01, Number(s.value) || 0.01))),
    [shares, mode]
  );

  const percentSum = useMemo(
    () => shares.reduce((acc, s) => acc + (Number(s.value) || 0), 0),
    [shares]
  );

  const partition = useMemo(
    () => (selfIntersecting ? null : splitPolygonByShares(polygon, effectiveWeights, angleDeg, roadWidthFt)),
    [polygon, effectiveWeights, angleDeg, roadWidthFt, selfIntersecting]
  );

  const validation = useMemo(
    () => validateBatwaraPartition(polygon, partition, mode, percentSum),
    [polygon, partition, mode, percentSum]
  );

  const SVG_W = 680;
  const SVG_H = 440;
  const PAD = 52;

  const liveSnapshot = useMemo<DragSnapshot>(() => {
    if (polygon.length === 0) return { minX: 0, minY: 0, offX: PAD, offY: PAD, scale: 1 };
    const minX = Math.min(...polygon.map((p) => p.x));
    const maxX = Math.max(...polygon.map((p) => p.x));
    const minY = Math.min(...polygon.map((p) => p.y));
    const maxY = Math.max(...polygon.map((p) => p.y));
    const w = Math.max(1e-3, maxX - minX);
    const h = Math.max(1e-3, maxY - minY);
    const scale = Math.min((SVG_W - PAD * 2) / w, (SVG_H - PAD * 2) / h);
    const offX = (SVG_W - w * scale) / 2;
    const offY = (SVG_H - h * scale) / 2;
    return { minX, minY, offX, offY, scale };
  }, [polygon]);

  const viewSnap = activeSnapshot ?? liveSnapshot;
  const transform = (p: Point2D): Point2D => ({
    x: viewSnap.offX + (p.x - viewSnap.minX) * viewSnap.scale,
    y: viewSnap.offY + (p.y - viewSnap.minY) * viewSnap.scale,
  });

  const svgPointToWorld = (clientX: number, clientY: number, snap: DragSnapshot): Point2D | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const rawSx = ((clientX - rect.left) / rect.width) * SVG_W;
    const rawSy = ((clientY - rect.top) / rect.height) * SVG_H;
    const sx = (rawSx - SVG_W / 2 - cadPan.x) / cadZoom + SVG_W / 2;
    const sy = (rawSy - SVG_H / 2 - cadPan.y) / cadZoom + SVG_H / 2;
    let wx = snap.minX + (sx - snap.offX) / snap.scale;
    let wy = snap.minY + (sy - snap.offY) / snap.scale;

    if (snapVertex && draggingIdx !== null) {
      const thresh = 8 / Math.max(0.1, snap.scale * cadZoom);
      for (let i = 0; i < polygon.length; i++) {
        if (i === draggingIdx) continue;
        if (Math.abs(wx - polygon[i].x) < thresh) wx = polygon[i].x;
        if (Math.abs(wy - polygon[i].y) < thresh) wy = polygon[i].y;
      }
    }

    if (snapFt > 0) {
      const alignedX = snapVertex && polygon.some((p, i) => i !== draggingIdx && Math.abs(p.x - wx) < 1e-6);
      const alignedY = snapVertex && polygon.some((p, i) => i !== draggingIdx && Math.abs(p.y - wy) < 1e-6);
      if (!alignedX) wx = Math.round(wx / snapFt) * snapFt;
      if (!alignedY) wy = Math.round(wy / snapFt) * snapFt;
    }
    return { x: wx, y: wy };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx !== null || e.target !== e.currentTarget) return;
    panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: cadPan.x, origY: cadPan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdx !== null && dragSnapRef.current) {
      const wp = svgPointToWorld(e.clientX, e.clientY, dragSnapRef.current);
      if (!wp) return;
      setPolygon((prev) => prev.map((p, i) => (i === draggingIdx ? wp : p)));
      return;
    }
    if (panDragRef.current && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const dx = ((e.clientX - panDragRef.current.startX) / rect.width) * SVG_W;
      const dy = ((e.clientY - panDragRef.current.startY) / rect.height) * SVG_H;
      setCadPan({ x: panDragRef.current.origX + dx, y: panDragRef.current.origY + dy });
    }
  };

  const endDrag = () => {
    setDraggingIdx(null);
    dragSnapRef.current = null;
    panDragRef.current = null;
    setActiveSnapshot(null);
  };

  const buildSnapshotSvg = (): string => {
    const { transform: normTransform } = normalizeSvgVertices(polygon, SVG_W, SVG_H, PAD);
    const outer = polygon
      .map((p) => {
        const q = normTransform(p);
        return `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
      })
      .join(' ');
    const shareEls =
      partition?.polygons
        .map((poly, idx) => {
          const pts = poly
            .map((p) => {
              const q = normTransform(p);
              return `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
            })
            .join(' ');
          const c = normTransform(polygonCentroid2D(poly));
          const sh = shares[idx];
          const area = partition.areasSqFt[idx] ?? 0;
          return `<polygon points="${pts}" fill="${escapeXml(sh?.color ?? '#145c43')}" fill-opacity="0.28" stroke="${escapeXml(sh?.color ?? '#145c43')}" stroke-width="2" />
<text x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700" fill="#10291f">${escapeXml(sh?.label ?? `S${idx + 1}`)}</text>
<text x="${c.x.toFixed(1)}" y="${(c.y + 15).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="#1f3b30">${escapeXml(formatNumber(area, 1))} sq.ft</text>`;
        })
        .join('\n') ?? '';
    const roadEl = partition?.roadPolygon
      ? `<polygon points="${partition.roadPolygon
          .map((p) => {
            const q = normTransform(p);
            return `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
          })
          .join(' ')}" fill="#94a3b8" fill-opacity="0.45" stroke="#475569" stroke-dasharray="6 4" stroke-width="1.5" />`
      : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SVG_W} ${SVG_H}" style="background:#fbfcf9">
${roadEl}
${shareEls}
<polygon points="${outer}" fill="none" stroke="#0f3d2e" stroke-width="2.5" />
</svg>`;
  };

  const renderPngBlob = (): Promise<Blob> =>
    new Promise<Blob>((resolve, reject) => {
      const svg = buildSnapshotSvg();
      const img = new Image();
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);

      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('SVG render failed'));
      };

      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = SVG_W * 2;
        canvas.height = SVG_H * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.fillStyle = '#fbfcf9';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) resolve(pngBlob);
          else reject(new Error('PNG encode failed'));
        }, 'image/png');
      };
      img.src = url;
    });

  const handleSave = () => {
    if (!partition || selfIntersecting) return;
    const proj: SavedBatwaraProject = {
      id: makeId('bat'),
      name: projectName.trim() || 'Batwara Partition',
      createdAt: new Date().toISOString(),
      polygon,
      angleDeg,
      mode,
      roadWidthFt,
      shares,
      totalAreaSqFt: rawTotalSqFt,
      computedAreasSqFt: partition.areasSqFt,
      snapshotSvg: buildSnapshotSvg(),
    };
    onSaveProject(proj);
    onLogHistory(
      tr(lang, 'navBatwara'),
      `${shares.length} shares @ ${angleDeg}° (${proj.name})`,
      formatSplitBreakdown(rawTotalSqFt, prefs),
      rawTotalSqFt
    );
    notify(tr(lang, 'batSavedMsg'));
  };

  const handleSendToReport = () => {
    if (!partition) return;
    onAddMapToReport({
      id: makeId('rmap'),
      title: `${projectName} (${angleDeg}°)`,
      svgMarkup: buildSnapshotSvg(),
      vectorSource: {
        kind: 'batwara',
        points: polygon.map((p) => ({ ...p })),
        label: projectName,
      },
      strokeWidthMm: 0.4,
      labelScale: 1,
      fillColor: '#145c43',
      fillOpacity: 0.25,
      hatchAngle: 45,
      widthPct: 100,
    });
    notify(tr(lang, 'batAddedReport'));
  };

  const exportSvg = () => {
    downloadTextFile(`${projectName.replaceAll(/\s+/g, '_') || 'batwara'}.svg`, buildSnapshotSvg(), 'image/svg+xml');
    notify(tr(lang, 'batExportSvgOk'));
  };

  const exportPng = async () => {
    try {
      const pngBlob = await renderPngBlob();
      downloadBlobFile(pngBlob, `${projectName.replaceAll(/\s+/g, '_') || 'batwara'}.png`);
      notify(tr(lang, 'batExportPngOk'));
    } catch {
      notify(tr(lang, 'batExportPngErr'));
    }
  };

  const sharePng = async () => {
    setSharing(true);
    try {
      const pngBlob = await renderPngBlob();
      const filename = `${projectName.replaceAll(/\s+/g, '_') || 'batwara'}.png`;
      const outcome = await shareOrDownloadFile(pngBlob, filename, projectName || tr(lang, 'batTitle'));
      if (outcome === 'shared') notify(tr(lang, 'sharedOk'));
      else if (outcome === 'downloaded') notify(tr(lang, 'downloadedOk'));
    } catch {
      notify(tr(lang, 'batExportPngErr'));
    } finally {
      setSharing(false);
    }
  };

  const exportDxf = () => {
    const entities = [
      {
        name: projectName || 'PLOT_BOUNDARY',
        layer: 'BOUNDARY',
        points: polygon,
        closed: true,
        areaLabel: `${formatNumber(rawTotalSqFt, 1)} sqft`,
        colorIndex: 7,
      },
      ...(partition?.polygons.map((poly, idx) => ({
        name: shares[idx]?.label ?? `SHARE_${idx + 1}`,
        layer: 'BATWARA_SHARES',
        points: poly,
        closed: true,
        areaLabel: `${formatNumber(partition.areasSqFt[idx] ?? 0, 1)} sqft`,
        colorIndex: (idx % 6) + 1,
      })) ?? []),
      ...(partition?.roadPolygon && partition.roadPolygon.length >= 3
        ? [{ name: 'ROAD_PASSAGE', layer: 'PASSAGE', points: partition.roadPolygon, closed: true, colorIndex: 8 }]
        : []),
    ];
    downloadTextFile(
      `${projectName.replaceAll(/\s+/g, '_') || 'batwara'}.dxf`,
      exportPolygonsToDxf(entities, 'ft'),
      'application/dxf'
    );
    notify(tr(lang, 'batDxfExported'));
  };

  const handleImportDxf = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = typeof reader.result === 'string' ? parseDxfPolygons(reader.result, true) : [];
      const first = parsed.find((p) => p.points.length >= 3);
      if (!first) {
        notify(tr(lang, 'batDxfEmpty'));
        return;
      }
      commitPolygon(first.points);
      setProjectName(file.name.replace(/\.dxf$/i, ''));
      resetCadView();
      notify(`${tr(lang, 'batDxfImported')} (${first.points.length} pts)`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const exportGeoJson = () => {
    const fc = exportLocalPolygonToGeoJson(polygon, {
      name: projectName,
      areaSqFt: Number(rawTotalSqFt.toFixed(2)),
      angleDeg,
      mode,
      roadWidthFt,
      shares: shares.length,
    });
    downloadTextFile(
      `${projectName.replaceAll(/\s+/g, '_') || 'batwara'}.geojson`,
      JSON.stringify(fc, null, 2),
      'application/geo+json'
    );
    notify(tr(lang, 'geoJsonExported'));
  };

  const addRectangle = () => {
    commitPolygon([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ]);
    resetCadView();
  };

  const ftShort = lengthUnitShort('ft', lang, 'ft');

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'batTitle')}</h1>
          <p>{tr(lang, 'batDesc')}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={() => dxfInputRef.current?.click()}>
            <Upload size={14} aria-hidden="true" /> {tr(lang, 'importDxf')}
          </button>
          <input ref={dxfInputRef} type="file" accept=".dxf" hidden onChange={handleImportDxf} />
          <button type="button" className="btn btn-sm" onClick={exportDxf}>
            <Download size={14} aria-hidden="true" /> DXF
          </button>
          <button type="button" className="btn btn-sm" onClick={exportGeoJson}>
            <Download size={14} aria-hidden="true" /> GeoJSON
          </button>
          <button type="button" className="btn btn-sm" onClick={exportSvg}>
            <Download size={14} aria-hidden="true" /> {tr(lang, 'svg')}
          </button>
          <button type="button" className="btn btn-sm" onClick={exportPng}>
            <Download size={14} aria-hidden="true" /> {tr(lang, 'png')}
          </button>
          <button type="button" className="btn btn-sm" disabled={sharing} onClick={sharePng}>
            <Share2 size={14} aria-hidden="true" /> {sharing ? tr(lang, 'sharing') : tr(lang, 'share')}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleSave} disabled={selfIntersecting}>
            <Save size={14} aria-hidden="true" /> {tr(lang, 'batSaveProj')}
          </button>
          <button type="button" className="btn btn-terra btn-sm" onClick={handleSendToReport} disabled={selfIntersecting}>
            <FileText size={14} aria-hidden="true" /> {tr(lang, 'addToReport')}
          </button>
        </div>
      </div>

      <div className="cad-layout">
        <div className="stack">
          <div className="cad-canvas-card">
            <div className="cad-canvas-toolbar" role="toolbar" aria-label="CAD plot loader and controls">
              <div className="row" style={{ gap: 6 }}>
                <select
                  aria-label={tr(lang, 'batLoadPlaceholder')}
                  className="select"
                  style={{ width: 'auto', minBlockSize: 30, padding: '3px 8px', fontSize: '0.8rem' }}
                  defaultValue=""
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    const presetMatch = PRESET_PLOTS.find((p) => p.id === v);
                    if (presetMatch) {
                      commitPolygon(presetMatch.pts.map((pt) => ({ ...pt })));
                      setProjectName(`${presetMatch.label} — Batwara`);
                      resetCadView();
                    } else {
                      const saved = savedPlots.find((p) => p.id === v);
                      if (saved?.localPoints && saved.localPoints.length >= 3) {
                        commitPolygon(saved.localPoints.map((pt) => ({ ...pt })));
                        setProjectName(`${saved.name} — Batwara`);
                        resetCadView();
                      }
                    }
                    e.target.value = '';
                  }}
                >
                  <option value="">{tr(lang, 'batLoadPlaceholder')}</option>
                  <optgroup label={tr(lang, 'batDemoPresets')}>
                    {PRESET_PLOTS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </optgroup>
                  {savedPlots.filter((p) => (p.localPoints?.length ?? 0) >= 3).length > 0 && (
                    <optgroup label={tr(lang, 'batSavedCartGroup')}>
                      {savedPlots
                        .filter((p) => (p.localPoints?.length ?? 0) >= 3)
                        .map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </optgroup>
                  )}
                </select>
                <button type="button" className="btn btn-sm" onClick={addRectangle} title={tr(lang, 'batAddRect')}>
                  <Square size={12} aria-hidden="true" /> {tr(lang, 'batAddRect')}
                </button>
                <button type="button" className="btn btn-icon btn-sm" disabled={undoStack.length === 0} onClick={handleUndoPoly} title={tr(lang, 'undo')} aria-label={tr(lang, 'undo')}>
                  <Undo2 size={13} aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-icon btn-sm" disabled={redoStack.length === 0} onClick={handleRedoPoly} title={tr(lang, 'redo')} aria-label={tr(lang, 'redo')}>
                  <Redo2 size={13} aria-hidden="true" />
                </button>
                <label htmlFor="cad-snap" className="row" style={{ fontSize: '0.78rem', fontWeight: 600, gap: 4 }}>
                  {tr(lang, 'batSnap')}:
                  <select id="cad-snap" className="select" style={{ width: 'auto', minBlockSize: 28, padding: '2px 6px', fontSize: '0.76rem' }} value={snapFt} onChange={(e) => setSnapFt(Number(e.target.value))}>
                    <option value={0}>{tr(lang, 'batSnapOff')}</option>
                    <option value={0.5}>0.5 {ftShort}</option>
                    <option value={1}>1 {ftShort}</option>
                    <option value={5}>5 {ftShort}</option>
                  </select>
                </label>
                <button
                  type="button"
                  className={`btn btn-sm${snapVertex ? ' btn-primary' : ''}`}
                  aria-pressed={snapVertex}
                  onClick={() => setSnapVertex((v) => !v)}
                  title={tr(lang, 'batSnapVertex')}
                >
                  {tr(lang, 'batSnapVertex')}
                </button>
              </div>
              <div className="row" style={{ gap: 5 }}>
                <button type="button" className="btn btn-icon btn-sm" onClick={() => setCadZoom((z) => Math.max(0.5, Number((z / 1.25).toFixed(2))))} title={tr(lang, 'batZoomOut')} aria-label={tr(lang, 'batZoomOut')}>
                  <ZoomOut size={13} aria-hidden="true" />
                </button>
                <span className="mono" style={{ fontSize: '0.74rem', minWidth: 38, textAlign: 'center' }}>
                  {Math.round(cadZoom * 100)}%
                </span>
                <button type="button" className="btn btn-icon btn-sm" onClick={() => setCadZoom((z) => Math.min(6, Number((z * 1.25).toFixed(2))))} title={tr(lang, 'batZoomIn')} aria-label={tr(lang, 'batZoomIn')}>
                  <ZoomIn size={13} aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-icon btn-sm" onClick={resetCadView} title={tr(lang, 'batResetView')} aria-label={tr(lang, 'batResetView')}>
                  <Maximize2 size={13} aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-icon btn-sm" onClick={resetCadView} title={tr(lang, 'batFitView')} aria-label={tr(lang, 'batFitView')}>
                  <RotateCcw size={13} aria-hidden="true" />
                </button>
              </div>
            </div>

            <svg
              ref={svgRef}
              className="cad-svg"
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onWheel={(e) => {
                e.preventDefault();
                setCadZoom((z) => Math.min(6, Math.max(0.5, Number((z * (e.deltaY < 0 ? 1.12 : 0.89)).toFixed(3)))));
              }}
              role="img"
              aria-label={tr(lang, 'batTitle')}
            >
              <defs>
                <pattern id="cad-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(20,92,67,0.08)" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width={SVG_W} height={SVG_H} fill="url(#cad-grid)" />

              <g transform={`translate(${SVG_W / 2 + cadPan.x} ${SVG_H / 2 + cadPan.y}) scale(${cadZoom}) translate(${-SVG_W / 2} ${-SVG_H / 2})`}>
                {partition?.roadPolygon && partition.roadPolygon.length >= 3 && (
                  <>
                    <polygon
                      points={partition.roadPolygon.map((p) => { const q = transform(p); return `${q.x},${q.y}`; }).join(' ')}
                      fill="#94a3b8"
                      fillOpacity="0.4"
                      stroke="#475569"
                      strokeDasharray="6 4"
                      strokeWidth={1.5 / cadZoom}
                    />
                    {(() => {
                      const c = transform(polygonCentroid2D(partition.roadPolygon));
                      return (
                        <text x={c.x} y={c.y} textAnchor="middle" fontSize={10.5 / cadZoom} fontWeight="700" fill="#334155">
                          {tr(lang, 'batPassage')} ({roadWidthFt} {ftShort})
                        </text>
                      );
                    })()}
                  </>
                )}

                {partition?.polygons.map((poly, idx) => {
                  if (poly.length < 3) return null;
                  const ptsStr = poly.map((p) => { const q = transform(p); return `${q.x},${q.y}`; }).join(' ');
                  const sh = shares[idx];
                  const c = transform(polygonCentroid2D(poly));
                  const area = partition.areasSqFt[idx] ?? 0;
                  return (
                    <g key={sh?.id ?? idx}>
                      <polygon
                        points={ptsStr}
                        fill={sh?.color ?? '#145c43'}
                        fillOpacity="0.24"
                        stroke={sh?.color ?? '#145c43'}
                        strokeWidth={2 / cadZoom}
                        strokeLinejoin="round"
                      />
                      <text x={c.x} y={c.y - 4 / cadZoom} textAnchor="middle" fontSize={13 / cadZoom} fontWeight="800" fill="#10291f">
                        {sh?.label}
                      </text>
                      <text x={c.x} y={c.y + 12 / cadZoom} textAnchor="middle" fontSize={10.5 / cadZoom} fontWeight="600" fill="#1f3b30">
                        {formatNumber(area, 1)} {tr(lang, 'sqft')}
                      </text>
                    </g>
                  );
                })}

                <polygon
                  points={polygon.map((p) => { const q = transform(p); return `${q.x},${q.y}`; }).join(' ')}
                  fill="none"
                  stroke={selfIntersecting ? '#d13426' : '#0f3d2e'}
                  strokeWidth={2.4 / cadZoom}
                />
                {polygon.map((p, idx) => {
                  const q = transform(p);
                  const next = polygon[(idx + 1) % polygon.length];
                  const qNext = transform(next);
                  const edgeFt = Math.hypot(next.x - p.x, next.y - p.y);
                  return (
                    <g key={idx}>
                      <text
                        x={(q.x + qNext.x) / 2}
                        y={(q.y + qNext.y) / 2 - 7 / cadZoom}
                        textAnchor="middle"
                        fontSize={10 / cadZoom}
                        fontWeight="700"
                        fill="#163b2d"
                      >
                        {formatNumber(edgeFt, 1)} {ftShort}
                      </text>
                      <circle
                        cx={q.x}
                        cy={q.y}
                        r={9 / cadZoom}
                        fill="#c45d2a"
                        stroke="#fff"
                        strokeWidth={2.2 / cadZoom}
                        style={{ cursor: 'grab' }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setUndoStack((u) => [...u.slice(-24), polygon.map((pt) => ({ ...pt }))]);
                          setRedoStack([]);
                          dragSnapRef.current = liveSnapshot;
                          setActiveSnapshot(liveSnapshot);
                          setDraggingIdx(idx);
                        }}
                      />
                      <text x={q.x} y={q.y + 3.2 / cadZoom} textAnchor="middle" fontSize={9 / cadZoom} fontWeight="700" fill="#fff" style={{ pointerEvents: 'none' }}>
                        {idx + 1}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Mathematical Area Reconciliation Status */}
          <div className={`reconcile-banner ${validation.reconciled ? 'ok' : 'warn'}`} role="status">
            <div className="row-between">
              <span className="row" style={{ gap: 6, fontWeight: 700 }}>
                {validation.reconciled ? (
                  <CheckCircle2 size={15} aria-hidden="true" />
                ) : (
                  <AlertTriangle size={15} aria-hidden="true" />
                )}
                {validation.reconciled ? tr(lang, 'batReconciled') : tr(lang, 'batUnreconciled')}
              </span>
              <span className="mono">
                Δ {formatNumber(Math.abs(validation.unassignedDiffSqFt), 3)} sq.ft ({tr(lang, 'batToleranceNote')} ±{validation.toleranceSqFt})
              </span>
            </div>
            <div className="mono" style={{ fontSize: '0.73rem', opacity: 0.9 }}>
              {tr(lang, 'total')}: {formatNumber(validation.originalAreaSqFt, 2)} sq.ft = Parcels {formatNumber(validation.sumParcelsSqFt, 2)} + {tr(lang, 'batPassage')} {formatNumber(validation.roadAreaSqFt, 2)}
            </div>
          </div>

          {selfIntersecting && (
            <div className="alert alert-error">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{tr(lang, 'batCrossWarn')}</span>
            </div>
          )}

          {!selfIntersecting && !isConvex && (
            <div className="alert alert-warn">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{tr(lang, 'batConcaveWarn')}</span>
            </div>
          )}

          {mode === 'percent' && Math.abs(percentSum - 100) > 0.01 && (
            <div className="alert alert-warn">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{tr(lang, 'batPercentWarn')} ({formatNumber(percentSum, 2)}%)</span>
            </div>
          )}

          <div className="table-wrapper" role="region" tabIndex={0} aria-label={tr(lang, 'batShareholders')}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tr(lang, 'batShareholder')}</th>
                  <th>{tr(lang, 'batWeight')}</th>
                  <th>{tr(lang, 'sqft')}</th>
                  <th>{tr(lang, 'dismil')}</th>
                  <th>{tr(lang, 'splitMode')} ({stdBadge})</th>
                </tr>
              </thead>
              <tbody>
                {shares.map((sh, idx) => {
                  const area = partition?.areasSqFt[idx] ?? 0;
                  const pct = rawTotalSqFt > 0 && partition ? (area / Math.max(1e-6, rawTotalSqFt - partition.roadAreaSqFt)) * 100 : 0;
                  return (
                    <tr key={sh.id}>
                      <th>
                        <span className="row" style={{ gap: 6 }}>
                          <span style={{ width: 12, height: 12, borderRadius: 3, background: sh.color, display: 'inline-block' }} />
                          {sh.label}
                        </span>
                      </th>
                      <td className="mono">{formatNumber(pct, 1)}%</td>
                      <td className="mono">{formatNumber(area, 2)}</td>
                      <td className="mono">{formatNumber(area / 435.6, 4)}</td>
                      <td style={{ fontSize: '0.82rem', fontWeight: 600 }}>{localizeBreakdown(formatSplitBreakdown(area, prefs), lang)}</td>
                    </tr>
                  );
                })}
                {partition && partition.roadAreaSqFt > 0 && (
                  <tr>
                    <th>{tr(lang, 'batPassage')}</th>
                    <td className="mono">{formatNumber((partition.roadAreaSqFt / rawTotalSqFt) * 100, 1)}%</td>
                    <td className="mono">{formatNumber(partition.roadAreaSqFt, 2)}</td>
                    <td className="mono">{formatNumber(partition.roadAreaSqFt / 435.6, 4)}</td>
                    <td style={{ fontSize: '0.82rem' }}>{localizeBreakdown(formatSplitBreakdown(partition.roadAreaSqFt, prefs), lang)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="card stack">
          <div className="field">
            <label htmlFor="bat-name">{tr(lang, 'batProjectName')}</label>
            <input id="bat-name" className="input" value={projectName} onChange={(e) => setProjectName(e.target.value)} />
          </div>

          <div className="field">
            <label htmlFor="bat-angle" className="row-between">
              <span>{tr(lang, 'batCutAngle')}</span>
              <span className="mono" style={{ color: 'var(--brand-primary)' }}>{angleDeg}°</span>
            </label>
            <input
              id="bat-angle"
              type="range"
              min="0"
              max="180"
              value={angleDeg}
              onChange={(e) => setAngleDeg(Number(e.target.value))}
              style={{ accentColor: 'var(--brand-primary)' }}
            />
            <div className="row" style={{ gap: 6 }}>
              {[0, 45, 90, 135].map((a) => (
                <button key={a} type="button" className="btn btn-sm" onClick={() => setAngleDeg(a)}>
                  <RotateCw size={11} aria-hidden="true" /> {a}°
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="bat-road">{tr(lang, 'batRoadStrip')}</label>
            <input
              id="bat-road"
              className="input mono"
              type="number"
              min="0"
              max="40"
              step="1"
              value={roadWidthFt}
              onChange={(e) => setRoadWidthFt(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>

          <div>
            <span className="field-label" style={{ display: 'block', marginBottom: 6 }}>{tr(lang, 'batDivMode')}</span>
            <div className="segmented" role="group" aria-label={tr(lang, 'batDivMode')}>
              {(['equal', 'ratio', 'percent'] as const).map((m) => (
                <button key={m} type="button" className="seg-btn" aria-pressed={mode === m} onClick={() => setMode(m)}>
                  {m === 'equal' ? tr(lang, 'batModeEqual') : m === 'ratio' ? tr(lang, 'batModeRatio') : tr(lang, 'batModePercent')}
                </button>
              ))}
            </div>
          </div>

          <div className="stack" style={{ gap: 8 }}>
            <div className="row-between">
              <span className="field-label">{tr(lang, 'batShareholders')} ({shares.length})</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setShares((prev) => [
                    ...prev,
                    {
                      id: makeId('sh'),
                      label: `Share ${String.fromCharCode(65 + (prev.length % 26))}`,
                      value: mode === 'percent' ? 10 : 1,
                      color: SHARE_COLORS[prev.length % SHARE_COLORS.length],
                    },
                  ])
                }
              >
                <Plus size={13} aria-hidden="true" /> {tr(lang, 'add')}
              </button>
            </div>
            {shares.map((sh) => (
              <div key={sh.id} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <input
                  type="color"
                  aria-label={`${sh.label} color`}
                  value={sh.color}
                  onChange={(e) => setShares((p) => p.map((x) => (x.id === sh.id ? { ...x, color: e.target.value } : x)))}
                  style={{ width: 32, height: 32, padding: 0, border: 0, background: 'transparent', cursor: 'pointer', flexShrink: 0 }}
                />
                <input
                  className="input"
                  aria-label={tr(lang, 'batShareholder')}
                  style={{ minBlockSize: 34, padding: '4px 8px', fontSize: '0.84rem' }}
                  value={sh.label}
                  onChange={(e) => setShares((p) => p.map((x) => (x.id === sh.id ? { ...x, label: e.target.value } : x)))}
                />
                {mode !== 'equal' && (
                  <input
                    className="input mono"
                    aria-label={`${sh.label} ${tr(lang, 'batWeight')}`}
                    type="number"
                    min="0.1"
                    step="any"
                    style={{ width: 68, minBlockSize: 34, padding: '4px 6px', fontSize: '0.84rem' }}
                    value={sh.value}
                    onChange={(e) =>
                      setShares((p) => p.map((x) => (x.id === sh.id ? { ...x, value: Number(e.target.value) || 0 } : x)))
                    }
                  />
                )}
                {shares.length > 2 && (
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    aria-label={`${tr(lang, 'remove')} ${sh.label}`}
                    onClick={() => setShares((p) => p.filter((x) => x.id !== sh.id))}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
