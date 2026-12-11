import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { UploadRejectionEvent, validateUploadBatch } from '../../../core/utils/upload-limits';
import { EditElement, PageDimensions, TextEditElement } from '../models/document-model';
import { readFormFields } from '../services/pdf-form-fields';
import { isImportedElement, isImportedUnchanged, readAnnotations } from '../services/pdf-annotations';
import { isUntouchedPageImage } from '../services/pdf-page-images';
import { PdfPasswordRequiredError, PdfUnsupportedEncryptionError, decryptPdf, isPdfEncrypted } from '../../../core/utils/pdf-decrypt';
import { EditSession, EditSessionStoreService } from '../services/edit-session-store.service';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Opening, unlocking, replacing and downloading the document. */
export class FileController {
  constructor(private readonly editor: EditPdfComponent) {}

  onUploadRejected(event: UploadRejectionEvent): void {
    this.editor.errorMessage.set(event.message);
  }

  async onFilesSelected(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    this.editor.errorMessage.set(null);

    if (files.length > this.editor.uploadLimits.maxFiles) {
      this.editor.errorMessage.set(`Only ${this.editor.uploadLimits.maxFiles} PDF file can be opened at a time.`);
      return;
    }

    const file = files[0];
    const batchCheck = validateUploadBatch([file], {
      limits: this.editor.uploadLimits,
      replaceExisting: true
    });
    if (!batchCheck.valid) {
      this.editor.errorMessage.set(batchCheck.error);
      return;
    }

    const validation = await this.editor.browserPdf.validatePdf(file, {
      maxFileSizeBytes: this.editor.uploadLimits.maxFileSizeBytes
    });
    if (!validation.isValid) {
      this.editor.errorMessage.set(validation.error || 'The selected file is not a valid PDF.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const pdfBytes = new Uint8Array(buffer);
      await this.openPdfBytes(pdfBytes, file.name);
    } catch {
      this.editor.errorMessage.set('Could not load the PDF document. Please verify the file is not corrupted.');
    }
  }

  /** Opens a PDF, transparently decrypting protected files (asking for a password if needed). */
  async openPdfBytes(pdfBytes: Uint8Array, fileName: string): Promise<void> {
    this.editor.protectedFileNotice.set(null);
    if (!(await isPdfEncrypted(pdfBytes))) {
      await this.loadPdfBytes(pdfBytes, fileName);
      return;
    }
    try {
      // Files restricted only by an owner password ("no editing") open with an empty password.
      const plain = await decryptPdf(pdfBytes, '');
      await this.loadPdfBytes(plain, fileName);
      this.editor.protectedFileNotice.set(
        'This PDF had editing restrictions. They were removed so you can edit it; the downloaded copy will not be restricted.'
      );
    } catch (err) {
      if (err instanceof PdfPasswordRequiredError) {
        this.editor.pendingProtectedFile = { bytes: pdfBytes, fileName };
        this.editor.passwordPrompt.set({ fileName, error: null, busy: false });
        return;
      }
      if (err instanceof PdfUnsupportedEncryptionError) {
        this.editor.errorMessage.set(err.message);
        return;
      }
      throw err;
    }
  }

  async submitPdfPassword(password: string): Promise<void> {
    const pending = this.editor.pendingProtectedFile;
    const prompt = this.editor.passwordPrompt();
    if (!pending || !prompt) return;
    this.editor.passwordPrompt.set({ ...prompt, busy: true, error: null });
    try {
      const plain = await decryptPdf(pending.bytes, password);
      this.editor.passwordPrompt.set(null);
      this.editor.pendingProtectedFile = null;
      await this.loadPdfBytes(plain, pending.fileName);
      this.editor.protectedFileNotice.set(
        'Unlocked in your browser. The downloaded copy will not be password-protected — use Protect PDF if you need to lock it again.'
      );
    } catch (err) {
      const message =
        err instanceof PdfPasswordRequiredError
          ? 'That password is not correct. Please try again.'
          : err instanceof Error
            ? err.message
            : 'Could not unlock this PDF.';
      this.editor.passwordPrompt.set({ ...prompt, busy: false, error: message });
    }
  }

  cancelPdfPassword(): void {
    this.editor.passwordPrompt.set(null);
    this.editor.pendingProtectedFile = null;
  }

  /** True once the user has changed something; what was read from the file doesn't count. */
  hasUserEdits(elements = this.editor.elements()): boolean {
    const kept = new Set(elements.filter(isImportedElement).map(e => e.annot!.ref));
    return kept.size < this.editor.annotationRefs.size || this.editor.images.deletedImages(elements).length > 0 || elements.some(e =>
      e.type === 'form-field'
        ? !e.existing || e.value !== e.originalValue
        : e.type === 'text' && (e as TextEditElement).isPageTextLine
          ? !!(e as TextEditElement).isEdited
          : !isImportedUnchanged(e) && !isUntouchedPageImage(e)
    );
  }

  async loadPdfBytes(pdfBytes: Uint8Array, fileName: string, session?: EditSession): Promise<void> {
    const loadSeq = ++this.editor.pdfLoadSeq;
    this.editor.clearEditorTimers();

    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    if (loadSeq !== this.editor.pdfLoadSeq) return;

    const count = doc.getPageCount();
    const pageList: PageDimensions[] = [];

    for (let i = 0; i < count; i++) {
      const p = doc.getPage(i);
      const { width, height } = p.getSize();
      pageList.push({
        pageIndex: i,
        sourcePageIndex: i,
        widthPt: Math.round(width),
        heightPt: Math.round(height),
        rotation: p.getRotation().angle || 0
      });
    }

    if (this.editor.cachedPdfDoc && typeof this.editor.cachedPdfDoc.destroy === 'function') {
      void Promise.resolve(this.editor.cachedPdfDoc.destroy()).catch(() => undefined);
      this.editor.cachedPdfDoc = null;
    }

    this.editor.currentFileHash = await EditSessionStoreService.hash(pdfBytes);
    if (loadSeq !== this.editor.pdfLoadSeq) return;
    this.editor.originalPagesKey = this.editor.pagesKey(pageList);
    this.editor.resumeOffer.set(null);
    this.editor.restoreOffer.set(null);
    this.editor.lastAutosaveAt.set(null);
    void this.editor.sessionStore.latest().then(s => {
      if (s && s.fileHash === this.editor.currentFileHash && loadSeq === this.editor.pdfLoadSeq && s.elements.length > 0) {
        this.editor.restoreOffer.set({ savedAt: s.savedAt, edits: s.elements.length });
      }
    });

    this.editor.currentPdfBytes.set(pdfBytes);
    this.editor.currentFileName.set(fileName);
    this.editor.pages.set(pageList);
    this.editor.currentPageIndex.set(0);
    const firstPg = pageList[0];
    if (firstPg) {
      this.editor.zoom.set(
        this.editor.viewportNav.computeFitWidthZoom(this.editor.transform.getPageDisplaySize(firstPg, 1.0).width)
      );
    }
    const annotations = readAnnotations(doc);
    // A saved session's bytes can hold copies (duplicated or imported pages) that stay as they are.
    this.editor.annotationRefs = new Set(session ? session.annotationRefs ?? [] : annotations.map(e => e.annot!.ref));
    this.editor.removedImages = new Map((session?.removedImages ?? []).map(s => [s.id, s]));
    this.editor.elements.set([...readFormFields(doc), ...annotations]);
    this.editor.history.clear();
    this.editor.pageThumbnails.set(new Map());
    this.editor.renderedKeys.clear();
    this.editor.cleanTexts.set(new Map());
    this.editor.visibility.reset();
    this.editor.areaSelectionService.clearSelection();
    this.editor.ocrSummaryToast.set(null);
    this.editor.lowConfidenceReviewWords.set([]);
    this.editor.editorMode.set('annotate');
    this.editor.viewMode.set('editor');
    this.editor.layoutService.hideFooter();

    try {
      const proxy = await (pdfjsLib as any).getDocument({
        data: pdfBytes.slice(0),
        verbosity: 0,
        isEvalSupported: false
      }).promise;
      if (loadSeq !== this.editor.pdfLoadSeq) {
        if (proxy && typeof proxy.destroy === 'function') {
          void Promise.resolve(proxy.destroy()).catch(() => undefined);
        }
        return;
      }
      this.editor.painting.hideImportedAnnotations(proxy);
      this.editor.cachedPdfDoc = proxy;
      void this.generateThumbnails(loadSeq);
    } catch (err) {
      console.warn('PDF.js initial load warning:', err);
    }

    if (loadSeq !== this.editor.pdfLoadSeq) return;

    this.editor.initialRenderTimer = setTimeout(() => {
      this.editor.initialRenderTimer = null;
      if (loadSeq === this.editor.pdfLoadSeq && this.editor.viewMode() === 'editor') {
        this.editor.painting.renderCurrentPageToCanvas();
      }
    }, 50);

    // Auto-launch guided tour for first-time editor visitors
    if (!this.editor.guidedTourService.isTourCompleted('edit-pdf')) {
      this.editor.guidedTourTimer = setTimeout(() => {
        this.editor.guidedTourTimer = null;
        if (loadSeq === this.editor.pdfLoadSeq && this.editor.viewMode() === 'editor' && !this.editor.guidedTourService.isActive()) {
          this.editor.startGuidedTour(false);
        }
      }, 700);
    }
  }

  /**
   * Builds thumbnails progressively in the background (yielding between pages) and publishes
   * them in batches, so large documents stay responsive and thumbnails appear as they're ready.
   */
  async generateThumbnails(loadSeq = this.editor.pdfLoadSeq): Promise<void> {
    if (!this.editor.cachedPdfDoc) return;
    const run = ++this.editor.thumbnailRun;
    const stale = () => loadSeq !== this.editor.pdfLoadSeq || run !== this.editor.thumbnailRun;
    const thumbs = await this.editor.pdfRendering.generateThumbnails(this.editor.cachedPdfDoc, {
      shouldAbort: stale,
      onBatch: (partial) => {
        if (!stale()) this.editor.pageThumbnails.set(partial);
      }
    });
    if (!stale()) {
      this.editor.pageThumbnails.set(thumbs);
    }
  }

  changeFile(): void {
    if (this.editor.isExporting()) return;
    if (this.editor.guidedTourService.isActive()) {
      this.editor.guidedTourService.skipTour();
    }
    if (this.editor.viewMode() === 'editor' && this.editor.hasUnsavedEdits()) {
      const ok = window.confirm('You have unsaved edits in your document. Are you sure you want to change file?');
      if (!ok) return;
    }
    this.editor.pdfLoadSeq++;
    this.editor.ocrRunSeq++;
    this.editor.clearEditorTimers();
    this.editor.pointer.cancelInFlightCanvasGestures();
    void this.editor.ocrService.cancel();
    this.editor.pdfRendering.cancelAll();
    if (this.editor.cachedPdfDoc && typeof this.editor.cachedPdfDoc.destroy === 'function') {
      void Promise.resolve(this.editor.cachedPdfDoc.destroy()).catch(() => undefined);
    }
    this.editor.cachedPdfDoc = null;

    this.editor.elements.set([]);
    this.editor.history.clear();
    this.editor.selectedElementId.set(null);
    this.editor.areaSelectionService.clearSelection();
    this.editor.pageThumbnails.set(new Map());
    this.editor.ocrSummaryToast.set(null);
    this.editor.lowConfidenceReviewWords.set([]);
    this.editor.isOcrRunning.set(false);
    this.editor.isExtractingPageText.set(false);
    this.editor.errorMessage.set(null);
    this.editor.draftPolygonPoints.set([]);
    this.editor.draftPolygonPageIndex.set(null);
    this.editor.draftPolygonCursor.set(null);
    this.editor.showTextLinkInput.set(false);
    this.editor.isTextLinked.set(false);
    this.editor.isDrawingActive.set(false);
    this.editor.activeDrawingPath.set('');
    this.editor.liveHighlightRect.set(null);
    this.editor.editorMode.set('annotate');
    this.editor.activeTool.set('select');
    this.editor.currentPdfBytes.set(null);
    this.editor.cleanPages.clear();
    this.editor.cleanTexts.set(new Map());
    this.editor.currentFileName.set('document.pdf');
    this.editor.pages.set([]);
    this.editor.viewMode.set('upload');
    this.editor.layoutService.showFooter();
  }

  // Floating Upload Dock Handlers
  openGoogleDrive(event?: Event): void {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    window.open('https://drive.google.com/', '_blank', 'noopener,noreferrer');
  }

  openDropbox(event?: Event): void {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    window.open('https://www.dropbox.com/home', '_blank', 'noopener,noreferrer');
  }

  async onAddMoreFiles(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files);
      await this.onFilesSelected(files);
      input.value = '';
    }
  }

  async saveAndDownload(): Promise<void> {
    if (this.editor.isExporting()) return;
    const bytes = this.editor.currentPdfBytes();
    if (!bytes) return;

    this.editor.isExporting.set(true);
    this.editor.errorMessage.set(null);

    try {
      this.editor.exportProgress.set(0);
      const exportedBlob = await this.editor.exportService.exportPdf(bytes, this.editor.pages(), this.editor.elements(), {
        annotationRefs: this.editor.annotationRefs,
        removedImages: this.editor.images.deletedImages(),
        onProgress: (done, total) => this.editor.exportProgress.set(Math.round((done / Math.max(1, total)) * 100))
      });

      const baseName = this.editor.currentFileName().replace(/\.pdf$/i, '');
      const filename = `${baseName}_edited.pdf`;
      const pages = this.editor.pages();
      const elements = this.editor.elements();
      const outcome = await this.editor.fileDownload.saveFile(exportedBlob, filename, 'application/pdf');
      if (outcome !== 'cancelled') await this.finishDownload(exportedBlob, filename, pages, elements);
    } catch (err) {
      console.error('Failed to export edited PDF document:', err);
      this.editor.errorMessage.set('Failed to export edited PDF document.');
    } finally {
      this.editor.isExporting.set(false);
    }
  }

  /** Forgets the autosaved copy and shows the result view. */
  private async finishDownload(blob: Blob, filename: string, pages: PageDimensions[], elements: EditElement[]): Promise<void> {
    this.editor.downloadedState.set({ elements, pages });
    // An undecided restore offer holds earlier work that is not part of this download.
    if (!this.editor.restoreOffer()) {
      await this.editor.sessionStore.clear();
      this.editor.lastAutosaveAt.set(null);
    }
    if (this.editor.guidedTourService.isActive()) this.editor.guidedTourService.skipTour();
    this.editor.selectedElementId.set(null);
    this.editor.exportResult.set({
      blob,
      url: URL.createObjectURL(blob),
      filename,
      pageCount: pages.length,
      sizeBytes: blob.size,
      formattedSize: this.editor.browserPdf.formatBytes(blob.size)
    });
    this.editor.layoutService.showFooter();
  }
}
