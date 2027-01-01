import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(width, height, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter none
    pixels.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', compressed), chunk('IEND', Buffer.alloc(0))]);
}

function sdfRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = Math.round(Math.min(1, alpha + (buf[idx + 3] / 255) * inv) * 255);
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const bgR = 27, bgG = 67, bgB = 50; // #1B4332
  const scale = maskable ? 0.72 : 0.94;
  const cx = size / 2;
  const cy = size / 2;

  // Map pixel to 512x512 virtual canvas centered at (256, 256)
  const docHw = 148 * scale;
  const docHh = 172 * scale;
  const docR = 28 * scale;
  const aa = Math.max(1, size / 256);

  const rects = [
    // Title header bar
    { x: 148, y: 132, w: 136, h: 22, r: 6, color: [27, 67, 50], a: 1 },
    // Subtitle bar
    { x: 148, y: 168, w: 96, h: 12, r: 4, color: [100, 116, 139], a: 1 },
    // Top rule
    { x: 148, y: 201, w: 216, h: 6, r: 3, color: [203, 213, 225], a: 1 },
    // Row 1
    { x: 148, y: 228, w: 144, h: 14, r: 4, color: [148, 163, 184], a: 1 },
    { x: 320, y: 228, w: 44, h: 14, r: 4, color: [27, 67, 50], a: 1 },
    // Row 2
    { x: 148, y: 264, w: 128, h: 14, r: 4, color: [148, 163, 184], a: 1 },
    { x: 320, y: 264, w: 44, h: 14, r: 4, color: [27, 67, 50], a: 1 },
    // Row 3
    { x: 148, y: 300, w: 152, h: 14, r: 4, color: [148, 163, 184], a: 1 },
    { x: 320, y: 300, w: 44, h: 14, r: 4, color: [27, 67, 50], a: 1 },
    // Bottom rule
    { x: 148, y: 337, w: 216, h: 6, r: 3, color: [203, 213, 225], a: 1 },
    // Signature line
    { x: 148, y: 371, w: 112, h: 12, r: 4, color: [27, 67, 50], a: 0.28 },
  ];

  const sealX = cx + (332 - 256) * (size / 512) * scale;
  const sealY = cy + (378 - 256) * (size / 512) * scale;
  const sealR = 25 * (size / 512) * scale;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const px = x + 0.5;
      const py = y + 0.5;

      // Background
      if (maskable) {
        buf[idx] = bgR;
        buf[idx + 1] = bgG;
        buf[idx + 2] = bgB;
        buf[idx + 3] = 255;
      } else {
        const bgDist = sdfRoundedRect(px, py, cx, cy, size / 2, size / 2, size * 0.19);
        const bgAlpha = Math.max(0, Math.min(1, 0.5 - bgDist / aa));
        buf[idx] = bgR;
        buf[idx + 1] = bgG;
        buf[idx + 2] = bgB;
        buf[idx + 3] = Math.round(bgAlpha * 255);
      }

      if (buf[idx + 3] === 0) continue;

      // White report card sheet
      const dDoc = sdfRoundedRect(px, py, cx, cy, docHw * (size / 512), docHh * (size / 512), docR * (size / 512));
      if (dDoc < aa) {
        const aDoc = Math.max(0, Math.min(1, 0.5 - dDoc / aa));
        blendPixel(buf, idx, 255, 255, 255, aDoc);
      }

      // Inner lines
      const unit = (size / 512) * scale;
      for (const rect of rects) {
        const rcx = cx + (rect.x + rect.w / 2 - 256) * unit;
        const rcy = cy + (rect.y + rect.h / 2 - 256) * unit;
        const d = sdfRoundedRect(px, py, rcx, rcy, (rect.w / 2) * unit, (rect.h / 2) * unit, rect.r * unit);
        if (d < aa) {
          const a = Math.max(0, Math.min(1, 0.5 - d / aa)) * rect.a;
          blendPixel(buf, idx, rect.color[0], rect.color[1], rect.color[2], a);
        }
      }

      // Seal circle
      const dSeal = Math.hypot(px - sealX, py - sealY) - sealR;
      if (dSeal < aa) {
        const aSeal = Math.max(0, Math.min(1, 0.5 - dSeal / aa));
        blendPixel(buf, idx, 27, 67, 50, aSeal);

        // Simple checkmark inside seal using two segment distances
        const p1 = [sealX - sealR * 0.42, sealY + sealR * 0.02];
        const p2 = [sealX - sealR * 0.12, sealY + sealR * 0.30];
        const p3 = [sealX + sealR * 0.44, sealY - sealR * 0.28];
        const distToSeg = (a, b) => {
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)));
          return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
        };
        const stroke = Math.max(1.2, sealR * 0.22);
        const dCheck = Math.min(distToSeg(p1, p2), distToSeg(p2, p3)) - stroke / 2;
        if (dCheck < aa) {
          const aCheck = Math.max(0, Math.min(1, 0.5 - dCheck / aa));
          blendPixel(buf, idx, 255, 255, 255, aCheck);
        }
      }
    }
  }

  return encodePNG(size, size, buf);
}

const outDir = path.resolve('public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIcon(180, true));
console.log('Generated PWA PNG icons in public/');
