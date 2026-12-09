import { TestBed } from '@angular/core/testing';
import { PdfTextExtractionService } from './pdf-text-extraction.service';

describe('PdfTextExtractionService', () => {
  let service: PdfTextExtractionService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [PdfTextExtractionService]
    });
    service = TestBed.inject(PdfTextExtractionService);
  });

  it('correctly builds line segment and computes horizontal bounds and font size', () => {
    const items = [
      { text: 'Hello', x: 10, width: 25, fontSize: 12, height: 12 },
      { text: 'World', x: 40, width: 25, fontSize: 12, height: 12 }
    ];
    const segment = service.buildLineSegment(items, 100);
    expect(segment.text).toBe('Hello World');
    expect(segment.x0).toBe(10);
    expect(segment.x1).toBe(65);
    expect(segment.baselineY).toBe(100);
    expect(segment.fontSize).toBe(12);
  });

  it('identifies bullet lines and section headings correctly', () => {
    expect(service.isBulletLine('• Item 1')).toBe(true);
    expect(service.isBulletLine('- Dash item')).toBe(true);
    expect(service.isBulletLine('Normal sentence')).toBe(false);

    expect(service.isSectionHeading('OVERVIEW')).toBe(true);
    expect(service.isSectionHeading('TERMS AND CONDITIONS')).toBe(true);
    expect(service.isSectionHeading('Overview and Notes')).toBe(false);
  });

  it('clusters adjacent line segments into paragraph blocks', () => {
    const line1 = {
      text: 'First line of paragraph.',
      x0: 50,
      x1: 250,
      width: 200,
      baselineY: 500,
      fontSize: 12,
      y0: 497,
      y1: 509
    };
    const line2 = {
      text: 'Second line of paragraph.',
      x0: 50,
      x1: 245,
      width: 195,
      baselineY: 486, // deltaY = 14pt (within 12*0.8 and 12*1.8)
      fontSize: 12,
      y0: 483,
      y1: 495
    };
    const blocks = service.clusterLineSegmentsIntoBlocks([line1, line2]);
    expect(blocks.length).toBe(1);
    expect(blocks[0].lines.length).toBe(2);
  });

  it('maps PDF font names and styles to editor fontFamily, bold, and italic', async () => {
    const fakePdfDoc = {
      getPage: async () => ({
        getTextContent: async () => ({
          items: [
            { str: 'ISA', transform: [10, 0, 0, 10, 50, 700], width: 20, height: 10, fontName: 'g_d0_f1' },
            { str: 'Heading', transform: [14, 0, 0, 14, 50, 650], width: 60, height: 14, fontName: 'g_d0_f2' },
            { str: 'Code', transform: [9, 0, 0, 9, 50, 600], width: 25, height: 9, fontName: 'Courier-Oblique' }
          ],
          styles: {
            g_d0_f1: { fontFamily: 'sans-serif' },
            g_d0_f2: { fontFamily: 'TimesNewRomanPS-BoldMT' },
            'Courier-Oblique': { fontFamily: 'monospace' }
          }
        })
      })
    };

    const elements = await service.extractTextForSinglePage(fakePdfDoc, {
      pageIndex: 0,
      widthPt: 612,
      heightPt: 792,
      rotation: 0
    });

    const isa = elements.find(el => el.text === 'ISA');
    const heading = elements.find(el => el.text === 'Heading');
    const code = elements.find(el => el.text === 'Code');

    expect(isa?.fontFamily).toBe('Arial');
    expect(isa?.bold).toBe(false);
    expect(heading?.fontFamily).toBe('Times New Roman');
    expect(heading?.bold).toBe(true);
    expect(code?.fontFamily).toBe('Courier New');
    expect(code?.italic).toBe(true);
  });

  it('does not merge right-aligned lines with different left edges into one block', () => {
    const line1 = service.buildLineSegment(
      [{ text: 'Auto Generated Schedule: Kico SA - Monthly', x: 400, width: 160, fontSize: 10, height: 10 }],
      700
    );
    const line2 = service.buildLineSegment(
      [{ text: 'Effective End Date: 31/07/2026 12:00 AM', x: 416, width: 144, fontSize: 10, height: 10 }],
      686
    );

    const blocks = service.clusterLineSegmentsIntoBlocks([line1, line2]);
    expect(blocks.length).toBe(2);
    expect(blocks[0].x0).toBe(400);
    expect(blocks[1].x0).toBe(416);
  });

  it('preserves mixed bold and regular runs via rich html instead of making the whole line bold', () => {
    const line = service.buildLineSegment(
      [
        { text: 'Location:', x: 100, width: 45, fontSize: 10, height: 10, bold: true, italic: false },
        { text: 'Kico SA', x: 148, width: 35, fontSize: 10, height: 10, bold: false, italic: false }
      ],
      700
    );

    expect(line.text).toBe('Location: Kico SA');
    expect(line.bold).toBe(false);
    expect(line.html).toBe('<b>Location: </b>Kico SA');
  });

  it('splits adjacent table cells separated by column gaps instead of merging them', async () => {
    const fakePdfDoc = {
      getPage: async () => ({
        getTextContent: async () => ({
          items: [
            { str: 'Kico', transform: [9, 0, 0, 9, 200, 600], width: 18, height: 9, fontName: 'f1' },
            { str: 'Completed', transform: [9, 0, 0, 9, 230, 600], width: 46, height: 9, fontName: 'f2' },
            { str: '0', transform: [9, 0, 0, 9, 282, 600], width: 5, height: 9, fontName: 'f1' }
          ],
          styles: {
            f1: { fontFamily: 'sans-serif' },
            f2: { fontFamily: 'sans-serif' }
          }
        })
      })
    };

    const elements = await service.extractTextForSinglePage(fakePdfDoc, {
      pageIndex: 0,
      widthPt: 612,
      heightPt: 792,
      rotation: 0
    });

    expect(elements.map(e => e.text)).toEqual(['Kico', 'Completed', '0']);
  });
});

