import { LIMITS } from './constants';

/**
 * Compresses an uploaded logo/crest image file on a client canvas
 * so it stays compact inside Firestore (< 60 KB data URL) and renders crisply on PDFs.
 */
export async function compressSchoolLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPG, or WebP image file.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Logo image must be smaller than 5 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image file.'));
    el.src = dataUrl;
  });

  const maxSide = 160;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  // White backing ensures transparent PNG crests print cleanly as JPEG when needed
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let out = canvas.toDataURL('image/png');
  if (out.length > LIMITS.LOGO_DATA_URL_MAX) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    out = canvas.toDataURL('image/jpeg', 0.8);
  }
  if (out.length > LIMITS.LOGO_DATA_URL_MAX) {
    out = canvas.toDataURL('image/jpeg', 0.55);
  }
  if (out.length > LIMITS.LOGO_DATA_URL_MAX) {
    throw new Error('Logo image is still too large after compression. Try a simpler image.');
  }
  return out;
}

interface InkImageOptions {
  maxWidth: number;
  maxHeight: number;
  maxDataUrlLength: number;
  label: string;
}

/**
 * Compresses an uploaded signature or rubber datestamp image and removes
 * near-white paper backgrounds so the ink blends cleanly on report cards and PDFs.
 */
async function compressInkImage(file: File, options: InkImageOptions): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPG, or WebP image file.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error(`${options.label} image must be smaller than 5 MB.`);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image file.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, options.maxWidth / img.width, options.maxHeight / img.height);
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  // Strip near-white low-saturation paper pixels while keeping dark/blue/red ink intact
  try {
    const imgData = ctx.getImageData(0, 0, width, height);
    const pixels = imgData.data;
    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3];
      if (a < 16) continue;
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const spread = maxC - minC;
      if (r > 220 && g > 220 && b > 220 && spread < 28) {
        pixels[i + 3] = 0;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Keep original rendered image if pixel inspection fails
  }

  let out = canvas.toDataURL('image/png');
  if (out.length > options.maxDataUrlLength) {
    // Fallback to white-backed JPEG if PNG exceeds Firestore field bound
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    out = canvas.toDataURL('image/jpeg', 0.8);
  }
  if (out.length > options.maxDataUrlLength) {
    out = canvas.toDataURL('image/jpeg', 0.55);
  }
  if (out.length > options.maxDataUrlLength) {
    throw new Error(`${options.label} image is still too large. Try cropping closer to the ink.`);
  }
  return out;
}

export function compressSignatureImage(file: File): Promise<string> {
  return compressInkImage(file, {
    maxWidth: 320,
    maxHeight: 110,
    maxDataUrlLength: LIMITS.SIGNATURE_DATA_URL_MAX,
    label: 'Signature',
  });
}

export function compressDateStampImage(file: File): Promise<string> {
  return compressInkImage(file, {
    maxWidth: 220,
    maxHeight: 220,
    maxDataUrlLength: LIMITS.DATESTAMP_DATA_URL_MAX,
    label: 'Datestamp',
  });
}

