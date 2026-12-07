import { TestBed } from '@angular/core/testing';
import { FileDownloadService } from './file-download.service';

describe('FileDownloadService', () => {
  let service: FileDownloadService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(FileDownloadService);
  });

  afterEach(() => {
    delete (window as any).showSaveFilePicker;
    vi.restoreAllMocks();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('saves via showSaveFilePicker when the File System Access API is available', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    const createWritable = vi.fn().mockResolvedValue({ write, close });
    const showSaveFilePicker = vi.fn().mockResolvedValue({ createWritable });
    (window as any).showSaveFilePicker = showSaveFilePicker;

    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    const result = await service.saveFile(blob, 'merged.pdf');

    expect(result).toBe('saved');
    expect(showSaveFilePicker).toHaveBeenCalledWith(
      expect.objectContaining({
        suggestedName: 'merged.pdf',
        types: [
          expect.objectContaining({
            accept: { 'application/pdf': ['.pdf'] }
          })
        ]
      })
    );
    expect(write).toHaveBeenCalledWith(blob);
    expect(close).toHaveBeenCalled();
  });

  it('returns cancelled when the user dismisses the Save As dialog', async () => {
    const abortError = new DOMException('The user aborted a request.', 'AbortError');
    (window as any).showSaveFilePicker = vi.fn().mockRejectedValue(abortError);

    const result = await service.saveFile(new Blob(['x']), 'file.pdf');
    expect(result).toBe('cancelled');
  });

  it('falls back to a classic anchor download when Save As is unavailable', async () => {
    delete (window as any).showSaveFilePicker;

    const clickSpy = vi.fn();
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      if (node instanceof HTMLAnchorElement) {
        Object.defineProperty(node, 'click', { value: clickSpy });
      }
      return node;
    });
    const removeSpy = vi.spyOn(document.body, 'removeChild').mockImplementation((node: Node) => node);
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    const result = await service.saveFile(new Blob(['zip']), 'pages.zip', 'application/zip');

    expect(result).toBe('fallback');
    expect(createObjectURL).toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalled();
    expect(appendSpy).toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalled();

    appendSpy.mockRestore();
    removeSpy.mockRestore();
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });
});
