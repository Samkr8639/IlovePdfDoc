import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PageDimensions, EditElement, TextEditElement, HighlightEditElement } from '../models/document-model';
import { CleanPage } from '../services/clean-page.service';
import { VisibilityChange } from '../services/page-visibility-tracker';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Painting pages to canvases, including what must be left out of them. */
export class PagePaintingController {
  constructor(private readonly editor: EditPdfComponent) {}

  /** Stops pdf.js painting the annotations that the editor draws itself. */
  hideImportedAnnotations(proxy: any): void {
    for (const ref of this.editor.annotationRefs) proxy.annotationStorage?.setValue(ref, { noView: true });
  }

  isErasedOnCanvas(el: EditElement): boolean {
    return !!this.editor.cleanTexts().get(el.pageIndex)?.has(el.id);
  }

  setCleanTexts(pageIndex: number, ids?: ReadonlySet<string>): void {
    if (!ids?.size && !this.editor.cleanTexts().has(pageIndex)) return;
    const next = new Map(this.editor.cleanTexts());
    if (ids?.size) next.set(pageIndex, ids);
    else next.delete(pageIndex);
    this.editor.cleanTexts.set(next);
  }

  /** Page text whose original must not show: edited blocks and the selected one. */
  erasedTexts(elements = this.editor.elements()): TextEditElement[] {
    const selected = this.editor.selectedElementId();
    return elements.filter(
      (e): e is TextEditElement =>
        e.type === 'text' && !!(e as TextEditElement).isPageTextLine && (!!(e as TextEditElement).isEdited || e.id === selected)
    );
  }

  erasedKey(texts: TextEditElement[]): string {
    return texts.map(t => `${t.pageIndex}:${t.id}`).sort().join();
  }

  openCleanPage(pageIndex: number, texts: TextEditElement[]): Promise<CleanPage | null> {
    const bytes = this.editor.currentPdfBytes();
    if (!bytes || !texts.length) return Promise.resolve(null);
    return this.editor.cleanPages.get(bytes, pageIndex, texts, this.editor.annotationRefs, data =>
      (pdfjsLib as any).getDocument({ data, verbosity: 0, isEvalSupported: false }).promise
    );
  }

  /**
   * Invalidates every page and re-renders the ones near the viewport. Pages further away are
   * rendered lazily when they scroll into view (see onPageVisibilityChange).
   */
  async renderAllPages(): Promise<void> {
    this.editor.renderGeneration++;
    await this.renderVisiblePages();
  }

  onPageVisibilityChange(change: VisibilityChange): void {
    if (change.entered.length) {
      void this.renderVisiblePages();
      if (this.editor.editorMode() === 'edit') void this.editor.textLayer.extractTextLazily(change.entered);
    }
    for (const i of change.released) {
      // Keep the current page alive even if the observer reports it (e.g. extreme zoom).
      if (i === this.editor.currentPageIndex()) continue;
      const canvas = document.getElementById(`pdf-canvas-${i}`) as HTMLCanvasElement | null;
      if (canvas) this.editor.pdfRendering.releaseCanvas(canvas);
      this.editor.renderedKeys.delete(i);
      this.setCleanTexts(i);
    }
  }

  /** Renders near-viewport pages (nearest first) whose pixels are out of date. */
  async renderVisiblePages(): Promise<void> {
    if (!this.editor.cachedPdfDoc) {
      const bytes = this.editor.currentPdfBytes();
      if (bytes) {
        this.editor.cachedPdfDoc = await (pdfjsLib as any).getDocument({
          data: bytes.slice(0),
          verbosity: 0,
          isEvalSupported: false
        }).promise;
        this.hideImportedAnnotations(this.editor.cachedPdfDoc);
      }
    }
    if (!this.editor.cachedPdfDoc) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const viewport = this.editor.canvasViewportRef?.nativeElement;
    this.editor.visibility.attach(viewport);
    this.editor.visibility.observePages(viewport);
    // On first load, wait for the browser's initial visibility report instead of rendering all.
    await this.editor.visibility.whenReady();

    const generation = this.editor.renderGeneration;
    const order = this.editor.visibility.pagesToRender(this.editor.pages().length, this.editor.currentPageIndex());

    for (const i of order) {
      // A newer invalidation started its own pass; let that one do the work.
      if (generation !== this.editor.renderGeneration) return;
      // Skip pages that scrolled away while earlier pages in this pass were rendering.
      if (!this.editor.visibility.isStillNear(i, this.editor.currentPageIndex())) continue;
      const pageInfo = this.editor.pages()[i];
      if (!pageInfo) continue;
      const erased = this.erasedTexts().filter(t => t.pageIndex === i);
      const erasedKey = this.erasedKey(erased);
      const key = `${generation}|${this.editor.zoom()}|${dpr}|${this.editor.hiddenImagesKey()}|${erasedKey}`;
      if (this.editor.renderedKeys.get(i) === key) continue;
      const canvas = document.getElementById(`pdf-canvas-${i}`) as HTMLCanvasElement | null;
      if (!canvas) continue;

      try {
        const render = (clean?: any) => this.editor.pdfRendering.renderPageToCanvas(
          this.editor.cachedPdfDoc, pageInfo, canvas, dpr, this.editor.zoom(), this.editor.hiddenImages(), clean
        );
        const cover = (ctx: CanvasRenderingContext2D, texts: TextEditElement[]) => {
          for (const textEl of texts) this.whiteoutOriginalTextOnCanvas(textEl, ctx, pageInfo, dpr);
        };

        // Colours are sampled from the original pixels, so paint those once for new blocks.
        if (erased.some(t => !t.backgroundColor)) {
          this.setCleanTexts(i);
          const original = await render();
          if (!original) continue;
          cover(original, erased);
        }

        const clean = await this.openCleanPage(i, erased);
        // The selection or an edit moved on meanwhile; the pass it started takes over.
        if (generation !== this.editor.renderGeneration) return;
        if (this.erasedKey(this.erasedTexts().filter(t => t.pageIndex === i)) !== erasedKey) continue;

        const ctx = await render(clean?.doc);
        if (ctx) {
          this.setCleanTexts(i);
          cover(ctx, erased.filter(t => !clean?.removed.has(t.id)));
          this.setCleanTexts(i, clean?.removed);
          this.editor.renderedKeys.set(i, key);
        }
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.warn(`PDF render page ${i + 1} warning:`, err);
        }
      }
    }
  }

  async renderCurrentPageToCanvas(): Promise<void> {
    await this.renderAllPages();
  }

  /**
   * Directly paints a solid white rectangle onto the PDF canvas over the original text bounding box.
   * Uses precise per-line bounds so that nearby table lines, horizontal rules, and borders remain intact.
   */
  whiteoutOriginalTextOnCanvas(
    textEl: TextEditElement,
    existingCtx?: CanvasRenderingContext2D,
    pageInfoParam?: PageDimensions,
    dprParam?: number
  ): void {
    const pageIndex = textEl.pageIndex;
    if (this.isErasedOnCanvas(textEl)) return;
    const pageInfo = pageInfoParam || this.editor.pages()[pageIndex];
    if (!pageInfo) return;

    const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
      || this.editor.pageCanvasRef?.nativeElement;
    if (!canvas) return;

    const ctx = existingCtx || canvas.getContext('2d');
    if (!ctx) return;

    const dpr = dprParam !== undefined
      ? dprParam
      : (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

    if (!textEl.backgroundColor) {
      const overlappingHighlight = this.editor.elements().find(el =>
        el.type === 'highlight' &&
        el.pageIndex === pageIndex &&
        !(
          textEl.xPt + textEl.widthPt < el.xPt ||
          textEl.xPt > el.xPt + el.widthPt ||
          textEl.yPt + textEl.heightPt < el.yPt ||
          textEl.yPt > el.yPt + el.heightPt
        )
      ) as HighlightEditElement | undefined;

      if (overlappingHighlight) {
        textEl.backgroundColor = overlappingHighlight.color || '#fef08a';
      } else {
        try {
          const sr = this.editor.transform.pdfRectToScreenRect(
            { xPt: textEl.xPt, yPt: textEl.yPt, widthPt: textEl.widthPt, heightPt: textEl.heightPt },
            pageInfo,
            this.editor.zoom()
          );
          const sampleX = Math.max(0, Math.min(canvas.width - 1, Math.round(sr.x * dpr)));
          const sampleY = Math.max(0, Math.min(canvas.height - 1, Math.round(Math.max(0, sr.y - 1) * dpr)));
          const px = ctx.getImageData(sampleX, sampleY, 1, 1).data;
          if (px && px[3] > 200) {
            const hex = `#${[px[0], px[1], px[2]].map(v => v.toString(16).padStart(2, '0')).join('')}`;
            textEl.backgroundColor = hex;
            const lum = (0.299 * px[0] + 0.587 * px[1] + 0.114 * px[2]) / 255;
            if (lum < 0.45 && (!textEl.color || textEl.color.startsWith('var('))) {
              textEl.color = '#ffffff';
            }
          }
        } catch {
          // Ignore canvas readback failures in non-browser/tainted contexts
        }
      }
    }

    this.editor.pdfRendering.whiteoutOriginalText(textEl, ctx, pageInfo, dpr, this.editor.zoom());
  }
}
