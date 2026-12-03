import { Component, inject, OnInit, OnDestroy, signal, computed } from '@angular/core';
import { PdfToWordMode, PdfDocumentAnalysis } from '@paperflow/contracts';
import { ValidatedPdfFile, MergeResult } from '../../core/services/browser-pdf.service';
import { PdfToWordService, ConvertedWordResult } from '../../core/services/pdf-to-word.service';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { SeoService } from '../../core/services/seo.service';
import { DropzoneComponent } from '../../shared/components/dropzone/dropzone.component';
import { ProcessingStateComponent } from '../../shared/components/processing-state/processing-state.component';
import { ResultViewComponent } from '../../shared/components/result-view/result-view.component';
import { ExploreMoreToolsComponent } from '../../shared/components/explore-more-tools/explore-more-tools.component';
import {
  UploadRejectionEvent,
  getToolUploadLimits,
  validateUploadBatch
} from '../../core/utils/upload-limits';
import { PtAdSlotComponent } from '../../shared/components/pt-ad-slot/pt-ad-slot.component';

import { LayoutService } from '../../core/services/layout.service';

type WorkspaceState = 'upload' | 'organize' | 'processing' | 'completed';

@Component({
  selector: 'app-pdf-to-word',
  standalone: true,
  imports: [
    DropzoneComponent,
    ProcessingStateComponent,
    ResultViewComponent,
    ExploreMoreToolsComponent,
  ],
  templateUrl: './pdf-to-word.component.html',
  styleUrl: './pdf-to-word.component.css'
})
export class PdfToWordComponent implements OnInit, OnDestroy {
  private pdfToWordService = inject(PdfToWordService);
  private toolRegistry = inject(ToolRegistryService);
  private seo = inject(SeoService);
  private layoutService = inject(LayoutService);
  private abortController: AbortController | null = null;

  currentState = signal<WorkspaceState>('upload');
  selectedFiles = signal<ValidatedPdfFile[]>([]);
  errorMessage = signal<string | null>(null);
  selectedMode = signal<PdfToWordMode>('no_ocr');
  documentAnalysis = signal<PdfDocumentAnalysis | null>(null);

  isProcessing = signal<boolean>(false);
  processingProgress = signal<number>(0);
  processingMessage = signal<string>('Validating document...');
  conversionResult = signal<ConvertedWordResult | null>(null);
  sourcePdfPreviewUrl = signal<string | null>(null);

  /** Controls the mobile slide-in settings panel */
  isSidePanelOpen = signal<boolean>(false);
  readonly uploadLimits = getToolUploadLimits('pdf-to-word');

  readonly mergeResult = computed<MergeResult | null>(() => {
    const res = this.conversionResult();
    if (!res) return null;
    return {
      blob: res.blob,
      url: res.url,
      filename: res.filename,
      pageCount: res.pageCount,
      sizeBytes: res.wordSizeBytes,
      formattedSize: res.formattedWordSize,
      previewUrl: this.sourcePdfPreviewUrl() || undefined
    };
  });

  ngOnInit(): void {
    const tool = this.toolRegistry.getToolById('pdf-to-word');
    if (tool) {
      this.seo.setSeoData(tool.seo);
    }
  }

  ngOnDestroy(): void {
    this.revokeCurrentUrl();
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.layoutService.showFooter();
  }

  private revokeCurrentUrl(): void {
    const current = this.conversionResult();
    if (current?.url) {
      URL.revokeObjectURL(current.url);
    }
    const pUrl = this.sourcePdfPreviewUrl();
    if (pUrl) {
      URL.revokeObjectURL(pUrl);
      this.sourcePdfPreviewUrl.set(null);
    }
  }

  onUploadRejected(event: UploadRejectionEvent): void {
    this.errorMessage.set(event.message);
  }

  async onFilesAdded(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    this.errorMessage.set(null);

    const existing = this.selectedFiles();
    const seen = new Set(existing.map(f => `${f.name}::${f.sizeBytes}::${f.file.lastModified}`));
    const uniqueCandidates: File[] = [];
    let duplicateCount = 0;

    for (const f of files) {
      const key = `${f.name}::${f.size}::${f.lastModified}`;
      if (seen.has(key)) {
        duplicateCount++;
        continue;
      }
      seen.add(key);
      uniqueCandidates.push(f);
    }

    if (uniqueCandidates.length === 0) {
      if (duplicateCount > 0) {
        this.errorMessage.set('Duplicate file(s) skipped: already added to workspace.');
      }
      return;
    }

    const existingBytes = existing.reduce((sum, f) => sum + f.sizeBytes, 0);
    const batchCheck = validateUploadBatch(uniqueCandidates, {
      limits: this.uploadLimits,
      existingCount: existing.length,
      existingBytes
    });
    if (!batchCheck.valid) {
      this.errorMessage.set(batchCheck.error);
      return;
    }

    const validated: ValidatedPdfFile[] = [];
    for (const f of batchCheck.accepted) {
      const v = await this.pdfToWordService.validatePdf(f, {
        maxFileSizeBytes: this.uploadLimits.maxFileSizeBytes
      });
      if (v.isValid) {
        validated.push(v);
      } else {
        this.errorMessage.set(v.error || `Invalid PDF document: ${f.name}`);
      }
    }

    if (validated.length > 0) {
      const updated = [...existing, ...validated];
      this.selectedFiles.set(updated);
      if (duplicateCount > 0 && !this.errorMessage()) {
        this.errorMessage.set(`${duplicateCount} duplicate file(s) skipped.`);
      }
      this.currentState.set('organize');
      this.layoutService.hideFooter();

      // Analyze the first document to determine if it has selectable text or is scanned
      try {
        const analysis = await this.pdfToWordService.analyzePdf(updated[0].file);
        this.documentAnalysis.set(analysis);
        if (analysis.isFullyScanned) {
          this.selectedMode.set('ocr');
        }
      } catch {
        this.documentAnalysis.set(null);
      }
    }
  }

  async onMoreFilesAdded(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const files = Array.from(input.files);
    input.value = '';
    await this.onFilesAdded(files);
  }

  async removeFile(id: string): Promise<void> {
    const updated = this.selectedFiles().filter(f => f.id !== id);
    this.selectedFiles.set(updated);
    if (updated.length === 0) {
      this.resetWorkspace();
      return;
    }

    // Re-evaluate document analysis for the new head file if needed
    try {
      const analysis = await this.pdfToWordService.analyzePdf(updated[0].file);
      this.documentAnalysis.set(analysis);
      if (analysis.isFullyScanned) {
        this.selectedMode.set('ocr');
      }
    } catch {
      this.documentAnalysis.set(null);
    }
  }

  async startConversion(): Promise<void> {
    const files = this.selectedFiles();
    if (files.length === 0 || this.isProcessing()) return;

    this.revokeCurrentUrl();
    if (this.abortController) {
      this.abortController.abort();
    }
    this.abortController = new AbortController();

    this.isProcessing.set(true);
    this.processingProgress.set(10);
    this.processingMessage.set('Preparing conversion...');
    this.currentState.set('processing');
    this.errorMessage.set(null);

    try {
      const result = await this.pdfToWordService.convertToWord(
        files,
        { mode: this.selectedMode() },
        (progress, message) => {
          this.processingProgress.set(progress);
          this.processingMessage.set(message);
        }
      );

      // Only update if not aborted/reset
      if (!this.abortController?.signal.aborted) {
        if (files[0]?.file) {
          this.sourcePdfPreviewUrl.set(URL.createObjectURL(files[0].file));
        }
        this.conversionResult.set(result);
        this.currentState.set('completed');
        this.layoutService.showFooter();
      }
    } catch (err) {
      if (!this.abortController?.signal.aborted) {
        this.errorMessage.set(err instanceof Error ? err.message : 'Conversion failed. Please try again.');
        this.currentState.set('organize');
        this.layoutService.hideFooter();
      }
    } finally {
      this.isProcessing.set(false);
    }
  }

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

  toggleSidePanel(): void {
    this.isSidePanelOpen.update(v => !v);
  }

  closeSidePanel(): void {
    this.isSidePanelOpen.set(false);
  }

  resetWorkspace(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.revokeCurrentUrl();
    this.selectedFiles.set([]);
    this.conversionResult.set(null);
    this.errorMessage.set(null);
    this.documentAnalysis.set(null);
    this.selectedMode.set('no_ocr');
    this.currentState.set('upload');
    this.layoutService.showFooter();
  }
}
