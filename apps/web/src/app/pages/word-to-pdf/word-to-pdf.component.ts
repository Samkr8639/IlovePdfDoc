import { Component, inject, OnInit, OnDestroy, signal, computed } from '@angular/core';
import { WordToPdfOptions, WordToPdfOutput, WordToPdfImageQuality } from '@paperflow/contracts';
import { MergeResult } from '../../core/services/browser-pdf.service';
import {
  WordToPdfService,
  ValidatedWordFile,
  ConvertedWordToPdfResult
} from '../../core/services/word-to-pdf.service';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { SeoService } from '../../core/services/seo.service';
import { LayoutService } from '../../core/services/layout.service';
import { DropzoneComponent } from '../../shared/components/dropzone/dropzone.component';
import { ProcessingStateComponent } from '../../shared/components/processing-state/processing-state.component';
import { ResultViewComponent } from '../../shared/components/result-view/result-view.component';
import { ExploreMoreToolsComponent } from '../../shared/components/explore-more-tools/explore-more-tools.component';
import {
  UploadRejectionEvent,
  getToolUploadLimits,
  validateUploadBatch
} from '../../core/utils/upload-limits';
import { WorkspaceStateMachine } from '../../core/utils/workspace-state-machine';

@Component({
  selector: 'app-word-to-pdf',
  standalone: true,
  imports: [
    DropzoneComponent,
    ProcessingStateComponent,
    ResultViewComponent,
    ExploreMoreToolsComponent
  ],
  templateUrl: './word-to-pdf.component.html',
  styleUrl: './word-to-pdf.component.css'
})
export class WordToPdfComponent implements OnInit, OnDestroy {
  private wordToPdfService = inject(WordToPdfService);
  private toolRegistry = inject(ToolRegistryService);
  private seo = inject(SeoService);
  private layoutService = inject(LayoutService);
  private readonly workspace = new WorkspaceStateMachine(this.layoutService);

  // Workspace state
  readonly currentState = this.workspace.currentState;
  readonly selectedFiles = signal<ValidatedWordFile[]>([]);
  readonly errorMessage = signal<string | null>(null);

  // Conversion options
  readonly outputFormat = signal<WordToPdfOutput>('pdf');

  // Processing state
  readonly isProcessing = this.workspace.isProcessing;
  readonly processingProgress = signal<number>(0);
  readonly processingMessage = signal<string>('Preparing conversion...');
  readonly conversionResult = signal<ConvertedWordToPdfResult | null>(null);

  /** Controls the mobile slide-in settings panel */
  readonly isSidePanelOpen = this.workspace.isSidePanelOpen;
  readonly uploadLimits = getToolUploadLimits('word-to-pdf');

  // Computed result view-model for ResultViewComponent
  readonly resultViewModel = computed<MergeResult | null>(() => {
    const res = this.conversionResult();
    if (!res) return null;
    return {
      blob: res.blob,
      url: res.url,
      filename: res.filename,
      pageCount: res.pageCount,
      sizeBytes: res.pdfSizeBytes,
      formattedSize: res.formattedPdfSize
    };
  });

  ngOnInit(): void {
    const tool = this.toolRegistry.getToolById('word-to-pdf');
    if (tool) {
      this.seo.setSeoData(tool.seo);
    }
  }

  ngOnDestroy(): void {
    this.workspace.destroy(() => {
      this.conversionResult.set(null);
    });
  }

  private revokeCurrentUrl(): void {
    const current = this.conversionResult();
    if (current?.url) {
      this.workspace.releaseUrl(current.url);
    }
  }

  onUploadRejected(event: UploadRejectionEvent): void {
    this.errorMessage.set(event.message);
  }

  async onFilesAdded(files: File[]): Promise<void> {
    if (!files || files.length === 0 || this.isProcessing()) return;
    this.errorMessage.set(null);
    const gen = this.workspace.generation;

    const existing = this.selectedFiles();
    const seen = new Set(existing.map(e => `${e.name}::${e.sizeBytes}::${e.file.lastModified}`));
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
        this.errorMessage.set('Selected file(s) are already in the workspace.');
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

    const validated: ValidatedWordFile[] = [];
    for (const f of batchCheck.accepted) {
      try {
        const v = await this.wordToPdfService.validateFile(f);
        if (!this.workspace.isGeneration(gen)) return;
        if (v.isValid) {
          validated.push(v);
        } else {
          this.errorMessage.set(v.error || `Invalid document: ${f.name}`);
        }
      } catch {
        if (!this.workspace.isGeneration(gen)) return;
        this.errorMessage.set(`Failed to validate file: ${f.name}`);
      }
    }

    if (!this.workspace.isGeneration(gen)) return;

    if (validated.length > 0) {
      this.selectedFiles.set([...this.selectedFiles(), ...validated]);
      if (duplicateCount > 0 && !this.errorMessage()) {
        this.errorMessage.set(`${duplicateCount} duplicate file(s) skipped.`);
      }
      this.workspace.enterOrganize();
    }
  }

  async onMoreFilesAdded(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    await this.onFilesAdded(Array.from(input.files));
    input.value = '';
  }

  removeFile(id: string): void {
    if (this.isProcessing()) return;
    const updated = this.selectedFiles().filter(f => f.id !== id);
    this.selectedFiles.set(updated);
    if (updated.length === 0) {
      this.resetWorkspace();
    }
  }

  async startConversion(): Promise<void> {
    const files = this.selectedFiles();
    if (files.length === 0) return;

    const run = this.workspace.beginRun();
    if (!run) return;

    this.revokeCurrentUrl();
    this.processingProgress.set(10);
    this.processingMessage.set('Preparing conversion...');
    this.errorMessage.set(null);

    const options: WordToPdfOptions = {
      output: this.outputFormat()
    };

    try {
      const result = await this.wordToPdfService.convertToPdf(
        files,
        options,
        (progress, message) => {
          if (this.workspace.isCurrentRun(run.runId)) {
            this.processingProgress.set(progress);
            this.processingMessage.set(message);
          }
        },
        run.signal
      );

      if (!this.workspace.isCurrentRun(run.runId)) {
        if (result?.url) URL.revokeObjectURL(result.url);
        return;
      }

      this.workspace.trackUrl(result.url);
      this.conversionResult.set(result);
      this.workspace.completeRun(run.runId);
    } catch (err: unknown) {
      if (!this.workspace.failRun(run.runId, 'organize')) return;
      let errorMsg =
        err instanceof Error
          ? err.message
          : 'Conversion failed. Please verify your document and try again.';
      if (errorMsg === 'Failed to fetch' || errorMsg.includes('Failed to fetch')) {
        errorMsg = 'Unable to connect to conversion server. Please check your network connection and try again.';
      }
      this.errorMessage.set(errorMsg);
    }
  }

  cancelConversion(): void {
    this.workspace.cancelRun('organize');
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
    this.workspace.reset(() => {
      this.selectedFiles.set([]);
      this.conversionResult.set(null);
      this.errorMessage.set(null);
      this.outputFormat.set('pdf');
      this.processingProgress.set(0);
    });
  }
}

