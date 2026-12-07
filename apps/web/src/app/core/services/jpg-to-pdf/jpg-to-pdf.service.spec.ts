import { TestBed } from '@angular/core/testing';
import { JpgToPdfService } from './jpg-to-pdf.service';
import { PageLayoutService } from './page-layout.service';
import { JpgToPdfImageItem, JpgToPdfOptions } from './jpg-to-pdf.models';
import { PDFDocument } from 'pdf-lib';
import { unzipSync } from 'fflate';
import * as zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

describe('JpgToPdfService', () => {
  let service: JpgToPdfService;

  // A tiny valid 1x1 baseline JPEG
  const tinyJpegBytes = new Uint8Array([
    0xff, 0xd8, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07,
    0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12, 0x13, 0x0f,
    0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c,
    0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d,
    0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01,
    0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01,
    0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06,
    0x07, 0x08, 0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xbf,
    0x00, 0xff, 0xd9
  ]);

  const defaultOptions: JpgToPdfOptions = {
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
    pdfTitle: 'My Test PDF',
    pdfAuthor: 'Test Author',
    dpiFallback: 96
  };

  function createTestItem(id: string, name: string): JpgToPdfImageItem {
    return {
      id,
      file: new File([tinyJpegBytes], name, { type: 'image/jpeg' }),
      name,
      sizeBytes: tinyJpegBytes.length,
      thumbnailUrl: 'blob:mock',
      probe: {
        isValid: true,
        format: 'jpeg',
        widthPx: 10,
        heightPx: 10,
        dpiX: 96,
        dpiY: 96,
        hasDpi: true,
        exifOrientation: 1,
        colorComponents: 1,
        megapixels: 0.0001
      },
      manualRotationDeg: 0
    };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [JpgToPdfService, PageLayoutService]
    });
    service = TestBed.inject(JpgToPdfService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should reject empty image list', async () => {
    await expect(service.buildPdf([], defaultOptions)).rejects.toThrow(/No images provided/);
  });

  it('should abort cleanly when AbortSignal is cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const item = createTestItem('1', 'sample.jpg');
    await expect(
      service.buildPdf([item], defaultOptions, undefined, controller.signal)
    ).rejects.toThrow(/aborted/);
  });

  it('should build a single valid PDF document from JPEG image', async () => {
    const item = createTestItem('1', 'landscape-photo.jpg');
    const result = await service.buildPdf([item], defaultOptions);

    expect(result.isZip).toBe(false);
    expect(result.pageCount).toBe(1);
    expect(result.downloadFilename).toBe('My Test PDF.pdf');
    expect(result.blob.type).toBe('application/pdf');
    expect(result.blob.size).toBeGreaterThan(100);

    // Also test fallback to file name when pdfTitle is empty
    const resultWithoutTitle = await service.buildPdf([item], { ...defaultOptions, pdfTitle: '' });
    expect(resultWithoutTitle.downloadFilename).toBe('landscape-photo.pdf');

    // Verify it loads with pdf-lib and check metadata (updateMetadata: false preserves file's actual Producer)
    const parsedPdf = await PDFDocument.load(await result.blob.arrayBuffer(), { updateMetadata: false });
    expect(parsedPdf.getPageCount()).toBe(1);
    expect(parsedPdf.getTitle()).toBe('My Test PDF');
    expect(parsedPdf.getAuthor()).toBe('Test Author');
    expect(parsedPdf.getCreator()).toBe('PDFTailor');
    expect(parsedPdf.getProducer()).toBe('PDFTailor');
  });

  it('should preserve dots in custom PDF file names while avoiding double .pdf extension', async () => {
    const item = createTestItem('1', 'scan.jpg');
    const result = await service.buildPdf([item], {
      ...defaultOptions,
      pdfTitle: 'Invoice v1.2.pdf'
    });
    expect(result.downloadFilename).toBe('Invoice v1.2.pdf');

    const parsedPdf = await PDFDocument.load(await result.blob.arrayBuffer());
    expect(parsedPdf.getTitle()).toBe('Invoice v1.2');
  });

  it('should apply A4 portrait, US Letter landscape, custom size, and stretch dimensions accurately', async () => {
    const item = createTestItem('1', 'wide.jpg');
    item.probe = { ...item.probe, widthPx: 1200, heightPx: 600 };

    const a4Result = await service.buildPdf([item], {
      ...defaultOptions,
      pageSize: 'a4',
      orientation: 'portrait',
      fit: 'stretch'
    });
    const a4Pdf = await PDFDocument.load(await a4Result.blob.arrayBuffer());
    const a4Size = a4Pdf.getPage(0).getSize();
    expect(a4Size.width).toBeCloseTo(595.28, 0.5);
    expect(a4Size.height).toBeCloseTo(841.89, 0.5);

    const letterLandscape = await service.buildPdf([item], {
      ...defaultOptions,
      pageSize: 'letter',
      orientation: 'landscape'
    });
    const letterPdf = await PDFDocument.load(await letterLandscape.blob.arrayBuffer());
    const letterSize = letterPdf.getPage(0).getSize();
    expect(letterSize.width).toBeCloseTo(792, 0.5);
    expect(letterSize.height).toBeCloseTo(612, 0.5);

    const customIn = await service.buildPdf([item], {
      ...defaultOptions,
      pageSize: 'custom',
      orientation: 'portrait',
      customPageWidth: 5,
      customPageHeight: 7,
      customPageUnit: 'in'
    });
    const customPdf = await PDFDocument.load(await customIn.blob.arrayBuffer());
    const customSize = customPdf.getPage(0).getSize();
    expect(customSize.width).toBeCloseTo(360, 0.5);
    expect(customSize.height).toBeCloseTo(504, 0.5);
  });

  it('should strip EXIF GPS/COM metadata from JPEG bytes when removeExif is enabled', async () => {
    // Inject COM segment ("SECRET-CAMERA-ID") before SOF0 inside tinyJpegBytes
    const secretPayload = new TextEncoder().encode('SECRET-CAMERA-ID');
    const comSeg = new Uint8Array(4 + secretPayload.length);
    comSeg[0] = 0xff;
    comSeg[1] = 0xfe;
    const len = secretPayload.length + 2;
    comSeg[2] = (len >> 8) & 0xff;
    comSeg[3] = len & 0xff;
    comSeg.set(secretPayload, 4);

    const jpegWithSecret = new Uint8Array(tinyJpegBytes.length + comSeg.length);
    jpegWithSecret.set(tinyJpegBytes.subarray(0, 2), 0);
    jpegWithSecret.set(comSeg, 2);
    jpegWithSecret.set(tinyJpegBytes.subarray(2), 2 + comSeg.length);

    const item = createTestItem('1', 'camera.jpg');
    item.file = new File([jpegWithSecret], 'camera.jpg', { type: 'image/jpeg' });
    item.sizeBytes = jpegWithSecret.length;

    const cleanResult = await service.buildPdf([item], { ...defaultOptions, removeExif: true });
    const rawPdfText = new TextDecoder('latin1').decode(new Uint8Array(await cleanResult.blob.arrayBuffer()));
    expect(rawPdfText).not.toContain('SECRET-CAMERA-ID');
  });

  it('should merge 24 images reliably in a single PDF with dark background page numbering', async () => {
    const items = Array.from({ length: 24 }, (_, idx) => createTestItem(`img-${idx}`, `batch (${idx + 1}).jpg`));
    const result = await service.buildPdf(items, {
      ...defaultOptions,
      backgroundColor: '#111111',
      addPageNumbers: true
    });

    expect(result.pageCount).toBe(24);
    const parsedPdf = await PDFDocument.load(await result.blob.arrayBuffer());
    expect(parsedPdf.getPageCount()).toBe(24);
  });

  it('should merge multiple images into one multi-page PDF', async () => {
    const items = [
      createTestItem('1', 'page-1.jpg'),
      createTestItem('2', 'page-2.jpg'),
      createTestItem('3', 'page-3.jpg')
    ];
    const optsWithPageNumbers: JpgToPdfOptions = {
      ...defaultOptions,
      pageSize: 'a4',
      addPageNumbers: true
    };
    const result = await service.buildPdf(items, optsWithPageNumbers);

    expect(result.isZip).toBe(false);
    expect(result.pageCount).toBe(3);

    const pdfBytes = new Uint8Array(await result.blob.arrayBuffer());
    const parsedPdf = await PDFDocument.load(pdfBytes, { updateMetadata: false });
    expect(parsedPdf.getPageCount()).toBe(3);

    // Inspect rendered text layer & metadata via Mozilla pdfjs-dist
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const prevWorkerSrc = pdfjs.GlobalWorkerOptions.workerSrc;
    const workerPath = createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
    try {
      const loadingTask = pdfjs.getDocument({ data: pdfBytes, verbosity: 0 });
      const pdfDocProxy = await loadingTask.promise;
      const meta = await pdfDocProxy.getMetadata();
      expect((meta.info as any).Producer).toBe('PDFTailor');
      expect((meta.info as any).Creator).toBe('PDFTailor');

      const p1 = await pdfDocProxy.getPage(1);
      const p3 = await pdfDocProxy.getPage(3);
      const p1Text = await p1.getTextContent();
      const p3Text = await p3.getTextContent();
      expect(p1Text.items.map((i: any) => i.str).join('')).toContain('1 / 3');
      expect(p3Text.items.map((i: any) => i.str).join('')).toContain('3 / 3');
      await pdfDocProxy.destroy();
    } finally {
      pdfjs.GlobalWorkerOptions.workerSrc = prevWorkerSrc;
    }
  });

  it('should strip secret tEXt metadata on lossless PNG embedding cleanly', async () => {
    // Build minimal valid zlib-compressed 2x2 RGBA PNG with a secret tEXt chunk
    const raw = Buffer.from([
      0, 255, 0, 0, 255, 0, 0, 255, 0,
      0, 0, 0, 255, 255, 255, 255, 255, 128
    ]);
    const idatData = zlib.deflateSync(raw);
    const makeChunk = (type: string, data: Uint8Array) => {
      const out = new Uint8Array(12 + data.length);
      new DataView(out.buffer).setUint32(0, data.length, false);
      for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      out.set(data, 8);
      return out;
    };
    const ihdr = new Uint8Array(13);
    const iv = new DataView(ihdr.buffer);
    iv.setUint32(0, 2, false);
    iv.setUint32(4, 2, false);
    ihdr[8] = 8;
    ihdr[9] = 6; // RGBA
    const secretText = new TextEncoder().encode('Comment\0PRIVATE-LOCATION-TAG');
    const pngBytes = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      makeChunk('IHDR', ihdr),
      makeChunk('tEXt', secretText),
      makeChunk('IDAT', idatData),
      makeChunk('IEND', new Uint8Array(0))
    ]);

    const item: JpgToPdfImageItem = {
      id: 'png-1',
      file: new File([pngBytes], 'alpha.png', { type: 'image/png' }),
      name: 'alpha.png',
      sizeBytes: pngBytes.length,
      thumbnailUrl: 'blob:png',
      probe: {
        isValid: true,
        format: 'png',
        mimeType: 'image/png',
        widthPx: 2,
        heightPx: 2,
        dpiX: 96,
        dpiY: 96,
        hasDpi: true,
        exifOrientation: 1,
        hasAlpha: true,
        megapixels: 0.000004
      },
      manualRotationDeg: 0
    };

    const result = await service.buildPdf([item], { ...defaultOptions, removeExif: true, pdfTitle: 'Alpha PNG' });
    const outBytes = new Uint8Array(await result.blob.arrayBuffer());
    const outText = new TextDecoder('latin1').decode(outBytes);
    expect(outText).not.toContain('PRIVATE-LOCATION-TAG');

    const loaded = await PDFDocument.load(outBytes, { updateMetadata: false });
    expect(loaded.getPageCount()).toBe(1);
    expect(loaded.getProducer()).toBe('PDFTailor');
  });

  it('should output a ZIP containing valid individual PDFs when mergeAll is false', async () => {
    const items = [
      createTestItem('1', 'doc.jpg'),
      createTestItem('2', 'doc.jpg') // duplicate name to test disambiguation
    ];
    const unmergedOptions: JpgToPdfOptions = {
      ...defaultOptions,
      pdfTitle: '',
      mergeAll: false
    };
    const result = await service.buildPdf(items, unmergedOptions);

    expect(result.isZip).toBe(true);
    expect(result.pageCount).toBe(2);
    expect(result.downloadFilename).toBe('images.zip');
    expect(result.blob.type).toBe('application/zip');
    expect(result.blob.size).toBeGreaterThan(100);

    const extracted = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
    expect(Object.keys(extracted).sort()).toEqual(['doc-1.pdf', 'doc.pdf']);

    const firstPdf = await PDFDocument.load(extracted['doc.pdf'], { updateMetadata: false });
    expect(firstPdf.getPageCount()).toBe(1);
    expect(firstPdf.getProducer()).toBe('PDFTailor');
    expect(firstPdf.getTitle()).toBe('doc');
  });

  it('should keep contiguous page numbers (1 / 2, 2 / 2) when a middle image fails during merge', async () => {
    const valid1 = createTestItem('1', 'one.jpg');
    const broken2: JpgToPdfImageItem = {
      ...createTestItem('2', 'corrupt.jpg'),
      file: new File([new Uint8Array([0x00, 0x01, 0x02])], 'corrupt.jpg', { type: 'image/jpeg' })
    };
    const valid3 = createTestItem('3', 'three.jpg');

    const result = await service.buildPdf([valid1, broken2, valid3], {
      ...defaultOptions,
      pageSize: 'a4',
      addPageNumbers: true
    });

    expect(result.pageCount).toBe(2);
    expect(result.warnings.length).toBe(1);
    expect(result.warnings[0].fileName).toBe('corrupt.jpg');

    const pdfBytes = new Uint8Array(await result.blob.arrayBuffer());
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const prevWorkerSrc = pdfjs.GlobalWorkerOptions.workerSrc;
    const workerPath = createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
    try {
      const pdfDocProxy = await pdfjs.getDocument({ data: pdfBytes, verbosity: 0 }).promise;
      const p1Text = (await (await pdfDocProxy.getPage(1)).getTextContent()).items.map((i: any) => i.str).join('');
      const p2Text = (await (await pdfDocProxy.getPage(2)).getTextContent()).items.map((i: any) => i.str).join('');
      expect(p1Text).toContain('1 / 2');
      expect(p2Text).toContain('2 / 2');
      await pdfDocProxy.destroy();
    } finally {
      pdfjs.GlobalWorkerOptions.workerSrc = prevWorkerSrc;
    }
  });

  it('should abort cleanly if cancelled during final PDF save or ZIP packaging', async () => {
    const controller = new AbortController();
    const item = createTestItem('1', 'late-abort.jpg');

    await expect(
      service.buildPdf(
        [item],
        defaultOptions,
        (progress) => {
          if (progress.percent >= 95) {
            controller.abort();
          }
        },
        controller.signal
      )
    ).rejects.toThrow(/aborted/i);

    const zipController = new AbortController();
    await expect(
      service.buildPdf(
        [item],
        { ...defaultOptions, mergeAll: false },
        (progress) => {
          if (progress.percent >= 92) {
            zipController.abort();
          }
        },
        zipController.signal
      )
    ).rejects.toThrow(/aborted/i);
  });

  it('should clamp oversized canvas pixel dimensions proportionally while leaving normal sizes intact', () => {
    const normal = service.clampCanvasDimensions(4000, 3000);
    expect(normal).toEqual({ width: 4000, height: 3000, wasClamped: false });

    const wide = service.clampCanvasDimensions(24000, 6000);
    expect(wide.wasClamped).toBe(true);
    expect(wide.width).toBeLessThanOrEqual(12288);
    expect(wide.width * wide.height).toBeLessThanOrEqual(48_000_000);
    expect(wide.width / wide.height).toBeCloseTo(4, 1);

    const highArea = service.clampCanvasDimensions(10000, 10000);
    expect(highArea.wasClamped).toBe(true);
    expect(highArea.width * highArea.height).toBeLessThanOrEqual(48_000_000);
  });
});
