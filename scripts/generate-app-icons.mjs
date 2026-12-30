import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const SOURCE_ICON = path.join(ROOT, 'assets', 'CAP_dark_icon.png');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ASSETS_DIR = path.join(ROOT, 'assets');
const ANDROID_RES_DIR = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');

// Primary purple brand color sampled from assets/CAP_dark_icon.png badge
const PURPLE = { r: 98, g: 73, b: 253, alpha: 1 };
const PURPLE_HEX = '#6249FD';

// Crop region for the rounded-square purple badge in the 626x626 source image
const BADGE_CROP = { left: 165, top: 166, width: 295, height: 295 };

/**
 * Builds a multi-resolution PNG-in-ICO buffer.
 * @param {Array<{ size: number, buffer: Buffer }>} entries
 */
function buildIcoBuffer(entries) {
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type: ICO
  header.writeUInt16LE(count, 4);

  let offset = headerSize;
  const chunks = [header];

  entries.forEach((entry, index) => {
    const dirOffset = 6 + index * 16;
    const dim = entry.size >= 256 ? 0 : entry.size;
    header.writeUInt8(dim, dirOffset);
    header.writeUInt8(dim, dirOffset + 1);
    header.writeUInt8(0, dirOffset + 2); // Colors
    header.writeUInt8(0, dirOffset + 3); // Reserved
    header.writeUInt16LE(1, dirOffset + 4); // Planes
    header.writeUInt16LE(32, dirOffset + 6); // BPP
    header.writeUInt32LE(entry.buffer.length, dirOffset + 8);
    header.writeUInt32LE(offset, dirOffset + 12);
    chunks.push(entry.buffer);
    offset += entry.buffer.length;
  });

  return Buffer.concat(chunks);
}

/**
 * Extracts the inner CA glyph from the cropped badge as a clean transparent PNG
 * by keying out the uniform purple background (with smooth edge feathering).
 */
async function extractTransparentGlyph(badgeRaw, width, height, channels) {
  const out = Buffer.alloc(width * height * 4);
  // Ignore the 4 corner regions where dark-navy rounded-rect corners live
  const cornerSize = 48;
  let minX = width, minY = height, maxX = 0, maxY = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const outIdx = (y * width + x) * 4;
      const r = badgeRaw[idx];
      const g = badgeRaw[idx + 1];
      const b = badgeRaw[idx + 2];

      const inCorner =
        (x < cornerSize || x >= width - cornerSize) &&
        (y < cornerSize || y >= height - cornerSize);
      const inOuterEdge = x < 8 || x >= width - 8 || y < 8 || y >= height - 8;
      if (inCorner || inOuterEdge) {
        out[outIdx + 3] = 0;
        continue;
      }

      // Euclidean RGB distance from the purple background
      const dist = Math.hypot(r - PURPLE.r, g - PURPLE.g, b - PURPLE.b);
      let alpha = 0;
      if (dist <= 28) {
        alpha = 0;
      } else if (dist >= 75) {
        alpha = 255;
      } else {
        alpha = Math.round(((dist - 28) / (75 - 28)) * 255);
      }

      out[outIdx] = r;
      out[outIdx + 1] = g;
      out[outIdx + 2] = b;
      out[outIdx + 3] = alpha;

      if (alpha > 16) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  const trimmed = await sharp(out, { raw: { width, height, channels: 4 } })
    .extract({
      left: minX,
      top: minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    })
    .png()
    .toBuffer();

  return trimmed;
}

/**
 * Creates a rounded-square PNG with transparent outer corners.
 */
async function renderRoundedSquare(size, glyphBuffer, glyphScale = 0.78) {
  const glyphSize = Math.round(size * glyphScale);
  const resizedGlyph = await sharp(glyphBuffer)
    .resize(glyphSize, glyphSize, { fit: 'inside' })
    .png()
    .toBuffer();

  const radius = Math.round(size * 0.22);
  const maskSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect x="0" y="0" width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="${PURPLE_HEX}"/>` +
      `</svg>`
  );

  return sharp(maskSvg)
    .composite([{ input: resizedGlyph, gravity: 'center' }])
    .png()
    .toBuffer();
}

/**
 * Creates a full-bleed square PNG on solid purple background (great for iOS & PWA maskable icons).
 */
async function renderFullBleedSquare(size, glyphBuffer, glyphScale = 0.74) {
  const glyphSize = Math.round(size * glyphScale);
  const resizedGlyph = await sharp(glyphBuffer)
    .resize(glyphSize, glyphSize, { fit: 'inside' })
    .png()
    .toBuffer();

  return sharp({
    create: { width: size, height: size, channels: 4, background: PURPLE },
  })
    .composite([{ input: resizedGlyph, gravity: 'center' }])
    .png()
    .toBuffer();
}

/**
 * Creates a circular PNG on solid purple background (for Android legacy round launcher icons).
 */
async function renderCircle(size, glyphBuffer, glyphScale = 0.72) {
  const glyphSize = Math.round(size * glyphScale);
  const resizedGlyph = await sharp(glyphBuffer)
    .resize(glyphSize, glyphSize, { fit: 'inside' })
    .png()
    .toBuffer();

  const r = size / 2;
  const circleSvg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">` +
      `<circle cx="${r}" cy="${r}" r="${r}" fill="${PURPLE_HEX}"/>` +
      `</svg>`
  );

  return sharp(circleSvg)
    .composite([{ input: resizedGlyph, gravity: 'center' }])
    .png()
    .toBuffer();
}

/**
 * Creates a transparent foreground layer for Android adaptive icons (108dp canvas, 66dp safe zone).
 */
async function renderAdaptiveForeground(size, glyphBuffer, glyphScale = 0.56) {
  const glyphSize = Math.round(size * glyphScale);
  const resizedGlyph = await sharp(glyphBuffer)
    .resize(glyphSize, glyphSize, { fit: 'inside' })
    .png()
    .toBuffer();

  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: resizedGlyph, gravity: 'center' }])
    .png()
    .toBuffer();
}

async function main() {
  if (!fs.existsSync(SOURCE_ICON)) {
    throw new Error(`Missing source icon: ${SOURCE_ICON}`);
  }

  const badge = await sharp(SOURCE_ICON)
    .extract(BADGE_CROP)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const glyphBuffer = await extractTransparentGlyph(
    badge.data,
    badge.info.width,
    badge.info.height,
    badge.info.channels
  );

  // 1. Web / PWA icons
  const icon512 = await renderRoundedSquare(512, glyphBuffer, 0.78);
  const pwa192 = await renderFullBleedSquare(192, glyphBuffer, 0.72);
  const pwa512 = await renderFullBleedSquare(512, glyphBuffer, 0.72);
  const appleTouch = await renderFullBleedSquare(180, glyphBuffer, 0.72);

  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon.png'), icon512);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon-192.png'), pwa192);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon-512.png'), pwa512);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), appleTouch);

  // 2. Multi-resolution ICO for browser favicon & Windows desktop shortcut
  const icoSizes = [16, 32, 48, 64, 256];
  const icoEntries = [];
  for (const size of icoSizes) {
    icoEntries.push({
      size,
      buffer: await renderRoundedSquare(size, glyphBuffer, size <= 32 ? 0.84 : 0.78),
    });
  }
  const icoBuffer = buildIcoBuffer(icoEntries);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.ico'), icoBuffer);
  fs.writeFileSync(path.join(ASSETS_DIR, 'comic-vault.ico'), icoBuffer);

  // 3. Android launcher icons (legacy + adaptive foreground)
  const densities = [
    { name: 'mipmap-mdpi', launcher: 48, foreground: 108 },
    { name: 'mipmap-hdpi', launcher: 72, foreground: 162 },
    { name: 'mipmap-xhdpi', launcher: 96, foreground: 216 },
    { name: 'mipmap-xxhdpi', launcher: 144, foreground: 324 },
    { name: 'mipmap-xxxhdpi', launcher: 192, foreground: 432 },
  ];

  for (const d of densities) {
    const dir = path.join(ANDROID_RES_DIR, d.name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), await renderRoundedSquare(d.launcher, glyphBuffer, 0.78));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), await renderCircle(d.launcher, glyphBuffer, 0.72));
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), await renderAdaptiveForeground(d.foreground, glyphBuffer, 0.56));
  }

  // 4. Android adaptive icon background color
  const bgXmlPath = path.join(ANDROID_RES_DIR, 'values', 'ic_launcher_background.xml');
  const bgXml = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${PURPLE_HEX}</color>\n</resources>\n`;
  fs.writeFileSync(bgXmlPath, bgXml, 'utf8');

  console.log('Generated all web, desktop, and Android app icons from assets/CAP_dark_icon.png');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
