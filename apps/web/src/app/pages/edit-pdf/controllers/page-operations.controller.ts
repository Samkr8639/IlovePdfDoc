import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PageDimensions, EditElement } from '../models/document-model';
import { buildHeaderFooter } from '../utils/header-footer';
import { Command } from '../services/command-history';
import { decryptPdf, isPdfEncrypted } from '../../../core/utils/pdf-decrypt';
import { PagePlanItem, PageStructureService } from '../services/page-structure.service';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Inserting, moving, rotating and deleting pages. */
export class PageOperationsController {
  constructor(private readonly editor: EditPdfComponent) {}

  /** Replaces the working document (bytes, layout, edits) and re-renders, without resetting the editor. */
  async swapDocument(bytes: Uint8Array, pages: PageDimensions[], elements: EditElement[]): Promise<void> {
    const loadSeq = this.editor.pdfLoadSeq;
    const proxy = await (pdfjsLib as any).getDocument({ data: bytes.slice(0), verbosity: 0, isEvalSupported: false }).promise;
    if (loadSeq !== this.editor.pdfLoadSeq) return;
    const old = this.editor.cachedPdfDoc;
    this.editor.painting.hideImportedAnnotations(proxy);
    this.editor.cachedPdfDoc = proxy;
    if (old && typeof old.destroy === 'function') void Promise.resolve(old.destroy()).catch(() => undefined);
    this.editor.currentPdfBytes.set(bytes);
    this.editor.originalPagesKey = this.editor.pagesKey(pages);
    this.editor.pages.set(pages);
    this.editor.elements.set(elements);
    this.editor.selectedElementId.set(null);
    if (this.editor.currentPageIndex() >= pages.length) this.editor.currentPageIndex.set(Math.max(0, pages.length - 1));
    this.editor.renderedKeys.clear();
    this.editor.cleanTexts.set(new Map());
    this.editor.visibility.reset();
    this.editor.find.clearCache();
    void this.editor.files.generateThumbnails();
    setTimeout(() => void this.editor.painting.renderAllPages(), 0);
  }

  /** Runs a structural change as one undoable command. */
  private async restructure(description: string, plan: PagePlanItem[], focusIndex?: number): Promise<void> {
    const bytes = this.editor.currentPdfBytes();
    if (!bytes || this.editor.isRestructuring()) return;
    this.editor.isRestructuring.set(true);
    try {
      const before = { bytes, pages: this.editor.pages(), elements: this.editor.elements() };
      const after = await this.editor.pageStructure.apply(bytes, before.pages, before.elements, plan);
      this.editor.history.execute({
        description,
        execute: () => void this.swapDocument(after.bytes, after.pages, after.elements),
        undo: () => void this.swapDocument(before.bytes, before.pages, before.elements)
      });
      if (focusIndex !== undefined) setTimeout(() => this.editor.viewport.scrollToPage(focusIndex), 150);
    } catch (err) {
      console.error('Page operation failed:', err);
      this.editor.errorMessage.set('That page operation could not be completed.');
    } finally {
      this.editor.isRestructuring.set(false);
    }
  }

  insertBlankPage(afterIndex = this.editor.currentPageIndex()): void {
    const ref = this.editor.pages()[afterIndex] ?? this.editor.pages()[0];
    const swap = (ref?.rotation ?? 0) % 180 !== 0;
    const widthPt = ref ? (swap ? ref.heightPt : ref.widthPt) : 595;
    const heightPt = ref ? (swap ? ref.widthPt : ref.heightPt) : 842;
    void this.restructure(
      'Insert Blank Page',
      PageStructureService.planWithInsert(this.editor.pages().length, afterIndex + 1, [{ kind: 'blank', widthPt, heightPt }]),
      afterIndex + 1
    );
  }

  duplicatePage(index = this.editor.currentPageIndex()): void {
    void this.restructure(
      'Duplicate Page',
      PageStructureService.planWithInsert(this.editor.pages().length, index + 1, [{ kind: 'existing', displayIndex: index, copyEdits: true }]),
      index + 1
    );
  }

  /** Moves a page to a new position (used by thumbnail drag & drop and move buttons). */
  movePage(from: number, to: number): void {
    const n = this.editor.pages().length;
    if (from === to || from < 0 || to < 0 || from >= n || to >= n) return;
    const order = Array.from({ length: n }, (_, i) => i);
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    void this.restructure('Move Page', order.map(i => ({ kind: 'existing' as const, displayIndex: i })), to);
  }

  /** Opens a file picker to insert another PDF after the given page. */
  chooseInsertPdf(afterIndex = this.editor.currentPageIndex()): void {
    this.editor.insertPdfTarget = afterIndex + 1;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void this.insertPdfFile(file, this.editor.insertPdfTarget);
    };
    input.click();
  }

  async insertPdfFile(file: File, at: number): Promise<void> {
    try {
      let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
      if (await isPdfEncrypted(bytes)) {
        try {
          bytes = await decryptPdf(bytes, '');
        } catch {
          this.editor.errorMessage.set(`"${file.name}" is password-protected. Open and unlock it first, then insert it.`);
          return;
        }
      }
      const other = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      const items: PagePlanItem[] = other.getPageIndices().map(i => ({ kind: 'external', doc: other, pageIndex: i }));
      await this.restructure(
        `Insert ${items.length} Page${items.length === 1 ? '' : 's'} from ${file.name}`,
        PageStructureService.planWithInsert(this.editor.pages().length, at, items),
        at
      );
    } catch (err) {
      console.error('Insert PDF failed:', err);
      this.editor.errorMessage.set(`Could not insert "${file.name}". Please check it is a valid PDF.`);
    }
  }

  /** Adds editable "Page N of M" text boxes at the bottom centre of every page (one undo step). */
  addPageNumbers(format: 'n' | 'n-of-m' = 'n-of-m'): void {
    const footer = format === 'n' ? '{page}' : 'Page {page} of {total}';
    // Own id prefix, so changing the header and footer leaves the numbers alone.
    const added = buildHeaderFooter(this.editor.pages(), { header: '', footer, align: 'center' })
      .map(e => ({ ...e, id: `pgnum-${e.id}` }));
    const ids = new Set(added.map(e => e.id));
    this.editor.history.execute({
      description: 'Add Page Numbers',
      execute: () => this.editor.elements.update(list => [...list, ...added]),
      undo: () => this.editor.elements.update(list => list.filter(e => !ids.has(e.id)))
    });
  }

  rotatePage(pageIndex: number): void {
    if (pageIndex < 0 || pageIndex >= this.editor.pages().length) return;
    const page = this.editor.pages()[pageIndex];
    const oldRotation = page.rotation;
    const newRotation = (oldRotation + 90) % 360;

    const cmd: Command = {
      description: `Rotate Page ${pageIndex + 1}`,
      execute: () => {
        this.editor.pages.update(list =>
          list.map(p => (p.pageIndex === pageIndex ? { ...p, rotation: newRotation } : p))
        );
        this.updateThumbnailForPage(pageIndex);
        if (this.editor.currentPageIndex() === pageIndex) {
          setTimeout(() => this.editor.painting.renderCurrentPageToCanvas(), 20);
        }
      },
      undo: () => {
        this.editor.pages.update(list =>
          list.map(p => (p.pageIndex === pageIndex ? { ...p, rotation: oldRotation } : p))
        );
        this.updateThumbnailForPage(pageIndex);
        if (this.editor.currentPageIndex() === pageIndex) {
          setTimeout(() => this.editor.painting.renderCurrentPageToCanvas(), 20);
        }
      }
    };

    this.editor.history.execute(cmd);
  }

  rotateCurrentPage(): void {
    this.rotatePage(this.editor.currentPageIndex());
  }

  deletePage(pageIndex: number): void {
    if (this.editor.pages().length <= 1) {
      this.editor.errorMessage.set('A document must have at least one page.');
      return;
    }
    const removedPage = this.editor.pages()[pageIndex];
    const removedElements = this.editor.elements().filter(e => e.pageIndex === pageIndex);

    const cmd: Command = {
      description: `Delete Page ${pageIndex + 1}`,
      execute: () => {
        this.editor.pages.update(list => {
          const updated = list.filter((_, i) => i !== pageIndex);
          return updated.map((p, i) => ({ ...p, pageIndex: i }));
        });
        this.editor.elements.update(list =>
          list
            .filter(e => e.pageIndex !== pageIndex)
            .map(e => (e.pageIndex > pageIndex ? { ...e, pageIndex: e.pageIndex - 1 } : e))
        );
        this.editor.currentPageIndex.set(Math.min(pageIndex, this.editor.pages().length - 1));
        this.editor.files.generateThumbnails();
        setTimeout(() => this.editor.painting.renderCurrentPageToCanvas(), 20);
      },
      undo: () => {
        this.editor.pages.update(list => {
          const copy = [...list];
          copy.splice(pageIndex, 0, removedPage);
          return copy.map((p, i) => ({ ...p, pageIndex: i }));
        });
        this.editor.elements.update(list => {
          const shifted = list.map(e => (e.pageIndex >= pageIndex ? { ...e, pageIndex: e.pageIndex + 1 } : e));
          return [...shifted, ...removedElements];
        });
        this.editor.currentPageIndex.set(pageIndex);
        this.editor.files.generateThumbnails();
        setTimeout(() => this.editor.painting.renderCurrentPageToCanvas(), 20);
      }
    };

    this.editor.history.execute(cmd);
  }

  deleteCurrentPage(): void {
    this.deletePage(this.editor.currentPageIndex());
  }

  private async updateThumbnailForPage(pageIndex: number): Promise<void> {
    if (!this.editor.cachedPdfDoc || pageIndex < 0 || pageIndex >= this.editor.pages().length) return;
    try {
      const pdfPage = await this.editor.cachedPdfDoc.getPage(pageIndex + 1);
      const pageDim = this.editor.pages()[pageIndex];
      const unscaled = pdfPage.getViewport({ scale: 1.0, rotation: pageDim.rotation || 0 });
      const scale = 120 / Math.max(unscaled.width, unscaled.height);
      const viewport = pdfPage.getViewport({ scale, rotation: pageDim.rotation || 0 });

      const offscreen = document.createElement('canvas');
      offscreen.width = Math.floor(viewport.width);
      offscreen.height = Math.floor(viewport.height);
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        await pdfPage.render({ canvasContext: ctx, viewport }).promise;
        const currentThumbs = new Map(this.editor.pageThumbnails());
        currentThumbs.set(pageIndex, offscreen.toDataURL('image/png'));
        this.editor.pageThumbnails.set(currentThumbs);
      }
    } catch {
      // Best effort
    }
  }
}
