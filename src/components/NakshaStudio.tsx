import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Download,
  FileText,
  FileUp,
  GitBranch,
  Hand,
  MapPinPlus,
  Maximize,
  Minimize,
  MousePointerClick,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Route,
  Ruler,
  Satellite,
  Save,
  Scan,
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
  clampPanToBounds,
  computeViewportRenderScale,
  createPresetPageScale,
  DEFAULT_NAKSHA_PRESET_ID,
  displayToDoc,
  docToDisplay,
  getNakshaScalePreset,
  getPageScaleForIndex,
  getRotatedSize,
  zoomAtViewportPoint,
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
const PAN_THRESHOLD_PX = 8;
const DOUBLE_TAP_MS = 320;
const LOUPE_SIZE = 84;
const LOUPE_MAG = 2.5;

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

interface HdRect {
  left: number;
  top: number;
  width: number;
  height: number;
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

function detectTouchPrimary(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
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
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const activeRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const hiResRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const hiResTimerRef = useRef<number | null>(null);
  const hdRectRef = useRef<HdRect | null>(null);
  const activeDocRef = useRef<ActiveDoc | null>(null);

  // Gesture refs
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; zoom: number; pan: Point2D; midX: number; midY: number } | null>(null);
  const wasPinchingRef = useRef(false);
  const panStartRef = useRef<{ clientX: number; clientY: number; pan: Point2D } | null>(null);
  const isPanningRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragVertexRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [doc, setDoc] = useState<ActiveDoc | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [sendingOverlay, setSendingOverlay] = useState(false);
  const [exportingSnap, setExportingSnap] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHud, setShowHud] = useState(true);

  const [currentPage, setCurrentPage] = useState(0);
  const [docSize, setDocSize] = useState<{ w: number; h: number }>({ w: 1984, h: 2395 });
  const [pageNativeRotation, setPageNativeRotation] = useState(0);
  const [rotations, setRotations] = useState<Record<number, SheetRotation>>({});
  const [pageScales, setPageScales] = useState<Record<number, NakshaPageScale>>({});
  const [tracedPlots, setTracedPlots] = useState<PersistedNakshaTracedPlot[]>([]);

  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 800, h: 560 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point2D>({ x: 0, y: 0 });
  const [hdReady, setHdReady] = useState(false);

  const [tool, setTool] = useState<NakshaToolMode>('plot');
  const [aimMode, setAimMode] = useState<boolean>(() => detectTouchPrimary());
  const [edgeUnit, setEdgeUnit] = useState<'ft' | 'kadi' | 'jarib' | 'm' | 'laggi'>('ft');
  const [activePoints, setActivePoints] = useState<Point2D[]>([]);
  const [selectedVertexIdx, setSelectedVertexIdx] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<Point2D[][]>([]);
  const [redoStack, setRedoStack] = useState<Point2D[][]>([]);

  const [calPoints, setCalPoints] = useState<Point2D[]>([]);
  const [calDialogOpen, setCalDialogOpen] = useState(false);
  const [calLenInput, setCalLenInput] = useState('10');
  const [calUnitId, setCalUnitId] = useState('jarib');

  const [plotName, setPlotName] = useState('');
  const [khesraNo, setKhesraNo] = useState('');
  const [touchLoupe, setTouchLoupe] = useState<{ screenX: number; screenY: number } | null>(null);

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

  // Keep latest view metrics in a ref for native non-passive wheel listener
  const viewRef = useRef({ stageW: stageSize.w, stageH: stageSize.h, baseCssW, baseCssH, zoom, pan, hasDoc: Boolean(doc) });
  useEffect(() => {
    viewRef.current = { stageW: stageSize.w, stageH: stageSize.h, baseCssW, baseCssH, zoom, pan, hasDoc: Boolean(doc) };
  }, [stageSize.w, stageSize.h, baseCssW, baseCssH, zoom, pan, doc]);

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

  const safeSelectedIdx =
    selectedVertexIdx !== null && selectedVertexIdx < activePoints.length ? selectedVertexIdx : null;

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

  // Close fullscreen with Escape
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  // Track stage dimensions via ResizeObserver (recomputes cleanly on fullscreen toggle too)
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
  }, [doc, isFullscreen]);

  // Native non-passive wheel listener so e.preventDefault() stops page scrolling while zooming around cursor
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current;
      if (!v.hasDoc) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const focalX = e.clientX - rect.left;
      const focalY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const next = zoomAtViewportPoint(
        v.stageW,
        v.stageH,
        v.baseCssW,
        v.baseCssH,
        v.zoom,
        v.pan,
        v.zoom * factor,
        focalX,
        focalY,
        MIN_ZOOM,
        MAX_ZOOM
      );
      setZoom(next.zoom);
      setPan(next.pan);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [doc, isFullscreen]);

  const openPersistedDoc = useCallback(async (persisted: PersistedNakshaDoc): Promise<ActiveDoc> => {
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
  }, []);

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

  useEffect(() => {
    if (!sessionHydrated || !doc) return;
    void saveNakshaState({ currentPage, rotations, pageScales, tracedPlots });
  }, [sessionHydrated, doc, currentPage, rotations, pageScales, tracedPlots]);

  // Render fit-to-screen base canvas (clears stale HD overlay only when doc/page/rotation changes)
  useEffect(() => {
    const canvas = baseCanvasRef.current;
    const hiCanvas = hiResCanvasRef.current;
    if (hiCanvas) {
      hiCanvas.style.display = 'none';
      hdRectRef.current = null;
    }
    if (!doc || !canvas) return;

    let cancelled = false;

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
          // cancelled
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
      if (!cancelled) setHdReady(false);
    })();

    return () => {
      cancelled = true;
      activeRenderTaskRef.current?.cancel();
    };
  }, [doc, currentPage, sheetRotation, stageSize.w, stageSize.h]);

  // High-zoom crisp viewport re-render via offscreen buffer (keeps previous HD canvas visible until swap!)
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
      hdRectRef.current = null;
      return;
    }

    let cancelled = false;
    hiResTimerRef.current = window.setTimeout(async () => {
      if (cancelled || !doc.pdfDoc || !hiCanvas) return;

      const originX = (stageSize.w - baseCssW) / 2 + pan.x;
      const originY = (stageSize.h - baseCssH) / 2 + pan.y;
      const visLeft = clamp(-originX / zoom, 0, baseCssW);
      const visTop = clamp(-originY / zoom, 0, baseCssH);
      const visRight = clamp((stageSize.w - originX) / zoom, 0, baseCssW);
      const visBottom = clamp((stageSize.h - originY) / zoom, 0, baseCssH);
      const visW = visRight - visLeft;
      const visH = visBottom - visTop;

      if (visW < 4 || visH < 4) return;

      const { effectiveDpr, pixelW, pixelH, renderScale } = computeViewportRenderScale(
        fitScale,
        zoom,
        visW * zoom,
        visH * zoom,
        window.devicePixelRatio || 1,
        2048
      );

      // Render into offscreen buffer so existing HD canvas stays crisp & visible during pan/zoom
      const offscreen = document.createElement('canvas');
      offscreen.width = pixelW;
      offscreen.height = pixelH;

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
          canvas: offscreen,
          viewport,
          transform: [1, 0, 0, 1, -offX, -offY],
        });
        hiResRenderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;

        // Atomic swap onto visible HD overlay canvas
        hiCanvas.width = pixelW;
        hiCanvas.height = pixelH;
        const ctx = hiCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, pixelW, pixelH);
          ctx.drawImage(offscreen, 0, 0);
        }
        hiCanvas.style.left = `${visLeft}px`;
        hiCanvas.style.top = `${visTop}px`;
        hiCanvas.style.width = `${visW}px`;
        hiCanvas.style.height = `${visH}px`;
        hiCanvas.style.display = 'block';
        hdRectRef.current = { left: visLeft, top: visTop, width: visW, height: visH };
        setHdReady(true);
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

  const drawLoupePreview = (docPt: Point2D) => {
    const loupe = loupeCanvasRef.current;
    const baseCanvas = baseCanvasRef.current;
    if (!loupe || !baseCanvas) return;
    const ctx = loupe.getContext('2d');
    if (!ctx) return;

    const dispPt = docToDisplay(docPt, docSize.w, docSize.h, sheetRotation);
    const svgX = dispPt.x * fitScale;
    const svgY = dispPt.y * fitScale;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);

    const hiCanvas = hiResCanvasRef.current;
    const hr = hdRectRef.current;
    const useHd =
      hiCanvas &&
      hr &&
      hiCanvas.style.display !== 'none' &&
      svgX >= hr.left &&
      svgX <= hr.left + hr.width &&
      svgY >= hr.top &&
      svgY <= hr.top + hr.height;

    const effZoom = zoom * LOUPE_MAG;
    const srcCssSpan = LOUPE_SIZE / effZoom;

    if (useHd && hiCanvas && hr) {
      const scaleX = hiCanvas.width / hr.width;
      const scaleY = hiCanvas.height / hr.height;
      const sx = (svgX - hr.left - srcCssSpan / 2) * scaleX;
      const sy = (svgY - hr.top - srcCssSpan / 2) * scaleY;
      ctx.drawImage(hiCanvas, sx, sy, srcCssSpan * scaleX, srcCssSpan * scaleY, 0, 0, LOUPE_SIZE, LOUPE_SIZE);
    } else {
      const scaleX = baseCanvas.width / baseCssW;
      const scaleY = baseCanvas.height / baseCssH;
      const sx = (svgX - srcCssSpan / 2) * scaleX;
      const sy = (svgY - srcCssSpan / 2) * scaleY;
      ctx.drawImage(baseCanvas, sx, sy, srcCssSpan * scaleX, srcCssSpan * scaleY, 0, 0, LOUPE_SIZE, LOUPE_SIZE);
    }
  };

  const hdActive = hdReady && zoom > HD_ZOOM_THRESHOLD && doc?.kind === 'pdf';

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
      setSelectedVertexIdx(null);
      setUndoStack([]);
      setRedoStack([]);
      setCalPoints([]);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setHdReady(false);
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
    setIsFullscreen(false);
    setActivePoints([]);
    setSelectedVertexIdx(null);
    setUndoStack([]);
    setRedoStack([]);
    setCalPoints([]);
    setTracedPlots([]);
    setPageScales({});
    setRotations({});
    setCurrentPage(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setHdReady(false);
    await clearNakshaSession();
  };

  const commitPoints = (next: Point2D[]) => {
    setUndoStack((s) => [...s.slice(-30), activePoints]);
    setRedoStack([]);
    setActivePoints(next);
  };

  const deleteVertexAt = (idx: number) => {
    if (idx < 0 || idx >= activePoints.length) return;
    commitPoints(activePoints.filter((_, i) => i !== idx));
    setSelectedVertexIdx(null);
    notify(tr(lang, 'nsVertexRemoved'));
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const zoomAtCenter = (factor: number) => {
    const next = zoomAtViewportPoint(
      stageSize.w,
      stageSize.h,
      baseCssW,
      baseCssH,
      zoom,
      pan,
      zoom * factor,
      stageSize.w / 2,
      stageSize.h / 2,
      MIN_ZOOM,
      MAX_ZOOM
    );
    setZoom(next.zoom);
    setPan(next.pan);
  };

  const switchPage = (targetPage: number) => {
    if (!doc) return;
    const next = clamp(targetPage, 0, doc.pageCount - 1);
    if (next === currentPage) return;
    setCurrentPage(next);
    setActivePoints([]);
    setSelectedVertexIdx(null);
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

  const stageCenterToDocPoint = (): Point2D | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    return clientToDocPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  };

  const docToSvgPoint = (pt: Point2D): Point2D => {
    const d = docToDisplay(pt, docSize.w, docSize.h, sheetRotation);
    return { x: d.x * fitScale, y: d.y * fitScale };
  };

  const placeDocumentPoint = (dp: Point2D) => {
    if (tool === 'calibrate') {
      if (calPoints.length === 0) {
        setCalPoints([dp]);
      } else if (calPoints.length === 1) {
        setCalPoints([calPoints[0], dp]);
        setCalDialogOpen(true);
      } else {
        setCalPoints([dp]);
      }
      return;
    }
    commitPoints([...activePoints, dp]);
    setSelectedVertexIdx(activePoints.length);
  };

  const handleDropCenterPoint = () => {
    const dp = stageCenterToDocPoint();
    if (!dp) return;
    placeDocumentPoint(dp);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!doc) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    isPanningRef.current = false;

    if (pointersRef.current.size >= 2) {
      wasPinchingRef.current = true;
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = e.currentTarget.getBoundingClientRect();
      pinchRef.current = {
        dist: Math.max(10, dist),
        zoom,
        pan: { ...pan },
        midX: (pts[0].x + pts[1].x) / 2 - rect.left,
        midY: (pts[0].y + pts[1].y) / 2 - rect.top,
      };
      panStartRef.current = null;
      dragVertexRef.current = null;
      setTouchLoupe(null);
      return;
    }

    // Always allow 1-finger drag-to-pan across Pan, Plot, Distance, and Calibrate modes
    panStartRef.current = { clientX: e.clientX, clientY: e.clientY, pan: { ...pan } };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!doc) return;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Focal-point two-finger pinch + simultaneous pan
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = e.currentTarget.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      const ratio = dist / pinchRef.current.dist;

      // First shift pan by live midpoint translation, then zoom around live midpoint
      const translatedPan = {
        x: pinchRef.current.pan.x + (midX - pinchRef.current.midX),
        y: pinchRef.current.pan.y + (midY - pinchRef.current.midY),
      };
      const result = zoomAtViewportPoint(
        stageSize.w,
        stageSize.h,
        baseCssW,
        baseCssH,
        pinchRef.current.zoom,
        translatedPan,
        pinchRef.current.zoom * ratio,
        midX,
        midY,
        MIN_ZOOM,
        MAX_ZOOM
      );
      setZoom(result.zoom);
      setPan(result.pan);
      return;
    }

    if (dragVertexRef.current !== null) {
      const dp = clientToDocPoint(e.clientX, e.clientY);
      if (!dp) return;
      const idx = dragVertexRef.current;
      setActivePoints((prev) => prev.map((p, i) => (i === idx ? dp : p)));
      if (e.pointerType === 'touch') {
        setTouchLoupe({ screenX: e.clientX, screenY: e.clientY - 76 });
        window.requestAnimationFrame(() => drawLoupePreview(dp));
      }
      return;
    }

    if (panStartRef.current) {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      if (!isPanningRef.current && Math.hypot(dx, dy) > PAN_THRESHOLD_PX) {
        isPanningRef.current = true;
      }
      if (isPanningRef.current) {
        const clamped = clampPanToBounds(stageSize.w, stageSize.h, baseCssW, baseCssH, zoom, {
          x: panStartRef.current.pan.x + dx,
          y: panStartRef.current.pan.y + dy,
        });
        setPan(clamped);
      }
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    const remainingPointers = pointersRef.current.size;

    if (remainingPointers < 2) {
      pinchRef.current = null;
    }

    if (dragVertexRef.current !== null) {
      dragVertexRef.current = null;
      setTouchLoupe(null);
      if (remainingPointers === 0) wasPinchingRef.current = false;
      return;
    }

    const start = pointerDownPosRef.current;
    const panned = isPanningRef.current;
    const pinched = wasPinchingRef.current;

    panStartRef.current = null;
    isPanningRef.current = false;

    if (remainingPointers === 0) {
      pointerDownPosRef.current = null;
      wasPinchingRef.current = false;
    }

    // Never place a point after a pinch, drag-pan, or while another finger is still down
    if (!start || !doc || panned || pinched || remainingPointers > 0) return;

    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (moved > PAN_THRESHOLD_PX) return;

    // Double-tap / double-click zoom in Pan mode
    if (tool === 'pan') {
      const now = Date.now();
      const prevTap = lastTapRef.current;
      if (prevTap && now - prevTap.time < DOUBLE_TAP_MS && Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 36) {
        lastTapRef.current = null;
        const rect = e.currentTarget.getBoundingClientRect();
        const fx = e.clientX - rect.left;
        const fy = e.clientY - rect.top;
        if (zoom >= 6) {
          resetView();
        } else {
          const next = zoomAtViewportPoint(stageSize.w, stageSize.h, baseCssW, baseCssH, zoom, pan, zoom * 2, fx, fy, MIN_ZOOM, MAX_ZOOM);
          setZoom(next.zoom);
          setPan(next.pan);
        }
      } else {
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      }
      return;
    }

    // In Crosshair Aim mode, single taps on canvas don't drop stray points — use Drop Point button
    if (aimMode) return;

    const dp = clientToDocPoint(e.clientX, e.clientY);
    if (dp) placeDocumentPoint(dp);
  };

  const handlePresetScaleChange = (presetId: NakshaScalePresetId) => {
    setPageScales((prev) => ({ ...prev, [currentPage]: createPresetPageScale(presetId) }));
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
      ctx.drawImage(baseCanvasRef.current, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height);
    }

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
      onAddNakshaPlotToReport({ ...plot, notes: `${plot.notes ?? ''} · ${edgeSummary}` }, snapshot);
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

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const strokeInv = 1 / Math.max(0.5, zoom);
  const livePrimaryText =
    tool === 'distance'
      ? `${formatNumber(metrics.openPathFt / edgeUnitFactorToFt, 2)} ${edgeUnitShortLabel}`
      : prefs.splitMode
        ? localizeBreakdown(formatSplitBreakdown(metrics.sqFt, prefs), lang)
        : `${formatNumber(metrics.sqFt, 2)} ${tr(lang, 'sqft')}`;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{tr(lang, 'nsTitle')}</h1>
          <p>{tr(lang, 'nsSubtitle')}</p>
        </div>
        <div className="row">
          <input ref={fileInputRef} type="file" accept="application/pdf,image/*" hidden onChange={handleFileChange} />
          <button type="button" className="btn btn-primary btn-sm" disabled={loadingDoc} onClick={() => fileInputRef.current?.click()}>
            <FileUp size={14} aria-hidden="true" />
            {loadingDoc ? tr(lang, 'loadingModule') : tr(lang, 'nsUploadBtn')}
          </button>
          {doc && (
            <>
              <button type="button" className="btn btn-sm" disabled={sendingOverlay} onClick={handleSendToSatelliteOverlay}>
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
          <button type="button" className="btn btn-primary" disabled={loadingDoc} onClick={() => fileInputRef.current?.click()}>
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
          <div className={`ns-stage-shell${isFullscreen ? ' is-fullscreen' : ''}`}>
            {/* Top Sheet, Zoom & Fullscreen Bar */}
            <div className="ns-topbar">
              <div className="row" style={{ gap: 6 }}>
                <span className="badge" style={{ maxWidth: 165, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {doc.name}
                </span>
                {doc.pageCount > 1 && (
                  <div className="row" style={{ gap: 4 }}>
                    <button type="button" className="btn btn-icon btn-sm" disabled={currentPage === 0} aria-label={tr(lang, 'nsPrevSheet')} onClick={() => switchPage(currentPage - 1)}>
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
                    <button type="button" className="btn btn-icon btn-sm" disabled={currentPage >= doc.pageCount - 1} aria-label={tr(lang, 'nsNextSheet')} onClick={() => switchPage(currentPage + 1)}>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>

              <div className="row" style={{ gap: 5 }}>
                <button
                  type="button"
                  className={`btn btn-sm${aimMode ? ' btn-primary' : ''}`}
                  style={{ minBlockSize: 30, padding: '2px 8px', fontSize: '0.75rem' }}
                  aria-pressed={aimMode}
                  onClick={() => setAimMode((a) => !a)}
                  title={aimMode ? tr(lang, 'nsAimMode') : tr(lang, 'nsDirectTap')}
                >
                  {aimMode ? <Crosshair size={13} aria-hidden="true" /> : <MousePointerClick size={13} aria-hidden="true" />}
                  {aimMode ? tr(lang, 'nsAimMode') : tr(lang, 'nsDirectTap')}
                </button>
                <span className={`badge${hdActive ? '' : ' badge-warn'}`} style={{ fontSize: '0.7rem' }}>
                  {Math.round(zoom * 100)}%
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
                <button type="button" className="btn btn-icon btn-sm" aria-label={tr(lang, 'nsZoomOut')} onClick={() => zoomAtCenter(1 / 1.35)}>
                  <ZoomOut size={14} />
                </button>
                <button type="button" className="btn btn-icon btn-sm" aria-label={tr(lang, 'nsZoomIn')} onClick={() => zoomAtCenter(1.35)}>
                  <ZoomIn size={14} />
                </button>
                <button type="button" className="btn btn-sm" style={{ minBlockSize: 30, padding: '2px 7px' }} onClick={resetView} title={tr(lang, 'nsFitScreen')}>
                  <Scan size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`btn btn-icon btn-sm${showHud ? ' btn-primary' : ''}`}
                  aria-pressed={showHud}
                  aria-label={tr(lang, 'nsHudOverlay')}
                  title={tr(lang, 'nsHudOverlay')}
                  onClick={() => setShowHud((h) => !h)}
                >
                  <Compass size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={tr(lang, 'nsExportPng')}
                  title={tr(lang, 'nsExportPng')}
                  onClick={() => {
                    const canvas = baseCanvasRef.current;
                    if (!canvas) return;
                    canvas.toBlob((blob) => {
                      if (!blob) return;
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `naksha-sheet-${currentPage + 1}.png`;
                      document.body.append(a);
                      a.click();
                      a.remove();
                      setTimeout(() => URL.revokeObjectURL(url), 1500);
                      notify(tr(lang, 'downloadedOk'));
                    }, 'image/png');
                  }}
                >
                  <Download size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={tr(lang, 'nsPrintSheet')}
                  title={tr(lang, 'nsPrintSheet')}
                  onClick={() => window.print()}
                >
                  <Printer size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={isFullscreen ? tr(lang, 'nsExitFullscreen') : tr(lang, 'nsFullscreen')}
                  title={isFullscreen ? tr(lang, 'nsExitFullscreen') : tr(lang, 'nsFullscreen')}
                  onClick={() => setIsFullscreen((f) => !f)}
                >
                  {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
                </button>
              </div>
            </div>

            {/* Interactive Canvas Viewport */}
            <div
              ref={stageRef}
              className="ns-stage"
              style={{ cursor: tool === 'pan' ? 'grab' : aimMode ? 'grab' : 'crosshair' }}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
            >
              {/* Floating compact area pill in fullscreen */}
              {isFullscreen && (
                <div className="ns-hud-pill" onPointerDown={stopBubble} onPointerUp={stopBubble}>
                  <span>{livePrimaryText}</span>
                  {tool !== 'distance' && activePoints.length >= 3 && (
                    <span className="mono" style={{ opacity: 0.85 }}>
                      · {formatNumber(metrics.dismil, 2)} {tr(lang, 'dismil')}
                    </span>
                  )}
                </div>
              )}

              {/* North Arrow Compass & Live Scale Bar HUD */}
              {showHud && (
                <>
                  <div className="ns-compass-hud" aria-hidden="true" title="North Arrow">
                    <svg width="34" height="34" viewBox="0 0 34 34" style={{ transform: `rotate(${sheetRotation}deg)` }}>
                      <polygon points="17,3 21,17 17,14 13,17" fill="#e28d54" />
                      <polygon points="17,31 21,17 17,20 13,17" fill="#9fb5aa" />
                      <text x="17" y="12" textAnchor="middle" fontSize="6" fontWeight="800" fill="#fff">N</text>
                    </svg>
                  </div>
                  {(() => {
                    const ftPerPx = activeScale.feetPerDocUnit / Math.max(1e-6, fitScale * zoom);
                    const targetFt = [10, 20, 50, 100, 200, 330, 500, 660, 1000, 2000, 5000].find(
                      (ft) => ft / ftPerPx >= 55 && ft / ftPerPx <= 165
                    ) ?? Math.max(1, Math.round(90 * ftPerPx));
                    const barPx = Math.min(180, Math.max(40, targetFt / ftPerPx));
                    return (
                      <div className="ns-scalebar-hud" aria-hidden="true">
                        <span>{formatNumber(targetFt, 0)} ft ({formatNumber(targetFt / 66, 1)} jarib)</span>
                        <div className="ns-scalebar-line" style={{ width: barPx }} />
                      </div>
                    );
                  })()}
                </>
              )}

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
                <canvas ref={baseCanvasRef} className="ns-base-canvas" style={{ width: baseCssW, height: baseCssH }} />
                <canvas ref={hiResCanvasRef} className="ns-hires-canvas" style={{ display: 'none' }} />

                <svg
                  ref={svgRef}
                  className="ns-svg-overlay"
                  viewBox={`0 0 ${baseCssW} ${baseCssH}`}
                  style={{ width: baseCssW, height: baseCssH }}
                >
                  {/* Saved Khesras on this sheet */}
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
                          <circle key={i} cx={q.x} cy={q.y} r={6.5 * strokeInv} fill="#d96b27" stroke="#fff" strokeWidth={2 * strokeInv} />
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

                  {/* Constant-size edge length labels & large invisible midpoint hit-targets */}
                  {activePoints.length >= 2 && (() => {
                    const segCount =
                      tool === 'distance' || activePoints.length === 2 ? activePoints.length - 1 : activePoints.length;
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
                            <g
                              style={{ cursor: 'pointer', pointerEvents: 'auto' }}
                              onPointerDown={(ev) => {
                                ev.stopPropagation();
                                const midDoc = { x: (dA.x + dB.x) / 2, y: (dA.y + dB.y) / 2 };
                                const next = [...activePoints];
                                next.splice(i + 1, 0, midDoc);
                                commitPoints(next);
                                setSelectedVertexIdx(i + 1);
                              }}
                              onPointerUp={stopBubble}
                            >
                              <circle cx={mx} cy={my} r={16 * strokeInv} fill="transparent" />
                              <circle
                                cx={mx}
                                cy={my}
                                r={5 * strokeInv}
                                fill="rgba(255,255,255,0.92)"
                                stroke="#145c43"
                                strokeWidth={1.6 * strokeInv}
                              />
                            </g>
                          )}
                        </g>
                      );
                    });
                  })()}

                  {/* Draggable vertex handles with large invisible r=22 touch hit-targets */}
                  {activePoints.map((pt, idx) => {
                    const q = docToSvgPoint(pt);
                    const isSelected = safeSelectedIdx === idx;
                    return (
                      <g
                        key={`pt-${idx}`}
                        style={{ cursor: 'grab', pointerEvents: 'auto' }}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          if (ev.button === 2) return; // handled by context menu delete
                          // Push pre-drag state to undo stack so Undo reverts vertex drags
                          setUndoStack((s) => [...s.slice(-30), activePoints]);
                          setRedoStack([]);
                          setSelectedVertexIdx(idx);
                          stageRef.current?.setPointerCapture(ev.pointerId);
                          dragVertexRef.current = idx;
                          if (ev.pointerType === 'touch') {
                            setTouchLoupe({ screenX: ev.clientX, screenY: ev.clientY - 76 });
                            window.requestAnimationFrame(() => drawLoupePreview(pt));
                          }
                        }}
                        onPointerUp={stopBubble}
                        onContextMenu={(ev) => {
                          ev.preventDefault();
                          ev.stopPropagation();
                          deleteVertexAt(idx);
                        }}
                      >
                        <circle cx={q.x} cy={q.y} r={22 * strokeInv} fill="transparent" />
                        {isSelected && (
                          <circle
                            cx={q.x}
                            cy={q.y}
                            r={13 * strokeInv}
                            fill="none"
                            stroke="#d96b27"
                            strokeWidth={2.5 * strokeInv}
                          />
                        )}
                        <circle
                          cx={q.x}
                          cy={q.y}
                          r={8.5 * strokeInv}
                          fill={isSelected ? '#d96b27' : '#145c43'}
                          stroke="#ffffff"
                          strokeWidth={2 * strokeInv}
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

              {/* Fixed Center Crosshair Reticle (Aim Mode) */}
              {aimMode && tool !== 'pan' && (
                <div className="ns-center-reticle" aria-hidden="true">
                  <span className="ns-center-reticle-dot" />
                </div>
              )}

              {/* Calibration status pill */}
              {tool === 'calibrate' && (
                <div
                  className="naksha-mode-pill"
                  role="status"
                  style={{ top: isFullscreen ? 46 : 10 }}
                  onPointerDown={stopBubble}
                  onPointerUp={stopBubble}
                >
                  <Ruler size={13} aria-hidden="true" />
                  <span>{calPoints.length === 0 ? tr(lang, 'nsCalHint1') : tr(lang, 'nsCalHint2')}</span>
                </div>
              )}

              {/* Real live circular 2.5x magnified canvas loupe on touch drag */}
              {touchLoupe && (
                <div className="ns-touch-loupe" style={{ left: touchLoupe.screenX, top: touchLoupe.screenY }}>
                  <canvas ref={loupeCanvasRef} width={LOUPE_SIZE} height={LOUPE_SIZE} />
                  <div className="ns-touch-loupe-cross" />
                </div>
              )}

              {/* Thumb-friendly Drop Point / Delete Selected bar above bottom toolbar */}
              {((aimMode && tool !== 'pan') || safeSelectedIdx !== null) && (
                <div className="ns-drop-bar" onPointerDown={stopBubble} onPointerUp={stopBubble}>
                  {aimMode && tool !== 'pan' && (
                    <button type="button" className="ns-drop-btn" onClick={handleDropCenterPoint}>
                      <Plus size={18} aria-hidden="true" /> {tr(lang, 'nsDropPoint')}
                    </button>
                  )}
                  {safeSelectedIdx !== null && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ borderRadius: 999, minBlockSize: 38, boxShadow: 'var(--shadow-md)' }}
                      onClick={() => deleteVertexAt(safeSelectedIdx)}
                    >
                      <Trash2 size={14} aria-hidden="true" /> {tr(lang, 'nsDeleteSelected')} (#{safeSelectedIdx + 1})
                    </button>
                  )}
                </div>
              )}

              {/* Bottom Floating Toolbar (event bubbling stopped) */}
              <div
                className="map-bottom-toolbar"
                role="toolbar"
                aria-label={tr(lang, 'nsTitle')}
                onPointerDown={stopBubble}
                onPointerUp={stopBubble}
                onClick={stopBubble}
              >
                <button
                  type="button"
                  className="map-tool-btn"
                  disabled={undoStack.length === 0}
                  onClick={() => {
                    const prev = undoStack[undoStack.length - 1];
                    setUndoStack((s) => s.slice(0, -1));
                    setRedoStack((r) => [...r, activePoints]);
                    setActivePoints(prev);
                    setSelectedVertexIdx(null);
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
                    setSelectedVertexIdx(null);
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
                    setSelectedVertexIdx(null);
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
                1 {doc.kind === 'pdf' ? 'pt' : 'px'} = {formatNumber(activeScale.feetPerDocUnit, 4)} {lengthUnitShort('ft', lang, 'ft')} · {tr(lang, 'nsDoubleTapHint')}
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
                {livePrimaryText}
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

            <div className="grid-2" style={{ gap: 8 }}>
              <div className="field">
                <label htmlFor="ns-khesra">{tr(lang, 'plotNo')}</label>
                <input id="ns-khesra" className="input" placeholder={tr(lang, 'nsKhesraPh')} value={khesraNo} onChange={(e) => setKhesraNo(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="ns-plotname">{tr(lang, 'mapPlotName')}</label>
                <input id="ns-plotname" className="input" placeholder={tr(lang, 'nsPlotNamePh')} value={plotName} onChange={(e) => setPlotName(e.target.value)} />
              </div>
            </div>

            <div className="stack" style={{ gap: 7 }}>
              <button type="button" className="btn btn-primary" disabled={activePoints.length < 3 || metrics.selfIntersecting} onClick={handleSavePlot}>
                <Save size={15} aria-hidden="true" /> {tr(lang, 'saveToCart')}
              </button>
              <button type="button" className="btn btn-terra" disabled={activePoints.length < 3 || metrics.selfIntersecting} onClick={() => onOpenInBatwara(buildSavedPlot())}>
                <GitBranch size={15} aria-hidden="true" /> {tr(lang, 'openInBatwara')}
              </button>
              <button type="button" className="btn" disabled={activePoints.length < 3 || metrics.selfIntersecting || exportingSnap} onClick={handleSendToReport}>
                <FileText size={15} aria-hidden="true" />
                {exportingSnap ? tr(lang, 'exporting') : tr(lang, 'addToReport')}
              </button>
            </div>

            <div className="stack" style={{ gap: 6, marginTop: 4 }}>
              <div className="field-label">
                {tr(lang, 'nsTracedPlots')} ({currentPageTraced.length})
              </div>
              {currentPageTraced.length === 0 ? (
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{tr(lang, 'nsNoTraced')}</div>
              ) : (
                currentPageTraced.map((tp) => (
                  <div
                    key={tp.id}
                    className="row-between"
                    style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--bg-subtle)', border: `1px solid ${tp.color}`, fontSize: '0.78rem' }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tp.name}</strong>
                      <span className="mono" style={{ color: 'var(--brand-primary)', fontSize: '0.72rem' }}>
                        {localizeBreakdown(formatSplitBreakdown(tp.areaSqFt, prefs), lang)}
                      </span>
                    </div>
                    <button type="button" className="btn btn-icon btn-sm" aria-label={tr(lang, 'remove')} onClick={() => setTracedPlots((prev) => prev.filter((x) => x.id !== tp.id))}>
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
              <input id="ns-cal-len" className="input mono" type="number" step="any" min="0.01" value={calLenInput} onChange={(e) => setCalLenInput(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="ns-cal-unit">{tr(lang, 'nsCalUnit')}</label>
              <select id="ns-cal-unit" className="select" value={calUnitId} onChange={(e) => setCalUnitId(e.target.value)}>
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
