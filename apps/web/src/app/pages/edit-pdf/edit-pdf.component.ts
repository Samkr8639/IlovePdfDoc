import { Component, inject, OnInit, OnDestroy, signal, computed, ElementRef, ViewChild, HostListener, ViewEncapsulation, effect, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  EDIT_PDF_FEATURES,
  EditPdfFeatureConfig,
  EditPdfOcrMode,
  SUPPORTED_OCR_LANGUAGES,
  TessdataLanguage,
  EditPdfOcrResult,
  EditPdfOcrLine
} from '@paperflow/contracts';
import { repairMojibakeFilename } from '@paperflow/sign-core';
import { DropzoneComponent } from '../../shared/components/dropzone/dropzone.component';
import { ProcessingStateComponent } from '../../shared/components/processing-state/processing-state.component';
import { UploadConsentService } from '../../core/services/upload-consent.service';
import { SeoService } from '../../core/services/seo.service';
import { LayoutService } from '../../core/services/layout.service';
import { FileDownloadService } from '../../core/services/file-download.service';
import { BrowserPdfService, ValidatedPdfFile } from '../../core/services/browser-pdf.service';
import {
  EDIT_PDF_IMAGE_MAX_BYTES,
  UploadRejectionEvent,
  getToolUploadLimits,
  matchesAcceptedTypes,
  validateUploadBatch
} from '../../core/utils/upload-limits';
import {
  EditToolType,
  PageCrop, PageDimensions,
  EditElement,
  TextEditElement,
  TextLineBounds,
  ShapeEditElement,
  HighlightEditElement,
  WhiteoutEditElement,
  DrawEditElement,
  ImageEditElement,
  PageImageSource,
  SignEditElement,
  LinkEditElement,
  OcrTextLayerElement,
  LowConfidenceWord
} from './models/document-model';
import type { FormFieldEditElement, FormFieldType } from './models/document-model';
import { readFormFields } from './services/pdf-form-fields';
import { isImportedElement, isImportedUnchanged, readAnnotations } from './services/pdf-annotations';
import { isPageImage, isUntouchedPageImage } from './services/pdf-page-images';
import { CleanPage, CleanPageService } from './services/clean-page.service';
import { CropPanelComponent } from './components/panels/crop-panel/crop-panel.component';
import { CropMaskComponent } from './components/crop-mask/crop-mask.component';
import { HeaderFooterPanelComponent } from './components/panels/header-footer-panel/header-footer-panel.component';
import { HeaderFooterSettings, buildHeaderFooter, isHeaderFooter } from './utils/header-footer';
import { POINTS_PER_MM, cropFits, fromVisualCrop, toVisualCrop } from './utils/page-crop';
import { FormFieldPanelComponent } from './components/panels/form-field-panel/form-field-panel.component';
import { CoordinateTransformService } from './services/coordinate-transform';
import { CommandHistoryService, Command } from './services/command-history';
import { PdfExportService } from './services/pdf-export.service';
import { OcrService } from './services/ocr.service';
import { PdfTextExtractionService } from './services/pdf-text-extraction.service';
import { ElementOperationsService } from './services/element-operations.service';
import { OcrWorkflowService } from './services/ocr-workflow.service';
import { CanvasInteractionService } from './services/canvas-interaction.service';
import { TextFormattingService } from './services/text-formatting.service';
import { PdfRenderingService } from './services/pdf-rendering.service';
import { FreehandDrawingService, LiveHighlightRect } from './services/freehand-drawing.service';
import { ViewportNavigationService } from './services/viewport-navigation.service';
import { ContentEditableModelDirective } from './directives/content-editable-model.directive';
import { normalizeSafeLinkUrl } from './utils/rich-text-sanitizer';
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
import { unwrapHtml, unwrapText } from './utils/reflow';
import { AlignMode, alignElements, deleteElements, shiftElements } from './utils/multi-select';
import { PageVisibilityTracker, VisibilityChange } from './services/page-visibility-tracker';
import {
  PdfPasswordRequiredError,
  PdfUnsupportedEncryptionError,
  decryptPdf,
  isPdfEncrypted
} from '../../core/utils/pdf-decrypt';
import { PdfPasswordDialogComponent } from './components/pdf-password-dialog/pdf-password-dialog.component';
import { EditSession, EditSessionStoreService } from './services/edit-session-store.service';
import { DocumentSearchService, SearchMatch, SearchOptions } from './services/document-search.service';
import { FindBarComponent } from './components/find-bar/find-bar.component';
import { PagePlanItem, PageStructureService } from './services/page-structure.service';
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
    PtGuidedTourComponent
  ],
  templateUrl: './edit-pdf.component.html',
  styleUrl: './edit-pdf.component.css',
  encapsulation: ViewEncapsulation.None
})
export class EditPdfComponent implements OnInit, OnDestroy {
  private uploadConsent = inject(UploadConsentService);
  private seo = inject(SeoService);
  private layoutService = inject(LayoutService);
  private fileDownload = inject(FileDownloadService);
  private browserPdf = inject(BrowserPdfService);
  private transform = inject(CoordinateTransformService);
  readonly history = inject(CommandHistoryService);
  private exportService = inject(PdfExportService);
  private ocrService = inject(OcrService);
  private textExtraction = inject(PdfTextExtractionService);

  /** Documents with more pages than this make text editable progressively while scrolling. */
  private static readonly LAZY_EDIT_PAGE_THRESHOLD = 6;
  /** Bumped whenever page pixels may need to change (zoom, edits, selection, page ops…). */
  private renderGeneration = 0;
  /** Per page: the generation/zoom/dpr its canvas was last rendered with. */
  private readonly renderedKeys = new Map<number, string>();
  private readonly visibility = new PageVisibilityTracker((change) => this.onPageVisibilityChange(change));
  private thumbnailRun = 0;

  /** Low-res placeholder shown behind a page canvas until the full render is ready. */
  pagePlaceholder(page: PageDimensions, index: number): string | null {
    if (page.rotation || (page.sourcePageIndex ?? page.pageIndex) !== index) return null;
    const thumb = this.pageThumbnails().get(index);
    return thumb ? `url("${thumb}")` : null;
  }
  private sourceStyles = inject(PdfSourceStyleService);

  /** Line-height ratio shared with export so on-screen layout matches the downloaded file. */
  lineHeightRatio(el: TextEditElement): number {
    return textLineHeightRatio(el);
  }
  private elementOps = inject(ElementOperationsService);
  private ocrWorkflow = inject(OcrWorkflowService);
  private canvasInteraction = inject(CanvasInteractionService);
  private textFormatting = inject(TextFormattingService);
  private pdfRendering = inject(PdfRenderingService);
  private freehandDrawing = inject(FreehandDrawingService);
  private viewportNav = inject(ViewportNavigationService);
  readonly areaSelectionService = inject(AreaSelectionService);
  readonly guidedTourService = inject(GuidedTourService);

  readonly EDIT_PDF_TOUR_STEPS: TourStep[] = [
    {
      id: 'step-doc-info',
      title: 'Document & Page Overview',
      content: 'View your document filename and page count at a glance, or easily switch to a different file using the "Change file" button.',
      targetSelector: '.toolbar-doc-pill',
      placement: 'bottom'
    },
    {
      id: 'step-history',
      title: 'Undo & Redo History',
      content: 'Made a mistake? Step backward and forward through any changes with full multi-level history, or use Ctrl+Z and Ctrl+Y.',
      targetSelector: '.history-capsule',
      placement: 'bottom'
    },
    {
      id: 'step-mode-toggle',
      title: 'Annotate & Direct Text Editing',
      content: 'Switch between Annotate mode (drawing, shapes, stamps, highlights) and Edit Text mode to modify existing PDF text directly with inline typography controls.',
      targetSelector: '.workspace-mode-capsule',
      placement: 'bottom'
    },
    {
      id: 'step-zoom-controls',
      title: 'Zoom In, Out & Fit View',
      content: 'Scale your view from 50% to 300% using (-) and (+), check the exact zoom level, or click Fit to snap the page to your viewport width.',
      targetSelector: '.toolbar-zoom-group',
      placement: 'bottom'
    },
    {
      id: 'step-thumbnails',
      title: 'Page Thumbnails & Reordering',
      content: 'Quickly preview all document pages, jump between pages, rotate pages in 90° increments, or delete pages directly from the left sidebar.',
      targetSelector: '.left-thumbnails-panel',
      placement: 'right',
      actionBeforeStep: () => {
        if (this.isLeftSidebarCollapsed()) {
          this.toggleLeftSidebar();
        }
        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
          this.isSidePanelOpenMobile.set(false);
        }
      }
    },
    {
      id: 'step-canvas-viewport',
      title: 'Interactive Document Canvas',
      content: 'Your document renders continuously with high fidelity. Click to place text, draw freehand, draw shapes, or click any element to move, scale, and rotate with corner handles.',
      targetSelector: '.canvas-viewport-wrapper',
      placement: 'bottom',
      actionBeforeStep: () => {
        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
          this.isSidePanelOpenMobile.set(false);
        }
      }
    },
    {
      id: 'step-tools-grid',
      title: 'Toolbox Grid',
      content: 'Select your active tool: Text, Freehand Pen, Shapes (rectangle, circle, line, polygon), Highlighter, Images, Signatures, Whiteout blocks, Links, or OCR.',
      targetSelector: 'app-tools-grid',
      placement: 'left',
      actionBeforeStep: () => {
        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
          this.isSidePanelOpenMobile.set(true);
        }
      }
    },
    {
      id: 'step-properties-panel',
      title: 'Contextual Tool Properties',
      content: 'Adjust color palettes, font family, font size, stroke width, opacity, alignment, and layer order (bring forward / send backward) for your selected element.',
      targetSelector: '.properties-section',
      placement: 'left',
      actionBeforeStep: () => {
        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
          this.isSidePanelOpenMobile.set(true);
        }
      }
    },
    {
      id: 'step-save-download',
      title: 'Save & Download Your PDF',
      content: 'When finished, click "Save & Download" to compile your edited PDF privately in your browser with zero server uploads and download it immediately.',
      targetSelector: '.btn-save-download',
      placement: 'top',
      actionBeforeStep: () => {
        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
          this.isSidePanelOpenMobile.set(true);
        }
      }
    }
  ];

  private wasMarqueeDragged = false;
  private marqueeResetTimer: ReturnType<typeof setTimeout> | null = null;
  private modeSwitchTimer: ReturnType<typeof setTimeout> | null = null;
  private guidedTourTimer: ReturnType<typeof setTimeout> | null = null;
  private initialRenderTimer: ReturnType<typeof setTimeout> | null = null;
  private highlightDragTimer: ReturnType<typeof setTimeout> | null = null;
  private pdfLoadSeq = 0;
  private ocrRunSeq = 0;

  private _pageCanvasRef?: ElementRef<HTMLCanvasElement>;

  @ViewChild('pageCanvas') set pageCanvas(ref: ElementRef<HTMLCanvasElement> | undefined) {
    this._pageCanvasRef = ref;
    if (ref) {
      setTimeout(() => this.renderCurrentPageToCanvas(), 0);
    }
  }

  get pageCanvasRef(): ElementRef<HTMLCanvasElement> | undefined {
    return this._pageCanvasRef;
  }

  @ViewChild('fileInputImage') fileInputImage!: ElementRef<HTMLInputElement>;
  @ViewChild('fileInputAddMore') fileInputAddMore!: ElementRef<HTMLInputElement>;
  @ViewChild('canvasViewport') canvasViewportRef?: ElementRef<HTMLElement>;

  readonly activeDrawingPageIndex = signal<number>(0);
  private isUserScrollingToPage = false;
  private isPageSwitching = false;
  private wheelAccumulator = 0;
  private wheelResetTimer: any = null;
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
  private cachedPdfDoc: any = null;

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
  private isHighlighting = false;
  private highlightStartPos = { x: 0, y: 0 };
  private highlightPageIndex = 0;
  private justFinishedHighlightDrag = false;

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
  private isDraggingElement = false;
  private dragStartMouse = { x: 0, y: 0 };
  private dragStartElementPos = { xPt: 0, yPt: 0 };
  private dragStartDrawPoints: Array<{ xPt: number; yPt: number }> | null = null;
  private dragStartPageIndex = 0;
  private draggedElementId: string | null = null;

  // Element resizing state
  private isResizingElement = false;
  private resizeHandle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | null = null;
  private resizeStartMouse = { x: 0, y: 0 };
  private resizeStartRect = { xPt: 0, yPt: 0, widthPt: 0, heightPt: 0 };
  private resizeStartDrawPoints: Array<{ xPt: number; yPt: number }> | null = null;
  private resizingElementId: string | null = null;

  // Element rotation state
  isRotatingElement = false;
  private rotatingElementId: string | null = null;
  private rotateStartAngle = 0;
  private rotateCenter: { x: number; y: number } = { x: 0, y: 0 };
  private rotateStartMouseAngle = 0;
  private hasRotatedMoved = false;

  // Active inline text selection state
  private savedTextRange: Range | null = null;
  private savedTextElementId: string | null = null;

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

  private readonly sessionStore = inject(EditSessionStoreService);
  private currentFileHash = '';
  /** Page layout right after loading, to detect page operations worth saving. */
  private originalPagesKey = '';
  /** A previous session that can be resumed from the start screen. */
  readonly resumeOffer = signal<{ fileName: string; savedAt: number; edits: number } | null>(null);
  /** Earlier edits found for the file that was just opened. */
  readonly restoreOffer = signal<{ savedAt: number; edits: number } | null>(null);
  /** Time of the last autosave, shown in the toolbar. */
  readonly lastAutosaveAt = signal<number | null>(null);

  private pagesKey(pages: PageDimensions[]): string {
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
    const pagesChanged = this.pagesKey(pages) !== this.originalPagesKey;
    if (!this.hasUserEdits(elements) && !pagesChanged) return;
    const fileName = this.currentFileName();
    const fileHash = this.currentFileHash;
    this.sessionStore.scheduleSave(() => {
      this.lastAutosaveAt.set(Date.now());
      return { fileName, fileHash, pdfBytes: bytes, pages, elements, annotationRefs: [...this.annotationRefs], removedImages: this.deletedImages(elements), savedAt: Date.now() };
    });
  });

  private async checkForResumableSession(): Promise<void> {
    const s = await this.sessionStore.latest();
    if (s && this.viewMode() !== 'editor') {
      this.resumeOffer.set({ fileName: s.fileName, savedAt: s.savedAt, edits: s.elements.length });
    }
  }

  async resumeSession(): Promise<void> {
    const s = await this.sessionStore.latest();
    this.resumeOffer.set(null);
    if (!s) return;
    await this.loadPdfBytes(s.pdfBytes, s.fileName, s);
    this.applySession(s);
  }

  restoreEditsForCurrentFile(): void {
    void this.sessionStore.latest().then(s => {
      this.restoreOffer.set(null);
      // The session's own bytes include any structural page changes (inserted/moved pages).
      if (s && s.fileHash === this.currentFileHash) {
        this.removedImages = new Map((s.removedImages ?? []).map(r => [r.id, r]));
        void this.swapDocument(s.pdfBytes, s.pages, s.elements).then(() => {
          this.history.clear();
          this.lastAutosaveAt.set(s.savedAt);
        });
      }
    });
  }

  async discardSavedSession(): Promise<void> {
    this.resumeOffer.set(null);
    this.restoreOffer.set(null);
    await this.sessionStore.clear();
  }

  private applySession(s: EditSession): void {
    this.pages.set(s.pages);
    this.elements.set(s.elements);
    this.history.clear();
    this.selectedElementId.set(null);
    this.lastAutosaveAt.set(s.savedAt);
    void this.generateThumbnails();
    setTimeout(() => void this.renderAllPages(), 0);
  }

  /** "2 min ago" style label for saved sessions. */
  timeAgo(ts: number | null): string {
    if (!ts) return '';
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    return `${Math.round(h / 24)} d ago`;
  }

  // --- Find & replace --------------------------------------------------------

  private readonly docSearch = inject(DocumentSearchService);
  readonly findOpen = signal(false);
  readonly findQuery = signal('');
  readonly replaceText = signal('');
  readonly findOptions = signal<SearchOptions>({ matchCase: false, wholeWord: false });
  readonly findMatches = signal<SearchMatch[]>([]);
  readonly findIndex = signal(0);
  readonly isSearching = signal(false);
  /** Extracted text blocks for pages whose text isn't in the editor yet (search only). */
  private searchCache = new Map<number, TextEditElement[]>();
  private searchCacheKey = '';
  private findTimer: ReturnType<typeof setTimeout> | null = null;
  private findSeq = 0;

  readonly findMatchesByPage = computed(() => {
    const map = new Map<number, SearchMatch[]>();
    for (const m of this.findMatches()) {
      const list = map.get(m.pageIndex) ?? [];
      list.push(m);
      map.set(m.pageIndex, list);
    }
    return map;
  });

  openFind(): void {
    if (this.viewMode() !== 'editor') return;
    this.findOpen.set(true);
    if (this.findQuery()) this.scheduleFind(0);
  }

  closeFind(): void {
    this.findOpen.set(false);
    this.findMatches.set([]);
  }

  setFindQuery(q: string): void {
    this.findQuery.set(q);
    this.scheduleFind();
  }

  setFindOption(key: keyof SearchOptions, value: boolean): void {
    this.findOptions.update(o => ({ ...o, [key]: value }));
    this.scheduleFind(0);
  }

  private scheduleFind(delay = 200): void {
    if (this.findTimer) clearTimeout(this.findTimer);
    this.findTimer = setTimeout(() => void this.runFind(), delay);
  }

  /** All searchable text blocks: editor text elements plus extracted (cached) page text. */
  private async searchableBlocks(): Promise<TextEditElement[]> {
    const key = `${this.currentFileHash}|${this.pagesKey(this.pages())}`;
    if (key !== this.searchCacheKey) {
      this.searchCache.clear();
      this.searchCacheKey = key;
    }
    const textEls = this.elements().filter(e => e.type === 'text') as TextEditElement[];
    const out: TextEditElement[] = textEls.filter(e => !e.isPageTextLine);
    for (const page of this.pages()) {
      const inEditor = textEls.filter(e => e.isPageTextLine && e.pageIndex === page.pageIndex);
      if (inEditor.length) {
        out.push(...inEditor);
        continue;
      }
      let cached = this.searchCache.get(page.pageIndex);
      if (!cached) {
        cached = await this.extractPageElements(page).catch(() => []);
        this.searchCache.set(page.pageIndex, cached);
        await new Promise<void>(r => setTimeout(r, 0)); // keep the UI responsive on long documents
      }
      out.push(...cached);
    }
    return out;
  }

  async runFind(keepIndex = false): Promise<void> {
    const seq = ++this.findSeq;
    const query = this.findQuery();
    if (!query || !this.cachedPdfDoc) {
      this.findMatches.set([]);
      return;
    }
    this.isSearching.set(true);
    try {
      const blocks = await this.searchableBlocks();
      if (seq !== this.findSeq) return;
      const matches = this.docSearch.find(blocks, query, this.findOptions());
      this.findMatches.set(matches);
      const idx = keepIndex ? Math.min(this.findIndex(), Math.max(0, matches.length - 1)) : this.firstMatchFromCurrentPage(matches);
      if (matches.length) this.goToMatch(idx);
      else this.findIndex.set(0);
    } finally {
      if (seq === this.findSeq) this.isSearching.set(false);
    }
  }

  private firstMatchFromCurrentPage(matches: SearchMatch[]): number {
    const i = matches.findIndex(m => m.pageIndex >= this.currentPageIndex());
    return i >= 0 ? i : 0;
  }

  goToMatch(index: number): void {
    const matches = this.findMatches();
    if (!matches.length) return;
    const i = ((index % matches.length) + matches.length) % matches.length;
    this.findIndex.set(i);
    const m = matches[i];
    // Jump straight to the hit: a smooth page scroll followed by a smooth hit scroll cancel out.
    // Highlights render asynchronously after a new search, so retry briefly while still current.
    const reveal = (attempt: number) => {
      if (this.findIndex() !== i || this.findMatches()[i] !== m) return;
      const el = document.getElementById(`search-hit-${i}`);
      const vp = this.canvasViewportRef?.nativeElement;
      if (el && vp) {
        const r = el.getBoundingClientRect();
        const v = vp.getBoundingClientRect();
        if (r.top >= v.top && r.bottom <= v.bottom) return;
        el.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
      if (attempt < 5) setTimeout(() => reveal(attempt + 1), 80);
    };
    reveal(0);
  }

  isCurrentMatch(m: SearchMatch): boolean {
    return this.findMatches()[this.findIndex()] === m;
  }

  matchIndex(m: SearchMatch): number {
    return this.findMatches().indexOf(m);
  }

  searchHitRect(m: SearchMatch): { left: number; top: number; width: number; height: number } {
    const page = this.pages()[m.pageIndex];
    const r = this.transform.pdfRectToScreenRect(m.rect, page, this.zoom());
    return { left: r.x, top: r.y, width: r.width, height: r.height };
  }

  async replaceCurrentMatch(): Promise<void> {
    const m = this.findMatches()[this.findIndex()];
    if (m) await this.applyReplacement(m);
  }

  async replaceAllMatches(): Promise<void> {
    await this.applyReplacement();
  }

  private async applyReplacement(only?: SearchMatch): Promise<void> {
    const query = this.findQuery();
    if (!query) return;
    const blocks = await this.searchableBlocks();
    const updated = this.docSearch.replace(blocks, query, this.replaceText(), this.findOptions(), only);
    if (!updated.length) return;

    const updatedById = new Map(updated.map(u => [u.id, u]));
    const before = this.elements();
    const inEditor = new Set(before.map(e => e.id));
    // Pages whose text only lived in the search cache join the editor with this change.
    const touchedPages = new Set(updated.map(u => u.pageIndex));
    const added: EditElement[] = [];
    for (const p of touchedPages) {
      for (const b of this.searchCache.get(p) ?? []) {
        if (!inEditor.has(b.id)) added.push(updatedById.get(b.id) ?? b);
      }
    }
    const after = [...before.map(e => updatedById.get(e.id) ?? e), ...added];
    const count = only ? 1 : this.findMatches().length;

    this.history.execute({
      description: only ? 'Replace' : `Replace All (${count})`,
      execute: () => this.elements.set(after),
      undo: () => this.elements.set(before)
    });
    for (const p of touchedPages) this.searchCache.delete(p);
    void this.renderAllPages();
    await this.runFind(true);
  }

  ngOnInit(): void {
    void this.checkForResumableSession();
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

  private clearEditorTimers(): void {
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

  // --- PDF Loading ---
  onUploadRejected(event: UploadRejectionEvent): void {
    this.errorMessage.set(event.message);
  }

  async onFilesSelected(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    this.errorMessage.set(null);

    if (files.length > this.uploadLimits.maxFiles) {
      this.errorMessage.set(`Only ${this.uploadLimits.maxFiles} PDF file can be opened at a time.`);
      return;
    }

    const file = files[0];
    const batchCheck = validateUploadBatch([file], {
      limits: this.uploadLimits,
      replaceExisting: true
    });
    if (!batchCheck.valid) {
      this.errorMessage.set(batchCheck.error);
      return;
    }

    const validation = await this.browserPdf.validatePdf(file, {
      maxFileSizeBytes: this.uploadLimits.maxFileSizeBytes
    });
    if (!validation.isValid) {
      this.errorMessage.set(validation.error || 'The selected file is not a valid PDF.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const pdfBytes = new Uint8Array(buffer);
      await this.openPdfBytes(pdfBytes, file.name);
    } catch {
      this.errorMessage.set('Could not load the PDF document. Please verify the file is not corrupted.');
    }
  }

  // --- Password-protected PDFs ------------------------------------------------

  /** Shown while a protected file waits for its password. */
  readonly passwordPrompt = signal<{ fileName: string; error: string | null; busy: boolean } | null>(null);
  /** Info notice after opening a protected file (the download is not password-protected). */
  readonly protectedFileNotice = signal<string | null>(null);
  private pendingProtectedFile: { bytes: Uint8Array; fileName: string } | null = null;

  /** Opens a PDF, transparently decrypting protected files (asking for a password if needed). */
  async openPdfBytes(pdfBytes: Uint8Array, fileName: string): Promise<void> {
    this.protectedFileNotice.set(null);
    if (!(await isPdfEncrypted(pdfBytes))) {
      await this.loadPdfBytes(pdfBytes, fileName);
      return;
    }
    try {
      // Files restricted only by an owner password ("no editing") open with an empty password.
      const plain = await decryptPdf(pdfBytes, '');
      await this.loadPdfBytes(plain, fileName);
      this.protectedFileNotice.set(
        'This PDF had editing restrictions. They were removed so you can edit it; the downloaded copy will not be restricted.'
      );
    } catch (err) {
      if (err instanceof PdfPasswordRequiredError) {
        this.pendingProtectedFile = { bytes: pdfBytes, fileName };
        this.passwordPrompt.set({ fileName, error: null, busy: false });
        return;
      }
      if (err instanceof PdfUnsupportedEncryptionError) {
        this.errorMessage.set(err.message);
        return;
      }
      throw err;
    }
  }

  async submitPdfPassword(password: string): Promise<void> {
    const pending = this.pendingProtectedFile;
    const prompt = this.passwordPrompt();
    if (!pending || !prompt) return;
    this.passwordPrompt.set({ ...prompt, busy: true, error: null });
    try {
      const plain = await decryptPdf(pending.bytes, password);
      this.passwordPrompt.set(null);
      this.pendingProtectedFile = null;
      await this.loadPdfBytes(plain, pending.fileName);
      this.protectedFileNotice.set(
        'Unlocked in your browser. The downloaded copy will not be password-protected — use Protect PDF if you need to lock it again.'
      );
    } catch (err) {
      const message =
        err instanceof PdfPasswordRequiredError
          ? 'That password is not correct. Please try again.'
          : err instanceof Error
            ? err.message
            : 'Could not unlock this PDF.';
      this.passwordPrompt.set({ ...prompt, busy: false, error: message });
    }
  }

  cancelPdfPassword(): void {
    this.passwordPrompt.set(null);
    this.pendingProtectedFile = null;
  }

  /** Annotations of the open PDF that are shown as editable elements. */
  private annotationRefs = new Set<string>();

  /** Stops pdf.js painting the annotations that the editor draws itself. */
  private hideImportedAnnotations(proxy: any): void {
    for (const ref of this.annotationRefs) proxy.annotationStorage?.setValue(ref, { noView: true });
  }

  // --- Original text removed from the on-screen page ----------------------------------

  private readonly cleanPages = inject(CleanPageService);
  /** Per page, the text blocks whose original glyphs the canvas currently leaves out. */
  private readonly cleanTexts = signal<ReadonlyMap<number, ReadonlySet<string>>>(new Map());

  isErasedOnCanvas(el: EditElement): boolean {
    return !!this.cleanTexts().get(el.pageIndex)?.has(el.id);
  }

  private setCleanTexts(pageIndex: number, ids?: ReadonlySet<string>): void {
    if (!ids?.size && !this.cleanTexts().has(pageIndex)) return;
    const next = new Map(this.cleanTexts());
    if (ids?.size) next.set(pageIndex, ids);
    else next.delete(pageIndex);
    this.cleanTexts.set(next);
  }

  /** Page text whose original must not show: edited blocks and the selected one. */
  private erasedTexts(elements = this.elements()): TextEditElement[] {
    const selected = this.selectedElementId();
    return elements.filter(
      (e): e is TextEditElement =>
        e.type === 'text' && !!(e as TextEditElement).isPageTextLine && (!!(e as TextEditElement).isEdited || e.id === selected)
    );
  }

  private erasedKey(texts: TextEditElement[]): string {
    return texts.map(t => `${t.pageIndex}:${t.id}`).sort().join();
  }

  private readonly erasedTextKey = computed(() => this.erasedKey(this.erasedTexts()));
  private readonly erasedTextEffect = effect(() => {
    this.erasedTextKey();
    untracked(() => void this.renderVisiblePages());
  });

  private openCleanPage(pageIndex: number, texts: TextEditElement[]): Promise<CleanPage | null> {
    const bytes = this.currentPdfBytes();
    if (!bytes || !texts.length) return Promise.resolve(null);
    return this.cleanPages.get(bytes, pageIndex, texts, this.annotationRefs, data =>
      (pdfjsLib as any).getDocument({ data, verbosity: 0, isEvalSupported: false }).promise
    );
  }

  /** Page images the user deleted. Undo brings the element back, which overrides the entry. */
  private removedImages = new Map<string, PageImageSource>();
  /** Set while the file picker is choosing a replacement for a page image. */
  replaceImageId: string | null = null;
  readonly isUntouchedPageImage = isUntouchedPageImage;

  private deletedImages(elements = this.elements()): PageImageSource[] {
    const present = new Set(elements.map(e => e.id));
    return [...this.removedImages.values()].filter(source => !present.has(source.id));
  }

  private rememberRemovedImage(el: EditElement): void {
    if (isPageImage(el)) this.removedImages.set(el.id, el.pageImage!);
  }

  /** Page images the canvas must not paint: moved or deleted ones. */
  private readonly hiddenImages = computed(() => {
    const elements = this.elements();
    const moved = elements.filter(isPageImage).filter(e => !isUntouchedPageImage(e)).map(e => e.pageImage!);
    return [...moved, ...this.deletedImages(elements)];
  });
  private readonly hiddenImagesKey = computed(() => this.hiddenImages().map(s => s.id).sort().join());
  private readonly hiddenImagesEffect = effect(() => {
    this.hiddenImagesKey();
    untracked(() => void this.renderVisiblePages());
  });

  /** The page's own images as editable elements, skipping ones already added or deleted. */
  private async extractPageImages(page: PageDimensions): Promise<ImageEditElement[]> {
    try {
      const pdfPage = await this.cachedPdfDoc.getPage(page.pageIndex + 1);
      if (!pdfPage.ref) return [];
      const pageRef = `${pdfPage.ref.num}R${pdfPage.ref.gen || ''}`;
      const known = new Set([...this.elements().map(e => e.id), ...this.removedImages.keys()]);
      const result: ImageEditElement[] = [];
      for (const [n, found] of (await this.pdfRendering.pageImages(pdfPage)).entries()) {
        const id = `pimg-${pageRef}-${n}`;
        const preview = known.has(id) ? null : await this.imagePreview(pdfPage, found.objId);
        if (!preview) continue;
        const { xPt, yPt, widthPt, heightPt } = found;
        const box = { xPt, yPt, widthPt, heightPt };
        result.push({ id, type: 'image', pageIndex: page.pageIndex, ...box, ...preview, pageImage: { id, pageRef, ...box } });
      }
      return result;
    } catch (err) {
      console.warn(`Could not read the images of page ${page.pageIndex + 1}:`, err);
      return [];
    }
  }

  /** A picture of the decoded image, shown while it is being moved. */
  private async imagePreview(pdfPage: any, objId: string) {
    const store = objId.startsWith('g_') ? pdfPage.commonObjs : pdfPage.objs;
    // The timeout keeps a picture pdf.js never delivers from stalling the editor.
    const image: any = await new Promise(resolve => {
      setTimeout(resolve, 5000, null);
      store.get(objId, resolve);
    });
    if (!image?.width || !image.height) return null;
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    let source: CanvasImageSource | undefined = image.bitmap;
    if (!source && image.data) {
      const full = document.createElement('canvas');
      full.width = image.width;
      full.height = image.height;
      const pixels = new ImageData(image.width, image.height);
      const channels = image.data.length / (image.width * image.height);
      if (channels !== 3 && channels !== 4) return null;
      for (let p = 0, q = 0; q < image.data.length; p += 4, q += channels) {
        pixels.data.set(image.data.subarray(q, q + 3), p);
        pixels.data[p + 3] = channels === 4 ? image.data[q + 3] : 255;
      }
      full.getContext('2d')!.putImageData(pixels, 0, 0);
      source = full;
    }
    if (!source) return null;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), naturalWidth: image.width as number, naturalHeight: image.height as number };
  }

  /** Swaps a page image for the chosen picture: the original goes, a normal image takes its place. */
  private replacePageImage(targetId: string, picture: ImageEditElement): void {
    const old = this.elements().find(e => e.id === targetId);
    if (!old) return;
    const { xPt, yPt, widthPt, heightPt, rotation, pageIndex } = old;
    const next: ImageEditElement = { ...picture, xPt, yPt, widthPt, heightPt, rotation, pageIndex };
    this.history.execute({
      description: 'Replace Image',
      execute: () => {
        this.rememberRemovedImage(old);
        this.elements.update(list => list.map(e => (e.id === old.id ? next : e)));
        this.selectedElementId.set(next.id);
      },
      undo: () => {
        this.elements.update(list => list.map(e => (e.id === next.id ? old : e)));
        this.selectedElementId.set(old.id);
      }
    });
  }

  /** True once the user has changed something; what was read from the file doesn't count. */
  private hasUserEdits(elements = this.elements()): boolean {
    const kept = new Set(elements.filter(isImportedElement).map(e => e.annot!.ref));
    return kept.size < this.annotationRefs.size || this.deletedImages(elements).length > 0 || elements.some(e =>
      e.type === 'form-field'
        ? !e.existing || e.value !== e.originalValue
        : e.type === 'text' && (e as TextEditElement).isPageTextLine
          ? !!(e as TextEditElement).isEdited
          : !isImportedUnchanged(e) && !isUntouchedPageImage(e)
    );
  }

  async loadPdfBytes(pdfBytes: Uint8Array, fileName: string, session?: EditSession): Promise<void> {
    const loadSeq = ++this.pdfLoadSeq;
    this.clearEditorTimers();

    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    if (loadSeq !== this.pdfLoadSeq) return;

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

    if (this.cachedPdfDoc && typeof this.cachedPdfDoc.destroy === 'function') {
      void Promise.resolve(this.cachedPdfDoc.destroy()).catch(() => undefined);
      this.cachedPdfDoc = null;
    }

    this.currentFileHash = await EditSessionStoreService.hash(pdfBytes);
    if (loadSeq !== this.pdfLoadSeq) return;
    this.originalPagesKey = this.pagesKey(pageList);
    this.resumeOffer.set(null);
    this.restoreOffer.set(null);
    this.lastAutosaveAt.set(null);
    void this.sessionStore.latest().then(s => {
      if (s && s.fileHash === this.currentFileHash && loadSeq === this.pdfLoadSeq && s.elements.length > 0) {
        this.restoreOffer.set({ savedAt: s.savedAt, edits: s.elements.length });
      }
    });

    this.currentPdfBytes.set(pdfBytes);
    this.currentFileName.set(fileName);
    this.pages.set(pageList);
    this.currentPageIndex.set(0);
    const firstPg = pageList[0];
    if (firstPg) {
      this.zoom.set(
        this.viewportNav.computeFitWidthZoom(this.transform.getPageDisplaySize(firstPg, 1.0).width)
      );
    }
    const annotations = readAnnotations(doc);
    // A saved session's bytes can hold copies (duplicated or imported pages) that stay as they are.
    this.annotationRefs = new Set(session ? session.annotationRefs ?? [] : annotations.map(e => e.annot!.ref));
    this.removedImages = new Map((session?.removedImages ?? []).map(s => [s.id, s]));
    this.elements.set([...readFormFields(doc), ...annotations]);
    this.history.clear();
    this.pageThumbnails.set(new Map());
    this.renderedKeys.clear();
    this.cleanTexts.set(new Map());
    this.visibility.reset();
    this.areaSelectionService.clearSelection();
    this.ocrSummaryToast.set(null);
    this.lowConfidenceReviewWords.set([]);
    this.editorMode.set('annotate');
    this.viewMode.set('editor');
    this.layoutService.hideFooter();

    try {
      const proxy = await (pdfjsLib as any).getDocument({
        data: pdfBytes.slice(0),
        verbosity: 0,
        isEvalSupported: false
      }).promise;
      if (loadSeq !== this.pdfLoadSeq) {
        if (proxy && typeof proxy.destroy === 'function') {
          void Promise.resolve(proxy.destroy()).catch(() => undefined);
        }
        return;
      }
      this.hideImportedAnnotations(proxy);
      this.cachedPdfDoc = proxy;
      void this.generateThumbnails(loadSeq);
    } catch (err) {
      console.warn('PDF.js initial load warning:', err);
    }

    if (loadSeq !== this.pdfLoadSeq) return;

    this.initialRenderTimer = setTimeout(() => {
      this.initialRenderTimer = null;
      if (loadSeq === this.pdfLoadSeq && this.viewMode() === 'editor') {
        this.renderCurrentPageToCanvas();
      }
    }, 50);

    // Auto-launch guided tour for first-time editor visitors
    if (!this.guidedTourService.isTourCompleted('edit-pdf')) {
      this.guidedTourTimer = setTimeout(() => {
        this.guidedTourTimer = null;
        if (loadSeq === this.pdfLoadSeq && this.viewMode() === 'editor' && !this.guidedTourService.isActive()) {
          this.startGuidedTour(false);
        }
      }, 700);
    }
  }

  /**
   * Builds thumbnails progressively in the background (yielding between pages) and publishes
   * them in batches, so large documents stay responsive and thumbnails appear as they're ready.
   */
  private async generateThumbnails(loadSeq = this.pdfLoadSeq): Promise<void> {
    if (!this.cachedPdfDoc) return;
    const run = ++this.thumbnailRun;
    const stale = () => loadSeq !== this.pdfLoadSeq || run !== this.thumbnailRun;
    const thumbs = await this.pdfRendering.generateThumbnails(this.cachedPdfDoc, {
      shouldAbort: stale,
      onBatch: (partial) => {
        if (!stale()) this.pageThumbnails.set(partial);
      }
    });
    if (!stale()) {
      this.pageThumbnails.set(thumbs);
    }
  }


  getPageDisplaySize(page: PageDimensions): { width: number; height: number } {
    return this.transform.getPageDisplaySize(page, this.zoom());
  }

  getElementsByPage(pageIndex: number): EditElement[] {
    return this.elements().filter(e => e.pageIndex === pageIndex);
  }

  onPageClick(pageIndex: number, event: MouseEvent): void {
    event.stopPropagation();
    this.currentPageIndex.set(pageIndex);
    if (this.wasMarqueeDragged) {
      this.wasMarqueeDragged = false;
      return;
    }
    this.onCanvasClick(event, pageIndex);
  }

  onPageMouseDown(pageIndex: number, event: MouseEvent): void {
    this.currentPageIndex.set(pageIndex);
    if (this.activeTool() === 'highlight' && event.button === 0) {
      event.preventDefault();
      this.startHighlightDrag(pageIndex, event.clientX, event.clientY);
      return;
    }
    if (this.activeTool() === 'select' && this.editorMode() === 'annotate' && event.button === 0) {
      this.selectedElementId.set(null);
      const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
      if (pageEl) {
        const rect = pageEl.getBoundingClientRect();
        this.areaSelectionService.startMarquee(pageIndex, event.clientX - rect.left, event.clientY - rect.top);
        this.wasMarqueeDragged = false;
      }
      return;
    }
    this.activeDrawingPageIndex.set(pageIndex);
    this.onCanvasMouseDown(event);
  }

  onPageMouseMove(pageIndex: number, event: MouseEvent): void {
    if (this.areaSelectionService.marquee()) {
      const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
      if (pageEl) {
        this.wasMarqueeDragged = true;
        const rect = pageEl.getBoundingClientRect();
        this.areaSelectionService.updateMarquee(event.clientX - rect.left, event.clientY - rect.top);
      }
      return;
    }
    if (this.activeTool() === 'shapes' && this.shapeType() === 'polygon' && this.draftPolygonPoints().length > 0) {
      if (this.draftPolygonPageIndex() === pageIndex) {
        const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
          || this.pageCanvasRef?.nativeElement;
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          this.draftPolygonCursor.set({
            xScreen: event.clientX - rect.left,
            yScreen: event.clientY - rect.top
          });
        }
      }
    }
    if (this.isHighlighting) {
      this.moveHighlightDrag(event.clientX, event.clientY);
      return;
    }
    if (this.isDrawingActive()) {
      if (this.activeDrawingPageIndex() === pageIndex) {
        this.onCanvasMouseMove(event);
      }
    } else {
      this.onCanvasMouseMove(event);
    }
  }

  onPageTouchStart(pageIndex: number, event: TouchEvent): void {
    this.currentPageIndex.set(pageIndex);
    if (this.activeTool() === 'highlight' && event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.startHighlightDrag(pageIndex, t.clientX, t.clientY);
      return;
    }
    if (this.activeTool() === 'select' && this.editorMode() === 'annotate' && event.touches.length > 0) {
      this.selectedElementId.set(null);
      const t = event.touches[0];
      const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
      if (pageEl) {
        const rect = pageEl.getBoundingClientRect();
        this.areaSelectionService.startMarquee(pageIndex, t.clientX - rect.left, t.clientY - rect.top);
        this.wasMarqueeDragged = false;
      }
      return;
    }
    this.activeDrawingPageIndex.set(pageIndex);
    this.onCanvasTouchStart(event);
  }

  onPageTouchMove(pageIndex: number, event: TouchEvent): void {
    if (this.areaSelectionService.marquee() && event.touches.length > 0) {
      const t = event.touches[0];
      const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
      if (pageEl) {
        this.wasMarqueeDragged = true;
        const rect = pageEl.getBoundingClientRect();
        this.areaSelectionService.updateMarquee(t.clientX - rect.left, t.clientY - rect.top);
      }
      return;
    }
    if (this.isHighlighting && event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.moveHighlightDrag(t.clientX, t.clientY);
      return;
    }
    if (this.isDrawingActive()) {
      if (this.activeDrawingPageIndex() === pageIndex) {
        this.onCanvasTouchMove(event);
      }
    } else {
      this.onCanvasTouchMove(event);
    }
  }

  private isScrollTicking = false;

  onViewportScroll(): void {
    if (this.isUserScrollingToPage || this.isScrollTicking) return;
    this.isScrollTicking = true;

    requestAnimationFrame(() => {
      this.isScrollTicking = false;
      if (this.isUserScrollingToPage) return;

      const vp = this.canvasViewportRef?.nativeElement;
      if (!vp) return;

      const vpRect = vp.getBoundingClientRect();
      const vpCenterY = vpRect.top + vpRect.height / 2;

      let closestPageIndex = 0;
      let minDistance = Infinity;

      for (let i = 0; i < this.pages().length; i++) {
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

      if (closestPageIndex !== this.currentPageIndex()) {
        this.currentPageIndex.set(closestPageIndex);
        this.scrollActiveThumbnailIntoView(closestPageIndex);
      }
    });
  }

  scrollToPage(index: number): void {
    if (index < 0 || index >= this.pages().length) return;
    this.currentPageIndex.set(index);
    this.scrollActiveThumbnailIntoView(index);

    const pageEl = document.getElementById(`pdf-page-${index}`);
    if (pageEl) {
      this.isUserScrollingToPage = true;
      pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => {
        this.isUserScrollingToPage = false;
      }, 500);
    }
  }

  /**
   * Invalidates every page and re-renders the ones near the viewport. Pages further away are
   * rendered lazily when they scroll into view (see onPageVisibilityChange).
   */
  async renderAllPages(): Promise<void> {
    this.renderGeneration++;
    await this.renderVisiblePages();
  }

  private onPageVisibilityChange(change: VisibilityChange): void {
    if (change.entered.length) {
      void this.renderVisiblePages();
      if (this.editorMode() === 'edit') void this.extractTextLazily(change.entered);
    }
    for (const i of change.released) {
      // Keep the current page alive even if the observer reports it (e.g. extreme zoom).
      if (i === this.currentPageIndex()) continue;
      const canvas = document.getElementById(`pdf-canvas-${i}`) as HTMLCanvasElement | null;
      if (canvas) this.pdfRendering.releaseCanvas(canvas);
      this.renderedKeys.delete(i);
      this.setCleanTexts(i);
    }
  }

  /** Renders near-viewport pages (nearest first) whose pixels are out of date. */
  private async renderVisiblePages(): Promise<void> {
    if (!this.cachedPdfDoc) {
      const bytes = this.currentPdfBytes();
      if (bytes) {
        this.cachedPdfDoc = await (pdfjsLib as any).getDocument({
          data: bytes.slice(0),
          verbosity: 0,
          isEvalSupported: false
        }).promise;
        this.hideImportedAnnotations(this.cachedPdfDoc);
      }
    }
    if (!this.cachedPdfDoc) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const viewport = this.canvasViewportRef?.nativeElement;
    this.visibility.attach(viewport);
    this.visibility.observePages(viewport);
    // On first load, wait for the browser's initial visibility report instead of rendering all.
    await this.visibility.whenReady();

    const generation = this.renderGeneration;
    const order = this.visibility.pagesToRender(this.pages().length, this.currentPageIndex());

    for (const i of order) {
      // A newer invalidation started its own pass; let that one do the work.
      if (generation !== this.renderGeneration) return;
      // Skip pages that scrolled away while earlier pages in this pass were rendering.
      if (!this.visibility.isStillNear(i, this.currentPageIndex())) continue;
      const pageInfo = this.pages()[i];
      if (!pageInfo) continue;
      const erased = this.erasedTexts().filter(t => t.pageIndex === i);
      const erasedKey = this.erasedKey(erased);
      const key = `${generation}|${this.zoom()}|${dpr}|${this.hiddenImagesKey()}|${erasedKey}`;
      if (this.renderedKeys.get(i) === key) continue;
      const canvas = document.getElementById(`pdf-canvas-${i}`) as HTMLCanvasElement | null;
      if (!canvas) continue;

      try {
        const render = (clean?: any) => this.pdfRendering.renderPageToCanvas(
          this.cachedPdfDoc, pageInfo, canvas, dpr, this.zoom(), this.hiddenImages(), clean
        );
        const cover = (ctx: CanvasRenderingContext2D, texts: TextEditElement[]) => {
          for (const textEl of texts) this.whiteoutOriginalTextOnCanvas(textEl, ctx, pageInfo, dpr);
        };

        // Colours are sampled from the original pixels, so paint those once for new blocks.
        if (erased.some(t => !t.backgroundColor)) {
          this.setCleanTexts(i);
          const original = await render();
          if (!original) continue;
          cover(original, erased);
        }

        const clean = await this.openCleanPage(i, erased);
        // The selection or an edit moved on meanwhile; the pass it started takes over.
        if (generation !== this.renderGeneration) return;
        if (this.erasedKey(this.erasedTexts().filter(t => t.pageIndex === i)) !== erasedKey) continue;

        const ctx = await render(clean?.doc);
        if (ctx) {
          this.setCleanTexts(i);
          cover(ctx, erased.filter(t => !clean?.removed.has(t.id)));
          this.setCleanTexts(i, clean?.removed);
          this.renderedKeys.set(i, key);
        }
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.warn(`PDF render page ${i + 1} warning:`, err);
        }
      }
    }
  }

  async renderCurrentPageToCanvas(): Promise<void> {
    await this.renderAllPages();
  }

  /**
   * Directly paints a solid white rectangle onto the PDF canvas over the original text bounding box.
   * Uses precise per-line bounds so that nearby table lines, horizontal rules, and borders remain intact.
   */
  whiteoutOriginalTextOnCanvas(
    textEl: TextEditElement,
    existingCtx?: CanvasRenderingContext2D,
    pageInfoParam?: PageDimensions,
    dprParam?: number
  ): void {
    const pageIndex = textEl.pageIndex;
    if (this.isErasedOnCanvas(textEl)) return;
    const pageInfo = pageInfoParam || this.pages()[pageIndex];
    if (!pageInfo) return;

    const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
      || this.pageCanvasRef?.nativeElement;
    if (!canvas) return;

    const ctx = existingCtx || canvas.getContext('2d');
    if (!ctx) return;

    const dpr = dprParam !== undefined
      ? dprParam
      : (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

    if (!textEl.backgroundColor) {
      const overlappingHighlight = this.elements().find(el =>
        el.type === 'highlight' &&
        el.pageIndex === pageIndex &&
        !(
          textEl.xPt + textEl.widthPt < el.xPt ||
          textEl.xPt > el.xPt + el.widthPt ||
          textEl.yPt + textEl.heightPt < el.yPt ||
          textEl.yPt > el.yPt + el.heightPt
        )
      ) as HighlightEditElement | undefined;

      if (overlappingHighlight) {
        textEl.backgroundColor = overlappingHighlight.color || '#fef08a';
      } else {
        try {
          const sr = this.transform.pdfRectToScreenRect(
            { xPt: textEl.xPt, yPt: textEl.yPt, widthPt: textEl.widthPt, heightPt: textEl.heightPt },
            pageInfo,
            this.zoom()
          );
          const sampleX = Math.max(0, Math.min(canvas.width - 1, Math.round(sr.x * dpr)));
          const sampleY = Math.max(0, Math.min(canvas.height - 1, Math.round(Math.max(0, sr.y - 1) * dpr)));
          const px = ctx.getImageData(sampleX, sampleY, 1, 1).data;
          if (px && px[3] > 200) {
            const hex = `#${[px[0], px[1], px[2]].map(v => v.toString(16).padStart(2, '0')).join('')}`;
            textEl.backgroundColor = hex;
            const lum = (0.299 * px[0] + 0.587 * px[1] + 0.114 * px[2]) / 255;
            if (lum < 0.45 && (!textEl.color || textEl.color.startsWith('var('))) {
              textEl.color = '#ffffff';
            }
          }
        } catch {
          // Ignore canvas readback failures in non-browser/tainted contexts
        }
      }
    }

    this.pdfRendering.whiteoutOriginalText(textEl, ctx, pageInfo, dpr, this.zoom());
  }

  // --- Page Navigation & Zoom ---
  setPageIndex(index: number, resetViewportScroll = true): void {
    if (index >= 0 && index < this.pages().length) {
      this.scrollToPage(index);
      setTimeout(() => {
        if (this.editorMode() === 'edit') {
          this.makePageTextEditable();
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

    const totalPages = this.pages().length;
    if (totalPages <= 1) {
      return;
    }

    const vp = this.canvasViewportRef?.nativeElement;
    if (!vp) {
      return;
    }

    const maxScroll = vp.scrollHeight - vp.clientHeight;
    const isAtBottom = maxScroll <= 12 || vp.scrollTop >= maxScroll - 16;
    const isAtTop = maxScroll <= 12 || vp.scrollTop <= 16;

    if (this.isPageSwitching) {
      return;
    }

    clearTimeout(this.wheelResetTimer);
    this.wheelResetTimer = setTimeout(() => {
      this.wheelAccumulator = 0;
    }, 200);

    // Scrolling down (towards next page)
    if (event.deltaY > 0) {
      if (isAtBottom && this.currentPageIndex() < totalPages - 1) {
        this.wheelAccumulator += event.deltaY;
        if (this.wheelAccumulator >= 35) {
          this.isPageSwitching = true;
          this.wheelAccumulator = 0;
          this.setPageIndex(this.currentPageIndex() + 1, true);
          setTimeout(() => {
            this.isPageSwitching = false;
            this.wheelAccumulator = 0;
          }, 320);
        }
      }
    } else if (event.deltaY < 0) {
      // Scrolling up (towards previous page)
      if (isAtTop && this.currentPageIndex() > 0) {
        this.wheelAccumulator += event.deltaY;
        if (this.wheelAccumulator <= -35) {
          this.isPageSwitching = true;
          this.wheelAccumulator = 0;
          this.setPageIndex(this.currentPageIndex() - 1, false);
          requestAnimationFrame(() => {
            if (vp) {
              vp.scrollTop = Math.max(0, vp.scrollHeight - vp.clientHeight);
            }
          });
          setTimeout(() => {
            this.isPageSwitching = false;
            this.wheelAccumulator = 0;
          }, 320);
        }
      }
    }
  }

  prevPage(): void {
    this.scrollToPage(this.viewportNav.prevPage(this.currentPageIndex()));
  }

  nextPage(): void {
    this.scrollToPage(this.viewportNav.nextPage(this.currentPageIndex(), this.pages().length));
  }

  zoomIn(): void {
    this.zoom.set(this.viewportNav.zoomIn(this.zoom()));
    setTimeout(() => this.renderCurrentPageToCanvas(), 20);
  }

  zoomOut(): void {
    this.zoom.set(this.viewportNav.zoomOut(this.zoom()));
    setTimeout(() => this.renderCurrentPageToCanvas(), 20);
  }

  resetZoom(): void {
    const active = this.pages()[this.currentPageIndex()] || this.pages()[0];
    const widthAt100 = active ? this.transform.getPageDisplaySize(active, 1.0).width : undefined;
    this.zoom.set(this.viewportNav.resetZoom(widthAt100));
    setTimeout(() => this.renderCurrentPageToCanvas(), 20);
  }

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
        setTimeout(() => this.renderCurrentPageToCanvas(), 20);
      }
    }
  }

  // --- Structural page tools (insert / duplicate / import / page numbers) -------------

  private readonly pageStructure = inject(PageStructureService);
  readonly isRestructuring = signal(false);
  private insertPdfTarget = 0;

  /** Replaces the working document (bytes, layout, edits) and re-renders, without resetting the editor. */
  private async swapDocument(bytes: Uint8Array, pages: PageDimensions[], elements: EditElement[]): Promise<void> {
    const loadSeq = this.pdfLoadSeq;
    const proxy = await (pdfjsLib as any).getDocument({ data: bytes.slice(0), verbosity: 0, isEvalSupported: false }).promise;
    if (loadSeq !== this.pdfLoadSeq) return;
    const old = this.cachedPdfDoc;
    this.hideImportedAnnotations(proxy);
    this.cachedPdfDoc = proxy;
    if (old && typeof old.destroy === 'function') void Promise.resolve(old.destroy()).catch(() => undefined);
    this.currentPdfBytes.set(bytes);
    this.originalPagesKey = this.pagesKey(pages);
    this.pages.set(pages);
    this.elements.set(elements);
    this.selectedElementId.set(null);
    if (this.currentPageIndex() >= pages.length) this.currentPageIndex.set(Math.max(0, pages.length - 1));
    this.renderedKeys.clear();
    this.cleanTexts.set(new Map());
    this.visibility.reset();
    this.searchCache.clear();
    void this.generateThumbnails();
    setTimeout(() => void this.renderAllPages(), 0);
  }

  /** Runs a structural change as one undoable command. */
  private async restructure(description: string, plan: PagePlanItem[], focusIndex?: number): Promise<void> {
    const bytes = this.currentPdfBytes();
    if (!bytes || this.isRestructuring()) return;
    this.isRestructuring.set(true);
    try {
      const before = { bytes, pages: this.pages(), elements: this.elements() };
      const after = await this.pageStructure.apply(bytes, before.pages, before.elements, plan);
      this.history.execute({
        description,
        execute: () => void this.swapDocument(after.bytes, after.pages, after.elements),
        undo: () => void this.swapDocument(before.bytes, before.pages, before.elements)
      });
      if (focusIndex !== undefined) setTimeout(() => this.scrollToPage(focusIndex), 150);
    } catch (err) {
      console.error('Page operation failed:', err);
      this.errorMessage.set('That page operation could not be completed.');
    } finally {
      this.isRestructuring.set(false);
    }
  }

  insertBlankPage(afterIndex = this.currentPageIndex()): void {
    const ref = this.pages()[afterIndex] ?? this.pages()[0];
    const swap = (ref?.rotation ?? 0) % 180 !== 0;
    const widthPt = ref ? (swap ? ref.heightPt : ref.widthPt) : 595;
    const heightPt = ref ? (swap ? ref.widthPt : ref.heightPt) : 842;
    void this.restructure(
      'Insert Blank Page',
      PageStructureService.planWithInsert(this.pages().length, afterIndex + 1, [{ kind: 'blank', widthPt, heightPt }]),
      afterIndex + 1
    );
  }

  duplicatePage(index = this.currentPageIndex()): void {
    void this.restructure(
      'Duplicate Page',
      PageStructureService.planWithInsert(this.pages().length, index + 1, [{ kind: 'existing', displayIndex: index, copyEdits: true }]),
      index + 1
    );
  }

  /** Moves a page to a new position (used by thumbnail drag & drop and move buttons). */
  movePage(from: number, to: number): void {
    const n = this.pages().length;
    if (from === to || from < 0 || to < 0 || from >= n || to >= n) return;
    const order = Array.from({ length: n }, (_, i) => i);
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    void this.restructure('Move Page', order.map(i => ({ kind: 'existing' as const, displayIndex: i })), to);
  }

  /** Opens a file picker to insert another PDF after the given page. */
  chooseInsertPdf(afterIndex = this.currentPageIndex()): void {
    this.insertPdfTarget = afterIndex + 1;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void this.insertPdfFile(file, this.insertPdfTarget);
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
          this.errorMessage.set(`"${file.name}" is password-protected. Open and unlock it first, then insert it.`);
          return;
        }
      }
      const other = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      const items: PagePlanItem[] = other.getPageIndices().map(i => ({ kind: 'external', doc: other, pageIndex: i }));
      await this.restructure(
        `Insert ${items.length} Page${items.length === 1 ? '' : 's'} from ${file.name}`,
        PageStructureService.planWithInsert(this.pages().length, at, items),
        at
      );
    } catch (err) {
      console.error('Insert PDF failed:', err);
      this.errorMessage.set(`Could not insert "${file.name}". Please check it is a valid PDF.`);
    }
  }

  /** Adds editable "Page N of M" text boxes at the bottom centre of every page (one undo step). */
  addPageNumbers(format: 'n' | 'n-of-m' = 'n-of-m'): void {
    const footer = format === 'n' ? '{page}' : 'Page {page} of {total}';
    // Own id prefix, so changing the header and footer leaves the numbers alone.
    const added = buildHeaderFooter(this.pages(), { header: '', footer, align: 'center' })
      .map(e => ({ ...e, id: `pgnum-${e.id}` }));
    const ids = new Set(added.map(e => e.id));
    this.history.execute({
      description: 'Add Page Numbers',
      execute: () => this.elements.update(list => [...list, ...added]),
      undo: () => this.elements.update(list => list.filter(e => !ids.has(e.id)))
    });
  }

  // --- Header & footer -----------------------------------------------------------

  readonly hasHeaderFooter = computed(() => this.elements().some(isHeaderFooter));

  /** Replaces any earlier header and footer lines with the new ones. */
  applyHeaderFooter(settings: HeaderFooterSettings): void {
    this.setHeaderFooter(buildHeaderFooter(this.pages(), settings));
  }

  setHeaderFooter(added: TextEditElement[]): void {
    const removed = this.elements().filter(isHeaderFooter);
    const ids = new Set(added.map(e => e.id));
    this.selectedElementId.set(null);
    this.history.execute({
      description: 'Header and footer',
      execute: () => this.elements.update(list => [...list.filter(e => !isHeaderFooter(e)), ...added]),
      undo: () => this.elements.update(list => [...list.filter(e => !ids.has(e.id)), ...removed])
    });
  }

  // --- Crop ----------------------------------------------------------------------

  /** The current page's crop as seen on screen, in millimetres. */
  readonly currentCropMm = computed<PageCrop>(
    () => {
      const page = this.pages()[this.currentPageIndex()];
      const crop = toVisualCrop(page?.crop ?? { top: 0, right: 0, bottom: 0, left: 0 }, page?.rotation ?? 0);
      const mm = (pt: number) => Math.round((pt / POINTS_PER_MM) * 10) / 10;
      return { top: mm(crop.top), right: mm(crop.right), bottom: mm(crop.bottom), left: mm(crop.left) };
    },
    // Equal margins on another page must not reset what is being typed.
    { equal: (a, b) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left }
  );

  readonly currentPageSizeMm = computed(() => {
    const page = this.pages()[this.currentPageIndex()];
    if (!page) return { width: 0, height: 0 };
    const turned = page.rotation % 180 !== 0;
    return {
      width: (turned ? page.heightPt : page.widthPt) / POINTS_PER_MM,
      height: (turned ? page.widthPt : page.heightPt) / POINTS_PER_MM
    };
  });

  /** Crop margins of `page` in CSS pixels, as seen on screen. */
  cropInsets(page: PageDimensions): PageCrop {
    const visual = toVisualCrop(page.crop!, page.rotation);
    const scale = this.getPageDisplaySize(page).width / (page.rotation % 180 ? page.heightPt : page.widthPt);
    return { top: visual.top * scale, right: visual.right * scale, bottom: visual.bottom * scale, left: visual.left * scale };
  }

  applyCrop({ margins, allPages }: { margins: PageCrop; allPages: boolean }): void {
    const visual = {
      top: margins.top * POINTS_PER_MM, right: margins.right * POINTS_PER_MM,
      bottom: margins.bottom * POINTS_PER_MM, left: margins.left * POINTS_PER_MM
    };
    let skipped = 0;
    this.setCrops(allPages, page => {
      const crop = fromVisualCrop(visual, page.rotation);
      if (cropFits(crop, page)) return crop;
      skipped++;
      return page.crop;
    });
    if (skipped) this.errorMessage.set(`${skipped} page(s) are too small for these margins and were not cropped.`);
  }

  removeCrop(): void {
    this.setCrops(false, () => undefined);
  }

  private setCrops(allPages: boolean, next: (page: PageDimensions) => PageCrop | undefined): void {
    const current = this.currentPageIndex();
    const changes = new Map(
      this.pages()
        .filter(p => allPages || p.pageIndex === current)
        .map(p => [p.pageIndex, { before: p.crop, after: next(p) }])
    );
    const set = (key: 'before' | 'after') =>
      this.pages.update(list => list.map(p => (changes.has(p.pageIndex) ? { ...p, crop: changes.get(p.pageIndex)![key] } : p)));
    this.history.execute({ description: 'Crop pages', execute: () => set('after'), undo: () => set('before') });
  }

  rotatePage(pageIndex: number): void {
    if (pageIndex < 0 || pageIndex >= this.pages().length) return;
    const page = this.pages()[pageIndex];
    const oldRotation = page.rotation;
    const newRotation = (oldRotation + 90) % 360;

    const cmd: Command = {
      description: `Rotate Page ${pageIndex + 1}`,
      execute: () => {
        this.pages.update(list =>
          list.map(p => (p.pageIndex === pageIndex ? { ...p, rotation: newRotation } : p))
        );
        this.updateThumbnailForPage(pageIndex);
        if (this.currentPageIndex() === pageIndex) {
          setTimeout(() => this.renderCurrentPageToCanvas(), 20);
        }
      },
      undo: () => {
        this.pages.update(list =>
          list.map(p => (p.pageIndex === pageIndex ? { ...p, rotation: oldRotation } : p))
        );
        this.updateThumbnailForPage(pageIndex);
        if (this.currentPageIndex() === pageIndex) {
          setTimeout(() => this.renderCurrentPageToCanvas(), 20);
        }
      }
    };

    this.history.execute(cmd);
  }

  rotateCurrentPage(): void {
    this.rotatePage(this.currentPageIndex());
  }

  deletePage(pageIndex: number): void {
    if (this.pages().length <= 1) {
      this.errorMessage.set('A document must have at least one page.');
      return;
    }
    const removedPage = this.pages()[pageIndex];
    const removedElements = this.elements().filter(e => e.pageIndex === pageIndex);

    const cmd: Command = {
      description: `Delete Page ${pageIndex + 1}`,
      execute: () => {
        this.pages.update(list => {
          const updated = list.filter((_, i) => i !== pageIndex);
          return updated.map((p, i) => ({ ...p, pageIndex: i }));
        });
        this.elements.update(list =>
          list
            .filter(e => e.pageIndex !== pageIndex)
            .map(e => (e.pageIndex > pageIndex ? { ...e, pageIndex: e.pageIndex - 1 } : e))
        );
        this.currentPageIndex.set(Math.min(pageIndex, this.pages().length - 1));
        this.generateThumbnails();
        setTimeout(() => this.renderCurrentPageToCanvas(), 20);
      },
      undo: () => {
        this.pages.update(list => {
          const copy = [...list];
          copy.splice(pageIndex, 0, removedPage);
          return copy.map((p, i) => ({ ...p, pageIndex: i }));
        });
        this.elements.update(list => {
          const shifted = list.map(e => (e.pageIndex >= pageIndex ? { ...e, pageIndex: e.pageIndex + 1 } : e));
          return [...shifted, ...removedElements];
        });
        this.currentPageIndex.set(pageIndex);
        this.generateThumbnails();
        setTimeout(() => this.renderCurrentPageToCanvas(), 20);
      }
    };

    this.history.execute(cmd);
  }

  deleteCurrentPage(): void {
    this.deletePage(this.currentPageIndex());
  }

  private async updateThumbnailForPage(pageIndex: number): Promise<void> {
    if (!this.cachedPdfDoc || pageIndex < 0 || pageIndex >= this.pages().length) return;
    try {
      const pdfPage = await this.cachedPdfDoc.getPage(pageIndex + 1);
      const pageDim = this.pages()[pageIndex];
      const unscaled = pdfPage.getViewport({ scale: 1.0, rotation: pageDim.rotation || 0 });
      const scale = 120 / Math.max(unscaled.width, unscaled.height);
      const viewport = pdfPage.getViewport({ scale, rotation: pageDim.rotation || 0 });

      const offscreen = document.createElement('canvas');
      offscreen.width = Math.floor(viewport.width);
      offscreen.height = Math.floor(viewport.height);
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        await pdfPage.render({ canvasContext: ctx, viewport }).promise;
        const currentThumbs = new Map(this.pageThumbnails());
        currentThumbs.set(pageIndex, offscreen.toDataURL('image/png'));
        this.pageThumbnails.set(currentThumbs);
      }
    } catch {
      // Best effort
    }
  }

  toggleLeftSidebar(): void {
    this.isLeftSidebarCollapsed.update(v => !v);
  }

  private dragStartBaseline: number | undefined;

  private cancelInFlightCanvasGestures(): void {
    if (this.isDrawingActive()) {
      this.isDrawingActive.set(false);
      this.activeDrawingPath.set('');
      this.freehandDrawing.cancelDrawing();
    }
    this.finishGroupDrag();
    if (this.isHighlighting) {
      this.isHighlighting = false;
      this.liveHighlightRect.set(null);
      this.freehandDrawing.cancelHighlightDrag();
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.isDraggingElement = false;
      this.isResizingElement = false;
      this.isRotatingElement = false;
      this.draggedElementId = null;
      this.resizingElementId = null;
      this.rotatingElementId = null;
    }
    if (this.areaSelectionService.marquee()) {
      this.areaSelectionService.marquee.set(null);
    }
    this.wasMarqueeDragged = false;
  }

  // --- Tool Selection & Canvas Interaction ---
  selectTool(tool: EditToolType): void {
    this.cancelInFlightCanvasGestures();

    // If the clicked tool is already active, deselect it (toggle off to null)
    if (this.activeTool() === tool) {
      if (this.draftPolygonPoints().length > 0) {
        this.cancelPolygonShape();
      }
      this.selectedElementId.set(null);
      this.areaSelectionService.clearSelection();
      this.activeTool.set(null);
      return;
    }

    if (this.draftPolygonPoints().length > 0 && tool !== 'shapes') {
      this.cancelPolygonShape();
    }
    this.activeTool.set(tool);
    if (tool !== 'select') {
      this.selectedElementId.set(null);
      this.areaSelectionService.clearSelection();
    }
  }

  onCanvasClick(event: MouseEvent, targetPageIndex?: number): void {
    if (this.isDrawingActive() || this.justFinishedHighlightDrag) return;
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
      || this.pageCanvasRef?.nativeElement;
    if (!page || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;

    const pdfPt = this.transform.screenPointToPdfPoint({ x: screenX, y: screenY }, page, this.zoom());

    switch (this.activeTool()) {
      case 'select':
      case null:
        if (!this.wasMarqueeDragged) {
          this.areaSelectionService.clearSelection();
          this.selectedElementId.set(null);
        }
        break;
      case 'text':
        this.addTextElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'shapes':
        if (this.shapeType() === 'polygon') {
          this.handlePolygonCanvasClick(pdfPt, { x: screenX, y: screenY }, page.pageIndex);
        } else {
          this.addShapeElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        }
        break;
      case 'highlight':
        this.addHighlightElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'whiteout':
        this.addWhiteoutElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'redact':
        this.addRedactElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'sign':
        this.addSignatureElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'link':
        this.addLinkElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'note':
        this.addNoteElement(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
      case 'form':
        this.addFormField(pdfPt.xPt, pdfPt.yPt, page.pageIndex);
        break;
    }
  }

  // --- Freehand Draw Handlers & Real-Time Smooth Spline ---
  onCanvasMouseDown(event: MouseEvent): void {
    if (this.activeTool() !== 'draw') return;
    this.startDrawing(event.clientX, event.clientY);
  }

  handleDragOrResizeMove(event: MouseEvent): void {
    if (this.isRotatingElement && this.rotatingElementId) {
      this.handleRotateMove(event);
      return;
    }
    if (this.groupDrag) {
      const drag = this.groupDrag;
      const primary = drag.before.find(e => e.id === drag.id);
      const page = this.pages().find(p => p.pageIndex === primary?.pageIndex);
      if (!page) return;
      const dxScreen = event.clientX - this.dragStartMouse.x;
      const dyScreen = event.clientY - this.dragStartMouse.y;
      if (Math.abs(dxScreen) < 3 && Math.abs(dyScreen) < 3) return;
      const moved = this.canvasInteraction.calculateDragMove(dxScreen, dyScreen, this.zoom(), drag, page);
      this.elements.set(shiftElements(drag.before, this.selectedIds(), moved.xPt - drag.xPt, moved.yPt - drag.yPt));
      return;
    }
    if (this.isDraggingElement && this.draggedElementId) {
      const draggedEl = this.elements().find(e => e.id === this.draggedElementId);
      const page = draggedEl
        ? (this.pages().find(p => p.pageIndex === draggedEl.pageIndex) || this.currentPage())
        : this.currentPage();
      if (!page) return;

      if (draggedEl && draggedEl.type === 'text' && (draggedEl as TextEditElement).isPageTextLine) {
        const textEl = draggedEl as TextEditElement;
        if (!textEl.isEdited) {
          textEl.isEdited = true;
          this.whiteoutOriginalTextOnCanvas(textEl);
        }
      }

      const dxScreen = event.clientX - this.dragStartMouse.x;
      const dyScreen = event.clientY - this.dragStartMouse.y;
      const moved = this.canvasInteraction.calculateDragMove(
        dxScreen,
        dyScreen,
        this.zoom(),
        this.dragStartElementPos,
        page
      );
      const dxFromStart = moved.xPt - this.dragStartElementPos.xPt;
      const dyFromStart = moved.yPt - this.dragStartElementPos.yPt;

      this.elements.update(list =>
        list.map(e => {
          if (e.id !== this.draggedElementId) return e;
          if (e.type === 'draw' && this.dragStartDrawPoints) {
            return {
              ...e,
              xPt: moved.xPt,
              yPt: moved.yPt,
              points: this.dragStartDrawPoints.map(pt => ({
                xPt: pt.xPt + dxFromStart,
                yPt: pt.yPt + dyFromStart
              }))
            };
          }
          if (e.type === 'text' && this.dragStartBaseline !== undefined) {
            return { ...e, xPt: moved.xPt, yPt: moved.yPt, baselineY: this.dragStartBaseline + dyFromStart };
          }
          return { ...e, xPt: moved.xPt, yPt: moved.yPt };
        })
      );
      return;
    }

    if (this.isResizingElement && this.resizingElementId && this.resizeHandle) {
      const resizingEl = this.elements().find(e => e.id === this.resizingElementId);
      if (!resizingEl) return;
      const page = this.pages().find(p => p.pageIndex === resizingEl.pageIndex) || this.currentPage();
      if (!page) return;

      const startScreen = this.transform.pdfRectToScreenRect(
        {
          xPt: this.resizeStartRect.xPt,
          yPt: this.resizeStartRect.yPt,
          widthPt: this.resizeStartRect.widthPt,
          heightPt: this.resizeStartRect.heightPt
        },
        page,
        this.zoom()
      );

      const dx = event.clientX - this.resizeStartMouse.x;
      const dy = event.clientY - this.resizeStartMouse.y;
      const isPreserveAspect = resizingEl.type === 'image' || resizingEl.type === 'sign';

      const resized = this.canvasInteraction.calculateResize(
        this.resizeHandle,
        dx,
        dy,
        startScreen,
        isPreserveAspect,
        page,
        this.zoom()
      );

      this.elements.update(list =>
        list.map(e => {
          if (e.id !== this.resizingElementId) return e;
          if (e.type === 'draw' && this.resizeStartDrawPoints) {
            const oldW = Math.max(1, this.resizeStartRect.widthPt);
            const oldH = Math.max(1, this.resizeStartRect.heightPt);
            const scaleX = resized.widthPt / oldW;
            const scaleY = resized.heightPt / oldH;
            return {
              ...e,
              ...resized,
              points: this.resizeStartDrawPoints.map(pt => ({
                xPt: resized.xPt + (pt.xPt - this.resizeStartRect.xPt) * scaleX,
                yPt: resized.yPt + (pt.yPt - this.resizeStartRect.yPt) * scaleY
              }))
            };
          }
          return { ...e, ...resized };
        })
      );
    }
  }

  finishDragOrResize(): void {
    if (this.isRotatingElement) {
      this.finishRotate();
      return;
    }
    if (this.isDraggingElement && this.draggedElementId) {
      const draggedId = this.draggedElementId;
      const el = this.elements().find(e => e.id === draggedId);
      const startPos = { ...this.dragStartElementPos };
      const startDrawPts = this.dragStartDrawPoints ? this.dragStartDrawPoints.map(p => ({ ...p })) : null;
      const startPageIndex = this.dragStartPageIndex;
      const startBaseline = this.dragStartBaseline;

      this.isDraggingElement = false;
      this.draggedElementId = null;
      this.dragStartDrawPoints = null;

      if (!el) return;

      const originPage = this.pages().find(p => p.pageIndex === startPageIndex) || this.currentPage();
      if (!originPage) return;

      let targetPageIndex = startPageIndex;
      let finalX = el.xPt;
      let finalY = el.yPt;
      let finalDrawPts = el.type === 'draw' ? el.points.map(p => ({ ...p })) : null;

      if (typeof document !== 'undefined') {
        const originPageEl = document.getElementById(`pdf-page-${startPageIndex}`);
        if (originPageEl) {
          const originRect = originPageEl.getBoundingClientRect();
          const elScreen = this.transform.pdfRectToScreenRect(
            { xPt: el.xPt, yPt: el.yPt, widthPt: el.widthPt, heightPt: el.heightPt },
            originPage,
            this.zoom()
          );

          // Center of the element in global screen coordinates
          const centerClientY = originRect.top + elScreen.y + elScreen.height / 2;

          for (let i = 0; i < this.pages().length; i++) {
            const pageEl = document.getElementById(`pdf-page-${i}`);
            if (!pageEl) continue;
            const pRect = pageEl.getBoundingClientRect();
            if (centerClientY >= pRect.top && centerClientY <= pRect.bottom) {
              targetPageIndex = i;
              break;
            }
          }

          if (targetPageIndex !== startPageIndex) {
            const targetPage = this.pages().find(p => p.pageIndex === targetPageIndex);
            const targetPageEl = document.getElementById(`pdf-page-${targetPageIndex}`);
            if (targetPage && targetPageEl) {
              const targetRect = targetPageEl.getBoundingClientRect();
              const screenLeftInTarget = (originRect.left + elScreen.x) - targetRect.left;
              const screenTopInTarget = (originRect.top + elScreen.y) - targetRect.top;

              const newPdfRect = this.transform.screenRectToPdfRect(
                {
                  x: screenLeftInTarget,
                  y: screenTopInTarget,
                  width: elScreen.width,
                  height: elScreen.height
                },
                targetPage,
                this.zoom()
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
            this.elements.update(list =>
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
            if (targetPageIndex !== this.currentPageIndex()) {
              this.currentPageIndex.set(targetPageIndex);
            }
          },
          undo: () => {
            this.elements.update(list =>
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
            if (startPageIndex !== this.currentPageIndex()) {
              this.currentPageIndex.set(startPageIndex);
            }
          }
        };
        this.history.execute(cmd);
      }
      return;
    }

    if (this.isResizingElement && this.resizingElementId) {
      const resizeId = this.resizingElementId;
      const el = this.elements().find(e => e.id === resizeId);
      const startRect = { ...this.resizeStartRect };
      const startDrawPts = this.resizeStartDrawPoints ? this.resizeStartDrawPoints.map(p => ({ ...p })) : null;

      this.isResizingElement = false;
      this.resizeHandle = null;
      this.resizingElementId = null;
      this.resizeStartDrawPoints = null;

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
            this.elements.update(list =>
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
            this.elements.update(list =>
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
        this.history.execute(cmd);
      }
    }
  }

  changeFile(): void {
    if (this.isExporting()) return;
    if (this.guidedTourService.isActive()) {
      this.guidedTourService.skipTour();
    }
    if (this.viewMode() === 'editor' && this.hasUserEdits()) {
      const ok = window.confirm('You have unsaved edits in your document. Are you sure you want to change file?');
      if (!ok) return;
    }
    this.pdfLoadSeq++;
    this.ocrRunSeq++;
    this.clearEditorTimers();
    this.cancelInFlightCanvasGestures();
    void this.ocrService.cancel();
    this.pdfRendering.cancelAll();
    if (this.cachedPdfDoc && typeof this.cachedPdfDoc.destroy === 'function') {
      void Promise.resolve(this.cachedPdfDoc.destroy()).catch(() => undefined);
    }
    this.cachedPdfDoc = null;

    this.elements.set([]);
    this.history.clear();
    this.selectedElementId.set(null);
    this.areaSelectionService.clearSelection();
    this.pageThumbnails.set(new Map());
    this.ocrSummaryToast.set(null);
    this.lowConfidenceReviewWords.set([]);
    this.isOcrRunning.set(false);
    this.isExtractingPageText.set(false);
    this.errorMessage.set(null);
    this.draftPolygonPoints.set([]);
    this.draftPolygonPageIndex.set(null);
    this.draftPolygonCursor.set(null);
    this.showTextLinkInput.set(false);
    this.isTextLinked.set(false);
    this.isDrawingActive.set(false);
    this.activeDrawingPath.set('');
    this.liveHighlightRect.set(null);
    this.editorMode.set('annotate');
    this.activeTool.set('select');
    this.currentPdfBytes.set(null);
    this.cleanPages.clear();
    this.cleanTexts.set(new Map());
    this.currentFileName.set('document.pdf');
    this.pages.set([]);
    this.viewMode.set('upload');
    this.layoutService.showFooter();
  }

  canDeactivate(): boolean {
    if (this.viewMode() === 'editor' && this.hasUserEdits()) {
      return window.confirm('You have unsaved edits in your document. Are you sure you want to leave?');
    }
    return true;
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    // Best effort: persist the latest edits immediately (autosave is otherwise debounced).
    void this.sessionStore.flush();
    if (this.viewMode() === 'editor' && this.hasUserEdits()) {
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
      this.moveHighlightDrag(event.clientX, event.clientY);
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.handleDragOrResizeMove(event);
    }
  }

  @HostListener('window:blur')
  onWindowBlur(): void {
    this.cancelInFlightCanvasGestures();
  }

  private scheduleResetMarqueeDragged(): void {
    if (this.marqueeResetTimer) {
      clearTimeout(this.marqueeResetTimer);
    }
    this.marqueeResetTimer = setTimeout(() => {
      this.marqueeResetTimer = null;
      this.wasMarqueeDragged = false;
    }, 0);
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
      this.scheduleResetMarqueeDragged();
      return;
    }
    this.wasMarqueeDragged = false;
    if (this.isHighlighting) {
      this.finishHighlightDrag();
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.finishDragOrResize();
    }
    if (this.isDrawingActive()) {
      this.endDrawing();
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
      this.scheduleResetMarqueeDragged();
      return;
    }
    this.wasMarqueeDragged = false;
    if (this.isHighlighting) {
      this.finishHighlightDrag();
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.finishDragOrResize();
    }
    if (this.isDrawingActive()) {
      this.endDrawing();
    }
  }

  onCanvasMouseMove(event: MouseEvent): void {
    if (this.isHighlighting) {
      this.moveHighlightDrag(event.clientX, event.clientY);
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.handleDragOrResizeMove(event);
      return;
    }

    if (!this.isDrawingActive() || this.activeTool() !== 'draw') return;
    this.moveDrawing(event.clientX, event.clientY);
  }

  onCanvasMouseUp(): void {
    this.finishGroupDrag();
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
      this.scheduleResetMarqueeDragged();
      return;
    }
    this.wasMarqueeDragged = false;
    if (this.isHighlighting) {
      this.finishHighlightDrag();
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.finishDragOrResize();
      return;
    }
    this.endDrawing();
  }

  onCanvasTouchStart(event: TouchEvent): void {
    if (this.activeTool() !== 'draw') return;
    if (event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.startDrawing(t.clientX, t.clientY);
    }
  }

  onCanvasTouchMove(event: TouchEvent): void {
    if (this.isHighlighting && event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.moveHighlightDrag(t.clientX, t.clientY);
      return;
    }
    if (!this.isDrawingActive() || this.activeTool() !== 'draw') return;
    if (event.touches.length > 0) {
      event.preventDefault();
      const t = event.touches[0];
      this.moveDrawing(t.clientX, t.clientY);
    }
  }

  onCanvasTouchEnd(): void {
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
      this.scheduleResetMarqueeDragged();
      return;
    }
    this.wasMarqueeDragged = false;
    if (this.isHighlighting) {
      this.finishHighlightDrag();
      return;
    }
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.finishDragOrResize();
      return;
    }
    this.endDrawing();
  }

  private startHighlightDrag(pageIndex: number, clientX: number, clientY: number): void {
    const pageEl = document.getElementById(`pdf-page-${pageIndex}`);
    if (!pageEl) return;
    this.isHighlighting = true;
    this.highlightPageIndex = pageIndex;
    const initialRect = this.freehandDrawing.startHighlightDrag(
      pageIndex,
      clientX,
      clientY,
      pageEl.getBoundingClientRect()
    );
    this.liveHighlightRect.set(initialRect);
  }

  private moveHighlightDrag(clientX: number, clientY: number): void {
    if (!this.isHighlighting) return;
    const pageEl = document.getElementById(`pdf-page-${this.highlightPageIndex}`);
    if (!pageEl) return;
    const rect = this.freehandDrawing.moveHighlightDrag(
      clientX,
      clientY,
      pageEl.getBoundingClientRect()
    );
    if (rect) {
      this.liveHighlightRect.set(rect);
    }
  }

  private finishHighlightDrag(): void {
    if (!this.isHighlighting) return;
    this.isHighlighting = false;
    const liveRect = this.liveHighlightRect();
    this.liveHighlightRect.set(null);

    const pageIndex = this.highlightPageIndex;
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const newElement = this.freehandDrawing.finishHighlightDrag(
      liveRect,
      page,
      this.zoom(),
      this.highlightColor(),
      this.highlightOpacity()
    );

    if (newElement) {
      this.justFinishedHighlightDrag = true;
      if (this.highlightDragTimer) {
        clearTimeout(this.highlightDragTimer);
      }
      this.highlightDragTimer = setTimeout(() => {
        this.highlightDragTimer = null;
        this.justFinishedHighlightDrag = false;
      }, 150);

      const cmd: Command = {
        description: 'Add Highlight',
        execute: () => {
          this.elements.update(list => [...list, newElement]);
          this.selectedElementId.set(newElement.id);
          this.activeTool.set('select');
        },
        undo: () => {
          this.elements.update(list => list.filter(e => e.id !== newElement.id));
          this.selectedElementId.set(null);
        }
      };
      this.history.execute(cmd);
    }
  }

  private startDrawing(clientX: number, clientY: number): void {
    if (this.activeTool() !== 'draw') return;
    const pageIndex = this.activeDrawingPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
      || this.pageCanvasRef?.nativeElement;
    if (!page || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    const screenX = clientX - rect.left;
    const screenY = clientY - rect.top;

    this.isDrawingActive.set(true);
    const path = this.freehandDrawing.startDrawing(screenX, screenY);
    this.activeDrawingPath.set(path);
  }

  private moveDrawing(clientX: number, clientY: number): void {
    const pageIndex = this.activeDrawingPageIndex();
    const canvas = (document.getElementById(`pdf-canvas-${pageIndex}`) as HTMLCanvasElement | null)
      || this.pageCanvasRef?.nativeElement;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const path = this.freehandDrawing.moveDrawing(clientX - rect.left, clientY - rect.top);
    if (path) {
      this.activeDrawingPath.set(path);
    }
  }

  private endDrawing(): void {
    if (this.isDraggingElement || this.isResizingElement || this.isRotatingElement) {
      this.finishDragOrResize();
      return;
    }

    if (!this.isDrawingActive() || this.activeTool() !== 'draw') {
      this.isDrawingActive.set(false);
      return;
    }

    this.isDrawingActive.set(false);
    const pageIndex = this.activeDrawingPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();

    const newElement = this.freehandDrawing.finishDrawing(
      page,
      this.zoom(),
      this.drawColor(),
      this.drawStrokeWidth()
    );

    if (!newElement) {
      this.activeDrawingPath.set('');
      return;
    }

    const cmd: Command = {
      description: 'Freehand Draw',
      execute: () => {
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    };

    this.history.execute(cmd);
    this.activeDrawingPath.set('');
  }

  screenPointsToSmoothSvgPath(points: Array<{ x: number; y: number }>): string {
    return this.canvasInteraction.smoothSplinePoints(points);
  }

  onElementMouseDown(el: EditElement, event: MouseEvent): void {
    if (this.activeTool() !== 'select') return;
    if (this.editorMode() === 'annotate' && (el as TextEditElement).isPageTextLine) return;
    event.stopPropagation();
    if (this.isToggleClick(event)) {
      event.preventDefault();
      this.toggleSelection(el);
      return;
    }
    this.dragStartMouse = { x: event.clientX, y: event.clientY };
    if (this.selectedIds().size > 1 && this.selectedIds().has(el.id)) {
      event.preventDefault();
      this.groupDrag = { id: el.id, before: this.elements(), xPt: el.xPt, yPt: el.yPt };
      return;
    }
    this.selectElement(el, event);
    this.isDraggingElement = true;
    this.draggedElementId = el.id;
    this.dragStartBaseline = el.type === 'text' ? el.baselineY : undefined;
    this.dragStartElementPos = { xPt: el.xPt, yPt: el.yPt };
    this.dragStartDrawPoints = el.type === 'draw' ? el.points.map(p => ({ ...p })) : null;
    this.dragStartPageIndex = el.pageIndex ?? this.currentPageIndex();
  }

  onResizeHandleMouseDown(
    el: EditElement,
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
    event: MouseEvent
  ): void {
    if (this.activeTool() !== 'select') return;
    event.stopPropagation();
    event.preventDefault();

    this.isResizingElement = true;
    this.resizeHandle = handle;
    this.resizingElementId = el.id;
    this.resizeStartMouse = { x: event.clientX, y: event.clientY };
    this.resizeStartRect = {
      xPt: el.xPt,
      yPt: el.yPt,
      widthPt: el.widthPt,
      heightPt: el.heightPt
    };
    this.resizeStartDrawPoints = el.type === 'draw' ? el.points.map(p => ({ ...p })) : null;
  }

  onRotateHandleMouseDown(el: EditElement, event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.selectElement(el, event);
    this.isRotatingElement = true;
    this.rotatingElementId = el.id;
    this.rotateStartAngle = el.rotation || 0;
    this.hasRotatedMoved = false;

    const target = event.currentTarget as HTMLElement | null;
    const canvasElement = target?.closest('.canvas-element') as HTMLElement | null;
    if (canvasElement) {
      const rect = canvasElement.getBoundingClientRect();
      this.rotateCenter = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
      };
    } else {
      this.rotateCenter = { x: event.clientX, y: event.clientY };
    }

    this.rotateStartMouseAngle = Math.atan2(
      event.clientY - this.rotateCenter.y,
      event.clientX - this.rotateCenter.x
    ) * (180 / Math.PI);
  }

  handleRotateMove(event: MouseEvent): void {
    if (!this.isRotatingElement || !this.rotatingElementId) return;
    const el = this.elements().find(e => e.id === this.rotatingElementId);
    if (!el) return;

    const currentMouseAngle = Math.atan2(
      event.clientY - this.rotateCenter.y,
      event.clientX - this.rotateCenter.x
    ) * (180 / Math.PI);

    const deltaAngle = currentMouseAngle - this.rotateStartMouseAngle;
    if (Math.abs(deltaAngle) > 2) {
      this.hasRotatedMoved = true;
    }

    let newAngle = Math.round((this.rotateStartAngle + deltaAngle) % 360);
    if (newAngle < 0) newAngle += 360;

    if (event.shiftKey) {
      newAngle = Math.round(newAngle / 15) * 15;
    } else {
      if (Math.abs(newAngle - 0) <= 3 || Math.abs(newAngle - 360) <= 3) newAngle = 0;
      else if (Math.abs(newAngle - 90) <= 3) newAngle = 90;
      else if (Math.abs(newAngle - 180) <= 3) newAngle = 180;
      else if (Math.abs(newAngle - 270) <= 3) newAngle = 270;
    }

    this.elements.update(list =>
      list.map(e => (e.id === el.id ? { ...e, rotation: newAngle } : e))
    );
  }

  finishRotate(): void {
    if (!this.isRotatingElement || !this.rotatingElementId) return;

    const elId = this.rotatingElementId;
    const oldAngle = this.rotateStartAngle;
    const currentEl = this.elements().find(e => e.id === elId);
    const finalAngle = currentEl?.rotation || 0;

    this.isRotatingElement = false;
    this.rotatingElementId = null;

    if (!this.hasRotatedMoved) {
      this.rotateSelectedElement(90);
      return;
    }

    if (finalAngle !== oldAngle) {
      const cmd: Command = {
        description: `Rotate element to ${finalAngle}°`,
        execute: () => {
          this.elements.update(list =>
            list.map(e => (e.id === elId ? { ...e, rotation: finalAngle } : e))
          );
        },
        undo: () => {
          this.elements.update(list =>
            list.map(e => (e.id === elId ? { ...e, rotation: oldAngle } : e))
          );
        }
      };
      this.history.execute(cmd);
    }
  }

  rotateSelectedElement(delta = 90): void {
    const el = this.selectedElement();
    if (!el) return;

    const oldAngle = el.rotation || 0;
    const newAngle = ((oldAngle + delta) % 360 + 360) % 360;

    const cmd: Command = {
      description: `Rotate element by ${delta}°`,
      execute: () => {
        this.elements.update(list =>
          list.map(e => (e.id === el.id ? { ...e, rotation: newAngle } : e))
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e => (e.id === el.id ? { ...e, rotation: oldAngle } : e))
        );
      }
    };
    this.history.execute(cmd);
  }

  onTextareaMouseDown(event: MouseEvent, el: EditElement): void {
    event.stopPropagation();
    if (this.activeTool() === 'select' && this.isToggleClick(event)) {
      event.preventDefault();
      this.toggleSelection(el);
      return;
    }
    this.selectElement(el, event);
  }

  onTextareaSelectionChange(el: EditElement): void {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      this.savedTextRange = sel.getRangeAt(0).cloneRange();
      this.savedTextElementId = el.id;

      const range = sel.getRangeAt(0);
      let parent: Node | null = range.commonAncestorContainer;
      if (parent && parent.nodeType === Node.TEXT_NODE) parent = parent.parentElement;
      const anchor = (parent as HTMLElement)?.closest?.('a');
      if (anchor) {
        this.isTextLinked.set(true);
        const href = anchor.getAttribute('href');
        if (href) this.textLinkUrl.set(href);
      } else {
        this.isTextLinked.set(false);
      }
    }
  }

  // --- Element Creators & Setters ---
  addTextElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const newElement = this.elementOps.createTextElement(page, {
      xPt,
      yPt,
      fontFamily: this.textFont(),
      fontSizePt: this.textSize(),
      color: this.textColor(),
      bold: this.isTextBold(),
      italic: this.isTextItalic()
    });

    const cmd: Command = {
      description: 'Add Text Box',
      execute: () => {
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
        this.activeTool.set('select');
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    };

    this.history.execute(cmd);
  }

  setShapeType(type: 'rectangle' | 'circle' | 'line' | 'arrow' | 'star' | 'polygon'): void {
    if (type !== 'polygon') {
      this.cancelPolygonShape();
    }
    this.shapeType.set(type);
    const sel = this.selectedElement();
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
    this.strokeColor.set(color);
    this.updateSelectedShapeProperty('strokeColor', color);
  }

  setFillColor(color: string): void {
    this.fillColor.set(color);
    this.updateSelectedShapeProperty('fillColor', color);
  }

  setStrokeWidth(w: number): void {
    this.strokeWidth.set(w);
    this.updateSelectedShapeProperty('strokeWidth', w);
  }

  updateSelectedShapeProperty(field: keyof ShapeEditElement, value: any): void {
    const el = this.selectedElement();
    if (!el || el.type !== 'shape') return;

    const shapeEl = el as ShapeEditElement;
    const oldVal = shapeEl[field];

    const cmd: Command = {
      description: `Change shape ${field}`,
      execute: () => {
        this.elements.update(list =>
          list.map(e => (e.id === shapeEl.id ? { ...e, [field]: value } : e))
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e => (e.id === shapeEl.id ? { ...e, [field]: oldVal } : e))
        );
      }
    };
    this.history.execute(cmd);
  }

  addShapeElement(xPt?: number, yPt?: number, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const newElement = this.elementOps.createShapeElement(page, {
      shapeType: this.shapeType(),
      strokeColor: this.strokeColor(),
      fillColor: this.fillColor(),
      strokeWidth: this.strokeWidth(),
      xPt,
      yPt
    });

    const cmd: Command = {
      description: `Add Shape (${this.shapeType()})`,
      execute: () => {
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
        this.activeTool.set('select');
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    };

    this.history.execute(cmd);
  }

  handlePolygonCanvasClick(
    pdfPt: { xPt: number; yPt: number },
    screenPt: { x: number; y: number },
    pageIndex: number
  ): void {
    const currentPoints = this.draftPolygonPoints();
    const currentPageIdx = this.draftPolygonPageIndex();

    if (currentPageIdx !== null && currentPageIdx !== pageIndex) {
      this.cancelPolygonShape();
    }

    const page = this.pages()[pageIndex] || this.currentPage();
    if (currentPoints.length >= 3 && page) {
      const startScreen = this.transform.pdfPointToScreenPoint(currentPoints[0], page, this.zoom());
      const dist = Math.hypot(screenPt.x - startScreen.x, screenPt.y - startScreen.y);
      if (dist <= 22) {
        this.finishPolygonShape();
        return;
      }
    }

    this.draftPolygonPageIndex.set(pageIndex);
    this.draftPolygonPoints.update(pts => [...pts, { xPt: pdfPt.xPt, yPt: pdfPt.yPt }]);
  }

  onPageDblClick(pageIndex: number, event: MouseEvent): void {
    if (this.activeTool() === 'shapes' && this.shapeType() === 'polygon') {
      if (this.draftPolygonPoints().length >= 3) {
        event.preventDefault();
        event.stopPropagation();
        this.finishPolygonShape();
      }
    }
  }

  finishPolygonShape(): void {
    const currentPoints = this.draftPolygonPoints();
    const pageIndex = this.draftPolygonPageIndex();
    if (currentPoints.length < 3 || pageIndex === null) {
      return;
    }

    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const screenPoints = currentPoints.map(p => this.transform.pdfPointToScreenPoint(p, page, this.zoom()));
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

    const pdfRect = this.transform.screenRectToPdfRect(
      { x: minScreenX, y: minScreenY, width: screenWidth, height: screenHeight },
      page,
      this.zoom()
    );

    const newElement = this.elementOps.createShapeElement(page, {
      shapeType: 'polygon',
      strokeColor: this.strokeColor(),
      fillColor: this.fillColor(),
      strokeWidth: this.strokeWidth(),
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
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
        this.activeTool.set('select');
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    };

    this.history.execute(cmd);
    this.cancelPolygonShape();
  }

  cancelPolygonShape(): void {
    this.draftPolygonPoints.set([]);
    this.draftPolygonPageIndex.set(null);
    this.draftPolygonCursor.set(null);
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
    return this.draftPolygonPoints().map(p =>
      this.transform.pdfPointToScreenPoint(p, page, this.zoom())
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
    const cursor = this.draftPolygonCursor();
    if (!start || !cursor || this.draftPolygonPoints().length < 2) return false;
    return Math.hypot(cursor.xScreen - start.x, cursor.yScreen - start.y) <= 22;
  }

  addHighlightElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const newElement = this.elementOps.createHighlightElement(page, {
      xPt,
      yPt,
      color: this.highlightColor(),
      opacity: this.highlightOpacity()
    });

    const cmd: Command = {
      description: 'Add Highlight',
      execute: () => {
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
        this.activeTool.set('select');
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    };

    this.history.execute(cmd);
  }

  setHighlightColor(color: string): void {
    this.highlightColor.set(color);
    if (color && !color.startsWith('var(')) {
      this.highlightCustomColor.set(color);
    }
    const el = this.selectedElement();
    if (el && el.type === 'highlight') {
      const hlEl = el as HighlightEditElement;
      const oldColor = hlEl.color;
      if (oldColor === color) return;
      const cmd: Command = {
        description: 'Change Highlight Color',
        execute: () => {
          this.elements.update(list =>
            list.map(e => (e.id === hlEl.id ? { ...e, color } : e))
          );
        },
        undo: () => {
          this.elements.update(list =>
            list.map(e => (e.id === hlEl.id ? { ...e, color: oldColor } : e))
          );
        }
      };
      this.history.execute(cmd);
    }
  }

  setHighlightOpacity(opacity: number): void {
    this.highlightOpacity.set(opacity);
    const el = this.selectedElement();
    if (el && el.type === 'highlight') {
      const hlEl = el as HighlightEditElement;
      const oldOpacity = hlEl.opacity;
      if (oldOpacity === opacity) return;
      const cmd: Command = {
        description: 'Change Highlight Opacity',
        execute: () => {
          this.elements.update(list =>
            list.map(e => (e.id === hlEl.id ? { ...e, opacity } : e))
          );
        },
        undo: () => {
          this.elements.update(list =>
            list.map(e => (e.id === hlEl.id ? { ...e, opacity: oldOpacity } : e))
          );
        }
      };
      this.history.execute(cmd);
    }
  }

  isHighlightCustomActive(): boolean {
    const c = this.highlightColor();
    return !!c && !c.startsWith('var(');
  }

  addWhiteoutElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const newElement = this.elementOps.createWhiteoutElement(page, { xPt, yPt });
    newElement.fillColor = this.whiteoutColor();

    const cmd: Command = {
      description: 'Add Whiteout',
      execute: () => {
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
        this.activeTool.set('select');
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    };

    this.history.execute(cmd);
  }

  // --- Signature Studio Handlers ---
  setSignatureTab(tab: 'type' | 'draw' | 'upload'): void {
    this.signatureTab.set(tab);
    if (tab === 'draw') {
      setTimeout(() => this.clearSigPad(), 50);
    }
  }

  setSignatureFont(font: string): void {
    this.signatureFont.set(font);
    this.updateSelectedSignatureProperty('fontFamily', font);
  }

  setSignatureColor(color: string): void {
    this.signatureColor.set(color);
    if (color && !color.startsWith('var(')) {
      this.signatureCustomColor.set(color);
    }
    this.updateSelectedSignatureProperty('color', color);
  }

  isSignatureCustomActive(): boolean {
    const c = this.signatureColor();
    return !!c && !c.startsWith('var(');
  }

  setSignatureText(text: string): void {
    this.signatureText.set(text);
    const el = this.selectedElement();
    if (!el || el.type !== 'sign') return;

    const signEl = el as SignEditElement;
    const oldText = signEl.signatureText;
    const oldUrl = signEl.dataUrl;

    const cmd: Command = {
      description: 'Change signature text',
      execute: () => {
        this.elements.update(list =>
          list.map(e => (e.id === signEl.id ? ({ ...e, signatureText: text, dataUrl: text } as EditElement) : e))
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e => (e.id === signEl.id ? ({ ...e, signatureText: oldText, dataUrl: oldUrl } as EditElement) : e))
        );
      }
    };
    this.history.execute(cmd);
  }

  setSignatureSize(size: number): void {
    this.signatureSize.set(size);
    const el = this.selectedElement();
    if (!el || el.type !== 'sign') return;

    const signEl = el as SignEditElement;
    const oldSize = signEl.fontSizePt;
    const oldHeight = signEl.heightPt;
    const newHeight = Math.round(size * 1.6);

    const cmd: Command = {
      description: 'Change signature size',
      execute: () => {
        this.elements.update(list =>
          list.map(e => (e.id === signEl.id ? ({ ...e, fontSizePt: size, heightPt: newHeight } as EditElement) : e))
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e => (e.id === signEl.id ? ({ ...e, fontSizePt: oldSize, heightPt: oldHeight } as EditElement) : e))
        );
      }
    };
    this.history.execute(cmd);
  }

  updateSelectedSignatureProperty(field: keyof SignEditElement, value: any): void {
    const el = this.selectedElement();
    if (!el || el.type !== 'sign') return;

    const signEl = el as SignEditElement;
    const oldVal = signEl[field];

    const cmd: Command = {
      description: `Change signature ${field}`,
      execute: () => {
        this.elements.update(list =>
          list.map(e => (e.id === signEl.id ? { ...e, [field]: value } : e))
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e => (e.id === signEl.id ? { ...e, [field]: oldVal } : e))
        );
      }
    };
    this.history.execute(cmd);
  }

  clearSigPad(): void {
    if (this.signPanel) {
      this.signPanel.clearSigPad();
    }
    this.signatureDrawnDataUrl.set(null);
  }

  onSignatureFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
      if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
        this.errorMessage.set('Signature image must be smaller than 10 MB.');
        return;
      }
      if (file.type && !allowedTypes.includes(file.type.toLowerCase())) {
        this.errorMessage.set('Signature image must be a PNG, JPEG, or WebP file.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(reader.result)) {
          this.signatureDrawnDataUrl.set(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  }

  addSignatureElement(xPt?: number, yPt?: number, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const mode = this.signatureTab();
    if (mode === 'draw' || mode === 'upload') {
      const dataUrl = this.signatureDrawnDataUrl();
      if (!dataUrl) {
        if (mode === 'draw') {
          this.errorMessage.set('Please draw your signature on the pad first.');
        } else {
          this.errorMessage.set('Please upload a signature image first.');
        }
        return;
      }
    }

    const newElement = this.elementOps.createSignElement(page, {
      tab: mode,
      text: this.signatureText(),
      fontFamily: this.signatureFont(),
      color: this.signatureColor(),
      fontSizePt: this.signatureSize(),
      drawnDataUrl: this.signatureDrawnDataUrl(),
      xPt,
      yPt
    });

    const cmd: Command = {
      description: 'Add Signature',
      execute: () => {
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
        this.activeTool.set('select');
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    };

    this.history.execute(cmd);
  }

  setDrawStrokeWidth(width: number): void {
    this.drawStrokeWidth.set(width);
    const el = this.selectedElement();
    if (!el || el.type !== 'draw') return;
    const oldWidth = el.strokeWidth;
    if (oldWidth === width) return;
    this.history.execute({
      description: 'Change Draw Brush Size',
      execute: () => this.elements.update(list => list.map(e => (e.id === el.id ? { ...e, strokeWidth: width } : e))),
      undo: () => this.elements.update(list => list.map(e => (e.id === el.id ? { ...e, strokeWidth: oldWidth } : e)))
    });
  }

  setDrawColor(color: string): void {
    this.drawColor.set(color);
    const el = this.selectedElement();
    if (!el || el.type !== 'draw') return;
    const oldColor = el.strokeColor;
    if (oldColor === color) return;
    this.history.execute({
      description: 'Change Draw Color',
      execute: () => this.elements.update(list => list.map(e => (e.id === el.id ? { ...e, strokeColor: color } : e))),
      undo: () => this.elements.update(list => list.map(e => (e.id === el.id ? { ...e, strokeColor: oldColor } : e)))
    });
  }

  addRedactElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const newElement = this.elementOps.createRedactElement(page, { xPt, yPt });

    this.history.execute({
      description: 'Add Redaction',
      execute: () => {
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
        this.activeTool.set('select');
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    });
  }

  /** True when the selected element is a redaction block (a whiteout with `redact: true`). */
  isRedactSelected(): boolean {
    const el = this.selectedElement();
    return !!el && el.type === 'whiteout' && !!el.redact;
  }

  setWhiteoutColor(color: string): void {
    this.whiteoutColor.set(color);
    const el = this.selectedElement();
    if (!el || el.type !== 'whiteout' || el.redact) return;
    const oldColor = el.fillColor;
    if (oldColor === color) return;
    this.history.execute({
      description: 'Change Whiteout Color',
      execute: () => this.elements.update(list => list.map(e => (e.id === el.id ? { ...e, fillColor: color } : e))),
      undo: () => this.elements.update(list => list.map(e => (e.id === el.id ? { ...e, fillColor: oldColor } : e)))
    });
  }

  setLinkUrl(rawUrl: string): void {
    this.linkUrl.set(rawUrl);
    const el = this.selectedElement();
    if (!el || el.type !== 'link') return;
    const normalized = normalizeSafeLinkUrl(rawUrl);
    if (!normalized) return;
    const oldUrl = el.url;
    if (oldUrl === normalized) return;
    this.history.execute({
      description: 'Update Link URL',
      execute: () => this.elements.update(list => list.map(e => (e.id === el.id ? { ...e, url: normalized } : e))),
      undo: () => this.elements.update(list => list.map(e => (e.id === el.id ? { ...e, url: oldUrl } : e)))
    });
  }

  /** Text of the selected note, or null when no note is selected. */
  readonly selectedNoteText = computed(() => {
    const el = this.selectedElement();
    return el?.type === 'note' ? el.text : null;
  });

  /** Undo step for the typing currently in progress, so one edit is one step. */
  private noteEdit: { id: string; text: string } | null = null;

  /** Type of the field the Form tool places next. */
  readonly newFieldType = signal<FormFieldType>('text');
  readonly selectedFormField = computed<FormFieldEditElement | null>(() => {
    const el = this.selectedElement();
    return el?.type === 'form-field' ? el : null;
  });
  /** Undo step for the field typing in progress, so one edit is one step. */
  private fieldEdit: { key: string; patch: Partial<FormFieldEditElement> } | null = null;

  /** Fields accept input unless another tool is placing or drawing on the page. */
  readonly canFillFields = computed(() => {
    const tool = this.activeTool();
    return tool === null || tool === 'select' || tool === 'form';
  });

  fieldFontSize(field: FormFieldEditElement): number {
    return (field.multiline ? 11 : Math.min(field.heightPt * 0.6, 14)) * this.zoom();
  }

  addFormField(xPt?: number, yPt?: number, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex ?? this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;
    const names = new Set(this.elements().flatMap(e => (e.type === 'form-field' ? [e.name] : [])));
    let n = 1;
    while (names.has(`${this.newFieldType()}_${n}`)) n++;
    const field = this.elementOps.createFormFieldElement(page, {
      xPt: xPt ?? 100,
      yPt: yPt ?? page.heightPt - 100,
      fieldType: this.newFieldType(),
      name: `${this.newFieldType()}_${n}`
    });
    this.history.execute({
      description: 'Add Form Field',
      execute: () => {
        this.elements.update(list => [...list, field]);
        this.selectedElementId.set(field.id);
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== field.id));
        this.selectedElementId.set(null);
      }
    });
  }

  /** Changes a field's properties or value. Widgets of one existing field change together. */
  updateFormField(field: FormFieldEditElement, patch: Partial<FormFieldEditElement>): void {
    const current = this.elements().find((e): e is FormFieldEditElement => e.id === field.id && e.type === 'form-field');
    if (!current) return;
    const keys = Object.keys(patch) as (keyof FormFieldEditElement)[];
    if (keys.every(k => current[k] === patch[k])) return;
    const matches = (e: EditElement): boolean =>
      e.id === current.id || (!!current.existing && e.type === 'form-field' && !!e.existing && e.name === current.name);
    const apply = (change: Partial<FormFieldEditElement>) =>
      this.elements.update(list => list.map(e => (matches(e) ? ({ ...e, ...change } as FormFieldEditElement) : e)));
    const before = Object.fromEntries(keys.map(k => [k, current[k]])) as Partial<FormFieldEditElement>;
    const key = `${current.id}:${keys.join()}`;
    const pending = this.fieldEdit;
    // Keep extending the current step unless the field changed some other way (e.g. undo).
    if (pending?.key === key && keys.every(k => pending.patch[k] === current[k])) {
      Object.assign(pending.patch, patch);
      apply(patch);
      return;
    }
    const edit = { key, patch: { ...patch } };
    this.fieldEdit = edit;
    this.history.execute({
      description: 'Edit Form Field',
      execute: () => apply(edit.patch),
      undo: () => apply(before)
    });
  }

  endFieldEdit(): void {
    this.fieldEdit = null;
  }

  addNoteElement(xPt?: number, yPt?: number, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex ?? this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;
    const note = this.elementOps.createNoteElement(page, {
      xPt: xPt ?? 100,
      yPt: yPt ?? page.heightPt - 100
    });
    this.history.execute({
      description: 'Add Note',
      execute: () => {
        this.elements.update(list => [...list, note]);
        this.selectedElementId.set(note.id);
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== note.id));
        this.selectedElementId.set(null);
      }
    });
  }

  setNoteText(text: string): void {
    const el = this.selectedElement();
    if (!el || el.type !== 'note' || el.text === text) return;
    const id = el.id;
    const apply = (value: string) =>
      this.elements.update(list => list.map(e => (e.id === id ? { ...e, text: value } : e)));
    // Keep extending the current step unless the note changed some other way (e.g. undo).
    if (this.noteEdit?.id === id && this.noteEdit.text === el.text) {
      this.noteEdit.text = text;
      apply(text);
      return;
    }
    const before = el.text;
    const edit = { id, text };
    this.noteEdit = edit;
    this.history.execute({
      description: 'Edit Note',
      execute: () => apply(edit.text),
      undo: () => apply(before)
    });
  }

  endNoteEdit(): void {
    this.noteEdit = null;
  }

  openSelectedLink(): void {
    const el = this.selectedElement();
    if (!el || el.type !== 'link') return;
    const safeUrl = normalizeSafeLinkUrl(el.url);
    if (safeUrl && typeof window !== 'undefined') {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
  }

  addLinkElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
    const page = this.pages()[pageIndex] || this.currentPage();
    if (!page) return;

    const normalizedUrl = normalizeSafeLinkUrl(this.linkUrl());
    if (!normalizedUrl) {
      this.errorMessage.set('Please enter a valid web URL (e.g. https://example.com).');
      return;
    }
    this.errorMessage.set(null);
    this.linkUrl.set(normalizedUrl);

    const newElement = this.elementOps.createLinkElement(page, {
      xPt,
      yPt,
      url: normalizedUrl
    });

    const cmd: Command = {
      description: 'Add Link',
      execute: () => {
        this.elements.update(list => [...list, newElement]);
        this.selectedElementId.set(newElement.id);
        this.activeTool.set('select');
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.selectedElementId.set(null);
      }
    };

    this.history.execute(cmd);
  }

  onImageFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      input.value = '';
      this.errorMessage.set(null);

      if (!matchesAcceptedTypes(file, 'image/png,image/jpeg,image/webp,image/gif,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.bmp')) {
        this.errorMessage.set('Unsupported image file. Please choose a PNG, JPG, WebP, GIF, or BMP image.');
        return;
      }
      if (file.size === 0) {
        this.errorMessage.set(`Image file "${file.name}" is empty (0 bytes).`);
        return;
      }
      if (file.size > EDIT_PDF_IMAGE_MAX_BYTES) {
        this.errorMessage.set(`Image "${file.name}" exceeds the 10 MB maximum size limit.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        const page = this.currentPage();
        if (!page) return;

        const img = new Image();
        img.onload = () => {
          const maxW = Math.min(250, page.widthPt * 0.6);
          const maxH = Math.min(320, page.heightPt * 0.5);
          const naturalW = img.naturalWidth || img.width || 200;
          const naturalH = img.naturalHeight || img.height || 200;
          const ratio = naturalH / (naturalW || 1);
          let w = maxW;
          let h = w * ratio;
          if (h > maxH) {
            h = maxH;
            w = h / ratio;
          }

          const xPt = Math.max(20, Math.round((page.widthPt - w) / 2));
          const yPt = Math.max(20, Math.round((page.heightPt - h) / 2));

          const newElement: ImageEditElement = {
            id: `img-${Date.now()}`,
            pageIndex: page.pageIndex,
            type: 'image',
            xPt,
            yPt,
            widthPt: Math.round(w),
            heightPt: Math.round(h),
            naturalWidth: naturalW,
            naturalHeight: naturalH,
            dataUrl
          };

          const replaceId = this.replaceImageId;
          this.replaceImageId = null;
          if (replaceId) {
            this.replacePageImage(replaceId, newElement);
            return;
          }

          const cmd: Command = {
            description: 'Add Image',
            execute: () => {
              this.elements.update(list => [...list, newElement]);
              this.selectedElementId.set(newElement.id);
              this.activeTool.set('select');
            },
            undo: () => {
              this.elements.update(list => list.filter(e => e.id !== newElement.id));
              this.selectedElementId.set(null);
            }
          };
          this.history.execute(cmd);
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    }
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

  // --- Multi-select ------------------------------------------------------------

  /** Valid only while its primary is still the selected element, so other selects reset it. */
  private readonly multiGroup = signal<{ primary: string; ids: string[] } | null>(null);
  private groupDrag: { id: string; before: EditElement[]; xPt: number; yPt: number } | null = null;

  readonly selectedIds = computed<ReadonlySet<string>>(() => {
    const primary = this.selectedElementId();
    const group = this.multiGroup();
    if (!primary) return new Set<string>();
    if (!group || group.primary !== primary) return new Set([primary]);
    const existing = new Set(this.elements().map(e => e.id));
    return new Set(group.ids.filter(id => existing.has(id)));
  });

  private setSelection(ids: string[]): void {
    const primary = ids[ids.length - 1] ?? null;
    this.multiGroup.set(primary && ids.length > 1 ? { primary, ids } : null);
    this.selectedElementId.set(primary);
  }

  private isToggleClick(event?: Event): boolean {
    const e = event as MouseEvent | undefined;
    return !!e && (!!e.shiftKey || !!e.ctrlKey || !!e.metaKey);
  }

  toggleSelection(el: EditElement): void {
    const ids = [...this.selectedIds()];
    this.setSelection(ids.includes(el.id) ? ids.filter(id => id !== el.id) : [...ids, el.id]);
    this.currentPageIndex.set(el.pageIndex);
  }

  selectAllOnPage(): void {
    const page = this.currentPageIndex();
    this.selectTool('select');
    this.activeTool.set('select');
    this.setSelection(
      this.elements()
        .filter(e => e.pageIndex === page && (this.editorMode() === 'edit' || !(e as TextEditElement).isPageTextLine))
        .filter(e => !(e.type === 'form-field' && e.existing))
        .filter(e => this.editorMode() === 'edit' || !isUntouchedPageImage(e))
        .map(e => e.id)
    );
  }

  /** Applies a whole-document element change as one undo step. */
  private commitElements(description: string, before: EditElement[], after: EditElement[]): void {
    this.history.execute({
      description,
      execute: () => {
        this.elements.set(after);
        void this.renderAllPages();
      },
      undo: () => {
        this.elements.set(before);
        void this.renderAllPages();
      }
    });
  }

  alignSelection(mode: AlignMode): void {
    const before = this.elements();
    this.commitElements('Align Elements', before, alignElements(before, this.selectedIds(), mode));
  }

  deleteSelection(): void {
    if (this.selectedIds().size < 2) {
      this.deleteSelectedElement();
      return;
    }
    const before = this.elements();
    before.filter(e => this.selectedIds().has(e.id)).forEach(e => this.rememberRemovedImage(e));
    this.commitElements('Delete Elements', before, deleteElements(before, this.selectedIds()));
    this.setSelection([]);
  }

  private nudgeSelection(dx: number, dy: number): void {
    const before = this.elements();
    this.commitElements('Move Elements', before, shiftElements(before, this.selectedIds(), dx, dy));
  }

  private finishGroupDrag(): void {
    const drag = this.groupDrag;
    if (!drag) return;
    this.groupDrag = null;
    const after = this.elements();
    if (after === drag.before) {
      // A plain click on a group member narrows the selection to it.
      this.setSelection([drag.id]);
    } else {
      this.commitElements('Move Elements', drag.before, after);
    }
  }

  selectElement(el: EditElement, event?: Event): void {
    // The Form tool also selects the fields it places, instead of adding another on top.
    if (this.activeTool() !== 'select' && !(this.activeTool() === 'form' && el.type === 'form-field')) return;
    if (this.editorMode() === 'annotate' && (el as TextEditElement).isPageTextLine) return;
    event?.stopPropagation();
    // Shift/Ctrl clicks are handled on mousedown; members of a group keep the group.
    if (this.isToggleClick(event)) return;
    if (this.selectedIds().size > 1 && this.selectedIds().has(el.id)) return;
    this.multiGroup.set(null);
    if (el.pageIndex !== undefined && el.pageIndex !== this.currentPageIndex()) {
      this.currentPageIndex.set(el.pageIndex);
    }
    this.selectedElementId.set(el.id);

    if (el.type === 'text') {
      const textEl = el as TextEditElement;
      this.textFont.set(textEl.fontFamily || 'Inter');
      this.textSize.set(textEl.fontSizePt || 14);
      this.textColor.set(textEl.color || 'var(--pt-navy)');
      this.isTextBold.set(!!textEl.bold);
      this.isTextItalic.set(!!textEl.italic);
      this.isTextUnderline.set(!!textEl.underline);
      this.isTextStrikeout.set(!!textEl.strikeout);
      this.textAlign.set(textEl.align || 'left');
      const hasLink = !!(textEl.linkUrl || (textEl.html && textEl.html.includes('<a ')));
      this.isTextLinked.set(hasLink);
      if (textEl.linkUrl) {
        this.textLinkUrl.set(textEl.linkUrl);
      } else if (textEl.html && textEl.html.includes('href="')) {
        const match = textEl.html.match(/href="([^"]*)"/i);
        if (match) this.textLinkUrl.set(match[1]);
      }
      this.showTextLinkInput.set(false);
    } else if (el.type === 'sign') {
      const signEl = el as SignEditElement;
      if (signEl.signatureText) {
        this.signatureText.set(signEl.signatureText);
      }
      if (signEl.fontFamily) {
        this.signatureFont.set(signEl.fontFamily);
      }
      if (signEl.color) {
        this.signatureColor.set(signEl.color);
        if (!signEl.color.startsWith('var(')) {
          this.signatureCustomColor.set(signEl.color);
        }
      }
      if (signEl.fontSizePt) {
        this.signatureSize.set(signEl.fontSizePt);
      }
    } else if (el.type === 'shape') {
      const shapeEl = el as ShapeEditElement;
      this.shapeType.set(shapeEl.shapeType);
      this.strokeColor.set(shapeEl.strokeColor || 'var(--pt-navy)');
      this.fillColor.set(shapeEl.fillColor || 'transparent');
      this.strokeWidth.set(shapeEl.strokeWidth || 2);
    } else if (el.type === 'highlight') {
      const hlEl = el as HighlightEditElement;
      if (hlEl.color) {
        this.highlightColor.set(hlEl.color);
        if (!hlEl.color.startsWith('var(')) {
          this.highlightCustomColor.set(hlEl.color);
        }
      }
      if (hlEl.opacity !== undefined) {
        this.highlightOpacity.set(hlEl.opacity);
      }
    } else if (el.type === 'draw') {
      this.drawStrokeWidth.set(el.strokeWidth || 2);
      if (el.strokeColor) this.drawColor.set(el.strokeColor);
    } else if (el.type === 'whiteout' && !el.redact) {
      this.whiteoutColor.set(el.fillColor || '#ffffff');
    } else if (el.type === 'link') {
      this.linkUrl.set(el.url || 'https://');
    }
  }

  duplicateSelectedElement(): void {
    const el = this.selectedElement();
    if (!el) return;

    const cloned = this.elementOps.duplicateElement(el);

    const cmd: Command = {
      description: `Duplicate ${el.type}`,
      execute: () => {
        this.elements.update(list => [...list, cloned]);
        this.selectedElementId.set(cloned.id);
      },
      undo: () => {
        this.elements.update(list => list.filter(e => e.id !== cloned.id));
        this.selectedElementId.set(el.id);
      }
    };
    this.history.execute(cmd);
  }

  bringToFront(): void {
    const el = this.selectedElement();
    if (!el) return;

    const cmd: Command = {
      description: 'Bring to Front',
      execute: () => {
        this.elements.update(list => this.elementOps.bringToFront(list, el.id));
      },
      undo: () => {
        this.elements.update(list => this.elementOps.sendToBack(list, el.id));
      }
    };
    this.history.execute(cmd);
  }

  sendToBack(): void {
    const el = this.selectedElement();
    if (!el) return;

    const cmd: Command = {
      description: 'Send to Back',
      execute: () => {
        this.elements.update(list => this.elementOps.sendToBack(list, el.id));
      },
      undo: () => {
        this.elements.update(list => this.elementOps.bringToFront(list, el.id));
      }
    };
    this.history.execute(cmd);
  }

  deleteSelectedElement(): void {
    const el = this.selectedElement();
    if (!el) return;

    if (el.type === 'text' && (el as TextEditElement).isPageTextLine) {
      const textEl = el as TextEditElement;
      const origX = textEl.originalXPt !== undefined ? textEl.originalXPt : textEl.xPt;
      const origY = textEl.originalYPt !== undefined ? textEl.originalYPt : textEl.yPt;
      const origW = textEl.originalWidthPt !== undefined ? textEl.originalWidthPt : textEl.widthPt;
      const origH = textEl.originalHeightPt !== undefined ? textEl.originalHeightPt : textEl.heightPt;
      const coverEl: WhiteoutEditElement = {
        id: `deleted-page-text-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        pageIndex: el.pageIndex,
        type: 'whiteout',
        xPt: Math.max(0, origX - 3),
        yPt: Math.max(0, origY - 2),
        widthPt: origW + 6,
        heightPt: origH + 4,
        fillColor: 'var(--pt-surface-white)'
      };

      const cmd: Command = {
        description: 'Delete text',
        execute: () => {
          this.whiteoutOriginalTextOnCanvas(textEl);
          this.elements.update(list => [...this.elementOps.deleteElement(list, el.id), coverEl]);
          this.selectedElementId.set(null);
        },
        undo: () => {
          this.elements.update(list => [...this.elementOps.deleteElement(list, coverEl.id), el]);
          this.selectedElementId.set(el.id);
        }
      };
      this.history.execute(cmd);
      return;
    }

    const cmd: Command = {
      description: `Delete ${el.type}`,
      execute: () => {
        this.rememberRemovedImage(el);
        this.elements.update(list => this.elementOps.deleteElement(list, el.id));
        this.selectedElementId.set(null);
      },
      undo: () => {
        this.elements.update(list => [...list, el]);
        this.selectedElementId.set(el.id);
      }
    };

    this.history.execute(cmd);
  }

  // --- Area Selection Action Handlers ---
  onAreaSelectionMoved(event: { targetPageIndex: number; newXPt: number; newYPt: number }): void {
    const current = this.areaSelectionService.selection();
    if (!current) return;
    const sourcePage = this.pages().find(p => p.pageIndex === current.originalPageIndex) || this.currentPage()!;
    const targetPage = this.pages().find(p => p.pageIndex === event.targetPageIndex) || sourcePage;
    this.areaSelectionService.commitMove(
      this.elements,
      event.targetPageIndex,
      event.newXPt,
      event.newYPt,
      sourcePage,
      targetPage,
      newId => this.selectedElementId.set(newId)
    );
  }

  deleteAreaSelection(): void {
    const p = this.currentPage();
    if (p) this.areaSelectionService.deleteArea(this.elements, p);
  }

  cutAreaSelection(): void {
    const p = this.currentPage();
    if (p) this.areaSelectionService.cut(this.elements, p);
  }

  copyAreaSelection(): void {
    this.areaSelectionService.copy();
  }

  pasteAreaSelection(): void {
    const p = this.currentPage();
    if (p) {
      this.areaSelectionService.paste(this.elements, p, newId => this.selectedElementId.set(newId));
    }
  }

  duplicateAreaSelection(): void {
    const p = this.currentPage();
    if (p) {
      this.areaSelectionService.duplicate(this.elements, p, newId => this.selectedElementId.set(newId));
    }
  }

  // Text Property Updaters
  updateTextProperty(field: keyof TextEditElement, value: any): void {
    const el = this.selectedElement();
    if (!el || el.type !== 'text') return;

    const textEl = el as TextEditElement;
    const oldVal = textEl[field];

    const cmd: Command = {
      description: `Change text ${field}`,
      execute: () => {
        if (textEl.isPageTextLine) {
          textEl.isEdited = true;
          this.whiteoutOriginalTextOnCanvas(textEl);
        }
        this.elements.update(list =>
          list.map(e => (e.id === textEl.id ? { ...e, [field]: value, ...(textEl.isPageTextLine ? { isEdited: true } : {}) } : e))
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e => (e.id === textEl.id ? { ...e, [field]: oldVal } : e))
        );
      }
    };

    this.history.execute(cmd);
  }

  setTextFont(font: string): void {
    this.textFont.set(font);
    this.updateTextProperty('fontFamily', font);
  }

  setTextSize(size: number): void {
    this.textSize.set(size);
    this.updateTextProperty('fontSizePt', size);
  }

  setTextAlign(align: 'left' | 'center' | 'right'): void {
    this.textAlign.set(align);
    this.updateTextProperty('align', align);
  }

  resolveColorToCss(colorStr?: string): string {
    if (!colorStr) return '#14213D';
    const colorMap: Record<string, string> = {
      'var(--pt-navy)': '#14213D',
      'var(--pt-navy-deep)': '#0D1629',
      'var(--pt-teal-700)': '#0F766E',
      'var(--pt-teal-800)': '#0B5D57',
      'var(--pt-teal-600)': '#14B8A6',
      'var(--pt-coral)': '#E05D44',
      'var(--pt-amber)': '#FACC15',
      'var(--pt-surface-white)': '#FFFFFF'
    };
    if (colorMap[colorStr]) return colorMap[colorStr];
    return colorStr;
  }

  private restoreTextSelection(el: TextEditElement): { hasSelection: boolean; activeEl: HTMLElement | null } {
    const res = this.textFormatting.restoreTextSelection(el, this.savedTextRange);
    return { hasSelection: res.hasSelection, activeEl: res.activeEl };
  }

  private commitInlineTextFormatting(
    description: string,
    el: TextEditElement,
    oldHtml: string | undefined,
    oldText: string,
    oldEdited: boolean | undefined
  ): void {
    const newHtml = el.html;
    const newText = el.text;
    const newEdited = el.isPageTextLine ? true : el.isEdited;
    this.history.execute({
      description,
      execute: () => {
        if (el.isPageTextLine) {
          el.isEdited = true;
          this.whiteoutOriginalTextOnCanvas(el);
        }
        this.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({ ...e, html: newHtml, text: newText, ...(newEdited !== undefined ? { isEdited: newEdited } : {}) } as TextEditElement)
              : e
          )
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({ ...e, html: oldHtml, text: oldText, ...(el.isPageTextLine ? { isEdited: oldEdited } : {}) } as TextEditElement)
              : e
          )
        );
      }
    });
  }

  toggleTextBold(): void {
    const el = this.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const res = this.textFormatting.applyInlineFormatting('bold', el, this.savedTextRange);
    if (res.handled) {
      this.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Toggle Inline Bold', el, oldHtml, oldText, oldEdited);
      return;
    }

    const next = !this.isTextBold();
    this.isTextBold.set(next);
    this.updateTextProperty('bold', next);
  }

  toggleTextItalic(): void {
    const el = this.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const res = this.textFormatting.applyInlineFormatting('italic', el, this.savedTextRange);
    if (res.handled) {
      this.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Toggle Inline Italic', el, oldHtml, oldText, oldEdited);
      return;
    }

    const next = !this.isTextItalic();
    this.isTextItalic.set(next);
    this.updateTextProperty('italic', next);
  }

  toggleTextUnderline(): void {
    const el = this.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const res = this.textFormatting.applyInlineFormatting('underline', el, this.savedTextRange);
    if (res.handled) {
      this.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Toggle Inline Underline', el, oldHtml, oldText, oldEdited);
      return;
    }

    const next = !this.isTextUnderline();
    this.isTextUnderline.set(next);
    this.updateTextProperty('underline', next);
  }

  toggleTextStrikeout(): void {
    const el = this.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const res = this.textFormatting.applyInlineFormatting('strikeThrough', el, this.savedTextRange);
    if (res.handled) {
      this.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Toggle Inline Strikeout', el, oldHtml, oldText, oldEdited);
      return;
    }

    const next = !this.isTextStrikeout();
    this.isTextStrikeout.set(next);
    this.updateTextProperty('strikeout', next);
  }

  toggleTextLinkInput(): void {
    const el = this.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const existingUrl = this.textFormatting.detectLinkUrl(el, this.savedTextRange);
    if (existingUrl) {
      this.textLinkUrl.set(existingUrl);
      this.isTextLinked.set(true);
    } else {
      if (!this.textLinkUrl() || !this.textLinkUrl().startsWith('http')) {
        this.textLinkUrl.set('https://');
      }
      this.isTextLinked.set(false);
    }

    this.showTextLinkInput.update(v => !v);
  }

  closeTextLinkInput(): void {
    this.showTextLinkInput.set(false);
  }

  applyTextLink(inputUrl?: string): void {
    const el = this.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const targetUrl = (inputUrl !== undefined ? inputUrl : this.textLinkUrl()).trim();
    if (!targetUrl || targetUrl === 'https://' || targetUrl === 'http://') {
      this.removeTextLink();
      return;
    }

    const formattedUrl = this.textFormatting.formatUrl(targetUrl);
    this.textLinkUrl.set(formattedUrl);

    const oldHtml = el.html || el.text;
    const oldText = el.text;
    const oldLinkUrl = el.linkUrl;

    const res = this.textFormatting.applyLink(el, formattedUrl, this.savedTextRange);
    this.savedTextRange = res.updatedRange;

    this.isTextLinked.set(true);
    this.showTextLinkInput.set(false);

    const newHtml = el.html;
    const newText = el.text;
    const newLinkUrl = el.linkUrl;

    const cmd: Command = {
      description: 'Embed Link in Text',
      execute: () => {
        this.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({
                ...e,
                html: newHtml,
                text: newText,
                linkUrl: newLinkUrl,
                isEdited: el.isPageTextLine ? true : (e as TextEditElement).isEdited
              } as TextEditElement)
              : e
          )
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({
                ...e,
                html: oldHtml,
                text: oldText,
                linkUrl: oldLinkUrl
              } as TextEditElement)
              : e
          )
        );
      }
    };
    this.history.execute(cmd);
    this.elements.update(list => [...list]);
  }

  removeTextLink(): void {
    const el = this.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html || el.text;
    const oldText = el.text;
    const oldLinkUrl = el.linkUrl;

    const res = this.textFormatting.removeLink(el, this.savedTextRange);
    this.savedTextRange = res.updatedRange;

    this.isTextLinked.set(false);
    this.showTextLinkInput.set(false);

    const newHtml = el.html;
    const newText = el.text;

    const cmd: Command = {
      description: 'Remove Link from Text',
      execute: () => {
        this.elements.update(list =>
          list.map(e => {
            if (e.id === el.id) {
              const updated = { ...e, html: newHtml, text: newText };
              delete (updated as TextEditElement).linkUrl;
              return updated as TextEditElement;
            }
            return e;
          })
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({
                ...e,
                html: oldHtml,
                text: oldText,
                linkUrl: oldLinkUrl
              } as TextEditElement)
              : e
          )
        );
      }
    };
    this.history.execute(cmd);
    this.elements.update(list => [...list]);
  }

  setTextColor(color: string): void {
    this.textColor.set(color);
    if (color && !color.startsWith('var(')) {
      this.textCustomColor.set(color);
    }
    const el = this.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const cssColor = this.resolveColorToCss(color);
    const res = this.textFormatting.applyInlineColor(cssColor, el, this.savedTextRange);
    if (res.handled) {
      this.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Change Inline Text Color', el, oldHtml, oldText, oldEdited);
      return;
    }

    this.updateTextProperty('color', color);
  }

  readonly canReflow = computed(() => {
    const el = this.selectedElement() as TextEditElement | null | undefined;
    return !!el && el.type === 'text' && !!el.isPageTextLine && !el.reflow && !!el.text?.includes('\n');
  });

  /** Turns the selected paragraph's fixed lines into text that wraps to the box width. */
  reflowSelectedParagraph(): void {
    // A focused box is never rewritten, and not every browser moves focus to a clicked button.
    (document.activeElement as HTMLElement | null)?.blur();
    const el = this.selectedElement() as TextEditElement | null | undefined;
    if (!el || !this.canReflow()) return;
    const before = { text: el.text, html: el.html, isEdited: el.isEdited, reflow: el.reflow };
    const after = {
      text: unwrapText(el.text ?? ''),
      html: el.html ? unwrapHtml(el.html) : el.html,
      isEdited: true,
      reflow: true
    };
    const set = (values: typeof before) =>
      this.elements.update(list => list.map(e => (e.id === el.id ? ({ ...e, ...values } as TextEditElement) : e)));
    this.history.execute({ description: 'Reflow paragraph', execute: () => set(after), undo: () => set(before) });
  }

  onTextContentChange(el: TextEditElement, val: string | { html: string; text: string }): void {
    const oldText = el.text;
    const oldHtml = el.html;
    const oldEdited = el.isEdited;
    const nextText = typeof val === 'string' ? val : (val?.text ?? el.text);
    const nextHtml = typeof val === 'string' ? el.html : (val?.html ?? el.html);

    if (nextText === oldText && nextHtml === oldHtml) {
      return;
    }

    const nextEdited = el.isPageTextLine
      ? (el.originalText === undefined || nextText !== el.originalText ? true : oldEdited)
      : oldEdited;

    this.history.execute({
      description: 'Edit Text Content',
      execute: () => {
        el.text = nextText;
        el.html = nextHtml;
        if (nextEdited !== undefined) el.isEdited = nextEdited;
        if (el.isPageTextLine && el.isEdited) {
          this.whiteoutOriginalTextOnCanvas(el);
        }
        this.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({ ...e, text: nextText, html: nextHtml, ...(nextEdited !== undefined ? { isEdited: nextEdited } : {}) } as TextEditElement)
              : e
          )
        );
      },
      undo: () => {
        el.text = oldText;
        el.html = oldHtml;
        el.isEdited = oldEdited;
        this.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({ ...e, text: oldText, html: oldHtml, ...(el.isPageTextLine ? { isEdited: oldEdited } : {}) } as TextEditElement)
              : e
          )
        );
      }
    });
  }

  // --- In-Place Page Text Extraction (Character/Line editing) ---
  setEditorMode(mode: 'annotate' | 'edit'): void {
    // Ignore rapid repeated clicks during text extraction
    if (this.isExtractingPageText()) return;
    // No-op if already in the requested mode
    if (this.editorMode() === mode) return;

    if (this.modeSwitchTimer) {
      clearTimeout(this.modeSwitchTimer);
      this.modeSwitchTimer = null;
    }

    if (mode === 'annotate') {
      // Clear selection so no element stays highlighted
      this.selectedElementId.set(null);
      this.editorMode.set('annotate');
    } else {
      // Switching to Edit Text across entire document
      this.editorMode.set('edit');
      const unextractedPages = this.pages().filter(page =>
        !this.elements().some(e => e.pageIndex === page.pageIndex && (e as TextEditElement).isPageTextLine)
      );
      if (unextractedPages.length === 0) {
        this.activeTool.set('select');
        this.selectedElementId.set(null);
        return;
      }
      const loadSeq = this.pdfLoadSeq;
      // Small delay so the slider thumb animation (220ms) completes before
      // the spinner appears — prevents a jarring visual overlap
      this.modeSwitchTimer = setTimeout(() => {
        this.modeSwitchTimer = null;
        if (loadSeq === this.pdfLoadSeq && this.editorMode() === 'edit' && this.viewMode() === 'editor') {
          void this.makePageTextEditable(undefined, true);
        }
      }, 80);
    }
  }

  /** Extracts editable text blocks for one page with background, colour and original font. */
  private async extractPageElements(page: PageDimensions): Promise<TextEditElement[]> {
    const pageElements = await this.textExtraction.extractTextForSinglePage(this.cachedPdfDoc, page);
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
        const rect = this.transform.pdfRectToScreenRect(firstLine, page, this.zoom());
        const cx = Math.floor(rect.x * dpr);
        const cy = Math.floor(rect.y * dpr);
        const cw = Math.ceil(rect.width * dpr);
        const ch = Math.ceil(rect.height * dpr);
        const bg = this.pdfRendering.detectBackgroundColor(ctx, cx, cy, cw, ch);
        el.backgroundColor = bg;
        const ink = this.pdfRendering.detectTextColor(ctx, cx, cy, cw, ch, bg);
        if (ink) {
          el.color = ink;
        }
      }
    }
    // Exact original font + colour from the content stream (overrides the canvas estimate).
    await this.sourceStyles.applySourceStyles(
      this.currentPdfBytes(),
      page.sourcePageIndex ?? page.pageIndex,
      pageElements
    );
    // Images go first so that text lines on top of them stay clickable.
    return [...(await this.extractPageImages(page)), ...pageElements] as TextEditElement[];
  }

  /** Pages currently being extracted in the background (edit mode on large documents). */
  private readonly lazyExtracting = new Set<number>();

  private hasExtractedText(pageIndex: number): boolean {
    return this.elements().some(e => e.pageIndex === pageIndex && (e as TextEditElement).isPageTextLine);
  }

  /**
   * In edit mode on large documents, text is extracted only for pages the user scrolls to.
   * These are not user edits, so they are added without an undo entry.
   */
  private async extractTextLazily(pageIndexes: number[]): Promise<void> {
    if (this.editorMode() !== 'edit' || !this.cachedPdfDoc) return;
    const loadSeq = this.pdfLoadSeq;
    for (const idx of pageIndexes) {
      const page = this.pages()[idx];
      if (!page || this.lazyExtracting.has(idx) || this.hasExtractedText(idx)) continue;
      // Skip pages flung past while earlier ones were extracting; they re-queue when revisited.
      if (!this.visibility.isStillNear(idx, this.currentPageIndex())) continue;
      this.lazyExtracting.add(idx);
      try {
        const els = await this.extractPageElements(page);
        if (loadSeq !== this.pdfLoadSeq || this.editorMode() !== 'edit') return;
        if (els.length && !this.hasExtractedText(idx)) {
          this.elements.update(list => [...list, ...els]);
        }
      } catch (err) {
        console.warn(`Could not extract text for page ${idx + 1}:`, err);
      } finally {
        this.lazyExtracting.delete(idx);
      }
    }
  }

  async makePageTextEditable(targetPageIndex?: number, requireEditMode = false): Promise<void> {
    if (!this.cachedPdfDoc) return;
    const loadSeq = this.pdfLoadSeq;

    // Large documents: extract the pages around the reader now, the rest as they scroll into view.
    const lazy =
      targetPageIndex === undefined &&
      this.pages().length > EditPdfComponent.LAZY_EDIT_PAGE_THRESHOLD &&
      this.visibility.supported;
    const pagesToProcess = targetPageIndex !== undefined
      ? this.pages().filter(p => p.pageIndex === targetPageIndex)
      : lazy
        ? this.visibility
            .pagesToRender(this.pages().length, this.currentPageIndex())
            .slice(0, 3)
            .map(i => this.pages()[i])
            .filter((p): p is PageDimensions => !!p)
        : this.pages();

    if (pagesToProcess.length === 0) return;

    // Filter to pages that do not yet have extracted text lines
    const unextractedPages = pagesToProcess.filter(page =>
      !this.elements().some(e => e.pageIndex === page.pageIndex && (e as TextEditElement).isPageTextLine)
    );

    if (unextractedPages.length === 0) {
      this.editorMode.set('edit');
      this.activeTool.set('select');
      const targetPage = targetPageIndex !== undefined ? targetPageIndex : this.currentPageIndex();
      const existing = this.elements().find(
        e => (e as TextEditElement).isPageTextLine && e.pageIndex === targetPage
      ) || this.elements().find(e => (e as TextEditElement).isPageTextLine);
      if (existing) {
        this.selectedElementId.set(existing.id);
      }
      return;
    }

    this.isExtractingPageText.set(true);
    try {
      const allGeneratedElements: EditElement[] = [];

      for (const page of unextractedPages) {
        if (loadSeq !== this.pdfLoadSeq || (requireEditMode && this.editorMode() !== 'edit')) {
          return;
        }
        try {
          allGeneratedElements.push(...(await this.extractPageElements(page)));
        } catch (pageErr) {
          console.warn(`Could not extract text for page ${page.pageIndex + 1}:`, pageErr);
        }
      }

      if (loadSeq !== this.pdfLoadSeq || (requireEditMode && this.editorMode() !== 'edit')) {
        return;
      }

      if (!allGeneratedElements.some(e => e.type === 'text')) {
        if (allGeneratedElements.length) this.elements.update(list => [...list, ...allGeneratedElements]);
        if (lazy) {
          // Nearby pages may be scans while later pages have text: stay in edit mode and keep
          // extracting as the user scrolls instead of jumping straight to OCR.
          this.activeTool.set('select');
          void this.extractTextLazily(this.visibility.pagesToRender(this.pages().length, this.currentPageIndex()));
          return;
        }
        const anyExisting = this.elements().some(e => (e as TextEditElement).isPageTextLine);
        if (!anyExisting) {
          this.editorMode.set('annotate');
          this.errorMessage.set(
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
          this.elements.update(list => [...list, ...allGeneratedElements]);
          this.editorMode.set('edit');
          this.activeTool.set('select');
          this.selectedElementId.set(null);
        },
        undo: () => {
          const idsToRemove = new Set(allGeneratedElements.map(e => e.id));
          this.elements.update(list => list.filter(e => !idsToRemove.has(e.id)));
          this.editorMode.set('annotate');
        }
      };

      this.history.execute(cmd);
      if (lazy) {
        void this.extractTextLazily(this.visibility.pagesToRender(this.pages().length, this.currentPageIndex()));
      }
    } catch (err) {
      if (loadSeq === this.pdfLoadSeq) {
        console.error('Failed to extract text from pages:', err);
        this.editorMode.set('annotate');
        this.errorMessage.set('Could not extract text from document.');
      }
    } finally {
      this.isExtractingPageText.set(false);
    }
  }

  // --- OCR Cloud Tool Flow ---
  validateOcrPageRange(): boolean {
    const res = this.ocrWorkflow.validatePageRange(
      this.ocrPageRange(),
      this.ocrCustomRange(),
      this.pages().length
    );
    this.ocrRangeError.set(res.error);
    return res.valid;
  }

  getSelectedPageIndicesForOcr(): number[] {
    return this.ocrWorkflow.parsePageIndices(
      this.ocrPageRange(),
      this.ocrCustomRange(),
      this.pages().length,
      this.currentPageIndex()
    );
  }

  toggleOcrLanguage(code: string): void {
    const current = this.ocrSelectedLanguages();
    if (current.includes(code)) {
      if (current.length > 1) {
        this.ocrSelectedLanguages.set(current.filter(c => c !== code));
      }
    } else {
      if (current.length < 3) {
        this.ocrSelectedLanguages.set([...current, code]);
      }
    }
  }

  async startOcrRecognition(): Promise<void> {
    if (this.isOcrRunning() || !this.validateOcrPageRange()) return;

    const loadSeq = this.pdfLoadSeq;
    const ocrSeq = ++this.ocrRunSeq;
    const pageIndices = this.getSelectedPageIndicesForOcr();
    const pageCount = pageIndices.length;
    const bytes = this.currentPdfBytes();
    if (!bytes || pageCount === 0) return;

    // 1. Mandatory Consent Dialog Check
    const consentGranted = await this.uploadConsent.ask({
      actionId: 'edit-pdf-ocr',
      pageCountDescription: `${pageCount} page${pageCount > 1 ? 's' : ''} of this PDF`,
      purposeDescription:
        'Optical Character Recognition (OCR) to detect layout, extract text, and make document content editable.',
      retentionDescription:
        'Uploaded pages are processed in memory and permanently deleted after 10 minutes.'
    });

    if (!consentGranted || ocrSeq !== this.ocrRunSeq || loadSeq !== this.pdfLoadSeq || this.viewMode() !== 'editor') {
      return;
    }

    // 2. Build subset PDF (only selected pages leave browser!)
    this.isOcrRunning.set(true);
    this.ocrProgress.set(5);
    this.ocrStatusText.set('Extracting selected pages...');
    this.errorMessage.set(null);

    try {
      const subsetBytes = await this.ocrService.buildPageSubsetPdf(bytes, pageIndices);
      if (ocrSeq !== this.ocrRunSeq || loadSeq !== this.pdfLoadSeq || this.viewMode() !== 'editor') {
        return;
      }

      // 3. Send to API and poll
      const result = await this.ocrService.executeOcr(
        subsetBytes,
        {
          languages: this.ocrSelectedLanguages(),
          pages: this.ocrPageRange() === 'all' ? 'all' : pageIndices.map(i => i + 1).join(','),
          deskew: this.ocrDeskew(),
          mode: this.ocrMode()
        },
        update => {
          if (ocrSeq === this.ocrRunSeq && loadSeq === this.pdfLoadSeq) {
            this.ocrProgress.set(update.progress);
            this.ocrStatusText.set(update.statusText);
          }
        }
      );

      if (ocrSeq !== this.ocrRunSeq || loadSeq !== this.pdfLoadSeq || this.viewMode() !== 'editor') {
        return;
      }

      // 4. Apply OCR results to editor as ONE undoable command
      this.applyOcrResultToEditor(result, pageIndices, this.ocrMode());
    } catch (err: unknown) {
      if (ocrSeq !== this.ocrRunSeq || loadSeq !== this.pdfLoadSeq) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'OCR recognition encountered an error.';
      if (/cancelled|superseded/i.test(msg)) {
        return;
      }
      this.errorMessage.set(msg);
    } finally {
      if (ocrSeq === this.ocrRunSeq) {
        this.isOcrRunning.set(false);
      }
    }
  }

  cancelOcr(): void {
    this.ocrRunSeq++;
    void this.ocrService.cancel();
    this.isOcrRunning.set(false);
    this.ocrStatusText.set('OCR cancelled.');
  }

  applyOcrResultToEditor(
    result: EditPdfOcrResult,
    targetPageIndices: number[],
    mode: EditPdfOcrMode
  ): void {
    const { elements: generatedElements, lowConfidenceWords: lowConfWords, totalLines } =
      this.ocrWorkflow.convertOcrResultToElements(result, targetPageIndices, mode);

    this.lowConfidenceReviewWords.set(lowConfWords);

    const cmd: Command = {
      description: `Recognize Text (${mode === 'searchable' ? 'Searchable' : 'Editable'})`,
      execute: () => {
        this.elements.update(list => [...list, ...generatedElements]);
        if (mode === 'editable') {
          this.editorMode.set('edit');
        }
      },
      undo: () => {
        const idsToRemove = new Set(generatedElements.map(e => e.id));
        this.elements.update(list => list.filter(e => !idsToRemove.has(e.id)));
      }
    };

    this.history.execute(cmd);

    this.ocrSummaryToast.set({
      pagesCount: targetPageIndices.length,
      linesCount: totalLines,
      avgConfidence: result.averageConfidence,
      language: result.language,
      warnings: result.warnings || []
    });
  }

  jumpToLowConfidenceWord(word: LowConfidenceWord): void {
    this.setPageIndex(word.pageIndex);
  }

  dismissToast(): void {
    this.ocrSummaryToast.set(null);
  }

  // --- Export and Download ---
  async saveAndDownload(): Promise<void> {
    if (this.isExporting()) return;
    const bytes = this.currentPdfBytes();
    if (!bytes) return;

    this.isExporting.set(true);
    this.errorMessage.set(null);

    try {
      this.exportProgress.set(0);
      const exportedBlob = await this.exportService.exportPdf(bytes, this.pages(), this.elements(), {
        annotationRefs: this.annotationRefs,
        removedImages: this.deletedImages(),
        onProgress: (done, total) => this.exportProgress.set(Math.round((done / Math.max(1, total)) * 100))
      });

      const baseName = this.currentFileName().replace(/\.pdf$/i, '');
      await this.fileDownload.saveFile(exportedBlob, `${baseName}_edited.pdf`, 'application/pdf');
    } catch (err) {
      console.error('Failed to export edited PDF document:', err);
      this.errorMessage.set('Failed to export edited PDF document.');
    } finally {
      this.isExporting.set(false);
    }
  }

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

  nudgeSelectedElement(dx: number, dy: number): void {
    const id = this.selectedElementId();
    if (!id) return;
    const existing = this.elements().find(el => el.id === id);
    if (!existing) return;

    const prevX = existing.xPt;
    const prevY = existing.yPt;
    const nextX = Math.round(prevX + dx);
    const nextY = Math.round(prevY + dy);

    this.history.execute({
      description: 'Nudge Element',
      execute: () => {
        this.elements.update(list =>
          list.map(el => (el.id === id ? { ...el, xPt: nextX, yPt: nextY } : el))
        );
      },
      undo: () => {
        this.elements.update(list =>
          list.map(el => (el.id === id ? { ...el, xPt: prevX, yPt: prevY } : el))
        );
      }
    });
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const isEditingText =
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable ||
        Boolean(target.closest?.('[contenteditable="true"]')) ||
        Boolean(target.closest?.('.canvas-text-area')));

    const keyLower = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && keyLower === 'a' && !isEditingText && this.viewMode() === 'editor') {
      event.preventDefault();
      this.selectAllOnPage();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && keyLower === 'f' && this.viewMode() === 'editor') {
      event.preventDefault();
      this.openFind();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && (keyLower === 'z' || keyLower === 'y')) {
      if (isEditingText) {
        return; // Allow native undo/redo in text fields
      }
      const isRedo = (keyLower === 'z' && event.shiftKey) || keyLower === 'y';
      if (isRedo) {
        if (this.history.canRedo()) {
          event.preventDefault();
          this.history.redo();
        }
      } else {
        if (this.history.canUndo()) {
          event.preventDefault();
          this.history.undo();
        }
      }
      return;
    } else if (event.key === 'PageDown' || (event.altKey && event.key === 'ArrowDown')) {
      const target = event.target as HTMLElement;
      if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && !target.isContentEditable) {
        event.preventDefault();
        this.nextPage();
      }
    } else if (event.key === 'PageUp' || (event.altKey && event.key === 'ArrowUp')) {
      const target = event.target as HTMLElement;
      if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && !target.isContentEditable) {
        event.preventDefault();
        this.prevPage();
      }
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText) {
        if (this.areaSelectionService.hasSelection()) {
          event.preventDefault();
          this.deleteAreaSelection();
        } else if (this.selectedElementId()) {
          event.preventDefault();
          this.deleteSelection();
        }
      }
    } else if (event.key === 'Escape') {
      if (this.areaSelectionService.hasSelection()) {
        this.areaSelectionService.clearSelection();
      } else if (this.draftPolygonPoints().length > 0) {
        this.cancelPolygonShape();
      } else if (this.activeTool() !== null) {
        this.selectTool(this.activeTool()!);
      } else if (this.selectedElementId()) {
        this.selectedElementId.set(null);
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.areaSelectionService.hasSelection()) {
        event.preventDefault();
        this.copyAreaSelection();
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.areaSelectionService.canPaste()) {
        event.preventDefault();
        this.pasteAreaSelection();
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'x') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.areaSelectionService.hasSelection()) {
        event.preventDefault();
        this.cutAreaSelection();
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.areaSelectionService.hasSelection()) {
        event.preventDefault();
        this.duplicateAreaSelection();
      }
    } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.currentPage()) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        let dx = 0;
        let dy = 0;
        if (event.key === 'ArrowUp') dy = step;
        if (event.key === 'ArrowDown') dy = -step;
        if (event.key === 'ArrowLeft') dx = -step;
        if (event.key === 'ArrowRight') dx = step;

        if (this.areaSelectionService.hasSelection()) {
          this.areaSelectionService.nudge(dx, dy, this.currentPage()!);
        } else if (this.selectedIds().size > 1) {
          this.nudgeSelection(dx, dy);
        } else if (this.selectedElementId()) {
          this.nudgeSelectedElement(dx, dy);
        }
      }
    }
  }
}
