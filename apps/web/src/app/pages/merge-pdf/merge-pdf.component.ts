import { Component, ElementRef, effect, inject, OnInit, OnDestroy, signal, viewChild, HostListener } from '@angular/core';
import { BrowserPdfService, ValidatedPdfFile, MergeResult } from '../../core/services/browser-pdf.service';
import { SharedPdfjsService } from '../../core/services/shared-pdfjs.service';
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
  selector: 'app-merge-pdf',
  imports: [
    DropzoneComponent,
    ProcessingStateComponent,
    ResultViewComponent,
    ExploreMoreToolsComponent
  ],
  templateUrl: './merge-pdf.component.html',
  styleUrl: './merge-pdf.component.css'
})
export class MergePdfComponent implements OnInit, OnDestroy {
  private pdfService = inject(BrowserPdfService);
  private pdfjs = inject(SharedPdfjsService);
  private toolRegistry = inject(ToolRegistryService);
  private seo = inject(SeoService);
  private layoutService = inject(LayoutService);

  private readonly workspace = new WorkspaceStateMachine(this.layoutService);

  readonly currentState = this.workspace.currentState;
  selectedFiles = signal<ValidatedPdfFile[]>([]);
  readonly isProcessing = this.workspace.isProcessing;
  processingProgress = signal<number>(0);
  processingMessage = signal<string>('');
  errorMessage = signal<string | null>(null);
  mergeResult = signal<MergeResult | null>(null);
  /** First-page previews; a card shows placeholder lines until its entry exists. */
  readonly thumbnails = signal<ReadonlyMap<File, string>>(new Map());
  draggedIdx: number | null = null;
  /** Card the dragged file would move to if released now. */
  readonly dropTargetIdx = signal<number | null>(null);
  readonly uploadLimits = getToolUploadLimits('merge-pdf');

  readonly showClearConfirm = signal(false);
  private readonly confirmDialog = viewChild<ElementRef<HTMLElement>>('confirmDialog');
  private readonly confirmCancel = viewChild<ElementRef<HTMLButtonElement>>('confirmCancel');
  private focusBeforeConfirm: HTMLElement | null = null;
  /** Focus the safe choice as soon as the dialog appears. */
  private readonly focusConfirm = effect(() => this.confirmCancel()?.nativeElement.focus());

  /** Controls the mobile slide-in settings panel */
  readonly isSidePanelOpen = this.workspace.isSidePanelOpen;

  ngOnInit(): void {
    const tool = this.toolRegistry.getToolById('merge-pdf');
    if (tool) {
      this.seo.setSeoData(tool.seo);
    }
  }

  onUploadRejected(event: UploadRejectionEvent): void {
    this.errorMessage.set(event.message);
  }

  async onFilesAdded(files: File[]): Promise<void> {
    if (!files || files.length === 0 || this.isProcessing()) return;
    this.errorMessage.set(null);
    const gen = this.workspace.generation;

    const current = this.selectedFiles();
    const seen = new Set(current.map(f => `${f.name}::${f.sizeBytes}::${f.file.lastModified}`));
    const uniqueCandidates: File[] = [];
    let duplicateCount = 0;

    for (const file of files) {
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
      limits: this.uploadLimits,
      acceptedTypes: '.pdf,application/pdf',
      existingCount: current.length,
      existingBytes
    });
    if (!batchCheck.valid) {
      this.errorMessage.set(batchCheck.error);
      return;
    }

    const validatedList: ValidatedPdfFile[] = [];
    let firstInvalidError: string | null = null;

    for (const file of batchCheck.accepted) {
      const validated = await this.pdfService.validatePdf(file, {
        maxFileSizeBytes: this.uploadLimits.maxFileSizeBytes,
        rejectEncrypted: true
      });
      if (!this.workspace.isGeneration(gen)) {
        return;
      }
      if (validated.isValid) {
        validatedList.push(validated);
      } else if (!firstInvalidError) {
        firstInvalidError = validated.error || `Could not parse "${file.name}".`;
      }
    }

    if (!this.workspace.isGeneration(gen)) {
      return;
    }

    if (firstInvalidError) {
      this.errorMessage.set(firstInvalidError);
    } else if (duplicateCount > 0) {
      this.errorMessage.set(`${duplicateCount} duplicate file(s) skipped.`);
    }

    if (validatedList.length > 0) {
      const latest = this.selectedFiles();
      this.selectedFiles.set([...latest, ...validatedList]);
      this.workspace.enterOrganize();
      void this.renderThumbnails(validatedList.map(f => f.file));
    }
  }

  /** One file at a time, to keep memory low with large batches. */
  private async renderThumbnails(files: File[]): Promise<void> {
    const gen = this.workspace.generation;
    for (const file of files) {
      if (!this.workspace.isGeneration(gen)) return;
      if (!this.selectedFiles().some(f => f.file === file)) continue;
      try {
        // 2x the 110 x 145 card sheet, for sharp rendering on high-density screens.
        const url = await this.pdfjs.renderFirstPage(await file.arrayBuffer(), 220, 290);
        if (!this.workspace.isGeneration(gen)) return;
        this.thumbnails.update(map => new Map(map).set(file, url));
      } catch {
        // The card keeps its placeholder lines; merging does not depend on the preview.
      }
    }
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files);
      this.onFilesAdded(files);
      input.value = '';
    }
  }

  onMoveUp(index: number): void {
    if (index <= 0) return;
    const list = [...this.selectedFiles()];
    const temp = list[index];
    list[index] = list[index - 1];
    list[index - 1] = temp;
    this.selectedFiles.set(list);
  }

  onMoveDown(index: number): void {
    const list = [...this.selectedFiles()];
    if (index >= list.length - 1) return;
    const temp = list[index];
    list[index] = list[index + 1];
    list[index + 1] = temp;
    this.selectedFiles.set(list);
  }

  onRemoveFile(index: number): void {
    if (this.isProcessing()) return;
    const list = [...this.selectedFiles()];
    list.splice(index, 1);
    this.selectedFiles.set(list);

    if (list.length === 0) {
      this.resetWorkspace();
    }
  }

  onDragStart(index: number): void {
    this.draggedIdx = index;
  }

  onDragOverCard(event: DragEvent, index: number): void {
    event.preventDefault();
    const reordering = this.draggedIdx !== null && this.draggedIdx !== index;
    this.dropTargetIdx.set(reordering ? index : null);
  }

  onDropCard(event: DragEvent, index: number): void {
    event.preventDefault();
    this.dropTargetIdx.set(null);
    if (this.draggedIdx === null || this.draggedIdx === index) return;
    const list = [...this.selectedFiles()];
    const item = list.splice(this.draggedIdx, 1)[0];
    list.splice(index, 0, item);
    this.selectedFiles.set(list);
    this.draggedIdx = null;
  }

  onDragEnd(): void {
    this.draggedIdx = null;
    this.dropTargetIdx.set(null);
  }

  /** Files dropped anywhere on the workspace are added instead of opened by the browser. */
  onWorkspaceDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  onWorkspaceDrop(event: DragEvent): void {
    event.preventDefault();
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) void this.onFilesAdded(files);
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

  requestClearAll(): void {
    this.focusBeforeConfirm = document.activeElement as HTMLElement | null;
    this.showClearConfirm.set(true);
  }

  @HostListener('window:keydown.escape')
  cancelClearAll(): void {
    if (!this.showClearConfirm()) return;
    this.showClearConfirm.set(false);
    this.focusBeforeConfirm?.focus();
  }

  /** Keeps Tab inside the dialog. */
  onConfirmKeyDown(event: KeyboardEvent): void {
    const buttons = this.confirmDialog()?.nativeElement.querySelectorAll('button');
    if (event.key !== 'Tab' || !buttons?.length) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  resetWorkspace(): void {
    this.showClearConfirm.set(false);
    this.workspace.reset(() => {
      this.selectedFiles.set([]);
      this.thumbnails.set(new Map());
      this.mergeResult.set(null);
      this.errorMessage.set(null);
      this.processingProgress.set(0);
      this.processingMessage.set('');
      this.draggedIdx = null;
    });
  }

  ngOnDestroy(): void {
    this.workspace.destroy(() => {
      this.mergeResult.set(null);
    });
  }

  async executeMerge(): Promise<void> {
    const validFiles = this.selectedFiles().filter((f) => f.isValid);
    if (validFiles.length < 2) {
      this.errorMessage.set('Please select at least 2 valid PDF documents to merge.');
      return;
    }

    const run = this.workspace.beginRun();
    if (!run) return;

    this.errorMessage.set(null);
    this.processingProgress.set(0);

    try {
      const rawFiles = validFiles.map((f) => f.file);
      const result = await this.pdfService.mergePdfs(rawFiles, (percent, msg) => {
        if (this.workspace.isCurrentRun(run.runId)) {
          this.processingProgress.set(percent);
          this.processingMessage.set(msg);
        }
      });

      if (!this.workspace.isCurrentRun(run.runId)) {
        if (result?.url) URL.revokeObjectURL(result.url);
        return;
      }

      this.workspace.trackUrl(result.url);
      this.mergeResult.set(result);
      this.workspace.completeRun(run.runId);
    } catch (err: unknown) {
      if (!this.workspace.failRun(run.runId, 'organize')) return;
      const message = err instanceof Error ? err.message : 'An error occurred while merging your PDF files.';
      this.errorMessage.set(message);
    }
  }
}
