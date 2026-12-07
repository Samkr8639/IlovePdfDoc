import {
  Component,
  ElementRef,
  ChangeDetectorRef,
  HostListener,
  inject,
  OnInit,
  OnDestroy,
  signal,
  computed,
  viewChild,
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
import {
  UploadRejectionEvent,
  getToolUploadLimits
} from '../../core/utils/upload-limits';
import { WorkspaceStateMachine } from '../../core/utils/workspace-state-machine';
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

const JPG_TO_PDF_LIMITS = getToolUploadLimits('jpg-to-pdf');
const MAX_IMAGES_COUNT = JPG_TO_PDF_LIMITS.maxFiles;
const MAX_TOTAL_SIZE_BYTES = JPG_TO_PDF_LIMITS.maxTotalSizeBytes;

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

  private readonly workspace = new WorkspaceStateMachine(this.layoutService);

  private thumbnailUrls = new Set<string>();
  private resultObjectUrl: string | null = null;
  private lastFocusedBeforeModal: HTMLElement | null = null;
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly dropzoneRef = viewChild(DropzoneComponent);
  private readonly confirmCancelBtn = viewChild<ElementRef<HTMLButtonElement>>('confirmCancelBtn');
  private readonly confirmDialogRef = viewChild<ElementRef<HTMLElement>>('confirmDialog');

  // Workspace lifecycle
  readonly currentState = this.workspace.currentState;
  readonly selectedFiles = signal<JpgToPdfImageItem[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly warnings = signal<string[]>([]);
  readonly infoNotice = signal<string | null>(null);
  readonly orientationNotice = signal<string | null>(null);
  readonly showClearConfirm = signal<boolean>(false);
  readonly isWorkspaceDragOver = signal<boolean>(false);

  // Processing state
  readonly isProcessing = this.workspace.isProcessing;
  readonly processingProgress = signal<number>(0);
  readonly processingMessage = signal<string>('');
  readonly buildResult = signal<JpgToPdfBuildResult | null>(null);
  readonly resultViewData = signal<MergeResult | null>(null);

  // Mobile sidebar controls
  readonly isSidePanelOpen = this.workspace.isSidePanelOpen;
  readonly showAdvanced = signal<boolean>(false);
  readonly uploadLimits = JPG_TO_PDF_LIMITS;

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

  readonly isSameAsImageSize = computed(() => this.options().pageSize === 'same-as-image');

  readonly customPageMinValue = computed(() => {
    const unit = this.options().customPageUnit;
    return unit === 'in' ? 0.2 : unit === 'mm' ? 4 : 10;
  });

  readonly effectiveCustomDimNote = computed<string | null>(() => {
    const opts = this.options();
    if (opts.pageSize !== 'custom') return null;
    const w = Number(opts.customPageWidth);
    const h = Number(opts.customPageHeight);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0 || w === h) return null;
    if (opts.orientation === 'portrait' && w > h) {
      return `Portrait orientation outputs ${h} × ${w} ${opts.customPageUnit}.`;
    }
    if (opts.orientation === 'landscape' && w < h) {
      return `Landscape orientation outputs ${h} × ${w} ${opts.customPageUnit}.`;
    }
    if (opts.orientation === 'auto') {
      return 'Auto orientation matches each image’s landscape/portrait direction.';
    }
    return null;
  });

  @HostListener('window:paste', ['$event'])
  onWindowPaste(event: ClipboardEvent): void {
    const state = this.currentState();
    if (this.isProcessing() || (state !== 'upload' && state !== 'organize')) return;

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
    this.workspace.destroy(() => {
      this.cleanupThumbnails();
      this.revokeResultUrl();
      this.lastFocusedBeforeModal = null;
    });
  }

  // File Upload and Validation
  async onFilesAdded(files: File[]): Promise<void> {
    if (!files || files.length === 0 || this.isProcessing()) return;
    const gen = this.workspace.generation;
    this.errorMessage.set(null);
    this.infoNotice.set(null);

    const currentList = this.selectedFiles();
    const currentTotalSize = this.totalSizeBytes();
    const remainingSlots = MAX_IMAGES_COUNT - currentList.length;
    let remainingBytes = MAX_TOTAL_SIZE_BYTES - currentTotalSize;

    const processedItems: JpgToPdfImageItem[] = [];
    const localWarnings: string[] = [];
    const seenKeys = new Set<string>(
      currentList.map((existing) => `${existing.name}::${existing.sizeBytes}::${existing.file.lastModified}`)
    );

    const normalizedInputs = files.map((rawFile, idx) =>
      !rawFile.name || rawFile.name.trim().length === 0
        ? this.normalizePastedFileName(rawFile, idx + 1)
        : rawFile
    );

    // Filter out duplicates upfront while preserving input order before parallel probing
    const uniqueCandidates: Array<{ file: File; dedupeKey: string }> = [];
    for (const file of normalizedInputs) {
      const dedupeKey = `${file.name}::${file.size}::${file.lastModified}`;
      if (seenKeys.has(dedupeKey)) {
        localWarnings.push(`"${file.name}" was already added and was skipped.`);
        continue;
      }
      seenKeys.add(dedupeKey);
      uniqueCandidates.push({ file, dedupeKey });
    }

    if (uniqueCandidates.length > 0 && remainingSlots <= 0) {
      this.errorMessage.set(`Maximum ${MAX_IMAGES_COUNT} images can be added at once.`);
      return;
    }

    if (uniqueCandidates.length > 0 && remainingBytes <= 0) {
      this.errorMessage.set('Total file size cannot exceed 600 MB.');
      return;
    }

    let hitCountLimit = false;
    let hitSizeLimit = false;
    let probedCount = 0;

    // Probe unique candidates concurrently in bounded chunks and apply count/size limits only to valid images
    const PROBE_CONCURRENCY = 6;
    for (let i = 0; i < uniqueCandidates.length && processedItems.length < remainingSlots; i += PROBE_CONCURRENCY) {
      if (!this.workspace.isGeneration(gen)) {
        for (const item of processedItems) {
          URL.revokeObjectURL(item.thumbnailUrl);
          this.thumbnailUrls.delete(item.thumbnailUrl);
        }
        return;
      }
      const chunk = uniqueCandidates.slice(i, i + PROBE_CONCURRENCY);
      probedCount += chunk.length;
      const probes = await Promise.all(
        chunk.map(({ file }) => this.imageProbeService.probeImage(file))
      );

      if (!this.workspace.isGeneration(gen)) {
        for (const item of processedItems) {
          URL.revokeObjectURL(item.thumbnailUrl);
          this.thumbnailUrls.delete(item.thumbnailUrl);
        }
        return;
      }

      for (let j = 0; j < chunk.length; j++) {
        const file = chunk[j].file;
        const probe = probes[j];
        if (!probe.isValid) {
          localWarnings.push(`"${file.name}": ${probe.error}`);
          continue;
        }

        if (processedItems.length >= remainingSlots) {
          hitCountLimit = true;
          localWarnings.push(`"${file.name}": Skipped (maximum ${MAX_IMAGES_COUNT} images reached).`);
          continue;
        }

        if (file.size > remainingBytes) {
          hitSizeLimit = true;
          localWarnings.push(`"${file.name}": Skipped (would exceed the 600 MB total size limit).`);
          continue;
        }

        remainingBytes -= file.size;

        if (probe.isAnimated) {
          localWarnings.push(`"${file.name}": Animated image detected — only the first frame will appear in the PDF.`);
        }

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
    }

    if (!this.workspace.isGeneration(gen)) {
      for (const item of processedItems) {
        URL.revokeObjectURL(item.thumbnailUrl);
        this.thumbnailUrls.delete(item.thumbnailUrl);
      }
      return;
    }

    if (processedItems.length >= remainingSlots && probedCount < uniqueCandidates.length) {
      hitCountLimit = true;
      localWarnings.push(`Reached maximum ${MAX_IMAGES_COUNT} images; extra files were skipped.`);
    }

    if (localWarnings.length > 0) {
      this.warnings.set(localWarnings);
    } else if (processedItems.length > 0) {
      this.warnings.set([]);
    }

    if (processedItems.length > 0) {
      this.selectedFiles.set([...this.selectedFiles(), ...processedItems]);
      this.workspace.enterOrganize();
    } else if (hitCountLimit) {
      this.dropzoneRef()?.resetState();
      this.errorMessage.set(`Maximum ${MAX_IMAGES_COUNT} images can be added at once.`);
      if (this.currentState() === 'upload') this.warnings.set([]);
    } else if (hitSizeLimit) {
      this.dropzoneRef()?.resetState();
      this.errorMessage.set('Total file size cannot exceed 600 MB.');
      if (this.currentState() === 'upload') this.warnings.set([]);
    } else if (localWarnings.length > 0) {
      if (this.currentState() === 'upload') {
        this.dropzoneRef()?.resetState();
        this.errorMessage.set(localWarnings[0]);
        this.warnings.set([]);
      }
    }
  }

  onUploadRejected(event: UploadRejectionEvent): void {
    this.errorMessage.set(event.message);
  }

  onDropzoneRejected(rejectedFiles: File[]): void {
    if (!rejectedFiles || rejectedFiles.length === 0) return;
    const names = rejectedFiles.slice(0, 2).map((f) => `"${f.name}"`).join(', ');
    const extra = rejectedFiles.length > 2 ? ` (+${rejectedFiles.length - 2} more)` : '';
    this.errorMessage.set(
      `Unsupported image file ${names}${extra}. Please choose JPG, PNG, WebP, GIF, or BMP images.`
    );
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
    if (this.draggedIdx !== null || this.currentState() !== 'organize' || this.isProcessing()) return;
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

  onMoveLeft(index: number, focusOrigin: 'button' | 'card' = 'button'): void {
    if (index <= 0) return;
    const list = [...this.selectedFiles()];
    const moved = list[index];
    list[index] = list[index - 1];
    list[index - 1] = moved;
    this.selectedFiles.set(list);
    this.restoreMovedFocus(moved.id, index - 1, list.length, focusOrigin === 'card' ? 'card' : 'left');
  }

  onMoveRight(index: number, focusOrigin: 'button' | 'card' = 'button'): void {
    const list = [...this.selectedFiles()];
    if (index >= list.length - 1) return;
    const moved = list[index];
    list[index] = list[index + 1];
    list[index + 1] = moved;
    this.selectedFiles.set(list);
    this.restoreMovedFocus(moved.id, index + 1, list.length, focusOrigin === 'card' ? 'card' : 'right');
  }

  onCardKeyDown(event: KeyboardEvent, index: number): void {
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowUp')) {
      event.preventDefault();
      this.onMoveLeft(index, 'card');
    } else if (event.altKey && (event.key === 'ArrowRight' || event.key === 'ArrowDown')) {
      event.preventDefault();
      this.onMoveRight(index, 'card');
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && event.target === event.currentTarget) {
      event.preventDefault();
      this.onRemoveCard(index, true);
    }
  }

  onRotateCard(index: number, deltaDeg: number): void {
    const list = [...this.selectedFiles()];
    const item = list[index];
    const newDeg = ((item.manualRotationDeg + deltaDeg) % 360 + 360) % 360;
    list[index] = { ...item, manualRotationDeg: newDeg };
    this.selectedFiles.set(list);
  }

  onRemoveCard(index: number, restoreCardFocus = false): void {
    this.infoNotice.set(null);
    const list = [...this.selectedFiles()];
    const removed = list.splice(index, 1)[0];
    if (removed?.thumbnailUrl) {
      URL.revokeObjectURL(removed.thumbnailUrl);
      this.thumbnailUrls.delete(removed.thumbnailUrl);
    }
    this.selectedFiles.set(list);

    if (list.length === 0) {
      this.resetWorkspace();
      return;
    }

    if (restoreCardFocus) {
      const nextTarget = list[Math.min(index, list.length - 1)];
      if (nextTarget) {
        this.cdr.detectChanges();
        const cardEl = this.hostRef.nativeElement.querySelector<HTMLElement>(
          `.image-document-card[data-item-id="${nextTarget.id}"]`
        );
        cardEl?.focus();
      }
    }
  }

  private restoreMovedFocus(
    itemId: string,
    newIndex: number,
    totalCount: number,
    source: 'card' | 'left' | 'right'
  ): void {
    this.cdr.detectChanges();
    const cardEl = this.hostRef.nativeElement.querySelector<HTMLElement>(
      `.image-document-card[data-item-id="${itemId}"]`
    );
    if (!cardEl) return;

    if (source === 'card' || totalCount < 2) {
      cardEl.focus();
      return;
    }

    // Avoid losing focus to <body> when a boundary arrow becomes [disabled] after the move
    const targetDir =
      source === 'left' && newIndex === 0
        ? 'right'
        : source === 'right' && newIndex === totalCount - 1
          ? 'left'
          : source;
    const btn = cardEl.querySelector<HTMLButtonElement>(`.pill-arrow-btn[data-dir="${targetDir}"]`);
    btn?.focus();
  }

  // Toolbar Actions
  sortByName(direction: 'asc' | 'desc'): void {
    if (this.selectedFiles().length < 2) return;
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
    if (this.selectedFiles().length < 2) return;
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
    this.infoNotice.set(null);
    this.lastFocusedBeforeModal =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    this.showClearConfirm.set(true);
    this.cdr.detectChanges();
    this.confirmCancelBtn()?.nativeElement.focus();
  }

  cancelClearAll(): void {
    this.showClearConfirm.set(false);
    this.cdr.detectChanges();
    this.lastFocusedBeforeModal?.focus?.();
    this.lastFocusedBeforeModal = null;
  }

  confirmClearAll(): void {
    this.showClearConfirm.set(false);
    this.lastFocusedBeforeModal = null;
    this.resetWorkspace();
  }

  onConfirmModalKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = this.confirmDialogRef()?.nativeElement;
    if (!dialog) return;

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = typeof document !== 'undefined' ? document.activeElement : null;

    if (event.shiftKey && (active === first || !dialog.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  clearAll(): void {
    this.requestClearAll();
  }

  // Sidebar Option Updates
  setOrientation(orientation: PageOrientationOption): void {
    this.infoNotice.set(null);
    // Switching directly to Portrait/Landscape from "Same as image" upgrades page size to A4
    if (this.options().pageSize === 'same-as-image' && orientation !== 'auto') {
      this.updateOptions({ pageSize: 'a4', orientation });
      this.orientationNotice.set('Switched Page size to A4 so Portrait/Landscape orientation applies.');
      return;
    }
    this.orientationNotice.set(null);
    this.updateOptions({ orientation });
  }

  setPageSize(pageSize: PageSizeOption): void {
    this.infoNotice.set(null);
    this.orientationNotice.set(null);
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

  isDarkPreviewBackground(bgHex: string | null | undefined): boolean {
    const normalized = this.pageLayoutService.normalizeHexColor(bgHex, '#ffffff');
    const clean = normalized.replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance < 0.72;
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

    const run = this.workspace.beginRun();
    if (!run) return;

    this.errorMessage.set(null);
    this.infoNotice.set(null);
    this.processingProgress.set(0);
    this.processingMessage.set('Preparing images for conversion...');

    try {
      const result = await this.jpgToPdfService.buildPdf(
        items,
        this.options(),
        (progress) => {
          if (this.workspace.isCurrentRun(run.runId)) {
            this.processingProgress.set(progress.percent);
            this.processingMessage.set(progress.message);
          }
        },
        run.signal
      );

      if (!this.workspace.isCurrentRun(run.runId)) {
        return;
      }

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
      this.workspace.completeRun(run.runId);
    } catch (err: any) {
      if (!this.workspace.failRun(run.runId, 'organize')) return;
      if (err?.name === 'AbortError') {
        this.infoNotice.set('Conversion cancelled.');
      } else {
        this.errorMessage.set(err?.message || 'An error occurred during PDF conversion.');
      }
    }
  }

  cancelProcessing(): void {
    this.workspace.cancelRun('organize');
    this.infoNotice.set('Conversion cancelled.');
  }

  resetWorkspace(): void {
    this.workspace.reset(() => {
      this.cleanupThumbnails();
      this.revokeResultUrl();
      this.selectedFiles.set([]);
      this.errorMessage.set(null);
      this.warnings.set([]);
      this.infoNotice.set(null);
      this.orientationNotice.set(null);
      this.showClearConfirm.set(false);
      this.isWorkspaceDragOver.set(false);
      this.lastFocusedBeforeModal = null;
      this.buildResult.set(null);
      this.resultViewData.set(null);
      this.processingProgress.set(0);
    });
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
    this.infoNotice.set('Google Drive import is coming soon. Please add images from your device or paste from clipboard.');
  }

  openDropbox(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.infoNotice.set('Dropbox import is coming soon. Please add images from your device or paste from clipboard.');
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

