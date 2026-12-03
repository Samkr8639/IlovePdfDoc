import {
  Component,
  HostListener,
  inject,
  OnInit,
  OnDestroy,
  signal,
  computed,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { SeoService } from '../../core/services/seo.service';
import { LayoutService } from '../../core/services/layout.service';
import { DropzoneComponent } from '../../shared/components/dropzone/dropzone.component';
import { ProcessingStateComponent } from '../../shared/components/processing-state/processing-state.component';
import { ResultViewComponent } from '../../shared/components/result-view/result-view.component';
import { ExploreMoreToolsComponent } from '../../shared/components/explore-more-tools/explore-more-tools.component';
import { MergeResult } from '../../core/services/browser-pdf.service';
import { ImageProbeService } from '../../core/services/jpg-to-pdf/image-probe.service';
import {
  PageLayoutService,
  MiniPreviewStyle,
  OptionsValidationErrors
} from '../../core/services/jpg-to-pdf/page-layout.service';
import { JpgToPdfService } from '../../core/services/jpg-to-pdf/jpg-to-pdf.service';
import {
  JpgToPdfBuildResult,
  JpgToPdfImageItem,
  JpgToPdfOptions,
  MarginOption,
  PageOrientationOption,
  PageSizeOption,
  ImageFitOption,
  ImageAlignmentOption,
  ImageQualityOption
} from '../../core/services/jpg-to-pdf/jpg-to-pdf.models';

export type WorkspaceState = 'upload' | 'organize' | 'processing' | 'completed';

const MAX_IMAGES_COUNT = 300;
const MAX_TOTAL_SIZE_BYTES = 600 * 1024 * 1024; // 600 MB

@Component({
  selector: 'app-jpg-to-pdf',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DropzoneComponent,
    ProcessingStateComponent,
    ResultViewComponent,
    ExploreMoreToolsComponent
  ],
  templateUrl: './jpg-to-pdf.component.html',
  styleUrl: './jpg-to-pdf.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JpgToPdfComponent implements OnInit, OnDestroy {
  private toolRegistry = inject(ToolRegistryService);
  private seo = inject(SeoService);
  private layoutService = inject(LayoutService);
  private imageProbeService = inject(ImageProbeService);
  private pageLayoutService = inject(PageLayoutService);
  private jpgToPdfService = inject(JpgToPdfService);

  private abortController: AbortController | null = null;
  private thumbnailUrls = new Set<string>();
  private resultObjectUrl: string | null = null;

  // Workspace lifecycle
  readonly currentState = signal<WorkspaceState>('upload');
  readonly selectedFiles = signal<JpgToPdfImageItem[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly warnings = signal<string[]>([]);
  readonly infoNotice = signal<string | null>(null);
  readonly showClearConfirm = signal<boolean>(false);
  readonly isWorkspaceDragOver = signal<boolean>(false);

  // Processing state
  readonly isProcessing = signal<boolean>(false);
  readonly processingProgress = signal<number>(0);
  readonly processingMessage = signal<string>('');
  readonly buildResult = signal<JpgToPdfBuildResult | null>(null);
  readonly resultViewData = signal<MergeResult | null>(null);

  // Mobile sidebar controls
  readonly isSidePanelOpen = signal<boolean>(false);
  readonly showAdvanced = signal<boolean>(false);

  // Conversion options
  readonly options = signal<JpgToPdfOptions>({
    orientation: 'auto',
    pageSize: 'same-as-image',
    customPageWidth: 210,
    customPageHeight: 297,
    customPageUnit: 'mm',
    margin: 'none',
    customMarginValue: 10,
    customMarginUnit: 'mm',
    fit: 'fit',
    alignment: 'center',
    quality: 'original',
    backgroundColor: '#ffffff',
    mergeAll: true,
    removeExif: true,
    addPageNumbers: false,
    fixExifRotation: true,
    pdfTitle: '',
    pdfAuthor: '',
    dpiFallback: 96
  });

  // Drag-and-drop state
  draggedIdx: number | null = null;

  // Computed values
  readonly totalFilesCount = computed(() => this.selectedFiles().length);

  readonly totalSizeBytes = computed(() => {
    return this.selectedFiles().reduce((acc, f) => acc + f.sizeBytes, 0);
  });

  readonly formattedTotalSize = computed(() => this.formatBytes(this.totalSizeBytes()));

  readonly estimatedSizeText = computed(() => {
    const files = this.selectedFiles();
    if (files.length === 0) return '≈ 0 KB';
    const bytes = this.pageLayoutService.estimateTotalSize(files, this.options());
    return this.pageLayoutService.formatEstimatedSize(bytes);
  });

  readonly validationErrors = computed<OptionsValidationErrors>(() => {
    if (typeof this.pageLayoutService.validateOptions === 'function') {
      return this.pageLayoutService.validateOptions(this.options());
    }
    return { hasErrors: false };
  });

  @HostListener('window:paste', ['$event'])
  onWindowPaste(event: ClipboardEvent): void {
    const state = this.currentState();
    if (state !== 'upload' && state !== 'organize') return;

    const clipboardData = event.clipboardData;
    if (!clipboardData) return;

    const extractedFiles: File[] = [];
    const seen = new Set<File>();

    if (clipboardData.items) {
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i];
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file && !seen.has(file)) {
            seen.add(file);
            extractedFiles.push(this.normalizePastedFileName(file, extractedFiles.length + 1));
          }
        }
      }
    }

    if (extractedFiles.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
      for (let i = 0; i < clipboardData.files.length; i++) {
        const file = clipboardData.files[i];
        if (file) {
          extractedFiles.push(this.normalizePastedFileName(file, extractedFiles.length + 1));
        }
      }
    }

    if (extractedFiles.length === 0) return;

    const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const isTypingInInput =
      activeEl &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable) &&
      clipboardData.types?.includes('text/plain');
    if (isTypingInInput) return;

    event.preventDefault();
    void this.onFilesAdded(extractedFiles);
  }

  @HostListener('window:keydown.escape')
  onEscapePressed(): void {
    if (this.showClearConfirm()) {
      this.cancelClearAll();
      return;
    }
    if (this.isSidePanelOpen()) {
      this.closeSidePanel();
    }
  }

  ngOnInit(): void {
    const tool = this.toolRegistry.getToolById('jpg-to-pdf');
    if (tool) {
      this.seo.setSeoData(tool.seo);
    }
  }

  ngOnDestroy(): void {
    this.cancelProcessing();
    this.cleanupThumbnails();
    this.revokeResultUrl();
    this.layoutService.showFooter();
  }

  // File Upload and Validation
  async onFilesAdded(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    this.errorMessage.set(null);

    const currentList = this.selectedFiles();
    if (currentList.length + files.length > MAX_IMAGES_COUNT) {
      this.errorMessage.set(`Maximum ${MAX_IMAGES_COUNT} images can be added at once.`);
      return;
    }

    const currentTotalSize = this.totalSizeBytes();
    const newFilesTotal = files.reduce((acc, f) => acc + f.size, 0);
    if (currentTotalSize + newFilesTotal > MAX_TOTAL_SIZE_BYTES) {
      this.errorMessage.set(`Total file size cannot exceed 600 MB.`);
      return;
    }

    const processedItems: JpgToPdfImageItem[] = [];
    const localWarnings: string[] = [];
    const seenKeys = new Set<string>(currentList.map((existing) => `${existing.name}::${existing.sizeBytes}`));

    for (const rawFile of files) {
      const file =
        !rawFile.name || rawFile.name.trim().length === 0
          ? this.normalizePastedFileName(rawFile, processedItems.length + 1)
          : rawFile;
      const dedupeKey = `${file.name}::${file.size}`;
      if (seenKeys.has(dedupeKey)) {
        localWarnings.push(`"${file.name}" was already added and was skipped.`);
        continue;
      }

      const probe = await this.imageProbeService.probeImage(file);
      if (!probe.isValid) {
        localWarnings.push(`"${file.name}": ${probe.error}`);
        continue;
      }

      seenKeys.add(dedupeKey);
      const objectUrl = URL.createObjectURL(file);
      this.thumbnailUrls.add(objectUrl);

      processedItems.push({
        id: `img-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        file,
        name: file.name,
        sizeBytes: file.size,
        thumbnailUrl: objectUrl,
        probe,
        manualRotationDeg: 0
      });
    }

    if (localWarnings.length > 0) {
      this.warnings.set(localWarnings);
    } else if (processedItems.length > 0) {
      this.warnings.set([]);
    }

    if (processedItems.length > 0) {
      this.selectedFiles.set([...currentList, ...processedItems]);
      this.currentState.set('organize');
      this.layoutService.hideFooter();
    } else if (localWarnings.length > 0) {
      this.errorMessage.set(localWarnings[0]);
    }
  }

  private normalizePastedFileName(file: File, fallbackIndex: number): File {
    const hasName = file.name && file.name.trim().length > 0 && file.name !== 'image.png';
    if (hasName) return file;

    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'image/bmp': 'bmp'
    };
    const ext = extMap[file.type] || 'png';
    const baseName = file.name && file.name.trim().length > 0 && file.name !== 'image.png'
      ? file.name
      : `pasted-image-${Date.now()}-${fallbackIndex}.${ext}`;
    return new File([file], baseName, { type: file.type, lastModified: file.lastModified });
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files);
      this.onFilesAdded(files);
      input.value = '';
    }
  }

  // Workspace OS file drag-and-drop (distinct from internal card drag reordering)
  onWorkspaceDragOver(event: DragEvent): void {
    if (this.draggedIdx !== null) return;
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    this.isWorkspaceDragOver.set(true);
  }

  onWorkspaceDragLeave(event: DragEvent): void {
    if (!this.isWorkspaceDragOver()) return;
    const currentTarget = event.currentTarget as HTMLElement | null;
    const related = event.relatedTarget as Node | null;
    if (currentTarget && related && currentTarget.contains(related)) {
      return;
    }
    this.isWorkspaceDragOver.set(false);
  }

  onWorkspaceDrop(event: DragEvent): void {
    if (this.draggedIdx !== null) return;
    if (!event.dataTransfer?.files || event.dataTransfer.files.length === 0) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    this.isWorkspaceDragOver.set(false);
    void this.onFilesAdded(Array.from(event.dataTransfer.files));
  }

  // Card Actions & Reordering
  onDragStart(index: number): void {
    this.draggedIdx = index;
  }

  onDragEnd(): void {
    this.draggedIdx = null;
  }

  onDragOverCard(event: DragEvent, index: number): void {
    if (this.draggedIdx === null) return;
    event.preventDefault?.();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }

  onDropCard(event: DragEvent, targetIndex: number): void {
    if (this.draggedIdx === null) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    if (this.draggedIdx === targetIndex) {
      this.draggedIdx = null;
      return;
    }

    const list = [...this.selectedFiles()];
    const item = list.splice(this.draggedIdx, 1)[0];
    list.splice(targetIndex, 0, item);
    this.selectedFiles.set(list);
    this.draggedIdx = null;
  }

  onMoveLeft(index: number): void {
    if (index <= 0) return;
    const list = [...this.selectedFiles()];
    const temp = list[index];
    list[index] = list[index - 1];
    list[index - 1] = temp;
    this.selectedFiles.set(list);
  }

  onMoveRight(index: number): void {
    const list = [...this.selectedFiles()];
    if (index >= list.length - 1) return;
    const temp = list[index];
    list[index] = list[index + 1];
    list[index + 1] = temp;
    this.selectedFiles.set(list);
  }

  onCardKeyDown(event: KeyboardEvent, index: number): void {
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowUp')) {
      event.preventDefault();
      this.onMoveLeft(index);
    } else if (event.altKey && (event.key === 'ArrowRight' || event.key === 'ArrowDown')) {
      event.preventDefault();
      this.onMoveRight(index);
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && event.target === event.currentTarget) {
      event.preventDefault();
      this.onRemoveCard(index);
    }
  }

  onRotateCard(index: number, deltaDeg: number): void {
    const list = [...this.selectedFiles()];
    const item = list[index];
    const newDeg = ((item.manualRotationDeg + deltaDeg) % 360 + 360) % 360;
    list[index] = { ...item, manualRotationDeg: newDeg };
    this.selectedFiles.set(list);
  }

  onRemoveCard(index: number): void {
    const list = [...this.selectedFiles()];
    const removed = list.splice(index, 1)[0];
    if (removed?.thumbnailUrl) {
      URL.revokeObjectURL(removed.thumbnailUrl);
      this.thumbnailUrls.delete(removed.thumbnailUrl);
    }
    this.selectedFiles.set(list);

    if (list.length === 0) {
      this.resetWorkspace();
    }
  }

  // Toolbar Actions
  sortByName(direction: 'asc' | 'desc'): void {
    const list = [...this.selectedFiles()];
    list.sort((a, b) => {
      const cmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) {
        return direction === 'asc' ? cmp : -cmp;
      }
      return a.id.localeCompare(b.id);
    });
    this.selectedFiles.set(list);
  }

  reverseOrder(): void {
    const list = [...this.selectedFiles()].reverse();
    this.selectedFiles.set(list);
  }

  rotateAll(deltaDeg: number = 90): void {
    const list = this.selectedFiles().map((item) => ({
      ...item,
      manualRotationDeg: ((item.manualRotationDeg + deltaDeg) % 360 + 360) % 360
    }));
    this.selectedFiles.set(list);
  }

  requestClearAll(): void {
    if (this.selectedFiles().length === 0) return;
    this.showClearConfirm.set(true);
  }

  cancelClearAll(): void {
    this.showClearConfirm.set(false);
  }

  confirmClearAll(): void {
    this.showClearConfirm.set(false);
    this.resetWorkspace();
  }

  clearAll(): void {
    this.requestClearAll();
  }

  // Sidebar Option Updates
  setOrientation(orientation: PageOrientationOption): void {
    // Switching directly to Portrait/Landscape from "Same as image" upgrades page size to A4
    if (this.options().pageSize === 'same-as-image' && orientation !== 'auto') {
      this.updateOptions({ pageSize: 'a4', orientation });
      this.infoNotice.set('Switched page size to A4 so Portrait/Landscape orientation applies.');
      return;
    }
    this.updateOptions({ orientation });
  }

  setPageSize(pageSize: PageSizeOption): void {
    this.infoNotice.set(null);
    if (pageSize === 'same-as-image') {
      this.updateOptions({ pageSize, orientation: 'auto' });
      return;
    }
    this.updateOptions({ pageSize });
  }

  setMargin(margin: MarginOption): void {
    this.updateOptions({ margin });
  }

  setFit(fit: ImageFitOption): void {
    this.updateOptions({ fit });
  }

  setAlignment(alignment: ImageAlignmentOption): void {
    this.updateOptions({ alignment });
  }

  setQuality(quality: ImageQualityOption): void {
    this.updateOptions({ quality });
  }

  updateBackgroundColor(value: string): void {
    this.updateOptions({ backgroundColor: value });
  }

  normalizeBackgroundColorOnBlur(): void {
    const current = this.options().backgroundColor;
    if (typeof this.pageLayoutService.normalizeHexColor === 'function') {
      const normalized = this.pageLayoutService.normalizeHexColor(current, '#ffffff');
      if (normalized !== current) {
        this.updateOptions({ backgroundColor: normalized });
      }
    }
  }

  updateOptions(partial: Partial<JpgToPdfOptions>): void {
    this.options.set({ ...this.options(), ...partial });
  }

  // Mini Preview Style for Card
  getCardPreviewStyle(item: JpgToPdfImageItem): MiniPreviewStyle {
    const layout = this.pageLayoutService.computeLayout(item, this.options());
    return this.pageLayoutService.computeMiniPreviewStyle(layout, this.options());
  }

  // Execution
  async executeConvert(): Promise<void> {
    const items = this.selectedFiles();
    if (items.length === 0 || this.isProcessing()) return;

    const validation = this.validationErrors();
    if (validation.hasErrors) {
      const firstErr =
        validation.customPageWidthError ||
        validation.customPageHeightError ||
        validation.customMarginError ||
        validation.backgroundColorError ||
        'Please fix the highlighted option values before converting.';
      this.errorMessage.set(firstErr);
      this.isSidePanelOpen.set(true);
      return;
    }

    this.errorMessage.set(null);
    this.isSidePanelOpen.set(false);
    this.isProcessing.set(true);
    this.currentState.set('processing');
    this.processingProgress.set(0);
    this.processingMessage.set('Preparing images for conversion...');

    this.abortController = new AbortController();

    try {
      const result = await this.jpgToPdfService.buildPdf(
        items,
        this.options(),
        (progress) => {
          this.processingProgress.set(progress.percent);
          this.processingMessage.set(progress.message);
        },
        this.abortController.signal
      );

      this.revokeResultUrl();
      const url = URL.createObjectURL(result.blob);
      this.resultObjectUrl = url;

      this.buildResult.set(result);
      this.resultViewData.set({
        blob: result.blob,
        url,
        filename: result.downloadFilename,
        pageCount: result.pageCount,
        sizeBytes: result.outputSizeBytes,
        formattedSize: this.formatBytes(result.outputSizeBytes),
        previewUrl: result.isZip ? undefined : url
      });
      this.currentState.set('completed');
      this.layoutService.showFooter();
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        this.currentState.set('organize');
        this.errorMessage.set('Conversion cancelled by user.');
      } else {
        this.currentState.set('organize');
        this.errorMessage.set(err?.message || 'An error occurred during PDF conversion.');
      }
    } finally {
      this.isProcessing.set(false);
      this.abortController = null;
    }
  }

  cancelProcessing(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.isProcessing.set(false);
  }

  downloadResult(): void {
    const res = this.buildResult();
    if (!res) return;

    const url = URL.createObjectURL(res.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.downloadFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  resetWorkspace(): void {
    this.cancelProcessing();
    this.cleanupThumbnails();
    this.revokeResultUrl();
    this.selectedFiles.set([]);
    this.errorMessage.set(null);
    this.warnings.set([]);
    this.infoNotice.set(null);
    this.showClearConfirm.set(false);
    this.isWorkspaceDragOver.set(false);
    this.buildResult.set(null);
    this.resultViewData.set(null);
    this.currentState.set('upload');
    this.isSidePanelOpen.set(false);
    this.layoutService.showFooter();
  }

  private revokeResultUrl(): void {
    if (this.resultObjectUrl) {
      URL.revokeObjectURL(this.resultObjectUrl);
      this.resultObjectUrl = null;
    }
  }

  toggleSidePanel(): void {
    this.isSidePanelOpen.set(!this.isSidePanelOpen());
  }

  closeSidePanel(): void {
    this.isSidePanelOpen.set(false);
  }

  openGoogleDrive(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.infoNotice.set('Direct Drive picker is not connected for offline mode — opened Google Drive in a new tab so you can download images and drop them here.');
    if (typeof window !== 'undefined') {
      window.open('https://drive.google.com/', '_blank', 'noopener,noreferrer');
    }
  }

  openDropbox(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.infoNotice.set('Direct Dropbox picker is not connected for offline mode — opened Dropbox in a new tab so you can download images and drop them here.');
    if (typeof window !== 'undefined') {
      window.open('https://www.dropbox.com/home', '_blank', 'noopener,noreferrer');
    }
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private cleanupThumbnails(): void {
    for (const url of this.thumbnailUrls) {
      URL.revokeObjectURL(url);
    }
    this.thumbnailUrls.clear();
  }
}

