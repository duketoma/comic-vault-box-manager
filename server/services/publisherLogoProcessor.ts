import sharp from 'sharp';

export const PUBLISHER_LOGO_MAX_WIDTH = 512;
export const PUBLISHER_LOGO_MAX_HEIGHT = 320;
export const PUBLISHER_LOGO_WEBP_QUALITY = 88;
export const PUBLISHER_LOGO_ALPHA_QUALITY = 100;

export interface ProcessedPublisherLogo {
  buffer: Buffer;
  width: number;
  height: number;
  sizeBytes: number;
  hasAlpha: boolean;
}

/**
 * Normalizes a publisher logo image into a trimmed, bounded, alpha-preserving WebP.
 * Small retro logos are never upscaled (`withoutEnlargement: true`).
 */
export async function processPublisherLogo(inputBuffer: Buffer): Promise<ProcessedPublisherLogo> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw new Error('Publisher logo image buffer is empty.');
  }

  let workingBuffer = inputBuffer;

  // Auto-trim uniform outer margins safely (some tiny/uniform images can throw in sharp.trim)
  try {
    const trimmed = await sharp(inputBuffer)
      .trim({ threshold: 18 })
      .toBuffer();
    if (trimmed.length > 0) {
      const trimmedMeta = await sharp(trimmed).metadata();
      if ((trimmedMeta.width ?? 0) >= 8 && (trimmedMeta.height ?? 0) >= 8) {
        workingBuffer = trimmed;
      }
    }
  } catch {
    workingBuffer = inputBuffer;
  }

  const outputBuffer = await sharp(workingBuffer)
    .resize({
      width: PUBLISHER_LOGO_MAX_WIDTH,
      height: PUBLISHER_LOGO_MAX_HEIGHT,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({
      quality: PUBLISHER_LOGO_WEBP_QUALITY,
      alphaQuality: PUBLISHER_LOGO_ALPHA_QUALITY,
      effort: 5,
    })
    .toBuffer();

  const meta = await sharp(outputBuffer).metadata();

  return {
    buffer: outputBuffer,
    width: meta.width || 0,
    height: meta.height || 0,
    sizeBytes: outputBuffer.length,
    hasAlpha: Boolean(meta.hasAlpha),
  };
}
