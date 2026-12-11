import { Component, inject, OnInit, OnDestroy, signal, computed, ElementRef, ViewChild, HostListener, ViewEncapsulation, effect, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { EDIT_PDF_FEATURES, EditPdfOcrMode, SUPPORTED_OCR_LANGUAGES, TessdataLanguage } from '@paperflow/contracts';
import { repairMojibakeFilename } from '@paperflow/sign-core';
import { UploadConsentService } from '../../core/services/upload-consent.service';
import { SeoService } from '../../core/services/seo.service';
import { LayoutService } from '../../core/services/layout.service';
import { FileDownloadService } from '../../core/services/file-download.service';
import { BrowserPdfService, MergeResult } from '../../core/services/browser-pdf.service';
import { ResultViewComponent } from '../../shared/components/result-view/result-view.component';
import { getToolUploadLimits } from '../../core/utils/upload-limits';
import { EditToolType, PageDimensions, EditElement, TextEditElement, DrawEditElement, PageImageSource, LowConfidenceWord } from './models/document-model';
import type { FormFieldEditElement, FormFieldType } from './models/document-model';
import { isPageImage, isUntouchedPageImage } from './services/pdf-page-images';
import { CleanPageService } from './services/clean-page.service';
import { FindReplaceController } from './services/find-replace.controller';
import { PageLayoutController } from './services/page-layout.controller';
import { editPdfTourSteps } from './utils/tour-steps';
import { CropPanelComponent } from './components/panels/crop-panel/crop-panel.component';
import { CropMaskComponent } from './components/crop-mask/crop-mask.component';
import { HeaderFooterPanelComponent } from './components/panels/header-footer-panel/header-footer-panel.component';
import { FormFieldPanelComponent } from './components/panels/form-field-panel/form-field-panel.component';
import { CoordinateTransformService } from './services/coordinate-transform';
import { CommandHistoryService } from './services/command-history';
import { PdfExportService } from './services/pdf-export.service';
import { OcrService } from './services/ocr.service';
import { PdfTextExtractionService } from './services/pdf-text-extraction.service';
import { ElementOperationsService } from './services/element-operations.service';
import { OcrWorkflowService } from './services/ocr-workflow.service';
import { CanvasInteractionService } from './services/canvas-interaction.service';
import { TextFormattingService } from './services/text-formatting.service';
import { PdfRenderingService } from './services/pdf-rendering.service';
import { FreehandDrawingService } from './services/freehand-drawing.service';
import { ViewportNavigationService } from './services/viewport-navigation.service';
import { ContentEditableModelDirective } from './directives/content-editable-model.directive';
import { EditPdfTopNavComponent } from './components/edit-pdf-top-nav/edit-pdf-top-nav.component';
import { EditPdfHeroComponent } from './components/edit-pdf-hero/edit-pdf-hero.component';
import { PdfThumbnailsPanelComponent } from './components/pdf-thumbnails-panel/pdf-thumbnails-panel.component';
import { PdfBottomBarComponent } from './components/pdf-bottom-bar/pdf-bottom-bar.component';
import { ToolsGridComponent } from './components/tools-grid/tools-grid.component';
import { ShapePanelComponent } from './components/panels/shape-panel/shape-panel.component';
import { TextPanelComponent } from './components/panels/text-panel/text-panel.component';
import { DrawPanelComponent } from './components/panels/draw-panel/draw-panel.component';
import { HighlightPanelComponent } from './components/panels/highlight-panel/highlight-panel.component';
import { WhiteoutPanelComponent } from './components/panels/whiteout-panel/whiteout-panel.component';
import { RedactPanelComponent } from './components/panels/redact-panel/redact-panel.component';
import { PdfSourceStyleService } from './services/pdf-source-style.service';
import { textLineHeightRatio } from './utils/text-layout';
import { PageVisibilityTracker } from './services/page-visibility-tracker';
import { PdfPasswordDialogComponent } from './components/pdf-password-dialog/pdf-password-dialog.component';
import { EditSessionStoreService } from './services/edit-session-store.service';
import { FindBarComponent } from './components/find-bar/find-bar.component';
import { PageStructureService } from './services/page-structure.service';
import { ImagePanelComponent } from './components/panels/image-panel/image-panel.component';
import { SignPanelComponent } from './components/panels/sign-panel/sign-panel.component';
import { LinkPanelComponent } from './components/panels/link-panel/link-panel.component';
import { NotePanelComponent } from './components/panels/note-panel/note-panel.component';
import { OcrPanelComponent } from './components/panels/ocr-panel/ocr-panel.component';
import { ElementInfoPanelComponent } from './components/panels/element-info-panel/element-info-panel.component';
import { AreaSelectionService } from './services/area-selection.service';
import { SelectionOverlayComponent } from './components/selection-overlay/selection-overlay.component';
import { SelectionPanelComponent } from './components/panels/selection-panel/selection-panel.component';
import { PtGuidedTourComponent } from '../../shared/components/guided-tour/pt-guided-tour.component';
import { GuidedTourService, TourStep } from '../../core/services/guided-tour/guided-tour.service';
import { SessionController } from './controllers/session.controller';
import { FileController } from './controllers/file.controller';
import { PagePaintingController } from './controllers/page-painting.controller';
import { ImageController } from './controllers/image.controller';
import { ViewportController } from './controllers/viewport.controller';
import { PageOperationsController } from './controllers/page-operations.controller';
import { PointerController } from './controllers/pointer.controller';
import { StrokeController } from './controllers/stroke.controller';
import { ShapeController } from './controllers/shape.controller';
import { ElementController } from './controllers/element.controller';
import { FormController } from './controllers/form.controller';
import { SelectionController } from './controllers/selection.controller';
import { TextStyleController } from './controllers/text-style.controller';
import { TextLayerController } from './controllers/text-layer.controller';
import { KeyboardController } from './controllers/keyboard.controller';

type EditorViewMode = 'upload' | 'editor';

if (typeof window !== 'undefined' && pdfjsLib && (pdfjsLib as any).GlobalWorkerOptions) {
  (pdfjsLib as any).GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
}

@Component({
  selector: 'app-edit-pdf',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    ContentEditableModelDirective,
    EditPdfHeroComponent,
    PdfThumbnailsPanelComponent,
    PdfBottomBarComponent,
    ToolsGridComponent,
    EditPdfTopNavComponent,
    ShapePanelComponent,
    TextPanelComponent,
    DrawPanelComponent,
    HighlightPanelComponent,
    WhiteoutPanelComponent,
    RedactPanelComponent,
    CropPanelComponent,
    CropMaskComponent,
    HeaderFooterPanelComponent,
    PdfPasswordDialogComponent,
    FindBarComponent,
    ImagePanelComponent,
    SignPanelComponent,
    LinkPanelComponent,
    NotePanelComponent, FormFieldPanelComponent,
    OcrPanelComponent,
    ElementInfoPanelComponent,
    SelectionOverlayComponent,
    SelectionPanelComponent,
    PtGuidedTourComponent,
    ResultViewComponent
  ],
  templateUrl: './edit-pdf.component.html',
  styleUrl: './edit-pdf.component.css',
  encapsulation: ViewEncapsulation.None
})
export class EditPdfComponent implements OnInit, OnDestroy {
  // Behaviour lives in one controller per feature area; state and lifecycle stay here.
  readonly session = new SessionController(this);
  readonly files = new FileController(this);
  readonly painting = new PagePaintingController(this);
  readonly images = new ImageController(this);
  readonly viewport = new ViewportController(this);
  readonly pageOps = new PageOperationsController(this);
  readonly pointer = new PointerController(this);
  readonly strokes = new StrokeController(this);
  readonly shapes = new ShapeController(this);
  readonly creators = new ElementController(this);
  readonly forms = new FormController(this);
  readonly selection = new SelectionController(this);
  readonly textStyle = new TextStyleController(this);
  readonly textLayer = new TextLayerController(this);
  readonly keyboard = new KeyboardController(this);

  uploadConsent = inject(UploadConsentService);
  private seo = inject(SeoService);
  layoutService = inject(LayoutService);
  fileDownload = inject(FileDownloadService);
  browserPdf = inject(BrowserPdfService);
  transform = inject(CoordinateTransformService);
  readonly history = inject(CommandHistoryService);
  exportService = inject(PdfExportService);
  ocrService = inject(OcrService);
  textExtraction = inject(PdfTextExtractionService);

  /** Documents with more pages than this make text editable progressively while scrolling. */
  /** Bumped whenever page pixels may need to change (zoom, edits, selection, page ops…). */
  renderGeneration = 0;
  /** Per page: the generation/zoom/dpr its canvas was last rendered with. */
  readonly renderedKeys = new Map<number, string>();
  readonly visibility = new PageVisibilityTracker((change) => this.painting.onPageVisibilityChange(change));
  thumbnailRun = 0;

  /** Low-res placeholder shown behind a page canvas until the full render is ready. */
  pagePlaceholder(page: PageDimensions, index: number): string | null {
    if (page.rotation || (page.sourcePageIndex ?? page.pageIndex) !== index) return null;
    const thumb = this.pageThumbnails().get(index);
    return thumb ? `url("${thumb}")` : null;
  }
  sourceStyles = inject(PdfSourceStyleService);

  /** Line-height ratio shared with export so on-screen layout matches the downloaded file. */
  lineHeightRatio(el: TextEditElement): number {
    return textLineHeightRatio(el);
  }
  elementOps = inject(ElementOperationsService);
  ocrWorkflow = inject(OcrWorkflowService);
  canvasInteraction = inject(CanvasInteractionService);
  textFormatting = inject(TextFormattingService);
  pdfRendering = inject(PdfRenderingService);
  freehandDrawing = inject(FreehandDrawingService);
  viewportNav = inject(ViewportNavigationService);
  readonly areaSelectionService = inject(AreaSelectionService);
  readonly guidedTourService = inject(GuidedTourService);

  readonly EDIT_PDF_TOUR_STEPS: TourStep[] = editPdfTourSteps(this);

  wasMarqueeDragged = false;
  marqueeResetTimer: ReturnType<typeof setTimeout> | null = null;
  modeSwitchTimer: ReturnType<typeof setTimeout> | null = null;
  guidedTourTimer: ReturnType<typeof setTimeout> | null = null;
  initialRenderTimer: ReturnType<typeof setTimeout> | null = null;
  highlightDragTimer: ReturnType<typeof setTimeout> | null = null;
  pdfLoadSeq = 0;
  ocrRunSeq = 0;

  private _pageCanvasRef?: ElementRef<HTMLCanvasElement>;

  @ViewChild('pageCanvas') set pageCanvas(ref: ElementRef<HTMLCanvasElement> | undefined) {
    this._pageCanvasRef = ref;
    if (ref) {
      setTimeout(() => this.painting.renderCurrentPageToCanvas(), 0);
    }
  }

  get pageCanvasRef(): ElementRef<HTMLCanvasElement> | undefined {
    return this._pageCanvasRef;
  }

  @ViewChild('fileInputImage') fileInputImage!: ElementRef<HTMLInputElement>;
  @ViewChild('fileInputAddMore') fileInputAddMore!: ElementRef<HTMLInputElement>;
  @ViewChild('canvasViewport') canvasViewportRef?: ElementRef<HTMLElement>;

  readonly activeDrawingPageIndex = signal<number>(0);
  isUserScrollingToPage = false;
  isPageSwitching = false;
  wheelAccumulator = 0;
  wheelResetTimer: any = null;
  @ViewChild(SignPanelComponent) signPanel?: SignPanelComponent;

  // Document state
  readonly viewMode = signal<EditorViewMode>('upload');
  readonly currentPdfBytes = signal<Uint8Array | null>(null);
  readonly currentFileName = signal<string>('document.pdf');
  readonly displayFileName = computed(() => repairMojibakeFilename(this.currentFileName()));
  readonly pages = signal<PageDimensions[]>([]);
  readonly currentPageIndex = signal<number>(0);
  readonly zoom = signal<number>(0.85);
  readonly elements = signal<EditElement[]>([]);
  readonly selectedElementId = signal<string | null>(null);
  readonly pageThumbnails = signal<Map<number, string>>(new Map());

  // Cached PDF.js document proxy for high-performance canvas page rendering
  cachedPdfDoc: any = null;

  // Workspace Mode (Annotate vs In-Place Edit)
  readonly editorMode = signal<'annotate' | 'edit'>('annotate');
  readonly isExtractingPageText = signal<boolean>(false);

  // Tools & Selection
  readonly features = EDIT_PDF_FEATURES;
  readonly browserTools = computed(() => this.features.filter(f => f.category === 'tools'));
  readonly cloudTools = computed(() => this.features.filter(f => f.category === 'cloud_tools'));
  readonly activeTool = signal<EditToolType | null>('select');

  // Text Properties
  readonly textFont = signal<string>('Inter');
  readonly textSize = signal<number>(15);
  readonly textColor = signal<string>('var(--pt-navy)');
  readonly isTextBold = signal<boolean>(false);
  readonly isTextItalic = signal<boolean>(false);
  readonly isTextUnderline = signal<boolean>(false);
  readonly isTextStrikeout = signal<boolean>(false);
  readonly textAlign = signal<'left' | 'center' | 'right'>('left');
  readonly textCustomColor = signal<string>('#14213D');
  readonly showTextLinkInput = signal<boolean>(false);
  readonly textLinkUrl = signal<string>('https://');
  readonly isTextLinked = signal<boolean>(false);

  // Shape Properties
  readonly shapeType = signal<'rectangle' | 'circle' | 'line' | 'arrow' | 'star' | 'polygon'>('rectangle');
  // Custom Shape (Polygon) Maker State
  readonly draftPolygonPoints = signal<Array<{ xPt: number; yPt: number }>>([]);
  readonly draftPolygonPageIndex = signal<number | null>(null);
  readonly draftPolygonCursor = signal<{ xScreen: number; yScreen: number } | null>(null);
  readonly strokeColor = signal<string>('var(--pt-navy)');
  readonly fillColor = signal<string>('transparent');
  readonly strokeWidth = signal<number>(2);

  // Draw Properties
  readonly drawStrokeWidth = signal<number>(2);
  readonly drawColor = signal<string>('var(--pt-teal-700)');
  readonly isDrawingActive = signal<boolean>(false);
  readonly activeDrawingPath = signal<string>('');

  // Highlight & Whiteout Properties
  readonly highlightColor = signal<string>('var(--pt-amber)');
  readonly highlightOpacity = signal<number>(0.35);
  readonly highlightCustomColor = signal<string>('#FACC15');
  readonly whiteoutColor = signal<string>('#ffffff');
  readonly liveHighlightRect = signal<{ x: number; y: number; width: number; height: number; pageIndex: number } | null>(null);
  isHighlighting = false;
  private highlightStartPos = { x: 0, y: 0 };
  highlightPageIndex = 0;
  justFinishedHighlightDrag = false;

  // Signature Studio Properties
  readonly signatureTab = signal<'type' | 'draw' | 'upload'>('type');
  readonly signatureText = signal<string>('John Doe');
  readonly signatureFont = signal<string>("'Dancing Script', cursive");
  readonly signatureColor = signal<string>('var(--pt-navy)');
  readonly signatureSize = signal<number>(26);
  readonly signatureCustomColor = signal<string>('#14213D');
  readonly signatureDrawnDataUrl = signal<string | null>(null);

  // Link Properties
  readonly linkUrl = signal<string>('https://');

  // Cloud OCR Properties
  readonly ocrPageRange = signal<'current' | 'all' | 'custom'>('current');
  readonly ocrCustomRange = signal<string>('1');
  readonly ocrRangeError = signal<string | null>(null);
  readonly ocrSelectedLanguages = signal<string[]>(['eng']);
  readonly ocrAvailableLanguages = signal<readonly TessdataLanguage[]>(SUPPORTED_OCR_LANGUAGES);
  readonly ocrDeskew = signal<boolean>(true);
  readonly ocrMode = signal<EditPdfOcrMode>('searchable');
  readonly isOcrRunning = signal<boolean>(false);
  readonly ocrProgress = signal<number>(0);
  readonly ocrStatusText = signal<string>('');
  readonly ocrSummaryToast = signal<{
    pagesCount: number;
    linesCount: number;
    avgConfidence: number;
    language: string;
    warnings: string[];
  } | null>(null);
  readonly lowConfidenceReviewWords = signal<LowConfidenceWord[]>([]);

  // UI state
  readonly isLeftSidebarCollapsed = signal<boolean>(false);
  readonly isSidePanelOpenMobile = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly isExporting = signal<boolean>(false);
  /** Export progress 0–100 while saving. */
  readonly exportProgress = signal<number>(0);
  readonly uploadLimits = getToolUploadLimits('edit-pdf');

  // Element dragging state
  isDraggingElement = false;
  dragStartMouse = { x: 0, y: 0 };
  dragStartElementPos = { xPt: 0, yPt: 0 };
  dragStartDrawPoints: Array<{ xPt: number; yPt: number }> | null = null;
  dragStartPageIndex = 0;
  draggedElementId: string | null = null;

  // Element resizing state
  isResizingElement = false;
  resizeHandle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | null = null;
  resizeStartMouse = { x: 0, y: 0 };
  resizeStartRect = { xPt: 0, yPt: 0, widthPt: 0, heightPt: 0 };
  resizeStartDrawPoints: Array<{ xPt: number; yPt: number }> | null = null;
  resizingElementId: string | null = null;

  // Element rotation state
  isRotatingElement = false;
  rotatingElementId: string | null = null;
  rotateStartAngle = 0;
  rotateCenter: { x: number; y: number } = { x: 0, y: 0 };
  rotateStartMouseAngle = 0;
  hasRotatedMoved = false;

  // Active inline text selection state
  savedTextRange: Range | null = null;
  savedTextElementId: string | null = null;

  // Active page computed metrics
  readonly currentPage = computed<PageDimensions | null>(() => {
    const list = this.pages();
    const idx = this.currentPageIndex();
    if (idx >= 0 && idx < list.length) {
      return list[idx];
    }
    return null;
  });

  readonly currentPageElements = computed<EditElement[]>(() => {
    const idx = this.currentPageIndex();
    return this.elements().filter(e => e.pageIndex === idx);
  });

  readonly visibleUserAnnotationCount = computed<number>(() =>
    this.currentPageElements().filter(
      e => !(e.type === 'text' && (e as TextEditElement).isPageTextLine && !(e as TextEditElement).isEdited)
    ).length
  );

  readonly selectedElement = computed<EditElement | null>(() => {
    const id = this.selectedElementId();
    if (!id) return null;
    return this.elements().find(e => e.id === id) || null;
  });

  readonly displaySize = computed(() => {
    const page = this.currentPage();
    if (!page) return { width: 595, height: 842 };
    return this.transform.getPageDisplaySize(page, this.zoom());
  });

  // --- Autosave & recovery -----------------------------------------------------

  readonly sessionStore = inject(EditSessionStoreService);
  currentFileHash = '';
  /** Page layout right after loading, to detect page operations worth saving. */
  originalPagesKey = '';
  /** A previous session that can be resumed from the start screen. */
  readonly resumeOffer = signal<{ fileName: string; savedAt: number; edits: number } | null>(null);
  /** Earlier edits found for the file that was just opened. */
  readonly restoreOffer = signal<{ savedAt: number; edits: number } | null>(null);
  /** Time of the last autosave, shown in the toolbar. */
  readonly lastAutosaveAt = signal<number | null>(null);

  /** The downloaded PDF, shown in the result view over the (hidden) editor. */
  readonly exportResult = signal<MergeResult | null>(null);
  /** Edits and pages as they were last downloaded; any later change replaces these arrays. */
  readonly downloadedState = signal<{ elements: EditElement[]; pages: PageDimensions[] } | null>(null);

  hasUnsavedEdits(): boolean {
    const done = this.downloadedState();
    if (done && done.elements === this.elements() && done.pages === this.pages()) return false;
    return this.files.hasUserEdits();
  }

  closeExportResult(): void {
    const result = this.exportResult();
    if (!result) return;
    URL.revokeObjectURL(result.url);
    this.exportResult.set(null);
    this.layoutService.hideFooter();
  }

  pagesKey(pages: PageDimensions[]): string {
    return pages
      .map(p => `${p.sourcePageIndex ?? p.pageIndex}:${p.rotation}${p.crop ? ':' + Object.values(p.crop).join('/') : ''}`)
      .join(',');
  }

  private readonly autosaveEffect = effect(() => {
    const elements = this.elements();
    const pages = this.pages();
    const bytes = this.currentPdfBytes();
    if (this.viewMode() !== 'editor' || !bytes || !this.currentFileHash) return;
    // Don't overwrite a session the user hasn't decided about yet.
    if (this.restoreOffer()) return;
    // Nothing to keep until the document changes after a download.
    const done = this.downloadedState();
    if (done && done.elements === elements && done.pages === pages) return;
    const pagesChanged = this.pagesKey(pages) !== this.originalPagesKey;
    if (!this.files.hasUserEdits(elements) && !pagesChanged) return;
    const fileName = this.currentFileName();
    const fileHash = this.currentFileHash;
    this.sessionStore.scheduleSave(() => {
      this.lastAutosaveAt.set(Date.now());
      return { fileName, fileHash, pdfBytes: bytes, pages, elements, annotationRefs: [...this.annotationRefs], removedImages: this.images.deletedImages(elements), savedAt: Date.now() };
    });
  });

  // --- Find & replace --------------------------------------------------------

  readonly find: FindReplaceController = new FindReplaceController({
    viewMode: this.viewMode,
    elements: this.elements,
    pages: this.pages,
    currentPageIndex: this.currentPageIndex,
    history: this.history,
    documentKey: () => `${this.currentFileHash}|${this.pagesKey(this.pages())}`,
    hasDocument: () => !!this.cachedPdfDoc,
    extractPage: page => this.textLayer.extractPageElements(page),
    viewport: () => this.canvasViewportRef?.nativeElement,
    screenRect: (rect, page) => this.transform.pdfRectToScreenRect(rect, page, this.zoom()),
    rerender: () => void this.painting.renderAllPages()
  });

  ngOnInit(): void {
    void this.session.checkForResumableSession();
    this.seo.setSeoData({
      title: 'Edit PDF Online Free - Add Text, Shapes, Signatures & OCR | PDFTailor',
      description:
        'Edit PDF documents in your browser with private, client-side canvas editing. Add text, images, shapes, signatures, and optional cloud OCR to make scanned text editable.',
      keywords: ['edit pdf', 'free pdf editor', 'pdf ocr', 'make text editable', 'sign pdf', 'annotate pdf'],
      canonical: 'https://pdftailor.in/edit-pdf',
      faqs: []
    });
  }

  ngOnDestroy(): void {
    this.closeExportResult();
    this.pdfLoadSeq++;
    this.ocrRunSeq++;
    this.clearEditorTimers();
    void this.ocrService.cancel();
    this.pdfRendering.cancelAll();
    this.visibility.disconnect();
    if (this.cachedPdfDoc && typeof this.cachedPdfDoc.destroy === 'function') {
      void Promise.resolve(this.cachedPdfDoc.destroy()).catch(() => undefined);
    }
    this.cachedPdfDoc = null;
    this.guidedTourService.skipTour();
    this.layoutService.showFooter();
  }

  clearEditorTimers(): void {
    if (this.marqueeResetTimer) {
      clearTimeout(this.marqueeResetTimer);
      this.marqueeResetTimer = null;
    }
    if (this.modeSwitchTimer) {
      clearTimeout(this.modeSwitchTimer);
      this.modeSwitchTimer = null;
    }
    if (this.guidedTourTimer) {
      clearTimeout(this.guidedTourTimer);
      this.guidedTourTimer = null;
    }
    if (this.initialRenderTimer) {
      clearTimeout(this.initialRenderTimer);
      this.initialRenderTimer = null;
    }
    if (this.highlightDragTimer) {
      clearTimeout(this.highlightDragTimer);
      this.highlightDragTimer = null;
    }
    if (this.wheelResetTimer) {
      clearTimeout(this.wheelResetTimer);
      this.wheelResetTimer = null;
    }
  }

  /**
   * Starts or replays the interactive guided walkthrough (available only in editor workspace)
   */
  startGuidedTour(force = true): void {
    if (this.viewMode() !== 'editor') {
      return;
    }
    this.guidedTourService.startTour({
      tourId: 'edit-pdf',
      steps: this.EDIT_PDF_TOUR_STEPS,
      force
    });
  }

  // --- Password-protected PDFs ------------------------------------------------

  /** Shown while a protected file waits for its password. */
  readonly passwordPrompt = signal<{ fileName: string; error: string | null; busy: boolean } | null>(null);
  /** Info notice after opening a protected file (the download is not password-protected). */
  readonly protectedFileNotice = signal<string | null>(null);
  pendingProtectedFile: { bytes: Uint8Array; fileName: string } | null = null;

  /** Annotations of the open PDF that are shown as editable elements. */
  annotationRefs = new Set<string>();

  // --- Original text removed from the on-screen page ----------------------------------

  readonly cleanPages = inject(CleanPageService);
  /** Per page, the text blocks whose original glyphs the canvas currently leaves out. */
  readonly cleanTexts = signal<ReadonlyMap<number, ReadonlySet<string>>>(new Map());

  private readonly erasedTextKey = computed(() => this.painting.erasedKey(this.painting.erasedTexts()));
  private readonly erasedTextEffect = effect(() => {
    this.erasedTextKey();
    untracked(() => void this.painting.renderVisiblePages());
  });

  /** Page images the user deleted. Undo brings the element back, which overrides the entry. */
  removedImages = new Map<string, PageImageSource>();
  /** Set while the file picker is choosing a replacement for a page image. */
  replaceImageId: string | null = null;
  readonly isUntouchedPageImage = isUntouchedPageImage;

  /** Page images the canvas must not paint: moved or deleted ones. */
  readonly hiddenImages = computed(() => {
    const elements = this.elements();
    const moved = elements.filter(isPageImage).filter(e => !isUntouchedPageImage(e)).map(e => e.pageImage!);
    return [...moved, ...this.images.deletedImages(elements)];
  });
  readonly hiddenImagesKey = computed(() => this.hiddenImages().map(s => s.id).sort().join());
  private readonly hiddenImagesEffect = effect(() => {
    this.hiddenImagesKey();
    untracked(() => void this.painting.renderVisiblePages());
  });

getPageDisplaySize(page: PageDimensions): { width: number; height: number } {
    return this.transform.getPageDisplaySize(page, this.zoom());
  }

  getElementsByPage(pageIndex: number): EditElement[] {
    return this.elements().filter(e => e.pageIndex === pageIndex);
  }

  isScrollTicking = false;

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.viewMode() !== 'editor' || typeof window === 'undefined') return;
    const active = this.pages()[this.currentPageIndex()] || this.pages()[0];
    if (!active) return;
    const widthAt100 = this.transform.getPageDisplaySize(active, 1.0).width;
    if (window.innerWidth <= 768) {
      const fit = this.viewportNav.computeFitWidthZoom(widthAt100, window.innerWidth);
      if (this.zoom() * widthAt100 > window.innerWidth - 20) {
        this.zoom.set(fit);
        setTimeout(() => this.painting.renderCurrentPageToCanvas(), 20);
      }
    }
  }

  // --- Structural page tools (insert / duplicate / import / page numbers) -------------

  readonly pageStructure = inject(PageStructureService);
  readonly isRestructuring = signal(false);
  insertPdfTarget = 0;

  // --- Header, footer & crop ------------------------------------------------------

  readonly pageLayout: PageLayoutController = new PageLayoutController({
    elements: this.elements,
    pages: this.pages,
    currentPageIndex: this.currentPageIndex,
    selectedElementId: this.selectedElementId,
    errorMessage: this.errorMessage,
    history: this.history,
    displaySize: page => this.getPageDisplaySize(page)
  });

  toggleLeftSidebar(): void {
    this.isLeftSidebarCollapsed.update(v => !v);
  }

  dragStartBaseline: number | undefined;

  canDeactivate(): boolean {
    if (this.viewMode() === 'editor' && this.hasUnsavedEdits()) {
      return window.confirm('You have unsaved edits in your document. Are you sure you want to leave?');
    }
    return true;
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    // Best effort: persist the latest edits immediately (autosave is otherwise debounced).
    void this.sessionStore.flush();
    if (this.viewMode() === 'editor' && this.hasUnsavedEdits()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  @HostListener('window:mousemove', ['$event'])
  onWindowMouseMove(event: MouseEvent): void {
    if (!this.isHighlighting && !this.isDraggingElement && !this.isResizingElement && !this.isRotatingElement) {
      return;
    }
    if (this.isHighlighting) {
      this.strokes.moveHighlightDrag(event.clientX, event.clientY);
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.pointer.handleDragOrResizeMove(event);
    }
  }

  @HostListener('window:blur')
  onWindowBlur(): void {
    this.pointer.cancelInFlightCanvasGestures();
  }

  @HostListener('window:mouseup')
  onWindowMouseUp(): void {
    if (this.areaSelectionService.marquee()) {
      const m = this.areaSelectionService.marquee();
      if (m) {
        const page = this.pages().find(p => p.pageIndex === m.pageIndex);
        if (page) {
          const pageElements = this.getElementsByPage(m.pageIndex);
          this.areaSelectionService.finishMarquee(page, pageElements, this.zoom());
        } else {
          this.areaSelectionService.clearSelection();
        }
      }
      this.pointer.scheduleResetMarqueeDragged();
      return;
    }
    this.wasMarqueeDragged = false;
    if (this.isHighlighting) {
      this.strokes.finishHighlightDrag();
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.pointer.finishDragOrResize();
    }
    if (this.isDrawingActive()) {
      this.strokes.endDrawing();
    }
  }

  @HostListener('window:touchend')
  onWindowTouchEnd(): void {
    if (this.areaSelectionService.marquee()) {
      const m = this.areaSelectionService.marquee();
      if (m) {
        const page = this.pages().find(p => p.pageIndex === m.pageIndex);
        if (page) {
          const pageElements = this.getElementsByPage(m.pageIndex);
          this.areaSelectionService.finishMarquee(page, pageElements, this.zoom());
        } else {
          this.areaSelectionService.clearSelection();
        }
      }
      this.pointer.scheduleResetMarqueeDragged();
      return;
    }
    this.wasMarqueeDragged = false;
    if (this.isHighlighting) {
      this.strokes.finishHighlightDrag();
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.pointer.finishDragOrResize();
    }
    if (this.isDrawingActive()) {
      this.strokes.endDrawing();
    }
  }

  /** Text of the selected note, or null when no note is selected. */
  readonly selectedNoteText = computed(() => {
    const el = this.selectedElement();
    return el?.type === 'note' ? el.text : null;
  });

  /** Undo step for the typing currently in progress, so one edit is one step. */
  noteEdit: { id: string; text: string } | null = null;

  /** Type of the field the Form tool places next. */
  readonly newFieldType = signal<FormFieldType>('text');
  readonly selectedFormField = computed<FormFieldEditElement | null>(() => {
    const el = this.selectedElement();
    return el?.type === 'form-field' ? el : null;
  });
  /** Undo step for the field typing in progress, so one edit is one step. */
  fieldEdit: { key: string; patch: Partial<FormFieldEditElement> } | null = null;

  /** Fields accept input unless another tool is placing or drawing on the page. */
  readonly canFillFields = computed(() => {
    const tool = this.activeTool();
    return tool === null || tool === 'select' || tool === 'form';
  });

  // --- Multi-select ------------------------------------------------------------

  /** Valid only while its primary is still the selected element, so other selects reset it. */
  readonly multiGroup = signal<{ primary: string; ids: string[] } | null>(null);
  groupDrag: { id: string; before: EditElement[]; xPt: number; yPt: number } | null = null;

  readonly selectedIds = computed<ReadonlySet<string>>(() => {
    const primary = this.selectedElementId();
    const group = this.multiGroup();
    if (!primary) return new Set<string>();
    if (!group || group.primary !== primary) return new Set([primary]);
    const existing = new Set(this.elements().map(e => e.id));
    return new Set(group.ids.filter(id => existing.has(id)));
  });

  readonly canReflow = computed(() => {
    const el = this.selectedElement() as TextEditElement | null | undefined;
    return !!el && el.type === 'text' && !!el.isPageTextLine && !el.reflow && !!el.text?.includes('\n');
  });

  /** Pages currently being extracted in the background (edit mode on large documents). */
  readonly lazyExtracting = new Set<number>();

  getPageDimensionsText(): string {
    const pg = this.currentPage();
    if (!pg) return '0 × 0 pt';
    const isRotated = ((pg.rotation || 0) % 180) !== 0;
    const w = isRotated ? pg.heightPt : pg.widthPt;
    const h = isRotated ? pg.widthPt : pg.heightPt;
    return `${w} × ${h} pt`;
  }

  // UI coordinate calculation helper for element bounding boxes on canvas
  getElementScreenRect(el: EditElement) {
    const page = this.pages().find(p => p.pageIndex === el.pageIndex) || this.currentPage();
    if (!page) return { left: '0px', top: '0px', width: '0px', height: '0px', transform: 'none' };

    const screenRect = this.transform.pdfRectToScreenRect(
      {
        xPt: el.xPt,
        yPt: el.yPt,
        widthPt: el.widthPt,
        heightPt: el.heightPt
      },
      page,
      this.zoom()
    );

    return {
      left: `${screenRect.x}px`,
      top: `${screenRect.y}px`,
      width: `${screenRect.width}px`,
      transform: el.rotation ? `rotate(${el.rotation}deg)` : 'none',
      height: `${screenRect.height}px`
    };
  }

  getDrawPath(el: DrawEditElement): string {
    if (!el.points || el.points.length === 0) return '';
    // Map PDF points to local SVG coordinate space (top-left 0,0, bottom-right widthPt, heightPt)
    const localPts = el.points.map(p => ({
      x: p.xPt - el.xPt,
      y: (el.yPt + el.heightPt) - p.yPt
    }));

    if (localPts.length === 1) {
      return `M ${localPts[0].x} ${localPts[0].y} L ${localPts[0].x + 0.1} ${localPts[0].y + 0.1}`;
    }
    if (localPts.length === 2) {
      return `M ${localPts[0].x} ${localPts[0].y} L ${localPts[1].x} ${localPts[1].y}`;
    }

    let d = `M ${localPts[0].x} ${localPts[0].y}`;
    for (let i = 1; i < localPts.length - 1; i++) {
      const p0 = localPts[i];
      const p1 = localPts[i + 1];
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;
      d += ` Q ${p0.x} ${p0.y}, ${midX} ${midY}`;
    }
    const last = localPts[localPts.length - 1];
    d += ` L ${last.x} ${last.y}`;
    return d;
  }

  // Mobile drawer controls
  toggleMobilePanel(): void {
    this.isSidePanelOpenMobile.update(v => !v);
  }

  closeMobilePanel(): void {
    this.isSidePanelOpenMobile.set(false);
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    this.keyboard.onKeydown(event);
  }
}
