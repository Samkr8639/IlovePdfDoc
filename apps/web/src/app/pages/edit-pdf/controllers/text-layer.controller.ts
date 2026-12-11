import { EditPdfOcrMode, EditPdfOcrResult } from '@paperflow/contracts';
import { PageDimensions, EditElement, TextEditElement, LowConfidenceWord } from '../models/document-model';
import { Command } from '../services/command-history';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Above this many pages, edit mode extracts text only for pages near the viewport. */
const LAZY_EDIT_PAGE_THRESHOLD = 6;

/** The page's existing text: extraction, edit mode and OCR. */
export class TextLayerController {
  constructor(private readonly editor: EditPdfComponent) {}

  setEditorMode(mode: 'annotate' | 'edit'): void {
    // Ignore rapid repeated clicks during text extraction
    if (this.editor.isExtractingPageText()) return;
    // No-op if already in the requested mode
    if (this.editor.editorMode() === mode) return;

    if (this.editor.modeSwitchTimer) {
      clearTimeout(this.editor.modeSwitchTimer);
      this.editor.modeSwitchTimer = null;
    }

    if (mode === 'annotate') {
      // Clear selection so no element stays highlighted
      this.editor.selectedElementId.set(null);
      this.editor.editorMode.set('annotate');
    } else {
      // Switching to Edit Text across entire document
      this.editor.editorMode.set('edit');
      const unextractedPages = this.editor.pages().filter(page =>
        !this.editor.elements().some(e => e.pageIndex === page.pageIndex && (e as TextEditElement).isPageTextLine)
      );
      if (unextractedPages.length === 0) {
        this.editor.activeTool.set('select');
        this.editor.selectedElementId.set(null);
        return;
      }
      const loadSeq = this.editor.pdfLoadSeq;
      // Small delay so the slider thumb animation (220ms) completes before
      // the spinner appears — prevents a jarring visual overlap
      this.editor.modeSwitchTimer = setTimeout(() => {
        this.editor.modeSwitchTimer = null;
        if (loadSeq === this.editor.pdfLoadSeq && this.editor.editorMode() === 'edit' && this.editor.viewMode() === 'editor') {
          void this.makePageTextEditable(undefined, true);
        }
      }, 80);
    }
  }

  /** Extracts editable text blocks for one page with background, colour and original font. */
  async extractPageElements(page: PageDimensions): Promise<TextEditElement[]> {
    const pageElements = await this.editor.textExtraction.extractTextForSinglePage(this.editor.cachedPdfDoc, page);
    const canvas = document.getElementById(`pdf-canvas-${page.pageIndex}`) as HTMLCanvasElement | null;
    const ctx = canvas?.getContext('2d');
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    if (ctx && canvas && canvas.width > 0 && canvas.height > 0) {
      for (const el of pageElements) {
        const firstLine = el.originalLines?.[0] || {
          xPt: el.xPt,
          yPt: el.yPt,
          widthPt: el.widthPt,
          heightPt: el.heightPt
        };
        const rect = this.editor.transform.pdfRectToScreenRect(firstLine, page, this.editor.zoom());
        const cx = Math.floor(rect.x * dpr);
        const cy = Math.floor(rect.y * dpr);
        const cw = Math.ceil(rect.width * dpr);
        const ch = Math.ceil(rect.height * dpr);
        const bg = this.editor.pdfRendering.detectBackgroundColor(ctx, cx, cy, cw, ch);
        el.backgroundColor = bg;
        const ink = this.editor.pdfRendering.detectTextColor(ctx, cx, cy, cw, ch, bg);
        if (ink) {
          el.color = ink;
        }
      }
    }
    // Exact original font + colour from the content stream (overrides the canvas estimate).
    await this.editor.sourceStyles.applySourceStyles(
      this.editor.currentPdfBytes(),
      page.sourcePageIndex ?? page.pageIndex,
      pageElements
    );
    // Images go first so that text lines on top of them stay clickable.
    return [...(await this.editor.images.extractPageImages(page)), ...pageElements] as TextEditElement[];
  }

  hasExtractedText(pageIndex: number): boolean {
    return this.editor.elements().some(e => e.pageIndex === pageIndex && (e as TextEditElement).isPageTextLine);
  }

  /**
   * In edit mode on large documents, text is extracted only for pages the user scrolls to.
   * These are not user edits, so they are added without an undo entry.
   */
  async extractTextLazily(pageIndexes: number[]): Promise<void> {
    if (this.editor.editorMode() !== 'edit' || !this.editor.cachedPdfDoc) return;
    const loadSeq = this.editor.pdfLoadSeq;
    for (const idx of pageIndexes) {
      const page = this.editor.pages()[idx];
      if (!page || this.editor.lazyExtracting.has(idx) || this.hasExtractedText(idx)) continue;
      // Skip pages flung past while earlier ones were extracting; they re-queue when revisited.
      if (!this.editor.visibility.isStillNear(idx, this.editor.currentPageIndex())) continue;
      this.editor.lazyExtracting.add(idx);
      try {
        const els = await this.extractPageElements(page);
        if (loadSeq !== this.editor.pdfLoadSeq || this.editor.editorMode() !== 'edit') return;
        if (els.length && !this.hasExtractedText(idx)) {
          this.editor.elements.update(list => [...list, ...els]);
        }
      } catch (err) {
        console.warn(`Could not extract text for page ${idx + 1}:`, err);
      } finally {
        this.editor.lazyExtracting.delete(idx);
      }
    }
  }

  async makePageTextEditable(targetPageIndex?: number, requireEditMode = false): Promise<void> {
    if (!this.editor.cachedPdfDoc) return;
    const loadSeq = this.editor.pdfLoadSeq;

    // Large documents: extract the pages around the reader now, the rest as they scroll into view.
    const lazy =
      targetPageIndex === undefined &&
      this.editor.pages().length > LAZY_EDIT_PAGE_THRESHOLD &&
      this.editor.visibility.supported;
    const pagesToProcess = targetPageIndex !== undefined
      ? this.editor.pages().filter(p => p.pageIndex === targetPageIndex)
      : lazy
        ? this.editor.visibility
            .pagesToRender(this.editor.pages().length, this.editor.currentPageIndex())
            .slice(0, 3)
            .map(i => this.editor.pages()[i])
            .filter((p): p is PageDimensions => !!p)
        : this.editor.pages();

    if (pagesToProcess.length === 0) return;

    // Filter to pages that do not yet have extracted text lines
    const unextractedPages = pagesToProcess.filter(page =>
      !this.editor.elements().some(e => e.pageIndex === page.pageIndex && (e as TextEditElement).isPageTextLine)
    );

    if (unextractedPages.length === 0) {
      this.editor.editorMode.set('edit');
      this.editor.activeTool.set('select');
      const targetPage = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
      const existing = this.editor.elements().find(
        e => (e as TextEditElement).isPageTextLine && e.pageIndex === targetPage
      ) || this.editor.elements().find(e => (e as TextEditElement).isPageTextLine);
      if (existing) {
        this.editor.selectedElementId.set(existing.id);
      }
      return;
    }

    this.editor.isExtractingPageText.set(true);
    try {
      const allGeneratedElements: EditElement[] = [];

      for (const page of unextractedPages) {
        if (loadSeq !== this.editor.pdfLoadSeq || (requireEditMode && this.editor.editorMode() !== 'edit')) {
          return;
        }
        try {
          allGeneratedElements.push(...(await this.extractPageElements(page)));
        } catch (pageErr) {
          console.warn(`Could not extract text for page ${page.pageIndex + 1}:`, pageErr);
        }
      }

      if (loadSeq !== this.editor.pdfLoadSeq || (requireEditMode && this.editor.editorMode() !== 'edit')) {
        return;
      }

      if (!allGeneratedElements.some(e => e.type === 'text')) {
        if (allGeneratedElements.length) this.editor.elements.update(list => [...list, ...allGeneratedElements]);
        if (lazy) {
          // Nearby pages may be scans while later pages have text: stay in edit mode and keep
          // extracting as the user scrolls instead of jumping straight to OCR.
          this.editor.activeTool.set('select');
          void this.extractTextLazily(this.editor.visibility.pagesToRender(this.editor.pages().length, this.editor.currentPageIndex()));
          return;
        }
        const anyExisting = this.editor.elements().some(e => (e as TextEditElement).isPageTextLine);
        if (!anyExisting) {
          this.editor.editorMode.set('annotate');
          this.editor.errorMessage.set(
            'No digital text found on this page (it appears to be a scanned image). You can recognize text using OCR.'
          );
          void this.startOcrRecognition();
        }
        return;
      }

      const cmd: Command = {
        description: targetPageIndex !== undefined
          ? `Make Page ${targetPageIndex + 1} Text Editable`
          : lazy ? 'Make Text Editable' : 'Make All Pages Text Editable',
        execute: () => {
          this.editor.elements.update(list => [...list, ...allGeneratedElements]);
          this.editor.editorMode.set('edit');
          this.editor.activeTool.set('select');
          this.editor.selectedElementId.set(null);
        },
        undo: () => {
          const idsToRemove = new Set(allGeneratedElements.map(e => e.id));
          this.editor.elements.update(list => list.filter(e => !idsToRemove.has(e.id)));
          this.editor.editorMode.set('annotate');
        }
      };

      this.editor.history.execute(cmd);
      if (lazy) {
        void this.extractTextLazily(this.editor.visibility.pagesToRender(this.editor.pages().length, this.editor.currentPageIndex()));
      }
    } catch (err) {
      if (loadSeq === this.editor.pdfLoadSeq) {
        console.error('Failed to extract text from pages:', err);
        this.editor.editorMode.set('annotate');
        this.editor.errorMessage.set('Could not extract text from document.');
      }
    } finally {
      this.editor.isExtractingPageText.set(false);
    }
  }

  validateOcrPageRange(): boolean {
    const res = this.editor.ocrWorkflow.validatePageRange(
      this.editor.ocrPageRange(),
      this.editor.ocrCustomRange(),
      this.editor.pages().length
    );
    this.editor.ocrRangeError.set(res.error);
    return res.valid;
  }

  getSelectedPageIndicesForOcr(): number[] {
    return this.editor.ocrWorkflow.parsePageIndices(
      this.editor.ocrPageRange(),
      this.editor.ocrCustomRange(),
      this.editor.pages().length,
      this.editor.currentPageIndex()
    );
  }

  toggleOcrLanguage(code: string): void {
    const current = this.editor.ocrSelectedLanguages();
    if (current.includes(code)) {
      if (current.length > 1) {
        this.editor.ocrSelectedLanguages.set(current.filter(c => c !== code));
      }
    } else {
      if (current.length < 3) {
        this.editor.ocrSelectedLanguages.set([...current, code]);
      }
    }
  }

  async startOcrRecognition(): Promise<void> {
    if (this.editor.isOcrRunning() || !this.validateOcrPageRange()) return;

    const loadSeq = this.editor.pdfLoadSeq;
    const ocrSeq = ++this.editor.ocrRunSeq;
    const pageIndices = this.getSelectedPageIndicesForOcr();
    const pageCount = pageIndices.length;
    const bytes = this.editor.currentPdfBytes();
    if (!bytes || pageCount === 0) return;

    // 1. Mandatory Consent Dialog Check
    const consentGranted = await this.editor.uploadConsent.ask({
      actionId: 'edit-pdf-ocr',
      pageCountDescription: `${pageCount} page${pageCount > 1 ? 's' : ''} of this PDF`,
      purposeDescription:
        'Optical Character Recognition (OCR) to detect layout, extract text, and make document content editable.',
      retentionDescription:
        'Uploaded pages are processed in memory and permanently deleted after 10 minutes.'
    });

    if (!consentGranted || ocrSeq !== this.editor.ocrRunSeq || loadSeq !== this.editor.pdfLoadSeq || this.editor.viewMode() !== 'editor') {
      return;
    }

    // 2. Build subset PDF (only selected pages leave browser!)
    this.editor.isOcrRunning.set(true);
    this.editor.ocrProgress.set(5);
    this.editor.ocrStatusText.set('Extracting selected pages...');
    this.editor.errorMessage.set(null);

    try {
      const subsetBytes = await this.editor.ocrService.buildPageSubsetPdf(bytes, pageIndices);
      if (ocrSeq !== this.editor.ocrRunSeq || loadSeq !== this.editor.pdfLoadSeq || this.editor.viewMode() !== 'editor') {
        return;
      }

      // 3. Send to API and poll
      const result = await this.editor.ocrService.executeOcr(
        subsetBytes,
        {
          languages: this.editor.ocrSelectedLanguages(),
          pages: this.editor.ocrPageRange() === 'all' ? 'all' : pageIndices.map(i => i + 1).join(','),
          deskew: this.editor.ocrDeskew(),
          mode: this.editor.ocrMode()
        },
        update => {
          if (ocrSeq === this.editor.ocrRunSeq && loadSeq === this.editor.pdfLoadSeq) {
            this.editor.ocrProgress.set(update.progress);
            this.editor.ocrStatusText.set(update.statusText);
          }
        }
      );

      if (ocrSeq !== this.editor.ocrRunSeq || loadSeq !== this.editor.pdfLoadSeq || this.editor.viewMode() !== 'editor') {
        return;
      }

      // 4. Apply OCR results to editor as ONE undoable command
      this.applyOcrResultToEditor(result, pageIndices, this.editor.ocrMode());
    } catch (err: unknown) {
      if (ocrSeq !== this.editor.ocrRunSeq || loadSeq !== this.editor.pdfLoadSeq) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'OCR recognition encountered an error.';
      if (/cancelled|superseded/i.test(msg)) {
        return;
      }
      this.editor.errorMessage.set(msg);
    } finally {
      if (ocrSeq === this.editor.ocrRunSeq) {
        this.editor.isOcrRunning.set(false);
      }
    }
  }

  cancelOcr(): void {
    this.editor.ocrRunSeq++;
    void this.editor.ocrService.cancel();
    this.editor.isOcrRunning.set(false);
    this.editor.ocrStatusText.set('OCR cancelled.');
  }

  applyOcrResultToEditor(
    result: EditPdfOcrResult,
    targetPageIndices: number[],
    mode: EditPdfOcrMode
  ): void {
    const { elements: generatedElements, lowConfidenceWords: lowConfWords, totalLines } =
      this.editor.ocrWorkflow.convertOcrResultToElements(result, targetPageIndices, mode);

    this.editor.lowConfidenceReviewWords.set(lowConfWords);

    const cmd: Command = {
      description: `Recognize Text (${mode === 'searchable' ? 'Searchable' : 'Editable'})`,
      execute: () => {
        this.editor.elements.update(list => [...list, ...generatedElements]);
        if (mode === 'editable') {
          this.editor.editorMode.set('edit');
        }
      },
      undo: () => {
        const idsToRemove = new Set(generatedElements.map(e => e.id));
        this.editor.elements.update(list => list.filter(e => !idsToRemove.has(e.id)));
      }
    };

    this.editor.history.execute(cmd);

    this.editor.ocrSummaryToast.set({
      pagesCount: targetPageIndices.length,
      linesCount: totalLines,
      avgConfidence: result.averageConfidence,
      language: result.language,
      warnings: result.warnings || []
    });
  }

  jumpToLowConfidenceWord(word: LowConfidenceWord): void {
    this.editor.viewport.setPageIndex(word.pageIndex);
  }

  dismissToast(): void {
    this.editor.ocrSummaryToast.set(null);
  }
}
