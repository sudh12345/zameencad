# ZameenCAD 2.0 — Bihar Land Intelligence & Survey CAD Platform

An offline-first, client-side Progressive Web App (PWA) for Bihar land measurement, cadastral Naksha PDF tracing, polygon partitioning (Batwara CAD), GIS plotting, A4 land reporting, and DXF/GeoJSON interoperability.

Built with **React 19 + TypeScript + Vite 8 + Vanilla CSS**. Zero backend dependencies, zero ads, full **English & हिन्दी (Hindi)** bilingual support, and adaptive **Light / Dark mode**.

> **Disclaimer:** Calculations, satellite traces, GPS fixes, and provisional Batwara splits are estimates only and do **not** establish legally verified property boundaries or official Bihar government land records. Regional Laggi and Kattha practices vary between villages and survey settlements; confirm with a local Amin or Bihar Bhumi records.

## Key Features

1. **Unified 11-Section Workspace**
   - Collapsible desktop sidebar, sticky topbar with active project chip, global `Ctrl+K` / `Cmd+K` **Command Palette**, and mobile drawer + bottom navigation.
   - Adaptive light/dark theme (`System` / `Light` / `Dark`) powered by CSS `light-dark()`.
2. **Operational Dashboard & Offline Project Management**
   - Real counts from IndexedDB/`localStorage` (no fabricated metrics), active unit standard, online/offline indicator, and storage usage estimate.
   - Full CRUD projects storing District, Anchal, Mouza, Khata, Khesra, Owner, Notes, and linked records, plus `.zproj.json` export/import.
3. **Bihar Naksha PDF Studio (Primary Map Workspace)**
   - Offline client-side multi-page PDF rendering via bundled `pdfjs-dist` worker.
   - Exact Bihar cadastral scales (`16" = 1 Mile`, `64" = 1 Mile`, `32" = 1 Mile`, `1:4000`, `1:1000`) plus 2-point manual calibration and per-page scale memory.
   - Focal-point pinch/wheel zoom, Crosshair Aim mode with `84×84` live `2.5×` magnifier loupe, rotatable North Arrow compass, dynamic scale bar, PNG export, Print, Report snapshot handoff, and one-tap **Send Page to Satellite Overlay**.
4. **GIS Satellite Map Workspace**
   - Leaflet map with **Satellite**, **Hybrid**, **Street (OSM)**, and **Terrain (OpenTopoMap)** layers.
   - Plot/Edit/Distance/Marker tools, rotatable scanned Naksha overlay, live cursor coordinates, scale bar, tile-error/offline indicator, **GeoJSON import/export**, and **DXF export**.
5. **Advanced Batwara CAD**
   - Equal, Ratio, and Percentage polygon partitioning with road/passage deductions.
   - Live mathematical reconciliation banner (`±0.05 sq.ft` tolerance), self-intersection & concavity warnings.
   - CAD Zoom/Pan/Fit/Reset, Undo/Redo, Add Rectangle, Vertex Snap, **ASCII DXF R12 import/export**, **GeoJSON export**, SVG/PNG/Share, and Report handoff.
6. **Bihar-Only Unit Engine**
   - Standards: Patna `5.5 Hath` (1,361.25 sq.ft), Mithila `1,760 sq.ft`, Tirhut `1,900 sq.ft`, Bhojpur/Saran `6 Hath`, Seemanchal/Kosi `5 Hath`, Small laggi `4 Hath`, full Laggi ladder, and custom `Laggi` / `Kattha` overrides.
   - Area units: Bigha, Kattha, Dhur, Dhurki, Furki, Kanwa, Dismil, Acre, Hectare, Are, Sq.ft, Sq.m, Sq.yd, Sq.kadi.
   - Length units: Feet, Kadi, Jarib, Hath, dynamic Laggi, Bitta, Yard, Meter, Inch, cm.
7. **Land Report Studio & Records**
   - A4 Portrait/Landscape report editor locked to light mode for consistent preview/print, live embedded map styling, Chauhhaddi, signatures, image compression, **Duplicate Report**, PDF/PNG/Share export.
   - Records hub with Map Cart (GeoJSON/DXF export), saved Batwara projects (reopen in CAD), saved Reports, Image-to-PDF merger, calculation history, and `.zmap.json` **Backup v3** (backward-compatible with v2).
8. **Offline-First PWA**
   - IndexedDB persistence (`zameencad_bihar_db`) for projects, reports, Batwara projects, and active Naksha PDFs.
   - Versioned service worker (`zameencad-bihar-v7`) with network-first HTML navigation, cache-first hashed bundles, and safe in-app update prompt.

## Development & Verification

```bash
npm install
npx tsc -b --noEmit
npm run lint
npm test
npm run build
```

For production preview:

```bash
npm run preview -- --host 127.0.0.1 --port 4173
```

## Notes on Offline vs Online Features
- **Works Offline:** App shell, Projects, Geometry Tools, Unit Converter, Floating Calculator, Naksha PDF Studio (local files & cached last session), Batwara CAD, Land Report Studio, Records & Backups, DXF/GeoJSON import/export.
- **Requires Internet:** Satellite/Hybrid/Street/Terrain map tiles and Nominatim location search.
