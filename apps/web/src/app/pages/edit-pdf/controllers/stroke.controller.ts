import { HighlightEditElement } from '../models/document-model';
import { Command } from '../services/command-history';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Freehand drawing and highlighting by dragging. */
export class StrokeController {
  constructor(private readonly editor: EditPdfComponent) {}

  startHighlightDrag(pageIndex: number, clientX: number, clientY: number): void {
    const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
    if (!pageEl) return;
    this.editor.isHighlighting = true;
    this.editor.highlightPageIndex = pageIndex;
    const initialRect = this.editor.freehandDrawing.startHighlightDrag(
      pageIndex,
      clientX,
      clientY,
      pageEl.getBoundingClientRect()
    );
    this.editor.liveHighlightRect.set(initialRect);
  }

  moveHighlightDrag(clientX: number, clientY: number): void {
    if (!this.editor.isHighlighting) return;
    const pageEl = document.getElementById(`pdf-page-${this.editor.highlightPageIndex}`);
    if (!pageEl) return;
    const rect = this.editor.freehandDrawing.moveHighlightDrag(
      clientX,
      clientY,
      pageEl.getBoundingClientRect()
    );
    if (rect) {
      this.editor.liveHighlightRect.set(rect);
    }
  }

  finishHighlightDrag(): void {
    if (!this.editor.isHighlighting) return;
    this.editor.isHighlighting = false;
    const liveRect = this.editor.liveHighlightRect();
    this.editor.liveHighlightRect.set(null);

    const pageIndex = this.editor.highlightPageIndex;
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const newElement = this.editor.freehandDrawing.finishHighlightDrag(
      liveRect,
      page,
      this.editor.zoom(),
      this.editor.highlightColor(),
      this.editor.highlightOpacity()
    );

    if (newElement) {
      this.editor.justFinishedHighlightDrag = true;
      if (this.editor.highlightDragTimer) {
        clearTimeout(this.editor.highlightDragTimer);
      }
      this.editor.highlightDragTimer = setTimeout(() => {
        this.editor.highlightDragTimer = null;
        this.editor.justFinishedHighlightDrag = false;
      }, 150);

      const cmd: Command = {
        description: 'Add Highlight',
        execute: () => {
          this.editor.elements.update(list => [...list, newElement]);
          this.editor.selectedElementId.set(newElement.id);
          this.editor.activeTool.set('select');
        },
        undo: () => {
          this.editor.elements.update(list => list.filter(e => e.id !== newElement.id));
          this.editor.selectedElementId.set(null);
        }
      };
      this.editor.history.execute(cmd);
    }
  }

  startDrawing(clientX: number, clientY: number): void {
    if (this.editor.activeTool() !== 'draw') return;
    const pageIndex = this.editor.activeDrawingPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
      || this.editor.pageCanvasRef?.nativeElement;
    if (!page || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    const screenX = clientX - rect.left;
    const screenY = clientY - rect.top;

    this.editor.isDrawingActive.set(true);
    const path = this.editor.freehandDrawing.startDrawing(screenX, screenY);
    this.editor.activeDrawingPath.set(path);
  }

  moveDrawing(clientX: number, clientY: number): void {
    const pageIndex = this.editor.activeDrawingPageIndex();
    const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
      || this.editor.pageCanvasRef?.nativeElement;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const path = this.editor.freehandDrawing.moveDrawing(clientX - rect.left, clientY - rect.top);
    if (path) {
      this.editor.activeDrawingPath.set(path);
    }
  }

  endDrawing(): void {
    if (this.editor.isDraggingElement || this.editor.isResizingElement || this.editor.isRotatingElement) {
      this.editor.pointer.finishDragOrResize();
      return;
    }

    if (!this.editor.isDrawingActive() || this.editor.activeTool() !== 'draw') {
      this.editor.isDrawingActive.set(false);
      return;
    }

    this.editor.isDrawingActive.set(false);
    const pageIndex = this.editor.activeDrawingPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();

    const newElement = this.editor.freehandDrawing.finishDrawing(
      page,
      this.editor.zoom(),
      this.editor.drawColor(),
      this.editor.drawStrokeWidth()
    );

    if (!newElement) {
      this.editor.activeDrawingPath.set('');
      return;
    }

    const cmd: Command = {
      description: 'Freehand Draw',
      execute: () => {
        this.editor.elements.update(list => [...list, newElement]);
        this.editor.selectedElementId.set(newElement.id);
      },
      undo: () => {
        this.editor.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.editor.selectedElementId.set(null);
      }
    };

    this.editor.history.execute(cmd);
    this.editor.activeDrawingPath.set('');
  }

  screenPointsToSmoothSvgPath(points: Array<{ x: number; y: number }>): string {
    return this.editor.canvasInteraction.smoothSplinePoints(points);
  }

  addHighlightElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const newElement = this.editor.elementOps.createHighlightElement(page, {
      xPt,
      yPt,
      color: this.editor.highlightColor(),
      opacity: this.editor.highlightOpacity()
    });

    const cmd: Command = {
      description: 'Add Highlight',
      execute: () => {
        this.editor.elements.update(list => [...list, newElement]);
        this.editor.selectedElementId.set(newElement.id);
        this.editor.activeTool.set('select');
      },
      undo: () => {
        this.editor.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.editor.selectedElementId.set(null);
      }
    };

    this.editor.history.execute(cmd);
  }

  setHighlightColor(color: string): void {
    this.editor.highlightColor.set(color);
    if (color && !color.startsWith('var(')) {
      this.editor.highlightCustomColor.set(color);
    }
    const el = this.editor.selectedElement();
    if (el && el.type === 'highlight') {
      const hlEl = el as HighlightEditElement;
      const oldColor = hlEl.color;
      if (oldColor === color) return;
      const cmd: Command = {
        description: 'Change Highlight Color',
        execute: () => {
          this.editor.elements.update(list =>
            list.map(e => (e.id === hlEl.id ? { ...e, color } : e))
          );
        },
        undo: () => {
          this.editor.elements.update(list =>
            list.map(e => (e.id === hlEl.id ? { ...e, color: oldColor } : e))
          );
        }
      };
      this.editor.history.execute(cmd);
    }
  }

  setHighlightOpacity(opacity: number): void {
    this.editor.highlightOpacity.set(opacity);
    const el = this.editor.selectedElement();
    if (el && el.type === 'highlight') {
      const hlEl = el as HighlightEditElement;
      const oldOpacity = hlEl.opacity;
      if (oldOpacity === opacity) return;
      const cmd: Command = {
        description: 'Change Highlight Opacity',
        execute: () => {
          this.editor.elements.update(list =>
            list.map(e => (e.id === hlEl.id ? { ...e, opacity } : e))
          );
        },
        undo: () => {
          this.editor.elements.update(list =>
            list.map(e => (e.id === hlEl.id ? { ...e, opacity: oldOpacity } : e))
          );
        }
      };
      this.editor.history.execute(cmd);
    }
  }

  isHighlightCustomActive(): boolean {
    const c = this.editor.highlightColor();
    return !!c && !c.startsWith('var(');
  }
}
