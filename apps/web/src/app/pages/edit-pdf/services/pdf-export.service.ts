import { Injectable } from '@angular/core';
import {
  PDFDocument,
  rgb,
  StandardFonts,
  PDFPage,
  Color,
  PDFHexString,
  PDFString,
  degrees,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState
} from 'pdf-lib';
import { COMPLEX_SCRIPT, ExportFontResolver, FontLoader, TextFace, defaultFontLoader } from './pdf-export-fonts';
import { textLineHeightRatio } from '../utils/text-layout';
import { normalizeSafeLinkUrl } from '../utils/rich-text-sanitizer';
import {
  EditElement,
  PageDimensions,
  TextEditElement,
  ImageEditElement,
  DrawEditElement,
  ShapeEditElement,
  HighlightEditElement,
  WhiteoutEditElement,
  SignEditElement,
  LinkEditElement,
  NoteEditElement,
  PageImageSource,
  FormFieldEditElement,
  OcrTextLayerElement
} from '../models/document-model';
import {
  PdfContentRedactor,
  RedactRect,
  RemovalRegion,
  RemovalResult,
  removeUnreachableObjects,
  stripDocumentMetadata,
} from './pdf-content-redactor';
import { createFormField, fillFormFields, removeRedactedFields } from './pdf-form-fields';
import { isImportedElement, writeAnnotations } from './pdf-annotations';
import { isPageImage, writePageImages } from './pdf-page-images';
import { originalTextFullyRemoved, textRemovalRegions } from '../utils/text-removal';
import { cropBox } from '../utils/page-crop';

interface RichSpan {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeout?: boolean;
  color?: Color;
  linkUrl?: string;
}

@Injectable({
  providedIn: 'root'
})
export class PdfExportService {
  /** Loads bundled font files; replaceable in tests. */
  fontLoader: FontLoader = defaultFontLoader;

  /**
   * Applies all editor elements onto the original PDF document and returns the resulting PDF Blob
   */
  async exportPdf(
    originalBytes: ArrayBuffer | Uint8Array,
    pageDimensions: PageDimensions[],
    elements: EditElement[],
    options: {
      /** Called after each page (done of total) and once more after saving (total of total). */
      onProgress?: (done: number, total: number) => void;
      /** Annotations of the PDF that were opened for editing (see readAnnotations). */
      annotationRefs?: ReadonlySet<string>;
      /** Images of the pages that were deleted in the editor. */
      removedImages?: PageImageSource[];
    } = {}
  ): Promise<Blob> {
    const srcDoc = await PDFDocument.load(originalBytes, { ignoreEncryption: true });

    // Fill the PDF's own fields first: their page numbers match the source layout, and the
    // appearances travel with the pages if those are copied below.
    const redactions = elements
      .filter((e) => e.type === 'whiteout' && e.redact)
      .map((e) => {
        const r = this.elementBounds(e);
        const source = pageDimensions[e.pageIndex]?.sourcePageIndex ?? e.pageIndex;
        return { ...e, pageIndex: source, xPt: r.x, yPt: r.y, widthPt: r.width, heightPt: r.height };
      });
    await fillFormFields(srcDoc, elements, removeRedactedFields(srcDoc, redactions));

    // Edited and deleted annotations and page images are rewritten in place, also before pages are copied.
    const onSourcePages = elements.map((e) => ({ ...e, pageIndex: pageDimensions[e.pageIndex]?.sourcePageIndex ?? e.pageIndex }));
    writePageImages(srcDoc, onSourcePages, options.removedImages ?? []);
    writeAnnotations(
      srcDoc,
      onSourcePages,
      options.annotationRefs ?? new Set(),
      (color) => {
        const c = color ? this.parseColor(color) : undefined;
        return c && 'red' in c ? [c.red, c.green, c.blue] : null;
      }
    );

    let pdfDoc = srcDoc;
    if (pageDimensions && pageDimensions.length > 0) {
      const origCount = srcDoc.getPageCount();
      const targetSourceIndices = pageDimensions.map((pd) => pd.sourcePageIndex ?? pd.pageIndex);
      const isIdentityOrder =
        targetSourceIndices.length === origCount &&
        targetSourceIndices.every((srcIdx, idx) => srcIdx === idx);

      if (!isIdentityOrder) {
        pdfDoc = await PDFDocument.create();
        const validIndices = targetSourceIndices.filter((idx) => idx >= 0 && idx < origCount);
        const copiedPages = await pdfDoc.copyPages(srcDoc, validIndices);
        for (const p of copiedPages) {
          pdfDoc.addPage(p);
        }
      }
    }

    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fonts = new ExportFontResolver(pdfDoc, srcDoc, this.fontLoader);

    const pages = pdfDoc.getPages();
    let redactor: PdfContentRedactor | undefined;

    // Group elements by page index
    const elementsByPage = new Map<number, EditElement[]>();
    for (const el of elements) {
      const list = elementsByPage.get(el.pageIndex) || [];
      list.push(el);
      elementsByPage.set(el.pageIndex, list);
    }

    // Total steps: one per page plus the final save.
    const totalSteps = pages.length + 1;

    for (let i = 0; i < pages.length; i++) {
      if (i > 0) {
        // Yield to the browser between pages so the UI stays responsive on large documents.
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      options.onProgress?.(i, totalSteps);
      const page = pages[i];
      const pageDim = pageDimensions[i];
      if (pageDim && typeof pageDim.rotation === 'number') {
        page.setRotation(degrees(((pageDim.rotation % 360) + 360) % 360));
      }
      if (pageDim?.crop) {
        const box = cropBox(page.getCropBox(), pageDim.crop);
        page.setCropBox(box.x, box.y, box.width, box.height);
      }
      // Imported annotations and page images are already in place; they are not drawn a second time.
      const pageElements = (elementsByPage.get(i) || []).filter((e) => !isImportedElement(e) && !isPageImage(e));

      // 1. Truly remove original content from the page content streams:
      //    redaction blocks remove everything underneath, whiteout blocks and edited
      //    text lines remove the original glyphs (backgrounds and artwork stay intact).
      let removal: RemovalResult | null = null;
      const regions = this.collectRemovalRegions(pageElements);
      if (regions.length > 0) {
        try {
          redactor ??= new PdfContentRedactor(pdfDoc);
          removal = await redactor.applyToPage(page, regions);
          for (const w of removal.warnings) console.warn(`Export page ${i + 1}: ${w}`);
        } catch (err) {
          console.warn(`Content removal failed on page ${i + 1}; falling back to cover blocks.`, err);
          removal = null;
          if (regions.some((r) => r.mode === 'redact')) {
            throw new Error(
              `Redaction could not be applied safely on page ${i + 1}. Export was stopped so no redacted content leaks.`
            );
          }
        }
      }

      // 2. For edited text whose original glyphs could not be fully removed
      //    (unusual fonts/encodings), fall back to a cover block so nothing shows through.
      for (const el of pageElements) {
        if (el.type === 'text') {
          const textEl = el as TextEditElement;
          if (textEl.isPageTextLine && textEl.isEdited && !originalTextFullyRemoved(textEl, removal)) {
            this.eraseOriginalPageText(page, textEl, pageElements);
          }
        }
      }

      // 3. Render elements in visual layer order: whiteouts, shapes, highlights, images, signatures, draw, text
      for (const el of pageElements) {
        try {
          switch (el.type) {
            case 'whiteout':
              this.renderWhiteout(page, el as WhiteoutEditElement);
              break;
            case 'shape':
              this.renderShape(page, el as ShapeEditElement);
              break;
            case 'highlight':
              this.renderHighlight(page, el as HighlightEditElement);
              break;
            case 'image':
              await this.renderImage(pdfDoc, page, el as ImageEditElement);
              break;
            case 'sign':
              await this.renderSignature(pdfDoc, page, el as SignEditElement);
              break;
            case 'draw':
              this.renderDraw(page, el as DrawEditElement);
              break;
            case 'text': {
              const textEl = el as TextEditElement;
              // Skip unedited page text elements (they are already in the original PDF)
              if (textEl.isPageTextLine && !textEl.isEdited) {
                break;
              }
              await this.renderUprightText(page, textEl, fonts);
              break;
            }
            case 'ocr-layer':
              this.renderOcrTextLayer(page, el as OcrTextLayerElement, fontRegular);
              break;
            case 'link': {
              const linkEl = el as LinkEditElement;
              if (linkEl.url) {
                this.addLinkAnnotation(page, linkEl.url, linkEl.xPt, linkEl.yPt, linkEl.widthPt, linkEl.heightPt);
              }
              break;
            }
            case 'note':
              this.addNoteAnnotation(page, el as NoteEditElement);
              break;
            case 'form-field': {
              const field = el as FormFieldEditElement;
              if (!field.existing) await createFormField(pdfDoc, page, field);
              break;
            }
          }
        } catch (elErr) {
          console.warn(`Error rendering element ${el.id} (${el.type}) on export:`, elErr);
        }
      }
    }

    if (redactions.length) stripDocumentMetadata(pdfDoc);

    // Purge the original (pre-removal) streams, images and annotations from the file.
    if (redactor) {
      removeUnreachableObjects(pdfDoc);
    }

    options.onProgress?.(pages.length, totalSteps);
    // objectsPerTick lets pdf-lib yield while serialising very large files.
    const exportedBytes = await pdfDoc.save({ objectsPerTick: 200 });
    options.onProgress?.(totalSteps, totalSteps);
    return new Blob([exportedBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  }

  private static readonly COLOR_MAP: Record<string, string> = {
    'var(--pt-navy)': '#14213D',
    'var(--pt-navy-hover)': '#1D2E54',
    'var(--pt-navy-deep)': '#0D1629',
    'var(--pt-teal-700)': '#0F766E',
    'var(--pt-teal-800)': '#0B5D57',
    'var(--pt-teal-600)': '#14B8A6',
    'var(--pt-teal-100)': '#CCEBE6',
    'var(--pt-teal-50)': '#E6F5F3',
    'var(--pt-coral)': '#E05D44',
    'var(--pt-coral-hover)': '#C54E37',
    'var(--pt-coral-subtle)': '#FDF3F1',
    'var(--pt-amber)': '#D97706',
    'var(--pt-emerald)': '#059669',
    'var(--pt-surface-white)': '#FFFFFF',
    'var(--pt-canvas-pure)': '#FFFFFF',
    'var(--pt-subtle-bg)': '#F6F8FA',
    'var(--pt-text-headline)': '#111827',
    'var(--pt-text-body)': '#374151',
    'var(--pt-muted)': '#4B5563',
    'yellow': '#FFFF00',
    'black': '#000000',
    'white': '#FFFFFF',
    'red': '#FF0000',
    'blue': '#0000FF',
    'green': '#008000',
    'teal': '#0F766E',
    'coral': '#E05D44',
    'amber': '#D97706',
    'navy': '#14213D'
  };

  private resolveColorToCss(colorStr?: string): string {
    if (!colorStr) return '#000000';
    const trimmed = colorStr.trim();
    if (PdfExportService.COLOR_MAP[trimmed]) {
      return PdfExportService.COLOR_MAP[trimmed];
    }
    const lower = trimmed.toLowerCase();
    if (PdfExportService.COLOR_MAP[lower]) {
      return PdfExportService.COLOR_MAP[lower];
    }
    if (lower.startsWith('var(')) {
      for (const [key, val] of Object.entries(PdfExportService.COLOR_MAP)) {
        const varName = key.replace('var(', '').replace(')', '');
        if (lower.includes(varName)) {
          return val;
        }
      }
    }
    return trimmed;
  }

  /** Axis-aligned bounds of an element, accounting for rotation about its centre. */
  private elementBounds(el: EditElement): RedactRect {
    const rot = ((el.rotation || 0) * Math.PI) / 180;
    if (!rot) return { x: el.xPt, y: el.yPt, width: el.widthPt, height: el.heightPt };
    const cx = el.xPt + el.widthPt / 2;
    const cy = el.yPt + el.heightPt / 2;
    const hw = el.widthPt / 2;
    const hh = el.heightPt / 2;
    const cos = Math.abs(Math.cos(rot));
    const sin = Math.abs(Math.sin(rot));
    const ew = hw * cos + hh * sin;
    const eh = hw * sin + hh * cos;
    return { x: cx - ew, y: cy - eh, width: ew * 2, height: eh * 2 };
  }

  private collectRemovalRegions(pageElements: EditElement[]): RemovalRegion[] {
    const regions: RemovalRegion[] = [];
    for (const el of pageElements) {
      if (el.type === 'whiteout') {
        const wo = el as WhiteoutEditElement;
        regions.push({ id: wo.id, mode: wo.redact ? 'redact' : 'erase-text', rect: this.elementBounds(wo) });
      } else if (el.type === 'text') {
        const textEl = el as TextEditElement;
        if (textEl.isPageTextLine && textEl.isEdited) regions.push(...textRemovalRegions(textEl));
      }
    }
    return regions;
  }

  private eraseOriginalPageText(page: PDFPage, textEl: TextEditElement, pageElements: EditElement[]): void {
    const linesToWhiteout = textEl.originalLines && textEl.originalLines.length > 0
      ? textEl.originalLines
      : [{
          text: textEl.text,
          xPt: (textEl.originalXPt !== undefined ? textEl.originalXPt : textEl.xPt) - 0.5,
          yPt: textEl.originalYPt !== undefined ? textEl.originalYPt : textEl.yPt,
          widthPt: (textEl.originalWidthPt !== undefined ? textEl.originalWidthPt : textEl.widthPt) + 1.0,
          heightPt: textEl.originalHeightPt !== undefined ? textEl.originalHeightPt : textEl.heightPt
        }];

    let fillColor = textEl.backgroundColor ? this.parseColor(textEl.backgroundColor) : undefined;
    if (!fillColor) {
      const overlappingHighlight = pageElements.find(el =>
        el.type === 'highlight' &&
        !(
          textEl.xPt + textEl.widthPt < el.xPt ||
          textEl.xPt > el.xPt + el.widthPt ||
          textEl.yPt + textEl.heightPt < el.yPt ||
          textEl.yPt > el.yPt + el.heightPt
        )
      ) as HighlightEditElement | undefined;

      if (overlappingHighlight) {
        fillColor = this.parseColor(overlappingHighlight.color);
      }
    }

    const finalColor = fillColor || rgb(1, 1, 1);
    for (const line of linesToWhiteout) {
      page.drawRectangle({
        x: Math.max(0, line.xPt),
        y: line.yPt,
        width: line.widthPt,
        height: line.heightPt,
        color: finalColor
      });
    }
  }

  private renderWhiteout(page: PDFPage, el: WhiteoutEditElement): void {
    const color = el.redact
      ? this.parseColor(el.fillColor || '#000000') || rgb(0, 0, 0)
      : this.parseColor(el.fillColor || '#ffffff') || rgb(1, 1, 1);
    const pos = this.getRotatedBottomLeft(el.xPt, el.yPt, el.widthPt, el.heightPt, el.rotation);
    page.drawRectangle({
      x: pos.x,
      y: pos.y,
      width: el.widthPt,
      height: el.heightPt,
      color,
      rotate: el.rotation ? degrees(-el.rotation) : undefined
    });
  }

  private getRotatedBottomLeft(
    xPt: number,
    yPt: number,
    widthPt: number,
    heightPt: number,
    rotationDeg = 0
  ): { x: number; y: number } {
    if (!rotationDeg) return { x: xPt, y: yPt };
    const cx = xPt + widthPt / 2;
    const cy = yPt + heightPt / 2;
    const rad = (-rotationDeg * Math.PI) / 180;
    const dx = -widthPt / 2;
    const dy = -heightPt / 2;
    return {
      x: cx + dx * Math.cos(rad) - dy * Math.sin(rad),
      y: cy + dx * Math.sin(rad) + dy * Math.cos(rad)
    };
  }

  private getRotatedTopLeft(
    xPt: number,
    yPt: number,
    widthPt: number,
    heightPt: number,
    rotationDeg = 0
  ): { x: number; y: number } {
    if (!rotationDeg) return { x: xPt, y: yPt + heightPt };
    const cx = xPt + widthPt / 2;
    const cy = yPt + heightPt / 2;
    const rad = (-rotationDeg * Math.PI) / 180;
    const dx = -widthPt / 2;
    const dy = heightPt / 2;
    return {
      x: cx + dx * Math.cos(rad) - dy * Math.sin(rad),
      y: cy + dx * Math.sin(rad) + dy * Math.cos(rad)
    };
  }

  private rotatePointAroundCenter(
    px: number,
    py: number,
    cx: number,
    cy: number,
    rotationDeg = 0
  ): { x: number; y: number } {
    if (!rotationDeg) return { x: px, y: py };
    const rad = (-rotationDeg * Math.PI) / 180;
    const dx = px - cx;
    const dy = py - cy;
    return {
      x: cx + dx * Math.cos(rad) - dy * Math.sin(rad),
      y: cy + dx * Math.sin(rad) + dy * Math.cos(rad)
    };
  }

  private renderShape(page: PDFPage, el: ShapeEditElement): void {
    const strokeColor = el.strokeColor ? (this.parseColor(el.strokeColor) || rgb(0, 0, 0)) : undefined;
    const fillColor = this.parseColor(el.fillColor);
    const borderWidth = el.strokeWidth || 1;
    const cx = el.xPt + el.widthPt / 2;
    const cy = el.yPt + el.heightPt / 2;

    if (el.shapeType === 'rectangle') {
      const pos = this.getRotatedBottomLeft(el.xPt, el.yPt, el.widthPt, el.heightPt, el.rotation);
      page.drawRectangle({
        x: pos.x,
        y: pos.y,
        width: el.widthPt,
        height: el.heightPt,
        borderColor: strokeColor,
        borderWidth,
        color: fillColor,
        rotate: el.rotation ? degrees(-el.rotation) : undefined
      });
    } else if (el.shapeType === 'circle') {
      page.drawEllipse({
        x: cx,
        y: cy,
        xScale: el.widthPt / 2,
        yScale: el.heightPt / 2,
        borderColor: strokeColor,
        borderWidth,
        color: fillColor,
        rotate: el.rotation ? degrees(-el.rotation) : undefined
      });
    } else if (el.shapeType === 'line') {
      const start = this.rotatePointAroundCenter(el.xPt, el.yPt, cx, cy, el.rotation);
      const end = this.rotatePointAroundCenter(el.xPt + el.widthPt, el.yPt + el.heightPt, cx, cy, el.rotation);
      page.drawLine({
        start,
        end,
        color: strokeColor || rgb(0, 0, 0),
        thickness: borderWidth
      });
    } else if (el.shapeType === 'arrow') {
      const start = this.rotatePointAroundCenter(el.xPt, el.yPt, cx, cy, el.rotation);
      const end = this.rotatePointAroundCenter(el.xPt + el.widthPt, el.yPt + el.heightPt, cx, cy, el.rotation);
      const arrowColor = strokeColor || rgb(0, 0, 0);

      page.drawLine({
        start,
        end,
        color: arrowColor,
        thickness: borderWidth
      });

      const angle = Math.atan2(end.y - start.y, end.x - start.x);
      const headLen = Math.max(8, borderWidth * 3);
      page.drawLine({
        start: end,
        end: {
          x: end.x - headLen * Math.cos(angle - Math.PI / 6),
          y: end.y - headLen * Math.sin(angle - Math.PI / 6)
        },
        color: arrowColor,
        thickness: borderWidth
      });
      page.drawLine({
        start: end,
        end: {
          x: end.x - headLen * Math.cos(angle + Math.PI / 6),
          y: end.y - headLen * Math.sin(angle + Math.PI / 6)
        },
        color: arrowColor,
        thickness: borderWidth
      });
    } else if (el.shapeType === 'star') {
      // 5-point star normalized from 24x24 viewBox to el.widthPt x el.heightPt
      const starPts = [
        { x: 12 / 24, y: 2 / 24 },
        { x: 15.09 / 24, y: 8.26 / 24 },
        { x: 22 / 24, y: 9.27 / 24 },
        { x: 17 / 24, y: 14.14 / 24 },
        { x: 18.18 / 24, y: 21.02 / 24 },
        { x: 12 / 24, y: 17.77 / 24 },
        { x: 5.82 / 24, y: 21.02 / 24 },
        { x: 7 / 24, y: 14.14 / 24 },
        { x: 2 / 24, y: 9.27 / 24 },
        { x: 8.91 / 24, y: 8.26 / 24 }
      ];
      const svgPath = starPts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(p.x * el.widthPt).toFixed(2)} ${(p.y * el.heightPt).toFixed(2)}`)
        .join(' ') + ' Z';
      const pos = this.getRotatedTopLeft(el.xPt, el.yPt, el.widthPt, el.heightPt, el.rotation);
      try {
        page.drawSvgPath(svgPath, {
          x: pos.x,
          y: pos.y,
          borderColor: strokeColor || undefined,
          borderWidth,
          color: fillColor || undefined,
          rotate: el.rotation ? degrees(-el.rotation) : undefined
        });
      } catch {
        for (let i = 0; i < starPts.length; i++) {
          const p1 = starPts[i];
          const p2 = starPts[(i + 1) % starPts.length];
          const s = this.rotatePointAroundCenter(
            el.xPt + p1.x * el.widthPt,
            (el.yPt + el.heightPt) - p1.y * el.heightPt,
            cx,
            cy,
            el.rotation
          );
          const e = this.rotatePointAroundCenter(
            el.xPt + p2.x * el.widthPt,
            (el.yPt + el.heightPt) - p2.y * el.heightPt,
            cx,
            cy,
            el.rotation
          );
          page.drawLine({ start: s, end: e, color: strokeColor || rgb(0, 0, 0), thickness: borderWidth });
        }
      }
    } else if (el.shapeType === 'polygon') {
      const pts = (el.points && el.points.length >= 3)
        ? el.points
        : [
            { x: 50, y: 0 },
            { x: 95, y: 25 },
            { x: 95, y: 75 },
            { x: 50, y: 100 },
            { x: 5, y: 75 },
            { x: 5, y: 25 }
          ];

      const pathSegments = pts.map((p, idx) => {
        const x = ((p.x / 100) * el.widthPt).toFixed(2);
        const y = ((p.y / 100) * el.heightPt).toFixed(2);
        return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
      });
      const svgPath = `${pathSegments.join(' ')} Z`;

      const pos = this.getRotatedTopLeft(el.xPt, el.yPt, el.widthPt, el.heightPt, el.rotation);
      try {
        page.drawSvgPath(svgPath, {
          x: pos.x,
          y: pos.y,
          borderColor: strokeColor || undefined,
          borderWidth: borderWidth || 1,
          color: fillColor || undefined,
          rotate: el.rotation ? degrees(-el.rotation) : undefined
        });
      } catch {
        // Fallback: draw connecting lines
        for (let i = 0; i < pts.length; i++) {
          const p1 = pts[i];
          const p2 = pts[(i + 1) % pts.length];
          page.drawLine({
            start: {
              x: el.xPt + (p1.x / 100) * el.widthPt,
              y: (el.yPt + el.heightPt) - (p1.y / 100) * el.heightPt
            },
            end: {
              x: el.xPt + (p2.x / 100) * el.widthPt,
              y: (el.yPt + el.heightPt) - (p2.y / 100) * el.heightPt
            },
            color: strokeColor || rgb(0, 0, 0),
            thickness: borderWidth
          });
        }
      }
    }
  }

  private renderHighlight(page: PDFPage, el: HighlightEditElement): void {
    const color = this.parseColor(el.color || '#D97706') || rgb(0.85, 0.47, 0.02);
    const pos = this.getRotatedBottomLeft(el.xPt, el.yPt, el.widthPt, el.heightPt, el.rotation);
    page.drawRectangle({
      x: pos.x,
      y: pos.y,
      width: el.widthPt,
      height: el.heightPt,
      color,
      opacity: el.opacity || 0.35,
      rotate: el.rotation ? degrees(-el.rotation) : undefined
    });
  }

  private async renderImage(
    pdfDoc: PDFDocument,
    page: PDFPage,
    el: ImageEditElement
  ): Promise<void> {
    try {
      let embedded: any;
      const isPng = el.dataUrl.includes('image/png');
      const isJpg = el.dataUrl.includes('image/jpeg') || el.dataUrl.includes('image/jpg');

      if (isPng) {
        embedded = await pdfDoc.embedPng(this.base64ToBytes(el.dataUrl));
      } else if (isJpg) {
        embedded = await pdfDoc.embedJpg(this.base64ToBytes(el.dataUrl));
      } else {
        // SVG, WebP, GIF, or other format: rasterize to PNG via offscreen canvas
        const rasterized = await this.rasterizeToPng(el.dataUrl, el.naturalWidth || el.widthPt * 2, el.naturalHeight || el.heightPt * 2);
        if (rasterized) {
          embedded = await pdfDoc.embedPng(this.base64ToBytes(rasterized));
        } else {
          try {
            embedded = await pdfDoc.embedPng(this.base64ToBytes(el.dataUrl));
          } catch {
            embedded = await pdfDoc.embedJpg(this.base64ToBytes(el.dataUrl));
          }
        }
      }

      // Compute proportional display rectangle matching CSS object-fit: contain
      const imgAspect = (embedded.width && embedded.height) ? (embedded.width / embedded.height) : 1;
      const boxAspect = (el.widthPt > 0 && el.heightPt > 0) ? (el.widthPt / el.heightPt) : 1;
      let drawW = el.widthPt;
      let drawH = el.heightPt;
      let drawX = el.xPt;
      let drawY = el.yPt;

      if (boxAspect > imgAspect) {
        // Bounding box is wider than image: letterbox sides, center horizontally
        drawW = el.heightPt * imgAspect;
        drawX = el.xPt + (el.widthPt - drawW) / 2;
      } else {
        // Bounding box is taller than image: letterbox top/bottom, center vertically
        drawH = el.widthPt / imgAspect;
        drawY = el.yPt + (el.heightPt - drawH) / 2;
      }

      const pos = this.getRotatedBottomLeft(drawX, drawY, drawW, drawH, el.rotation);
      page.drawImage(embedded, {
        x: pos.x,
        y: pos.y,
        width: drawW,
        height: drawH,
        rotate: el.rotation ? degrees(-el.rotation) : undefined
      });
    } catch {
      // Ignore corrupt images on export
    }
  }

  private async rasterizeToPng(dataUrl: string, width: number, height: number): Promise<string | null> {
    if (typeof document === 'undefined') return null;
    return new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(width || img.naturalWidth || img.width || 100));
            canvas.height = Math.max(1, Math.round(height || img.naturalHeight || img.height || 100));
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL('image/png'));
              return;
            }
          } catch {}
          resolve(null);
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      } catch {
        resolve(null);
      }
    });
  }

  private async renderSignature(
    pdfDoc: PDFDocument,
    page: PDFPage,
    el: SignEditElement
  ): Promise<void> {
    try {
      if (el.dataUrl && el.dataUrl.startsWith('data:image/')) {
        const imageBytes = this.base64ToBytes(el.dataUrl);
        const embedded = await pdfDoc.embedPng(imageBytes);

        // Compute proportional display rectangle matching CSS object-fit: contain
        const imgAspect = (embedded.width && embedded.height) ? (embedded.width / embedded.height) : 1;
        const boxAspect = (el.widthPt > 0 && el.heightPt > 0) ? (el.widthPt / el.heightPt) : 1;
        let drawW = el.widthPt;
        let drawH = el.heightPt;
        let drawX = el.xPt;
        let drawY = el.yPt;

        if (boxAspect > imgAspect) {
          drawW = el.heightPt * imgAspect;
          drawX = el.xPt + (el.widthPt - drawW) / 2;
        } else {
          drawH = el.widthPt / imgAspect;
          drawY = el.yPt + (el.heightPt - drawH) / 2;
        }

        const pos = this.getRotatedBottomLeft(drawX, drawY, drawW, drawH, el.rotation);
        page.drawImage(embedded, {
          x: pos.x,
          y: pos.y,
          width: drawW,
          height: drawH,
          rotate: el.rotation ? degrees(-el.rotation) : undefined
        });
      } else {
        // High-DPI offscreen canvas render for cursive / styled text signatures
        const textToRender = el.signatureText || el.dataUrl || 'Signature';
        const offscreen = document.createElement('canvas');
        const scale = 3;
        offscreen.width = Math.round(Math.max(60, el.widthPt) * scale);
        offscreen.height = Math.round(Math.max(25, el.heightPt) * scale);
        const ctx = offscreen.getContext('2d');
        if (ctx) {
          ctx.scale(scale, scale);
          const font = el.fontFamily || "'Dancing Script', 'Brush Script MT', cursive";
          const fontSize = el.fontSizePt || Math.round(el.heightPt * 0.65);
          ctx.font = `${fontSize}px ${font}`;
          ctx.fillStyle = this.resolveColorToCss(el.color || '#14213D');
          ctx.textBaseline = 'middle';
          ctx.fillText(textToRender, 6, el.heightPt / 2);

          const dataUrl = offscreen.toDataURL('image/png');
          const imageBytes = this.base64ToBytes(dataUrl);
          const embedded = await pdfDoc.embedPng(imageBytes);
          const pos = this.getRotatedBottomLeft(el.xPt, el.yPt, el.widthPt, el.heightPt, el.rotation);
          page.drawImage(embedded, {
            x: pos.x,
            y: pos.y,
            width: el.widthPt,
            height: el.heightPt,
            rotate: el.rotation ? degrees(-el.rotation) : undefined
          });
        }
      }
    } catch {
      // Ignore corrupt signature data
    }
  }

  private renderDraw(page: PDFPage, el: DrawEditElement): void {
    if (!el.points || el.points.length < 2) return;
    const color = this.parseColor(el.strokeColor || '#000000') || rgb(0, 0, 0);
    const thickness = el.strokeWidth || 2;
    const rotationDeg = el.rotation || 0;
    const cx = el.xPt + el.widthPt / 2;
    const cy = el.yPt + el.heightPt / 2;
    const rad = (-rotationDeg * Math.PI) / 180;

    const rotatePt = (p: any) => {
      if (!rotationDeg) return { x: p.xPt, y: p.yPt };
      const dx = p.xPt - cx;
      const dy = p.yPt - cy;
      return {
        x: cx + dx * Math.cos(rad) - dy * Math.sin(rad),
        y: cy + dx * Math.sin(rad) + dy * Math.cos(rad)
      };
    };

    for (let i = 0; i < el.points.length - 1; i++) {
      const p1 = rotatePt(el.points[i]);
      const p2 = rotatePt(el.points[i + 1]);
      page.drawLine({
        start: { x: p1.x, y: p1.y },
        end: { x: p2.x, y: p2.y },
        color,
        thickness
      });
    }
  }

  private parseRichTextToLines(
    el: TextEditElement,
    defaultColor: Color
  ): Array<{ spans: RichSpan[] }> {
    const rawHtml = el.html;
    if (!rawHtml || !rawHtml.includes('<') || typeof DOMParser === 'undefined') {
      const lines = (el.text || '').split('\n');
      return lines.map(line => ({
        spans: [{
          text: line,
          bold: !!el.bold,
          italic: !!el.italic,
          underline: !!el.underline || !!el.linkUrl,
          strikeout: !!el.strikeout,
          color: el.linkUrl ? (this.parseColor('#2563EB') || defaultColor) : defaultColor,
          linkUrl: el.linkUrl
        }]
      }));
    }

    try {
      const parser = new DOMParser();
      const normalizedHtml = rawHtml
        .replace(/<br\s*[\/]?>/gi, '\n')
        .replace(/<\/div>/gi, '\n</div>')
        .replace(/<\/p>/gi, '\n</p>');

      const doc = parser.parseFromString(`<body>${normalizedHtml}</body>`, 'text/html');
      const lines: Array<{ spans: Array<{ text: string; bold: boolean; italic: boolean; underline: boolean; strikeout?: boolean; color?: Color; linkUrl?: string }> }> = [];
      let currentLineSpans: Array<{ text: string; bold: boolean; italic: boolean; underline: boolean; strikeout?: boolean; color?: Color; linkUrl?: string }> = [];

      const traverse = (
        node: Node,
        boldState: boolean,
        italicState: boolean,
        underlineState: boolean,
        strikeoutState: boolean,
        colorState: Color,
        linkUrlState?: string
      ) => {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent || '';
          if (!text) return;
          const parts = text.split('\n');
          for (let i = 0; i < parts.length; i++) {
            if (i > 0) {
              lines.push({ spans: currentLineSpans });
              currentLineSpans = [];
            }
            if (parts[i]) {
              const spanLink = linkUrlState || el.linkUrl;
              currentLineSpans.push({
                text: parts[i],
                bold: boldState,
                italic: italicState,
                underline: underlineState || !!spanLink,
                strikeout: strikeoutState,
                color: spanLink && colorState === defaultColor ? (this.parseColor('#2563EB') || colorState) : colorState,
                linkUrl: spanLink
              });
            }
          }
          return;
        }

        if (node.nodeType === Node.ELEMENT_NODE) {
          const elem = node as HTMLElement;
          const tag = elem.tagName.toLowerCase();
          const isB: boolean = !!(
            boldState ||
            tag === 'b' ||
            tag === 'strong' ||
            elem.style.fontWeight === 'bold' ||
            parseInt(elem.style.fontWeight || '400', 10) >= 600
          );
          const isI: boolean = !!(
            italicState ||
            tag === 'i' ||
            tag === 'em' ||
            elem.style.fontStyle === 'italic'
          );
          const isU: boolean = !!(
            underlineState ||
            tag === 'u' ||
            (elem.style.textDecoration && elem.style.textDecoration.includes('underline'))
          );
          const isS: boolean = !!(
            strikeoutState ||
            tag === 's' ||
            tag === 'strike' ||
            tag === 'del' ||
            (elem.style.textDecoration && elem.style.textDecoration.includes('line-through'))
          );
          let col = colorState;
          if (elem.style.color) {
            const parsed = this.parseColor(elem.style.color);
            if (parsed) col = parsed;
          } else if (elem.getAttribute('color')) {
            const parsed = this.parseColor(elem.getAttribute('color') || '');
            if (parsed) col = parsed;
          }

          let link = linkUrlState;
          if (tag === 'a') {
            link = elem.getAttribute('href') || linkUrlState;
          }

          for (let child = elem.firstChild; child; child = child.nextSibling) {
            traverse(child, isB, isI, isU, isS, col, link);
          }
        }
      };

      traverse(doc.body, !!el.bold, !!el.italic, !!el.underline, !!el.strikeout, defaultColor, el.linkUrl);
      if (currentLineSpans.length > 0 || lines.length === 0) {
        lines.push({ spans: currentLineSpans });
      }

      return lines;
    } catch {
      const lines = (el.text || '').split('\n');
      return lines.map(line => ({
        spans: [{
          text: line,
          bold: !!el.bold,
          italic: !!el.italic,
          underline: !!el.underline || !!el.linkUrl,
          strikeout: !!el.strikeout,
          color: el.linkUrl ? (this.parseColor('#2563EB') || defaultColor) : defaultColor,
          linkUrl: el.linkUrl
        }]
      }));
    }
  }

  /**
   * Lays out and draws a text element:
   *  - every span is split into font runs (original font → matching bundled font → script fallback),
   *    so Unicode text (Hindi, Arabic, Cyrillic, accented Latin…) stays real, searchable text;
   *  - text boxes wrap at the box width exactly like the editor (`white-space: pre-wrap`),
   *    existing page lines never wrap (`white-space: pre`), matching the on-screen behaviour;
   *  - alignment and letter spacing are applied as shown in the editor.
   */
  /**
   * Draws text the way the editor shows it: upright on a rotated page, and turned by the
   * element's own rotation. Edited page text keeps its original placement.
   */
  private async renderUprightText(page: PDFPage, el: TextEditElement, fonts: ExportFontResolver): Promise<void> {
    const pageTurn = page.getRotation().angle || 0;
    const angle = pageTurn - (el.rotation || 0);
    if (el.isPageTextLine || angle % 360 === 0) return this.renderText(page, el, fonts);

    const cx = el.xPt + el.widthPt / 2;
    const cy = el.yPt + el.heightPt / 2;
    const sideways = Math.abs(pageTurn % 180) === 90;
    const width = sideways ? el.heightPt : el.widthPt;
    const height = sideways ? el.widthPt : el.heightPt;
    const cos = Math.cos((angle * Math.PI) / 180);
    const sin = Math.sin((angle * Math.PI) / 180);

    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy)
    );
    try {
      await this.renderText(
        page,
        { ...el, xPt: cx - width / 2, yPt: cy - height / 2, widthPt: width, heightPt: height, baselineY: undefined },
        fonts
      );
    } finally {
      page.pushOperators(popGraphicsState());
    }
  }

  private async renderText(page: PDFPage, el: TextEditElement, fonts: ExportFontResolver): Promise<void> {
    const baseColor = this.parseColor(el.color || '#14213D') || rgb(0.08, 0.13, 0.24);
    const size = el.fontSizePt || 14;
    const lineHeight = size * textLineHeightRatio(el);
    const startY = el.baselineY !== undefined ? el.baselineY : el.yPt + el.heightPt - size;
    const letterSpacing = el.letterSpacingPt || 0;
    const boxWidth = Math.max(1, el.widthPt);
    const wrapWidth = el.isPageTextLine && !el.reflow ? Infinity : boxWidth;
    const align = el.align || 'left';

    type Piece = {
      text: string;
      face: TextFace;
      unsupported?: boolean;
      span: RichSpan;
      width: number;
    };

    const measure = (text: string, face: TextFace, unsupported?: boolean): number => {
      const glyphs = Array.from(text).length;
      let w: number;
      try {
        w = unsupported ? size * glyphs * 0.6 : face.widthOfTextAtSize(text, size);
      } catch {
        w = size * glyphs * 0.55;
      }
      return w + letterSpacing * glyphs;
    };

    // 1. Logical lines → pieces with fonts.
    const logicalLines = this.parseRichTextToLines(el, baseColor);
    const visualLines: Piece[][] = [];

    for (const line of logicalLines) {
      const tokens: Piece[] = [];
      for (const span of line.spans) {
        if (!span.text) continue;
        const runs = await fonts.resolveRuns({
          text: span.text,
          family: el.fontFamily,
          bold: span.bold,
          italic: span.italic,
          sourceFont: el.sourceFont
        });
        for (const run of runs) {
          // Split into words and whitespace so wrapping can break between words.
          for (const part of run.text.split(/(\s+)/)) {
            if (!part) continue;
            tokens.push({ text: part, face: run.face, unsupported: run.unsupported, span, width: measure(part, run.face, run.unsupported) });
          }
        }
      }

      // 2. Wrap (pre-wrap + break-word semantics).
      let current: Piece[] = [];
      let currentWidth = 0;
      const pushLine = () => {
        visualLines.push(current);
        current = [];
        currentWidth = 0;
      };
      for (const token of tokens) {
        const isSpace = /^\s+$/.test(token.text);
        if (currentWidth + token.width <= wrapWidth + 0.01 || isSpace) {
          current.push(token);
          currentWidth += token.width;
          continue;
        }
        if (current.length > 0 && token.width <= wrapWidth) {
          pushLine();
          current.push(token);
          currentWidth = token.width;
          continue;
        }
        // A single word wider than the box: break it by character.
        let chunk = '';
        for (const ch of Array.from(token.text)) {
          const w = measure(chunk + ch, token.face, token.unsupported);
          if (currentWidth + w > wrapWidth && (chunk || current.length)) {
            if (chunk) current.push({ ...token, text: chunk, width: measure(chunk, token.face, token.unsupported) });
            pushLine();
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        if (chunk) {
          const w = measure(chunk, token.face, token.unsupported);
          current.push({ ...token, text: chunk, width: w });
          currentWidth += w;
        }
      }
      pushLine();
    }

    // 3. Draw.
    for (let i = 0; i < visualLines.length; i++) {
      const pieces = visualLines[i];
      const y = startY - i * lineHeight;

      // Trailing whitespace hangs (CSS) and does not affect alignment.
      let contentWidth = pieces.reduce((w, p) => w + p.width, 0);
      for (let k = pieces.length - 1; k >= 0 && /^\s+$/.test(pieces[k].text); k--) contentWidth -= pieces[k].width;

      let x = el.xPt;
      if (align === 'center') x += Math.max(0, (boxWidth - contentWidth) / 2);
      else if (align === 'right') x += Math.max(0, boxWidth - contentWidth);

      for (const piece of pieces) {
        const color = piece.span.color || baseColor;
        // Spaces are drawn as real glyphs too, so copy/paste and search keep word boundaries.
        if (piece.unsupported) {
          await this.drawTextAsImage(page, piece.text, x, y, size, el, piece.span);
        } else {
          try {
            piece.face.draw(page, piece.text, {
              x,
              y,
              size,
              color,
              charSpacing: letterSpacing,
              actualText: COMPLEX_SCRIPT.test(piece.text) ? piece.text : undefined
            });
          } catch (err) {
            console.warn('Failed to draw text run on export:', err);
          }
        }

        const thickness = Math.max(0.75, size / 14);
        if (piece.span.underline) {
          page.drawLine({ start: { x, y: y - size * 0.14 }, end: { x: x + piece.width, y: y - size * 0.14 }, color, thickness });
        }
        if (piece.span.strikeout) {
          page.drawLine({ start: { x, y: y + size * 0.3 }, end: { x: x + piece.width, y: y + size * 0.3 }, color, thickness });
        }
        if (piece.span.linkUrl && !/^\s+$/.test(piece.text)) {
          this.addLinkAnnotation(page, piece.span.linkUrl, x, y - size * 0.25, piece.width, size * 1.2);
        }
        x += piece.width;
      }
    }

    if (fonts.missingChars.size > 0) {
      console.warn(`Export: no bundled font has glyphs for: ${Array.from(fonts.missingChars).join(' ')} (drawn as image).`);
    }
  }

  /** Last-resort rendering for characters no available font supports (e.g. emoji). */
  private async drawTextAsImage(page: PDFPage, text: string, x: number, y: number, size: number, el: TextEditElement, span: RichSpan): Promise<void> {
    if (typeof document === 'undefined') return;
    try {
      const scale = 3;
      const approxW = Math.max(10, Math.ceil(size * Array.from(text).length * 0.6));
      const approxH = Math.max(10, Math.ceil(size * 1.3));
      const canvas = document.createElement('canvas');
      canvas.width = approxW * scale;
      canvas.height = approxH * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(scale, scale);
      ctx.font = `${span.italic ? 'italic' : 'normal'} ${span.bold ? 'bold' : 'normal'} ${size}px ${el.fontFamily || 'sans-serif'}, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.fillStyle = el.color ? this.resolveColorToCss(el.color) : '#14213D';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(text, 0, size * 0.95);
      const embedded = await page.doc.embedPng(this.base64ToBytes(canvas.toDataURL('image/png')));
      page.drawImage(embedded, { x, y: y - size * 0.35, width: approxW, height: approxH });
    } catch {
      /* nothing else we can do */
    }
  }

  private addLinkAnnotation(
    page: PDFPage,
    url: string,
    x: number,
    y: number,
    width: number,
    height: number
  ): void {
    try {
      const cleanUrl = normalizeSafeLinkUrl(url);
      if (!cleanUrl) {
        return;
      }
      const doc = page.doc;
      const linkAnnot = doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [x, y, x + width, y + height],
        Border: [0, 0, 0],
        A: {
          Type: 'Action',
          S: 'URI',
          URI: PDFString.of(cleanUrl)
        }
      });
      const annotRef = doc.context.register(linkAnnot);
      page.node.addAnnot(annotRef);
    } catch (e) {
      console.warn('Failed to add PDF link annotation:', e);
    }
  }

  private addNoteAnnotation(page: PDFPage, note: NoteEditElement): void {
    const context = page.doc.context;
    const annot = context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [note.xPt, note.yPt, note.xPt + note.widthPt, note.yPt + note.heightPt],
      Contents: PDFHexString.fromText(note.text),
      Name: 'Comment',
      C: [0.98, 0.8, 0.08],
      F: 28 // Print, NoZoom, NoRotate
    });
    page.node.addAnnot(context.register(annot));
  }

  /**
   * Renders invisible text layer (Searchable PDF text mode 3 / opacity 0)
   * The text is searchable and selectable in PDF viewers, while visually keeping the page original
   */
  private renderOcrTextLayer(
    page: PDFPage,
    el: OcrTextLayerElement,
    font: any
  ): void {
    if (!el.lines) return;

    for (const line of el.lines) {
      if (!line.text || !line.bbox) continue;
      const [x0, y0] = line.bbox;
      const size = line.fontSizePt || 12;

      page.drawText(line.text, {
        x: x0,
        y: line.baselineY || y0,
        font,
        size,
        color: rgb(0, 0, 0),
        opacity: 0 // Invisible text layer: selectable & searchable, 0 visual disruption
      });
    }
  }

  private parseColor(colorStr?: string): Color | undefined {
    if (!colorStr) return undefined;
    const resolved = this.resolveColorToCss(colorStr);
    const clean = resolved.trim().toLowerCase();

    if (clean === 'transparent' || clean === 'none') {
      return undefined;
    }

    if (clean.startsWith('rgb')) {
      const match = clean.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (match) {
        const r = Math.min(1, Math.max(0, Number(match[1]) / 255));
        const g = Math.min(1, Math.max(0, Number(match[2]) / 255));
        const b = Math.min(1, Math.max(0, Number(match[3]) / 255));
        return rgb(r, g, b);
      }
    }

    const cleanHex = clean.replace('#', '');
    if (cleanHex.length === 3) {
      const r = parseInt(cleanHex[0] + cleanHex[0], 16) / 255;
      const g = parseInt(cleanHex[1] + cleanHex[1], 16) / 255;
      const b = parseInt(cleanHex[2] + cleanHex[2], 16) / 255;
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
        return rgb(r, g, b);
      }
    }
    if (cleanHex.length >= 6) {
      const r = parseInt(cleanHex.substring(0, 2), 16) / 255;
      const g = parseInt(cleanHex.substring(2, 4), 16) / 255;
      const b = parseInt(cleanHex.substring(4, 6), 16) / 255;
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
        return rgb(r, g, b);
      }
    }
    return rgb(0, 0, 0);
  }

  private base64ToBytes(dataUrl: string): Uint8Array {
    const base64Index = dataUrl.indexOf(',');
    const base64 = base64Index >= 0 ? dataUrl.substring(base64Index + 1) : dataUrl;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
}
