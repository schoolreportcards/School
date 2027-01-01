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
