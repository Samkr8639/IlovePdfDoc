import { Injectable } from '@angular/core';
import { PageDimensions, TextEditElement, TextLineBounds } from '../models/document-model';

export interface GlyphItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName?: string;
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  html?: string;
  runs?: Array<{ text: string; bold: boolean; italic: boolean }>;
}

export interface LineSegment {
  text: string;
  x0: number;
  x1: number;
  width: number;
  baselineY: number;
  fontSize: number;
  y0: number;
  y1: number;
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  html?: string;
  runs?: Array<{ text: string; bold: boolean; italic: boolean }>;
}

export interface TextBlock {
  lines: LineSegment[];
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  fontSize: number;
  fontName?: string;
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  html?: string;
  runs?: Array<{ text: string; bold: boolean; italic: boolean }>;
}

@Injectable({
  providedIn: 'root'
})
export class PdfTextExtractionService {
  mapPdfFontFamily(fontName: string, styleFontFamily?: string): string {
    const meta = `${fontName || ''} ${styleFontFamily || ''}`;
    if (/courier|mono|consolas|menlo|inconsolata/i.test(meta)) {
      return 'Courier New';
    }
    if (/georgia/i.test(meta)) {
      return 'Georgia';
    }
    if (/times|garamond|palatino|cambria/i.test(meta) || (/\bserif\b/i.test(meta) && !/sans-serif/i.test(meta))) {
      return 'Times New Roman';
    }
    if (/calibri/i.test(meta)) {
      return 'Calibri';
    }
    if (/arial|helvetica|nimbus|liberation\s*sans|dejavu\s*sans|sans-serif/i.test(meta)) {
      return 'Arial';
    }
    return 'Arial';
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private wrapStyledRun(text: string, bold: boolean, italic: boolean): string {
    let out = this.escapeHtml(text);
    if (italic) out = `<i>${out}</i>`;
    if (bold) out = `<b>${out}</b>`;
    return out;
  }

  buildLineSegment(
    items: Array<{ text: string; x: number; width: number; fontSize: number; height: number; fontFamily?: string; bold?: boolean; italic?: boolean }>,
    baselineY: number
  ): LineSegment {
    let fullText = '';
    const runs: Array<{ text: string; bold: boolean; italic: boolean }> = [];
    for (let j = 0; j < items.length; j++) {
      const it = items[j];
      const itBold = !!it.bold;
      const itItalic = !!it.italic;
      let prefix = '';
      if (j > 0) {
        const prev = items[j - 1];
        const gap = it.x - (prev.x + prev.width);
        if (gap > 1.5) {
          prefix = ' ';
        }
      }
      fullText += prefix + it.text;
      const lastRun = runs[runs.length - 1];
      if (lastRun && lastRun.bold === itBold && lastRun.italic === itItalic) {
        lastRun.text += prefix + it.text;
      } else {
        if (prefix && lastRun) {
          lastRun.text += prefix;
          runs.push({ text: it.text, bold: itBold, italic: itItalic });
        } else {
          runs.push({ text: prefix + it.text, bold: itBold, italic: itItalic });
        }
      }
    }

    const minX = Math.min(...items.map(it => it.x));
    const maxX = Math.max(...items.map(it => it.x + it.width));
    const maxFont = Math.max(...items.map(it => it.fontSize));
    const fontSize = Math.round(maxFont * 10) / 10;
    const y0 = baselineY - fontSize * 0.23;
    const y1 = baselineY + fontSize * 0.82;

    const allBold = items.every(it => !!it.bold);
    const allItalic = items.every(it => !!it.italic);
    const hasMixedBold = items.some(it => !!it.bold) && !allBold;
    const hasMixedItalic = items.some(it => !!it.italic) && !allItalic;

    let html: string | undefined;
    if (hasMixedBold || hasMixedItalic) {
      html = runs.map(r => this.wrapStyledRun(r.text, r.bold, r.italic)).join('');
    }

    return {
      text: fullText,
      x0: minX,
      x1: maxX,
      width: Math.max(10, maxX - minX),
      baselineY,
      fontSize,
      y0,
      y1,
      fontFamily: items[0]?.fontFamily || 'Arial',
      bold: html ? false : allBold,
      italic: html ? false : allItalic,
      runs,
      ...(html ? { html } : {})
    };
  }

  isBulletLine(text: string): boolean {
    const t = text.trim();
    return /^[•\-\*\u2022\u25cf\u25cb\u25aa\u25b8\u2013\u2014]/.test(t);
  }

  isSectionHeading(text: string): boolean {
    const t = text.trim();
    return t.length >= 3 && t.length <= 50 && t === t.toUpperCase() && /[A-Z]/.test(t);
  }

  clusterLineSegmentsIntoBlocks(lineSegments: LineSegment[]): TextBlock[] {
    const textBlocks: TextBlock[] = [];

    // Sort line segments from top to bottom (in PDF coordinates, higher baselineY is higher)
    const sorted = [...lineSegments].sort((a, b) => b.baselineY - a.baselineY);

    for (const seg of sorted) {
      if (!seg.text.trim()) continue;

      const isSegHeading = this.isSectionHeading(seg.text);
      const isSegBullet = this.isBulletLine(seg.text);

      let merged = false;

      if (!isSegHeading) {
        for (const block of textBlocks) {
          const firstLine = block.lines[0];
          const lastLine = block.lines[block.lines.length - 1];

          if (this.isSectionHeading(firstLine.text)) {
            continue;
          }

          const blockHasBullets = block.lines.some(l => this.isBulletLine(l.text));
          if (!blockHasBullets && isSegBullet) {
            continue;
          }

          // Do NOT merge table cells, invoice summary rows, or short standalone labels
          const isShortOrTableCell = (text: string, w: number) => {
            const words = text.trim().split(/\s+/);
            return words.length <= 4 && w < 160;
          };
          if (isShortOrTableCell(lastLine.text, lastLine.width) || isShortOrTableCell(seg.text, seg.width)) {
            continue;
          }

          const deltaY = lastLine.baselineY - seg.baselineY;
          const avgFont = (lastLine.fontSize + seg.fontSize) / 2;

          const isVerticallyAdjacent = deltaY >= (avgFont * 0.8) && deltaY <= (avgFont * 1.8);

          const overlap = Math.min(block.x1, seg.x1) - Math.max(block.x0, seg.x0);
          const hasAlignedLeftEdge = Math.abs(block.x0 - seg.x0) <= 4;
          const hasColumnOverlap = overlap > 0 && hasAlignedLeftEdge;

          const isSameFontSize = Math.abs(lastLine.fontSize - seg.fontSize) <= 1.5;

          if (isVerticallyAdjacent && hasColumnOverlap && isSameFontSize) {
            block.lines.push(seg);
            block.x0 = Math.min(block.x0, seg.x0);
            block.x1 = Math.max(block.x1, seg.x1);
            block.y0 = Math.min(block.y0, seg.y0);
            block.y1 = Math.max(block.y1, seg.y1);
            merged = true;
            break;
          }
        }
      }

      if (!merged) {
        textBlocks.push({
          lines: [seg],
          x0: seg.x0,
          x1: seg.x1,
          y0: seg.y0,
          y1: seg.y1,
          fontSize: seg.fontSize,
          fontFamily: seg.fontFamily,
          bold: seg.bold,
          italic: seg.italic
        });
      }
    }

    return textBlocks;
  }

  async extractTextForSinglePage(pdfDoc: any, page: PageDimensions): Promise<TextEditElement[]> {
    if (!pdfDoc) return [];

    const pdfPage = await pdfDoc.getPage(page.pageIndex + 1);
    const textContent = await pdfPage.getTextContent();
    const rawItems = (textContent.items || []).filter(
      (it: any) => it.str && it.str.trim().length > 0
    );

    if (rawItems.length === 0) {
      return [];
    }

    // 1. Convert raw PDF items to structured glyph objects
    const styles = (textContent as any).styles || {};
    const glyphs: GlyphItem[] = rawItems.map((item: any) => {
      const tx = item.transform[4];
      const ty = item.transform[5];
      const fontSize = Math.hypot(item.transform[0], item.transform[1]) || Math.hypot(item.transform[2], item.transform[3]) || 12;
      const width = item.width || (fontSize * item.str.length * 0.55);
      const height = item.height || fontSize;
      const styleFontFamily = styles[item.fontName]?.fontFamily;
      let loadedFontName = '';
      try {
        if (item.fontName && pdfPage.commonObjs?.has?.(item.fontName)) {
          loadedFontName = pdfPage.commonObjs.get(item.fontName)?.name || '';
        }
      } catch {
        // Ignore if font object is not yet resolved
      }
      const fontMeta = `${item.fontName || ''} ${loadedFontName} ${styleFontFamily || ''}`;
      return {
        text: item.str,
        x: tx,
        y: ty,
        width,
        height,
        fontSize,
        fontName: item.fontName,
        fontFamily: this.mapPdfFontFamily(`${item.fontName || ''} ${loadedFontName}`, styleFontFamily),
        bold: /(bold|black|heavy|semibold)/i.test(fontMeta),
        italic: /(italic|oblique)/i.test(fontMeta)
      };
    });

    const baselineRows: Array<{ baselineY: number; items: GlyphItem[] }> = [];
    for (const g of glyphs) {
      const row = baselineRows.find(r => Math.abs(r.baselineY - g.y) <= 3.0);
      if (row) {
        row.items.push(g);
      } else {
        baselineRows.push({ baselineY: g.y, items: [g] });
      }
    }

    // 2. Within each baseline row, sort left-to-right and split into LineSegments by large horizontal gaps
    const lineSegments: LineSegment[] = [];

    for (const row of baselineRows) {
      row.items.sort((a, b) => a.x - b.x);

      let currentSegmentItems: GlyphItem[] = [];

      for (let i = 0; i < row.items.length; i++) {
        const item = row.items[i];
        if (currentSegmentItems.length === 0) {
          currentSegmentItems.push(item);
          continue;
        }

        const prev = currentSegmentItems[currentSegmentItems.length - 1];
        const gap = item.x - (prev.x + prev.width);

        const maxGap =
          prev.fontName && item.fontName && prev.fontName !== item.fontName
            ? Math.max(4.5, prev.fontSize * 0.52)
            : Math.max(5.5, prev.fontSize * 0.65);
        if (gap > maxGap) {
          lineSegments.push(this.buildLineSegment(currentSegmentItems, row.baselineY));
          currentSegmentItems = [item];
        } else {
          currentSegmentItems.push(item);
        }
      }

      if (currentSegmentItems.length > 0) {
        lineSegments.push(this.buildLineSegment(currentSegmentItems, row.baselineY));
      }
    }

    // 3. Semantic Block Clustering
    const textBlocks = this.clusterLineSegmentsIntoBlocks(lineSegments);

    const generatedElements: TextEditElement[] = [];

    for (let idx = 0; idx < textBlocks.length; idx++) {
      const block = textBlocks[idx];
      const fullBlockText = block.lines.map(l => l.text).join('\n');
      if (!fullBlockText.trim()) continue;

      const xPt = block.x0;
      const widthPt = Math.max(20, block.x1 - block.x0 + 4);
      const heightPt = Math.max(block.fontSize, block.y1 - block.y0);
      const yPt = block.y0;
      const baselineY = block.lines[0].baselineY;
      const rawFontSizePt = Math.round(block.fontSize * 10) / 10;

      const originalLines: TextLineBounds[] = block.lines.map(l => ({
        text: l.text,
        xPt: l.x0 - 0.5,
        yPt: l.y0,
        widthPt: l.width + 1.0,
        heightPt: Math.max(l.fontSize * 0.95, l.y1 - l.y0)
      }));

      const hasAnyHtml = block.lines.some(l => !!l.html);
      const hasMixedBlockBold = block.lines.some(l => !!l.bold) && !block.lines.every(l => !!l.bold);
      const hasMixedBlockItalic = block.lines.some(l => !!l.italic) && !block.lines.every(l => !!l.italic);
      const html = (hasAnyHtml || hasMixedBlockBold || hasMixedBlockItalic)
        ? block.lines
            .map(l => l.html ?? this.wrapStyledRun(l.text, !!l.bold, !!l.italic))
            .join('<br>')
        : undefined;

      const fontFamily = block.fontFamily || 'Arial';
      const bold = html ? false : !!block.bold;
      const italic = html ? false : !!block.italic;
      const fontSizePt = this.computeMatchedFontSizePt(
        block.lines,
        fontFamily,
        rawFontSizePt,
        bold,
        italic
      );
      const letterSpacingPt = this.computeMatchedLetterSpacing(
        block.lines,
        fontFamily,
        fontSizePt,
        bold,
        italic
      );

      const textEl: TextEditElement = {
        id: `page-text-${page.pageIndex}-${idx}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        pageIndex: page.pageIndex,
        type: 'text',
        isPageTextLine: true,
        isEdited: false,
        originalText: fullBlockText,
        originalXPt: xPt,
        originalYPt: yPt,
        originalWidthPt: widthPt,
        originalHeightPt: heightPt,
        originalLines,
        xPt,
        yPt,
        baselineY,
        widthPt,
        heightPt,
        text: fullBlockText,
        ...(html ? { html } : {}),
        fontFamily,
        fontSizePt,
        ...(letterSpacingPt !== undefined ? { letterSpacingPt } : {}),
        color: 'var(--pt-navy)',
        bold,
        italic
      };

      generatedElements.push(textEl);
    }

    return generatedElements;
  }

  private measureCtx: CanvasRenderingContext2D | null = null;

  private measureLineWidth(
    ctx: CanvasRenderingContext2D,
    line: LineSegment,
    fontFamily: string,
    fontSizePt: number,
    fallbackBold: boolean,
    fallbackItalic: boolean
  ): number {
    if (line.runs && line.runs.length > 0) {
      let total = 0;
      for (const run of line.runs) {
        ctx.font = `${run.italic ? 'italic ' : ''}${run.bold ? 'bold ' : ''}${fontSizePt}px ${fontFamily}`;
        total += ctx.measureText(run.text).width;
      }
      return total;
    }
    ctx.font = `${fallbackItalic ? 'italic ' : ''}${fallbackBold ? 'bold ' : ''}${fontSizePt}px ${fontFamily}`;
    return ctx.measureText(line.text).width;
  }

  private computeMatchedFontSizePt(
    lines: LineSegment[],
    fontFamily: string,
    fontSizePt: number,
    bold: boolean,
    italic: boolean
  ): number {
    if (typeof document === 'undefined' || !lines.length || fontSizePt <= 0) return fontSizePt;
    if (!this.measureCtx) {
      this.measureCtx = document.createElement('canvas').getContext('2d');
    }
    const ctx = this.measureCtx;
    if (!ctx) return fontSizePt;

    const longest = lines.reduce((a, b) => (b.text.length > a.text.length ? b : a), lines[0]);
    if (!longest || longest.text.length < 2 || longest.width <= 0) return fontSizePt;

    const htmlWidth = this.measureLineWidth(ctx, longest, fontFamily, fontSizePt, bold, italic);
    if (htmlWidth <= longest.width * 1.01) return fontSizePt;

    // Scale down (up to 15%) so browser font cap-height and width match embedded PDF fonts
    const scale = Math.max(0.85, Math.min(1, longest.width / htmlWidth));
    return Math.round(fontSizePt * scale * 10) / 10;
  }

  private computeMatchedLetterSpacing(
    lines: LineSegment[],
    fontFamily: string,
    fontSizePt: number,
    bold: boolean,
    italic: boolean
  ): number | undefined {
    if (typeof document === 'undefined' || !lines.length || fontSizePt <= 0) return undefined;
    if (!this.measureCtx) {
      this.measureCtx = document.createElement('canvas').getContext('2d');
    }
    const ctx = this.measureCtx;
    if (!ctx) return undefined;

    const longest = lines.reduce((a, b) => (b.text.length > a.text.length ? b : a), lines[0]);
    if (!longest || longest.text.length < 2 || longest.width <= 0) return undefined;

    const htmlWidth = this.measureLineWidth(ctx, longest, fontFamily, fontSizePt, bold, italic);
    if (htmlWidth <= longest.width * 1.01) return undefined;

    const rawSpacing = (longest.width - htmlWidth) / Math.max(1, longest.text.length - 1);
    const clamped = Math.max(-0.8, Math.min(0, Math.round(rawSpacing * 100) / 100));
    return clamped < 0 ? clamped : undefined;
  }
}

