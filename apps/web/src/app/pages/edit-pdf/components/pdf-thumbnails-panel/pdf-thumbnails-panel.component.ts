import { Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PageDimensions } from '../../models/document-model';

@Component({
  selector: 'app-pdf-thumbnails-panel',
  standalone: true,
  imports: [CommonModule],
  template: `
    <aside
      class="left-thumbnails-panel"
      [class.collapsed]="isCollapsed()"
      aria-label="Pages thumbnail list">
      <div class="thumbnails-header">
        <span class="thumbnails-count-title">{{ pages().length }} {{ pages().length === 1 ? 'Page' : 'Pages' }}</span>
        <button
          type="button"
          class="collapse-toggle-btn"
          (click)="toggleCollapse.emit()"
          [title]="isCollapsed() ? 'Expand Thumbnails' : 'Collapse Thumbnails'"
          [attr.aria-label]="isCollapsed() ? 'Expand Thumbnails' : 'Collapse Thumbnails'">
          <svg class="lucide-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            @if (isCollapsed()) {
              <polyline points="9 18 15 12 9 6" />
            } @else {
              <polyline points="15 18 9 12 15 6" />
            }
          </svg>
        </button>
      </div>

      <div class="thumbnails-scroll-list">
        @for (page of pages(); track page.pageIndex; let i = $index) {
          <div
            class="thumbnail-card"
            [id]="'thumb-page-' + i"
            [class.active]="currentPageIndex() === i"
            tabindex="0"
            role="button"
            [attr.aria-label]="'Select page ' + (i + 1) + '. Drag or Alt+Arrow keys to reorder.'"
            draggable="true"
            [class.drop-target]="dropIndex === i && dragIndex !== i"
            (dragstart)="onDragStart(i, $event)"
            (dragover)="onDragOver(i, $event)"
            (dragleave)="dropIndex = -1"
            (drop)="onDrop(i, $event)"
            (dragend)="dragIndex = -1; dropIndex = -1"
            (keydown.alt.arrowup)="movePage.emit({ from: i, to: i - 1 }); $event.preventDefault()"
            (keydown.alt.arrowdown)="movePage.emit({ from: i, to: i + 1 }); $event.preventDefault()"
            (keydown.enter)="selectPage.emit(i)"
            (keydown.space)="selectPage.emit(i); $event.preventDefault()"
            (click)="selectPage.emit(i)">
            <!-- Card Header Overlay Buttons -->
            <div class="card-overlay-actions">
              <button type="button" class="card-action-btn" (click)="duplicatePage.emit(i); $event.stopPropagation()"
                [disabled]="busy()" title="Duplicate page" [attr.aria-label]="'Duplicate page ' + (i + 1)">
                <svg class="lucide-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              </button>
              <button
                type="button"
                class="card-action-btn"
                (click)="rotatePage.emit(i); $event.stopPropagation()"
                title="Rotate page"
                [attr.aria-label]="'Rotate page ' + (i + 1)">
                <svg class="lucide-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </svg>
              </button>
              <button
                type="button"
                class="card-action-btn danger"
                (click)="deletePage.emit(i); $event.stopPropagation()"
                title="Delete page"
                [attr.aria-label]="'Delete page ' + (i + 1)">
                <svg class="lucide-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
              </button>
            </div>

            <!-- Page Preview Mini Sheet -->
            <div class="page-mini-sheet"
              [class.landscape]="((page.rotation || 0) % 180 !== 0 ? page.heightPt > page.widthPt : page.widthPt > page.heightPt)">
              @if (pageThumbnails().has(i)) {
                <img [src]="pageThumbnails().get(i)" alt="Page {{ i + 1 }}" class="page-thumb-img" />
              } @else {
                <div class="mini-doc-lines">
                  <span class="mini-line header"></span>
                  <span class="mini-line accent"></span>
                  <span class="mini-line body"></span>
                  <span class="mini-line body short"></span>
                </div>
              }
            </div>

            <div class="page-number-label">{{ i + 1 }}</div>
          </div>
        }
      </div>
      @if (!isCollapsed()) {
        <div class="page-tools" role="group" aria-label="Page tools">
          <span class="page-tools-title">Page tools</span>
          <button type="button" class="page-tool-btn" (click)="insertBlank.emit(currentPageIndex())" [disabled]="busy()"
            title="Insert a blank page after the current page" aria-label="Insert blank page">
            <svg class="lucide-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M9 15h6" /><path d="M12 18v-6" />
            </svg>
            <span>Blank page</span>
          </button>
          <button type="button" class="page-tool-btn" (click)="insertPdf.emit(currentPageIndex())" [disabled]="busy()"
            title="Insert pages from another PDF after the current page" aria-label="Insert pages from another PDF">
            <svg class="lucide-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M12 12v6" /><path d="m9 15 3-3 3 3" />
            </svg>
            <span>Import PDF</span>
          </button>
          <button type="button" class="page-tool-btn" (click)="addPageNumbers.emit()"
            title="Print a page number on every page" aria-label="Add page numbers">
            <svg class="lucide-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="4" x2="20" y1="9" y2="9" /><line x1="4" x2="20" y1="15" y2="15" /><line x1="10" x2="8" y1="3" y2="21" /><line x1="16" x2="14" y1="3" y2="21" />
            </svg>
            <span>Number pages</span>
          </button>
        </div>
      }
    </aside>
  `,
  styles: [`
    .page-tools { display: flex; flex-direction: column; gap: 6px; padding: 10px 8px;
      border-top: 1px solid var(--color-stone, #ebe8e4); }
    .page-tools-title { font-family: var(--font-geist-mono, monospace); font-size: 0.6875rem; letter-spacing: 0.06em;
      text-transform: uppercase; color: var(--color-smoke, #777169); text-align: center; }
    .page-tool-btn { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%;
      min-height: 30px; padding: 4px 6px; border: 1px solid var(--color-btn-border, #e5e5e5); border-radius: 9999px;
      background: var(--color-eggshell, #fdfcfc); color: var(--color-ink, #000); font-family: var(--font-inter, Inter, sans-serif);
      font-size: 12px; font-weight: 500; white-space: nowrap; cursor: pointer; }
    .page-tool-btn:hover:not(:disabled) { background: var(--color-warm-taupe, #f5f3f1); border-color: var(--color-ink, #000); }
    .page-tool-btn:disabled { opacity: .5; cursor: progress; }
    @media (max-width: 1024px) {
      .page-tools { padding: 8px 4px; }
      .page-tool-btn { font-size: 11px; padding: 4px 2px; white-space: normal; line-height: 1.2; }
      .page-tool-btn svg { display: none; }
    }
    .thumbnail-card.drop-target { outline: 2px dashed var(--color-ink, #000); outline-offset: 2px; }
    .thumbnail-card[draggable='true'] { cursor: grab; }
  `]
})
export class PdfThumbnailsPanelComponent {
  readonly pages = input<PageDimensions[]>([]);
  readonly currentPageIndex = input<number>(0);
  readonly pageThumbnails = input<Map<number, string>>(new Map());
  readonly isCollapsed = input<boolean>(false);

  readonly toggleCollapse = output<void>();
  readonly selectPage = output<number>();
  readonly rotatePage = output<number>();
  readonly deletePage = output<number>();
  readonly duplicatePage = output<number>();
  readonly insertBlank = output<number>();
  readonly insertPdf = output<number>();
  readonly addPageNumbers = output<void>();
  readonly movePage = output<{ from: number; to: number }>();
  /** Disables structural actions while a page operation is running. */
  readonly busy = input<boolean>(false);

  dragIndex = -1;
  dropIndex = -1;

  onDragStart(i: number, e: DragEvent): void {
    this.dragIndex = i;
    e.dataTransfer?.setData('text/plain', String(i));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  onDragOver(i: number, e: DragEvent): void {
    if (this.dragIndex < 0) return;
    e.preventDefault();
    this.dropIndex = i;
  }

  onDrop(i: number, e: DragEvent): void {
    e.preventDefault();
    const from = this.dragIndex;
    this.dragIndex = -1;
    this.dropIndex = -1;
    if (from >= 0 && from !== i) this.movePage.emit({ from, to: i });
  }
}

