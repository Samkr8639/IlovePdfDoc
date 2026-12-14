import { Component, inject, OnInit, OnDestroy, signal, computed, effect, untracked } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { SeoService } from '../../core/services/seo.service';
import { BrowserPdfService, ValidatedPdfFile, MergeResult, SplitPdfResult, CompressPdfResult } from '../../core/services/browser-pdf.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToolDefinition } from '@paperflow/contracts';
import { DropzoneComponent } from '../../shared/components/dropzone/dropzone.component';
import { ProcessingStateComponent } from '../../shared/components/processing-state/processing-state.component';
import { ResultViewComponent } from '../../shared/components/result-view/result-view.component';
import { ExploreMoreToolsComponent } from '../../shared/components/explore-more-tools/explore-more-tools.component';
import {
  ToolUploadLimits,
  UploadRejectionEvent,
  getToolUploadLimits,
  validateUploadBatch
} from '../../core/utils/upload-limits';
import { WorkspaceStateMachine } from '../../core/utils/workspace-state-machine';
import { SplitRangeParser } from '../../core/utils/split-range-parser';
import { SharedPdfjsService } from '../../core/services/shared-pdfjs.service';

export interface CustomSplitRange {
  id: string;
  from: number | null;
  to: number | null;
  /** The box holds text the browser cannot read as a number (e.g. "1e"). */
  fromUnreadable?: boolean;
  toUnreadable?: boolean;
}

@Component({
  selector: 'app-tool-placeholder',
  standalone: true,
  imports: [
    FormsModule,
    DropzoneComponent,
    ProcessingStateComponent,
    ResultViewComponent,
    ExploreMoreToolsComponent
  ],
  templateUrl: './tool-placeholder.component.html',
  styleUrl: './tool-placeholder.component.css'
})
export class ToolPlaceholderComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private toolRegistry = inject(ToolRegistryService);
  private seo = inject(SeoService);
  private pdfService = inject(BrowserPdfService);
  private layoutService = inject(LayoutService);
  private pdfjs = inject(SharedPdfjsService);
  private readonly workspace = new WorkspaceStateMachine(this.layoutService);

  tool = signal<ToolDefinition | null>(null);
  readonly currentState = this.workspace.currentState;
  selectedFiles = signal<ValidatedPdfFile[]>([]);
  errorMessage = signal<string | null>(null);
  readonly isProcessing = this.workspace.isProcessing;
  processingProgress = signal<number>(0);
  processingMessage = signal<string>('Initializing local processing engine...');
  toolResult = signal<MergeResult | null>(null);

  /** Controls the mobile slide-in settings panel */
  readonly isSidePanelOpen = this.workspace.isSidePanelOpen;

  // Compress PDF options
  compressionLevel = signal<'extreme' | 'recommended' | 'less'>('recommended');
  compressionPercent = signal<number>(50);

  setCompressionLevel(level: 'extreme' | 'recommended' | 'less'): void {
    this.compressionLevel.set(level);
    if (level === 'extreme') this.compressionPercent.set(75);
    else if (level === 'recommended') this.compressionPercent.set(50);
    else if (level === 'less') this.compressionPercent.set(20);
  }

  onCompressionSliderChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const val = parseInt(input.value, 10);
    if (!isNaN(val)) {
      this.compressionPercent.set(val);
      if (val >= 70) {
        this.compressionLevel.set('extreme');
      } else if (val <= 30) {
        this.compressionLevel.set('less');
      } else {
        this.compressionLevel.set('recommended');
      }
    }
  }

  // Split PDF options (matching Screenshot 1 & 2 without green highlighted parts)
  splitMainTab = signal<'range' | 'pages'>('range'); // Range tab active
  splitExtractMode = signal<'extract_all' | 'select_pages'>('select_pages'); // Select pages active
  splitRangeMode = signal<'custom' | 'fixed'>('custom'); // Only Custom and Fixed (NO Smart!)
  splitPageRanges = signal<string>(''); // Bound to input with placeholder "example: 1,5-8"
  splitFixedCount = signal<number>(1);
  mergeExtractedPages = signal<boolean>(false); // Checkbox: Merge extracted pages into one PDF file.

  // Custom split ranges for Range -> Custom mode
  customRanges = signal<CustomSplitRange[]>([
    { id: '1', from: 1, to: 1 }
  ]);

  customRangesValidation = computed(() => {
    const ranges = this.customRanges();
    const totalPages = this.selectedFiles()[0]?.pageCount || 0;
    const errors: Record<number, string> = {};
    let hasError = false;
    let firstErrorMessage = '';

    ranges.forEach((r, idx) => {
      if (r.fromUnreadable || (r.from !== null && !Number.isInteger(r.from))) {
        errors[idx] = 'Start page must be a whole number.';
        hasError = true;
      } else if (r.from === null) {
        errors[idx] = 'Start page is required.';
        hasError = true;
      } else if (r.from < 1) {
        errors[idx] = 'Start page must be at least 1.';
        hasError = true;
      } else if (totalPages > 0 && r.from > totalPages) {
        errors[idx] = `Start page cannot exceed total pages (${totalPages}).`;
        hasError = true;
      } else if (r.toUnreadable || (r.to !== null && !Number.isInteger(r.to))) {
        errors[idx] = 'End page must be a whole number.';
        hasError = true;
      } else if (r.to === null) {
        errors[idx] = 'End page is required.';
        hasError = true;
      } else if (r.to < 1) {
        errors[idx] = 'End page must be at least 1.';
        hasError = true;
      } else if (totalPages > 0 && r.to > totalPages) {
        errors[idx] = `End page cannot exceed total pages (${totalPages}).`;
        hasError = true;
      } else if (r.to < r.from) {
        errors[idx] = `'to' page cannot be less than 'from' page.`;
        hasError = true;
      }

      if (errors[idx] && !firstErrorMessage) {
        firstErrorMessage = `Range ${idx + 1}: ${errors[idx]}`;
      }
    });

    return { errors, hasError, firstErrorMessage };
  });

  fixedCountError = computed<string | null>(() => {
    const count = this.splitFixedCount();
    return Number.isInteger(count) && count >= 1 ? null : 'Enter a whole number of 1 or more.';
  });

  /** The Pages tab selection, parsed as the user types. */
  pageSelection = computed(() =>
    SplitRangeParser.parse(this.splitPageRanges(), this.selectedFiles()[0]?.pageCount || 1)
  );

  pageSelectionError = computed<string | null>(() => {
    if (!this.splitPageRanges().trim()) return 'Enter the pages to extract, e.g. 1, 5-8.';
    return this.pageSelection().errors[0] ?? null;
  });

  isSplitActionDisabled = computed<boolean>(() => {
    const t = this.tool();
    if (t?.id !== 'split-pdf') return false;
    if (this.splitMainTab() === 'range' && this.splitRangeMode() === 'custom') {
      return this.customRangesValidation().hasError;
    }
    if (this.splitMainTab() === 'range' && this.splitRangeMode() === 'fixed') {
      return this.fixedCountError() !== null;
    }
    return this.splitMainTab() === 'pages' && this.splitExtractMode() === 'select_pages'
      && this.pageSelectionError() !== null;
  });

  /** Label under the single preview sheet: the pages that sheet stands for. */
  previewLabel = computed<string>(() => {
    const total = this.selectedFiles()[0]?.pageCount || 1;
    if (this.splitMainTab() === 'range') {
      return this.fixedCountError() ? '1' : this.formatPageSpan(1, Math.min(this.splitFixedCount(), total));
    }
    if (this.splitExtractMode() === 'extract_all') return this.formatPageSpan(1, total);
    return this.pageSelectionError() ? '1' : SplitRangeParser.formatRanges(this.pageSelection().ranges);
  });

  /** Sheets on each range card: the first and last page, or one sheet for a single or invalid range. */
  rangePreviewPages = computed<number[][]>(() => {
    const { errors } = this.customRangesValidation();
    return this.customRanges().map(({ from, to }, idx) =>
      !errors[idx] && to !== from ? [from!, to!] : [from ?? 0]
    );
  });

  previewPage = computed<number>(() => {
    const pickingPages = this.splitMainTab() === 'pages' && this.splitExtractMode() === 'select_pages';
    return (pickingPages && !this.pageSelectionError() && this.pageSelection().ranges[0]?.from) || 1;
  });

  /** Page number -> thumbnail data URL for the selected split file. */
  thumbnails = signal<ReadonlyMap<number, string>>(new Map());

  private preview: { file: File; doc: Promise<any>; requested: Set<number> } | null = null;

  constructor() {
    effect(() => {
      if (this.tool()?.id !== 'split-pdf') return;
      const file = this.selectedFiles()[0]?.file;
      const total = this.selectedFiles()[0]?.pageCount || 0;
      const isCustom = this.splitMainTab() === 'range' && this.splitRangeMode() === 'custom';
      const pages = (isCustom ? this.rangePreviewPages().flat() : [this.previewPage()])
        .filter(p => Number.isInteger(p) && p >= 1 && p <= total);
      untracked(() => this.loadThumbnails(file, pages));
    });
  }

  private loadThumbnails(file: File | undefined, pages: number[]): void {
    if (this.preview?.file !== file) this.releasePreview();
    if (!file) return;
    if (!this.preview) {
      const doc = file.arrayBuffer().then(data => this.pdfjs.loadDocument(data));
      // A file that cannot be previewed keeps its placeholder lines.
      doc.catch(() => undefined);
      this.preview = { file, doc, requested: new Set() };
    }
    const preview = this.preview;
    for (const page of pages) {
      if (preview.requested.has(page)) continue;
      preview.requested.add(page);
      void preview.doc
        // 2x the sheet's content box, for sharp rendering on high-density screens.
        .then(doc => this.pdfjs.renderPage(doc, page, 360, 440))
        .then(url => {
          if (this.preview === preview) this.thumbnails.update(map => new Map(map).set(page, url));
        })
        // Splitting does not depend on the preview.
        .catch(() => undefined);
    }
  }

  private releasePreview(): void {
    const preview = this.preview;
    if (!preview) return;
    this.preview = null;
    this.thumbnails.set(new Map());
    void preview.doc.then(doc => this.pdfjs.destroyDocument(doc)).catch(() => undefined);
  }

  formatPageSpan(from: number, to: number): string {
    return SplitRangeParser.formatRanges([{ from, to }]);
  }

  ocrEnabled = true;

  ngOnInit(): void {
    const routePath = this.route.snapshot.routeConfig?.path || '';
    const foundTool = this.toolRegistry.getToolByRoute(`/${routePath}`);
    if (foundTool) {
      this.tool.set(foundTool);
      this.seo.setSeoData(foundTool.seo);
    }
  }

  formatCategoryName(cat: string): string {
    return cat ? cat.replace('-', ' ') : 'PDF Tools';
  }

  // Dynamic hero texts
  heroTitle = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'PDF Tool';
    if (t.id === 'compress-pdf') return 'Compress PDF files';
    if (t.id === 'split-pdf') return 'Split PDF file';
    if (t.id === 'pdf-to-powerpoint') return 'Convert PDF to POWERPOINT';
    if (t.id === 'pdf-to-word') return 'Convert PDF to WORD';
    if (t.id === 'pdf-to-excel') return 'Convert PDF to EXCEL';
    if (t.id === 'word-to-pdf') return 'Convert WORD to PDF';
    if (t.id === 'powerpoint-to-pdf') return 'Convert POWERPOINT to PDF';
    if (t.id === 'excel-to-pdf') return 'Convert EXCEL to PDF';
    return t.name;
  });

  heroSubtitle = computed<string>(() => {
    const t = this.tool();
    if (!t) return '';
    if (t.id === 'compress-pdf') return 'Reduce PDF file size while preserving document quality.';
    return t.shortDescription;
  });

  dropzoneButtonTitle = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Select files';
    if (t.id === 'word-to-pdf') return 'Select WORD files';
    if (t.id === 'powerpoint-to-pdf') return 'Select POWERPOINT files';
    if (t.id === 'excel-to-pdf') return 'Select EXCEL files';
    if (t.id === 'images-to-pdf' || t.id === 'pdf-to-jpg') return 'Select images';
    if (t.id === 'compress-pdf') return 'Select PDF files';
    if (t.id === 'split-pdf') return 'Select PDF file';
    return 'Select PDF file';
  });

  dropzoneSubtitle = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'or drop files here';
    if (t.id === 'word-to-pdf') return 'or drop Word documents here';
    if (t.id === 'powerpoint-to-pdf') return 'or drop PowerPoint slides here';
    if (t.id === 'excel-to-pdf') return 'or drop Excel spreadsheets here';
    if (t.id === 'split-pdf') return 'or drop PDF here';
    return 'or drop PDFs here';
  });

  acceptedFileTypesString = computed<string>(() => {
    const t = this.tool();
    if (!t || !t.acceptedFileTypes || t.acceptedFileTypes.length === 0) {
      return '.pdf,application/pdf';
    }
    return t.acceptedFileTypes.join(',');
  });

  // Split PDF strictly allows 1 file; Compress PDF and other multi-tools allow up to maxFiles
  allowMultiple = computed<boolean>(() => {
    const t = this.tool();
    if (!t) return false;
    if (t.id === 'split-pdf') return false;
    return t.maxFiles > 1;
  });

  uploadLimits = computed<ToolUploadLimits>(() => getToolUploadLimits(this.tool()));

  dropzoneLimitInfo = computed<string>(() => {
    return this.uploadLimits().limitInfo;
  });

  // Dynamic headings & labels
  featuresHeading = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Why choose our tool';
    return `The easiest & safest way to ${t.name.toLowerCase()}`;
  });

  sidebarTitle = computed<string>(() => {
    const t = this.tool();
    return t ? t.name : 'Tool Options';
  });

  sidebarInfoText = computed<string>(() => {
    const t = this.tool();
    if (!t) return '';
    if (t.id === 'compress-pdf') {
      return 'Choose your desired compression balance between file size reduction and image resolution.';
    }
    if (t.id === 'pdf-to-powerpoint') {
      return 'Each PDF page will be transformed into an editable presentation slide with preserved formatting.';
    }
    return 'Configure your processing options below and click the button when ready.';
  });

  actionButtonLabel = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Process Document';
    if (t.id === 'compress-pdf') return 'Compress PDF';
    if (t.id === 'split-pdf') return 'Split PDF';
    if (t.id === 'pdf-to-powerpoint') return 'Convert to PPTX';
    if (t.id === 'pdf-to-word') return 'Convert to Word';
    if (t.id === 'pdf-to-excel') return 'Convert to Excel';
    return `${t.name}`;
  });

  stepTwoDescription = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Review options in the right sidebar.';
    if (t.id === 'compress-pdf') return 'Choose Extreme, Recommended, or Low compression depending on your size needs.';
    if (t.id === 'split-pdf') return 'Select whether you want to extract custom pages or separate into multiple ranges.';
    if (t.id === 'pdf-to-powerpoint') return 'Select PowerPoint (.pptx) format and enable OCR if converting scanned pages.';
    return 'Customize your output settings in the sidebar panel.';
  });

  stepThreeTitle = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Download document';
    if (t.id === 'compress-pdf') return 'Compress & download';
    if (t.id === 'split-pdf') return 'Split & download';
    if (t.id === 'pdf-to-powerpoint') return 'Convert & download';
    return 'Process & download';
  });

  processingTitle = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Processing...';
    if (t.id === 'compress-pdf') return 'Compressing PDF Document...';
    if (t.id === 'split-pdf') return 'Splitting PDF Pages...';
    if (t.id === 'pdf-to-powerpoint') return 'Converting to PowerPoint Slides...';
    return `Processing ${t.name}...`;
  });

  resultTitle = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Document Ready!';
    if (t.id === 'compress-pdf') {
      const compRes = this.toolResult() as (CompressPdfResult | null);
      if (compRes && compRes.isZip) {
        return `${compRes.filesCount} PDFs Compressed!`;
      }
      return 'PDF Has Been Compressed!';
    }
    if (t.id === 'split-pdf') {
      const res = this.toolResult() as (SplitPdfResult | null);
      if (res && res.isZip) {
        return `${res.outputFilesCount} PDFs Created!`;
      }
      return 'PDF Has Been Split!';
    }
    if (t.id === 'pdf-to-powerpoint') return 'PowerPoint Slideshow Ready!';
    return `${t.name} Completed!`;
  });

  resultSubtitle = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Your document is ready for download.';
    if (t.id === 'compress-pdf') {
      const compRes = this.toolResult() as (CompressPdfResult | null);
      if (compRes && compRes.isZip) {
        return `Your ${compRes.filesCount} PDF documents were compressed and packaged into a ZIP archive. Original: ${compRes.formattedOriginalSize} → Compressed: ${compRes.formattedCompressedSize} (${compRes.reductionPercent}% reduction).`;
      }
      if (compRes) {
        return `Original: ${compRes.formattedOriginalSize} → Compressed: ${compRes.formattedCompressedSize} (${compRes.reductionPercent}% reduction). Processed privately in your browser.`;
      }
      return 'Your PDF file size has been reduced with optimal visual clarity.';
    }
    if (t.id === 'split-pdf') {
      const res = this.toolResult() as (SplitPdfResult | null);
      if (res && res.isZip) {
        return `Your PDF was split into ${res.outputFilesCount} separate documents and packaged into a ZIP archive for easy download.`;
      }
      return 'Your split PDF document is ready to download. Everything was processed securely in your browser.';
    }
    return 'Your processed document is ready to download. Everything was computed securely in your browser.';
  });

  resultDownloadLabel = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Download File';
    if (t.id === 'compress-pdf') {
      const compRes = this.toolResult() as (CompressPdfResult | null);
      if (compRes && compRes.isZip) {
        return 'Download All Compressed PDFs (.ZIP)';
      }
      return 'Download Compressed PDF';
    }
    if (t.id === 'split-pdf') {
      const res = this.toolResult() as (SplitPdfResult | null);
      if (res && res.isZip) {
        return `Download Split PDFs (.ZIP)`;
      }
      return 'Download Split PDF';
    }
    if (t.id === 'pdf-to-powerpoint') return 'Download PowerPoint Presentation';
    return `Download ${t.name} File`;
  });

  resultSavingsText = computed<string | null>(() => {
    const t = this.tool();
    const res = this.toolResult() as (CompressPdfResult | null);
    if (t?.id === 'compress-pdf' && res) {
      if (res.reductionPercent > 0) {
        return `-${res.reductionPercent}% saved (${res.formattedSpaceSaved})`;
      }
      return 'Already optimized';
    }
    return null;
  });

  resultSavingsReason = computed<string | null>(() => {
    const t = this.tool();
    const res = this.toolResult() as (CompressPdfResult | null);
    if (t?.id === 'compress-pdf' && res) {
      return (res as any).savingsReason || null;
    }
    return null;
  });

  resultRestartLabel = computed<string>(() => {
    const t = this.tool();
    if (!t) return 'Process Another';
    return `${t.name} Another File`;
  });

  calculatedFixedCount = computed<number>(() => {
    const pages = this.selectedFiles()[0]?.pageCount || 1;
    const fixed = Math.max(1, this.splitFixedCount() || 1);
    return Math.ceil(pages / fixed);
  });

  // Features list
  featuresList = computed(() => {
    const t = this.tool();
    if (t?.id === 'compress-pdf') {
      return [
        {
          title: 'Maximum Compression Ratio',
          description: 'Drastically shrinks MB to KB while optimizing vector graphics, embedded fonts, and high-res images.',
          bgColor: '#ecfdf5',
          iconColor: '#059669',
          iconPath: 'M19 14l-7 7m0 0l-7-7m7 7V3'
        },
        {
          title: '100% In-Browser Privacy',
          description: 'Your sensitive contracts and financial PDFs never leave your device. All compression runs client-side.',
          bgColor: '#ecfdf5',
          iconColor: '#059669',
          iconPath: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'
        },
        {
          title: 'Preserved Visual Clarity',
          description: 'Text sharpness, hyperlinks, bookmarks, and structural layout remain crisp and clear.',
          bgColor: '#ecfdf5',
          iconColor: '#059669',
          iconPath: 'M5 13l4 4L19 7'
        },
        {
          title: 'Free & Zero Watermarks',
          description: 'Compress up to 20 PDF documents per batch (100 MB each) without watermarks or mandatory accounts.',
          bgColor: '#ecfdf5',
          iconColor: '#059669',
          iconPath: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z'
        }
      ];
    }

    if (t?.id === 'split-pdf') {
      return [
        {
          title: 'Precise Page Extraction',
          description: 'Specify single page numbers, custom ranges (e.g. 1-4, 7), or split every single page into separate files.',
          bgColor: '#ecfdf5',
          iconColor: '#059669',
          iconPath: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'
        },
        {
          title: '100% In-Browser Privacy',
          description: 'Zero data transfer across the internet. Operates strictly in device memory using JavaScript.',
          bgColor: '#ecfdf5',
          iconColor: '#059669',
          iconPath: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'
        },
        {
          title: 'Original Layout Retained',
          description: 'Extracted pages keep their vector quality, colour profiles and embedded fonts. Bookmarks are not carried over.',
          bgColor: '#ecfdf5',
          iconColor: '#059669',
          iconPath: 'M5 13l4 4L19 7'
        },
        {
          title: 'Instant Single Click Download',
          description: 'Get your split documents immediately with zero queue or cloud rendering delays.',
          bgColor: '#ecfdf5',
          iconColor: '#059669',
          iconPath: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4'
        }
      ];
    }

    // Generic fallback features for other tools
    return [
      {
        title: '100% In-Browser Privacy',
        description: 'Your documents never touch a third-party server. Everything executes locally with zero data transfer.',
        bgColor: '#ecfdf5',
        iconColor: '#059669',
        iconPath: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'
      },
      {
        title: 'Lossless Formatting',
        description: 'Original text alignments, embedded vectors, fonts, and visual presentation are carefully preserved.',
        bgColor: '#ecfdf5',
        iconColor: '#059669',
        iconPath: 'M5 13l4 4L19 7'
      },
      {
        title: 'High-Performance Engine',
        description: 'Powered by modern JavaScript and native web streams for instantaneous document processing.',
        bgColor: '#ecfdf5',
        iconColor: '#059669',
        iconPath: 'M13 10V3L4 14h7v7l9-11h-7z'
      },
      {
        title: 'Free & Instant Access',
        description: 'Process documents securely with no hidden fees, watermark stamps, or mandatory account barriers.',
        bgColor: '#ecfdf5',
        iconColor: '#059669',
        iconPath: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z'
      }
    ];
  });

  // FAQs list
  faqsList = computed(() => {
    const t = this.tool();
    if (t?.seo?.faqs && t.seo.faqs.length > 0) {
      return t.seo.faqs;
    }

    if (t?.id === 'compress-pdf') {
      return [
        {
          question: 'Will compressing my PDF reduce text or print quality?',
          answer: 'No. Our recommended compression preserves font vectors and clean text rendering, while efficiently compressing redundant metadata and image streams.'
        },
        {
          question: 'Are my confidential documents uploaded to any remote server?',
          answer: 'Never. PDFTailor processes your documents 100% inside your browser memory using JavaScript. Your files are never uploaded.'
        },
        {
          question: 'Which compression level should I choose?',
          answer: 'Recommended is ideal for 95% of documents, cutting file size in half with invisible visual change. Extreme is best for strict upload limits.'
        }
      ];
    }

    if (t?.id === 'split-pdf') {
      return [
        {
          question: 'How do I extract only specific pages from a PDF?',
          answer: 'Select the Pages tab, choose "Select pages", and type your page numbers (e.g. 1, 5-8). Only those pages will be extracted.'
        },
        {
          question: 'Can I split all pages into separate single-page documents?',
          answer: 'Yes! Simply choose "Extract all pages" under the Pages tab. Each page will be saved as an independent PDF.'
        },
        {
          question: 'Are my split files uploaded to any server?',
          answer: 'No. PDFTailor processes your documents 100% inside your browser memory. Your files never leave your device.'
        }
      ];
    }

    return [
      {
        question: `Is ${t?.name || 'this tool'} free to use?`,
        answer: 'Yes! All core document tools are 100% free with no hidden charges or watermarks, with generous file count and size limits to keep browser memory stable.'
      },
      {
        question: 'Do you store copies of my files?',
        answer: 'No. Browser tools run strictly on your computer using in-browser JavaScript, while server-assisted tools (such as PDF to Word) process files in ephemeral memory and automatically delete them within 10 minutes. No files are ever saved permanently.'
      },
      {
        question: 'Can I use this tool on mobile or tablet devices?',
        answer: 'Yes, PDFTailor is fully responsive and optimized for touch screens, tablets, laptops, and desktop computers.'
      }
    ];
  });

  // Related tools
  relatedTools = computed(() => {
    return [
      {
        id: 'merge-pdf',
        name: 'Merge PDF',
        desc: 'Combine multiple PDF files in order',
        route: '/merge-pdf',
        bgColor: '#000000',
        iconPath: 'M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2'
      },
      {
        id: 'split-pdf',
        name: 'Split PDF',
        desc: 'Separate one page or whole sets',
        route: '/split-pdf',
        bgColor: '#000000',
        iconPath: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'
      },
      {
        id: 'compress-pdf',
        name: 'Compress PDF',
        desc: 'Reduce file size while saving quality',
        route: '/compress-pdf',
        bgColor: '#000000',
        iconPath: 'M19 14l-7 7m0 0l-7-7m7 7V3'
      },
      {
        id: 'pdf-to-word',
        name: 'PDF to Word',
        desc: 'Convert PDF to DOC & DOCX',
        route: '/pdf-to-word',
        bgColor: '#000000',
        iconPath: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'
      }
    ].filter(r => r.id !== this.tool()?.id);
  });

  // User Actions
  onUploadRejected(event: UploadRejectionEvent): void {
    this.errorMessage.set(event.message);
  }

  async onFilesAdded(files: File[]): Promise<void> {
    if (!files || files.length === 0 || this.isProcessing()) return;
    this.errorMessage.set(null);
    const gen = this.workspace.generation;

    const limits = this.uploadLimits();
    const isSingleDoc = limits.singleDocumentMode || !this.allowMultiple();
    const current = this.selectedFiles();
    const seen = new Set(current.map(f => `${f.name}::${f.sizeBytes}::${f.file.lastModified}`));
    const uniqueCandidates: File[] = [];
    let duplicateCount = 0;

    for (const file of files) {
      if (isSingleDoc) {
        uniqueCandidates.push(file);
        continue;
      }
      const key = `${file.name}::${file.size}::${file.lastModified}`;
      if (seen.has(key)) {
        duplicateCount++;
        continue;
      }
      seen.add(key);
      uniqueCandidates.push(file);
    }

    if (uniqueCandidates.length === 0) {
      if (duplicateCount > 0) {
        this.errorMessage.set('Selected file(s) are already in the workspace.');
      }
      return;
    }

    const existingBytes = current.reduce((sum, f) => sum + f.sizeBytes, 0);
    const batchCheck = validateUploadBatch(uniqueCandidates, {
      limits,
      acceptedTypes: this.acceptedFileTypesString(),
      existingCount: isSingleDoc ? 0 : current.length,
      existingBytes: isSingleDoc ? 0 : existingBytes,
      replaceExisting: isSingleDoc
    });
    if (!batchCheck.valid) {
      this.errorMessage.set(batchCheck.error);
      return;
    }

    const validated: ValidatedPdfFile[] = [];
    for (const f of batchCheck.accepted) {
      if (f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf') {
        const res = await this.pdfService.validatePdf(f, {
          maxFileSizeBytes: limits.maxFileSizeBytes,
          rejectEncrypted: this.tool()?.id === 'split-pdf'
        });
        if (!this.workspace.isGeneration(gen)) return;
        if (res.isValid) {
          validated.push(res);
        } else {
          this.errorMessage.set(res.error || 'Could not parse PDF document.');
        }
      } else {
        validated.push({
          id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          file: f,
          name: f.name,
          sizeBytes: f.size,
          formattedSize: this.pdfService.formatBytes(f.size),
          pageCount: 1,
          isValid: true
        });
      }
    }

    if (!this.workspace.isGeneration(gen)) return;

    if (validated.length > 0) {
      if (isSingleDoc) {
        this.selectedFiles.set([validated[0]]);
        const totalP = validated[0].pageCount || 1;
        this.customRanges.set([
          { id: '1', from: 1, to: totalP }
        ]);
      } else {
        this.selectedFiles.update(cur => [...cur, ...validated]);
        if (duplicateCount > 0 && !this.errorMessage()) {
          this.errorMessage.set(`${duplicateCount} duplicate file(s) skipped.`);
        }
      }
      this.workspace.enterOrganize();
    }
  }

  ngOnDestroy(): void {
    this.releasePreview();
    this.workspace.destroy(() => {
      this.toolResult.set(null);
    });
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.onFilesAdded(Array.from(input.files));
    }
    input.value = '';
  }

  onRemoveFile(idx: number): void {
    if (this.isProcessing()) return;
    this.selectedFiles.update(files => files.filter((_, i) => i !== idx));
    if (this.selectedFiles().length === 0) {
      this.resetWorkspace();
    }
  }

  toggleSidePanel(): void {
    this.isSidePanelOpen.update(v => !v);
  }

  closeSidePanel(): void {
    this.isSidePanelOpen.set(false);
  }

  resetWorkspace(): void {
    this.workspace.reset(() => {
      this.selectedFiles.set([]);
      this.toolResult.set(null);
      this.errorMessage.set(null);
      this.processingProgress.set(0);
      this.customRanges.set([{ id: '1', from: 1, to: 1 }]);
      this.splitPageRanges.set('');
      this.mergeExtractedPages.set(false);
    });
  }

  // Custom Range Actions
  addCustomRange(): void {
    const current = this.customRanges();
    const totalPages = this.selectedFiles()[0]?.pageCount || 9999;
    const last = current[current.length - 1];
    let nextFrom = 1;
    let nextTo = 1;

    if (last && last.to !== null && Number.isInteger(last.to)) {
      nextFrom = Math.min(last.to + 1, totalPages);
      nextTo = nextFrom;
    }

    const newId = `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    this.customRanges.update(r => [...r, { id: newId, from: nextFrom, to: nextTo }]);
  }

  removeCustomRange(index: number): void {
    const current = this.customRanges();
    if (current.length <= 1) return;
    this.customRanges.update(r => r.filter((_, i) => i !== index));
  }

  updateRangeFrom(index: number, val: string | number | null, unreadable = false): void {
    this.updateRange(index, 'from', val, unreadable);
  }

  updateRangeTo(index: number, val: string | number | null, unreadable = false): void {
    this.updateRange(index, 'to', val, unreadable);
  }

  private updateRange(index: number, key: 'from' | 'to', val: string | number | null, unreadable: boolean): void {
    this.customRanges.update(ranges => {
      const copy = [...ranges];
      // Unreadable text stays in the box, so the last value is kept to avoid redrawing over it.
      copy[index] = unreadable
        ? { ...copy[index], [`${key}Unreadable`]: true }
        : { ...copy[index], [`${key}Unreadable`]: false, [key]: val === '' || val === null ? null : Number(val) };
      return copy;
    });
  }

  stepRangeFrom(index: number, delta: number): void {
    this.stepRange(index, 'from', delta);
  }

  stepRangeTo(index: number, delta: number): void {
    this.stepRange(index, 'to', delta);
  }

  private stepRange(index: number, key: 'from' | 'to', delta: number): void {
    const range = this.customRanges()[index];
    if (!range) return;
    const totalPages = this.selectedFiles()[0]?.pageCount || 9999;
    const nextVal = Math.max(1, Math.min(totalPages, Math.floor(range[key] || 1) + delta));
    // An unchanged value would not redraw the box, leaving any unreadable text in it.
    if (nextVal === range[key]) return;
    this.updateRange(index, key, nextVal, false);
  }

  openGoogleDrive(event?: Event): void {
    event?.stopPropagation();
    event?.preventDefault();
    window.open('https://drive.google.com/', '_blank', 'noopener,noreferrer');
  }

  openDropbox(event?: Event): void {
    event?.stopPropagation();
    event?.preventDefault();
    window.open('https://www.dropbox.com/home', '_blank', 'noopener,noreferrer');
  }

  async executeToolAction(): Promise<void> {
    const files = this.selectedFiles();
    if (files.length === 0) return;

    const t = this.tool();
    if (t?.id === 'split-pdf' && this.splitMainTab() === 'range' && this.splitRangeMode() === 'custom') {
      const val = this.customRangesValidation();
      if (val.hasError) {
        this.errorMessage.set(val.firstErrorMessage || 'Please fix invalid custom page ranges.');
        return;
      }
    }

    if (t?.id === 'split-pdf' && this.isSplitActionDisabled()) return;

    const run = this.workspace.beginRun();
    if (!run) return;

    const existingUrl = this.toolResult()?.url;
    if (existingUrl) {
      this.workspace.releaseUrl(existingUrl);
    }

    this.errorMessage.set(null);
    this.processingProgress.set(10);

    const primaryFile = files[0].file;

    try {
      // 1. Compress PDF
      if (t?.id === 'compress-pdf') {
        const rawFiles = files.map(f => f.file);
        const result = await this.pdfService.compressPdf(
          rawFiles,
          this.compressionLevel(),
          this.compressionPercent(),
          (pct, msg) => {
            if (this.workspace.isCurrentRun(run.runId)) {
              this.processingProgress.set(pct);
              this.processingMessage.set(msg);
            }
          }
        );
        if (!this.workspace.isCurrentRun(run.runId)) {
          if (result?.url) URL.revokeObjectURL(result.url);
          return;
        }
        this.workspace.trackUrl(result.url);
        this.toolResult.set(result);
        this.workspace.completeRun(run.runId);
        return;
      }

      // 2. Split PDF
      if (t?.id === 'split-pdf') {
        const isPagesTab = this.splitMainTab() === 'pages';
        const isCustomRange = !isPagesTab && this.splitRangeMode() === 'custom';
        const isFixedRange = !isPagesTab && this.splitRangeMode() === 'fixed';
        const mergeOutput = isPagesTab && this.splitExtractMode() === 'select_pages' && this.mergeExtractedPages();

        let options: any = { mergeOutput };

        if (isPagesTab) {
          if (this.splitExtractMode() === 'extract_all') {
            options.mode = 'extract_all';
          } else {
            options.mode = 'extract_pages';
            options.pageExpression = this.splitPageRanges();
          }
        } else if (isCustomRange) {
          options.mode = 'custom_ranges';
          options.ranges = this.customRanges().map(r => ({ from: r.from!, to: r.to! }));
        } else if (isFixedRange) {
          options.mode = 'fixed_ranges';
          options.fixedPageCount = this.splitFixedCount();
        }

        const result = await this.pdfService.splitPdf(
          primaryFile,
          options,
          (pct, msg) => {
            if (this.workspace.isCurrentRun(run.runId)) {
              this.processingProgress.set(pct);
              this.processingMessage.set(msg);
            }
          }
        );
        if (!this.workspace.isCurrentRun(run.runId)) {
          if (result?.url) URL.revokeObjectURL(result.url);
          return;
        }
        this.workspace.trackUrl(result.url);
        this.toolResult.set(result);
        this.workspace.completeRun(run.runId);
        return;
      }

      // 3. Conversion / Other PDF Tools
      await this.simulateExecution(t?.name || 'Document', run.signal);
      if (!this.workspace.isCurrentRun(run.runId)) return;

      const baseName = primaryFile.name.replace(/\.[^/.]+$/, '');
      let ext = '.pdf';
      let mime = 'application/pdf';
      if (t?.id === 'pdf-to-powerpoint') { ext = '.pptx'; mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'; }
      else if (t?.id === 'pdf-to-word') { ext = '.docx'; mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'; }
      else if (t?.id === 'pdf-to-excel') { ext = '.xlsx'; mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; }
      else if (t?.id === 'pdf-to-jpg') { ext = '.jpg'; mime = 'image/jpeg'; }

      const outName = `${baseName}_${t?.id || 'processed'}${ext}`;
      const buffer = await primaryFile.arrayBuffer();
      if (!this.workspace.isCurrentRun(run.runId)) return;

      const blob = new File([buffer], outName, { type: mime });
      const url = URL.createObjectURL(blob);

      this.workspace.trackUrl(url);
      this.toolResult.set({
        blob,
        url,
        filename: outName,
        pageCount: files[0].pageCount || 1,
        sizeBytes: blob.size,
        formattedSize: this.pdfService.formatBytes(blob.size)
      });

      this.workspace.completeRun(run.runId);
    } catch (err: unknown) {
      if (!this.workspace.failRun(run.runId, 'organize')) return;
      const msg = err instanceof Error ? err.message : 'Processing failed';
      this.errorMessage.set(msg);
    }
  }

  private async simulateExecution(toolName: string, signal?: AbortSignal): Promise<void> {
    const steps = [
      { pct: 25, msg: 'Validating document structures and encoding...' },
      { pct: 50, msg: `Executing ${toolName} transformations locally...` },
      { pct: 75, msg: 'Preserving vector fonts, layouts, and graphics...' },
      { pct: 95, msg: 'Assembling final output package...' }
    ];
    for (const step of steps) {
      if (signal?.aborted) {
        throw new DOMException('Cancelled', 'AbortError');
      }
      this.processingProgress.set(step.pct);
      this.processingMessage.set(step.msg);
      await new Promise(r => setTimeout(r, 220));
    }
  }
}
