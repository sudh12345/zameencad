# ZameenCAD Bihar

Offline-first **Bihar** land measurement Progressive Web App (PWA) featuring district **Laggi & Kattha** presets, geometry calculators, satellite polygon plotting, CAD-style **Batwara** land division, and printable A4 land reports.

> **Disclaimer:** All outputs are provisional estimates for planning and educational use only — not a legally binding cadastral survey. Verify laggi, boundaries, and Jamabandi records with your local Amin or the Bihar Bhumi portal.

## Features

- **Bihar-Only Unit Engine (`src/data/units.ts`)**
  - **Popular District / Belt Standards**: `5.5 Hath` Patna/Bihar (`1,361.25 sq.ft`), `1,760 sq.ft` Mithila/Darbhanga/Madhubani, `1,900 sq.ft` Tirhut/Muzaffarpur/Vaishali, `6 Hath` Bhojpur/Saran/Siwan (`1,620 sq.ft`), `5 Hath` Seemanchal/Kosi (`1,125 sq.ft`), `4 Hath` small pockets (`720 sq.ft`).
  - **Exact Laggi Formula Ladder** (`(hath × 1.5)² × 20`): `4.5`, `6.25`, `6.5`, `7`, `7.5`, `8`, `8.5`, `9` Hath.
  - **Dual Custom Overrides**: Custom Laggi (`1–20` Hath) or Custom Kattha (`100–20,000` sq.ft). Setting one clears the other.
  - **Bihar Area Units**: `Bigha`, `Kattha`, `Dhur`, `Dhurki`, `Furki` (`1/20 Dhurki`), `Kanwa` (`1/16 Kattha`), `Dismil` (`435.6 sq.ft`), `Acre`, `Hectare`, `Are`, `Sq.ft`, `Sq.Mtr`, `Sq.Yd`, `Sq.Kadi`.
  - **Bihar Survey Length Units**: `ft`, `Kadi` (`0.66 ft`), `Jarib` (`66 ft`), `Hath` (`1.5 ft`), dynamic `Laggi`, `Bitta` (`0.75 ft`), `Yard`, `m`, `in`, `cm`.
  - Carry-over **Split Mode** (`Bigha → Kattha → Dhur → Dhurki`) guaranteeing zero `"20 Dhur"` or `"20 Kattha"` rounding artifacts.
- **Geometry Area Calculators & Land Calculator**
  - Multi-shape generator with scaled SVG diagrams for Heron's Triangle, 4-Sided + Diagonal (`AC`/`BD`), Parallel Plot (Amin method with skew warning), Right Triangle, Square, and Rectangle.
  - Safe recursive-descent `Simple` calculator (no `eval()`) and chained Bihar `Units` arithmetic.
- **Satellite Map Measure (Leaflet + Esri ArcGIS World Imagery)**
  - Open-path distance measurement (`openPathM` / `openPathFt`) separate from closed-loop polygon perimeter.
  - WGS84 ellipsoidal tangent-plane math, bowtie self-intersection guard, draggable corner pins, GPS accuracy warning (`±10 m`), undo/redo, and Nominatim search.
- **Batwara CAD (Land Division)**
  - Frozen SVG drag transform snapshot during vertex drag, concave polygon warning (`isPolygonConvex()`), cut angle slider (`0°–180°`), `Equal` / `Ratio` / `Percent` modes, optional road/passage strip, reopenable saved projects, and safe SVG/PNG export.
- **A4 Land Report Editor & Signatures**
  - Click any embedded map to customize stroke width, tint, opacity, and width from the `Map Editing` ribbon tab.
  - Canvas signature pad, `Mouza`/`Khata`/`Khesra`/`Chauhaddi` fields, compass rose SVG, print stylesheet, and `jsPDF` + `html2canvas` PDF/PNG export.
- **Offline PWA & Utilities**
  - Service worker (`public/sw.js`, `zameencad-bihar-v2`) with network-first HTML navigation and cache-first hashed `/assets/*` bundles.
  - Validated `.zmap.json` backup export/import, `QuotaExceededError` handling, `Image to PDF` with WebP/non-JPEG canvas conversion, and persisted English / Hindi (`हिन्दी`) preference.

## Development & Verification

Requires Node `^20.19.0 || >=22.12.0`.

```bash
npm install
npm run dev
```

Checks and production build:

```bash
npx tsc -b --noEmit
npm run lint
npm test
npm run build
```

## Tech Stack

- **React 19** + **TypeScript** + **Vite** + Vanilla CSS
- **Leaflet** (Esri ArcGIS World Imagery, OpenStreetMap)
- **lucide-react**, **jsPDF**, **html2canvas**, **Vitest**, **oxlint**
