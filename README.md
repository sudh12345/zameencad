# ZameenCAD

Offline-first Progressive Web App (PWA) for Indian land measurement, regional unit conversion, satellite polygon plotting, CAD-style **Batwara** land division, and printable A4 land reports.

> **Disclaimer:** All outputs are provisional estimates for planning and educational use only — not a legally binding cadastral survey. Verify laggi, boundaries, and records with your local Amin or state revenue portal.

## Features

- **Regional Unit Engine (13 Presets + Custom Units)**
  - `Bihar` (`4–9` hath Laggi presets + custom Laggi `1–20` hath), `Assam`, `Uttar Pradesh`, `Jharkhand`, `West Bengal`, `Rajasthan`, `Madhya Pradesh`, `Punjab / Haryana`, `Maharashtra`, `Gujarat`, `Odisha`, `Tamil Nadu / Kerala / Karnataka`, and `Global / Metric`.
  - Carry-over **Split Mode** (`Bigha → Kattha → Dhur → Dhurki`, `Bigha → Katha → Lecha`, `Bigha → Biswa → Biswansi`, etc.) so rounded results never show `20 Dhur` or `20 Kattha`.
  - Survey length units including Gunter's `Jarib` (`66 ft`), `Kadi` (`0.66 ft`), `Hath` (`1.5 ft`), dynamic `Laggi`, `ft`, `m`, `yard`, `in`, and `cm`.
  - Custom measuring unit and custom area unit builders.
- **Geometry Area Calculators**
  - Multi-shape generator with live scaled SVG diagrams for **Heron's Triangle**, **4-Sided + Diagonal (`AC`/`BD`)**, **Parallel Plot (Amin method)** with skew warning, **Right Triangle**, **Square**, and **Rectangle**.
- **Land Calculator (`Simple` & `Units`)**
  - Safe recursive-descent math parser (no `eval()`) supporting `+`, `-`, `×`, `÷`, `%`, parentheses, and `√`.
  - Chained regional multi-unit addition/subtraction with `Tab` cycling.
- **Satellite Map Measure (Leaflet + Esri ArcGIS World Imagery)**
  - Satellite, Hybrid labels, and OpenStreetMap Street layer switcher.
  - Nominatim location search, live GPS accuracy indicator (`±10 m` warning), draggable corner pins, edge distance labels (`ft`/`m`/`kadi`), WGS84 ellipsoidal tangent-plane polygon math, bowtie self-intersection guard, and undo/redo.
- **Batwara CAD (Land Division)**
  - Interactive SVG canvas with snap grid, draggable vertices, cut angle slider (`0°–180°`), `Equal` / `Ratio` / `Percent` share modes, optional road/passage strip, Sutherland-Hodgman half-plane clipping with binary-search area equalization, SVG/PNG export, and send-to-report.
- **A4 Land Report Editor & Signatures**
  - 4-tab ribbon (`Home`, `Insert`, `Map Editing`, `Page`), portrait/landscape A4 paper (`Blank` / `Bordered` / `Grid`), editable `Mouza`/`Khata`/`Khesra`/`Chauhaddi` fields, compass rose SVG, legend table, canvas signature pad (Seller, Buyer, Surveyor/Amin), print stylesheet, and client-side PDF/PNG export.
- **Records & Offline Utilities**
  - Local `localStorage` persistence for `Map Cart`, `Batwara Projects`, `My Reports`, and `History`.
  - Portable `.zmap.json` backup export/import and offline `Image to PDF` merger.
  - Bilingual English / Hindi (`हिन्दी`) toggle.

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npx tsc -b --noEmit
npm run build
npm run preview
```

## Tech Stack

- **React 19** + **TypeScript** + **Vite** + Vanilla CSS design tokens
- **Leaflet** (Esri ArcGIS World Imagery, OpenStreetMap)
- **lucide-react**, **jsPDF**, **html2canvas**
- Web App Manifest + offline Service Worker (`public/sw.js`)
