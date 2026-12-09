import { TestBed } from '@angular/core/testing';
import { PdfRenderingService } from './pdf-rendering.service';
import { CoordinateTransformService } from './coordinate-transform';
import { PageDimensions, TextEditElement } from '../models/document-model';

describe('PdfRenderingService', () => {
  let service: PdfRenderingService;
  const mockPage: PageDimensions = {
    pageIndex: 0,
    widthPt: 600,
    heightPt: 800,
    rotation: 0
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [PdfRenderingService, CoordinateTransformService]
    });
    service = TestBed.inject(PdfRenderingService);
  });

  it('draws whiteout rectangle over original text bounding box', () => {
    const textEl: TextEditElement = {
      id: 'text-1',
      pageIndex: 0,
      type: 'text',
      xPt: 50,
      yPt: 100,
      widthPt: 200,
      heightPt: 20,
      fontFamily: 'Inter',
      fontSizePt: 12,
      color: '#000000',
      text: 'Original Text'
    };

    const mockCtx = {
      fillStyle: '',
      fillRect: vi.fn()
    } as unknown as CanvasRenderingContext2D;

    service.whiteoutOriginalText(textEl, mockCtx, mockPage, 1, 1);
    expect(mockCtx.fillStyle).toBe('#ffffff');
    expect(mockCtx.fillRect).toHaveBeenCalled();
  });

  it('preserves custom or detected background color when erasing original text', () => {
    const textEl: TextEditElement = {
      id: 'text-2',
      pageIndex: 0,
      type: 'text',
      xPt: 50,
      yPt: 100,
      widthPt: 200,
      heightPt: 20,
      fontFamily: 'Inter',
      fontSizePt: 12,
      color: '#000000',
      backgroundColor: 'rgb(254, 240, 138)',
      text: '$29.00 USD due August 14, 2026'
    };

    const mockCtx = {
      fillStyle: '',
      fillRect: vi.fn()
    } as unknown as CanvasRenderingContext2D;

    service.whiteoutOriginalText(textEl, mockCtx, mockPage, 1, 1);
    expect(mockCtx.fillStyle).toBe('rgb(254, 240, 138)');
    expect(mockCtx.fillRect).toHaveBeenCalled();
  });

  it('detects background color from canvas imageData when text is over colored highlight', () => {
    const textEl: TextEditElement = {
      id: 'text-3',
      pageIndex: 0,
      type: 'text',
      xPt: 50,
      yPt: 100,
      widthPt: 200,
      heightPt: 20,
      fontFamily: 'Inter',
      fontSizePt: 12,
      color: '#000000',
      text: 'Highlighted text'
    };

    const mockCtx = {
      canvas: { width: 800, height: 1000 },
      fillStyle: '',
      fillRect: vi.fn(),
      getImageData: vi.fn().mockReturnValue({
        data: [250, 204, 21, 255] // Yellow highlight rgba(250, 204, 21, 1)
      })
    } as unknown as CanvasRenderingContext2D;

    service.whiteoutOriginalText(textEl, mockCtx, mockPage, 1, 1);
    expect(mockCtx.fillStyle).toBe('rgb(250, 204, 21)');
    expect(textEl.backgroundColor).toBe('rgb(250, 204, 21)');
  });

  it('samples ink color from canvas when textEl uses default placeholder color', () => {
    const textEl: TextEditElement = {
      id: 'text-4',
      pageIndex: 0,
      type: 'text',
      xPt: 50,
      yPt: 100,
      widthPt: 20,
      heightPt: 10,
      fontFamily: 'Arial',
      fontSizePt: 10,
      color: 'var(--pt-navy)',
      backgroundColor: '#ffffff',
      text: 'Completed'
    };

    // 4 pixels: 2 white background, 2 green ink (#16a34a -> 22, 163, 74)
    const pixelData = new Uint8ClampedArray([
      255, 255, 255, 255,
      22, 163, 74, 255,
      22, 163, 74, 255,
      255, 255, 255, 255
    ]);

    const mockCtx = {
      canvas: { width: 800, height: 1000 },
      fillStyle: '',
      fillRect: vi.fn(),
      getImageData: vi.fn().mockReturnValue({ data: pixelData })
    } as unknown as CanvasRenderingContext2D;

    service.whiteoutOriginalText(textEl, mockCtx, mockPage, 1, 1);
    expect(textEl.color).toBe('#16a34a');
  });
});
