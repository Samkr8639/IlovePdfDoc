import { TextEditElement } from '../models/document-model';

/**
 * Line-height ratio (line pitch / font size) shared by the on-screen editor and PDF export,
 * so what users see is what gets written.
 *
 * Existing page text uses the original document's line pitch when the block has several
 * lines; otherwise it falls back to tight spacing (1.05). New text boxes use 1.35.
 */
export function textLineHeightRatio(el: Pick<TextEditElement, 'isPageTextLine' | 'originalLines' | 'fontSizePt'>): number {
  if (!el.isPageTextLine) return 1.35;
  const lines = el.originalLines ?? [];
  const size = el.fontSizePt || 14;
  if (lines.length >= 2) {
    const pitches: number[] = [];
    for (let i = 1; i < lines.length; i++) {
      const d = lines[i - 1].yPt - lines[i].yPt;
      if (d > 0) pitches.push(d);
    }
    if (pitches.length) {
      pitches.sort((a, b) => a - b);
      const median = pitches[Math.floor(pitches.length / 2)];
      const ratio = median / size;
      // Ignore implausible values (e.g. blocks that merged distant lines).
      if (ratio >= 0.9 && ratio <= 2.5) return Math.round(ratio * 1000) / 1000;
    }
  }
  return 1.05;
}
