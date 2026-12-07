import path from 'path';

/**
 * Produces a flat, safe filename suitable for ZIP entries and Content-Disposition headers.
 * Strips directory components, traversal sequences, control characters, and reserved symbols.
 */
export function sanitizeArchiveEntryName(
  rawFilename: string,
  newExtension?: string,
  fallbackBase = 'document'
): string {
  const leaf = path.basename((rawFilename || '').replace(/\\/g, '/'));
  const withoutExt = newExtension ? leaf.replace(/\.[^/.]+$/, '') : leaf;
  const cleaned = withoutExt
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^\.+|\.+$/g, '')
    .trim()
    .slice(0, 120);

  const safeBase = cleaned || fallbackBase;
  if (!newExtension) return safeBase;
  const ext = newExtension.startsWith('.') ? newExtension : `.${newExtension}`;
  return `${safeBase}${ext}`;
}
