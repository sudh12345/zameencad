import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileText,
  FileUp,
  GitBranch,
  Hand,
  MapPinPlus,
  Maximize2,
  Redo2,
  RotateCcw,
  RotateCw,
  Route,
  Ruler,
  Satellite,
  Save,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { areaUnitShort, lengthUnitLabel, lengthUnitShort, localizeBreakdown, tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import {
  formatNumber,
  formatSplitBreakdown,
  getActiveAreaUnits,
  getActiveLengthUnits,
  getActiveStandardBadge,
  getLengthFactorToFt,
} from '../data/units';
import type { Point2D, PreloadedNakshaOverlay, SavedMapPlot, UnitPreferences } from '../types';
import { polygonCentroid2D } from '../utils/geometry';
import {
  clearNakshaSession,
  loadNakshaDoc,
  loadNakshaState,
  saveNakshaDoc,
  saveNakshaState,
} from '../utils/idb';
import type { PersistedNakshaDoc, PersistedNakshaTracedPlot } from '../utils/idb';
import { computeScaledDimensions } from '../utils/image';
import {
  BIHAR_NAKSHA_SCALE_PRESETS,
  calcNakshaDocMetrics,
  calibrateScaleFromTwoPoints,
  computeViewportRenderScale,
  createPresetPageScale,
  DEFAULT_NAKSHA_PRESET_ID,
  displayToDoc,
  docToDisplay,
  getNakshaScalePreset,
  getPageScaleForIndex,
  getRotatedSize,
} from '../utils/nakshaScale';
import type { NakshaPageScale, NakshaScalePresetId, SheetRotation } from '../utils/nakshaScale';
import { makeId } from '../utils/storage';
import { AppDialog } from './AppDialog';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type NakshaToolMode = 'pan' | 'plot' | 'distance' | 'calibrate';

const PLOT_COLORS = ['#145c43', '#d96b27', '#2563eb', '#be185d', '#0d9488', '#b45309'];
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 14;
const HD_ZOOM_THRESHOLD = 1.5;

interface ActiveDoc {
  kind: 'pdf' | 'image';
  name: string;
  mimeType: string;
  pageCount: number;
  bytes: ArrayBuffer;
  pdfDoc?: pdfjsLib.PDFDocumentProxy;
  loadingTask?: pdfjsLib.PDFDocumentLoadingTask;
  imageEl?: HTMLImageElement;
  imageUrl?: string;
}

interface Props {
  lang: Lang;
  prefs: UnitPreferences;
  onSavePlot: (plot: SavedMapPlot) => void;
  onOpenInBatwara: (plot: SavedMapPlot) => void;
  onAddNakshaPlotToReport: (plot: SavedMapPlot, snapshotDataUrl?: string) => void;
  onSendToSatelliteOverlay: (overlay: PreloadedNakshaOverlay) => void;
  onLogHistory: (title: string, summary: string, result: string, areaSqFt?: number) => void;
  notify: (msg: string) => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function NakshaStudio({
  lang,
  prefs,
  onSavePlot,
  onOpenInBatwara,
  onAddNakshaPlotToReport,
  onSendToSatelliteOverlay,
  onLogHistory,
  notify,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const hiResCanvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const activeRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const hiResRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const hiResTimerRef = useRef<number | null>(null);
  const activeDocRef = useRef<ActiveDoc | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number; pan: Point2D; mid: Point2D } | null>(null);
  const panStartRef = useRef<{ clientX: number; clientY: number; pan: Point2D } | null>(null);
  const dragVertexRef = useRef<number | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [doc, setDoc] = useState<ActiveDoc | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [sendingOverlay, setSendingOverlay] = useState(false);
  const [exportingSnap, setExportingSnap] = useState(false);

  const [currentPage, setCurrentPage] = useState(0);
  const [docSize, setDocSize] = useState<{ w: number; h: number }>({ w: 1984, h: 2395 });
  const [pageNativeRotation, setPageNativeRotation] = useState(0);
  const [rotations, setRotations] = useState<Record<number, SheetRotation>>({});
  const [pageScales, setPageScales] = useState<Record<number, NakshaPageScale>>({});
  const [tracedPlots, setTracedPlots] = useState<PersistedNakshaTracedPlot[]>([]);

  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 800, h: 560 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point2D>({ x: 0, y: 0 });
  const [hdActive, setHdActive] = useState(false);

  const [tool, setTool] = useState<NakshaToolMode>('plot');
  const [edgeUnit, setEdgeUnit] = useState<'ft' | 'kadi' | 'jarib' | 'm' | 'laggi'>('ft');
  const [activePoints, setActivePoints] = useState<Point2D[]>([]);
  const [undoStack, setUndoStack] = useState<Point2D[][]>([]);
  const [redoStack, setRedoStack] = useState<Point2D[][]>([]);

  const [calPoints, setCalPoints] = useState<Point2D[]>([]);
  const [calDialogOpen, setCalDialogOpen] = useState(false);
  const [calLenInput, setCalLenInput] = useState('10');
  const [calUnitId, setCalUnitId] = useState('jarib');

  const [plotName, setPlotName] = useState('');
  const [khesraNo, setKhesraNo] = useState('');
  const [touchLoupe, setTouchLoupe] = useState<{ screenX: number; screenY: number; docPt: Point2D } | null>(null);

  const sheetRotation: SheetRotation = rotations[currentPage] ?? 0;
  const activeScale = getPageScaleForIndex(
    pageScales,
    currentPage,
    doc?.kind ?? 'pdf',
    DEFAULT_NAKSHA_PRESET_ID
  );
  const dispDocSize = useMemo(
    () => getRotatedSize(docSize.w, docSize.h, sheetRotation),
    [docSize.w, docSize.h, sheetRotation]
  );

  // Base fit-to-screen scale inside stage
  const fitScale = useMemo(() => {
    const pad = 20;
    const availW = Math.max(200, stageSize.w - pad * 2);
    const availH = Math.max(200, stageSize.h - pad * 2);
    return Math.min(availW / Math.max(1, dispDocSize.width), availH / Math.max(1, dispDocSize.height));
  }, [stageSize.w, stageSize.h, dispDocSize.width, dispDocSize.height]);

  const baseCssW = Math.max(1, dispDocSize.width * fitScale);
  const baseCssH = Math.max(1, dispDocSize.height * fitScale);

  const metrics = useMemo(
    () => calcNakshaDocMetrics(activePoints, activeScale.feetPerDocUnit),
    [activePoints, activeScale.feetPerDocUnit]
  );

  const stdBadge = getActiveStandardBadge(prefs);
  const areaUnits = getActiveAreaUnits(prefs);
  const selectedUnits = areaUnits.filter((u) => prefs.selectedAreaUnitIds.includes(u.id));
  const lengthUnits = getActiveLengthUnits(prefs);
  const edgeUnitFactorToFt = getLengthFactorToFt(edgeUnit, prefs);
  const edgeUnitShortLabel = lengthUnitShort(edgeUnit, lang, edgeUnit);

  const currentPageTraced = useMemo(
    () => tracedPlots.filter((p) => p.pageIndex === currentPage),
    [tracedPlots, currentPage]
  );

  // Helper to convert ActiveDoc cleanup safely
  const cleanupDoc = (old: ActiveDoc | null) => {
    if (!old) return;
    activeRenderTaskRef.current?.cancel();
    hiResRenderTaskRef.current?.cancel();
    if (old.pdfDoc) void old.pdfDoc.cleanup();
    if (old.loadingTask) void old.loadingTask.destroy();
    if (old.imageUrl) URL.revokeObjectURL(old.imageUrl);
  };

  useEffect(() => {
    activeDocRef.current = doc;
  }, [doc]);

  useEffect(() => {
    return () => {
      if (hiResTimerRef.current !== null) window.clearTimeout(hiResTimerRef.current);
      cleanupDoc(activeDocRef.current);
    };
  }, []);

  // Track stage dimensions via ResizeObserver
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setStageSize({ w: r.width, h: r.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc]);

  const openPersistedDoc = useCallback(
    async (persisted: PersistedNakshaDoc): Promise<ActiveDoc> => {
      if (persisted.kind === 'pdf') {
        const loadingTask = pdfjsLib.getDocument({ data: persisted.bytes.slice(0) });
        const pdfDoc = await loadingTask.promise;
        return {
          kind: 'pdf',
          name: persisted.name,
          mimeType: persisted.mimeType || 'application/pdf',
          pageCount: pdfDoc.numPages,
          bytes: persisted.bytes,
          pdfDoc,
          loadingTask,
        };
      }
      const blob = new Blob([persisted.bytes], { type: persisted.mimeType || 'image/png' });
      const imageUrl = URL.createObjectURL(blob);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => {
          URL.revokeObjectURL(imageUrl);
          reject(new Error('Image decode failed'));
        };
        el.src = imageUrl;
      });
      return {
        kind: 'image',
        name: persisted.name,
        mimeType: persisted.mimeType || 'image/png',
        pageCount: 1,
        bytes: persisted.bytes,
        imageEl: img,
        imageUrl,
      };
    },
    []
  );

  // Hydrate last opened Naksha document & state from IndexedDB on mount
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedDoc, savedState] = await Promise.all([loadNakshaDoc(), loadNakshaState()]);
        if (!active) return;
        if (savedDoc) {
          const opened = await openPersistedDoc(savedDoc);
          if (!active) {
            cleanupDoc(opened);
            return;
          }
          setDoc(opened);
          if (savedState) {
            const safePage = clamp(savedState.currentPage || 0, 0, Math.max(0, opened.pageCount - 1));
            setCurrentPage(safePage);
            setRotations(savedState.rotations ?? {});
            setPageScales(savedState.pageScales ?? {});
            setTracedPlots(Array.isArray(savedState.tracedPlots) ? savedState.tracedPlots : []);
          }
          notify(tr(lang, 'nsRestoredDoc'));
        }
      } catch {
        // Ignore broken persisted session cleanly
      } finally {
        if (active) setSessionHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPersistedDoc]);

  // Persist session metadata (current page, rotations, per-page scales, traced plots)
  useEffect(() => {
    if (!sessionHydrated || !doc) return;
    void saveNakshaState({
      currentPage,
      rotations,
      pageScales,
      tracedPlots,
    });
  }, [sessionHydrated, doc, currentPage, rotations, pageScales, tracedPlots]);

  // Load page natural dimensions & render fit-to-screen base canvas
  useEffect(() => {
    const canvas = baseCanvasRef.current;
    if (!doc || !canvas) return;

    let cancelled = false;
    setHdActive(false);

    (async () => {
      if (doc.kind === 'pdf' && doc.pdfDoc) {
        const page = await doc.pdfDoc.getPage(currentPage + 1);
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1 });
        setDocSize({ w: baseVp.width, h: baseVp.height });
        setPageNativeRotation(page.rotate || 0);

        const disp = getRotatedSize(baseVp.width, baseVp.height, sheetRotation);
        const pad = 20;
        const fScale = Math.min(
          Math.max(200, stageSize.w - pad * 2) / Math.max(1, disp.width),
          Math.max(200, stageSize.h - pad * 2) / Math.max(1, disp.height)
        );
        const cssW = Math.max(1, disp.width * fScale);
        const cssH = Math.max(1, disp.height * fScale);
        const dpr = Math.min(window.devicePixelRatio || 1, 2, 1800 / Math.max(cssW, cssH));

        canvas.width = Math.max(1, Math.round(cssW * dpr));
        canvas.height = Math.max(1, Math.round(cssH * dpr));

        activeRenderTaskRef.current?.cancel();
        const vp = page.getViewport({
          scale: fScale * dpr,
          rotation: (page.rotate || 0) + sheetRotation,
        });
        const task = page.render({ canvas, viewport: vp });
        activeRenderTaskRef.current = task;
        try {
          await task.promise;
        } catch {
          // Render cancelled — safe to ignore
        }
      } else if (doc.kind === 'image' && doc.imageEl) {
        const iw = doc.imageEl.naturalWidth || doc.imageEl.width;
        const ih = doc.imageEl.naturalHeight || doc.imageEl.height;
        setDocSize({ w: iw, h: ih });
        setPageNativeRotation(0);

        const disp = getRotatedSize(iw, ih, sheetRotation);
        canvas.width = disp.width;
        canvas.height = disp.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (sheetRotation === 90) {
          ctx.translate(canvas.width, 0);
          ctx.rotate(Math.PI / 2);
        } else if (sheetRotation === 180) {
          ctx.translate(canvas.width, canvas.height);
          ctx.rotate(Math.PI);
        } else if (sheetRotation === 270) {
          ctx.translate(0, canvas.height);
          ctx.rotate(-Math.PI / 2);
        }
        ctx.drawImage(doc.imageEl, 0, 0, iw, ih);
        ctx.restore();
      }
    })();

    return () => {
      cancelled = true;
      activeRenderTaskRef.current?.cancel();
    };
  }, [doc, currentPage, sheetRotation, stageSize.w, stageSize.h]);

  // High-zoom crisp viewport re-render for PDFs (debounced ~150ms, capped at 2048x2048)
  useEffect(() => {
    const hiCanvas = hiResCanvasRef.current;
    if (!hiCanvas) return;

    if (hiResTimerRef.current !== null) {
      window.clearTimeout(hiResTimerRef.current);
      hiResTimerRef.current = null;
    }

    if (!doc || doc.kind !== 'pdf' || !doc.pdfDoc || zoom <= HD_ZOOM_THRESHOLD) {
      hiResRenderTaskRef.current?.cancel();
      hiCanvas.style.display = 'none';
      setHdActive(false);
      return;
    }

    let cancelled = false;
    hiResTimerRef.current = window.setTimeout(async () => {
      if (cancelled || !doc.pdfDoc || !hiCanvas) return;

      // Visible rect in base CSS coordinates inside the sheet (origin centered on stage)
      const originX = (stageSize.w - baseCssW) / 2 + pan.x;
      const originY = (stageSize.h - baseCssH) / 2 + pan.y;
      const visLeft = clamp(-originX / zoom, 0, baseCssW);
      const visTop = clamp(-originY / zoom, 0, baseCssH);
      const visRight = clamp((stageSize.w - originX) / zoom, 0, baseCssW);
      const visBottom = clamp((stageSize.h - originY) / zoom, 0, baseCssH);
      const visW = visRight - visLeft;
      const visH = visBottom - visTop;

      if (visW < 4 || visH < 4) {
        hiCanvas.style.display = 'none';
        setHdActive(false);
        return;
      }

      const { effectiveDpr, pixelW, pixelH, renderScale } = computeViewportRenderScale(
        fitScale,
        zoom,
        visW * zoom,
        visH * zoom,
        window.devicePixelRatio || 1,
        2048
      );

      hiCanvas.width = pixelW;
      hiCanvas.height = pixelH;
      hiCanvas.style.left = `${visLeft}px`;
      hiCanvas.style.top = `${visTop}px`;
      hiCanvas.style.width = `${visW}px`;
      hiCanvas.style.height = `${visH}px`;

      try {
        const page = await doc.pdfDoc.getPage(currentPage + 1);
        if (cancelled) return;
        const viewport = page.getViewport({
          scale: renderScale,
          rotation: (pageNativeRotation || page.rotate || 0) + sheetRotation,
        });
        const offX = visLeft * zoom * effectiveDpr;
        const offY = visTop * zoom * effectiveDpr;

        hiResRenderTaskRef.current?.cancel();
        const task = page.render({
          canvas: hiCanvas,
          viewport,
          transform: [1, 0, 0, 1, -offX, -offY],
        });
        hiResRenderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          hiCanvas.style.display = 'block';
          setHdActive(true);
        }
      } catch {
        // Cancelled or interrupted render
      }
    }, 150);

    return () => {
      cancelled = true;
      if (hiResTimerRef.current !== null) window.clearTimeout(hiResTimerRef.current);
      hiResRenderTaskRef.current?.cancel();
    };
  }, [doc, currentPage, sheetRotation, pageNativeRotation, zoom, pan.x, pan.y, fitScale, stageSize.w, stageSize.h, baseCssW, baseCssH]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLoadingDoc(true);
    try {
      const rawBytes = await file.arrayBuffer();
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      const persisted: PersistedNakshaDoc = {
        kind: isPdf ? 'pdf' : 'image',
        name: file.name,
        mimeType: file.type || (isPdf ? 'application/pdf' : 'image/png'),
        bytes: rawBytes,
        pageCount: 1,
        updatedAt: new Date().toISOString(),
      };
      const opened = await openPersistedDoc(persisted);
      persisted.pageCount = opened.pageCount;

      cleanupDoc(activeDocRef.current);
      setDoc(opened);
      setCurrentPage(0);
      setRotations({});
      setPageScales({});
      setTracedPlots([]);
      setActivePoints([]);
      setUndoStack([]);
      setRedoStack([]);
      setCalPoints([]);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setTool(isPdf ? 'plot' : 'calibrate');

      await saveNakshaDoc({ ...persisted, bytes: rawBytes.slice(0) });
      await saveNakshaState({ currentPage: 0, rotations: {}, pageScales: {}, tracedPlots: [] });
      notify(tr(lang, 'nsLoadedDoc'));
    } catch {
      notify(tr(lang, 'nsLoadErr'));
    } finally {
      setLoadingDoc(false);
    }
  };

  const handleClearFile = async () => {
    cleanupDoc(activeDocRef.current);
    setDoc(null);
    setActivePoints([]);
    setUndoStack([]);
    setRedoStack([]);
    setCalPoints([]);
    setTracedPlots([]);
    setPageScales({});
    setRotations({});
    setCurrentPage(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    await clearNakshaSession();
  };

  const commitPoints = (next: Point2D[]) => {
    setUndoStack((s) => [...s.slice(-30), activePoints]);
    setRedoStack([]);
    setActivePoints(next);
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const zoomBy = (factor: number) => {
    setZoom((prev) => clamp(prev * factor, MIN_ZOOM, MAX_ZOOM));
  };

  const switchPage = (targetPage: number) => {
    if (!doc) return;
    const next = clamp(targetPage, 0, doc.pageCount - 1);
    if (next === currentPage) return;
    setCurrentPage(next);
    setActivePoints([]);
    setUndoStack([]);
    setRedoStack([]);
    setCalPoints([]);
    resetView();
  };

  // Convert client screen coordinates to unrotated document coordinates
  const clientToDocPoint = (clientX: number, clientY: number): Point2D | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * baseCssW;
    const sy = ((clientY - rect.top) / rect.height) * baseCssH;
    const dispX = clamp(sx / fitScale, 0, dispDocSize.width);
    const dispY = clamp(sy / fitScale, 0, dispDocSize.height);
    return displayToDoc({ x: dispX, y: dispY }, docSize.w, docSize.h, sheetRotation);
  };

  const docToSvgPoint = (pt: Point2D): Point2D => {
    const d = docToDisplay(pt, docSize.w, docSize.h, sheetRotation);
    return { x: d.x * fitScale, y: d.y * fitScale };
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!doc) return;
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nextZoom = clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (nextZoom === zoom) return;

    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const originX = (rect.width - baseCssW) / 2 + pan.x;
    const originY = (rect.height - baseCssH) / 2 + pan.y;
    const localX = (mx - originX) / zoom;
    const localY = (my - originY) / zoom;

    const newOriginX = mx - localX * nextZoom;
    const newOriginY = my - localY * nextZoom;
    setZoom(nextZoom);
    setPan({
      x: newOriginX - (rect.width - baseCssW) / 2,
      y: newOriginY - (rect.height - baseCssH) / 2,
    });
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!doc) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        zoom,
        pan: { ...pan },
        mid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
      };
      panStartRef.current = null;
      return;
    }

    if (tool === 'pan' || e.button === 1) {
      panStartRef.current = { clientX: e.clientX, clientY: e.clientY, pan: { ...pan } };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!doc) return;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const ratio = dist / pinchStartRef.current.dist;
      setZoom(clamp(pinchStartRef.current.zoom * ratio, MIN_ZOOM, MAX_ZOOM));
      setPan({
        x: pinchStartRef.current.pan.x + (mid.x - pinchStartRef.current.mid.x),
        y: pinchStartRef.current.pan.y + (mid.y - pinchStartRef.current.mid.y),
      });
      return;
    }

    if (dragVertexRef.current !== null) {
      const dp = clientToDocPoint(e.clientX, e.clientY);
      if (!dp) return;
      const idx = dragVertexRef.current;
      setActivePoints((prev) => prev.map((p, i) => (i === idx ? dp : p)));
      if (e.pointerType === 'touch') {
        setTouchLoupe({ screenX: e.clientX, screenY: e.clientY, docPt: dp });
      }
      return;
    }

    if (panStartRef.current) {
      setPan({
        x: panStartRef.current.pan.x + (e.clientX - panStartRef.current.clientX),
        y: panStartRef.current.pan.y + (e.clientY - panStartRef.current.clientY),
      });
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchStartRef.current = null;

    if (dragVertexRef.current !== null) {
      dragVertexRef.current = null;
      setTouchLoupe(null);
      return;
    }

    const start = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    panStartRef.current = null;
    if (!start || !doc) return;

    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (moved > 6 || tool === 'pan') return;

    const dp = clientToDocPoint(e.clientX, e.clientY);
    if (!dp) return;

    if (e.pointerType === 'touch') {
      setTouchLoupe({ screenX: e.clientX, screenY: e.clientY, docPt: dp });
      window.setTimeout(() => setTouchLoupe(null), 650);
    }

    if (tool === 'calibrate') {
      if (calPoints.length === 0) {
        setCalPoints([dp]);
      } else if (calPoints.length === 1) {
        const next = [calPoints[0], dp];
        setCalPoints(next);
        setCalDialogOpen(true);
      } else {
        setCalPoints([dp]);
      }
      return;
    }

    commitPoints([...activePoints, dp]);
  };

  const handlePresetScaleChange = (presetId: NakshaScalePresetId) => {
    setPageScales((prev) => ({
      ...prev,
      [currentPage]: createPresetPageScale(presetId),
    }));
  };

  const applyCalibration = () => {
    if (calPoints.length < 2) return;
    const val = Number(calLenInput);
    const factor = getLengthFactorToFt(calUnitId, prefs);
    const calibrated = calibrateScaleFromTwoPoints(
      calPoints[0],
      calPoints[1],
      val,
      calUnitId,
      factor,
      activeScale.presetId
    );
    if (!calibrated) {
      notify(tr(lang, 'nsCalInvalid'));
      return;
    }
    setPageScales((prev) => ({ ...prev, [currentPage]: calibrated }));
    setCalDialogOpen(false);
    setCalPoints([]);
    setTool('plot');
    notify(tr(lang, 'nsCalApplied'));
  };

  const buildSavedPlot = (): SavedMapPlot => {
    const label =
      plotName.trim() ||
      (khesraNo.trim() ? `Khesra ${khesraNo.trim()}` : `${doc?.name ?? 'Naksha'} — S${currentPage + 1}`);
    return {
      id: makeId('nak'),
      name: label,
      source: 'naksha',
      createdAt: new Date().toISOString(),
      areaSqFt: metrics.sqFt,
      perimeterFt: metrics.perimeterFt,
      localPoints: metrics.localPointsFt,
      khesraNo: khesraNo.trim() || undefined,
      mauza: doc?.name.replace(/\.(pdf|png|jpe?g|webp)$/i, '') || undefined,
      notes: `${tr(lang, 'nsSheet')} ${currentPage + 1} · ${activeScale.mode === 'calibrated' ? tr(lang, 'nsScaleCalibrated') : getNakshaScalePreset(activeScale.presetId).ratioLabel}`,
      color: PLOT_COLORS[currentPageTraced.length % PLOT_COLORS.length],
    };
  };

  const handleSavePlot = () => {
    if (activePoints.length < 3 || metrics.selfIntersecting) {
      notify(tr(lang, 'mapNeedPoints'));
      return;
    }
    const plot = buildSavedPlot();
    onSavePlot(plot);
    const traced: PersistedNakshaTracedPlot = {
      id: plot.id,
      pageIndex: currentPage,
      name: plot.name,
      khesraNo: plot.khesraNo,
      color: plot.color || PLOT_COLORS[0],
      docPoints: activePoints.map((p) => ({ ...p })),
      areaSqFt: plot.areaSqFt,
      perimeterFt: plot.perimeterFt,
      createdAt: plot.createdAt,
    };
    setTracedPlots((prev) => [traced, ...prev]);
    onLogHistory(tr(lang, 'nsTitle'), `${plot.name} (${tr(lang, 'nsSheet')} ${currentPage + 1})`, formatSplitBreakdown(plot.areaSqFt, prefs), plot.areaSqFt);
    notify(tr(lang, 'nsSavedOk'));
  };

  /**
   * Renders an auto-cropped high-res PNG snapshot of the measured Khesra +
   * surrounding parcel numbers straight from the PDF page or image.
   */
  const renderCroppedKhesraSnapshot = async (): Promise<string | undefined> => {
    if (!doc || activePoints.length < 3) return undefined;
    const dispPts = activePoints.map((p) => docToDisplay(p, docSize.w, docSize.h, sheetRotation));
    const minX = Math.min(...dispPts.map((p) => p.x));
    const maxX = Math.max(...dispPts.map((p) => p.x));
    const minY = Math.min(...dispPts.map((p) => p.y));
    const maxY = Math.max(...dispPts.map((p) => p.y));
    const padX = Math.max(40, (maxX - minX) * 0.45);
    const padY = Math.max(40, (maxY - minY) * 0.45);
    const cropX = clamp(minX - padX, 0, dispDocSize.width);
    const cropY = clamp(minY - padY, 0, dispDocSize.height);
    const cropW = clamp(maxX + padX, 0, dispDocSize.width) - cropX;
    const cropH = clamp(maxY + padY, 0, dispDocSize.height) - cropY;
    if (cropW < 10 || cropH < 10) return undefined;

    const targetMax = 1000;
    const scale = clamp(targetMax / Math.max(cropW, cropH), 0.5, 4);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(cropW * scale));
    canvas.height = Math.max(1, Math.round(cropH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (doc.kind === 'pdf' && doc.pdfDoc) {
      const page = await doc.pdfDoc.getPage(currentPage + 1);
      const viewport = page.getViewport({
        scale,
        rotation: (pageNativeRotation || page.rotate || 0) + sheetRotation,
      });
      await page.render({
        canvas,
        viewport,
        transform: [1, 0, 0, 1, -cropX * scale, -cropY * scale],
      }).promise;
    } else if (doc.kind === 'image' && baseCanvasRef.current) {
      ctx.drawImage(
        baseCanvasRef.current,
        cropX,
        cropY,
        cropW,
        cropH,
        0,
        0,
        canvas.width,
        canvas.height
      );
    }

    // Draw measured Khesra outline on top of the cropped snapshot
    ctx.save();
    ctx.beginPath();
    dispPts.forEach((pt, idx) => {
      const px = (pt.x - cropX) * scale;
      const py = (pt.y - cropY) * scale;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(20, 92, 67, 0.20)';
    ctx.fill();
    ctx.strokeStyle = '#d96b27';
    ctx.lineWidth = Math.max(2.5, scale * 1.4);
    ctx.stroke();
    ctx.restore();

    return canvas.toDataURL('image/png');
  };

  const handleSendToReport = async () => {
    if (activePoints.length < 3 || metrics.selfIntersecting) {
      notify(tr(lang, 'mapNeedPoints'));
      return;
    }
    setExportingSnap(true);
    try {
      const plot = buildSavedPlot();
      const snapshot = await renderCroppedKhesraSnapshot();
      const edgeSummary = metrics.edgesFt
        .map((d, i) => `S${i + 1}: ${formatNumber(d / edgeUnitFactorToFt, 1)} ${edgeUnitShortLabel}`)
        .join(', ');
      onAddNakshaPlotToReport(
        {
          ...plot,
          notes: `${plot.notes ?? ''} · ${edgeSummary}`,
        },
        snapshot
      );
      notify(tr(lang, 'nsAddedReport'));
    } catch {
      notify(tr(lang, 'nsLoadErr'));
    } finally {
      setExportingSnap(false);
    }
  };

  const handleSendToSatelliteOverlay = async () => {
    if (!doc) return;
    setSendingOverlay(true);
    try {
      const dims = computeScaledDimensions(dispDocSize.width, dispDocSize.height, 2048);
      const canvas = document.createElement('canvas');
      canvas.width = dims.width;
      canvas.height = dims.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (doc.kind === 'pdf' && doc.pdfDoc) {
        const page = await doc.pdfDoc.getPage(currentPage + 1);
        const vp = page.getViewport({
          scale: dims.width / Math.max(1, dispDocSize.width),
          rotation: (pageNativeRotation || page.rotate || 0) + sheetRotation,
        });
        await page.render({ canvas, viewport: vp }).promise;
      } else if (baseCanvasRef.current) {
        ctx.drawImage(baseCanvasRef.current, 0, 0, dims.width, dims.height);
      }

      const dataUrl = canvas.toDataURL('image/png');
      onSendToSatelliteOverlay({
        name: `${doc.name} (S${currentPage + 1})`,
        dataUrl,
        width: dims.width,
        height: dims.height,
      });
      notify(tr(lang, 'nsSentOverlay'));
    } catch {
      notify(tr(lang, 'nsLoadErr'));
    } finally {
      setSendingOverlay(false);
    }
  };

  const strokeInv = 1 / Math.max(0.5, zoom);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'nsTitle')}</h1>
          <p>{tr(lang, 'nsSubtitle')}</p>
        </div>
        <div className="row">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/*"
            hidden
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={loadingDoc}
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp size={14} aria-hidden="true" />
            {loadingDoc ? tr(lang, 'loadingModule') : tr(lang, 'nsUploadBtn')}
          </button>
          {doc && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                disabled={sendingOverlay}
                onClick={handleSendToSatelliteOverlay}
              >
                <Satellite size={14} aria-hidden="true" />
                {sendingOverlay ? tr(lang, 'nsSendingOverlay') : tr(lang, 'nsSendOverlay')}
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={handleClearFile}>
                <Trash2 size={14} aria-hidden="true" /> {tr(lang, 'nsClearFile')}
              </button>
            </>
          )}
        </div>
      </div>

      {!doc ? (
        <div className="card ns-empty-drop">
          <Ruler size={38} color="var(--brand-primary)" aria-hidden="true" />
          <h2 style={{ margin: '10px 0 6px', fontSize: '1.15rem' }}>{tr(lang, 'nsTitle')}</h2>
          <p style={{ margin: '0 auto 16px', maxWidth: 520, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            {tr(lang, 'nsUploadHint')}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={loadingDoc}
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp size={16} aria-hidden="true" />
            {loadingDoc ? tr(lang, 'loadingModule') : tr(lang, 'nsUploadBtn')}
          </button>
          <div className="ns-scale-preview">
            {BIHAR_NAKSHA_SCALE_PRESETS.slice(0, 3).map((p) => (
              <span key={p.id} className="badge">
                {lang === 'hi' ? p.labelHi : p.label}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="map-layout">
          <div className="ns-stage-shell">
            {/* Top Sheet & Scale Bar */}
            <div className="ns-topbar">
              <div className="row" style={{ gap: 6 }}>
                <span className="badge" style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {doc.name}
                </span>
                {doc.pageCount > 1 && (
                  <div className="row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      disabled={currentPage === 0}
                      aria-label={tr(lang, 'nsPrevSheet')}
                      onClick={() => switchPage(currentPage - 1)}
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <select
                      aria-label={tr(lang, 'nsSheet')}
                      className="select"
                      style={{ width: 'auto', minBlockSize: 30, padding: '2px 8px', fontSize: '0.78rem' }}
                      value={currentPage}
                      onChange={(e) => switchPage(Number(e.target.value))}
                    >
                      {Array.from({ length: doc.pageCount }).map((_, idx) => (
                        <option key={idx} value={idx}>
                          {tr(lang, 'nsSheet')} {idx + 1} / {doc.pageCount}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      disabled={currentPage >= doc.pageCount - 1}
                      aria-label={tr(lang, 'nsNextSheet')}
                      onClick={() => switchPage(currentPage + 1)}
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>

              <div className="row" style={{ gap: 6 }}>
                <span className={`badge${hdActive ? '' : ' badge-warn'}`} style={{ fontSize: '0.7rem' }}>
                  {Math.round(zoom * 100)}% · {doc.kind === 'pdf' ? (hdActive ? tr(lang, 'nsHiResActive') : tr(lang, 'nsBaseView')) : 'IMG'}
                </span>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={tr(lang, 'nsRotate')}
                  title={tr(lang, 'nsRotate')}
                  onClick={() =>
                    setRotations((prev) => ({
                      ...prev,
                      [currentPage]: (((prev[currentPage] ?? 0) + 90) % 360) as SheetRotation,
                    }))
                  }
                >
                  <RotateCw size={14} />
                </button>
                <button type="button" className="btn btn-icon btn-sm" aria-label={tr(lang, 'nsZoomOut')} onClick={() => zoomBy(1 / 1.3)}>
                  <ZoomOut size={14} />
                </button>
                <button type="button" className="btn btn-icon btn-sm" aria-label={tr(lang, 'nsZoomIn')} onClick={() => zoomBy(1.3)}>
                  <ZoomIn size={14} />
                </button>
                <button type="button" className="btn btn-sm" style={{ minBlockSize: 30, padding: '2px 8px' }} onClick={resetView}>
                  <Maximize2 size={13} aria-hidden="true" /> {tr(lang, 'nsFitScreen')}
                </button>
              </div>
            </div>

            {/* Interactive Canvas Viewport */}
            <div
              ref={stageRef}
              className="ns-stage"
              style={{ cursor: tool === 'pan' ? 'grab' : 'crosshair' }}
              onWheel={handleStageWheel}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
            >
              <div
                className="ns-sheet-layer"
                style={{
                  width: baseCssW,
                  height: baseCssH,
                  left: (stageSize.w - baseCssW) / 2 + pan.x,
                  top: (stageSize.h - baseCssH) / 2 + pan.y,
                  transform: `scale(${zoom})`,
                  transformOrigin: '0 0',
                }}
              >
                <canvas
                  ref={baseCanvasRef}
                  className="ns-base-canvas"
                  style={{ width: baseCssW, height: baseCssH }}
                />
                <canvas
                  ref={hiResCanvasRef}
                  className="ns-hires-canvas"
                  style={{ display: 'none' }}
                />
                <svg
                  ref={svgRef}
                  className="ns-svg-overlay"
                  viewBox={`0 0 ${baseCssW} ${baseCssH}`}
                  style={{ width: baseCssW, height: baseCssH }}
                >
                  {/* Previously saved Khesras on this sheet */}
                  {currentPageTraced.map((tp) => {
                    const pts = tp.docPoints.map(docToSvgPoint);
                    if (pts.length < 3) return null;
                    const c = polygonCentroid2D(pts);
                    return (
                      <g key={tp.id} style={{ pointerEvents: 'none' }}>
                        <polygon
                          points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill={tp.color}
                          fillOpacity={0.18}
                          stroke={tp.color}
                          strokeWidth={2 * strokeInv}
                        />
                        <text
                          x={c.x}
                          y={c.y}
                          textAnchor="middle"
                          fontSize={11 * strokeInv}
                          fontWeight={700}
                          fill="#0f3d2e"
                          stroke="#ffffff"
                          strokeWidth={2.5 * strokeInv}
                          paintOrder="stroke"
                        >
                          {tp.khesraNo || tp.name}
                        </text>
                      </g>
                    );
                  })}

                  {/* Active 2-Point Calibration line */}
                  {calPoints.length >= 1 && (
                    <g style={{ pointerEvents: 'none' }}>
                      {calPoints.length === 2 && (() => {
                        const a = docToSvgPoint(calPoints[0]);
                        const b = docToSvgPoint(calPoints[1]);
                        return (
                          <line
                            x1={a.x}
                            y1={a.y}
                            x2={b.x}
                            y2={b.y}
                            stroke="#d96b27"
                            strokeWidth={2.6 * strokeInv}
                            strokeDasharray={`${6 * strokeInv} ${4 * strokeInv}`}
                          />
                        );
                      })()}
                      {calPoints.map((cp, i) => {
                        const q = docToSvgPoint(cp);
                        return (
                          <circle
                            key={i}
                            cx={q.x}
                            cy={q.y}
                            r={6.5 * strokeInv}
                            fill="#d96b27"
                            stroke="#fff"
                            strokeWidth={2 * strokeInv}
                          />
                        );
                      })}
                    </g>
                  )}

                  {/* Active Khesra polygon or Distance polyline */}
                  {activePoints.length >= 2 && tool === 'distance' && (
                    <polyline
                      points={activePoints.map(docToSvgPoint).map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke="#d96b27"
                      strokeWidth={2.6 * strokeInv}
                      strokeDasharray={`${6 * strokeInv} ${4 * strokeInv}`}
                    />
                  )}
                  {activePoints.length === 2 && tool !== 'distance' && (
                    <polyline
                      points={activePoints.map(docToSvgPoint).map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke="#d96b27"
                      strokeWidth={2.4 * strokeInv}
                    />
                  )}
                  {activePoints.length >= 3 && tool !== 'distance' && (
                    <polygon
                      points={activePoints.map(docToSvgPoint).map((p) => `${p.x},${p.y}`).join(' ')}
                      fill={metrics.selfIntersecting ? 'rgba(209,52,38,0.22)' : 'rgba(20,92,67,0.24)'}
                      stroke={metrics.selfIntersecting ? '#d13426' : '#d96b27'}
                      strokeWidth={2.5 * strokeInv}
                    />
                  )}

                  {/* Constant-size edge length labels & midpoint insert handles */}
                  {activePoints.length >= 2 && (() => {
                    const segCount =
                      tool === 'distance' || activePoints.length === 2
                        ? activePoints.length - 1
                        : activePoints.length;
                    return Array.from({ length: segCount }).map((_, i) => {
                      const dA = activePoints[i];
                      const dB = activePoints[(i + 1) % activePoints.length];
                      const qA = docToSvgPoint(dA);
                      const qB = docToSvgPoint(dB);
                      const mx = (qA.x + qB.x) / 2;
                      const my = (qA.y + qB.y) / 2;
                      const distVal = (metrics.edgesFt[i] ?? 0) / edgeUnitFactorToFt;
                      return (
                        <g key={`edge-${i}`}>
                          <text
                            x={mx}
                            y={my - 8 * strokeInv}
                            textAnchor="middle"
                            fontSize={10 * strokeInv}
                            fontWeight={700}
                            fill="#fff"
                            stroke="#0f261d"
                            strokeWidth={3.5 * strokeInv}
                            paintOrder="stroke"
                            style={{ pointerEvents: 'none' }}
                          >
                            {formatNumber(distVal, 1)} {edgeUnitShortLabel}
                          </text>
                          {tool === 'plot' && activePoints.length >= 3 && (
                            <circle
                              cx={mx}
                              cy={my}
                              r={5 * strokeInv}
                              fill="rgba(255,255,255,0.9)"
                              stroke="#145c43"
                              strokeWidth={1.6 * strokeInv}
                              style={{ cursor: 'pointer', pointerEvents: 'auto' }}
                              onPointerDown={(ev) => {
                                ev.stopPropagation();
                                const midDoc = { x: (dA.x + dB.x) / 2, y: (dA.y + dB.y) / 2 };
                                const next = [...activePoints];
                                next.splice(i + 1, 0, midDoc);
                                commitPoints(next);
                              }}
                            />
                          )}
                        </g>
                      );
                    });
                  })()}

                  {/* Draggable vertex corner handles */}
                  {activePoints.map((pt, idx) => {
                    const q = docToSvgPoint(pt);
                    return (
                      <g key={`pt-${idx}`}>
                        <circle
                          cx={q.x}
                          cy={q.y}
                          r={8.5 * strokeInv}
                          fill="#145c43"
                          stroke="#ffffff"
                          strokeWidth={2 * strokeInv}
                          style={{ cursor: 'grab', pointerEvents: 'auto' }}
                          onPointerDown={(ev) => {
                            ev.stopPropagation();
                            stageRef.current?.setPointerCapture(ev.pointerId);
                            dragVertexRef.current = idx;
                          }}
                        />
                        <text
                          x={q.x}
                          y={q.y + 3.2 * strokeInv}
                          textAnchor="middle"
                          fontSize={8.5 * strokeInv}
                          fontWeight={700}
                          fill="#ffffff"
                          style={{ pointerEvents: 'none' }}
                        >
                          {idx + 1}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Touch precision offset crosshair indicator */}
              {touchLoupe && (
                <div
                  className="ns-touch-loupe"
                  style={{
                    left: touchLoupe.screenX,
                    top: touchLoupe.screenY - 68,
                  }}
                >
                  <Crosshair size={20} color="#d96b27" aria-hidden="true" />
                </div>
              )}

              {tool === 'calibrate' && (
                <div className="naksha-mode-pill" role="status" style={{ top: 10 }}>
                  <Ruler size={13} aria-hidden="true" />
                  <span>{calPoints.length === 0 ? tr(lang, 'nsCalHint1') : tr(lang, 'nsCalHint2')}</span>
                </div>
              )}

              {/* Bottom Floating Toolbar */}
              <div className="map-bottom-toolbar" role="toolbar" aria-label={tr(lang, 'nsTitle')}>
                <button
                  type="button"
                  className="map-tool-btn"
                  disabled={undoStack.length === 0}
                  onClick={() => {
                    const prev = undoStack[undoStack.length - 1];
                    setUndoStack((s) => s.slice(0, -1));
                    setRedoStack((r) => [...r, activePoints]);
                    setActivePoints(prev);
                  }}
                  aria-label={tr(lang, 'undo')}
                >
                  <Undo2 size={15} />
                </button>
                <button
                  type="button"
                  className="map-tool-btn"
                  disabled={redoStack.length === 0}
                  onClick={() => {
                    const next = redoStack[redoStack.length - 1];
                    setRedoStack((r) => r.slice(0, -1));
                    setUndoStack((s) => [...s, activePoints]);
                    setActivePoints(next);
                  }}
                  aria-label={tr(lang, 'redo')}
                >
                  <Redo2 size={15} />
                </button>
                <span role="separator" aria-orientation="vertical" style={{ width: 1, height: 22, background: 'var(--border-subtle)' }} />
                <button type="button" className="map-tool-btn" aria-pressed={tool === 'pan'} onClick={() => setTool('pan')}>
                  <Hand size={15} aria-hidden="true" /> {tr(lang, 'nsToolPan')}
                </button>
                <button type="button" className="map-tool-btn" aria-pressed={tool === 'plot'} onClick={() => setTool('plot')}>
                  <MapPinPlus size={15} aria-hidden="true" /> {tr(lang, 'nsToolPlot')}
                </button>
                <button type="button" className="map-tool-btn" aria-pressed={tool === 'distance'} onClick={() => setTool('distance')}>
                  <Route size={15} aria-hidden="true" /> {tr(lang, 'nsToolDistance')}
                </button>
                <button
                  type="button"
                  className="map-tool-btn"
                  aria-pressed={tool === 'calibrate'}
                  onClick={() => {
                    setCalPoints([]);
                    setTool('calibrate');
                  }}
                >
                  <Ruler size={15} aria-hidden="true" /> {tr(lang, 'nsToolCalibrate')}
                </button>
                <button
                  type="button"
                  className="map-tool-btn"
                  onClick={() => {
                    const order: Array<'ft' | 'kadi' | 'jarib' | 'm' | 'laggi'> = ['ft', 'kadi', 'jarib', 'm', 'laggi'];
                    setEdgeUnit(order[(order.indexOf(edgeUnit) + 1) % order.length]);
                  }}
                >
                  {edgeUnit.toUpperCase()}
                </button>
                <button
                  type="button"
                  className="map-tool-btn"
                  disabled={activePoints.length === 0 && calPoints.length === 0}
                  onClick={() => {
                    commitPoints([]);
                    setCalPoints([]);
                  }}
                  aria-label={tr(lang, 'mapToolClear')}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          </div>

          {/* Right Measurement & Scale Sidebar */}
          <aside className="card stack">
            {/* Scale Engine Box */}
            <div className="naksha-panel stack" style={{ gap: 8 }}>
              <div className="row-between">
                <label htmlFor="ns-scale-select" className="field-label" style={{ color: 'var(--brand-primary)' }}>
                  {tr(lang, 'nsScaleLabel')} ({tr(lang, 'nsSheet')} {currentPage + 1})
                </label>
                <span className={`badge${activeScale.mode === 'calibrated' ? ' badge-terra' : ''}`}>
                  {activeScale.mode === 'calibrated'
                    ? tr(lang, 'nsScaleCalibrated')
                    : doc.kind === 'image'
                      ? tr(lang, 'nsScaleUncalibrated')
                      : tr(lang, 'nsScalePreset')}
                </span>
              </div>
              <select
                id="ns-scale-select"
                className="select"
                style={{ minBlockSize: 34, fontSize: '0.82rem' }}
                value={activeScale.presetId}
                onChange={(e) => handlePresetScaleChange(e.target.value as NakshaScalePresetId)}
              >
                {BIHAR_NAKSHA_SCALE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {lang === 'hi' ? p.labelHi : p.label}
                  </option>
                ))}
              </select>
              <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                1 {doc.kind === 'pdf' ? 'pt' : 'px'} = {formatNumber(activeScale.feetPerDocUnit, 4)} {lengthUnitShort('ft', lang, 'ft')}
              </div>
              {activeScale.mode === 'calibrated' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ minBlockSize: 28, padding: '2px 8px', fontSize: '0.74rem' }}
                  onClick={() => handlePresetScaleChange(activeScale.presetId)}
                >
                  <RotateCcw size={12} aria-hidden="true" /> {tr(lang, 'nsResetScale')}
                </button>
              )}
            </div>

            {/* Live Bihar Readout */}
            <div>
              <span className="badge">
                {tool === 'distance' ? tr(lang, 'mapOpenPath') : tr(lang, 'mapPolygonArea')} · {activePoints.length} pts · {stdBadge}
              </span>
              <div style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--brand-primary)', marginTop: 8 }}>
                {tool === 'distance'
                  ? `${formatNumber(metrics.openPathFt / edgeUnitFactorToFt, 2)} ${edgeUnitShortLabel}`
                  : prefs.splitMode
                    ? localizeBreakdown(formatSplitBreakdown(metrics.sqFt, prefs), lang)
                    : `${formatNumber(metrics.sqFt, 2)} ${tr(lang, 'sqft')}`}
              </div>
              <div className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                {tool === 'distance'
                  ? `${formatNumber(metrics.openPathFt, 2)} ft · ${formatNumber(metrics.openPathFt / 0.66, 1)} kadi · ${formatNumber(metrics.openPathFt / 66, 3)} jarib`
                  : `${tr(lang, 'perimeter')}: ${formatNumber(metrics.perimeterFt, 1)} ft · ${formatNumber(metrics.dismil, 3)} ${tr(lang, 'dismil')}`}
              </div>
              {tool === 'plot' && activePoints.length >= 3 && (
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {tr(lang, 'nsMidpointHint')}
                </div>
              )}
            </div>

            {metrics.selfIntersecting && tool !== 'distance' && (
              <div className="alert alert-error">
                <AlertTriangle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
                <span>{tr(lang, 'mapBowtieWarn')}</span>
              </div>
            )}

            <div className="grid-2" style={{ gap: 6 }}>
              {selectedUnits.slice(0, 6).map((u) => (
                <div key={u.id} style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    {areaUnitShort(u.id, lang, u.shortLabel)}
                  </div>
                  <div className="mono" style={{ fontSize: '0.88rem', fontWeight: 700 }}>
                    {formatNumber(metrics.sqFt / u.factorToSqFt, 4)}
                  </div>
                </div>
              ))}
            </div>

            {/* Plot Name / Khesra */}
            <div className="grid-2" style={{ gap: 8 }}>
              <div className="field">
                <label htmlFor="ns-khesra">{tr(lang, 'plotNo')}</label>
                <input
                  id="ns-khesra"
                  className="input"
                  placeholder={tr(lang, 'nsKhesraPh')}
                  value={khesraNo}
                  onChange={(e) => setKhesraNo(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="ns-plotname">{tr(lang, 'mapPlotName')}</label>
                <input
                  id="ns-plotname"
                  className="input"
                  placeholder={tr(lang, 'nsPlotNamePh')}
                  value={plotName}
                  onChange={(e) => setPlotName(e.target.value)}
                />
              </div>
            </div>

            {/* Handoff Actions */}
            <div className="stack" style={{ gap: 7 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={activePoints.length < 3 || metrics.selfIntersecting}
                onClick={handleSavePlot}
              >
                <Save size={15} aria-hidden="true" /> {tr(lang, 'saveToCart')}
              </button>
              <button
                type="button"
                className="btn btn-terra"
                disabled={activePoints.length < 3 || metrics.selfIntersecting}
                onClick={() => onOpenInBatwara(buildSavedPlot())}
              >
                <GitBranch size={15} aria-hidden="true" /> {tr(lang, 'openInBatwara')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={activePoints.length < 3 || metrics.selfIntersecting || exportingSnap}
                onClick={handleSendToReport}
              >
                <FileText size={15} aria-hidden="true" />
                {exportingSnap ? tr(lang, 'exporting') : tr(lang, 'addToReport')}
              </button>
            </div>

            {/* Traced Khesras List for Active Sheet */}
            <div className="stack" style={{ gap: 6, marginTop: 4 }}>
              <div className="field-label">
                {tr(lang, 'nsTracedPlots')} ({currentPageTraced.length})
              </div>
              {currentPageTraced.length === 0 ? (
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {tr(lang, 'nsNoTraced')}
                </div>
              ) : (
                currentPageTraced.map((tp) => (
                  <div
                    key={tp.id}
                    className="row-between"
                    style={{
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'var(--bg-subtle)',
                      border: `1px solid ${tp.color}`,
                      fontSize: '0.78rem',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {tp.name}
                      </strong>
                      <span className="mono" style={{ color: 'var(--brand-primary)', fontSize: '0.72rem' }}>
                        {localizeBreakdown(formatSplitBreakdown(tp.areaSqFt, prefs), lang)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      aria-label={tr(lang, 'remove')}
                      onClick={() => setTracedPlots((prev) => prev.filter((x) => x.id !== tp.id))}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* 2-Point Calibration Dialog */}
      <AppDialog
        open={calDialogOpen}
        onClose={() => setCalDialogOpen(false)}
        title={tr(lang, 'nsCalDialogTitle')}
        footer={
          <>
            <button type="button" className="btn" onClick={() => { setCalPoints([]); setCalDialogOpen(false); }}>
              {tr(lang, 'cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={applyCalibration}>
              {tr(lang, 'nsCalApply')}
            </button>
          </>
        }
      >
        <div className="stack">
          <div className="alert alert-info">
            <span>
              {tr(lang, 'nsCalSpanPts')}:{' '}
              <strong className="mono">
                {calPoints.length === 2
                  ? `${formatNumber(Math.hypot(calPoints[1].x - calPoints[0].x, calPoints[1].y - calPoints[0].y), 2)} ${doc?.kind === 'pdf' ? 'pt' : 'px'}`
                  : '—'}
              </strong>
            </span>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="ns-cal-len">{tr(lang, 'nsCalRealLen')}</label>
              <input
                id="ns-cal-len"
                className="input mono"
                type="number"
                step="any"
                min="0.01"
                value={calLenInput}
                onChange={(e) => setCalLenInput(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ns-cal-unit">{tr(lang, 'nsCalUnit')}</label>
              <select
                id="ns-cal-unit"
                className="select"
                value={calUnitId}
                onChange={(e) => setCalUnitId(e.target.value)}
              >
                {lengthUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {lengthUnitLabel(u.id, lang, u.label)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </AppDialog>
    </div>
  );
}
