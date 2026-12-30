export interface ScaledDimensions {
  width: number;
  height: number;
  resized: boolean;
}

/**
 * Pure aspect-preserving downscale calculator. Returns original dimensions when
 * both sides are already within `maxDim`.
 */
export function computeScaledDimensions(width: number, height: number, maxDim: number): ScaledDimensions {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const safeMax = Math.max(16, Math.round(maxDim));
  const largest = Math.max(safeW, safeH);
  if (largest <= safeMax) {
    return { width: safeW, height: safeH, resized: false };
  }
  const scale = safeMax / largest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
    resized: true,
  };
}

export interface CompressedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  resized: boolean;
}

/**
 * Resize and compress an uploaded image file via an offscreen <canvas>.
 * - `mode: 'jpeg'`: always outputs JPEG (ideal for A4 report scans, white bg fill)
 * - `mode: 'preserve-png'`: preserves PNG/WebP transparency if present (ideal for Naksha map overlays)
 */
export async function compressImageFile(
  file: File | Blob,
  maxDim = 1600,
  quality = 0.82,
  mode: 'jpeg' | 'preserve-png' = 'jpeg'
): Promise<CompressedImageResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read image data.'));
    };
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode selected image file.'));
    el.src = dataUrl;
  });

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const dims = computeScaledDimensions(naturalW, naturalH, maxDim);

  const isAlphaFriendly =
    mode === 'preserve-png' && (file.type === 'image/png' || file.type === 'image/webp');

  // Skip re-encoding for already-small alpha-preserving PNG/WebP files
  if (isAlphaFriendly && !dims.resized) {
    return { dataUrl, width: dims.width, height: dims.height, resized: false };
  }

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl, width: naturalW, height: naturalH, resized: false };
  }

  if (!isAlphaFriendly) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, dims.width, dims.height);

  const outputMime = isAlphaFriendly ? 'image/png' : 'image/jpeg';
  const compressed =
    outputMime === 'image/png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', Math.min(0.95, Math.max(0.4, quality)));

  return {
    dataUrl: compressed,
    width: dims.width,
    height: dims.height,
    resized: dims.resized,
  };
}
