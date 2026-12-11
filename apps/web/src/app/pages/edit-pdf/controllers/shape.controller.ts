import { PageDimensions, ShapeEditElement } from '../models/document-model';
import { Command } from '../services/command-history';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Shapes, including the polygon maker. */
export class ShapeController {
  constructor(private readonly editor: EditPdfComponent) {}

  setShapeType(type: 'rectangle' | 'circle' | 'line' | 'arrow' | 'star' | 'polygon'): void {
    if (type !== 'polygon') {
      this.cancelPolygonShape();
    }
    this.editor.shapeType.set(type);
    const sel = this.editor.selectedElement();
    if (sel && sel.type === 'shape' && sel.shapeType !== type) {
      this.updateSelectedShapeProperty('shapeType', type);
      if (type === 'polygon' && (!sel.points || sel.points.length < 3)) {
        this.updateSelectedShapeProperty('points', [
          { x: 50, y: 0 },
          { x: 95, y: 25 },
          { x: 95, y: 75 },
          { x: 50, y: 100 },
          { x: 5, y: 75 },
          { x: 5, y: 25 }
        ]);
      }
    }
  }

  setStrokeColor(color: string): void {
    this.editor.strokeColor.set(color);
    this.updateSelectedShapeProperty('strokeColor', color);
  }

  setFillColor(color: string): void {
    this.editor.fillColor.set(color);
    this.updateSelectedShapeProperty('fillColor', color);
  }

  setStrokeWidth(w: number): void {
    this.editor.strokeWidth.set(w);
    this.updateSelectedShapeProperty('strokeWidth', w);
  }

  updateSelectedShapeProperty(field: keyof ShapeEditElement, value: any): void {
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'shape') return;

    const shapeEl = el as ShapeEditElement;
    const oldVal = shapeEl[field];

    const cmd: Command = {
      description: `Change shape ${field}`,
      execute: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === shapeEl.id ? { ...e, [field]: value } : e))
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === shapeEl.id ? { ...e, [field]: oldVal } : e))
        );
      }
    };
    this.editor.history.execute(cmd);
  }

  addShapeElement(xPt?: number, yPt?: number, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const newElement = this.editor.elementOps.createShapeElement(page, {
      shapeType: this.editor.shapeType(),
      strokeColor: this.editor.strokeColor(),
      fillColor: this.editor.fillColor(),
      strokeWidth: this.editor.strokeWidth(),
      xPt,
      yPt
    });

    const cmd: Command = {
      description: `Add Shape (${this.editor.shapeType()})`,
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

  handlePolygonCanvasClick(
    pdfPt: { xPt: number; yPt: number },
    screenPt: { x: number; y: number },
    pageIndex: number
  ): void {
    const currentPoints = this.editor.draftPolygonPoints();
    const currentPageIdx = this.editor.draftPolygonPageIndex();

    if (currentPageIdx !== null && currentPageIdx !== pageIndex) {
      this.cancelPolygonShape();
    }

    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (currentPoints.length >= 3 && page) {
      const startScreen = this.editor.transform.pdfPointToScreenPoint(currentPoints[0], page, this.editor.zoom());
      const dist = Math.hypot(screenPt.x - startScreen.x, screenPt.y - startScreen.y);
      if (dist <= 22) {
        this.finishPolygonShape();
        return;
      }
    }

    this.editor.draftPolygonPageIndex.set(pageIndex);
    this.editor.draftPolygonPoints.update(pts => [...pts, { xPt: pdfPt.xPt, yPt: pdfPt.yPt }]);
  }

  finishPolygonShape(): void {
    const currentPoints = this.editor.draftPolygonPoints();
    const pageIndex = this.editor.draftPolygonPageIndex();
    if (currentPoints.length < 3 || pageIndex === null) {
      return;
    }

    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const screenPoints = currentPoints.map(p => this.editor.transform.pdfPointToScreenPoint(p, page, this.editor.zoom()));
    const screenXs = screenPoints.map(p => p.x);
    const screenYs = screenPoints.map(p => p.y);
    const minScreenX = Math.min(...screenXs);
    const maxScreenX = Math.max(...screenXs);
    const minScreenY = Math.min(...screenYs);
    const maxScreenY = Math.max(...screenYs);

    const screenWidth = Math.max(20, maxScreenX - minScreenX);
    const screenHeight = Math.max(20, maxScreenY - minScreenY);

    const normalizedPoints = screenPoints.map(p => ({
      x: Math.round(((p.x - minScreenX) / screenWidth) * 100 * 10) / 10,
      y: Math.round(((p.y - minScreenY) / screenHeight) * 100 * 10) / 10
    }));

    const pdfRect = this.editor.transform.screenRectToPdfRect(
      { x: minScreenX, y: minScreenY, width: screenWidth, height: screenHeight },
      page,
      this.editor.zoom()
    );

    const newElement = this.editor.elementOps.createShapeElement(page, {
      shapeType: 'polygon',
      strokeColor: this.editor.strokeColor(),
      fillColor: this.editor.fillColor(),
      strokeWidth: this.editor.strokeWidth(),
      xPt: pdfRect.xPt,
      yPt: pdfRect.yPt,
      widthPt: pdfRect.widthPt,
      heightPt: pdfRect.heightPt,
      points: normalizedPoints
    });
    newElement.pageIndex = pageIndex;

    const cmd: Command = {
      description: 'Add Custom Polygon Shape',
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
    this.cancelPolygonShape();
  }

  cancelPolygonShape(): void {
    this.editor.draftPolygonPoints.set([]);
    this.editor.draftPolygonPageIndex.set(null);
    this.editor.draftPolygonCursor.set(null);
  }

  getPolygonPoints(el: ShapeEditElement): string {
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
    return pts.map(p => `${p.x},${p.y}`).join(' ');
  }

  getDraftScreenPoints(page: PageDimensions): Array<{ x: number; y: number }> {
    return this.editor.draftPolygonPoints().map(p =>
      this.editor.transform.pdfPointToScreenPoint(p, page, this.editor.zoom())
    );
  }

  getDraftPolylinePoints(page: PageDimensions): string {
    return this.getDraftScreenPoints(page).map(sp => `${sp.x},${sp.y}`).join(' ');
  }

  getDraftFirstScreenPoint(page: PageDimensions): { x: number; y: number } | null {
    const pts = this.getDraftScreenPoints(page);
    return pts.length > 0 ? pts[0] : null;
  }

  getDraftLastScreenPoint(page: PageDimensions): { x: number; y: number } | null {
    const pts = this.getDraftScreenPoints(page);
    return pts.length > 0 ? pts[pts.length - 1] : null;
  }

  isDraftCursorNearStart(page: PageDimensions): boolean {
    const start = this.getDraftFirstScreenPoint(page);
    const cursor = this.editor.draftPolygonCursor();
    if (!start || !cursor || this.editor.draftPolygonPoints().length < 2) return false;
    return Math.hypot(cursor.xScreen - start.x, cursor.yScreen - start.y) <= 22;
  }
}
