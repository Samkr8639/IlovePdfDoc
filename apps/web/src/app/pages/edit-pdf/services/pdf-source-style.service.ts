import { Injectable } from '@angular/core';
import { PDFDocument } from 'pdf-lib';
import { TextEditElement } from '../models/document-model';
import { GlyphProbe, PdfContentRedactor } from './pdf-content-redactor';
import { baseFontNameOf } from './pdf-export-fonts';

/**
 * Recovers the exact font and colour of existing page text by walking the page content
 * stream, so edited text can be exported in the original embedded font and colour instead
 * of approximations sampled from the rendered canvas.
 */
@Injectable({ providedIn: 'root' })
export class PdfSourceStyleService {
  private docBytes: Uint8Array | ArrayBuffer | null = null;
  private docPromise: Promise<PDFDocument | null> | null = null;
  private readonly probeCache = new Map<number, Promise<GlyphProbe[]>>();

  private loadDoc(bytes: Uint8Array | ArrayBuffer): Promise<PDFDocument | null> {
    if (this.docBytes !== bytes || !this.docPromise) {
      this.docBytes = bytes;
      this.probeCache.clear();
      this.docPromise = PDFDocument.load(bytes instanceof Uint8Array ? bytes.slice() : bytes.slice(0), {
        ignoreEncryption: true,
        updateMetadata: false
      }).catch(() => null);
    }
    return this.docPromise;
  }

  private probe(doc: PDFDocument, pageIndex: number): Promise<GlyphProbe[]> {
    let p = this.probeCache.get(pageIndex);
    if (!p) {
      p = (async () => {
        if (pageIndex < 0 || pageIndex >= doc.getPageCount()) return [];
        return new PdfContentRedactor(doc).probePage(doc.getPage(pageIndex));
      })().catch(() => []);
      this.probeCache.set(pageIndex, p);
    }
    return p;
  }

  /**
   * Sets `sourceFont` (and an exact `color`) on extracted page-text elements. Never throws.
   */
  async applySourceStyles(
    bytes: Uint8Array | ArrayBuffer | null | undefined,
    sourcePageIndex: number,
    elements: TextEditElement[]
  ): Promise<void> {
    if (!bytes || elements.length === 0) return;
    try {
      const doc = await this.loadDoc(bytes);
      if (!doc) return;
      const glyphs = await this.probe(doc, sourcePageIndex);
      if (!glyphs.length) return;
      for (const el of elements) {
        this.applyToElement(doc, el, glyphs);
      }
    } catch (err) {
      console.warn('Could not read original text styles:', err);
    }
  }

  private applyToElement(doc: PDFDocument, el: TextEditElement, glyphs: GlyphProbe[]): void {
    const lines = el.originalLines?.length
      ? el.originalLines
      : [{ xPt: el.xPt, yPt: el.yPt, widthPt: el.widthPt, heightPt: el.heightPt }];
    const boxes = lines.map((l) => {
      const padY = l.heightPt * 0.15;
      return { x0: l.xPt - 1, x1: l.xPt + l.widthPt + 1, y0: l.yPt - padY, y1: l.yPt + l.heightPt + padY };
    });
    const inside = glyphs.filter((g) => boxes.some((b) => g.cx >= b.x0 && g.cx <= b.x1 && g.cy >= b.y0 && g.cy <= b.y1));
    if (!inside.length) return;

    // Dominant font.
    const fontCounts = new Map<string, number>();
    for (const g of inside) if (g.fontRef) fontCounts.set(g.fontRef, (fontCounts.get(g.fontRef) ?? 0) + 1);
    const [topRef, topCount] = [...fontCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (topRef && topCount! / inside.length >= 0.6) {
      const baseFont = baseFontNameOf(doc, topRef);
      if (baseFont) {
        const name = baseFont.replace(/^[A-Z]{6}\+/, '');
        el.sourceFont = {
          ref: topRef,
          baseFont,
          bold: /bold|black|heavy|semibold|demi/i.test(name),
          italic: /italic|oblique/i.test(name)
        };
      }
    }

    // Dominant exact fill colour.
    const colourCounts = new Map<string, number>();
    for (const g of inside) {
      if (!g.fill) continue;
      const hex = '#' + g.fill.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
      colourCounts.set(hex, (colourCounts.get(hex) ?? 0) + 1);
    }
    const [topColour, colourCount] = [...colourCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (topColour && colourCount! / inside.length >= 0.6) {
      el.color = topColour;
    }
  }
}
