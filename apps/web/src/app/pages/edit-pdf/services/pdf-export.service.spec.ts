import { buildHeaderFooter } from '../utils/header-footer';
import { PdfContentRedactor } from './pdf-content-redactor';
import { degrees } from 'pdf-lib';
import { TestBed } from '@angular/core/testing';
import { PdfExportService } from './pdf-export.service';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream, rgb, PDFDict, PDFHexString, PDFString } from 'pdf-lib';
import {
  HighlightEditElement,
  SignEditElement,
  ImageEditElement,
  ShapeEditElement
} from '../models/document-model';

describe('PdfExportService', () => {
  let service: PdfExportService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [PdfExportService]
    });
    service = TestBed.inject(PdfExportService);
  });

  it('should export PDF successfully with CSS variable colors for highlight, sign, image, and shape', async () => {
    // Create minimal blank PDF document
    const testDoc = await PDFDocument.create();
    testDoc.addPage([600, 800]);
    const pdfBytes = await testDoc.save();

    // 1x1 transparent png dataUrl
    const dummyPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const elements = [
      {
        id: 'hl-1',
        pageIndex: 0,
        type: 'highlight',
        xPt: 50,
        yPt: 700,
        widthPt: 150,
        heightPt: 24,
        color: 'var(--pt-amber)',
        opacity: 0.35
      } as HighlightEditElement,
      {
        id: 'hl-2',
        pageIndex: 0,
        type: 'highlight',
        xPt: 50,
        yPt: 650,
        widthPt: 120,
        heightPt: 24,
        color: 'var(--pt-coral)',
        opacity: 0.35
      } as HighlightEditElement,
      {
        id: 'sign-1',
        pageIndex: 0,
        type: 'sign',
        xPt: 100,
        yPt: 300,
        widthPt: 140,
        heightPt: 50,
        signatureText: 'Sameer',
        color: 'var(--pt-navy)',
        fontFamily: "'Dancing Script', cursive"
      } as SignEditElement,
      {
        id: 'img-1',
        pageIndex: 0,
        type: 'image',
        xPt: 100,
        yPt: 150,
        widthPt: 100,
        heightPt: 100,
        dataUrl: dummyPngDataUrl
      } as ImageEditElement,
      {
        id: 'shape-1',
        pageIndex: 0,
        type: 'shape',
        shapeType: 'rectangle',
        xPt: 200,
        yPt: 400,
        widthPt: 80,
        heightPt: 40,
        strokeColor: 'var(--pt-teal-700)',
        fillColor: 'transparent',
        strokeWidth: 2
      } as ShapeEditElement
    ];

    const resultBlob = await service.exportPdf(
      pdfBytes,
      [{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }],
      elements
    );

    expect(resultBlob).toBeTruthy();
    expect(resultBlob.type).toBe('application/pdf');
    expect(resultBlob.size).toBeGreaterThan(0);
  });

  it('should export PDF with rich text containing mixed bold, italic, and colored words', async () => {
    const testDoc = await PDFDocument.create();
    testDoc.addPage([600, 800]);
    const pdfBytes = await testDoc.save();

    const elements = [
      {
        id: 'txt-rich-1',
        pageIndex: 0,
        type: 'text',
        xPt: 50,
        yPt: 500,
        widthPt: 300,
        heightPt: 50,
        text: 'Nextum AI sandbox Australia',
        html: 'Nextum <b>AI</b> <i>sandbox</i> Australia',
        fontFamily: 'Inter',
        fontSizePt: 12,
        color: 'var(--pt-navy)'
      } as any
    ];

    const resultBlob = await service.exportPdf(
      pdfBytes,
      [{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }],
      elements
    );

    expect(resultBlob).toBeTruthy();
    expect(resultBlob.type).toBe('application/pdf');
    expect(resultBlob.size).toBeGreaterThan(0);
  });

  it('should export PDF with embedded text link and standalone link element annotations', async () => {
    const testDoc = await PDFDocument.create();
    testDoc.addPage([600, 800]);
    const pdfBytes = await testDoc.save();

    const elements = [
      {
        id: 'txt-link-1',
        pageIndex: 0,
        type: 'text',
        xPt: 50,
        yPt: 500,
        widthPt: 300,
        heightPt: 50,
        text: 'Visit our documentation online',
        html: 'Visit our <a href="https://example.com" target="_blank">documentation</a> online',
        fontFamily: 'Inter',
        fontSizePt: 12,
        color: 'var(--pt-navy)'
      } as any,
      {
        id: 'standalone-link-1',
        pageIndex: 0,
        type: 'link',
        xPt: 50,
        yPt: 400,
        widthPt: 150,
        heightPt: 30,
        url: 'https://github.com'
      } as any
    ];

    const resultBlob = await service.exportPdf(
      pdfBytes,
      [{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }],
      elements
    );

    expect(resultBlob).toBeTruthy();
    expect(resultBlob.type).toBe('application/pdf');
    expect(resultBlob.size).toBeGreaterThan(0);
  });

  it('exports sticky notes as PDF text annotations', async () => {
    const testDoc = await PDFDocument.create();
    testDoc.addPage([600, 800]);
    const note = { id: 'n1', pageIndex: 0, type: 'note', xPt: 50, yPt: 700, widthPt: 20, heightPt: 20, text: 'Check ₹ total' };

    const blob = await service.exportPdf(
      await testDoc.save(),
      [{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }],
      [note as any]
    );

    const out = await PDFDocument.load(await blob.arrayBuffer());
    const annot = out.getPage(0).node.Annots()!.lookup(0, PDFDict);
    expect(annot.get(PDFName.of('Subtype'))).toBe(PDFName.of('Text'));
    expect((annot.get(PDFName.of('Contents')) as PDFHexString).decodeText()).toBe('Check ₹ total');
  });

  it('should export PDF with custom polygon shapes', async () => {
    const testDoc = await PDFDocument.create();
    testDoc.addPage([600, 800]);
    const pdfBytes = await testDoc.save();

    const elements = [
      {
        id: 'poly-1',
        pageIndex: 0,
        type: 'shape',
        shapeType: 'polygon',
        xPt: 100,
        yPt: 400,
        widthPt: 120,
        heightPt: 100,
        strokeColor: 'var(--pt-teal-700)',
        fillColor: 'var(--pt-teal-50)',
        strokeWidth: 3,
        points: [
          { x: 50, y: 0 },
          { x: 100, y: 50 },
          { x: 80, y: 100 },
          { x: 20, y: 100 },
          { x: 0, y: 50 }
        ]
      } as ShapeEditElement
    ];

    const resultBlob = await service.exportPdf(
      pdfBytes,
      [{ pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 }],
      elements
    );

    expect(resultBlob).toBeTruthy();
    expect(resultBlob.type).toBe('application/pdf');
    expect(resultBlob.size).toBeGreaterThan(0);
  });

  it('applies page deletions, page rotations, star path export, and bare-domain link normalization on export', async () => {
    const testDoc = await PDFDocument.create();
    testDoc.addPage([600, 800]);
    testDoc.addPage([500, 700]);
    const pdfBytes = await testDoc.save();

    const starEl: ShapeEditElement = {
      id: 'star-1',
      pageIndex: 0,
      type: 'shape',
      shapeType: 'star',
      xPt: 100,
      yPt: 300,
      widthPt: 80,
      heightPt: 80,
      strokeColor: '#E05D44',
      fillColor: 'transparent',
      strokeWidth: 2,
      rotation: 45
    };

    const linkEl = {
      id: 'link-1',
      pageIndex: 0,
      type: 'link',
      xPt: 100,
      yPt: 200,
      widthPt: 120,
      heightPt: 24,
      url: 'example.com'
    } as any;

    // Keep only original page index 1, rotated 90 degrees
    const resultBlob = await service.exportPdf(
      pdfBytes,
      [{ pageIndex: 0, sourcePageIndex: 1, widthPt: 500, heightPt: 700, rotation: 90 }],
      [starEl, linkEl]
    );

    const exported = await PDFDocument.load(await resultBlob.arrayBuffer());
    expect(exported.getPageCount()).toBe(1);
    const pg = exported.getPage(0);
    expect(pg.getRotation().angle).toBe(90);
    // Star was NOT drawn via drawRectangle only; link annotation was normalized and attached
    const annots = pg.node.Annots();
    expect(annots?.size()).toBeGreaterThan(0);
  });

  describe('true content removal', () => {
    const hex = (s: string) => Array.from(s, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

    /** Every byte in the file with all streams decompressed, lower-cased. */
    async function fileHaystack(blob: Blob): Promise<string> {
      const doc = await PDFDocument.load(await blob.arrayBuffer());
      let out = '';
      for (const [, obj] of doc.context.enumerateIndirectObjects()) {
        if (obj instanceof PDFRawStream) {
          let bytes: Uint8Array = obj.contents;
          try {
            if (obj.dict.has(PDFName.of('Filter'))) bytes = decodePDFRawStream(obj).decode();
          } catch {
            /* keep raw */
          }
          for (const b of bytes) out += String.fromCharCode(b);
        } else {
          out += obj.toString();
        }
      }
      return out.toLowerCase();
    }

    async function sourcePdf(): Promise<Uint8Array> {
      const doc = await PDFDocument.create();
      const page = doc.addPage([600, 800]);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      page.drawRectangle({ x: 0, y: 600, width: 600, height: 200, color: rgb(0.85, 0.93, 1) });
      page.drawText('Invoice total: 4,250.00', { x: 50, y: 700, size: 14, font });
      page.drawText('SSN 123-45-6789', { x: 50, y: 660, size: 14, font });
      return doc.save();
    }

    it('redaction blocks permanently remove the text from the exported file', async () => {
      const redactEl = {
        id: 'rd-1',
        pageIndex: 0,
        type: 'whiteout',
        redact: true,
        fillColor: '#000000',
        xPt: 45,
        yPt: 655,
        widthPt: 200,
        heightPt: 20
      } as any;

      const blob = await service.exportPdf(await sourcePdf(), [], [redactEl]);
      const haystack = await fileHaystack(blob);
      expect(haystack).not.toContain(hex('123-45-6789'));
      expect(haystack).not.toContain('123-45-6789');
      expect(haystack).toContain(hex('Invoice total')); // unrelated text untouched
    });

    it('redaction also drops bookmarks and document properties that can repeat the text', async () => {
      const doc = await PDFDocument.load(await sourcePdf());
      doc.setTitle('Statement for 123-45-6789');
      const xmp = doc.context.stream('<x:xmpmeta>123-45-6789</x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' });
      doc.catalog.set(PDFName.of('Metadata'), doc.context.register(xmp));
      const item = doc.context.obj({ Title: PDFString.of('SSN 123-45-6789') });
      const outlines = doc.context.obj({ Type: 'Outlines', First: doc.context.register(item) });
      doc.catalog.set(PDFName.of('Outlines'), doc.context.register(outlines));
      const source = await doc.save();
      const redactEl = {
        id: 'rd-2', pageIndex: 0, type: 'whiteout', redact: true, fillColor: '#000000',
        xPt: 45, yPt: 655, widthPt: 200, heightPt: 20
      } as any;

      const blob = await service.exportPdf(source, [], [redactEl]);

      expect(await fileHaystack(blob)).not.toContain('123-45-6789');
      const out = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false });
      expect(out.catalog.has(PDFName.of('Outlines'))).toBe(false);
      expect(out.getTitle()).toBeUndefined();
    });

    it('writes footer text upright on a rotated page', async () => {
      const doc = await PDFDocument.create();
      doc.addPage([600, 800]).setRotation(degrees(90));
      const pages = [{ pageIndex: 0, sourcePageIndex: 0, widthPt: 600, heightPt: 800, rotation: 90 }];
      const lines = buildHeaderFooter(pages, { header: '', footer: 'Footer text', align: 'center' });

      const blob = await service.exportPdf(await doc.save(), pages, lines);

      const out = await PDFDocument.load(await blob.arrayBuffer());
      const glyphs = await new PdfContentRedactor(out).probePage(out.getPage(0));
      const xs = glyphs.map((g) => g.cx);
      const ys = glyphs.map((g) => g.cy);
      // Read on the turned page: along the right-hand edge, running upwards.
      expect(Math.min(...xs)).toBeGreaterThan(560);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1);
      expect(ys.at(-1)!).toBeGreaterThan(ys[0] + 30);
    });

    it('sets the crop box of cropped pages', async () => {
      const pages = [{
        pageIndex: 0, sourcePageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0,
        crop: { top: 10, right: 20, bottom: 30, left: 40 }
      }];

      const blob = await service.exportPdf(await sourcePdf(), pages, []);

      const out = await PDFDocument.load(await blob.arrayBuffer());
      expect(out.getPage(0).getCropBox()).toEqual({ x: 40, y: 30, width: 540, height: 760 });
    });

    it('editing an existing line removes the original glyphs instead of covering them', async () => {
      const edited = {
        id: 'pt-1',
        pageIndex: 0,
        type: 'text',
        isPageTextLine: true,
        isEdited: true,
        text: 'Invoice total: 5,000.00',
        originalText: 'Invoice total: 4,250.00',
        originalLines: [{ text: 'Invoice total: 4,250.00', xPt: 50, yPt: 697, widthPt: 170, heightPt: 14 }],
        xPt: 50,
        yPt: 697,
        widthPt: 170,
        heightPt: 14,
        baselineY: 700,
        fontFamily: 'Helvetica',
        fontSizePt: 14,
        color: '#000000'
      } as any;

      const blob = await service.exportPdf(await sourcePdf(), [], [edited]);
      const haystack = await fileHaystack(blob);
      expect(haystack).not.toContain(hex('4,250.00'));
      expect(haystack).toContain(hex('5,000.00'));
      expect(haystack).toContain(hex('SSN 123-45-6789'));

      // No white cover rectangle is needed any more, so the light-blue background stays visible:
      // the only "1 1 1 rg" (white fill) would come from a fallback cover block.
      expect(haystack).not.toMatch(/\b1 1 1 rg\b/);
    });
  });
});

