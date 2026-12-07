import zlib from 'zlib';

export const MAX_INFLATE_BYTES = 64 * 1024 * 1024; // 64 MB per PDF stream
export const MAX_IMAGE_SIDE = 16384;
export const MAX_IMAGE_PIXELS = 67_108_864; // 64 MP

/**
 * Bounded synchronous zlib inflation preventing memory exhaustion from ZIP/Flate bombs.
 */
export function safeInflateSync(
  input: Buffer | Uint8Array,
  maxOutputLength: number = MAX_INFLATE_BYTES
): Buffer {
  return zlib.inflateSync(input, { maxOutputLength });
}

/**
 * Validates raw raster image dimensions before allocating pixel buffers.
 */
export function assertSafeImageDimensions(
  width: number,
  height: number,
  channels: number,
  maxBytes: number = MAX_INFLATE_BYTES
): number {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(channels) ||
    width <= 0 ||
    height <= 0 ||
    channels <= 0 ||
    width > MAX_IMAGE_SIDE ||
    height > MAX_IMAGE_SIDE
  ) {
    throw new Error('Image dimensions exceed safe processing bounds.');
  }
  const pixels = width * height;
  const totalBytes = pixels * channels;
  if (pixels > MAX_IMAGE_PIXELS || totalBytes > maxBytes) {
    throw new Error('Image pixel buffer size exceeds safe memory ceiling.');
  }
  return totalBytes;
}
