import { Injectable } from '@angular/core';
import { FoundImage, findPageImages, sameBox } from './pdf-page-images';
import { PageDimensions, PageImageSource, TextEditElement } from '../models/document-model';
import { CoordinateTransformService } from './coordinate-transform';

@Injectable({
  providedIn: 'root'
})
export class PdfRenderingService {
  private activeRenderTasks = new Map<HTMLCanvasElement, any>();

  constructor(private transform: CoordinateTransformService) {}

  cancelAll(): void {
    for (const [canvas, task] of this.activeRenderTasks.entries()) {
      try {
        task.cancel();
      } catch {
        // ignore cancellation
      }
    }
    this.activeRenderTasks.clear();
  }

  /** Cancels any in-flight render and frees the canvas bitmap memory (page scrolled far away). */
  releaseCanvas(canvas: HTMLCanvasElement): void {
    const task = this.activeRenderTasks.get(canvas);
    if (task) {
      try {
        task.cancel();
      } catch {
        // ignore
      }
      this.activeRenderTasks.delete(canvas);
    }
    // A 0×0 backing store releases the GPU/CPU memory; CSS size keeps the layout stable.
    canvas.width = 0;
    canvas.height = 0;
  }

  /**
   * Renders small thumbnails for every page, yielding to the browser between pages so the
   * editor stays responsive. `onBatch` receives the thumbnails produced so far every few pages.
   */
  async generateThumbnails(
    pdfDoc: any,
    options: { onBatch?: (partial: Map<number, string>) => void; shouldAbort?: () => boolean; batchSize?: number } = {}
  ): Promise<Map<number, string>> {
    const thumbs = new Map<number, string>();
    if (!pdfDoc) return thumbs;
    const batchSize = options.batchSize ?? 4;

    const total = pdfDoc.numPages;
    for (let i = 1; i <= total; i++) {
      if (options.shouldAbort?.()) return thumbs;
      if (i > 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (options.shouldAbort?.()) return thumbs;
      }
      try {
        const page = await pdfDoc.getPage(i);
        const viewport = page.getViewport({ scale: 0.18 });
        const offscreen = document.createElement('canvas');
        offscreen.width = Math.floor(viewport.width);
        offscreen.height = Math.floor(viewport.height);
        const ctx = offscreen.getContext('2d');
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport }).promise;
          thumbs.set(i - 1, offscreen.toDataURL('image/jpeg', 0.8));
        }
        page.cleanup?.();
      } catch {
        // Fallback to CSS doc lines for thumbnail
      }
      if (options.onBatch && (i % batchSize === 0 || i === total)) {
        options.onBatch(new Map(thumbs));
      }
    }
    return thumbs;
  }

  /** Images the page paints itself, in PDF user space. */
  async pageImages(pdfPage: any): Promise<FoundImage[]> {
    const [x0, y0, x1, y1] = pdfPage.view;
    const { OPS } = (await import('pdfjs-dist')) as any; // loaded on demand: it needs a browser
    return findPageImages(await pdfPage.getOperatorList(), OPS, Math.abs((x1 - x0) * (y1 - y0)));
  }

  /** `painted` is the page being drawn: `pdfPage` itself or its cleaned copy. */
  private async hiddenOperations(pdfPage: any, painted: any, hidden: PageImageSource[]): Promise<Set<number>> {
    const ref = pdfPage.ref ? `${pdfPage.ref.num}R${pdfPage.ref.gen || ''}` : '';
    const own = hidden.filter(h => h.pageRef === ref);
    if (!own.length) return new Set();
    return new Set((await this.pageImages(painted)).filter(i => own.some(h => sameBox(i, h))).map(i => i.opIndex));
  }

  async renderPageToCanvas(
    pdfDoc: any,
    pageInfo: PageDimensions,
    canvas: HTMLCanvasElement,
    dpr: number,
    zoom: number,
    /** Images of the page not to paint, because they were moved or deleted. */
    hidden: PageImageSource[] = [],
    /** One-page document to paint in place of the page, with edited text removed. */
    clean?: any
  ): Promise<CanvasRenderingContext2D | null> {
    const existingTask = this.activeRenderTasks.get(canvas);
    if (existingTask) {
      try {
        existingTask.cancel();
      } catch {
        // ignore
      }
      this.activeRenderTasks.delete(canvas);
    }

    const pdfPage = await pdfDoc.getPage(pageInfo.pageIndex + 1);
    const display = this.transform.getPageDisplaySize(pageInfo, zoom);
    const unscaledViewport = pdfPage.getViewport({ scale: 1.0, rotation: pageInfo.rotation || 0 });
    const scale = (display.width / unscaledViewport.width) * dpr;
    const viewport = pdfPage.getViewport({ scale, rotation: pageInfo.rotation || 0 });

    // At an unchanged size, paint off screen so the old pixels stay until the new ones are ready.
    const width = Math.floor(viewport.width);
    const height = Math.floor(viewport.height);
    const buffer = canvas.width === width && canvas.height === height ? document.createElement('canvas') : canvas;
    buffer.width = width;
    buffer.height = height;
    canvas.style.width = `${display.width}px`;
    canvas.style.height = `${display.height}px`;

    const ctx = canvas.getContext('2d');
    const target = buffer === canvas ? ctx : buffer.getContext('2d');
    if (ctx && target) {
      // 3 = ENABLE_STORAGE: annotations shown as editable elements are hidden through it.
      const painted = clean ? await clean.getPage(1) : pdfPage;
      const skip = await this.hiddenOperations(pdfPage, painted, hidden);
      const renderTask = painted.render({
        canvasContext: target,
        viewport,
        annotationMode: 3,
        ...(skip.size ? { operationsFilter: (i: number) => !skip.has(i) } : {})
      });
      this.activeRenderTasks.set(canvas, renderTask);
      try {
        await renderTask.promise;
      } catch (err: any) {
        if (err?.name === 'RenderingCancelledException') {
          return null;
        }
        throw err;
      } finally {
        if (this.activeRenderTasks.get(canvas) === renderTask) {
          this.activeRenderTasks.delete(canvas);
        }
      }
      if (buffer !== canvas) ctx.drawImage(buffer, 0, 0);
      return ctx;
    }
    return null;
  }

  whiteoutOriginalText(
    textEl: TextEditElement,
    ctx: CanvasRenderingContext2D,
    pageInfo: PageDimensions,
    dpr: number,
    zoom: number
  ): void {
    const linesToWhiteout = textEl.originalLines && textEl.originalLines.length > 0
      ? textEl.originalLines
      : [{
          text: textEl.text,
          xPt: (textEl.originalXPt !== undefined ? textEl.originalXPt : textEl.xPt) - 0.5,
          yPt: textEl.originalYPt !== undefined ? textEl.originalYPt : textEl.yPt,
          widthPt: (textEl.originalWidthPt !== undefined ? textEl.originalWidthPt : textEl.widthPt) + 1.0,
          heightPt: textEl.originalHeightPt !== undefined ? textEl.originalHeightPt : textEl.heightPt
        }];

    // Determine background color: use cached textEl.backgroundColor or sample from canvas
    if (!textEl.backgroundColor) {
      const firstLine = linesToWhiteout[0];
      const screenRect = this.transform.pdfRectToScreenRect(
        {
          xPt: Math.max(0, firstLine.xPt),
          yPt: firstLine.yPt,
          widthPt: firstLine.widthPt,
          heightPt: firstLine.heightPt
        },
        pageInfo,
        zoom
      );
      textEl.backgroundColor = this.detectBackgroundColor(
        ctx,
        Math.floor(screenRect.x * dpr),
        Math.floor(screenRect.y * dpr),
        Math.ceil(screenRect.width * dpr),
        Math.ceil(screenRect.height * dpr)
      );
    }

    // Sample the actual PDF ink color before erasing original pixels if color is still the default placeholder
    if (!textEl.color || textEl.color === 'var(--pt-navy)') {
      const firstLine = linesToWhiteout[0];
      const screenRect = this.transform.pdfRectToScreenRect(
        {
          xPt: Math.max(0, firstLine.xPt),
          yPt: firstLine.yPt,
          widthPt: firstLine.widthPt,
          heightPt: firstLine.heightPt
        },
        pageInfo,
        zoom
      );
      const sampled = this.detectTextColor(
        ctx,
        Math.floor(screenRect.x * dpr),
        Math.floor(screenRect.y * dpr),
        Math.ceil(screenRect.width * dpr),
        Math.ceil(screenRect.height * dpr),
        textEl.backgroundColor || '#ffffff'
      );
      if (sampled) {
        textEl.color = sampled;
      }
    }

    ctx.fillStyle = textEl.backgroundColor || '#ffffff';

    for (const line of linesToWhiteout) {
      const screenRect = this.transform.pdfRectToScreenRect(
        {
          xPt: Math.max(0, line.xPt),
          yPt: line.yPt,
          widthPt: line.widthPt,
          heightPt: line.heightPt
        },
        pageInfo,
        zoom
      );

      ctx.fillRect(
        Math.floor(screenRect.x * dpr),
        Math.floor(screenRect.y * dpr),
        Math.ceil(screenRect.width * dpr),
        Math.ceil(screenRect.height * dpr)
      );
    }
  }

  /**
   * Samples the background color around a text region on the canvas so that
   * in-place text erasing blends seamlessly with highlights, colored rows, or tinted backgrounds.
   */
  detectBackgroundColor(
    ctx: CanvasRenderingContext2D,
    canvasX: number,
    canvasY: number,
    canvasW: number,
    canvasH: number
  ): string {
    try {
      const cWidth = ctx.canvas?.width || 0;
      const cHeight = ctx.canvas?.height || 0;
      if (typeof ctx.getImageData !== 'function' || cWidth === 0 || cHeight === 0 || canvasW <= 0 || canvasH <= 0) {
        return '#ffffff';
      }

      // Sample points along perimeter and just outside (margins) where glyph strokes are absent
      const samplePoints: { x: number; y: number }[] = [];

      const outTop = Math.max(0, canvasY - 2);
      const outBottom = Math.min(cHeight - 1, canvasY + canvasH + 1);
      const outLeft = Math.max(0, canvasX - 2);
      const outRight = Math.min(cWidth - 1, canvasX + canvasW + 1);

      // Top and bottom margin points
      const steps = 6;
      for (let i = 0; i <= steps; i++) {
        const x = Math.min(cWidth - 1, Math.max(0, Math.floor(canvasX + (canvasW * i) / steps)));
        samplePoints.push({ x, y: outTop });
        samplePoints.push({ x, y: outBottom });
      }

      // Left and right margin points
      for (let j = 1; j < steps; j++) {
        const y = Math.min(cHeight - 1, Math.max(0, Math.floor(canvasY + (canvasH * j) / steps)));
        samplePoints.push({ x: outLeft, y });
        samplePoints.push({ x: outRight, y });
      }

      // Inside corners (almost always blank background even in full-width text)
      samplePoints.push({ x: Math.min(cWidth - 1, Math.max(0, canvasX + 1)), y: Math.min(cHeight - 1, Math.max(0, canvasY + 1)) });
      samplePoints.push({ x: Math.min(cWidth - 1, Math.max(0, canvasX + canvasW - 2)), y: Math.min(cHeight - 1, Math.max(0, canvasY + 1)) });
      samplePoints.push({ x: Math.min(cWidth - 1, Math.max(0, canvasX + 1)), y: Math.min(cHeight - 1, Math.max(0, canvasY + canvasH - 2)) });
      samplePoints.push({ x: Math.min(cWidth - 1, Math.max(0, canvasX + canvasW - 2)), y: Math.min(cHeight - 1, Math.max(0, canvasY + canvasH - 2)) });

      // Count colors into clusters
      const colorGroups: { r: number; g: number; b: number; count: number }[] = [];

      for (const pt of samplePoints) {
        const pixel = ctx.getImageData(pt.x, pt.y, 1, 1).data;
        if (!pixel || pixel[3] < 50) continue;

        const r = pixel[0];
        const g = pixel[1];
        const b = pixel[2];

        let matched = false;
        for (const group of colorGroups) {
          const dist = Math.abs(group.r - r) + Math.abs(group.g - g) + Math.abs(group.b - b);
          if (dist < 24) {
            group.count++;
            matched = true;
            break;
          }
        }
        if (!matched) {
          colorGroups.push({ r, g, b, count: 1 });
        }
      }

      if (colorGroups.length > 0) {
        colorGroups.sort((a, b) => b.count - a.count);
        const best = colorGroups[0];
        if (best.r >= 250 && best.g >= 250 && best.b >= 250) {
          return '#ffffff';
        }
        return `rgb(${best.r}, ${best.g}, ${best.b})`;
      }
    } catch {
      // Fallback on canvas security/context error
    }
    return '#ffffff';
  }

  /**
   * Samples the dominant ink color of an extracted text line from the rendered PDF canvas
   * by finding pixels inside the text box that contrast most strongly with its background.
   */
  detectTextColor(
    ctx: CanvasRenderingContext2D,
    canvasX: number,
    canvasY: number,
    canvasW: number,
    canvasH: number,
    bgColor: string
  ): string | null {
    try {
      const cWidth = ctx.canvas?.width || 0;
      const cHeight = ctx.canvas?.height || 0;
      if (typeof ctx.getImageData !== 'function' || cWidth === 0 || cHeight === 0 || canvasW <= 0 || canvasH <= 0) {
        return null;
      }

      const x0 = Math.max(0, Math.min(cWidth - 1, Math.floor(canvasX)));
      const y0 = Math.max(0, Math.min(cHeight - 1, Math.floor(canvasY)));
      const w = Math.max(1, Math.min(cWidth - x0, Math.ceil(canvasW)));
      const h = Math.max(1, Math.min(cHeight - y0, Math.ceil(canvasH)));

      const imageData = ctx.getImageData(x0, y0, w, h);
      const data = imageData?.data;
      if (!data || data.length < 4) return null;

      const bg = this.parseRgbString(bgColor);
      const candidates: Array<{ r: number; g: number; b: number; dist: number }> = [];

      // Stride if box is large to keep sampling O(<= 2500 pixels)
      const totalPixels = Math.floor(data.length / 4);
      const step = Math.max(1, Math.floor(totalPixels / 2500));

      for (let i = 0; i < totalPixels; i += step) {
        const idx = i * 4;
        const a = data[idx + 3];
        if (a < 80) continue;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const dist = Math.abs(r - bg.r) + Math.abs(g - bg.g) + Math.abs(b - bg.b);
        if (dist >= 40) {
          candidates.push({ r, g, b, dist });
        }
      }

      if (candidates.length === 0) return null;

      // Sort by highest contrast against background to skip anti-aliased fringe pixels
      candidates.sort((a, b) => b.dist - a.dist);
      const topCount = Math.max(1, Math.ceil(candidates.length * 0.25));
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      for (let i = 0; i < topCount; i++) {
        sumR += candidates[i].r;
        sumG += candidates[i].g;
        sumB += candidates[i].b;
      }

      const r = Math.round(sumR / topCount);
      const g = Math.round(sumG / topCount);
      const b = Math.round(sumB / topCount);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    } catch {
      return null;
    }
  }

  private parseRgbString(color: string): { r: number; g: number; b: number } {
    const rgbMatch = color.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
    if (rgbMatch) {
      return {
        r: Number(rgbMatch[1]),
        g: Number(rgbMatch[2]),
        b: Number(rgbMatch[3])
      };
    }
    const hex = color.replace('#', '').trim();
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16)
      };
    }
    return { r: 255, g: 255, b: 255 };
  }
}

