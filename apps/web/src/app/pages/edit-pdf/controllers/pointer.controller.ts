import { EditToolType, EditElement, TextEditElement } from '../models/document-model';
import { Command } from '../services/command-history';
import { shiftElements } from '../utils/multi-select';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Mouse and touch input on pages and elements: placing, dragging, resizing, rotating. */
export class PointerController {
  constructor(private readonly editor: EditPdfComponent) {}

  onPageClick(pageIndex: number, event: MouseEvent): void {
    event.stopPropagation();
    this.editor.currentPageIndex.set(pageIndex);
    if (this.editor.wasMarqueeDragged) {
      this.editor.wasMarqueeDragged = false;
      return;
    }
    this.onCanvasClick(event, pageIndex);
  }

  onPageMouseDown(pageIndex: number, event: MouseEvent): void {
    this.editor.currentPageIndex.set(pageIndex);
    if (this.editor.activeTool() === 'highlight' && event.button === 0) {
      event.preventDefault();
      this.editor.strokes.startHighlightDrag(pageIndex, event.clientX, event.clientY);
      return;
    }
    if (this.editor.activeTool() === 'select' && this.editor.editorMode() === 'annotate' && event.button === 0) {
      this.editor.selectedElementId.set(null);
      const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
      if (pageEl) {
        const rect = pageEl.getBoundingClientRect();
        this.editor.areaSelectionService.startMarquee(pageIndex, event.clientX - rect.left, event.clientY - rect.top);
        this.editor.wasMarqueeDragged = false;
      }
      return;
    }
    this.editor.activeDrawingPageIndex.set(pageIndex);
    this.onCanvasMouseDown(event);
  }

  onPageMouseMove(pageIndex: number, event: MouseEvent): void {
    if (this.editor.areaSelectionService.marquee()) {
      const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
      if (pageEl) {
        this.editor.wasMarqueeDragged = true;
        const rect = pageEl.getBoundingClientRect();
        this.editor.areaSelectionService.updateMarquee(event.clientX - rect.left, event.clientY - rect.top);
      }
      return;
    }
    if (this.editor.activeTool() === 'shapes' && this.editor.shapeType() === 'polygon' && this.editor.draftPolygonPoints().length > 0) {
      if (this.editor.draftPolygonPageIndex() === pageIndex) {
        const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
          || this.editor.pageCanvasRef?.nativeElement;
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          this.editor.draftPolygonCursor.set({
            xScreen: event.clientX - rect.left,
            yScreen: event.clientY - rect.top
          });
        }
      }
    }
    if (this.editor.isHighlighting) {
      this.editor.strokes.moveHighlightDrag(event.clientX, event.clientY);
      return;
    }
    if (this.editor.isDrawingActive()) {
      if (this.editor.activeDrawingPageIndex() === pageIndex) {
        this.onCanvasMouseMove(event);
      }
    } else {
      this.onCanvasMouseMove(event);
    }
  }

  onPageTouchStart(pageIndex: number, event: TouchEvent): void {
    this.editor.currentPageIndex.set(pageIndex);
    if (this.editor.activeTool() === 'highlight' && event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.editor.strokes.startHighlightDrag(pageIndex, t.clientX, t.clientY);
      return;
    }
    if (this.editor.activeTool() === 'select' && this.editor.editorMode() === 'annotate' && event.touches.length > 0) {
      this.editor.selectedElementId.set(null);
      const t = event.touches[0];
      const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
      if (pageEl) {
        const rect = pageEl.getBoundingClientRect();
        this.editor.areaSelectionService.startMarquee(pageIndex, t.clientX - rect.left, t.clientY - rect.top);
        this.editor.wasMarqueeDragged = false;
      }
      return;
    }
    this.editor.activeDrawingPageIndex.set(pageIndex);
    this.onCanvasTouchStart(event);
  }

  onPageTouchMove(pageIndex: number, event: TouchEvent): void {
    if (this.editor.areaSelectionService.marquee() && event.touches.length > 0) {
      const t = event.touches[0];
      const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
      if (pageEl) {
        this.editor.wasMarqueeDragged = true;
        const rect = pageEl.getBoundingClientRect();
        this.editor.areaSelectionService.updateMarquee(t.clientX - rect.left, t.clientY - rect.top);
      }
      return;
    }
    if (this.editor.isHighlighting && event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.editor.strokes.moveHighlightDrag(t.clientX, t.clientY);
      return;
    }
    if (this.editor.isDrawingActive()) {
      if (this.editor.activeDrawingPageIndex() === pageIndex) {
        this.onCanvasTouchMove(event);
      }
    } else {
      this.onCanvasTouchMove(event);
    }
  }

  cancelInFlightCanvasGestures(): void {
    if (this.editor.isDrawingActive()) {
      this.editor.isDrawingActive.set(false);
      this.editor.activeDrawingPath.set('');
      this.editor.freehandDrawing.cancelDrawing();
    }
    this.editor.selection.finishGroupDrag();
    if (this.editor.isHighlighting) {
      this.editor.isHighlighting = false;
      this.editor.liveHighlightRect.set(null);
      this.editor.freehandDrawing.cancelHighlightDrag();
    }
    if (this.editor.isDraggingElement || this.editor.isResizingElement || this.editor.isRotatingElement) {
      this.editor.isDraggingElement = false;
      this.editor.isResizingElement = false;
      this.editor.isRotatingElement = false;
      this.editor.draggedElementId = null;
      this.editor.resizingElementId = null;
      this.editor.rotatingElementId = null;
    }
    if (this.editor.areaSelectionService.marquee()) {
      this.editor.areaSelectionService.marquee.set(null);
    }
    this.editor.wasMarqueeDragged = false;
  }

  selectTool(tool: EditToolType): void {
    this.cancelInFlightCanvasGestures();

    // If the clicked tool is already active, deselect it (toggle off to null)
    if (this.editor.activeTool() === tool) {
      if (this.editor.draftPolygonPoints().length > 0) {
        this.editor.shapes.cancelPolygonShape();
      }
      this.editor.selectedElementId.set(null);
      this.editor.areaSelectionService.clearSelection();
      this.editor.activeTool.set(null);
      return;
    }

    if (this.editor.draftPolygonPoints().length > 0 && tool !== 'shapes') {
      this.editor.shapes.cancelPolygonShape();
    }
    this.editor.activeTool.set(tool);
    if (tool !== 'select') {
      this.editor.selectedElementId.set(null);
      this.editor.areaSelectionService.clearSelection();
    }
  }

  onCanvasClick(event: MouseEvent, targetPageIndex?: number): void {
    if (this.editor.isDrawingActive() || this.editor.justFinishedHighlightDrag) return;
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
      || this.editor.pageCanvasRef?.nativeElement;
    if (!page || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;

    const pdfPt = this.editor.transform.screenPointToPdfPoint({ x: screenX, y: screenY }, page, this.editor.zoom());

    switch (this.editor.activeTool()) {
      case 'select':
      case null:
        if (!this.editor.wasMarqueeDragged) {
          this.editor.areaSelectionService.clearSelection();
          this.editor.selectedElementId.set(null);
        }
        break;
      case 'text':
        this.editor.creators.addTextElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'shapes':
        if (this.editor.shapeType() === 'polygon') {
          this.editor.shapes.handlePolygonCanvasClick(pdfPt, { x: screenX, y: screenY }, page.pageIndex);
        } else {
          this.editor.shapes.addShapeElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        }
        break;
      case 'highlight':
        this.editor.strokes.addHighlightElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'whiteout':
        this.editor.creators.addWhiteoutElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'redact':
        this.editor.creators.addRedactElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'sign':
        this.editor.creators.addSignatureElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'link':
        this.editor.creators.addLinkElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'note':
        this.editor.forms.addNoteElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'form':
        this.editor.forms.addFormField(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
    }
  }

  onCanvasMouseDown(event: MouseEvent): void {
    if (this.editor.activeTool() !== 'draw') return;
    this.editor.strokes.startDrawing(event.clientX, event.clientY);
  }

  handleDragOrResizeMove(event: MouseEvent): void {
    if (this.editor.isRotatingElement && this.editor.rotatingElementId) {
      this.handleRotateMove(event);
      return;
    }
    if (this.editor.groupDrag) {
      const drag = this.editor.groupDrag;
      const primary = drag.before.find(e => e.id === drag.id);
      const page = this.editor.pages().find(p => p.pageIndex === primary?.pageIndex);
      if (!page) return;
      const dxScreen = event.clientX - this.editor.dragStartMouse.x;
      const dyScreen = event.clientY - this.editor.dragStartMouse.y;
      if (Math.abs(dxScreen) < 3 && Math.abs(dyScreen) < 3) return;
      const moved = this.editor.canvasInteraction.calculateDragMove(dxScreen, dyScreen, this.editor.zoom(), drag, page);
      this.editor.elements.set(shiftElements(drag.before, this.editor.selectedIds(), moved.xPt - drag.xPt, moved.yPt - drag.yPt));
      return;
    }
    if (this.editor.isDraggingElement && this.editor.draggedElementId) {
      const draggedEl = this.editor.elements().find(e => e.id === this.editor.draggedElementId);
      const page = draggedEl
        ? (this.editor.pages().find(p => p.pageIndex === draggedEl.pageIndex) || this.editor.currentPage())
        : this.editor.currentPage();
      if (!page) return;

      if (draggedEl && draggedEl.type === 'text' && (draggedEl as TextEditElement).isPageTextLine) {
        const textEl = draggedEl as TextEditElement;
        if (!textEl.isEdited) {
          textEl.isEdited = true;
          this.editor.painting.whiteoutOriginalTextOnCanvas(textEl);
        }
      }

      const dxScreen = event.clientX - this.editor.dragStartMouse.x;
      const dyScreen = event.clientY - this.editor.dragStartMouse.y;
      const moved = this.editor.canvasInteraction.calculateDragMove(
        dxScreen,
        dyScreen,
        this.editor.zoom(),
        this.editor.dragStartElementPos,
        page
      );
      const dxFromStart = moved.xPt - this.editor.dragStartElementPos.xPt;
      const dyFromStart = moved.yPt - this.editor.dragStartElementPos.yPt;

      this.editor.elements.update(list =>
        list.map(e => {
          if (e.id !== this.editor.draggedElementId) return e;
          if (e.type === 'draw' && this.editor.dragStartDrawPoints) {
            return {
              ...e,
              xPt: moved.xPt,
              yPt: moved.yPt,
              points: this.editor.dragStartDrawPoints.map(pt => ({
                xPt: pt.xPt + dxFromStart,
                yPt: pt.yPt + dyFromStart
              }))
            };
          }
          if (e.type === 'text' && this.editor.dragStartBaseline !== undefined) {
            return { ...e, xPt: moved.xPt, yPt: moved.yPt, baselineY: this.editor.dragStartBaseline + dyFromStart };
          }
          return { ...e, xPt: moved.xPt, yPt: moved.yPt };
        })
      );
      return;
    }

    if (this.editor.isResizingElement && this.editor.resizingElementId && this.editor.resizeHandle) {
      const resizingEl = this.editor.elements().find(e => e.id === this.editor.resizingElementId);
      if (!resizingEl) return;
      const page = this.editor.pages().find(p => p.pageIndex === resizingEl.pageIndex) || this.editor.currentPage();
      if (!page) return;

      const startScreen = this.editor.transform.pdfRectToScreenRect(
        {
          xPt: this.editor.resizeStartRect.xPt,
          yPt: this.editor.resizeStartRect.yPt,
          widthPt: this.editor.resizeStartRect.widthPt,
          heightPt: this.editor.resizeStartRect.heightPt
        },
        page,
        this.editor.zoom()
      );

      const dx = event.clientX - this.editor.resizeStartMouse.x;
      const dy = event.clientY - this.editor.resizeStartMouse.y;
      const isPreserveAspect = resizingEl.type === 'image' || resizingEl.type === 'sign';

      const resized = this.editor.canvasInteraction.calculateResize(
        this.editor.resizeHandle,
        dx,
        dy,
        startScreen,
        isPreserveAspect,
        page,
        this.editor.zoom()
      );

      this.editor.elements.update(list =>
        list.map(e => {
          if (e.id !== this.editor.resizingElementId) return e;
          if (e.type === 'draw' && this.editor.resizeStartDrawPoints) {
            const oldW = Math.max(1, this.editor.resizeStartRect.widthPt);
            const oldH = Math.max(1, this.editor.resizeStartRect.heightPt);
            const scaleX = resized.widthPt / oldW;
            const scaleY = resized.heightPt / oldH;
            return {
              ...e,
              ...resized,
              points: this.editor.resizeStartDrawPoints.map(pt => ({
                xPt: resized.xPt + (pt.xPt - this.editor.resizeStartRect.xPt) * scaleX,
                yPt: resized.yPt + (pt.yPt - this.editor.resizeStartRect.yPt) * scaleY
              }))
            };
          }
          return { ...e, ...resized };
        })
      );
    }
  }

  finishDragOrResize(): void {
    if (this.editor.isRotatingElement) {
      this.finishRotate();
      return;
    }
    if (this.editor.isDraggingElement && this.editor.draggedElementId) {
      const draggedId = this.editor.draggedElementId;
      const el = this.editor.elements().find(e => e.id === draggedId);
      const startPos = { ...this.editor.dragStartElementPos };
      const startDrawPts = this.editor.dragStartDrawPoints ? this.editor.dragStartDrawPoints.map(p => ({ ...p })) : null;
      const startPageIndex = this.editor.dragStartPageIndex;
      const startBaseline = this.editor.dragStartBaseline;

      this.editor.isDraggingElement = false;
      this.editor.draggedElementId = null;
      this.editor.dragStartDrawPoints = null;

      if (!el) return;

      const originPage = this.editor.pages().find(p => p.pageIndex === startPageIndex) || this.editor.currentPage();
      if (!originPage) return;

      let targetPageIndex = startPageIndex;
      let finalX = el.xPt;
      let finalY = el.yPt;
      let finalDrawPts = el.type === 'draw' ? el.points.map(p => ({ ...p })) : null;

      if (typeof document !== 'undefined') {
        const originPageEl = document.getElementById(`pdf-page-${startPageIndex}`);
        if (originPageEl) {
          const originRect = originPageEl.getBoundingClientRect();
          const elScreen = this.editor.transform.pdfRectToScreenRect(
            { xPt: el.xPt, yPt: el.yPt, widthPt: el.widthPt, heightPt: el.heightPt },
            originPage,
            this.editor.zoom()
          );

          // Center of the element in global screen coordinates
          const centerClientY = originRect.top + elScreen.y + elScreen.height / 2;

          for (let i = 0; i < this.editor.pages().length; i++) {
            const pageEl = document.getElementById(`pdf-page-${i}`);
            if (!pageEl) continue;
            const pRect = pageEl.getBoundingClientRect();
            if (centerClientY >= pRect.top && centerClientY <= pRect.bottom) {
              targetPageIndex = i;
              break;
            }
          }

          if (targetPageIndex !== startPageIndex) {
            const targetPage = this.editor.pages().find(p => p.pageIndex === targetPageIndex);
            const targetPageEl = document.getElementById(`pdf-page-${targetPageIndex}`);
            if (targetPage && targetPageEl) {
              const targetRect = targetPageEl.getBoundingClientRect();
              const screenLeftInTarget = (originRect.left + elScreen.x) - targetRect.left;
              const screenTopInTarget = (originRect.top + elScreen.y) - targetRect.top;

              const newPdfRect = this.editor.transform.screenRectToPdfRect(
                {
                  x: screenLeftInTarget,
                  y: screenTopInTarget,
                  width: elScreen.width,
                  height: elScreen.height
                },
                targetPage,
                this.editor.zoom()
              );

              finalX = Math.round(newPdfRect.xPt);
              finalY = Math.round(newPdfRect.yPt);
              if (finalDrawPts && startDrawPts) {
                const dxCross = finalX - el.xPt;
                const dyCross = finalY - el.yPt;
                finalDrawPts = finalDrawPts.map(pt => ({ xPt: pt.xPt + dxCross, yPt: pt.yPt + dyCross }));
              }
            }
          }
        }
      }

      if (targetPageIndex !== startPageIndex || el.xPt !== startPos.xPt || el.yPt !== startPos.yPt) {
        const description = targetPageIndex !== startPageIndex
          ? `Move Element to Page ${targetPageIndex + 1}`
          : 'Move Element';

        const cmd: Command = {
          description,
          execute: () => {
            this.editor.elements.update(list =>
              list.map((e): EditElement => {
                if (e.id !== draggedId) return e;
                if (e.type === 'draw' && finalDrawPts) {
                  return { ...e, pageIndex: targetPageIndex, xPt: finalX, yPt: finalY, points: finalDrawPts };
                }
                return {
                  ...e,
                  pageIndex: targetPageIndex,
                  xPt: finalX,
                  yPt: finalY,
                  ...(e.type === 'text' && startBaseline !== undefined ? { baselineY: startBaseline + finalY - startPos.yPt } : {}),
                  ...(e.type === 'text' && (e as TextEditElement).isPageTextLine ? { isEdited: true } : {})
                };
              })
            );
            if (targetPageIndex !== this.editor.currentPageIndex()) {
              this.editor.currentPageIndex.set(targetPageIndex);
            }
          },
          undo: () => {
            this.editor.elements.update(list =>
              list.map((e): EditElement => {
                if (e.id !== draggedId) return e;
                if (e.type === 'draw' && startDrawPts) {
                  return { ...e, pageIndex: startPageIndex, xPt: startPos.xPt, yPt: startPos.yPt, points: startDrawPts };
                }
                if (e.type === 'text' && startBaseline !== undefined) {
                  return { ...e, pageIndex: startPageIndex, xPt: startPos.xPt, yPt: startPos.yPt, baselineY: startBaseline };
                }
                return { ...e, pageIndex: startPageIndex, xPt: startPos.xPt, yPt: startPos.yPt };
              })
            );
            if (startPageIndex !== this.editor.currentPageIndex()) {
              this.editor.currentPageIndex.set(startPageIndex);
            }
          }
        };
        this.editor.history.execute(cmd);
      }
      return;
    }

    if (this.editor.isResizingElement && this.editor.resizingElementId) {
      const resizeId = this.editor.resizingElementId;
      const el = this.editor.elements().find(e => e.id === resizeId);
      const startRect = { ...this.editor.resizeStartRect };
      const startDrawPts = this.editor.resizeStartDrawPoints ? this.editor.resizeStartDrawPoints.map(p => ({ ...p })) : null;

      this.editor.isResizingElement = false;
      this.editor.resizeHandle = null;
      this.editor.resizingElementId = null;
      this.editor.resizeStartDrawPoints = null;

      if (
        el &&
        (el.xPt !== startRect.xPt ||
          el.yPt !== startRect.yPt ||
          el.widthPt !== startRect.widthPt ||
          el.heightPt !== startRect.heightPt)
      ) {
        const finalRect = {
          xPt: el.xPt,
          yPt: el.yPt,
          widthPt: el.widthPt,
          heightPt: el.heightPt
        };
        const finalDrawPts = el.type === 'draw' ? el.points.map(p => ({ ...p })) : null;
        const cmd: Command = {
          description: 'Resize Element',
          execute: () => {
            this.editor.elements.update(list =>
              list.map((e): EditElement => {
                if (e.id !== resizeId) return e;
                if (e.type === 'draw' && finalDrawPts) {
                  return { ...e, ...finalRect, points: finalDrawPts };
                }
                return { ...e, ...finalRect };
              })
            );
          },
          undo: () => {
            this.editor.elements.update(list =>
              list.map((e): EditElement => {
                if (e.id !== resizeId) return e;
                if (e.type === 'draw' && startDrawPts) {
                  return { ...e, ...startRect, points: startDrawPts };
                }
                return { ...e, ...startRect };
              })
            );
          }
        };
        this.editor.history.execute(cmd);
      }
    }
  }

  scheduleResetMarqueeDragged(): void {
    if (this.editor.marqueeResetTimer) {
      clearTimeout(this.editor.marqueeResetTimer);
    }
    this.editor.marqueeResetTimer = setTimeout(() => {
      this.editor.marqueeResetTimer = null;
      this.editor.wasMarqueeDragged = false;
    }, 0);
  }

  onCanvasMouseMove(event: MouseEvent): void {
    if (this.editor.isHighlighting) {
      this.editor.strokes.moveHighlightDrag(event.clientX, event.clientY);
      return;
    }
    if (this.editor.isDraggingElement || this.editor.isResizingElement || this.editor.isRotatingElement) {
      this.handleDragOrResizeMove(event);
      return;
    }

    if (!this.editor.isDrawingActive() || this.editor.activeTool() !== 'draw') return;
    this.editor.strokes.moveDrawing(event.clientX, event.clientY);
  }

  onCanvasMouseUp(): void {
    this.editor.selection.finishGroupDrag();
    if (this.editor.areaSelectionService.marquee()) {
      const m = this.editor.areaSelectionService.marquee();
      if (m) {
        const page = this.editor.pages().find(p => p.pageIndex === m.pageIndex);
        if (page) {
          const pageElements = this.editor.getElementsByPage(m.pageIndex);
          this.editor.areaSelectionService.finishMarquee(page, pageElements, this.editor.zoom());
        } else {
          this.editor.areaSelectionService.clearSelection();
        }
      }
      this.scheduleResetMarqueeDragged();
      return;
    }
    this.editor.wasMarqueeDragged = false;
    if (this.editor.isHighlighting) {
      this.editor.strokes.finishHighlightDrag();
      return;
    }
    if (this.editor.isDraggingElement || this.editor.isResizingElement || this.editor.isRotatingElement) {
      this.finishDragOrResize();
      return;
    }
    this.editor.strokes.endDrawing();
  }

  onCanvasTouchStart(event: TouchEvent): void {
    if (this.editor.activeTool() !== 'draw') return;
    if (event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.editor.strokes.startDrawing(t.clientX, t.clientY);
    }
  }

  onCanvasTouchMove(event: TouchEvent): void {
    if (this.editor.isHighlighting && event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.editor.strokes.moveHighlightDrag(t.clientX, t.clientY);
      return;
    }
    if (!this.editor.isDrawingActive() || this.editor.activeTool() !== 'draw') return;
    if (event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.editor.strokes.moveDrawing(t.clientX, t.clientY);
    }
  }

  onCanvasTouchEnd(): void {
    if (this.editor.areaSelectionService.marquee()) {
      const m = this.editor.areaSelectionService.marquee();
      if (m) {
        const page = this.editor.pages().find(p => p.pageIndex === m.pageIndex);
        if (page) {
          const pageElements = this.editor.getElementsByPage(m.pageIndex);
          this.editor.areaSelectionService.finishMarquee(page, pageElements, this.editor.zoom());
        } else {
          this.editor.areaSelectionService.clearSelection();
        }
      }
      this.scheduleResetMarqueeDragged();
      return;
    }
    this.editor.wasMarqueeDragged = false;
    if (this.editor.isHighlighting) {
      this.editor.strokes.finishHighlightDrag();
      return;
    }
    if (this.editor.isDraggingElement || this.editor.isResizingElement || this.editor.isRotatingElement) {
      this.finishDragOrResize();
      return;
    }
    this.editor.strokes.endDrawing();
  }

  onElementMouseDown(el: EditElement, event: MouseEvent): void {
    if (this.editor.activeTool() !== 'select') return;
    if (this.editor.editorMode() === 'annotate' && (el as TextEditElement).isPageTextLine) return;
    event.stopPropagation();
    if (this.editor.selection.isToggleClick(event)) {
      event.preventDefault();
      this.editor.selection.toggleSelection(el);
      return;
    }
    this.editor.dragStartMouse = { x: event.clientX, y: event.clientY };
    if (this.editor.selectedIds().size > 1 && this.editor.selectedIds().has(el.id)) {
      event.preventDefault();
      this.editor.groupDrag = { id: el.id, before: this.editor.elements(), xPt: el.xPt, yPt: el.yPt };
      return;
    }
    this.editor.selection.selectElement(el, event);
    this.editor.isDraggingElement = true;
    this.editor.draggedElementId = el.id;
    this.editor.dragStartBaseline = el.type === 'text' ? el.baselineY : undefined;
    this.editor.dragStartElementPos = { xPt: el.xPt, yPt: el.yPt };
    this.editor.dragStartDrawPoints = el.type === 'draw' ? el.points.map(p => ({ ...p })) : null;
    this.editor.dragStartPageIndex = el.pageIndex ?? this.editor.currentPageIndex();
  }

  onResizeHandleMouseDown(
    el: EditElement,
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
    event: MouseEvent
  ): void {
    if (this.editor.activeTool() !== 'select') return;
    event.stopPropagation();
    event.preventDefault();

    this.editor.isResizingElement = true;
    this.editor.resizeHandle = handle;
    this.editor.resizingElementId = el.id;
    this.editor.resizeStartMouse = { x: event.clientX, y: event.clientY };
    this.editor.resizeStartRect = {
      xPt: el.xPt,
      yPt: el.yPt,
      widthPt: el.widthPt,
      heightPt: el.heightPt
    };
    this.editor.resizeStartDrawPoints = el.type === 'draw' ? el.points.map(p => ({ ...p })) : null;
  }

  onRotateHandleMouseDown(el: EditElement, event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.editor.selection.selectElement(el, event);
    this.editor.isRotatingElement = true;
    this.editor.rotatingElementId = el.id;
    this.editor.rotateStartAngle = el.rotation || 0;
    this.editor.hasRotatedMoved = false;

    const target = event.currentTarget as HTMLElement | null;
    const canvasElement = target?.closest('.canvas-element') as HTMLElement | null;
    if (canvasElement) {
      const rect = canvasElement.getBoundingClientRect();
      this.editor.rotateCenter = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
      };
    } else {
      this.editor.rotateCenter = { x: event.clientX, y: event.clientY };
    }

    this.editor.rotateStartMouseAngle = Math.atan2(
      event.clientY - this.editor.rotateCenter.y,
      event.clientX - this.editor.rotateCenter.x
    ) * (180 / Math.PI);
  }

  handleRotateMove(event: MouseEvent): void {
    if (!this.editor.isRotatingElement || !this.editor.rotatingElementId) return;
    const el = this.editor.elements().find(e => e.id === this.editor.rotatingElementId);
    if (!el) return;

    const currentMouseAngle = Math.atan2(
      event.clientY - this.editor.rotateCenter.y,
      event.clientX - this.editor.rotateCenter.x
    ) * (180 / Math.PI);

    const deltaAngle = currentMouseAngle - this.editor.rotateStartMouseAngle;
    if (Math.abs(deltaAngle) > 2) {
      this.editor.hasRotatedMoved = true;
    }

    let newAngle = Math.round((this.editor.rotateStartAngle + deltaAngle) % 360);
    if (newAngle < 0) newAngle += 360;

    if (event.shiftKey) {
      newAngle = Math.round(newAngle / 15) * 15;
    } else {
      if (Math.abs(newAngle - 0) <= 3 || Math.abs(newAngle - 360) <= 3) newAngle = 0;
      else if (Math.abs(newAngle - 90) <= 3) newAngle = 90;
      else if (Math.abs(newAngle - 180) <= 3) newAngle = 180;
      else if (Math.abs(newAngle - 270) <= 3) newAngle = 270;
    }

    this.editor.elements.update(list =>
      list.map(e => (e.id === el.id ? { ...e, rotation: newAngle } : e))
    );
  }

  finishRotate(): void {
    if (!this.editor.isRotatingElement || !this.editor.rotatingElementId) return;

    const elId = this.editor.rotatingElementId;
    const oldAngle = this.editor.rotateStartAngle;
    const currentEl = this.editor.elements().find(e => e.id === elId);
    const finalAngle = currentEl?.rotation || 0;

    this.editor.isRotatingElement = false;
    this.editor.rotatingElementId = null;

    if (!this.editor.hasRotatedMoved) {
      this.rotateSelectedElement(90);
      return;
    }

    if (finalAngle !== oldAngle) {
      const cmd: Command = {
        description: `Rotate element to ${finalAngle}°`,
        execute: () => {
          this.editor.elements.update(list =>
            list.map(e => (e.id === elId ? { ...e, rotation: finalAngle } : e))
          );
        },
        undo: () => {
          this.editor.elements.update(list =>
            list.map(e => (e.id === elId ? { ...e, rotation: oldAngle } : e))
          );
        }
      };
      this.editor.history.execute(cmd);
    }
  }

  rotateSelectedElement(delta = 90): void {
    const el = this.editor.selectedElement();
    if (!el) return;

    const oldAngle = el.rotation || 0;
    const newAngle = ((oldAngle + delta) % 360 + 360) % 360;

    const cmd: Command = {
      description: `Rotate element by ${delta}°`,
      execute: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === el.id ? { ...e, rotation: newAngle } : e))
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === el.id ? { ...e, rotation: oldAngle } : e))
        );
      }
    };
    this.editor.history.execute(cmd);
  }

  onPageDblClick(pageIndex: number, event: MouseEvent): void {
    if (this.editor.activeTool() === 'shapes' && this.editor.shapeType() === 'polygon') {
      if (this.editor.draftPolygonPoints().length >= 3) {
        event.preventDefault();
        event.stopPropagation();
        this.editor.shapes.finishPolygonShape();
      }
    }
  }
}
