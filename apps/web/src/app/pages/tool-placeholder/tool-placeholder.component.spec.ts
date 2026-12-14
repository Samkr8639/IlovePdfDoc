import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { ToolPlaceholderComponent } from './tool-placeholder.component';
import { BrowserPdfService } from '../../core/services/browser-pdf.service';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { PDFDocument } from 'pdf-lib';

describe('ToolPlaceholderComponent Integration Test', () => {
  let component: ToolPlaceholderComponent;
  let fixture: ComponentFixture<ToolPlaceholderComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ToolPlaceholderComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              routeConfig: { path: 'compress-pdf' }
            }
          }
        },
        BrowserPdfService,
        ToolRegistryService
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ToolPlaceholderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  async function createTestPdfFile(pages: number, name: string): Promise<File> {
    const doc = await PDFDocument.create();
    for (let i = 0; i < pages; i++) {
      doc.addPage([400, 300]);
    }
    const bytes = await doc.save();
    return new File([bytes.buffer as ArrayBuffer], name, { type: 'application/pdf' });
  }

  it('should initialize compress-pdf with proper hero title and upload state', () => {
    expect(component.currentState()).toBe('upload');
    expect(component.tool()?.id).toBe('compress-pdf');
    expect(component.heroTitle()).toBe('Compress PDF files');
    expect(component.dropzoneButtonTitle()).toBe('Select PDF files');
    expect(component.compressionLevel()).toBe('recommended');
    expect(component.compressionPercent()).toBe(50);
  });

  it('should update compression level and slider percentage synchronously', () => {
    component.setCompressionLevel('extreme');
    expect(component.compressionLevel()).toBe('extreme');
    expect(component.compressionPercent()).toBe(75);

    component.setCompressionLevel('less');
    expect(component.compressionLevel()).toBe('less');
    expect(component.compressionPercent()).toBe(20);

    const mockEvent = { target: { value: '80' } } as unknown as Event;
    component.onCompressionSliderChange(mockEvent);
    expect(component.compressionPercent()).toBe(80);
    expect(component.compressionLevel()).toBe('extreme');
  });

  it('should transition to organize mode when a PDF file is added', async () => {
    const file = await createTestPdfFile(3, 'quarterly_report.pdf');
    await component.onFilesAdded([file]);
    fixture.detectChanges();

    expect(component.currentState()).toBe('organize');
    expect(component.selectedFiles().length).toBe(1);
    expect(component.selectedFiles()[0].name).toBe('quarterly_report.pdf');
    expect(component.selectedFiles()[0].pageCount).toBe(3);
  });

  it('should compress PDF and transition to completed result state with savings info', async () => {
    const file = await createTestPdfFile(2, 'doc_to_compress.pdf');
    await component.onFilesAdded([file]);
    expect(component.currentState()).toBe('organize');

    await component.executeToolAction();
    fixture.detectChanges();

    expect(component.currentState()).toBe('completed');
    const res = component.toolResult();
    expect(res).not.toBeNull();
    expect(res!.filename).toBe('doc_to_compress_compressed.pdf');
    expect(res!.url).toMatch(/^blob:/);
    expect(component.resultSavingsText()).toBeTruthy();
  });

  it('should compress multiple PDF files into a ZIP package', async () => {
    const file1 = await createTestPdfFile(2, 'doc1.pdf');
    const file2 = await createTestPdfFile(2, 'doc2.pdf');
    await component.onFilesAdded([file1, file2]);
    expect(component.selectedFiles().length).toBe(2);

    await component.executeToolAction();
    fixture.detectChanges();

    expect(component.currentState()).toBe('completed');
    const res = component.toolResult();
    expect(res).not.toBeNull();
    expect(res!.filename).toContain('.zip');
    expect(component.resultTitle()).toBe('2 PDFs Compressed!');
    expect(component.resultDownloadLabel()).toBe('Download All Compressed PDFs (.ZIP)');
  });

  it('should support adding, removing, and validating custom split ranges', async () => {
    component.tool.set({
      id: 'split-pdf',
      name: 'Split PDF',
      maxFiles: 1
    } as any);
    const file = await createTestPdfFile(5, 'sample_for_split.pdf');
    await component.onFilesAdded([file]);
    component.splitMainTab.set('range');
    component.splitRangeMode.set('custom');
    fixture.detectChanges();

    expect(component.customRanges().length).toBe(1);
    expect(component.customRanges()[0].from).toBe(1);

    // Add Range
    component.addCustomRange();
    expect(component.customRanges().length).toBe(2);

    // Add another range
    component.addCustomRange();
    expect(component.customRanges().length).toBe(3);

    // Remove Range 2
    component.removeCustomRange(1);
    expect(component.customRanges().length).toBe(2);

    // Cannot remove when only 1 range left
    component.removeCustomRange(0);
    expect(component.customRanges().length).toBe(1);
    component.removeCustomRange(0);
    expect(component.customRanges().length).toBe(1);

    // Validation: from > to
    component.updateRangeFrom(0, 4);
    component.updateRangeTo(0, 2);
    expect(component.customRangesValidation().hasError).toBe(true);
    expect(component.isSplitActionDisabled()).toBe(true);

    // Validation: valid range within 5 pages
    component.updateRangeFrom(0, 1);
    component.updateRangeTo(0, 3);
    expect(component.customRangesValidation().hasError).toBe(false);
    expect(component.isSplitActionDisabled()).toBe(false);
  });

  it('enforces per-tool file count and size limits for compress-pdf and split-pdf', async () => {
    // compress-pdf defaults to maxFiles=20, maxFileSizeBytes=100 MB
    const oversized = new File(['%PDF-1.7'], 'oversized.pdf', { type: 'application/pdf', lastModified: 100 });
    Object.defineProperty(oversized, 'size', { value: 120 * 1024 * 1024 });
    await component.onFilesAdded([oversized]);
    expect(component.selectedFiles().length).toBe(0);
    expect(component.errorMessage()).toContain('100 MB');

    const tooMany = Array.from({ length: 21 }, (_, i) =>
      new File(['%PDF-1.7'], `c-${i}.pdf`, { type: 'application/pdf', lastModified: 200 + i })
    );
    await component.onFilesAdded(tooMany);
    expect(component.selectedFiles().length).toBe(0);
    expect(component.errorMessage()).toContain('Maximum 20 PDF files');

    // split-pdf restricts to 1 file, max 50 MB
    component.tool.set({ id: 'split-pdf', name: 'Split PDF', maxFiles: 1, maxFileSizeBytes: 50 * 1024 * 1024 } as any);
    await component.onFilesAdded([tooMany[0], tooMany[1]]);
    expect(component.errorMessage()).toContain('Only 1 PDF file');
  });

  async function openSplit(pages: number): Promise<void> {
    component.tool.set({ id: 'split-pdf', name: 'Split PDF', maxFiles: 1, maxFileSizeBytes: 50 * 1024 * 1024 } as any);
    await component.onFilesAdded([await createTestPdfFile(pages, 'split.pdf')]);
    fixture.detectChanges();
  }

  it('validates the Pages box while typing and counts one PDF per typed range', async () => {
    await openSplit(10);
    component.splitMainTab.set('pages');
    for (const bad of ['', 'abc', '99']) {
      component.splitPageRanges.set(bad);
      expect(component.pageSelectionError()).not.toBeNull();
      expect(component.isSplitActionDisabled()).toBe(true);
    }
    component.splitPageRanges.set('1, 5-8');
    expect(component.pageSelectionError()).toBeNull();
    expect(component.pageSelection().ranges.length).toBe(2);
    expect(component.previewLabel()).toBe('1, 5-8');
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Merge extracted pages into one PDF file.');
    expect(text).toContain('2 PDFs will be created');
    expect(text).toContain('10 pages');
  });

  it('keeps typed range values and used values the same', async () => {
    await openSplit(10);
    component.updateRangeTo(0, '1.5');
    expect(component.customRangesValidation().errors[0]).toBe('End page must be a whole number.');
    component.updateRangeTo(0, '1e2');
    expect(component.customRanges()[0].to).toBe(100);
    expect(component.customRangesValidation().hasError).toBe(true);
    component.updateRangeTo(0, '', true);
    expect(component.customRangesValidation().errors[0]).toBe('End page must be a whole number.');
    component.updateRangeTo(0, '4');
    expect(component.customRangesValidation().hasError).toBe(false);
  });
});
