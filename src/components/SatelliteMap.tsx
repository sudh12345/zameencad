import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Crosshair,
  GitBranch,
  Layers,
  MapPinPlus,
  Move,
  Redo2,
  Route,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  EXACT_CONSTANTS,
  formatNumber,
  formatSplitBreakdown,
  getActiveAreaUnits,
  getActiveStandardBadge,
} from '../data/units';
import type { LatLngPoint, SavedMapPlot, UnitPreferences } from '../types';
import { calcLatLngPolygonMetrics } from '../utils/geometry';
import { makeId } from '../utils/storage';

interface Props {
  prefs: UnitPreferences;
  onOpenSettings: () => void;
  onSavePlot: (plot: SavedMapPlot) => void;
  onOpenInBatwara: (plot: SavedMapPlot) => void;
  onLogHistory: (title: string, summary: string, result: string, areaSqFt?: number) => void;
  notify: (msg: string) => void;
}

type LayerMode = 'satellite' | 'street' | 'hybrid';
type MapToolMode = 'plot' | 'edit' | 'distance';

const DEFAULT_CENTER: [number, number] = [25.5941, 85.1376]; // Patna, Bihar

export function SatelliteMap({
  prefs,
  onOpenSettings,
  onSavePlot,
  onOpenInBatwara,
  onLogHistory,
  notify,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const userCircleRef = useRef<L.Circle | null>(null);

  const [layerMode, setLayerMode] = useState<LayerMode>('satellite');
  const [toolMode, setToolMode] = useState<MapToolMode>('plot');
  const [points, setPoints] = useState<LatLngPoint[]>([]);
  const [redoStack, setRedoStack] = useState<LatLngPoint[][]>([]);
  const [historyStack, setHistoryStack] = useState<LatLngPoint[][]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [gpsStatus, setGpsStatus] = useState<{ label: string; accuracy: number | null; warn: boolean }>({
    label: 'GPS Ready',
    accuracy: null,
    warn: false,
  });
  const [edgeUnit, setEdgeUnit] = useState<'ft' | 'm' | 'kadi'>('ft');
  const [plotName, setPlotName] = useState('');
  const [khataNo, setKhataNo] = useState('');
  const [khesraNo, setKhesraNo] = useState('');
  const [mauza, setMauza] = useState('');

  const toolModeRef = useRef<MapToolMode>(toolMode);
  const pointsRef = useRef<LatLngPoint[]>(points);

  useEffect(() => {
    toolModeRef.current = toolMode;
  }, [toolMode]);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  const stdBadge = getActiveStandardBadge(prefs);
  const areaUnits = getActiveAreaUnits(prefs);
  const selectedUnits = areaUnits.filter((u) => prefs.selectedAreaUnitIds.includes(u.id));

  const metrics = useMemo(() => calcLatLngPolygonMetrics(points), [points]);

  const commitPoints = (next: LatLngPoint[]) => {
    setHistoryStack((h) => [...h.slice(-30), pointsRef.current]);
    setRedoStack([]);
    setPoints(next);
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 16,
      zoomControl: false,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    overlayGroupRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (toolModeRef.current === 'edit') return;
      const next = [...pointsRef.current, { lat: e.latlng.lat, lng: e.latlng.lng }];
      setHistoryStack((h) => [...h.slice(-30), pointsRef.current]);
      setRedoStack([]);
      setPoints(next);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    if (labelsLayerRef.current) map.removeLayer(labelsLayerRef.current);
    labelsLayerRef.current = null;

    if (layerMode === 'street') {
      baseLayerRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 20,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);
    } else {
      baseLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 20,
          attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics',
        }
      ).addTo(map);
      if (layerMode === 'hybrid') {
        labelsLayerRef.current = L.tileLayer(
          'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          { maxZoom: 20, opacity: 0.9 }
        ).addTo(map);
      }
    }
    baseLayerRef.current.bringToBack();
  }, [layerMode]);

  useEffect(() => {
    const group = overlayGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    const coords: [number, number][] = points.map((p) => [p.lat, p.lng]);

    if (toolMode === 'distance' && coords.length >= 2) {
      L.polyline(coords, { color: '#f28f3b', weight: 3, dashArray: '6 5' }).addTo(group);
    } else if (coords.length >= 3) {
      L.polygon(coords, {
        color: metrics.selfIntersecting ? '#d13426' : '#f28f3b',
        fillColor: metrics.selfIntersecting ? '#d13426' : '#26a678',
        fillOpacity: 0.28,
        weight: 2.6,
      }).addTo(group);
    } else if (coords.length === 2) {
      L.polyline(coords, { color: '#f28f3b', weight: 2.6 }).addTo(group);
    }

    if (coords.length >= 2) {
      const segCount = toolMode === 'distance' || coords.length === 2 ? coords.length - 1 : coords.length;
      for (let i = 0; i < segCount; i++) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        const dM = metrics.edgesM[i];
        if (!dM) continue;
        const val =
          edgeUnit === 'm'
            ? `${formatNumber(dM, 1)} m`
            : edgeUnit === 'kadi'
              ? `${formatNumber((dM * EXACT_CONSTANTS.FT_PER_M) / EXACT_CONSTANTS.FT_PER_KADI, 1)} kadi`
              : `${formatNumber(dM * EXACT_CONSTANTS.FT_PER_M, 1)} ft`;

        L.marker([(a.lat + b.lat) / 2, (a.lng + b.lng) / 2], {
          interactive: false,
          icon: L.divIcon({
            className: '',
            html: `<span class="map-edge-label">${val}</span>`,
            iconSize: [0, 0],
            iconAnchor: [22, 10],
          }),
        }).addTo(group);
      }
    }

    points.forEach((p, idx) => {
      const marker = L.marker([p.lat, p.lng], {
        draggable: true,
        icon: L.divIcon({
          className: '',
          html: `<div class="map-pin-icon" title="Corner ${idx + 1} (drag to adjust)">${idx + 1}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      }).addTo(group);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        const next = pointsRef.current.map((pt, j) => (j === idx ? { lat: pos.lat, lng: pos.lng } : pt));
        commitPoints(next);
      });
    });
  }, [points, toolMode, metrics, edgeUnit]);

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const prev = historyStack[historyStack.length - 1];
    setHistoryStack((h) => h.slice(0, -1));
    setRedoStack((r) => [...r, points]);
    setPoints(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setHistoryStack((h) => [...h, points]);
    setPoints(next);
  };

  const handleLocate = () => {
    const map = mapRef.current;
    if (!map || !navigator.geolocation) {
      notify('Geolocation unavailable in this browser.');
      return;
    }
    setGpsStatus({ label: 'Locating…', accuracy: null, warn: false });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        map.flyTo([latitude, longitude], 19, { duration: 0.8 });
        if (userMarkerRef.current) map.removeLayer(userMarkerRef.current);
        if (userCircleRef.current) map.removeLayer(userCircleRef.current);
        userCircleRef.current = L.circle([latitude, longitude], {
          radius: accuracy,
          color: '#1b6ef3',
          fillOpacity: 0.14,
          weight: 1,
        }).addTo(map);
        userMarkerRef.current = L.circleMarker([latitude, longitude], {
          radius: 7,
          fillColor: '#1b6ef3',
          color: '#fff',
          weight: 2,
          fillOpacity: 1,
        }).addTo(map);
        const poor = accuracy > 10;
        setGpsStatus({
          label: `LIVE • ±${accuracy.toFixed(1)} m`,
          accuracy,
          warn: poor,
        });
        if (toolMode === 'plot') {
          notify(`GPS fixed (±${accuracy.toFixed(1)} m). Tap map to mark plot corners.`);
        }
      },
      () => {
        setGpsStatus({ label: 'GPS Denied / Offline', accuracy: null, warn: true });
        notify('Could not access GPS. You can still pan and tap points manually.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || !mapRef.current) return;
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('Search unavailable');
      const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (data.length === 0) {
        notify(`No location found for "${q}".`);
        return;
      }
      mapRef.current.flyTo([Number(data[0].lat), Number(data[0].lon)], 17);
      notify(`Moved to ${data[0].display_name.split(',')[0]}.`);
    } catch {
      notify('Location search needs internet access.');
    }
  };

  const loadSampleFieldOnMap = () => {
    const center = mapRef.current?.getCenter() ?? L.latLng(DEFAULT_CENTER[0], DEFAULT_CENTER[1]);
    const dLat = 0.00028;
    const dLng = 0.00042;
    const demoPts: LatLngPoint[] = [
      { lat: center.lat + dLat, lng: center.lng - dLng },
      { lat: center.lat + dLat * 0.9, lng: center.lng + dLng },
      { lat: center.lat - dLat, lng: center.lng + dLng * 0.92 },
      { lat: center.lat - dLat * 0.95, lng: center.lng - dLng * 0.88 },
    ];
    commitPoints(demoPts);
    mapRef.current?.fitBounds(
      L.latLngBounds(demoPts.map((p) => [p.lat, p.lng] as [number, number])),
      { padding: [80, 80], maxZoom: 19 }
    );
    notify('Placed demo field polygon at map center — drag pins to resize.');
  };

  const buildSavedPlot = (): SavedMapPlot => ({
    id: makeId('map'),
    name: plotName.trim() || `Satellite Plot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    source: 'satellite',
    createdAt: new Date().toISOString(),
    areaSqFt: metrics.sqFt,
    perimeterFt: metrics.perimeterFt,
    latLngs: points,
    localPoints: metrics.localFt,
    khataNo: khataNo.trim() || undefined,
    khesraNo: khesraNo.trim() || undefined,
    mauza: mauza.trim() || undefined,
    gpsAccuracyM: gpsStatus.accuracy,
    color: '#145c43',
  });

  const handleSave = () => {
    if (points.length < 3 || metrics.selfIntersecting) {
      notify('Plot at least 3 non-crossing corner points first.');
      return;
    }
    const p = buildSavedPlot();
    onSavePlot(p);
    onLogHistory('Satellite Map Measure', `${points.length} corners (${p.name})`, formatSplitBreakdown(p.areaSqFt, prefs), p.areaSqFt);
    notify(`Saved "${p.name}" to Map Cart.`);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Satellite Map Measure</h1>
          <p>
            ArcGIS World Imagery (Esri) with WGS84 ellipsoidal tangent-plane math. Tap corners or drag pins to measure.
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={loadSampleFieldOnMap}>
            Drop Demo Plot
          </button>
          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            <SlidersHorizontal size={14} aria-hidden="true" /> {stdBadge}
          </button>
        </div>
      </div>

      <div className="map-layout">
        <div className="map-stage">
          <div className="map-overlay-top">
            <form className="map-search-bar" onSubmit={handleSearch}>
              <Search size={15} color="#4d6259" aria-hidden="true" />
              <input
                aria-label="Search village, town, or coordinates"
                placeholder="Search Bihar village, town, district…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm" style={{ borderRadius: 999, minBlockSize: 28, padding: '2px 10px' }}>
                Go
              </button>
            </form>

            <div className="row" style={{ gap: 6 }}>
              <span className={`gps-pill${gpsStatus.warn ? ' warn' : ''}`}>
                <Crosshair size={13} aria-hidden="true" /> {gpsStatus.label}
              </span>
              <button
                type="button"
                className="gps-pill"
                onClick={() =>
                  setLayerMode((m) => (m === 'satellite' ? 'hybrid' : m === 'hybrid' ? 'street' : 'satellite'))
                }
                title="Cycle map layer"
              >
                <Layers size={13} aria-hidden="true" />
                {layerMode === 'satellite' ? 'Satellite' : layerMode === 'hybrid' ? 'Hybrid' : 'Street'}
              </button>
              <button type="button" className="gps-pill" onClick={handleLocate} title="Jump to my GPS location">
                Locate Me
              </button>
            </div>
          </div>

          <div ref={containerRef} className="map-container" aria-label="Interactive satellite land measurement map" />

          <div className="map-bottom-toolbar" role="toolbar" aria-label="Map measurement tools">
            <button type="button" className="map-tool-btn" onClick={handleUndo} disabled={historyStack.length === 0} title="Undo last point" aria-label="Undo">
              <Undo2 size={15} aria-hidden="true" />
            </button>
            <button type="button" className="map-tool-btn" onClick={handleRedo} disabled={redoStack.length === 0} title="Redo point" aria-label="Redo">
              <Redo2 size={15} aria-hidden="true" />
            </button>
            <span role="separator" aria-orientation="vertical" style={{ width: 1, height: 22, background: 'var(--border-subtle)' }} />
            <button type="button" className="map-tool-btn" aria-pressed={toolMode === 'plot'} onClick={() => setToolMode('plot')}>
              <MapPinPlus size={15} aria-hidden="true" /> Plot
            </button>
            <button type="button" className="map-tool-btn" aria-pressed={toolMode === 'edit'} onClick={() => setToolMode('edit')}>
              <Move size={15} aria-hidden="true" /> Edit
            </button>
            <button type="button" className="map-tool-btn" aria-pressed={toolMode === 'distance'} onClick={() => setToolMode('distance')}>
              <Route size={15} aria-hidden="true" /> Distance
            </button>
            <button
              type="button"
              className="map-tool-btn"
              onClick={() => setEdgeUnit((u) => (u === 'ft' ? 'm' : u === 'm' ? 'kadi' : 'ft'))}
              title="Toggle edge distance unit"
            >
              {edgeUnit.toUpperCase()}
            </button>
            <button
              type="button"
              className="map-tool-btn"
              disabled={points.length === 0}
              onClick={() => commitPoints([])}
              title="Clear all points"
              aria-label="Clear points"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <aside className="card stack" aria-label="Measurement summary and save plot">
          <div>
            <span className="badge">{toolMode === 'distance' ? 'Open Path Distance' : 'Polygon Area'} · {points.length} pts</span>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--brand-primary)', marginTop: 8 }}>
              {toolMode === 'distance'
                ? `${formatNumber(metrics.openPathFt, 2)} ft`
                : prefs.splitMode
                  ? formatSplitBreakdown(metrics.sqFt, prefs)
                  : `${formatNumber(metrics.sqFt, 2)} Sq.ft`}
            </div>
            <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              {toolMode === 'distance'
                ? `Open Path: ${formatNumber(metrics.openPathM, 1)} m · ${formatNumber(metrics.openPathFt / EXACT_CONSTANTS.FT_PER_KADI, 1)} kadi`
                : `Perimeter: ${formatNumber(metrics.perimeterFt, 1)} ft (${formatNumber(metrics.perimeterM, 1)} m)`}
            </div>
          </div>

          {metrics.selfIntersecting && toolMode !== 'distance' && (
            <div className="alert alert-error">
              <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>Boundary lines cross each other (bowtie). Drag or undo corners so the plot forms a clean loop.</span>
            </div>
          )}

          {gpsStatus.warn && gpsStatus.accuracy !== null && (
            <div className="alert alert-warn">
              <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>GPS accuracy is ±{gpsStatus.accuracy.toFixed(1)} m (&gt;10 m). Use imagery corners or wait in open sky.</span>
            </div>
          )}

          <div className="grid-2" style={{ gap: 8 }}>
            {selectedUnits.slice(0, 6).map((u) => (
              <div key={u.id} style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)' }}>{u.shortLabel}</div>
                <div className="mono" style={{ fontSize: '0.92rem', fontWeight: 700 }}>
                  {formatNumber(metrics.sqFt / u.factorToSqFt, 4)}
                </div>
              </div>
            ))}
          </div>

          <hr style={{ border: 0, borderTop: '1px solid var(--border-subtle)', width: '100%', margin: 0 }} />

          <div className="stack" style={{ gap: 8 }}>
            <div className="field">
              <label htmlFor="map-plot-name">Plot Name</label>
              <input id="map-plot-name" className="input" placeholder="e.g. North Field Khesra 3118" value={plotName} onChange={(e) => setPlotName(e.target.value)} />
            </div>
            <div className="grid-2" style={{ gap: 8 }}>
              <div className="field">
                <label htmlFor="map-khata">Khata No</label>
                <input id="map-khata" className="input" placeholder="142" value={khataNo} onChange={(e) => setKhataNo(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="map-khesra">Khesra / Plot</label>
                <input id="map-khesra" className="input" placeholder="3118" value={khesraNo} onChange={(e) => setKhesraNo(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="map-mauza">Mouza / Village</label>
              <input id="map-mauza" className="input" placeholder="Village name" value={mauza} onChange={(e) => setMauza(e.target.value)} />
            </div>
          </div>

          <div className="stack" style={{ gap: 8, marginTop: 'auto' }}>
            <button type="button" className="btn btn-primary" disabled={points.length < 3 || metrics.selfIntersecting} onClick={handleSave}>
              <Save size={15} aria-hidden="true" /> Save to Map Cart
            </button>
            <button
              type="button"
              className="btn btn-terra"
              disabled={points.length < 3 || metrics.selfIntersecting}
              onClick={() => onOpenInBatwara(buildSavedPlot())}
            >
              <GitBranch size={15} aria-hidden="true" /> Open in Batwara CAD
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
