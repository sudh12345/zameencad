import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  ImagePlus,
  Layers,
  Lock,
  MapPin,
  MapPinPlus,
  Move,
  Redo2,
  RotateCcw,
  Route,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';
import { lengthUnitShort, localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import {
  EXACT_CONSTANTS,
  formatNumber,
  formatSplitBreakdown,
  getActiveAreaUnits,
  getActiveStandardBadge,
} from '../data/units';
import { areaUnitShort } from '../data/i18n';
import type { LatLngPoint, PreloadedNakshaOverlay, SavedMapPlot, UnitPreferences } from '../types';
import { exportPolygonsToDxf } from '../utils/dxf';
import { exportPlotsToGeoJson, parseGeoJsonPolygons } from '../utils/geojson';
import { calcLatLngPolygonMetrics } from '../utils/geometry';
import { compressImageFile } from '../utils/image';
import {
  buildOverlayTransform,
  clampOverlayOpacity,
  computeInitialOverlayBounds,
  NAKSHA_MAX_OPACITY,
  NAKSHA_MAX_ROTATION,
  NAKSHA_MIN_OPACITY,
  NAKSHA_MIN_ROTATION,
  normalizeOverlayBounds,
  normalizeOverlayRotation,
} from '../utils/nakshaOverlay';
import type { GeoBoundsBox } from '../utils/nakshaOverlay';
import { downloadTextFile, makeId } from '../utils/storage';

interface NakshaOverlayState {
  name: string;
  dataUrl: string;
  imgWidth: number;
  imgHeight: number;
  bounds: GeoBoundsBox;
  opacity: number;
  rotationDeg: number;
  visible: boolean;
  locked: boolean;
}

class RotatableImageOverlay extends L.Layer {
  private url: string;
  private geoBounds: L.LatLngBounds;
  private opacityVal: number;
  private rotationVal: number;
  private visibleVal: boolean;
  private paneName: string;
  private wrapEl: HTMLDivElement | null = null;
  private imgEl: HTMLImageElement | null = null;

  constructor(
    url: string,
    bounds: L.LatLngBounds,
    options: { opacity: number; rotationDeg: number; visible: boolean; pane: string }
  ) {
    super();
    this.url = url;
    this.geoBounds = bounds;
    this.opacityVal = options.opacity;
    this.rotationVal = options.rotationDeg;
    this.visibleVal = options.visible;
    this.paneName = options.pane;
  }

  onAdd(map: L.Map): this {
    const pane = map.getPane(this.paneName) ?? map.getPane('overlayPane');
    if (!pane) return this;

    const wrap = document.createElement('div');
    wrap.className = 'naksha-overlay-wrap';
    wrap.style.position = 'absolute';
    wrap.style.pointerEvents = 'none';
    wrap.style.overflow = 'visible';

    const img = document.createElement('img');
    img.src = this.url;
    img.alt = '';
    img.draggable = false;
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.display = 'block';
    img.style.pointerEvents = 'none';
    img.style.transformOrigin = 'center center';
    img.style.userSelect = 'none';

    wrap.append(img);
    pane.append(wrap);

    this.wrapEl = wrap;
    this.imgEl = img;
    this.applyStyles();
    this.resetPosition();

    map.on('viewreset zoomend moveend zoom', this.resetPosition, this);
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('viewreset zoomend moveend zoom', this.resetPosition, this);
    this.wrapEl?.remove();
    this.wrapEl = null;
    this.imgEl = null;
    return this;
  }

  updateState(bounds: L.LatLngBounds, opacity: number, rotationDeg: number, visible: boolean): void {
    this.geoBounds = bounds;
    this.opacityVal = opacity;
    this.rotationVal = rotationDeg;
    this.visibleVal = visible;
    this.applyStyles();
    this.resetPosition();
  }

  private applyStyles(): void {
    if (!this.wrapEl || !this.imgEl) return;
    this.wrapEl.style.display = this.visibleVal ? 'block' : 'none';
    this.imgEl.style.opacity = String(clampOverlayOpacity(this.opacityVal));
    this.imgEl.style.transform = buildOverlayTransform(this.rotationVal);
  }

  private resetPosition = (): void => {
    const map = this._map;
    if (!map || !this.wrapEl) return;
    const nw = map.latLngToLayerPoint(this.geoBounds.getNorthWest());
    const se = map.latLngToLayerPoint(this.geoBounds.getSouthEast());
    const w = Math.max(1, se.x - nw.x);
    const h = Math.max(1, se.y - nw.y);
    L.DomUtil.setPosition(this.wrapEl, nw);
    this.wrapEl.style.width = `${w}px`;
    this.wrapEl.style.height = `${h}px`;
  };
}

interface Props {
  lang: Lang;
  prefs: UnitPreferences;
  preloadedOverlay?: PreloadedNakshaOverlay | null;
  onConsumePreloadedOverlay?: () => void;
  onOpenSettings: () => void;
  onSavePlot: (plot: SavedMapPlot) => void;
  onOpenInBatwara: (plot: SavedMapPlot) => void;
  onLogHistory: (title: string, summary: string, result: string, areaSqFt?: number) => void;
  notify: (msg: string) => void;
}

type LayerMode = 'satellite' | 'hybrid' | 'street' | 'terrain';
type MapToolMode = 'plot' | 'edit' | 'distance' | 'marker';

const DEFAULT_CENTER: [number, number] = [25.5941, 85.1376]; // Patna, Bihar
const NAKSHA_PANE = 'nakshaOverlayPane';

export function SatelliteMap({
  lang,
  prefs,
  preloadedOverlay,
  onConsumePreloadedOverlay,
  onOpenSettings,
  onSavePlot,
  onOpenInBatwara,
  onLogHistory,
  notify,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nakshaInputRef = useRef<HTMLInputElement>(null);
  const geoJsonInputRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const markerGroupRef = useRef<L.LayerGroup | null>(null);
  const nakshaHandlesRef = useRef<L.LayerGroup | null>(null);
  const nakshaLayerRef = useRef<RotatableImageOverlay | null>(null);
  const nakshaUrlRef = useRef<string | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const userCircleRef = useRef<L.Circle | null>(null);

  const [layerMode, setLayerMode] = useState<LayerMode>('satellite');
  const [toolMode, setToolMode] = useState<MapToolMode>('plot');
  const [points, setPoints] = useState<LatLngPoint[]>([]);
  const [fieldMarkers, setFieldMarkers] = useState<LatLngPoint[]>([]);
  const [hoverCoord, setHoverCoord] = useState<LatLngPoint | null>(null);
  const [tileError, setTileError] = useState(false);
  const [redoStack, setRedoStack] = useState<LatLngPoint[][]>([]);
  const [historyStack, setHistoryStack] = useState<LatLngPoint[][]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [gpsStatus, setGpsStatus] = useState<{ state: 'ready' | 'locating' | 'live' | 'denied'; accuracy: number | null; warn: boolean }>({
    state: 'ready',
    accuracy: null,
    warn: false,
  });
  const [edgeUnit, setEdgeUnit] = useState<'ft' | 'm' | 'kadi'>('ft');
  const [plotName, setPlotName] = useState('');
  const [khataNo, setKhataNo] = useState('');
  const [khesraNo, setKhesraNo] = useState('');
  const [mauza, setMauza] = useState('');

  // Naksha overlay state
  const [nakshaOpen, setNakshaOpen] = useState(false);
  const [naksha, setNaksha] = useState<NakshaOverlayState | null>(null);
  const [nakshaLoading, setNakshaLoading] = useState(false);

  const toolModeRef = useRef<MapToolMode>(toolMode);
  const pointsRef = useRef<LatLngPoint[]>(points);
  const blockPlotClicksRef = useRef<boolean>(false);
  const nakshaRef = useRef<NakshaOverlayState | null>(naksha);
  const langRef = useRef<Lang>(lang);

  useEffect(() => {
    toolModeRef.current = toolMode;
  }, [toolMode]);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    nakshaRef.current = naksha;
    blockPlotClicksRef.current = Boolean(naksha && naksha.visible && !naksha.locked);
  }, [naksha]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  // Accept preloaded Naksha sheet sent from NakshaStudio
  useEffect(() => {
    if (!preloadedOverlay) return;
    const timer = window.setTimeout(() => {
      const map = mapRef.current;
      if (!map) return;
      const mb = map.getBounds();
      const initialBounds = computeInitialOverlayBounds(
        {
          south: mb.getSouth(),
          west: mb.getWest(),
          north: mb.getNorth(),
          east: mb.getEast(),
        },
        preloadedOverlay.width,
        preloadedOverlay.height,
        0.72
      );
      setNaksha({
        name: preloadedOverlay.name,
        dataUrl: preloadedOverlay.dataUrl,
        imgWidth: preloadedOverlay.width,
        imgHeight: preloadedOverlay.height,
        bounds: initialBounds,
        opacity: 0.55,
        rotationDeg: 0,
        visible: true,
        locked: false,
      });
      setNakshaOpen(true);
      onConsumePreloadedOverlay?.();
      notify(tr(langRef.current, 'nakshaLoaded'));
    }, 80);
    return () => window.clearTimeout(timer);
  }, [preloadedOverlay, onConsumePreloadedOverlay, notify]);

  const stdBadge = getActiveStandardBadge(prefs);
  const areaUnits = getActiveAreaUnits(prefs);
  const selectedUnits = areaUnits.filter((u) => prefs.selectedAreaUnitIds.includes(u.id));
  const metrics = useMemo(() => calcLatLngPolygonMetrics(points), [points]);

  const gpsLabel =
    gpsStatus.state === 'locating'
      ? tr(lang, 'mapLocating')
      : gpsStatus.state === 'denied'
        ? tr(lang, 'mapGpsDenied')
        : gpsStatus.state === 'live' && gpsStatus.accuracy !== null
          ? `LIVE • ±${gpsStatus.accuracy.toFixed(1)} m`
          : tr(lang, 'mapGpsReady');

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
    const pane = map.createPane(NAKSHA_PANE);
    pane.style.zIndex = '250'; // above tiles (200), below vector plots (400) & pins (600)
    pane.style.pointerEvents = 'none';

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: true, metric: true }).addTo(map);
    overlayGroupRef.current = L.layerGroup().addTo(map);
    markerGroupRef.current = L.layerGroup().addTo(map);
    nakshaHandlesRef.current = L.layerGroup().addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setHoverCoord({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (blockPlotClicksRef.current) return;
      if (toolModeRef.current === 'marker') {
        setFieldMarkers((prev) => [...prev, { lat: e.latlng.lat, lng: e.latlng.lng }]);
        return;
      }
      if (toolModeRef.current === 'edit') return;
      const next = [...pointsRef.current, { lat: e.latlng.lat, lng: e.latlng.lng }];
      setHistoryStack((h) => [...h.slice(-30), pointsRef.current]);
      setRedoStack([]);
      setPoints(next);
    });

    mapRef.current = map;
    return () => {
      nakshaLayerRef.current = null;
      nakshaUrlRef.current = null;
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

    let layer: L.TileLayer;
    if (layerMode === 'street') {
      layer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 20,
        attribution: '&copy; OpenStreetMap contributors',
      });
    } else if (layerMode === 'terrain') {
      layer = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: 'Map data: &copy; OpenStreetMap, SRTM | Style: &copy; OpenTopoMap',
      });
    } else {
      layer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 20,
          attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics',
        }
      );
      if (layerMode === 'hybrid') {
        labelsLayerRef.current = L.tileLayer(
          'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          { maxZoom: 20, opacity: 0.9 }
        ).addTo(map);
      }
    }
    layer.on('tileerror', () => setTileError(true));
    layer.on('load', () => setTileError(false));
    layer.addTo(map);
    baseLayerRef.current = layer;
    baseLayerRef.current.bringToBack();
  }, [layerMode]);

  // Render dropped field reference markers
  useEffect(() => {
    const grp = markerGroupRef.current;
    if (!grp) return;
    grp.clearLayers();
    fieldMarkers.forEach((m, idx) => {
      const marker = L.marker([m.lat, m.lng], {
        draggable: toolMode === 'edit',
        icon: L.divIcon({
          className: '',
          html: `<div class="map-marker-pin"><span>M${idx + 1}</span></div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 24],
        }),
      }).bindTooltip(`M${idx + 1}: ${m.lat.toFixed(6)}, ${m.lng.toFixed(6)}`);
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        setFieldMarkers((prev) => prev.map((item, i) => (i === idx ? { lat: ll.lat, lng: ll.lng } : item)));
      });
      marker.addTo(grp);
    });
  }, [fieldMarkers, toolMode]);

  // Synchronize rotatable Mauza Naksha image overlay & SW/NE alignment handles
  useEffect(() => {
    const map = mapRef.current;
    const handlesGroup = nakshaHandlesRef.current;
    if (!map || !handlesGroup) return;

    handlesGroup.clearLayers();

    if (!naksha) {
      if (nakshaLayerRef.current) {
        map.removeLayer(nakshaLayerRef.current);
        nakshaLayerRef.current = null;
        nakshaUrlRef.current = null;
      }
      return;
    }

    const bounds = L.latLngBounds([naksha.bounds.south, naksha.bounds.west], [naksha.bounds.north, naksha.bounds.east]);

    if (!nakshaLayerRef.current || nakshaUrlRef.current !== naksha.dataUrl) {
      if (nakshaLayerRef.current) map.removeLayer(nakshaLayerRef.current);
      nakshaLayerRef.current = new RotatableImageOverlay(naksha.dataUrl, bounds, {
        opacity: naksha.opacity,
        rotationDeg: naksha.rotationDeg,
        visible: naksha.visible,
        pane: NAKSHA_PANE,
      }).addTo(map);
      nakshaUrlRef.current = naksha.dataUrl;
    } else {
      nakshaLayerRef.current.updateState(bounds, naksha.opacity, naksha.rotationDeg, naksha.visible);
    }

    if (naksha.visible && !naksha.locked) {
      const rect = L.rectangle(bounds, {
        color: '#d96b27',
        weight: 2,
        dashArray: '6 5',
        fill: false,
        interactive: false,
        pane: NAKSHA_PANE,
      }).addTo(handlesGroup);

      const swMarker = L.marker([naksha.bounds.south, naksha.bounds.west], {
        draggable: true,
        zIndexOffset: 900,
        icon: L.divIcon({
          className: '',
          html: `<div class="naksha-corner-pin" title="${tr(langRef.current, 'nakshaSW')}">SW</div>`,
          iconSize: [34, 24],
          iconAnchor: [17, 12],
        }),
      }).addTo(handlesGroup);

      const neMarker = L.marker([naksha.bounds.north, naksha.bounds.east], {
        draggable: true,
        zIndexOffset: 900,
        icon: L.divIcon({
          className: '',
          html: `<div class="naksha-corner-pin" title="${tr(langRef.current, 'nakshaNE')}">NE</div>`,
          iconSize: [34, 24],
          iconAnchor: [17, 12],
        }),
      }).addTo(handlesGroup);

      const syncLivePreview = () => {
        const cur = nakshaRef.current;
        if (!cur || !nakshaLayerRef.current) return;
        const norm = normalizeOverlayBounds(swMarker.getLatLng(), neMarker.getLatLng());
        const lb = L.latLngBounds([norm.south, norm.west], [norm.north, norm.east]);
        rect.setBounds(lb);
        nakshaLayerRef.current.updateState(lb, cur.opacity, cur.rotationDeg, cur.visible);
      };

      const commitCorners = () => {
        const norm = normalizeOverlayBounds(swMarker.getLatLng(), neMarker.getLatLng());
        setNaksha((prev) => (prev ? { ...prev, bounds: norm } : null));
      };

      swMarker.on('drag', syncLivePreview);
      neMarker.on('drag', syncLivePreview);
      swMarker.on('dragend', commitCorners);
      neMarker.on('dragend', commitCorners);
    }
  }, [naksha, lang]);

  // Plot polygons, edge measurements, and draggable corner pins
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
        const unitLabel = lengthUnitShort(edgeUnit, lang, edgeUnit);
        const val =
          edgeUnit === 'm'
            ? `${formatNumber(dM, 1)} ${unitLabel}`
            : edgeUnit === 'kadi'
              ? `${formatNumber((dM * EXACT_CONSTANTS.FT_PER_M) / EXACT_CONSTANTS.FT_PER_KADI, 1)} ${unitLabel}`
              : `${formatNumber(dM * EXACT_CONSTANTS.FT_PER_M, 1)} ${unitLabel}`;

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
          html: `<div class="map-pin-icon" title="${idx + 1}">${idx + 1}</div>`,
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
  }, [points, toolMode, metrics, edgeUnit, lang]);

  const handleUploadNaksha = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const map = mapRef.current;
    if (!map) return;

    setNakshaLoading(true);
    try {
      const compressed = await compressImageFile(file, 2048, 0.86, 'preserve-png');
      const mb = map.getBounds();
      const initialBounds = computeInitialOverlayBounds(
        {
          south: mb.getSouth(),
          west: mb.getWest(),
          north: mb.getNorth(),
          east: mb.getEast(),
        },
        compressed.width,
        compressed.height,
        0.72
      );
      setNaksha({
        name: file.name,
        dataUrl: compressed.dataUrl,
        imgWidth: compressed.width,
        imgHeight: compressed.height,
        bounds: initialBounds,
        opacity: 0.55,
        rotationDeg: 0,
        visible: true,
        locked: false,
      });
      setNakshaOpen(true);
      notify(tr(lang, 'nakshaLoaded'));
    } catch {
      notify(tr(lang, 'nakshaDecodeErr'));
    } finally {
      setNakshaLoading(false);
    }
  };

  const handleFitNakshaToView = () => {
    const map = mapRef.current;
    if (!map || !naksha) return;
    const mb = map.getBounds();
    setNaksha({
      ...naksha,
      bounds: computeInitialOverlayBounds(
        {
          south: mb.getSouth(),
          west: mb.getWest(),
          north: mb.getNorth(),
          east: mb.getEast(),
        },
        naksha.imgWidth,
        naksha.imgHeight,
        0.72
      ),
    });
  };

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
      notify(tr(lang, 'mapGeoUnavailable'));
      return;
    }
    setGpsStatus({ state: 'locating', accuracy: null, warn: false });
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
        setGpsStatus({
          state: 'live',
          accuracy,
          warn: accuracy > 10,
        });
      },
      () => {
        setGpsStatus({ state: 'denied', accuracy: null, warn: true });
        notify(tr(lang, 'mapGeoUnavailable'));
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
        notify(tr(lang, 'mapSearchNone'));
        return;
      }
      mapRef.current.flyTo([Number(data[0].lat), Number(data[0].lon)], 17);
      notify(`${data[0].display_name.split(',')[0]}`);
    } catch {
      notify(tr(lang, 'mapSearchOffline'));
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
    notify(tr(lang, 'mapDemoPlaced'));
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
      notify(tr(lang, 'mapNeedPoints'));
      return;
    }
    const p = buildSavedPlot();
    onSavePlot(p);
    onLogHistory(tr(lang, 'mapTitle'), `${points.length} pts (${p.name})`, formatSplitBreakdown(p.areaSqFt, prefs), p.areaSqFt);
    notify(tr(lang, 'mapSavedPlot'));
  };

  const handleExportGeoJson = () => {
    if (points.length < 3) {
      notify(tr(lang, 'mapNeedPoints'));
      return;
    }
    const fc = exportPlotsToGeoJson([buildSavedPlot()]);
    downloadTextFile(
      `${(khesraNo || plotName || 'zameencad_plot').replaceAll(/\s+/g, '_')}.geojson`,
      JSON.stringify(fc, null, 2),
      'application/geo+json'
    );
    notify(tr(lang, 'geoJsonExported'));
  };

  const handleExportDxf = () => {
    if (points.length < 3 || metrics.localFt.length < 3) {
      notify(tr(lang, 'mapNeedPoints'));
      return;
    }
    const dxf = exportPolygonsToDxf(
      [
        {
          name: khesraNo || plotName || 'PLOT',
          layer: 'GIS_PLOT',
          points: metrics.localFt,
          closed: true,
          areaLabel: `${formatNumber(metrics.sqFt, 1)} sqft`,
          colorIndex: 3,
        },
      ],
      'ft'
    );
    downloadTextFile(
      `${(khesraNo || plotName || 'zameencad_plot').replaceAll(/\s+/g, '_')}.dxf`,
      dxf,
      'application/dxf'
    );
    notify(tr(lang, 'batDxfExported'));
  };

  const handleImportGeoJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = typeof reader.result === 'string' ? parseGeoJsonPolygons(reader.result) : [];
      if (parsed.length === 0) {
        notify(tr(lang, 'geoJsonEmpty'));
        return;
      }
      const first = parsed[0];
      commitPoints(first.coordinates);
      if (first.name) setPlotName(first.name);
      mapRef.current?.fitBounds(
        L.latLngBounds(first.coordinates.map((p) => [p.lat, p.lng] as [number, number])),
        { padding: [60, 60], maxZoom: 19 }
      );
      notify(`${tr(lang, 'geoJsonImported')} (${first.coordinates.length} pts)`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'mapTitle')}</h1>
          <p>{tr(lang, 'mapDesc')}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={() => geoJsonInputRef.current?.click()}>
            <Upload size={14} aria-hidden="true" /> {tr(lang, 'importGeoJson')}
          </button>
          <input ref={geoJsonInputRef} type="file" accept=".geojson,.json" hidden onChange={handleImportGeoJson} />
          <button type="button" className="btn btn-sm" onClick={loadSampleFieldOnMap}>
            {tr(lang, 'mapDropDemo')}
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
                aria-label={tr(lang, 'mapSearchPlaceholder')}
                placeholder={tr(lang, 'mapSearchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm" style={{ borderRadius: 999, minBlockSize: 28, padding: '2px 10px' }}>
                {tr(lang, 'go')}
              </button>
            </form>

            <div className="row" style={{ gap: 6 }}>
              <span className={`gps-pill${gpsStatus.warn ? ' warn' : ''}`}>
                <Crosshair size={13} aria-hidden="true" /> {gpsLabel}
              </span>
              <button
                type="button"
                className="gps-pill"
                onClick={() =>
                  setLayerMode((m) =>
                    m === 'satellite' ? 'hybrid' : m === 'hybrid' ? 'street' : m === 'street' ? 'terrain' : 'satellite'
                  )
                }
              >
                <Layers size={13} aria-hidden="true" />
                {layerMode === 'satellite'
                  ? tr(lang, 'mapLayerSatellite')
                  : layerMode === 'hybrid'
                    ? tr(lang, 'mapLayerHybrid')
                    : layerMode === 'street'
                      ? tr(lang, 'mapLayerStreet')
                      : tr(lang, 'mapLayerTerrain')}
              </button>
              <button type="button" className="gps-pill" onClick={handleLocate}>
                {tr(lang, 'mapLocateMe')}
              </button>
            </div>
          </div>

          {tileError && (
            <div className="map-status-banner" role="status">
              <AlertTriangle size={12} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
              {tr(lang, 'mapTileWarn')}
            </div>
          )}

          {hoverCoord && (
            <div className="map-coord-pill" aria-hidden="true">
              {hoverCoord.lat.toFixed(6)}, {hoverCoord.lng.toFixed(6)}
              {fieldMarkers.length > 0 ? ` · ${fieldMarkers.length} M` : ''}
            </div>
          )}

          <input
            ref={nakshaInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleUploadNaksha}
          />

          <div ref={containerRef} className="map-container" aria-label={tr(lang, 'mapTitle')} />

          {naksha && naksha.visible && !naksha.locked && (
            <div className="naksha-mode-pill" role="status">
              <Move size={13} aria-hidden="true" />
              <span>{tr(lang, 'nakshaAdjustNote')}</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ minBlockSize: 26, padding: '2px 10px', borderRadius: 999 }}
                onClick={() => setNaksha((prev) => (prev ? { ...prev, locked: true } : null))}
              >
                <Lock size={12} aria-hidden="true" /> {tr(lang, 'nakshaLock')}
              </button>
            </div>
          )}

          <div className="map-bottom-toolbar" role="toolbar" aria-label="Map measurement tools">
            <button type="button" className="map-tool-btn" onClick={handleUndo} disabled={historyStack.length === 0} title={tr(lang, 'undo')} aria-label={tr(lang, 'undo')}>
              <Undo2 size={15} aria-hidden="true" />
            </button>
            <button type="button" className="map-tool-btn" onClick={handleRedo} disabled={redoStack.length === 0} title={tr(lang, 'redo')} aria-label={tr(lang, 'redo')}>
              <Redo2 size={15} aria-hidden="true" />
            </button>
            <span role="separator" aria-orientation="vertical" style={{ width: 1, height: 22, background: 'var(--border-subtle)' }} />
            <button type="button" className="map-tool-btn" aria-pressed={toolMode === 'plot'} onClick={() => setToolMode('plot')}>
              <MapPinPlus size={15} aria-hidden="true" /> {tr(lang, 'mapToolPlot')}
            </button>
            <button type="button" className="map-tool-btn" aria-pressed={toolMode === 'edit'} onClick={() => setToolMode('edit')}>
              <Move size={15} aria-hidden="true" /> {tr(lang, 'mapToolEdit')}
            </button>
            <button type="button" className="map-tool-btn" aria-pressed={toolMode === 'distance'} onClick={() => setToolMode('distance')}>
              <Route size={15} aria-hidden="true" /> {tr(lang, 'mapToolDistance')}
            </button>
            <button type="button" className="map-tool-btn" aria-pressed={toolMode === 'marker'} onClick={() => setToolMode('marker')}>
              <MapPin size={15} aria-hidden="true" /> {tr(lang, 'mapToolMarker')}
            </button>
            <button
              type="button"
              className="map-tool-btn"
              aria-pressed={nakshaOpen || Boolean(naksha)}
              onClick={() => setNakshaOpen((o) => !o)}
              title={tr(lang, 'nakshaTitle')}
            >
              <ImagePlus size={15} aria-hidden="true" /> {tr(lang, 'nakshaBtn')}
            </button>
            <button
              type="button"
              className="map-tool-btn"
              onClick={() => setEdgeUnit((u) => (u === 'ft' ? 'm' : u === 'm' ? 'kadi' : 'ft'))}
            >
              {edgeUnit.toUpperCase()}
            </button>
            <button
              type="button"
              className="map-tool-btn"
              disabled={points.length === 0 && fieldMarkers.length === 0}
              onClick={() => {
                commitPoints([]);
                setFieldMarkers([]);
              }}
              title={tr(lang, 'mapToolClear')}
              aria-label={tr(lang, 'mapToolClear')}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <aside className="card stack" aria-label={tr(lang, 'mapPolygonArea')}>
          <div>
            <span className="badge">
              {toolMode === 'distance' ? tr(lang, 'mapOpenPath') : tr(lang, 'mapPolygonArea')} · {points.length} pts
            </span>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--brand-primary)', marginTop: 8 }}>
              {toolMode === 'distance'
                ? `${formatNumber(metrics.openPathFt, 2)} ${lengthUnitShort('ft', lang, 'ft')}`
                : prefs.splitMode
                  ? localizeBreakdown(formatSplitBreakdown(metrics.sqFt, prefs), lang)
                  : `${formatNumber(metrics.sqFt, 2)} ${tr(lang, 'sqft')}`}
            </div>
            <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              {toolMode === 'distance'
                ? `${tr(lang, 'mapOpenPathLabel')}: ${formatNumber(metrics.openPathM, 1)} ${lengthUnitShort('m', lang, 'm')} · ${formatNumber(metrics.openPathFt / EXACT_CONSTANTS.FT_PER_KADI, 1)} ${lengthUnitShort('kadi', lang, 'kadi')}`
                : `${tr(lang, 'perimeter')}: ${formatNumber(metrics.perimeterFt, 1)} ${lengthUnitShort('ft', lang, 'ft')} (${formatNumber(metrics.perimeterM, 1)} ${lengthUnitShort('m', lang, 'm')})`}
            </div>
          </div>

          {metrics.selfIntersecting && toolMode !== 'distance' && (
            <div className="alert alert-error">
              <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>{tr(lang, 'mapBowtieWarn')}</span>
            </div>
          )}

          {gpsStatus.warn && gpsStatus.accuracy !== null && (
            <div className="alert alert-warn">
              <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>{tr(lang, 'mapGpsWarn')} (±{gpsStatus.accuracy.toFixed(1)} m)</span>
            </div>
          )}

          {/* Mauza Naksha Overlay Controls */}
          <div className="naksha-panel stack" style={{ gap: 8 }}>
            <div className="row-between">
              <strong style={{ fontSize: '0.84rem', color: 'var(--brand-primary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ImagePlus size={14} aria-hidden="true" /> {tr(lang, 'nakshaTitle')}
              </strong>
              <button
                type="button"
                className="btn btn-sm"
                style={{ minBlockSize: 26, padding: '2px 8px', fontSize: '0.74rem' }}
                onClick={() => setNakshaOpen((v) => !v)}
              >
                {nakshaOpen ? tr(lang, 'nakshaHide') : tr(lang, 'nakshaShow')}
              </button>
            </div>

            {(nakshaOpen || naksha) && (
              <>
                {!naksha ? (
                  <>
                    <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {tr(lang, 'nakshaHint')}
                    </p>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={nakshaLoading}
                      onClick={() => nakshaInputRef.current?.click()}
                    >
                      <ImagePlus size={14} aria-hidden="true" />
                      {nakshaLoading ? tr(lang, 'loadingModule') : tr(lang, 'nakshaUpload')}
                    </button>
                  </>
                ) : (
                  <div className="stack" style={{ gap: 8 }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {naksha.name}
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ flex: 1, minBlockSize: 30, padding: '3px 8px' }}
                        aria-pressed={naksha.visible}
                        onClick={() => setNaksha({ ...naksha, visible: !naksha.visible })}
                      >
                        {naksha.visible ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                        {naksha.visible ? tr(lang, 'nakshaHide') : tr(lang, 'nakshaShow')}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm${!naksha.locked ? ' btn-terra' : ' btn-primary'}`}
                        style={{ flex: 1, minBlockSize: 30, padding: '3px 8px' }}
                        onClick={() => setNaksha({ ...naksha, locked: !naksha.locked })}
                      >
                        {naksha.locked ? <Unlock size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
                        {naksha.locked ? tr(lang, 'nakshaAdjust') : tr(lang, 'nakshaLock')}
                      </button>
                    </div>

                    <div className="field" style={{ gap: 2 }}>
                      <label htmlFor="naksha-opacity" className="row-between" style={{ fontSize: '0.74rem' }}>
                        <span>{tr(lang, 'nakshaOpacity')}</span>
                        <span className="mono">{Math.round(naksha.opacity * 100)}%</span>
                      </label>
                      <input
                        id="naksha-opacity"
                        type="range"
                        min={Math.round(NAKSHA_MIN_OPACITY * 100)}
                        max={Math.round(NAKSHA_MAX_OPACITY * 100)}
                        step="5"
                        value={Math.round(naksha.opacity * 100)}
                        onChange={(e) =>
                          setNaksha({ ...naksha, opacity: clampOverlayOpacity(Number(e.target.value) / 100) })
                        }
                        style={{ width: '100%', accentColor: 'var(--brand-primary)' }}
                      />
                    </div>

                    <div className="field" style={{ gap: 2 }}>
                      <label htmlFor="naksha-rotation" className="row-between" style={{ fontSize: '0.74rem' }}>
                        <span>{tr(lang, 'nakshaRotation')}</span>
                        <span className="mono">{naksha.rotationDeg}°</span>
                      </label>
                      <input
                        id="naksha-rotation"
                        type="range"
                        min={NAKSHA_MIN_ROTATION}
                        max={NAKSHA_MAX_ROTATION}
                        step="0.5"
                        value={naksha.rotationDeg}
                        onChange={(e) =>
                          setNaksha({ ...naksha, rotationDeg: normalizeOverlayRotation(Number(e.target.value)) })
                        }
                        style={{ width: '100%', accentColor: 'var(--brand-primary)' }}
                      />
                    </div>

                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ minBlockSize: 28, padding: '2px 8px', fontSize: '0.74rem' }}
                        onClick={handleFitNakshaToView}
                      >
                        {tr(lang, 'nakshaFitView')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ minBlockSize: 28, padding: '2px 8px', fontSize: '0.74rem' }}
                        onClick={() => setNaksha({ ...naksha, rotationDeg: 0 })}
                      >
                        <RotateCcw size={11} aria-hidden="true" /> {tr(lang, 'nakshaResetRot')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ minBlockSize: 28, padding: '2px 8px', fontSize: '0.74rem' }}
                        onClick={() => nakshaInputRef.current?.click()}
                      >
                        <ImagePlus size={11} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ minBlockSize: 28, padding: '2px 8px', fontSize: '0.74rem', marginLeft: 'auto' }}
                        aria-label={tr(lang, 'nakshaRemove')}
                        onClick={() => {
                          setNaksha(null);
                          notify(tr(lang, 'nakshaRemoved'));
                        }}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>

                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                      {naksha.locked ? tr(lang, 'nakshaLockedNote') : tr(lang, 'nakshaAdjustNote')}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="grid-2" style={{ gap: 8 }}>
            {selectedUnits.slice(0, 6).map((u) => (
              <div key={u.id} style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  {areaUnitShort(u.id, lang, u.shortLabel)}
                </div>
                <div className="mono" style={{ fontSize: '0.92rem', fontWeight: 700 }}>
                  {formatNumber(metrics.sqFt / u.factorToSqFt, 4)}
                </div>
              </div>
            ))}
          </div>

          <hr style={{ border: 0, borderTop: '1px solid var(--border-subtle)', width: '100%', margin: 0 }} />

          <div className="stack" style={{ gap: 8 }}>
            <div className="field">
              <label htmlFor="map-plot-name">{tr(lang, 'mapPlotName')}</label>
              <input id="map-plot-name" className="input" placeholder={tr(lang, 'mapPlotNamePh')} value={plotName} onChange={(e) => setPlotName(e.target.value)} />
            </div>
            <div className="grid-2" style={{ gap: 8 }}>
              <div className="field">
                <label htmlFor="map-khata">{tr(lang, 'khataNo')}</label>
                <input id="map-khata" className="input" placeholder="142" value={khataNo} onChange={(e) => setKhataNo(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="map-khesra">{tr(lang, 'plotNo')}</label>
                <input id="map-khesra" className="input" placeholder="3118" value={khesraNo} onChange={(e) => setKhesraNo(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="map-mauza">{tr(lang, 'mouza')}</label>
              <input id="map-mauza" className="input" placeholder={tr(lang, 'mapVillagePh')} value={mauza} onChange={(e) => setMauza(e.target.value)} />
            </div>
          </div>

          <div className="stack" style={{ gap: 8, marginTop: 'auto' }}>
            <button type="button" className="btn btn-primary" disabled={points.length < 3 || metrics.selfIntersecting} onClick={handleSave}>
              <Save size={15} aria-hidden="true" /> {tr(lang, 'saveToCart')}
            </button>
            <button
              type="button"
              className="btn btn-terra"
              disabled={points.length < 3 || metrics.selfIntersecting}
              onClick={() => onOpenInBatwara(buildSavedPlot())}
            >
              <GitBranch size={15} aria-hidden="true" /> {tr(lang, 'openInBatwara')}
            </button>
            <div className="grid-2" style={{ gap: 6 }}>
              <button type="button" className="btn btn-sm" disabled={points.length < 3} onClick={handleExportGeoJson}>
                <Download size={13} aria-hidden="true" /> GeoJSON
              </button>
              <button type="button" className="btn btn-sm" disabled={points.length < 3} onClick={handleExportDxf}>
                <Download size={13} aria-hidden="true" /> DXF
              </button>
            </div>
            <p className="muted-note" style={{ fontSize: '0.72rem', lineHeight: 1.35 }}>
              {tr(lang, 'mapOfflineNote')}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
