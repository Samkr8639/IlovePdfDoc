import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { EditPdfComponent } from './edit-pdf.component';
import { UploadConsentService } from '../../core/services/upload-consent.service';
import { ServerActionGuard } from '../../core/guards/server-action.guard';
import { OcrService } from './services/ocr.service';
import { TextFormattingService } from './services/text-formatting.service';
import { EditPdfOcrResult } from '@paperflow/contracts';
import { MemorySessionBackend } from './services/edit-session-store.service';
import { ShapeEditElement } from './models/document-model';

describe('EditPdfComponent Integration Tests', () => {
  let component: EditPdfComponent;
  let fixture: ComponentFixture<EditPdfComponent>;
  let uploadConsent: UploadConsentService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EditPdfComponent],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        UploadConsentService,
        ServerActionGuard,
        OcrService
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(EditPdfComponent);
    component = fixture.componentInstance;
    uploadConsent = TestBed.inject(UploadConsentService);
    fixture.detectChanges();
  });

  it('should initialize in "upload" viewMode with default tools', () => {
    expect(component).toBeTruthy();
    expect(component.viewMode()).toBe('upload');
    expect(component.activeTool()).toBe('select');
    expect(component.browserTools().length).toBe(9);
    expect(component.cloudTools().length).toBe(1);
    expect(component.cloudTools()[0].id).toBe('ocr');
  });

  it('should switch active tool and reset selection', () => {
    component.pointer.selectTool('text');
    expect(component.activeTool()).toBe('text');

    component.pointer.selectTool('ocr');
    expect(component.activeTool()).toBe('ocr');
  });

  it('should toggle and deselect active tool on re-click (including select tool)', () => {
    // 1. Initial tool is 'select'
    expect(component.activeTool()).toBe('select');

    // 2. Click 'select' tool while active -> should deselect to null
    component.pointer.selectTool('select');
    expect(component.activeTool()).toBeNull();

    // 3. Click 'select' tool again -> should select it
    component.pointer.selectTool('select');
    expect(component.activeTool()).toBe('select');

    // 4. Activate 'text' tool
    component.pointer.selectTool('text');
    expect(component.activeTool()).toBe('text');

    // 5. Click 'text' again -> should toggle / deselect to null
    component.pointer.selectTool('text');
    expect(component.activeTool()).toBeNull();

    // 6. Activate 'draw' tool
    component.pointer.selectTool('draw');
    expect(component.activeTool()).toBe('draw');

    // 7. Click 'draw' again -> should deselect to null
    component.pointer.selectTool('draw');
    expect(component.activeTool()).toBeNull();

    // 8. Activate 'shapes' tool with draft polygon points
    component.pointer.selectTool('shapes');
    expect(component.activeTool()).toBe('shapes');
    component.draftPolygonPoints.set([{ xPt: 10, yPt: 10 }, { xPt: 20, yPt: 20 }]);
    component.pointer.selectTool('shapes');
    expect(component.activeTool()).toBeNull();
    expect(component.draftPolygonPoints().length).toBe(0);

    // 9. When activeTool is null (deselected), tool features do not work
    const mockEl = { id: 'el-test', type: 'text', xPt: 50, yPt: 50, widthPt: 100, heightPt: 30 } as any;
    component.elements.set([mockEl]);
    component.selection.selectElement(mockEl);
    expect(component.selectedElementId()).toBeNull();

    // 10. Re-selecting 'select' tool re-enables element selection
    component.pointer.selectTool('select');
    expect(component.activeTool()).toBe('select');
    component.selection.selectElement(mockEl);
    expect(component.selectedElementId()).toBe('el-test');
  });

  it('validates OCR page ranges accurately', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 1, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 2, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    component.ocrPageRange.set('current');
    expect(component.textLayer.validateOcrPageRange()).toBe(true);

    component.ocrPageRange.set('all');
    expect(component.textLayer.validateOcrPageRange()).toBe(true);

    component.ocrPageRange.set('custom');
    component.ocrCustomRange.set('1-2');
    expect(component.textLayer.validateOcrPageRange()).toBe(true);

    component.ocrCustomRange.set('5-10'); // out of bounds
    expect(component.textLayer.validateOcrPageRange()).toBe(false);
    expect(component.ocrRangeError()).toContain('Valid pages are 1 to 3');

    component.ocrCustomRange.set('9');
    expect(component.textLayer.validateOcrPageRange()).toBe(false);
    expect(component.ocrRangeError()).toContain('out of bounds');
  });

  it('enforces maximum 3 languages selection', () => {
    component.ocrSelectedLanguages.set(['eng']);
    component.textLayer.toggleOcrLanguage('hin');
    expect(component.ocrSelectedLanguages()).toEqual(['eng', 'hin']);

    component.textLayer.toggleOcrLanguage('mar');
    expect(component.ocrSelectedLanguages()).toEqual(['eng', 'hin', 'mar']);

    // Attempt 4th language - should not add
    component.textLayer.toggleOcrLanguage('tam');
    expect(component.ocrSelectedLanguages().length).toBe(3);
    expect(component.ocrSelectedLanguages()).not.toContain('tam');
  });

  it('applies OCR searchable result as a single undoable command', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    const mockResult: EditPdfOcrResult = {
      jobId: 'test-job',
      language: 'eng',
      averageConfidence: 85,
      warnings: [],
      pages: [
        {
          index: 0,
          widthPt: 595,
          heightPt: 842,
          rotation: 0,
          lines: [
            {
              text: 'Quarterly Report',
              bbox: [50, 750, 200, 770],
              baselineY: 754,
              fontSizePt: 16,
              confidence: 95,
              words: [
                { text: 'Quarterly', bbox: [50, 750, 120, 770], confidence: 95 },
                { text: 'Report', bbox: [125, 750, 200, 770], confidence: 95 }
              ]
            }
          ]
        }
      ]
    };

    component.textLayer.applyOcrResultToEditor(mockResult, [0], 'searchable');

    expect(component.elements().length).toBe(1);
    expect(component.elements()[0].type).toBe('ocr-layer');
    expect(component.history.canUndo()).toBe(true);

    // Undo rolls back the OCR layer
    component.history.undo();
    expect(component.elements().length).toBe(0);
  });

  it('applies OCR editable mode with cover rectangle and editable text elements', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    const mockResult: EditPdfOcrResult = {
      jobId: 'test-job-2',
      language: 'eng',
      averageConfidence: 78,
      warnings: [],
      pages: [
        {
          index: 0,
          widthPt: 595,
          heightPt: 842,
          rotation: 0,
          lines: [
            {
              text: 'Revenue grew 18%',
              bbox: [60, 600, 220, 620],
              baselineY: 604,
              fontSizePt: 14,
              confidence: 55, // Low confidence word < 60
              words: [
                { text: 'Revenue', bbox: [60, 600, 110, 620], confidence: 55 },
                { text: 'grew', bbox: [115, 600, 150, 620], confidence: 92 },
                { text: '18%', bbox: [155, 600, 190, 620], confidence: 90 }
              ]
            }
          ]
        }
      ]
    };

    component.textLayer.applyOcrResultToEditor(mockResult, [0], 'editable');

    // Generates 1 cover whiteout + 1 text element
    expect(component.elements().length).toBe(2);
    expect(component.elements()[0].type).toBe('whiteout');
    expect(component.elements()[1].type).toBe('text');

    // Flags low confidence word
    expect(component.lowConfidenceReviewWords().length).toBe(1);
    expect(component.lowConfidenceReviewWords()[0].text).toBe('Revenue');

    // Undo rolls back both generated elements in one step
    component.history.undo();
    expect(component.elements().length).toBe(0);
  });

  it('supports selecting different shape types, stroke widths, and colors', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    component.pointer.selectTool('shapes');
    expect(component.activeTool()).toBe('shapes');

    component.shapes.setShapeType('circle');
    expect(component.shapeType()).toBe('circle');

    component.shapes.setStrokeWidth(4);
    expect(component.strokeWidth()).toBe(4);

    component.shapes.setStrokeColor('var(--pt-coral)');
    expect(component.strokeColor()).toBe('var(--pt-coral)');

    component.shapes.setFillColor('var(--pt-teal-50)');
    expect(component.fillColor()).toBe('var(--pt-teal-50)');

    // Add shape to page
    component.shapes.addShapeElement(150, 150);
    expect(component.elements().length).toBe(1);
    const addedShape = component.elements()[0] as any;
    expect(addedShape.type).toBe('shape');
    expect(addedShape.shapeType).toBe('circle');
    expect(addedShape.strokeWidth).toBe(4);
    expect(addedShape.strokeColor).toBe('var(--pt-coral)');
    expect(addedShape.fillColor).toBe('var(--pt-teal-50)');

    // Switch shape to arrow
    component.shapes.setShapeType('arrow');
    const updatedShape = component.elements()[0] as any;
    expect(updatedShape.shapeType).toBe('arrow');
  });

  it('supports duplicating and deleting selected elements', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    component.creators.addTextElement(100, 100);
    expect(component.elements().length).toBe(1);

    component.selection.duplicateSelectedElement();
    expect(component.elements().length).toBe(2);

    component.selection.deleteSelectedElement();
    expect(component.elements().length).toBe(1);

    component.selectedElementId.set(component.elements()[0].id);
    component.selection.deleteSelectedElement();
    expect(component.elements().length).toBe(0);
  });

  it('supports deleting selected shape with undo and redo history', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    component.shapes.addShapeElement(150, 150);
    expect(component.elements().length).toBe(1);
    expect(component.selectedElement()?.type).toBe('shape');

    component.selection.deleteSelectedElement();
    expect(component.elements().length).toBe(0);
    expect(component.selectedElementId()).toBeNull();

    // Undo restores the shape
    component.history.undo();
    expect(component.elements().length).toBe(1);
    expect(component.elements()[0].type).toBe('shape');

    // Redo re-deletes the shape
    component.history.redo();
    expect(component.elements().length).toBe(0);
  });

  it('centers shapes and signatures when placed without coordinates', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }
    ]);

    component.shapes.addShapeElement();
    const shape = component.elements()[0];
    expect(shape.xPt).toBe((600 - shape.widthPt) / 2);
    expect(shape.yPt).toBe((800 - shape.heightPt) / 2);
  });

  it('supports custom polygon shape point-to-point drawing and closure', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }
    ]);
    component.zoom.set(1);
    component.shapes.setShapeType('polygon');
    expect(component.shapeType()).toBe('polygon');

    // Plot point 1: (100, 700) in PDF coords -> screen coords (100, 100)
    component.shapes.handlePolygonCanvasClick({ xPt: 100, yPt: 700 }, { x: 100, y: 100 }, 0);
    expect(component.draftPolygonPoints().length).toBe(1);
    expect(component.draftPolygonPageIndex()).toBe(0);

    // Plot point 2: (200, 700) in PDF coords -> screen coords (200, 100)
    component.shapes.handlePolygonCanvasClick({ xPt: 200, yPt: 700 }, { x: 200, y: 100 }, 0);
    expect(component.draftPolygonPoints().length).toBe(2);

    // Plot point 3: (150, 600) in PDF coords -> screen coords (150, 200)
    component.shapes.handlePolygonCanvasClick({ xPt: 150, yPt: 600 }, { x: 150, y: 200 }, 0);
    expect(component.draftPolygonPoints().length).toBe(3);

    // Test cursor near start point (100, 100)
    component.draftPolygonCursor.set({ xScreen: 105, yScreen: 103 });
    expect(component.shapes.isDraftCursorNearStart(component.pages()[0])).toBe(true);

    // Click near start point to close shape
    component.shapes.handlePolygonCanvasClick({ xPt: 102, yPt: 698 }, { x: 102, y: 102 }, 0);

    // Shape should be created and draft cleared
    expect(component.draftPolygonPoints().length).toBe(0);
    expect(component.draftPolygonPageIndex()).toBeNull();
    expect(component.elements().length).toBe(1);

    const polygonEl = component.elements()[0] as ShapeEditElement;
    expect(polygonEl.type).toBe('shape');
    expect(polygonEl.shapeType).toBe('polygon');
    expect(polygonEl.points?.length).toBe(3);
    expect(component.activeTool()).toBe('select');
    expect(component.selectedElementId()).toBe(polygonEl.id);

    // Undo removes the shape
    component.history.undo();
    expect(component.elements().length).toBe(0);

    // Redo restores the shape
    component.history.redo();
    expect(component.elements().length).toBe(1);
  });

  it('supports double-click or cancel when creating custom polygon shapes', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }
    ]);
    component.shapes.setShapeType('polygon');
    component.activeTool.set('shapes');

    // Plot 3 points
    component.shapes.handlePolygonCanvasClick({ xPt: 50, yPt: 750 }, { x: 50, y: 50 }, 0);
    component.shapes.handlePolygonCanvasClick({ xPt: 150, yPt: 750 }, { x: 150, y: 50 }, 0);
    component.shapes.handlePolygonCanvasClick({ xPt: 100, yPt: 650 }, { x: 100, y: 150 }, 0);
    expect(component.draftPolygonPoints().length).toBe(3);

    // Double click to finish
    component.pointer.onPageDblClick(0, new MouseEvent('dblclick'));
    expect(component.draftPolygonPoints().length).toBe(0);
    expect(component.elements().length).toBe(1);
    expect((component.elements()[0] as ShapeEditElement).shapeType).toBe('polygon');

    // Test cancelling
    component.shapes.setShapeType('polygon');
    component.shapes.handlePolygonCanvasClick({ xPt: 10, yPt: 10 }, { x: 10, y: 10 }, 0);
    expect(component.draftPolygonPoints().length).toBe(1);
    component.shapes.cancelPolygonShape();
    expect(component.draftPolygonPoints().length).toBe(0);
    expect(component.draftPolygonPageIndex()).toBeNull();
  });

  it('handles Google Drive and Dropbox external openers safely', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    component.files.openGoogleDrive();
    expect(openSpy).toHaveBeenCalledWith('https://drive.google.com/', '_blank', 'noopener,noreferrer');

    component.files.openDropbox();
    expect(openSpy).toHaveBeenCalledWith('https://www.dropbox.com/home', '_blank', 'noopener,noreferrer');

    openSpy.mockRestore();
  });

  it('supports rotating and deleting specific pages with undo history', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 1, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    // Rotate page 1 (second page)
    component.pageOps.rotatePage(1);
    expect(component.pages()[1].rotation).toBe(90);

    // Undo rotation
    component.history.undo();
    expect(component.pages()[1].rotation).toBe(0);

    // Delete page 0
    component.pageOps.deletePage(0);
    expect(component.pages().length).toBe(1);
    expect(component.pages()[0].pageIndex).toBe(0);

    // Cannot delete the only remaining page
    component.pageOps.deletePage(0);
    expect(component.pages().length).toBe(1);
    expect(component.errorMessage()).toContain('at least one page');
  });

  it('generates smooth midpoint quadratic bezier splines for drawing', () => {
    // 0 or 1 point
    expect(component.strokes.screenPointsToSmoothSvgPath([])).toBe('');
    expect(component.strokes.screenPointsToSmoothSvgPath([{ x: 10, y: 20 }])).toContain('M 10 20 L 10.1 20.1');

    // 2 points
    expect(component.strokes.screenPointsToSmoothSvgPath([{ x: 0, y: 0 }, { x: 50, y: 50 }])).toBe('M 0 0 L 50 50');

    // 3+ points generates quadratic bezier Q commands
    const points = [
      { x: 10, y: 10 },
      { x: 20, y: 30 },
      { x: 40, y: 50 }
    ];
    const path = component.strokes.screenPointsToSmoothSvgPath(points);
    expect(path).toContain('M 10 10');
    expect(path).toContain('Q 20 30');

    // getDrawPath for DrawEditElement
    const drawEl: any = {
      id: 'draw-1',
      type: 'draw',
      xPt: 10,
      yPt: 10,
      widthPt: 50,
      heightPt: 50,
      points: [
        { xPt: 10, yPt: 50 },
        { xPt: 25, yPt: 35 },
        { xPt: 60, yPt: 10 }
      ]
    };
    const elPath = component.getDrawPath(drawEl);
    expect(elPath).toContain('M');
    expect(elPath).toContain('Q');
  });

  it('supports signature studio with cursive font styling and live property updates', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    component.signatureText.set('Sameer Kumar');
    component.signatureFont.set("'Caveat', cursive");
    component.signatureColor.set('var(--pt-teal-700)');
    component.signatureSize.set(34);

    component.creators.addSignatureElement(100, 200);

    expect(component.elements().length).toBe(1);
    const signEl = component.elements()[0] as any;
    expect(signEl.type).toBe('sign');
    expect(signEl.signatureText).toBe('Sameer Kumar');
    expect(signEl.fontFamily).toBe("'Caveat', cursive");
    expect(signEl.color).toBe('var(--pt-teal-700)');
    expect(signEl.fontSizePt).toBe(34);

    // Live update signature font and color while selected
    component.creators.setSignatureFont("'Great Vibes', cursive");
    const updatedSign = component.elements()[0] as any;
    expect(updatedSign.fontFamily).toBe("'Great Vibes', cursive");

    component.creators.setSignatureText('S. Kumar');
    expect((component.elements()[0] as any).signatureText).toBe('S. Kumar');

    // Undo should revert
    component.history.undo();
    expect((component.elements()[0] as any).signatureText).toBe('Sameer Kumar');
  });

  it('supports in-place text styles: underline, alignment, and formatting', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    component.creators.addTextElement(80, 120);
    const textEl = component.elements()[0] as any;
    expect(textEl.type).toBe('text');

    component.textStyle.toggleTextUnderline();
    expect((component.elements()[0] as any).underline).toBe(true);

    component.textStyle.toggleTextStrikeout();
    expect((component.elements()[0] as any).strikeout).toBe(true);
    expect(component.isTextStrikeout()).toBe(true);

    component.textStyle.setTextAlign('center');
    expect((component.elements()[0] as any).align).toBe('center');

    component.textStyle.setTextFont('Calibri');
    expect((component.elements()[0] as any).fontFamily).toBe('Calibri');

    component.textStyle.setTextSize(22);
    expect((component.elements()[0] as any).fontSizePt).toBe(22);

    component.textStyle.setTextColor('#e05d44');
    expect((component.elements()[0] as any).color).toBe('#e05d44');
  });

  it('applies inline color to selected word or text range', () => {
    component.elements.set([
      {
        id: 't-inline-col',
        pageIndex: 0,
        type: 'text',
        xPt: 10,
        yPt: 10,
        widthPt: 100,
        heightPt: 20,
        fontFamily: 'Inter',
        fontSizePt: 12,
        color: '#14213D',
        text: 'Hello World',
        html: 'Hello World'
      } as any
    ]);
    component.selectedElementId.set('t-inline-col');

    const textFormatting = TestBed.inject(TextFormattingService);
    vi.spyOn(textFormatting, 'applyInlineColor').mockReturnValue({
      handled: true,
      updatedRange: null
    });

    component.textStyle.setTextColor('var(--pt-teal-700)');
    expect(textFormatting.applyInlineColor).toHaveBeenCalledWith('#0F766E', expect.anything(), null);
    expect(component.textColor()).toBe('var(--pt-teal-700)');
  });

  it('extracts digital PDF text and creates in-place editable lines with makePageTextEditable', async () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    // Mock cached PDF.js document
    (component as any).cachedPdfDoc = {
      getPage: vi.fn().mockResolvedValue({
        getTextContent: vi.fn().mockResolvedValue({
          items: [
            { str: 'SAMEER KUMAR', transform: [16, 0, 0, 16, 50, 750], width: 140, height: 16 },
            { str: 'Frontend Developer', transform: [12, 0, 0, 12, 50, 730], width: 120, height: 12 }
          ]
        })
      })
    };

    await component.textLayer.makePageTextEditable();

    expect(component.editorMode()).toBe('edit');
    // Generates clean in-place text elements (2 lines) without obscuring original PDF
    expect(component.elements().length).toBe(2);

    const textElements = component.elements().filter(e => e.type === 'text') as any[];
    expect(textElements.length).toBe(2);
    expect(textElements[0].text).toBe('SAMEER KUMAR');
    expect(textElements[0].isPageTextLine).toBe(true);
    expect(textElements[0].isEdited).toBe(false);
    expect(textElements[1].text).toBe('Frontend Developer');
    expect(textElements[1].isPageTextLine).toBe(true);
    expect(textElements[1].isEdited).toBe(false);

    // Can undo all extracted text lines in 1 step
    component.history.undo();
    expect(component.elements().length).toBe(0);
  });

  it('navigates pages smoothly on mouse wheel scroll and updates current page', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 1, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 2, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);
    component.currentPageIndex.set(0);

    // Mock canvasViewport element
    const mockViewport = {
      scrollTop: 100,
      scrollHeight: 100,
      clientHeight: 100
    };
    component.canvasViewportRef = { nativeElement: mockViewport as unknown as HTMLElement };

    // Scrolling down when at bottom triggers next page
    const wheelDown = {
      deltaY: 100,
      ctrlKey: false,
      metaKey: false,
      preventDefault: vi.fn()
    };

    component.viewport.onViewportWheel(wheelDown as unknown as WheelEvent);
    expect(component.currentPageIndex()).toBe(1);

    // Scrolling up when at top triggers previous page
    (component as any).isPageSwitching = false;
    (component as any).wheelAccumulator = 0;
    mockViewport.scrollTop = 0;
    const wheelUp = {
      deltaY: -100,
      ctrlKey: false,
      metaKey: false,
      preventDefault: vi.fn()
    };

    component.viewport.onViewportWheel(wheelUp as unknown as WheelEvent);
    expect(component.currentPageIndex()).toBe(0);
  });

  it('supports zoom on ctrl+wheel', () => {
    const zoomInSpy = vi.spyOn(component.viewport, 'zoomIn');
    const zoomOutSpy = vi.spyOn(component.viewport, 'zoomOut');

    const ctrlWheelUp = { deltaY: -50, ctrlKey: true, metaKey: false, preventDefault: vi.fn() };
    component.viewport.onViewportWheel(ctrlWheelUp as unknown as WheelEvent);
    expect(zoomInSpy).toHaveBeenCalled();

    const ctrlWheelDown = { deltaY: 50, ctrlKey: true, metaKey: false, preventDefault: vi.fn() };
    component.viewport.onViewportWheel(ctrlWheelDown as unknown as WheelEvent);
    expect(zoomOutSpy).toHaveBeenCalled();
  });

  it('wires zoom in, zoom out, and reset zoom to top nav bar', () => {
    const zoomInSpy = vi.spyOn(component.viewport, 'zoomIn');
    const zoomOutSpy = vi.spyOn(component.viewport, 'zoomOut');
    const resetZoomSpy = vi.spyOn(component.viewport, 'resetZoom');

    component.viewMode.set('editor');
    fixture.detectChanges();

    const topNav = fixture.debugElement.nativeElement.querySelector('app-edit-pdf-top-nav');
    expect(topNav).toBeTruthy();

    const zoomGroup = topNav.querySelector('.toolbar-zoom-group');
    expect(zoomGroup).toBeTruthy();

    const zoomOutBtn = zoomGroup.querySelector('button[aria-label="Zoom out"]');
    const zoomInBtn = zoomGroup.querySelector('button[aria-label="Zoom in"]');
    const fitBtn = zoomGroup.querySelector('.btn-fit-text');

    expect(zoomOutBtn).toBeTruthy();
    expect(zoomInBtn).toBeTruthy();
    expect(fitBtn).toBeTruthy();

    zoomInBtn.click();
    expect(zoomInSpy).toHaveBeenCalled();

    zoomOutBtn.click();
    expect(zoomOutSpy).toHaveBeenCalled();

    fitBtn.click();
    expect(resetZoomSpy).toHaveBeenCalled();
  });

  it('supports PageDown and PageUp keys for page navigation', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 1, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);
    component.currentPageIndex.set(0);

    const target = document.createElement('div');
    const pageDownEvent = { key: 'PageDown', target, preventDefault: vi.fn() };
    component.onKeydown(pageDownEvent as unknown as KeyboardEvent);
    expect(component.currentPageIndex()).toBe(1);

    const pageUpEvent = { key: 'PageUp', target, preventDefault: vi.fn() };
    component.onKeydown(pageUpEvent as unknown as KeyboardEvent);
    expect(component.currentPageIndex()).toBe(0);
  });

  it('does not delete the text element when Backspace or Delete is pressed while editing text', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }]);
    component.creators.addTextElement(100, 100);
    const textElId = component.selectedElementId()!;
    expect(component.elements().length).toBe(1);

    // Target is a contenteditable div
    const editableDiv = document.createElement('div');
    editableDiv.className = 'canvas-text-area';
    editableDiv.contentEditable = 'true';

    const backspaceEvent = { key: 'Backspace', target: editableDiv, preventDefault: vi.fn() };
    component.onKeydown(backspaceEvent as unknown as KeyboardEvent);

    expect(backspaceEvent.preventDefault).not.toHaveBeenCalled();
    expect(component.elements().length).toBe(1);
    expect(component.elements()[0].id).toBe(textElId);

    // When target is not an editor (e.g. document body or canvas wrapper), element should be deleted
    const normalDiv = document.createElement('div');
    const deleteElementEvent = { key: 'Delete', target: normalDiv, preventDefault: vi.fn() };
    component.onKeydown(deleteElementEvent as unknown as KeyboardEvent);

    expect(deleteElementEvent.preventDefault).toHaveBeenCalled();
    expect(component.elements().length).toBe(0);
  });

  it('extracts digital PDF text across ALL pages in multi-page document with makePageTextEditable', async () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 1, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    (component as any).cachedPdfDoc = {
      getPage: vi.fn((pageNum: number) => {
        if (pageNum === 1) {
          return Promise.resolve({
            getTextContent: vi.fn().mockResolvedValue({
              items: [
                { str: 'Page 1 Header', transform: [14, 0, 0, 14, 50, 750], width: 120, height: 14 }
              ]
            })
          });
        } else {
          return Promise.resolve({
            getTextContent: vi.fn().mockResolvedValue({
              items: [
                { str: 'Page 2 Content', transform: [12, 0, 0, 12, 50, 700], width: 110, height: 12 }
              ]
            })
          });
        }
      })
    };

    await component.textLayer.makePageTextEditable();

    expect(component.editorMode()).toBe('edit');
    expect(component.elements().length).toBe(2);

    const page0Els = component.getElementsByPage(0);
    const page1Els = component.getElementsByPage(1);

    expect(page0Els.length).toBe(1);
    expect((page0Els[0] as any).text).toBe('Page 1 Header');
    expect(page0Els[0].pageIndex).toBe(0);

    expect(page1Els.length).toBe(1);
    expect((page1Els[0] as any).text).toBe('Page 2 Content');
    expect(page1Els[0].pageIndex).toBe(1);
  });

  it('allows adding annotations directly to any page across multi-page document', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 1, widthPt: 595, heightPt: 842, rotation: 0 },
      { pageIndex: 2, widthPt: 595, heightPt: 842, rotation: 0 }
    ]);

    component.shapes.addShapeElement(100, 100, 1);
    component.creators.addTextElement(120, 120, 2);

    const p1Shapes = component.getElementsByPage(1);
    expect(p1Shapes.length).toBe(1);
    expect(p1Shapes[0].type).toBe('shape');
    expect(p1Shapes[0].pageIndex).toBe(1);

    const p2Texts = component.getElementsByPage(2);
    expect(p2Texts.length).toBe(1);
    expect(p2Texts[0].type).toBe('text');
    expect(p2Texts[0].pageIndex).toBe(2);

    // Selecting element on page 2 updates current page index
    component.selection.selectElement(p2Texts[0]);
    expect(component.currentPageIndex()).toBe(2);
  });

  it('records move element as an undoable command in history and restores position on undo', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }]);
    component.zoom.set(1.0);
    component.pointer.selectTool('select');
    component.shapes.addShapeElement(100, 100, 0);

    const el = component.elements()[0];
    expect(el.xPt).toBe(100);
    expect(el.yPt).toBe(100);

    // Simulate mouse down on element
    component.pointer.onElementMouseDown(el, { clientX: 200, clientY: 200, stopPropagation: vi.fn() } as unknown as MouseEvent);

    // Simulate drag movement
    component.onWindowMouseMove({ clientX: 250, clientY: 230 } as unknown as MouseEvent);
    expect(component.elements()[0].xPt).toBe(150);

    // Simulate mouse release
    component.onWindowMouseUp();

    // Verify final moved position
    expect(component.elements()[0].xPt).toBe(150);

    // Undoing should move element back to (100, 100)
    expect(component.history.canUndo()).toBe(true);
    component.history.undo();
    expect(component.elements()[0].xPt).toBe(100);
    expect(component.elements()[0].yPt).toBe(100);
  });

  it('allows resizing element with handles and records resize in history', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }]);
    component.pointer.selectTool('select');
    component.shapes.addShapeElement(100, 100, 0);

    const el = component.elements()[0];
    const initialWidth = el.widthPt;
    const initialHeight = el.heightPt;

    // Simulate mousedown on 'se' (southeast) handle
    component.pointer.onResizeHandleMouseDown(
      el,
      'se',
      { clientX: 300, clientY: 300, stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as MouseEvent
    );

    // Simulate dragging 40px right and 30px down
    component.onWindowMouseMove({ clientX: 340, clientY: 330 } as unknown as MouseEvent);
    expect(component.elements()[0].widthPt).toBeGreaterThan(initialWidth);

    // Release mouse
    component.onWindowMouseUp();

    // Verify undo restores original dimensions
    component.history.undo();
    expect(component.elements()[0].widthPt).toBe(initialWidth);
    expect(component.elements()[0].heightPt).toBe(initialHeight);
  });

  it('supports custom color selection for highlight tool and updates selected highlight elements', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }]);
    component.pointer.selectTool('highlight');

    // Default preset is amber
    expect(component.highlightColor()).toBe('var(--pt-amber)');
    expect(component.strokes.isHighlightCustomActive()).toBe(false);

    // Set custom hex color
    component.strokes.setHighlightColor('#10B981');
    expect(component.highlightColor()).toBe('#10B981');
    expect(component.highlightCustomColor()).toBe('#10B981');
    expect(component.strokes.isHighlightCustomActive()).toBe(true);

    // Adding highlight element uses custom color
    component.strokes.addHighlightElement(50, 50, 0);
    const hl = component.elements()[0] as any;
    expect(hl.type).toBe('highlight');
    expect(hl.color).toBe('#10B981');
    expect(hl.opacity).toBe(0.35);

    // Updating highlight color while selected changes element and records undo
    component.strokes.setHighlightColor('#8B5CF6');
    expect((component.elements()[0] as any).color).toBe('#8B5CF6');

    component.strokes.setHighlightOpacity(0.5);
    expect((component.elements()[0] as any).opacity).toBe(0.5);

    component.history.undo();
    expect((component.elements()[0] as any).opacity).toBe(0.35);

    component.history.undo();
    expect((component.elements()[0] as any).color).toBe('#10B981');

    // Selecting an existing highlight element syncs its color and opacity
    component.selection.selectElement({
      id: 'hl-test',
      type: 'highlight',
      pageIndex: 0,
      xPt: 10,
      yPt: 10,
      widthPt: 50,
      heightPt: 20,
      color: '#EC4899',
      opacity: 0.25
    } as any);

    expect(component.highlightColor()).toBe('#EC4899');
    expect(component.highlightCustomColor()).toBe('#EC4899');
    expect(component.highlightOpacity()).toBe(0.25);
    expect(component.strokes.isHighlightCustomActive()).toBe(true);
  });

  it('supports custom ink color selection for signature tool and updates selected signature elements', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }]);
    component.pointer.selectTool('sign');

    // Default ink color is navy
    expect(component.signatureColor()).toBe('var(--pt-navy)');
    expect(component.creators.isSignatureCustomActive()).toBe(false);

    // Set custom hex color
    component.creators.setSignatureColor('#2563EB');
    expect(component.signatureColor()).toBe('#2563EB');
    expect(component.signatureCustomColor()).toBe('#2563EB');
    expect(component.creators.isSignatureCustomActive()).toBe(true);

    // Adding signature element uses custom ink color
    component.creators.addSignatureElement();
    const signEl = component.elements()[0] as any;
    expect(signEl.type).toBe('sign');
    expect(signEl.color).toBe('#2563EB');

    // Updating signature color while selected changes element and records undo
    component.creators.setSignatureColor('#7C3AED');
    expect((component.elements()[0] as any).color).toBe('#7C3AED');

    component.history.undo();
    expect((component.elements()[0] as any).color).toBe('#2563EB');

    // Selecting an existing signature element with custom color syncs the signals
    component.selection.selectElement({
      id: 'sign-test',
      type: 'sign',
      pageIndex: 0,
      xPt: 10,
      yPt: 10,
      widthPt: 140,
      heightPt: 40,
      color: '#059669',
      fontSizePt: 26,
      signatureText: 'Jane Smith'
    } as any);

    expect(component.signatureColor()).toBe('#059669');
    expect(component.signatureCustomColor()).toBe('#059669');
    expect(component.creators.isSignatureCustomActive()).toBe(true);
  });

  it('supports embedding and removing links on selected text with undo/redo history', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }]);
    component.pointer.selectTool('text');
    component.creators.addTextElement(100, 100, 0);

    const el = component.elements()[0] as any;
    expect(el.type).toBe('text');

    // Toggle link input popover
    expect(component.showTextLinkInput()).toBe(false);
    component.textStyle.toggleTextLinkInput();
    expect(component.showTextLinkInput()).toBe(true);

    // Apply link with missing protocol - auto prefixes https://
    component.textStyle.applyTextLink('github.com');
    expect(component.showTextLinkInput()).toBe(false);
    expect(component.isTextLinked()).toBe(true);

    const updatedEl = component.elements()[0] as any;
    expect(updatedEl.linkUrl).toBe('https://github.com');
    expect(updatedEl.html).toContain('href="https://github.com"');

    // Remove link
    component.textStyle.removeTextLink();
    expect(component.isTextLinked()).toBe(false);
    const unlinkedEl = component.elements()[0] as any;
    expect(unlinkedEl.linkUrl).toBeUndefined();
    expect(unlinkedEl.html).not.toContain('href=');

    // Undo restores the embedded link
    expect(component.history.canUndo()).toBe(true);
    component.history.undo();
    const restoredEl = component.elements()[0] as any;
    expect(restoredEl.linkUrl).toBe('https://github.com');
    expect(restoredEl.html).toContain('href="https://github.com"');
  });

  it('supports rotating selected element with drag handle and 90-degree step', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }]);
    component.pointer.selectTool('select');
    component.shapes.addShapeElement(100, 100, 0);

    const el = component.elements()[0];
    expect(el.rotation).toBeUndefined();

    // Rotate by 90 degrees
    component.pointer.rotateSelectedElement(90);
    expect(component.elements()[0].rotation).toBe(90);

    // Rotate again by 90 degrees -> 180
    component.pointer.rotateSelectedElement(90);
    expect(component.elements()[0].rotation).toBe(180);

    // Undo rotation
    component.history.undo();
    expect(component.elements()[0].rotation).toBe(90);

    // Redo rotation
    component.history.redo();
    expect(component.elements()[0].rotation).toBe(180);
  });
  it('decrements pageIndex of elements on subsequent pages when a page is deleted', () => {
    component.pages.set([
      { pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 },
      { pageIndex: 1, widthPt: 600, heightPt: 800, rotation: 0 },
      { pageIndex: 2, widthPt: 600, heightPt: 800, rotation: 0 }
    ]);
    component.elements.set([
      { id: 'el-p0', pageIndex: 0, type: 'shape', xPt: 50, yPt: 50, widthPt: 100, heightPt: 50, shapeType: 'rectangle', strokeColor: '#000000', fillColor: '#ffffff', strokeWidth: 1 },
      { id: 'el-p1', pageIndex: 1, type: 'shape', xPt: 50, yPt: 50, widthPt: 100, heightPt: 50, shapeType: 'rectangle', strokeColor: '#000000', fillColor: '#ffffff', strokeWidth: 1 },
      { id: 'el-p2', pageIndex: 2, type: 'shape', xPt: 50, yPt: 50, widthPt: 100, heightPt: 50, shapeType: 'rectangle', strokeColor: '#000000', fillColor: '#ffffff', strokeWidth: 1 }
    ]);

    component.pageOps.deletePage(1);

    expect(component.pages().length).toBe(2);
    expect(component.pages()[0].pageIndex).toBe(0);
    expect(component.pages()[1].pageIndex).toBe(1);

    const remainingElements = component.elements();
    expect(remainingElements.length).toBe(2);
    expect(remainingElements.find(e => e.id === 'el-p0')?.pageIndex).toBe(0);
    expect(remainingElements.find(e => e.id === 'el-p2')?.pageIndex).toBe(1);

    component.history.undo();
    expect(component.pages().length).toBe(3);
    expect(component.elements().length).toBe(3);
    expect(component.elements().find(e => e.id === 'el-p2')?.pageIndex).toBe(2);
  });

  it('cancels draft polygon shape when switching to a different tool', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }]);
    component.activeTool.set('shapes');
    component.shapeType.set('polygon');
    component.draftPolygonPageIndex.set(0);
    component.draftPolygonPoints.set([{ xPt: 10, yPt: 10 }, { xPt: 50, yPt: 50 }]);

    expect(component.draftPolygonPoints().length).toBe(2);

    component.pointer.selectTool('text');
    expect(component.activeTool()).toBe('text');
    expect(component.draftPolygonPoints().length).toBe(0);
  });

  it('nudges single selected element by dx and dy with arrow keys', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }]);
    component.elements.set([
      { id: 'nudge-me', pageIndex: 0, type: 'shape', xPt: 100, yPt: 200, widthPt: 50, heightPt: 50, shapeType: 'rectangle', strokeColor: '#000000', fillColor: '#ffffff', strokeWidth: 1 }
    ]);
    component.selectedElementId.set('nudge-me');

    const arrowRightEvent = new KeyboardEvent('keydown', { key: 'ArrowRight' });
    component.onKeydown(arrowRightEvent);
    expect(component.elements()[0].xPt).toBe(101);

    const arrowUpShift = new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true });
    component.onKeydown(arrowUpShift);
    expect(component.elements()[0].yPt).toBe(210);
  });

  it('does not trigger canvas undo when Ctrl+Z is pressed inside an input field', () => {
    component.pages.set([{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }]);
    component.elements.set([]);
    component.shapes.addShapeElement(10, 10, 0);
    expect(component.history.canUndo()).toBe(true);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    const inputEvent = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true });
    Object.defineProperty(inputEvent, 'target', { value: input });
    component.onKeydown(inputEvent);

    expect(component.elements().length).toBe(1);
    document.body.removeChild(input);
  });

  it('repairs mojibake file names in displayFileName', () => {
    component.currentFileName.set('Auction Portal \u00e0 Impulse Decision.pdf');
    expect(component.displayFileName()).toBe('Auction Portal \u2013 Impulse Decision.pdf');
  });

  it('prompts and resets document state when changeFile is called', () => {
    component.viewMode.set('editor');
    component.pages.set([{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }]);
    component.elements.set([]);
    component.shapes.addShapeElement(10, 10, 0);
    expect(component.elements().length).toBe(1);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    component.files.changeFile();
    expect(component.viewMode()).toBe('editor');
    expect(component.elements().length).toBe(1);

    confirmSpy.mockReturnValue(true);
    component.files.changeFile();
    expect(component.viewMode()).toBe('upload');
    expect(component.elements().length).toBe(0);
    expect(component.pages().length).toBe(0);
  });

  describe('Guided Tour Integration', () => {
    it('defines authoritative tour steps covering all major controls in edit-pdf', () => {
      const stepIds = component.EDIT_PDF_TOUR_STEPS.map(s => s.id);
      expect(stepIds).toEqual([
        'step-doc-info',
        'step-history',
        'step-mode-toggle',
        'step-zoom-controls',
        'step-thumbnails',
        'step-canvas-viewport',
        'step-tools-grid',
        'step-properties-panel',
        'step-save-download'
      ]);
    });

    it('launches editor tour when startGuidedTour is called in editor mode', () => {
      component.viewMode.set('editor');
      const startSpy = vi.spyOn(component.guidedTourService, 'startTour');

      component.startGuidedTour(true);

      expect(startSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          tourId: 'edit-pdf',
          force: true
        })
      );
    });

    it('does not launch tour when in upload mode', () => {
      component.viewMode.set('upload');
      const startSpy = vi.spyOn(component.guidedTourService, 'startTour');

      component.startGuidedTour(true);

      expect(startSpy).not.toHaveBeenCalled();
    });

    it('does not trigger tour on upload screen during ngOnInit', () => {
      vi.useFakeTimers();
      const startSpy = vi.spyOn(component, 'startGuidedTour');

      component.viewMode.set('upload');
      component.ngOnInit();
      vi.advanceTimersByTime(2000);

      expect(startSpy).not.toHaveBeenCalled();
      vi.useRealTimers();
    });

    it('replays tour when Help button is clicked in top nav', () => {
      component.viewMode.set('editor');
      fixture.detectChanges();

      const startSpy = vi.spyOn(component, 'startGuidedTour');
      const topNav = fixture.debugElement.nativeElement.querySelector('app-edit-pdf-top-nav');
      expect(topNav).toBeTruthy();

      const helpBtn = topNav.querySelector('.btn-help-tour');
      expect(helpBtn).toBeTruthy();

      helpBtn.click();
      expect(startSpy).toHaveBeenCalledWith(true);
    });

    it('handles actionBeforeStep callbacks in tour steps properly', () => {
      const thumbStep = component.EDIT_PDF_TOUR_STEPS.find(s => s.id === 'step-thumbnails');
      expect(thumbStep).toBeDefined();

      component.isLeftSidebarCollapsed.set(true);
      thumbStep?.actionBeforeStep?.();
      expect(component.isLeftSidebarCollapsed()).toBe(false);

      const toolsStep = component.EDIT_PDF_TOUR_STEPS.find(s => s.id === 'step-tools-grid');
      expect(toolsStep).toBeDefined();
    });
  });

  describe('Upload count and size limits', () => {
    it('rejects multi-file drops and oversized PDFs/images before reading buffers', async () => {
      const f1 = new File(['%PDF-1.7'], 'one.pdf', { type: 'application/pdf' });
      const f2 = new File(['%PDF-1.7'], 'two.pdf', { type: 'application/pdf' });

      await component.files.onFilesSelected([f1, f2]);
      expect(component.errorMessage()).toContain('Only 1 PDF file');
      expect(component.viewMode()).toBe('upload');

      const hugePdf = new File(['%PDF-1.7'], 'huge.pdf', { type: 'application/pdf' });
      Object.defineProperty(hugePdf, 'size', { value: 55 * 1024 * 1024 });
      await component.files.onFilesSelected([hugePdf]);
      expect(component.errorMessage()).toContain('50 MB');
      expect(component.viewMode()).toBe('upload');

      const hugeImg = new File(['png'], 'huge.png', { type: 'image/png' });
      Object.defineProperty(hugeImg, 'size', { value: 12 * 1024 * 1024 });
      component.images.onImageFileSelected({ target: { files: [hugeImg], value: 'huge.png' } } as unknown as Event);
      expect(component.errorMessage()).toContain('10 MB');
    });
  });

  describe('changeFile safety & cleanup', () => {
    it('blocks changeFile while export is in progress and clears draft/error signals when idle', () => {
      component.viewMode.set('editor');
      component.errorMessage.set('Stale error');
      component.draftPolygonPoints.set([{ xPt: 10, yPt: 20 }]);
      component.showTextLinkInput.set(true);
      component.isExporting.set(true);

      component.files.changeFile();
      expect(component.viewMode()).toBe('editor');

      component.isExporting.set(false);
      component.files.changeFile();
      expect(component.viewMode()).toBe('upload');
      expect(component.errorMessage()).toBeNull();
      expect(component.draftPolygonPoints()).toEqual([]);
      expect(component.showTextLinkInput()).toBe(false);
    });
  });

  describe('Edit PDF tool consistency fixes', () => {
    it('renders OCR tool button in ToolsGrid and activates ocr panel when clicked', () => {
      component.viewMode.set('editor');
      fixture.detectChanges();

      const ocrBtn = fixture.nativeElement.querySelector('button[aria-label="OCR text recognition tool"]');
      expect(ocrBtn).toBeTruthy();
      ocrBtn.click();
      fixture.detectChanges();

      expect(component.activeTool()).toBe('ocr');
      expect(fixture.nativeElement.querySelector('app-ocr-panel')).toBeTruthy();
    });

    it('does not mark extracted page text line as edited or paint whiteout merely on selectElement()', () => {
      component.viewMode.set('editor');
      component.editorMode.set('edit');
      const lineEl = {
        id: 'line-1',
        pageIndex: 0,
        type: 'text',
        xPt: 50,
        yPt: 700,
        widthPt: 120,
        heightPt: 16,
        text: 'SUMMARY',
        fontFamily: 'Inter',
        fontSizePt: 10.5,
        color: 'var(--pt-navy)',
        isPageTextLine: true,
        isEdited: false
      } as any;
      component.elements.set([lineEl]);
      const whiteoutSpy = vi.spyOn(component.painting, 'whiteoutOriginalTextOnCanvas');

      component.selection.selectElement(lineEl);

      expect(lineEl.isEdited).toBe(false);
      expect(whiteoutSpy).not.toHaveBeenCalled();
      expect(component.visibleUserAnnotationCount()).toBe(0);
    });

    it('normalizes bare domains for Link elements, blocks unsafe schemes, and updates Draw points on drag', () => {
      component.pages.set([{ pageIndex: 0, sourcePageIndex: 0, widthPt: 595, heightPt: 842, rotation: 0 }]);
      component.linkUrl.set('example.com');
      component.creators.addLinkElement(80, 120, 0);
      expect((component.elements()[0] as any).url).toBe('https://example.com');

      component.linkUrl.set('javascript:alert(1)');
      component.creators.addLinkElement(80, 140, 0);
      expect(component.errorMessage()).toContain('valid web URL');

      // Dragging Draw element shifts points in sync
      const drawEl = {
        id: 'draw-move-1',
        pageIndex: 0,
        type: 'draw',
        xPt: 10,
        yPt: 20,
        widthPt: 40,
        heightPt: 30,
        points: [{ xPt: 10, yPt: 20 }, { xPt: 50, yPt: 50 }],
        strokeColor: 'var(--pt-teal-700)',
        strokeWidth: 2
      } as any;
      component.elements.set([drawEl]);
      component.activeTool.set('select');
      component.pointer.onElementMouseDown(drawEl, { clientX: 0, clientY: 0, stopPropagation: vi.fn() } as any);
      component.onWindowMouseMove({ clientX: 20 * component.zoom(), clientY: -10 * component.zoom() } as any);
      component.onWindowMouseUp();

      const moved = component.elements().find(e => e.id === 'draw-move-1') as any;
      expect(moved.xPt).toBe(30);
      expect(moved.yPt).toBe(30);
      expect(moved.points).toEqual([{ xPt: 30, yPt: 30 }, { xPt: 70, yPt: 60 }]);
    });
  });

  describe('Multi-select', () => {
    const box = (id: string, xPt: number) =>
      ({ id, pageIndex: 0, type: 'whiteout', xPt, yPt: 10, widthPt: 20, heightPt: 10, fillColor: '#fff' }) as any;

    beforeEach(() => {
      component.activeTool.set('select');
      component.elements.set([box('a', 10), box('b', 60), box('c', 90)]);
      component.selection.selectElement(component.elements()[0]);
      component.selection.toggleSelection(component.elements()[1]);
    });

    it('toggles items and resets when another element is selected elsewhere', () => {
      expect([...component.selectedIds()]).toEqual(['a', 'b']);
      component.selectedElementId.set('c');
      expect([...component.selectedIds()]).toEqual(['c']);
    });

    it('aligns and deletes the group as single undo steps', () => {
      component.selection.alignSelection('left');
      expect(component.elements().map(e => e.xPt)).toEqual([10, 10, 90]);
      component.selection.deleteSelection();
      expect(component.elements().map(e => e.id)).toEqual(['c']);
      component.history.undo();
      component.history.undo();
      expect(component.elements().map(e => e.xPt)).toEqual([10, 60, 90]);
    });
  });

  describe('Sticky notes', () => {
    it('adds a note and undoes a whole typing session in one step', () => {
      component.pages.set([{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }]);
      component.elements.set([]);
      component.forms.addNoteElement(50, 700, 0);
      component.forms.setNoteText('H');
      component.forms.setNoteText('Hi');
      expect(component.selectedNoteText()).toBe('Hi');
      component.history.undo();
      expect(component.selectedElement()).toBeTruthy();
      expect((component.elements()[0] as any).text).toBe('');
      component.history.redo();
      expect((component.elements()[0] as any).text).toBe('Hi');
    });
  });

  describe('Save & Download', () => {
    async function exportPdf() {
      const backend = new MemorySessionBackend();
      backend.session = { fileName: 'a.pdf', fileHash: 'h', pdfBytes: new Uint8Array([1]), pages: [], elements: [], savedAt: Date.now() };
      component.sessionStore.backend = backend;
      vi.spyOn(component.exportService, 'exportPdf').mockResolvedValue(new Blob(['x'], { type: 'application/pdf' }));
      const saveFile = vi.spyOn(component.fileDownload, 'saveFile');
      component.currentPdfBytes.set(new Uint8Array([1]));
      component.pages.set([{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }]);
      component.elements.set([]);
      component.forms.addNoteElement(50, 700, 0);
      await component.files.saveAndDownload();
      return { backend, saveFile };
    }

    it('shows the result without saving a file or dropping the autosaved copy', async () => {
      const { backend, saveFile } = await exportPdf();
      expect(component.exportResult()?.filename).toBe('document_edited.pdf');
      expect(saveFile).not.toHaveBeenCalled();
      expect(backend.session).toBeDefined();
      expect(component.hasUnsavedEdits()).toBe(true);
    });

    it('clears the autosaved copy once downloaded and stops warning until the next edit', async () => {
      const { backend } = await exportPdf();
      await component.files.markDownloaded();
      expect(backend.session).toBeUndefined();
      expect(component.hasUnsavedEdits()).toBe(false);

      component.closeExportResult();
      expect(component.exportResult()).toBeNull();
      component.forms.addNoteElement(80, 600, 0);
      expect(component.hasUnsavedEdits()).toBe(true);
    });
  });
});
