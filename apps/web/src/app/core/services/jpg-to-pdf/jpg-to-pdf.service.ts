import { Injectable } from '@angular/core';
import {
  clip,
  endPath,
  PDFDocument,
  PDFPage,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  StandardFonts
} from 'pdf-lib';
import {
  ComputedPageLayout,
  JpgToPdfBuildResult,
  JpgToPdfImageItem,
  JpgToPdfOptions,
  JpgToPdfProgress
} from './jpg-to-pdf.models';
import { JpegSanitizer, PngSanitizer } from './jpeg-sanitizer';
import { PageLayoutService } from './page-layout.service';
import { createStreamingZip, ZipEntryInput } from '../pdf-to-jpg/streaming-zip';

const MAX_CANVAS_SIDE_PX = 12288;
const MAX_CANVAS_AREA_PX = 48_000_000;
const FALLBACK_CANVAS_SIDE_PX = 4096;
const FALLBACK_CANVAS_AREA_PX = 16_000_000;

@Injectable({
  providedIn: 'root'
})
export class JpgToPdfService {
  constructor(private layoutService: PageLayoutService) { }

  /**
   * Converts a list of image items into a single PDF or a ZIP of individual PDFs.
   */
  async buildPdf(
    items: JpgToPdfImageItem[],
    options: JpgToPdfOptions,
    onProgress?: (progress: JpgToPdfProgress) => void,
    signal?: AbortSignal
  ): Promise<JpgToPdfBuildResult> {
    const startTime = Date.now();

    if (!items || items.length === 0) {
      throw new Error('No images provided for PDF conversion.');
    }

    this.throwIfAborted(signal);

    const warnings: Array<{ fileName: string; reason: string }> = [];
    const validItems = items.filter((item) => item.probe.isValid);

    if (validItems.length === 0) {
      throw new Error('None of the provided images are valid.');
    }

    if (options.mergeAll) {
      return this.buildSinglePdf(validItems, options, warnings, onProgress, signal, startTime);
    } else {
      return this.buildMultiPdfZip(validItems, options, warnings, onProgress, signal, startTime);
    }
  }

  /**
   * Builds a single merged PDF containing all images.
   */
  private async buildSinglePdf(
    items: JpgToPdfImageItem[],
    options: JpgToPdfOptions,
    warnings: Array<{ fileName: string; reason: string }>,
    onProgress?: (progress: JpgToPdfProgress) => void,
    signal?: AbortSignal,
    startTime: number = Date.now()
  ): Promise<JpgToPdfBuildResult> {
    const pdfDoc = await PDFDocument.create();

    const customTitle = options.pdfTitle?.trim();
    const cleanedCustomTitle = customTitle ? this.stripDocumentExtension(customTitle) : '';
    const title = cleanedCustomTitle || this.stripExtension(items[0].name);
    this.applyDocumentMetadata(pdfDoc, title, options);

    const total = items.length;
    let helveticaFont: any = null;
    if (options.addPageNumbers) {
      helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
    }

    const renderedPages: Array<{
      page: PDFPage;
      layout: ComputedPageLayout;
      bgColor: { r: number; g: number; b: number };
    }> = [];

    for (let i = 0; i < total; i++) {
      this.throwIfAborted(signal);

      const item = items[i];
      const percent = Math.round(((i + 0.1) / total) * 92);
      onProgress?.({
        current: i + 1,
        total,
        percent,
        message: `Processing page ${i + 1} of ${total} (${item.name})...`
      });

      try {
        const layout = this.layoutService.computeLayout(item, options);
        this.pushClampedWarningIfNeeded(warnings, item.name, layout);

        const rendered = await this.renderImageToPage(pdfDoc, item, layout, options, warnings, signal);
        renderedPages.push(rendered);
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          throw err;
        }
        warnings.push({
          fileName: item.name,
          reason: `Failed to embed image: ${err?.message || 'Unknown error'}`
        });
      }

      await this.yieldToMainThread();
    }

    if (options.addPageNumbers && helveticaFont && renderedPages.length > 0) {
      this.stampPageNumbers(renderedPages, helveticaFont);
    }

    this.throwIfAborted(signal);

    if (pdfDoc.getPageCount() === 0) {
      throw new Error(warnings[0]?.reason || 'Could not convert any images into a PDF document.');
    }

    onProgress?.({
      current: total,
      total,
      percent: 95,
      message: 'Finalizing PDF document...'
    });

    const pdfBytes = await pdfDoc.save();
    this.throwIfAborted(signal);
    const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });

    const customName = options.pdfTitle?.trim();
    let downloadFilename = customName
      ? this.sanitizeFileName(this.stripDocumentExtension(customName))
      : this.sanitizeFileName(this.stripExtension(items[0].name));
    if (!downloadFilename) downloadFilename = 'images';
    downloadFilename += '.pdf';

    onProgress?.({
      current: total,
      total,
      percent: 100,
      message: 'Done!'
    });

    return {
      blob,
      downloadFilename,
      isZip: false,
      pageCount: pdfDoc.getPageCount(),
      failedCount: total - pdfDoc.getPageCount(),
      warnings,
      outputSizeBytes: blob.size,
      durationMs: Date.now() - startTime
    };
  }

  /**
   * Builds individual PDFs for each image and bundles them into a ZIP archive.
   */
  private async buildMultiPdfZip(
    items: JpgToPdfImageItem[],
    options: JpgToPdfOptions,
    warnings: Array<{ fileName: string; reason: string }>,
    onProgress?: (progress: JpgToPdfProgress) => void,
    signal?: AbortSignal,
    startTime: number = Date.now()
  ): Promise<JpgToPdfBuildResult> {
    const total = items.length;
    const zipEntries: ZipEntryInput[] = [];
    const usedNames = new Set<string>();

    for (let i = 0; i < total; i++) {
      this.throwIfAborted(signal);

      const item = items[i];
      const percent = Math.round(((i + 0.1) / total) * 90);
      onProgress?.({
        current: i + 1,
        total,
        percent,
        message: `Creating PDF ${i + 1} of ${total} (${item.name})...`
      });

      try {
        const singleDoc = await PDFDocument.create();
        const customTitle = options.pdfTitle?.trim();
        const sanitizedCustomBase = customTitle
          ? this.sanitizeFileName(this.stripDocumentExtension(customTitle))
          : '';
        const baseTitle = sanitizedCustomBase
          ? `${sanitizedCustomBase}-${i + 1}`
          : this.stripExtension(item.name);
        this.applyDocumentMetadata(singleDoc, baseTitle, options);

        let font: any = null;
        if (options.addPageNumbers) {
          font = await singleDoc.embedFont(StandardFonts.Helvetica);
        }

        const layout = this.layoutService.computeLayout(item, options);
        this.pushClampedWarningIfNeeded(warnings, item.name, layout);
        const rendered = await this.renderImageToPage(singleDoc, item, layout, options, warnings, signal);
        if (options.addPageNumbers && font) {
          this.stampPageNumbers([rendered], font);
        }

        const pdfBytes = await singleDoc.save();
        this.throwIfAborted(signal);
        const pdfBlob = new Blob([pdfBytes as any], { type: 'application/pdf' });

        // Disambiguate duplicate filenames
        let entryName = this.sanitizeFileName(baseTitle);
        if (!entryName) entryName = `image-${i + 1}`;
        let finalName = `${entryName}.pdf`;
        let counter = 1;
        while (usedNames.has(finalName.toLowerCase())) {
          finalName = `${entryName}-${counter}.pdf`;
          counter++;
        }
        usedNames.add(finalName.toLowerCase());

        zipEntries.push({
          name: finalName,
          blob: pdfBlob
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          throw err;
        }
        warnings.push({
          fileName: item.name,
          reason: `Failed to create PDF: ${err?.message || 'Unknown error'}`
        });
      }

      await this.yieldToMainThread();
    }

    this.throwIfAborted(signal);

    if (zipEntries.length === 0) {
      throw new Error(warnings[0]?.reason || 'Could not convert any images into PDF files.');
    }

    onProgress?.({
      current: total,
      total,
      percent: 92,
      message: 'Compressing into ZIP archive...'
    });

    const zipBlob = await createStreamingZip(zipEntries);
    this.throwIfAborted(signal);

    onProgress?.({
      current: total,
      total,
      percent: 100,
      message: 'Done!'
    });

    const customZipTitle = options.pdfTitle?.trim();
    const cleanedZipBase = customZipTitle
      ? this.sanitizeFileName(this.stripDocumentExtension(customZipTitle))
      : '';
    const zipDownloadName = cleanedZipBase ? `${cleanedZipBase}.zip` : 'images.zip';

    return {
      blob: zipBlob,
      downloadFilename: zipDownloadName,
      isZip: true,
      pageCount: zipEntries.length,
      failedCount: total - zipEntries.length,
      warnings,
      outputSizeBytes: zipBlob.size,
      durationMs: Date.now() - startTime
    };
  }

  /**
   * Renders a single image item onto a new PDF page according to the computed layout.
   */
  private async renderImageToPage(
    pdfDoc: PDFDocument,
    item: JpgToPdfImageItem,
    layout: ComputedPageLayout,
    options: JpgToPdfOptions,
    warnings: Array<{ fileName: string; reason: string }>,
    signal?: AbortSignal
  ): Promise<{ page: PDFPage; layout: ComputedPageLayout; bgColor: { r: number; g: number; b: number } }> {
    // Decode/embed image BEFORE calling addPage() so a corrupt image never leaves an orphan blank page
    const embeddedImage = await this.getOrEncodeEmbeddedImage(pdfDoc, item, layout, options, warnings, signal);

    const page = pdfDoc.addPage([layout.pageWidthPt, layout.pageHeightPt]);

    // 1. Draw solid background color (for transparency or letterbox margins)
    const normalizedHex = this.layoutService.normalizeHexColor(options.backgroundColor, '#ffffff');
    const bgColor = this.hexToRgb(normalizedHex);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: layout.pageWidthPt,
      height: layout.pageHeightPt,
      color: rgb(bgColor.r, bgColor.g, bgColor.b)
    });

    // 2. Handle clipping for 'fill' mode and draw image
    if (layout.isClipped && layout.clipXPt !== undefined && layout.clipYPt !== undefined) {
      page.pushOperators(
        pushGraphicsState(),
        rectangle(layout.clipXPt, layout.clipYPt, layout.clipWidthPt || layout.pageWidthPt, layout.clipHeightPt || layout.pageHeightPt),
        clip(),
        endPath()
      );

      page.drawImage(embeddedImage, {
        x: layout.drawXPt,
        y: layout.drawYPt,
        width: layout.drawWidthPt,
        height: layout.drawHeightPt
      });

      page.pushOperators(popGraphicsState());
    } else {
      page.drawImage(embeddedImage, {
        x: layout.drawXPt,
        y: layout.drawYPt,
        width: layout.drawWidthPt,
        height: layout.drawHeightPt
      });
    }

    return { page, layout, bgColor };
  }

  /**
   * Stamps contiguous n / N page numbers after all valid pages have been embedded,
   * adding a translucent backdrop badge when bottom margins are too narrow to clear the image.
   */
  private stampPageNumbers(
    renderedPages: Array<{ page: PDFPage; layout: ComputedPageLayout; bgColor: { r: number; g: number; b: number } }>,
    font: any
  ): void {
    const totalPages = renderedPages.length;
    for (let i = 0; i < totalPages; i++) {
      const { page, layout, bgColor } = renderedPages[i];
      const pageNumber = i + 1;
      const pageText = `${pageNumber} / ${totalPages}`;
      const baseFontSize = layout.pageWidthPt >= 160 && layout.pageHeightPt >= 160
        ? 9
        : Math.max(3, Math.min(9, layout.pageHeightPt * 0.14));
      let fontSize = baseFontSize;
      let textWidth = font.widthOfTextAtSize(pageText, fontSize);
      if (textWidth > layout.pageWidthPt * 0.9) {
        fontSize = Math.max(2.5, fontSize * ((layout.pageWidthPt * 0.9) / Math.max(1, textWidth)));
        textWidth = font.widthOfTextAtSize(pageText, fontSize);
      }

      const textX = Math.max(2, (layout.pageWidthPt - textWidth) / 2);
      const preferredY = layout.marginBottomPt > 20 ? layout.marginBottomPt / 2 : Math.min(14, layout.pageHeightPt * 0.05);
      const textY = Math.max(2, Math.min(layout.pageHeightPt - fontSize - 2, preferredY));
      const luminance = 0.2126 * bgColor.r + 0.7152 * bgColor.g + 0.0722 * bgColor.b;
      const textColor = luminance < 0.45 ? rgb(0.92, 0.92, 0.92) : rgb(0.3, 0.3, 0.3);

      // When the label sits directly over image content (e.g. No margin), paint a subtle backdrop
      if (layout.marginBottomPt < fontSize + 6) {
        const padX = Math.max(3, fontSize * 0.45);
        const padY = Math.max(2, fontSize * 0.28);
        page.drawRectangle({
          x: Math.max(1, textX - padX),
          y: Math.max(1, textY - padY),
          width: Math.min(layout.pageWidthPt - 2, textWidth + padX * 2),
          height: Math.min(layout.pageHeightPt - 2, fontSize + padY * 2),
          color: rgb(bgColor.r, bgColor.g, bgColor.b),
          opacity: 0.78
        });
      }

      page.drawText(pageText, {
        x: textX,
        y: textY,
        size: fontSize,
        font,
        color: textColor
      });
    }
  }

  /**
   * Embeds the image in the PDFDocument.
   * Performs direct lossless embedding for unrotated JPEGs and PNGs in original quality.
   * Uses canvas rasterization for rotated images, WebP/GIF/BMP, and downsampled qualities.
   */
  private async getOrEncodeEmbeddedImage(
    pdfDoc: PDFDocument,
    item: JpgToPdfImageItem,
    layout: ComputedPageLayout,
    options: JpgToPdfOptions,
    warnings: Array<{ fileName: string; reason: string }>,
    signal?: AbortSignal
  ) {
    const isLosslessCandidate =
      options.quality === 'original' &&
      layout.effectiveRotationDeg === 0 &&
      !layout.needsHorizontalFlip;

    // Direct lossless JPEG embed
    if (
      isLosslessCandidate &&
      item.probe.format === 'jpeg' &&
      !item.probe.isCmyk &&
      (item.probe.colorComponents === 1 || item.probe.colorComponents === 3)
    ) {
      let rawBytes: Uint8Array = new Uint8Array(await item.file.arrayBuffer());
      if (options.removeExif) {
        const sanitized = JpegSanitizer.sanitize(rawBytes);
        rawBytes = sanitized.bytes as Uint8Array<ArrayBuffer>;
      }
      return await pdfDoc.embedJpg(rawBytes as any);
    }

    // Direct lossless PNG embed (stripping ancillary metadata chunks when removeExif is enabled)
    if (isLosslessCandidate && item.probe.format === 'png') {
      let rawBytes: Uint8Array = new Uint8Array(await item.file.arrayBuffer());
      if (options.removeExif) {
        const sanitized = PngSanitizer.sanitize(rawBytes);
        rawBytes = sanitized.bytes as Uint8Array<ArrayBuffer>;
      }
      return await pdfDoc.embedPng(rawBytes as any);
    }

    // Canvas fallback: handles rotation, flip, format conversion, and downsampling
    const rasterBytes = await this.renderImageToRasterBytes(item, layout, options, warnings, signal);
    if (rasterBytes.format === 'png') {
      return await pdfDoc.embedPng(rasterBytes.bytes);
    } else {
      return await pdfDoc.embedJpg(rasterBytes.bytes);
    }
  }

  /**
   * Renders the image onto an HTML canvas with explicit orientation control and downsampling.
   */
  private async renderImageToRasterBytes(
    item: JpgToPdfImageItem,
    layout: ComputedPageLayout,
    options: JpgToPdfOptions,
    warnings: Array<{ fileName: string; reason: string }>,
    signal?: AbortSignal
  ): Promise<{ bytes: Uint8Array; format: 'jpeg' | 'png' }> {
    const { bitmap: imgBitmap, alreadyOrientedByBrowser } = await this.loadImageBitmap(item.file);

    try {
      this.throwIfAborted(signal);

      const manualDeg = layout.manualRotationDeg ?? (((item.manualRotationDeg || 0) % 360 + 360) % 360);
      const undoBrowserExif =
        alreadyOrientedByBrowser && !options.fixExifRotation && item.probe.exifOrientation > 1
          ? this.getInverseExifTransform(item.probe.exifOrientation)
          : { rotDeg: 0, flipX: false };
      const exifDeg = alreadyOrientedByBrowser
        ? undoBrowserExif.rotDeg
        : (layout.exifRotationDeg ?? (layout.needsHorizontalFlip ? 0 : (layout.effectiveRotationDeg - manualDeg + 360) % 360));
      const applyFlip = alreadyOrientedByBrowser ? undoBrowserExif.flipX : layout.needsHorizontalFlip;
      const effectiveTransformDeg = (exifDeg + manualDeg) % 360;
      const isBitmapRotated90or270 = effectiveTransformDeg === 90 || effectiveTransformDeg === 270;

      // Calculate target raster pixel dimensions in output page orientation
      const naturalOrientedW = isBitmapRotated90or270 ? imgBitmap.height : imgBitmap.width;
      const naturalOrientedH = isBitmapRotated90or270 ? imgBitmap.width : imgBitmap.height;
      let targetW = naturalOrientedW;
      let targetH = naturalOrientedH;

      let maxDpi = 300;
      let encodeQuality = 0.94;

      if (options.quality === 'optimised') {
        maxDpi = 200;
        encodeQuality = 0.85;
      } else if (options.quality === 'small') {
        maxDpi = 150;
        encodeQuality = 0.70;
      }

      if (options.quality !== 'original') {
        // Downsample based on physical printed size in inches (72 pt per inch)
        const printedWidthInches = Math.max(0.1, layout.drawWidthPt / 72);
        const printedHeightInches = Math.max(0.1, layout.drawHeightPt / 72);
        const maxAllowedW = Math.max(1, Math.round(printedWidthInches * maxDpi));
        const maxAllowedH = Math.max(1, Math.round(printedHeightInches * maxDpi));

        if (targetW > maxAllowedW || targetH > maxAllowedH) {
          const scale = Math.min(maxAllowedW / targetW, maxAllowedH / targetH);
          targetW = Math.max(1, Math.round(targetW * scale));
          targetH = Math.max(1, Math.round(targetH * scale));
        }
      }

      const clamped = this.clampCanvasDimensions(targetW, targetH, MAX_CANVAS_SIDE_PX, MAX_CANVAS_AREA_PX);
      targetW = clamped.width;
      targetH = clamped.height;

      const usePng = options.quality === 'original' && Boolean(item.probe.hasAlpha) && item.probe.format !== 'gif';
      const mimeType: 'image/png' | 'image/jpeg' = usePng ? 'image/png' : 'image/jpeg';
      const bgHex = this.layoutService.normalizeHexColor(options.backgroundColor, '#ffffff');

      let finalW = targetW;
      let finalH = targetH;
      let blob: Blob;

      try {
        blob = await this.drawBitmapToBlob(
          imgBitmap,
          finalW,
          finalH,
          manualDeg,
          applyFlip,
          exifDeg,
          isBitmapRotated90or270,
          bgHex,
          mimeType,
          encodeQuality
        );
      } catch (err) {
        const fallback = this.clampCanvasDimensions(targetW, targetH, FALLBACK_CANVAS_SIDE_PX, FALLBACK_CANVAS_AREA_PX);
        if (!fallback.wasClamped) {
          throw err;
        }
        finalW = fallback.width;
        finalH = fallback.height;
        blob = await this.drawBitmapToBlob(
          imgBitmap,
          finalW,
          finalH,
          manualDeg,
          applyFlip,
          exifDeg,
          isBitmapRotated90or270,
          bgHex,
          mimeType,
          encodeQuality
        );
      }

      if ((clamped.wasClamped || finalW < targetW || finalH < targetH) && options.quality === 'original') {
        warnings.push({
          fileName: item.name,
          reason: `Image resolution (${naturalOrientedW} × ${naturalOrientedH} px) exceeded safe browser canvas limits and was scaled to ${finalW} × ${finalH} px.`
        });
      }

      const arrayBuf = await blob.arrayBuffer();
      return { bytes: new Uint8Array(arrayBuf), format: usePng ? 'png' : 'jpeg' };
    } finally {
      if (imgBitmap && 'close' in imgBitmap) {
        imgBitmap.close();
      }
    }
  }

  /**
   * Scales pixel dimensions proportionally so neither edge nor total pixel area exceeds browser canvas limits.
   */
  clampCanvasDimensions(
    width: number,
    height: number,
    maxSidePx: number = MAX_CANVAS_SIDE_PX,
    maxAreaPx: number = MAX_CANVAS_AREA_PX
  ): { width: number; height: number; wasClamped: boolean } {
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    const sideScale = Math.min(maxSidePx / safeW, maxSidePx / safeH, 1);
    const areaScale = safeW * safeH > maxAreaPx ? Math.sqrt(maxAreaPx / (safeW * safeH)) : 1;
    const scale = Math.min(sideScale, areaScale);

    if (scale >= 1) {
      return { width: safeW, height: safeH, wasClamped: false };
    }
    return {
      width: Math.max(1, Math.floor(safeW * scale)),
      height: Math.max(1, Math.floor(safeH * scale)),
      wasClamped: true
    };
  }

  private async drawBitmapToBlob(
    imgBitmap: ImageBitmap,
    targetW: number,
    targetH: number,
    manualDeg: number,
    applyFlip: boolean,
    exifDeg: number,
    isBitmapRotated90or270: boolean,
    backgroundColor: string,
    mimeType: 'image/png' | 'image/jpeg',
    encodeQuality: number
  ): Promise<Blob> {
    let canvas: HTMLCanvasElement | null = null;
    try {
      if (typeof document !== 'undefined') {
        canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
      } else if (typeof OffscreenCanvas !== 'undefined') {
        canvas = new OffscreenCanvas(targetW, targetH) as any;
      } else {
        throw new Error('Canvas rendering environment not available.');
      }

      const ctx = canvas!.getContext('2d');
      if (!ctx) throw new Error('Could not get 2D canvas context.');

      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, targetW, targetH);

      ctx.save();
      ctx.translate(targetW / 2, targetH / 2);

      if (manualDeg !== 0) {
        ctx.rotate((manualDeg * Math.PI) / 180);
      }
      if (applyFlip) {
        ctx.scale(-1, 1);
      }
      if (exifDeg !== 0) {
        ctx.rotate((exifDeg * Math.PI) / 180);
      }

      const drawW = isBitmapRotated90or270 ? targetH : targetW;
      const drawH = isBitmapRotated90or270 ? targetW : targetH;
      ctx.drawImage(imgBitmap, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      const blob = await this.canvasToBlob(canvas!, mimeType, encodeQuality);
      if (!blob || blob.size === 0) {
        throw new Error('Failed to encode non-empty raster image.');
      }
      return blob;
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  }

  private throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new DOMException('Operation aborted by user.', 'AbortError');
    }
  }

  private applyDocumentMetadata(doc: PDFDocument, title: string, options: JpgToPdfOptions): void {
    doc.setTitle(title);
    if (options.pdfAuthor && options.pdfAuthor.trim()) {
      doc.setAuthor(options.pdfAuthor.trim());
    }
    doc.setCreator('PDFTailor');
    doc.setProducer('PDFTailor');
  }

  private pushClampedWarningIfNeeded(
    warnings: Array<{ fileName: string; reason: string }>,
    fileName: string,
    layout: ComputedPageLayout
  ): void {
    if (layout.clampedDueToPdfLimit) {
      warnings.push({
        fileName,
        reason: 'Image dimensions exceeded PDF 200-inch limit (14,400 pt) and were proportionally scaled down.'
      });
    }
  }

  private async loadImageBitmap(file: File): Promise<{ bitmap: ImageBitmap; alreadyOrientedByBrowser: boolean }> {
    if (typeof createImageBitmap !== 'undefined') {
      try {
        // Explicit imageOrientation: 'none' prevents browsers from pre-rotating EXIF before our own transform
        const bitmap = await createImageBitmap(file, { imageOrientation: 'none' } as ImageBitmapOptions);
        return { bitmap, alreadyOrientedByBrowser: false };
      } catch {
        try {
          const bitmap = await createImageBitmap(file);
          return { bitmap, alreadyOrientedByBrowser: true };
        } catch {
          // Fallback to HTMLImageElement below
        }
      }
    }

    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ bitmap: img as any, alreadyOrientedByBrowser: true });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Failed to decode image in browser.'));
      };
      img.src = url;
    });
  }

  private getInverseExifTransform(exifOrientation: number): { rotDeg: number; flipX: boolean } {
    switch (exifOrientation) {
      case 2:
        return { rotDeg: 0, flipX: true };
      case 3:
        return { rotDeg: 180, flipX: false };
      case 4:
        return { rotDeg: 180, flipX: true };
      case 5:
        return { rotDeg: 90, flipX: true };
      case 6:
        return { rotDeg: 270, flipX: false };
      case 7:
        return { rotDeg: 270, flipX: true };
      case 8:
        return { rotDeg: 90, flipX: false };
      default:
        return { rotDeg: 0, flipX: false };
    }
  }

  private yieldToMainThread(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  private stripDocumentExtension(name: string): string {
    return name.replace(/\.(pdf|zip)$/i, '').trim();
  }

  private canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
    if ('convertToBlob' in canvas) {
      return (canvas as any).convertToBlob({ type, quality });
    }
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to convert canvas to blob.'));
        },
        type,
        quality
      );
    });
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    let cleanHex = hex.replace('#', '').trim();
    if (cleanHex.length === 3) {
      cleanHex = cleanHex
        .split('')
        .map((c) => c + c)
        .join('');
    }
    if (cleanHex.length !== 6) {
      return { r: 1, g: 1, b: 1 };
    }
    return {
      r: parseInt(cleanHex.slice(0, 2), 16) / 255,
      g: parseInt(cleanHex.slice(2, 4), 16) / 255,
      b: parseInt(cleanHex.slice(4, 6), 16) / 255
    };
  }

  private sanitizeFileName(name: string): string {
    return name
      .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
      .replace(/\.\./g, '_')
      .trim()
      .slice(0, 100);
  }

  private stripExtension(name: string): string {
    const idx = name.lastIndexOf('.');
    return idx > 0 ? name.slice(0, idx) : name;
  }
}
