# Changelog

All notable changes to **ZameenCAD Bihar** are documented in this file.

## [2.0.0] — 2026-12-30

### Highlights
Transformed ZameenCAD from a collection of land-measurement utilities into **ZameenCAD 2.0**, a unified, offline-first **Bihar Land Intelligence & Survey CAD Platform** with a professional GIS/CAD shell, adaptive light/dark theme, full project management, real DXF R12 & GeoJSON interoperability, and mathematical partition reconciliation.

### Added
- **Unified 11-Section Application Shell** (`src/App.tsx`, `src/styles/tokens.css`, `src/styles/global.css`):
  - Collapsible desktop forest-green sidebar (`240px` / `64px`) with grouped navigation (`Dashboard`, `Projects`, `Land Measurement`, `Map Workspace`, `Naksha Studio`, `Batwara CAD`, `Geometry Tools`, `Unit Converter`, `Land Reports`, `Records & History`, `Settings`).
  - Sticky top toolbar displaying active route title, active project chip, `Ctrl+K` / `Cmd+K` **Command Palette** (`src/components/CommandPalette.tsx`), calculator shortcut (`Ctrl+.`), tri-state theme toggle, EN/HI language toggle, and active Bihar unit standard badge.
  - Responsive mobile header, slide-out navigation drawer (all 11 sections), and compact 5-slot bottom quick nav.
- **Adaptive Light / Dark Design System** (`src/styles/tokens.css`, `src/utils/theme.ts`, `index.html`):
  - Semantic CSS tokens using `light-dark()` with `prefers-color-scheme` fallbacks and `<meta name="color-scheme">` FOUC-prevention script.
  - Deep forest green primary, muted sage secondary, warm terracotta accent, soft warm neutral canvas, and charcoal dark mode.
  - `.a4-paper` report preview locked to `color-scheme: only light` so reports preview and print consistently regardless of UI theme.
- **Operational Dashboard** (`src/components/DashboardView.tsx`):
  - Live counts from IndexedDB/`localStorage` (zero fabricated metrics), quick actions wired to real workflows, recent projects/plots/Batwara/reports lists, active Bihar standard summary, online/offline indicator, and `navigator.storage.estimate()` usage readout.
- **Offline Project Management** (`src/components/ProjectsView.tsx`, `src/utils/projects.ts`, `src/utils/idb.ts`):
  - Create, open/set active, edit, duplicate, archive/restore, and confirm-delete (`ConfirmDialog`) land projects containing District, Anchal/Block, Mouza, Khata, Khesra, Owner, Notes, and linked counts.
  - Search, status filter (`Active` / `Archived` / `All`), sort (`Recently Modified` / `Created` / `Name`), and single-project `.zproj.json` export/import.
- **Land Measurement Hub & Parcel Comparison** (`src/components/MeasureHubView.tsx`):
  - Formula & regional-variation breakdown banner reminding users that Bihar Laggi/Kattha practices vary by village.
  - Side-by-side **Parcel Comparison** table comparing saved plots in sq.ft, Dismil, and active Bihar standard.
- **GIS Map Workspace Upgrades** (`src/components/SatelliteMap.tsx`):
  - Added **OpenTopoMap Terrain** layer alongside Satellite, Hybrid, and Street layers.
  - Added **Marker** tool for dropping numbered draggable field pins.
  - Added live cursor `lat, lng` coordinate readout, `L.control.scale()`, and tile-error/offline status banner.
  - Added **GeoJSON import/export** and **DXF export**.
- **Advanced Batwara CAD Upgrades** (`src/components/BatwaraCAD.tsx`, `src/utils/batwaraValidation.ts`):
  - Integrated mathematical reconciliation validator (`±0.05 sq.ft` tolerance) comparing `originalArea` against `sumParcels + roadArea`, flagging self-intersections, concavity, zero-area parcels, and invalid percentage sums.
  - Added CAD **Zoom In / Out / Fit / Reset View**, pan on canvas background drag, wheel zoom, **Undo / Redo**, **Add Rectangle**, and **Vertex Snap** toggle.
  - Added real ASCII **DXF R12** import/export and **GeoJSON** export.
- **Naksha Studio Upgrades** (`src/components/NakshaStudio.tsx`):
  - Added toggleable **North Arrow Compass** (tracks sheet rotation) and dynamic **Scale Bar** HUD (`ft` & `jarib`).
  - Added **Export PNG** (current sheet) and **Print Sheet** buttons.
- **Land Report Studio Upgrades** (`src/components/LandReportEditor.tsx`):
  - Added one-tap **Duplicate Report** button in the ribbon.
- **Real Interoperability Modules**:
  - `src/utils/dxf.ts`: ASCII DXF R12 (`AC1009`) exporter (`POLYLINE` + `VERTEX` + `SEQEND`) and importer (`LWPOLYLINE` and `POLYLINE`).
  - `src/utils/geojson.ts`: RFC 7946 `FeatureCollection` exporter and safe parser (`Polygon` / `MultiPolygon`).
- **Safe PWA Service Worker Update Flow** (`public/sw.js`, `src/main.tsx`):
  - Bumped cache to `zameencad-bihar-v7`.
  - Replaced silent `skipWaiting()` with explicit `{ type: 'SKIP_WAITING' }` messaging and an in-app reload banner when a new version is installed.
- **Portable Backup v3** (`src/utils/storage.ts`, `src/components/RecordsView.tsx`):
  - Upgraded `.zmap.json` backup schema to `version: 3` including `projects[]` while keeping full backward compatibility with `version: 2` backups.
- **Dedicated Settings Page** (`src/components/SettingsView.tsx`):
  - Tri-state theme selector, EN/HI language toggle, Bihar standard & custom Laggi/Kattha inputs, custom length/area unit builders, offline/storage diagnostics, and backup export.
- **Reusable UI Primitives**: `ConfirmDialog.tsx`, `EmptyState.tsx`, `CommandPalette.tsx`.
- **Unit Tests** (`src/__tests__/zameencad.test.ts`):
  - Added tests for DXF R12 round-trip area conservation, GeoJSON round-trip & malformed input safety, Batwara reconciliation & validation, Projects CRUD/filter/sort helpers, and Backup v3/v2 compatibility.

### Preserved
- React 19 + TypeScript + Vite 8 + Vanilla CSS architecture with zero backend dependencies.
- `base: '/zameencad/'` GitHub Pages build setup, `public/manifest.webmanifest`, and `.github/workflows/deploy.yml`.
- All Bihar unit standards (`5.5H`, `1,760` Mithila, `1,900` Tirhut, `6H`, `5H`, `4H`, Laggi ladder, custom overrides), Geometry Calculator, Unit Converter, Floating Calculator, Naksha PDF Studio (`pdfjs-dist` bundled worker, focal-point pinch zoom, Crosshair Aim mode, `84×84` live `2.5×` loupe, per-page scale memory), Satellite Naksha Overlay, Land Report A4 Editor, Image-to-PDF merger, and Web Share API integration.

### Removed
- Removed obsolete `src/components/HomeView.tsx` (replaced by `src/components/DashboardView.tsx`).

### Known Limitations
- Satellite/Hybrid/Street/Terrain map tiles and Nominatim place search require internet connectivity; offline work uses cached app shell, IndexedDB projects, saved plots, Naksha PDFs, Geometry Tools, Unit Converter, Batwara CAD, and Reports.
- Polygon splitting uses Sutherland-Hodgman half-plane clipping, which is exact for convex parcels; concave parcels display a warning banner.
- All GPS, satellite, and scanned Naksha measurements are provisional estimates and do not constitute legally verified cadastral surveys or government-approved Bihar land records.
