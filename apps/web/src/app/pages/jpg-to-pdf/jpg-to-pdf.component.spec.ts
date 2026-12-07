import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { JpgToPdfComponent } from './jpg-to-pdf.component';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { SeoService } from '../../core/services/seo.service';
import { LayoutService } from '../../core/services/layout.service';
import { ImageProbeService } from '../../core/services/jpg-to-pdf/image-probe.service';
import { PageLayoutService } from '../../core/services/jpg-to-pdf/page-layout.service';
import { JpgToPdfService } from '../../core/services/jpg-to-pdf/jpg-to-pdf.service';
import { JpgToPdfBuildResult, ImageProbeResult } from '../../core/services/jpg-to-pdf/jpg-to-pdf.models';

describe('JpgToPdfComponent Unit Tests', () => {
  let component: JpgToPdfComponent;
  let fixture: ComponentFixture<JpgToPdfComponent>;
  let imageProbeServiceMock: any;
  let pageLayoutServiceMock: any;
  let jpgToPdfServiceMock: any;
  let layoutServiceMock: any;

  const validProbeResult: ImageProbeResult = {
    isValid: true,
    format: 'jpeg',
    mimeType: 'image/jpeg',
    widthPx: 800,
    heightPx: 600,
    dpiX: 96,
    dpiY: 96,
    hasDpi: true,
    exifOrientation: 1,
    colorComponents: 3,
    megapixels: 0.48
  };

  beforeEach(async () => {
    // Preserve URL constructor and only stub createObjectURL / revokeObjectURL
    if (typeof URL.createObjectURL !== 'function') {
      (URL as any).createObjectURL = vi.fn().mockReturnValue('blob:mock-thumbnail-url');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-thumbnail-url');
    }

    if (typeof URL.revokeObjectURL !== 'function') {
      (URL as any).revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }

    imageProbeServiceMock = {
      probeImage: vi.fn().mockResolvedValue(validProbeResult)
    };

    pageLayoutServiceMock = {
      computeLayout: vi.fn().mockReturnValue({
        pageWidthPt: 595.28,
        pageHeightPt: 841.89,
        isLandscape: false,
        marginLeftPt: 0,
        marginRightPt: 0,
        marginTopPt: 0,
        marginBottomPt: 0,
        contentBoxWidthPt: 595.28,
        contentBoxHeightPt: 841.89,
        drawXPt: 0,
        drawYPt: 0,
        drawWidthPt: 595.28,
        drawHeightPt: 446.46,
        isClipped: false,
        effectiveRotationDeg: 0,
        needsHorizontalFlip: false,
        clampedDueToPdfLimit: false
      }),
      computeMiniPreviewStyle: vi.fn().mockReturnValue({
        pageContainer: {
          width: '96px',
          height: '136px',
          aspectRatio: '1 / 1.414',
          backgroundColor: '#ffffff'
        },
        marginBox: {
          top: '0%',
          right: '0%',
          bottom: '0%',
          left: '0%'
        },
        imageWrapper: {
          position: 'absolute',
          left: '0%',
          top: '0%',
          width: '100%',
          height: '100%',
          overflow: 'hidden'
        },
        imageElement: {
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          objectPosition: 'center',
          transform: 'none'
        }
      }),
      estimateTotalSize: vi.fn().mockReturnValue(125000),
      formatEstimatedSize: vi.fn().mockReturnValue('≈ 122 KB'),
      validateOptions: vi.fn().mockReturnValue({ hasErrors: false }),
      normalizeHexColor: vi.fn((c: string) => c || '#ffffff')
    };

    jpgToPdfServiceMock = {
      buildPdf: vi.fn()
    };

    layoutServiceMock = {
      hideFooter: vi.fn(),
      showFooter: vi.fn()
    };

    await TestBed.configureTestingModule({
      imports: [JpgToPdfComponent],
      providers: [
        provideRouter([]),
        { provide: ImageProbeService, useValue: imageProbeServiceMock },
        { provide: PageLayoutService, useValue: pageLayoutServiceMock },
        { provide: JpgToPdfService, useValue: jpgToPdfServiceMock },
        { provide: LayoutService, useValue: layoutServiceMock },
        ToolRegistryService,
        SeoService
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(JpgToPdfComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function createMockImageFile(
    name: string,
    size = 50000,
    type = 'image/jpeg',
    lastModified = 1700000000000
  ): File {
    const bytes = new Uint8Array(size);
    if (size >= 4) {
      bytes[0] = 0xff;
      bytes[1] = 0xd8;
      bytes[2] = 0xff;
      bytes[3] = 0xe0;
    }
    return new File([bytes], name, { type, lastModified });
  }

  it('should initialize in "upload" state with default options', () => {
    expect(component.currentState()).toBe('upload');
    expect(component.selectedFiles().length).toBe(0);
    expect(component.totalFilesCount()).toBe(0);
    expect(component.options().orientation).toBe('auto');
    expect(component.options().pageSize).toBe('same-as-image');
    expect(component.options().margin).toBe('none');
    expect(component.options().fit).toBe('fit');
    expect(component.options().quality).toBe('original');
    expect(component.options().mergeAll).toBe(true);
    expect(component.options().removeExif).toBe(true);
  });

  it('should transition to "organize" state when valid images are added', async () => {
    const file1 = createMockImageFile('test1.jpg', 10000);
    const file2 = createMockImageFile('test2.jpg', 20000);

    await component.onFilesAdded([file1, file2]);
    fixture.detectChanges();

    expect(component.currentState()).toBe('organize');
    expect(component.selectedFiles().length).toBe(2);
    expect(component.totalFilesCount()).toBe(2);
    expect(component.totalSizeBytes()).toBe(30000);
    expect(layoutServiceMock.hideFooter).toHaveBeenCalled();
  });

  it('should skip duplicate files and log warnings', async () => {
    const file1 = createMockImageFile('test1.jpg', 10000);
    await component.onFilesAdded([file1]);

    // Try adding the same file again
    const fileDuplicate = createMockImageFile('test1.jpg', 10000);
    await component.onFilesAdded([fileDuplicate]);

    expect(component.selectedFiles().length).toBe(1);
    expect(component.warnings().length).toBe(1);
    expect(component.warnings()[0]).toContain('already added and was skipped');
  });

  it('should reject invalid images that fail probe', async () => {
    imageProbeServiceMock.probeImage.mockResolvedValueOnce({
      isValid: false,
      error: 'Unrecognized image format',
      widthPx: 0,
      heightPx: 0,
      dpiX: 0,
      dpiY: 0,
      hasDpi: false,
      exifOrientation: 1,
      megapixels: 0
    });

    const badFile = createMockImageFile('corrupt.jpg', 5000);
    await component.onFilesAdded([badFile]);

    expect(component.selectedFiles().length).toBe(0);
    expect(component.errorMessage()).toContain('Unrecognized image format');
  });

  it('should accept GIF images via probe and reject SVG files cleanly', async () => {
    const gifFile = new File(['GIF89a...'], 'animation.gif', { type: 'image/gif' });
    imageProbeServiceMock.probeImage.mockResolvedValueOnce({
      ...validProbeResult,
      format: 'gif',
      mimeType: 'image/gif',
      isAnimated: true
    });

    await component.onFilesAdded([gifFile]);
    expect(component.selectedFiles().length).toBe(1);
    expect(component.selectedFiles()[0].probe.format).toBe('gif');

    const svgFile = new File(['<svg></svg>'], 'vector.svg', { type: 'image/svg+xml' });
    imageProbeServiceMock.probeImage.mockResolvedValueOnce({
      isValid: false,
      error: 'SVG format is not supported. Please use JPG, PNG, WebP, GIF, or BMP images.',
      widthPx: 0,
      heightPx: 0,
      dpiX: 0,
      dpiY: 0,
      hasDpi: false,
      exifOrientation: 1,
      megapixels: 0
    });

    await component.onFilesAdded([svgFile]);
    expect(component.selectedFiles().length).toBe(1);
    expect(component.warnings()[0]).toContain('SVG format is not supported');
  });

  it('should skip in-batch duplicate files', async () => {
    const file1 = createMockImageFile('dup.jpg', 12000);
    const file2 = createMockImageFile('dup.jpg', 12000);

    await component.onFilesAdded([file1, file2]);
    expect(component.selectedFiles().length).toBe(1);
    expect(component.warnings().length).toBe(1);
    expect(component.warnings()[0]).toContain('already added');
  });

  it('should reorder files with move left and move right', async () => {
    const fileA = createMockImageFile('a.jpg', 1000);
    const fileB = createMockImageFile('b.jpg', 2000);
    const fileC = createMockImageFile('c.jpg', 3000);

    await component.onFilesAdded([fileA, fileB, fileC]);

    // Move middle item (B) to left
    component.onMoveLeft(1);
    expect(component.selectedFiles().map(f => f.name)).toEqual(['b.jpg', 'a.jpg', 'c.jpg']);

    // Moving index 0 to left should be a no-op
    component.onMoveLeft(0);
    expect(component.selectedFiles().map(f => f.name)).toEqual(['b.jpg', 'a.jpg', 'c.jpg']);

    // Move item at 0 to right
    component.onMoveRight(0);
    expect(component.selectedFiles().map(f => f.name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);

    // Moving last item to right should be a no-op
    component.onMoveRight(2);
    expect(component.selectedFiles().map(f => f.name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
  });

  it('should reorder files via drag and drop', async () => {
    const fileA = createMockImageFile('a.jpg', 1000);
    const fileB = createMockImageFile('b.jpg', 2000);
    const fileC = createMockImageFile('c.jpg', 3000);

    await component.onFilesAdded([fileA, fileB, fileC]);

    component.onDragStart(0);
    const mockDropEvent = { preventDefault: vi.fn() } as unknown as DragEvent;
    component.onDropCard(mockDropEvent, 2);

    expect(component.selectedFiles().map(f => f.name)).toEqual(['b.jpg', 'c.jpg', 'a.jpg']);
  });

  it('should rotate individual cards and normalize angles', async () => {
    const file = createMockImageFile('photo.jpg', 5000);
    await component.onFilesAdded([file]);

    expect(component.selectedFiles()[0].manualRotationDeg).toBe(0);

    component.onRotateCard(0, 90);
    expect(component.selectedFiles()[0].manualRotationDeg).toBe(90);

    component.onRotateCard(0, -90);
    expect(component.selectedFiles()[0].manualRotationDeg).toBe(0);

    component.onRotateCard(0, -90);
    expect(component.selectedFiles()[0].manualRotationDeg).toBe(270);
  });

  it('should remove a card and reset workspace when empty', async () => {
    const fileA = createMockImageFile('a.jpg', 1000);
    const fileB = createMockImageFile('b.jpg', 2000);
    await component.onFilesAdded([fileA, fileB]);

    component.onRemoveCard(0);
    expect(component.selectedFiles().length).toBe(1);
    expect(component.selectedFiles()[0].name).toBe('b.jpg');

    component.onRemoveCard(0);
    expect(component.selectedFiles().length).toBe(0);
    expect(component.currentState()).toBe('upload');
    expect(layoutServiceMock.showFooter).toHaveBeenCalled();
  });

  it('should support toolbar actions: sort, reverse, rotateAll, clearAll', async () => {
    const file1 = createMockImageFile('charlie.jpg', 1000);
    const file2 = createMockImageFile('alpha.jpg', 2000);
    const file3 = createMockImageFile('bravo.jpg', 3000);

    await component.onFilesAdded([file1, file2, file3]);

    // Sort A-Z
    component.sortByName('asc');
    expect(component.selectedFiles().map(f => f.name)).toEqual(['alpha.jpg', 'bravo.jpg', 'charlie.jpg']);

    // Sort Z-A
    component.sortByName('desc');
    expect(component.selectedFiles().map(f => f.name)).toEqual(['charlie.jpg', 'bravo.jpg', 'alpha.jpg']);

    // Reverse
    component.reverseOrder();
    expect(component.selectedFiles().map(f => f.name)).toEqual(['alpha.jpg', 'bravo.jpg', 'charlie.jpg']);

    // Rotate all
    component.rotateAll(90);
    expect(component.selectedFiles().every(f => f.manualRotationDeg === 90)).toBe(true);

    // Clear all requires confirmation modal
    component.requestClearAll();
    expect(component.showClearConfirm()).toBe(true);
    expect(component.selectedFiles().length).toBe(3);

    // Cancelling keeps all files intact
    component.cancelClearAll();
    expect(component.showClearConfirm()).toBe(false);
    expect(component.selectedFiles().length).toBe(3);

    // Confirming clears files and returns to upload state
    component.requestClearAll();
    component.confirmClearAll();
    expect(component.showClearConfirm()).toBe(false);
    expect(component.selectedFiles().length).toBe(0);
    expect(component.currentState()).toBe('upload');
  });

  it('should add pasted clipboard images cleanly', async () => {
    const pastedPng = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], '', { type: 'image/png' });
    const pasteEvent = {
      clipboardData: {
        items: [{ kind: 'file', getAsFile: () => pastedPng }],
        files: [pastedPng],
        types: []
      },
      preventDefault: vi.fn()
    } as unknown as ClipboardEvent;

    component.onWindowPaste(pasteEvent);
    await Promise.resolve();
    await Promise.resolve();

    expect(pasteEvent.preventDefault).toHaveBeenCalled();
    expect(component.selectedFiles().length).toBe(1);
    expect(component.selectedFiles()[0].name).toMatch(/^pasted-image-.*\.png$/);
    expect(component.currentState()).toBe('organize');
  });

  it('should add files dropped onto the organize workspace and ignore invalid options on convert', async () => {
    const file = createMockImageFile('initial.jpg', 5000);
    await component.onFilesAdded([file]);

    const droppedFile = createMockImageFile('dropped.jpg', 8000);
    const dropEvent = {
      dataTransfer: {
        files: [droppedFile],
        types: ['Files']
      },
      preventDefault: vi.fn(),
      stopPropagation: vi.fn()
    } as unknown as DragEvent;

    component.onWorkspaceDrop(dropEvent);
    await Promise.resolve();
    await Promise.resolve();

    expect(component.selectedFiles().length).toBe(2);

    pageLayoutServiceMock.validateOptions.mockReturnValueOnce({
      hasErrors: true,
      customPageWidthError: 'Width must be greater than 0.'
    });
    component.updateOptions({ pageSize: 'custom', customPageWidth: -10 });

    await component.executeConvert();
    expect(component.errorMessage()).toBe('Width must be greater than 0.');
    expect(jpgToPdfServiceMock.buildPdf).not.toHaveBeenCalled();
  });

  it('should mark Google Drive and Dropbox dock buttons as Coming soon without opening external popups', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const evt = { stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event;

    component.openGoogleDrive(evt);
    expect(openSpy).not.toHaveBeenCalled();
    expect(component.infoNotice()?.toLowerCase()).toContain('coming soon');

    component.openDropbox(evt);
    expect(openSpy).not.toHaveBeenCalled();
    expect(component.infoNotice()?.toLowerCase()).toContain('coming soon');
  });

  it('should update sidebar options properly', () => {
    // Switching directly from same-as-image to Landscape upgrades pageSize to A4
    component.setOrientation('landscape');
    expect(component.options().pageSize).toBe('a4');
    expect(component.options().orientation).toBe('landscape');

    // Setting page size back to same-as-image resets orientation to auto
    component.setPageSize('same-as-image');
    expect(component.options().pageSize).toBe('same-as-image');
    expect(component.options().orientation).toBe('auto');

    // Change page size to A4 and orientation to portrait
    component.setPageSize('a4');
    component.setOrientation('portrait');
    expect(component.options().pageSize).toBe('a4');
    expect(component.options().orientation).toBe('portrait');

    component.setMargin('small');
    expect(component.options().margin).toBe('small');

    component.setFit('fill');
    expect(component.options().fit).toBe('fill');

    component.setAlignment('top');
    expect(component.options().alignment).toBe('top');

    component.setQuality('optimised');
    expect(component.options().quality).toBe('optimised');

    component.updateOptions({ pdfTitle: 'Custom Document Name', pdfAuthor: 'Jane Doe' });
    expect(component.options().pdfTitle).toBe('Custom Document Name');
    expect(component.options().pdfAuthor).toBe('Jane Doe');
  });

  it('should execute conversion successfully and transition to completed', async () => {
    const file = createMockImageFile('document.jpg', 50000);
    await component.onFilesAdded([file]);

    const mockResult: JpgToPdfBuildResult = {
      blob: new Blob(['%PDF-1.7 mock output'], { type: 'application/pdf' }),
      downloadFilename: 'document.pdf',
      isZip: false,
      pageCount: 1,
      outputSizeBytes: 125000,
      durationMs: 450,
      warnings: []
    };

    jpgToPdfServiceMock.buildPdf.mockImplementation(async (items: any, opts: any, onProgress?: any) => {
      onProgress?.({ percent: 50, message: 'Processing image 1...' });
      onProgress?.({ percent: 100, message: 'Done!' });
      return mockResult;
    });

    const convertPromise = component.executeConvert();
    expect(component.currentState()).toBe('processing');
    expect(component.isProcessing()).toBe(true);

    await convertPromise;

    expect(component.currentState()).toBe('completed');
    expect(component.isProcessing()).toBe(false);
    expect(component.buildResult()).toBe(mockResult);
    expect(component.resultViewData()).toEqual({
      blob: mockResult.blob,
      url: 'blob:mock-thumbnail-url',
      filename: 'document.pdf',
      pageCount: 1,
      sizeBytes: 125000,
      formattedSize: '122.1 KB',
      previewUrl: 'blob:mock-thumbnail-url'
    });
    expect(layoutServiceMock.showFooter).toHaveBeenCalled();
  });

  it('should handle conversion cancellation gracefully', async () => {
    const file = createMockImageFile('doc.jpg', 50000);
    await component.onFilesAdded([file]);

    jpgToPdfServiceMock.buildPdf.mockImplementation(async (items: any, opts: any, onProgress?: any, signal?: AbortSignal) => {
      return new Promise((_, reject) => {
        signal?.addEventListener('abort', () => {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    });

    const convertPromise = component.executeConvert();
    component.cancelProcessing();

    await convertPromise;

    expect(component.currentState()).toBe('organize');
    expect(component.infoNotice()?.toLowerCase()).toContain('cancelled');
    expect(component.errorMessage()).toBeNull();
    expect(component.isProcessing()).toBe(false);
  });

  it('should format bytes correctly', () => {
    expect(component.formatBytes(500)).toBe('500 B');
    expect(component.formatBytes(1536)).toBe('1.5 KB');
    expect(component.formatBytes(2097152)).toBe('2.0 MB');
  });

  it('should toggle and close mobile side panel', () => {
    expect(component.isSidePanelOpen()).toBe(false);
    component.toggleSidePanel();
    expect(component.isSidePanelOpen()).toBe(true);
    component.closeSidePanel();
    expect(component.isSidePanelOpen()).toBe(false);
  });

  it('should display explicit margin labels (0 mm, 10 mm, 20 mm) and toggle has-margin preview frame', async () => {
    const file = createMockImageFile('landscape.jpg', 12000);
    await component.onFilesAdded([file]);
    fixture.detectChanges();

    const hostEl: HTMLElement = fixture.nativeElement;
    const marginText = hostEl.textContent || '';
    expect(marginText).toContain('No margin');
    expect(marginText).toContain('0 mm');
    expect(marginText).toContain('Small margin');
    expect(marginText).toContain('10 mm');
    expect(marginText).toContain('Big margin');
    expect(marginText).toContain('20 mm');

    const previewEl = hostEl.querySelector('.preview-page-container')!;
    expect(previewEl.classList.contains('has-margin')).toBe(false);

    pageLayoutServiceMock.computeMiniPreviewStyle.mockReturnValueOnce({
      pageContainer: { width: '236px', height: '167px', aspectRatio: '297 / 210', backgroundColor: '#ffffff' },
      marginBox: { top: '9.5%', right: '6.7%', bottom: '9.5%', left: '6.7%' },
      imageWrapper: { position: 'absolute', left: '0%', top: '0%', width: '100%', height: '100%', overflow: 'hidden' },
      imageElement: { width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center center', transform: 'none' }
    });
    component.setMargin('big');
    fixture.detectChanges();

    expect(previewEl.classList.contains('has-margin')).toBe(true);
  });

  it('should hide card reorder pills & disable sort/reverse when 1 image is loaded, and update ZIP naming labels when mergeAll is false', async () => {
    const file1 = new File([new Uint8Array(5000)], 'shot.bmp', { type: 'image/bmp', lastModified: 100 });
    await component.onFilesAdded([file1]);
    fixture.detectChanges();

    const hostEl: HTMLElement = fixture.nativeElement;
    expect(hostEl.querySelector('.card-reorder-pills')).toBeNull();
    const toolbarBtns = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('.top-toolbar-strip .pt-btn-secondary'));
    expect(toolbarBtns[0].disabled).toBe(true); // Sort A-Z
    expect(toolbarBtns[1].disabled).toBe(true); // Sort Z-A
    expect(toolbarBtns[2].disabled).toBe(true); // Reverse

    // Adding a second file with identical name & size but different lastModified succeeds and enables reordering
    const file2 = new File([new Uint8Array(5000)], 'shot.bmp', { type: 'image/bmp', lastModified: 200 });
    await component.onFilesAdded([file2]);
    fixture.detectChanges();

    expect(component.selectedFiles().length).toBe(2);
    expect(hostEl.querySelectorAll('.card-reorder-pills').length).toBe(2);
    expect(toolbarBtns[0].disabled).toBe(false);

    component.updateOptions({ mergeAll: false });
    fixture.detectChanges();
    const titleLabel = hostEl.querySelector('label[for="custom-pdf-title"]')?.textContent || '';
    const titleInput = hostEl.querySelector<HTMLInputElement>('#custom-pdf-title');
    expect(titleLabel).toContain('Custom ZIP Archive Name');
    expect(titleInput?.placeholder).toContain('images.zip');
  });

  it('sets errorMessage when Dropzone emits validationRejected', () => {
    component.onUploadRejected({
      reason: 'count',
      files: [],
      message: 'Maximum 300 images can be uploaded at once (selected 301).'
    });
    expect(component.errorMessage()).toContain('Maximum 300 images');
  });

  it('should deduplicate before checking max count limits on mixed batches', async () => {
    const existing = Array.from({ length: 298 }, (_, idx) =>
      createMockImageFile(`img-${idx}.jpg`, 1000, 'image/jpeg', 1000 + idx)
    );
    await component.onFilesAdded(existing);
    expect(component.selectedFiles().length).toBe(298);

    // 4 incoming files: 2 duplicates of existing + 2 valid new ones -> should add the 2 new ones cleanly (= 300)
    const dup0 = createMockImageFile('img-0.jpg', 1000, 'image/jpeg', 1000);
    const dup1 = createMockImageFile('img-1.jpg', 1000, 'image/jpeg', 1001);
    const fresh1 = createMockImageFile('fresh-1.jpg', 1000, 'image/jpeg', 2001);
    const fresh2 = createMockImageFile('fresh-2.jpg', 1000, 'image/jpeg', 2002);

    await component.onFilesAdded([dup0, dup1, fresh1, fresh2]);
    expect(component.selectedFiles().length).toBe(300);
    expect(component.errorMessage()).toBeNull();
    expect(component.warnings().length).toBe(2);
  });

  it('should disable Coming soon cloud buttons in the dock, preserve boundary arrow focus, and distinguish dark/light preview backgrounds', async () => {
    const fileA = createMockImageFile('first.jpg', 2000, 'image/jpeg', 10);
    const fileB = createMockImageFile('second.jpg', 2000, 'image/jpeg', 20);
    await component.onFilesAdded([fileA, fileB]);
    fixture.detectChanges();

    const hostEl: HTMLElement = fixture.nativeElement;
    const driveBtn = hostEl.querySelector<HTMLButtonElement>('.drive-action')!;
    const dropboxBtn = hostEl.querySelector<HTMLButtonElement>('.dropbox-action')!;
    expect(driveBtn.disabled).toBe(true);
    expect(driveBtn.getAttribute('aria-disabled')).toBe('true');
    expect(dropboxBtn.disabled).toBe(true);
    expect(dropboxBtn.getAttribute('aria-disabled')).toBe('true');

    // Focus the "Move left" button on the second card, click it -> it moves to index 0 where "left" disables; focus must shift to sibling "right" button
    const secondCardLeftBtn = hostEl.querySelectorAll<HTMLButtonElement>('.pill-arrow-btn[data-dir="left"]')[1];
    secondCardLeftBtn.focus();
    secondCardLeftBtn.click();
    fixture.detectChanges();

    expect(component.selectedFiles().map((f) => f.name)).toEqual(['second.jpg', 'first.jpg']);
    const firstCardRightBtn = hostEl.querySelectorAll<HTMLButtonElement>('.pill-arrow-btn[data-dir="right"]')[0];
    expect(document.activeElement).toBe(firstCardRightBtn);

    // Clear all modal moves focus to Keep images button
    component.requestClearAll();
    fixture.detectChanges();
    const cancelBtn = hostEl.querySelector<HTMLButtonElement>('.confirm-modal-actions .el-btn-secondary');
    expect(document.activeElement).toBe(cancelBtn);

    expect(component.isDarkPreviewBackground('#111111')).toBe(true);
    expect(component.isDarkPreviewBackground('#ffffff')).toBe(false);
  });
});
