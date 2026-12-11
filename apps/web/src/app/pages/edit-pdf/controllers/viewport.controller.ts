
import type { EditPdfComponent } from '../edit-pdf.component';

/** Scrolling, page navigation and zoom. */
export class ViewportController {
  constructor(private readonly editor: EditPdfComponent) {}

  onViewportScroll(): void {
    if (this.editor.isUserScrollingToPage || this.editor.isScrollTicking) return;
    this.editor.isScrollTicking = true;

    requestAnimationFrame(() => {
      this.editor.isScrollTicking = false;
      if (this.editor.isUserScrollingToPage) return;

      const vp = this.editor.canvasViewportRef?.nativeElement;
      if (!vp) return;

      const vpRect = vp.getBoundingClientRect();
      const vpCenterY = vpRect.top + vpRect.height / 2;

      let closestPageIndex = 0;
      let minDistance = Infinity;

      for (let i = 0; i < this.editor.pages().length; i++) {
        const pageEl = document.getElementById(`pdf-page-${i}`);
        if (!pageEl) continue;

        const pageRect = pageEl.getBoundingClientRect();
        const pageCenterY = pageRect.top + pageRect.height / 2;
        const dist = Math.abs(pageCenterY - vpCenterY);

        if (dist < minDistance) {
          minDistance = dist;
          closestPageIndex = i;
        }
      }

      if (closestPageIndex !== this.editor.currentPageIndex()) {
        this.editor.currentPageIndex.set(closestPageIndex);
        this.scrollActiveThumbnailIntoView(closestPageIndex);
      }
    });
  }

  scrollToPage(index: number): void {
    if (index < 0 || index >= this.editor.pages().length) return;
    this.editor.currentPageIndex.set(index);
    this.scrollActiveThumbnailIntoView(index);

    const pageEl = document.getElementById(`pdf-page-${index}`);
    if (pageEl) {
      this.editor.isUserScrollingToPage = true;
      pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => {
        this.editor.isUserScrollingToPage = false;
      }, 500);
    }
  }

  setPageIndex(index: number, resetViewportScroll = true): void {
    if (index >= 0 && index < this.editor.pages().length) {
      this.scrollToPage(index);
      setTimeout(() => {
        if (this.editor.editorMode() === 'edit') {
          this.editor.textLayer.makePageTextEditable();
        }
      }, 20);
    }
  }

  private scrollActiveThumbnailIntoView(index: number): void {
    if (typeof document === 'undefined') return;
    setTimeout(() => {
      const thumbEl = document.getElementById(`thumb-page-${index}`);
      if (thumbEl) {
        thumbEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 40);
  }

  onViewportWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      if (event.deltaY < 0) {
        this.zoomIn();
      } else {
        this.zoomOut();
      }
      return;
    }

    const totalPages = this.editor.pages().length;
    if (totalPages <= 1) {
      return;
    }

    const vp = this.editor.canvasViewportRef?.nativeElement;
    if (!vp) {
      return;
    }

    const maxScroll = vp.scrollHeight - vp.clientHeight;
    const isAtBottom = maxScroll <= 12 || vp.scrollTop >= maxScroll - 16;
    const isAtTop = maxScroll <= 12 || vp.scrollTop <= 16;

    if (this.editor.isPageSwitching) {
      return;
    }

    clearTimeout(this.editor.wheelResetTimer);
    this.editor.wheelResetTimer = setTimeout(() => {
      this.editor.wheelAccumulator = 0;
    }, 200);

    // Scrolling down (towards next page)
    if (event.deltaY > 0) {
      if (isAtBottom && this.editor.currentPageIndex() < totalPages - 1) {
        this.editor.wheelAccumulator += event.deltaY;
        if (this.editor.wheelAccumulator >= 35) {
          this.editor.isPageSwitching = true;
          this.editor.wheelAccumulator = 0;
          this.setPageIndex(this.editor.currentPageIndex() + 1, true);
          setTimeout(() => {
            this.editor.isPageSwitching = false;
            this.editor.wheelAccumulator = 0;
          }, 320);
        }
      }
    } else if (event.deltaY < 0) {
      // Scrolling up (towards previous page)
      if (isAtTop && this.editor.currentPageIndex() > 0) {
        this.editor.wheelAccumulator += event.deltaY;
        if (this.editor.wheelAccumulator <= -35) {
          this.editor.isPageSwitching = true;
          this.editor.wheelAccumulator = 0;
          this.setPageIndex(this.editor.currentPageIndex() - 1, false);
          requestAnimationFrame(() => {
            if (vp) {
              vp.scrollTop = Math.max(0, vp.scrollHeight - vp.clientHeight);
            }
          });
          setTimeout(() => {
            this.editor.isPageSwitching = false;
            this.editor.wheelAccumulator = 0;
          }, 320);
        }
      }
    }
  }

  prevPage(): void {
    this.scrollToPage(this.editor.viewportNav.prevPage(this.editor.currentPageIndex()));
  }

  nextPage(): void {
    this.scrollToPage(this.editor.viewportNav.nextPage(this.editor.currentPageIndex(), this.editor.pages().length));
  }

  zoomIn(): void {
    this.editor.zoom.set(this.editor.viewportNav.zoomIn(this.editor.zoom()));
    setTimeout(() => this.editor.painting.renderCurrentPageToCanvas(), 20);
  }

  zoomOut(): void {
    this.editor.zoom.set(this.editor.viewportNav.zoomOut(this.editor.zoom()));
    setTimeout(() => this.editor.painting.renderCurrentPageToCanvas(), 20);
  }

  resetZoom(): void {
    const active = this.editor.pages()[this.editor.currentPageIndex()] || this.editor.pages()[0];
    const widthAt100 = active ? this.editor.transform.getPageDisplaySize(active, 1.0).width : undefined;
    this.editor.zoom.set(this.editor.viewportNav.resetZoom(widthAt100));
    setTimeout(() => this.editor.painting.renderCurrentPageToCanvas(), 20);
  }
}
