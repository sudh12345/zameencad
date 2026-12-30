import type { LatLngPoint, Point2D, SavedMapPlot } from '../types';

export interface GeoJsonFeature {
  type: 'Feature';
  properties: Record<string, string | number | boolean | null>;
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'LineString'; coordinates: number[][] };
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export function exportPlotsToGeoJson(plots: SavedMapPlot[]): GeoJsonFeatureCollection {
  const features: GeoJsonFeature[] = [];
  for (const p of plots) {
    if (p.latLngs && p.latLngs.length >= 3) {
      const ring = p.latLngs.map((pt) => [pt.lng, pt.lat]);
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
      features.push({
        type: 'Feature',
        properties: {
          id: p.id,
          name: p.name,
          source: p.source,
          khataNo: p.khataNo ?? null,
          khesraNo: p.khesraNo ?? null,
          mauza: p.mauza ?? null,
          areaSqFt: Number(p.areaSqFt.toFixed(2)),
          perimeterFt: Number(p.perimeterFt.toFixed(2)),
        },
        geometry: { type: 'Polygon', coordinates: [ring] },
      });
    } else if (p.localPoints && p.localPoints.length >= 3) {
      const ring = p.localPoints.map((pt) => [Number(pt.x.toFixed(4)), Number(pt.y.toFixed(4))]);
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
      features.push({
        type: 'Feature',
        properties: {
          id: p.id,
          name: p.name,
          source: p.source,
          crs: 'LOCAL_FT',
          khataNo: p.khataNo ?? null,
          khesraNo: p.khesraNo ?? null,
          mauza: p.mauza ?? null,
          areaSqFt: Number(p.areaSqFt.toFixed(2)),
          perimeterFt: Number(p.perimeterFt.toFixed(2)),
        },
        geometry: { type: 'Polygon', coordinates: [ring] },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

export function exportLocalPolygonToGeoJson(
  points: Point2D[],
  properties: Record<string, string | number | boolean | null>
): GeoJsonFeatureCollection {
  const ring = points.map((pt) => [Number(pt.x.toFixed(4)), Number(pt.y.toFixed(4))]);
  if (ring.length >= 3) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
  }
  return {
    type: 'FeatureCollection',
    features:
      ring.length >= 3
        ? [{ type: 'Feature', properties: { ...properties, crs: 'LOCAL_FT' }, geometry: { type: 'Polygon', coordinates: [ring] } }]
        : [],
  };
}

export interface ParsedGeoJsonPolygon {
  name: string;
  coordinates: LatLngPoint[];
  properties: Record<string, unknown>;
}

/**
 * Safely parses GeoJSON FeatureCollection / Feature / Polygon / MultiPolygon
 * into validated `[lat, lng]` coordinate arrays.
 */
export function parseGeoJsonPolygons(rawText: string): ParsedGeoJsonPolygon[] {
  let obj: unknown;
  try {
    obj = JSON.parse(rawText);
  } catch {
    return [];
  }
  if (!obj || typeof obj !== 'object') return [];
  const root = obj as Record<string, unknown>;

  const rawFeatures: Array<Record<string, unknown>> = [];
  if (root.type === 'FeatureCollection' && Array.isArray(root.features)) {
    for (const f of root.features) {
      if (f && typeof f === 'object') rawFeatures.push(f as Record<string, unknown>);
    }
  } else if (root.type === 'Feature') {
    rawFeatures.push(root);
  } else if (root.type === 'Polygon' || root.type === 'MultiPolygon') {
    rawFeatures.push({ type: 'Feature', geometry: root, properties: {} });
  }

  const out: ParsedGeoJsonPolygon[] = [];
  const parseRing = (ring: unknown): LatLngPoint[] => {
    if (!Array.isArray(ring)) return [];
    const pts: LatLngPoint[] = [];
    for (const pair of ring) {
      if (
        Array.isArray(pair) &&
        pair.length >= 2 &&
        typeof pair[0] === 'number' &&
        typeof pair[1] === 'number' &&
        Number.isFinite(pair[0]) &&
        Number.isFinite(pair[1])
      ) {
        pts.push({ lng: pair[0], lat: pair[1] });
      }
    }
    if (pts.length >= 2) {
      const f = pts[0];
      const l = pts[pts.length - 1];
      if (Math.abs(f.lat - l.lat) < 1e-10 && Math.abs(f.lng - l.lng) < 1e-10) {
        pts.pop();
      }
    }
    return pts;
  };

  rawFeatures.forEach((f, idx) => {
    const geom = f.geometry as Record<string, unknown> | undefined;
    const props = (f.properties && typeof f.properties === 'object' ? f.properties : {}) as Record<string, unknown>;
    const name = typeof props.name === 'string' && props.name.trim() ? props.name.trim() : `Imported Polygon ${idx + 1}`;
    if (!geom || typeof geom !== 'object') return;

    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates) && geom.coordinates.length > 0) {
      const pts = parseRing(geom.coordinates[0]);
      if (pts.length >= 3) out.push({ name, coordinates: pts, properties: props });
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      geom.coordinates.forEach((poly, pIdx) => {
        if (Array.isArray(poly) && poly.length > 0) {
          const pts = parseRing(poly[0]);
          if (pts.length >= 3) {
            out.push({ name: `${name} #${pIdx + 1}`, coordinates: pts, properties: props });
          }
        }
      });
    }
  });

  return out;
}
