import type { RemovalRegion, RemovalResult } from '../services/pdf-content-redactor';
import { TextEditElement } from '../models/document-model';

/** Regions that remove the original glyphs of an edited page text block. */
export function textRemovalRegions(textEl: TextEditElement): RemovalRegion[] {
  const boxes = textEl.originalLines?.length
    ? textEl.originalLines.map(l => ({ x: l.xPt, y: l.yPt, width: l.widthPt, height: l.heightPt }))
    : [{
        x: textEl.originalXPt ?? textEl.xPt,
        y: textEl.originalYPt ?? textEl.yPt,
        width: textEl.originalWidthPt ?? textEl.widthPt,
        height: textEl.originalHeightPt ?? textEl.heightPt
      }];
  return boxes.map(box => {
    // Small padding so glyph centres on the line edge are still caught,
    // but far less than a line pitch so neighbouring lines are never touched.
    const padY = box.height * 0.15;
    return {
      id: textEl.id,
      mode: 'erase-text' as const,
      rect: { x: box.x - 1, y: box.y - padY, width: box.width + 2, height: box.height + padY * 2 }
    };
  });
}

export function originalTextFullyRemoved(textEl: TextEditElement, removal: RemovalResult | null): boolean {
  if (!removal) return false;
  const removed = removal.glyphsRemoved.get(textEl.id) ?? 0;
  const source = textEl.originalLines?.length
    ? textEl.originalLines.map(l => l.text).join('')
    : textEl.originalText ?? '';
  const expected = source.replace(/\s+/g, '').length;
  if (expected === 0) return removed > 0;
  // Ligatures can make the glyph count slightly lower than the character count.
  return removed >= Math.ceil(expected * 0.95);
}
