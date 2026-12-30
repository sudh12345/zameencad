export interface GeoBoundsBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export const NAKSHA_MIN_OPACITY = 0.1;
export const NAKSHA_MAX_OPACITY = 1;
export const NAKSHA_MIN_ROTATION = -180;
export const NAKSHA_MAX_ROTATION = 180;

export function clampOverlayOpacity(value: number): number {
  if (!Number.isFinite(value)) return 0.55;
  return Math.min(NAKSHA_MAX_OPACITY, Math.max(NAKSHA_MIN_OPACITY, Math.round(value * 100) / 100));
}

export function normalizeOverlayRotation(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let r = deg % 360;
  if (r > 180) r -= 360;
  if (r < -180) r += 360;
  return Math.max(NAKSHA_MIN_ROTATION, Math.min(NAKSHA_MAX_ROTATION, Math.round(r * 10) / 10));
}

export function buildOverlayTransform(rotationDeg: number): string {
  const safe = normalizeOverlayRotation(rotationDeg);
  return `rotate(${safe}deg)`;
}

/**
 * Ensures SW/NE corners stay ordered properly even if a user drags one corner
 * past the opposite corner.
 */
export function normalizeOverlayBounds(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): GeoBoundsBox {
  return {
    south: Math.min(a.lat, b.lat),
    west: Math.min(a.lng, b.lng),
    north: Math.max(a.lat, b.lat),
    east: Math.max(a.lng, b.lng),
  };
}

/**
 * Computes initial geographic bounds centered inside the current map viewport
 * while preserving the uploaded naksha scan's aspect ratio (accounting for cosine
 * latitude scaling in Web Mercator).
 */
export function computeInitialOverlayBounds(
  viewBounds: GeoBoundsBox,
  imgWidth: number,
  imgHeight: number,
  fillFraction = 0.68
): GeoBoundsBox {
  const safeFill = Math.min(0.95, Math.max(0.2, fillFraction));
  const centerLat = (viewBounds.south + viewBounds.north) / 2;
  const centerLng = (viewBounds.west + viewBounds.east) / 2;
  const cosLat = Math.max(0.2, Math.cos((centerLat * Math.PI) / 180));

  const viewSpanLat = Math.max(0.0004, Math.abs(viewBounds.north - viewBounds.south));
  const viewSpanLng = Math.max(0.0004, Math.abs(viewBounds.east - viewBounds.west));

  // Convert visual spans to approximate proportional units
  const viewVisualW = viewSpanLng * cosLat;
  const viewVisualH = viewSpanLat;

  const imgAspect =
    Number.isFinite(imgWidth) && Number.isFinite(imgHeight) && imgWidth > 0 && imgHeight > 0
      ? imgWidth / imgHeight
      : 1.4;

  const maxVisualW = viewVisualW * safeFill;
  const maxVisualH = viewVisualH * safeFill;

  let targetVisualW = maxVisualW;
  let targetVisualH = targetVisualW / imgAspect;
  if (targetVisualH > maxVisualH) {
    targetVisualH = maxVisualH;
    targetVisualW = targetVisualH * imgAspect;
  }

  const halfLat = targetVisualH / 2;
  const halfLng = targetVisualW / cosLat / 2;

  return {
    south: centerLat - halfLat,
    north: centerLat + halfLat,
    west: centerLng - halfLng,
    east: centerLng + halfLng,
  };
}
