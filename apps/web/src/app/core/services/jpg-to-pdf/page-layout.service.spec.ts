import { TestBed } from '@angular/core/testing';
import { PageLayoutService, MM_TO_PT } from './page-layout.service';
import { JpgToPdfImageItem, JpgToPdfOptions } from './jpg-to-pdf.models';

describe('PageLayoutService', () => {
  let service: PageLayoutService;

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
    pdfTitle: '',
    pdfAuthor: '',
    dpiFallback: 96
  };

  const sampleImageItem: JpgToPdfImageItem = {
    id: 'img-1',
    file: new File([], 'sample.jpg'),
    name: 'sample.jpg',
    sizeBytes: 150000,
    thumbnailUrl: 'blob:sample',
    probe: {
      isValid: true,
      format: 'jpeg',
      widthPx: 800,
      heightPx: 600,
      dpiX: 96,
      dpiY: 96,
      hasDpi: true,
      exifOrientation: 1,
      colorComponents: 3,
      megapixels: 0.48
    },
    manualRotationDeg: 0
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [PageLayoutService]
    });
    service = TestBed.inject(PageLayoutService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should compute exact dimensions for "same-as-image" at 96 DPI with no margins', () => {
    // 800px / 96 * 72 = 600 pt
    // 600px / 96 * 72 = 450 pt
    const layout = service.computeLayout(sampleImageItem, defaultOptions);
    expect(layout.pageWidthPt).toBeCloseTo(600, 1);
    expect(layout.pageHeightPt).toBeCloseTo(450, 1);
    expect(layout.isLandscape).toBe(true);
    expect(layout.drawWidthPt).toBeCloseTo(600, 1);
    expect(layout.drawHeightPt).toBeCloseTo(450, 1);
    expect(layout.drawXPt).toBeCloseTo(0, 1);
    expect(layout.drawYPt).toBeCloseTo(0, 1);
    expect(layout.isClipped).toBe(false);
  });

  it('should expand page dimensions when margin is applied to "same-as-image"', () => {
    const optsWithMargin: JpgToPdfOptions = {
      ...defaultOptions,
      margin: 'small' // 10mm ≈ 28.35 pt
    };
    const layout = service.computeLayout(sampleImageItem, optsWithMargin);
    const expectedMargin = 10 * MM_TO_PT;
    expect(layout.pageWidthPt).toBeCloseTo(600 + expectedMargin * 2, 1);
    expect(layout.pageHeightPt).toBeCloseTo(450 + expectedMargin * 2, 1);
    expect(layout.marginLeftPt).toBeCloseTo(expectedMargin, 1);
    expect(layout.drawWidthPt).toBeCloseTo(600, 1);
    expect(layout.drawHeightPt).toBeCloseTo(450, 1);
  });

  it('should correctly layout A4 page with portrait orientation', () => {
    const a4Options: JpgToPdfOptions = {
      ...defaultOptions,
      pageSize: 'a4',
      orientation: 'portrait',
      margin: 'none',
      fit: 'fit'
    };
    const layout = service.computeLayout(sampleImageItem, a4Options);
    // A4 portrait: 595.28 x 841.89 pt
    expect(layout.pageWidthPt).toBeCloseTo(595.28, 0.5);
    expect(layout.pageHeightPt).toBeCloseTo(841.89, 0.5);
    expect(layout.isLandscape).toBe(false);

    // Image aspect is 800/600 = 4/3. Fits width (595.28), height = 595.28 / (4/3) = 446.46
    expect(layout.drawWidthPt).toBeCloseTo(595.28, 0.5);
    expect(layout.drawHeightPt).toBeCloseTo(446.46, 0.5);
    // Vertically centered in A4 page
    const expectedY = (841.89 - 446.46) / 2;
    expect(layout.drawYPt).toBeCloseTo(expectedY, 0.5);
  });

  it('should align image to top when alignment is set to "top"', () => {
    const topOptions: JpgToPdfOptions = {
      ...defaultOptions,
      pageSize: 'a4',
      orientation: 'portrait',
      margin: 'small',
      alignment: 'top',
      fit: 'fit'
    };
    const layout = service.computeLayout(sampleImageItem, topOptions);
    // Top of image should match pageHeight - marginTop
    const imageTopY = layout.drawYPt + layout.drawHeightPt;
    expect(imageTopY).toBeCloseTo(layout.pageHeightPt - layout.marginTopPt, 0.5);
  });

  it('should mark fill mode with clipping boundaries', () => {
    const fillOptions: JpgToPdfOptions = {
      ...defaultOptions,
      pageSize: 'a4',
      orientation: 'portrait',
      margin: 'none',
      fit: 'fill'
    };
    const layout = service.computeLayout(sampleImageItem, fillOptions);
    expect(layout.isClipped).toBe(true);
    expect(layout.clipWidthPt).toBeCloseTo(layout.pageWidthPt, 0.5);
    expect(layout.clipHeightPt).toBeCloseTo(layout.pageHeightPt, 0.5);
    // Height should be filled completely
    expect(layout.drawHeightPt).toBeCloseTo(layout.pageHeightPt, 0.5);
    // Width should exceed page width (cropped on sides)
    expect(layout.drawWidthPt).toBeGreaterThan(layout.pageWidthPt);
  });

  it('should clamp huge custom dimensions to PDF 14,400 pt limit', () => {
    const hugeOptions: JpgToPdfOptions = {
      ...defaultOptions,
      pageSize: 'custom',
      customPageWidth: 6000, // 6000 mm ≈ 17,007 pt (> 14400 pt)
      customPageHeight: 6000,
      customPageUnit: 'mm'
    };
    const layout = service.computeLayout(sampleImageItem, hugeOptions);
    expect(layout.clampedDueToPdfLimit).toBe(true);
    expect(layout.pageWidthPt).toBeLessThanOrEqual(14400);
    expect(layout.pageHeightPt).toBeLessThanOrEqual(14400);
  });

  it('should generate mini preview styles matching layout', () => {
    const layout = service.computeLayout(sampleImageItem, defaultOptions);
    const preview = service.computeMiniPreviewStyle(layout, defaultOptions);
    expect(preview.pageContainer.aspectRatio).toBe(`${layout.pageWidthPt} / ${layout.pageHeightPt}`);
    expect(preview.imageWrapper.left).toBe('0%');
    expect(preview.imageWrapper.top).toBe('0%');
    expect(preview.imageWrapper.width).toBe('100%');
  });

  it('should estimate output size for various quality levels', () => {
    const origSize = service.estimateTotalSize([sampleImageItem], { ...defaultOptions, quality: 'original' });
    const optSize = service.estimateTotalSize([sampleImageItem], { ...defaultOptions, quality: 'optimised' });
    const smallSize = service.estimateTotalSize([sampleImageItem], { ...defaultOptions, quality: 'small' });

    expect(origSize).toBeGreaterThan(optSize);
    expect(optSize).toBeGreaterThan(smallSize);
    expect(service.formatEstimatedSize(origSize)).toContain('≈');
  });

  it('should stretch image to full content box in stretch mode', () => {
    const stretchOpts: JpgToPdfOptions = {
      ...defaultOptions,
      pageSize: 'a4',
      orientation: 'portrait',
      margin: 'small',
      fit: 'stretch'
    };
    const layout = service.computeLayout(sampleImageItem, stretchOpts);
    expect(layout.isClipped).toBe(false);
    expect(layout.drawWidthPt).toBeCloseTo(layout.contentBoxWidthPt, 1);
    expect(layout.drawHeightPt).toBeCloseTo(layout.contentBoxHeightPt, 1);

    const preview = service.computeMiniPreviewStyle(layout, stretchOpts);
    expect(preview.imageElement.objectFit).toBe('fill');
  });

  it('should size rotated 90-deg mini preview image accurately without shrinking', () => {
    const rotatedItem: JpgToPdfImageItem = {
      ...sampleImageItem,
      manualRotationDeg: 90
    };
    const a4Opts: JpgToPdfOptions = {
      ...defaultOptions,
      pageSize: 'a4',
      orientation: 'portrait'
    };
    const layout = service.computeLayout(rotatedItem, a4Opts);
    expect(layout.effectiveRotationDeg).toBe(90);

    const preview = service.computeMiniPreviewStyle(layout, a4Opts);
    expect(preview.imageElement.position).toBe('absolute');
    expect(preview.imageElement.transform).toContain('translate(-50%, -50%) rotate(90deg)');
  });

  it('should validate invalid custom dimensions, margins, and hex colors', () => {
    const invalidCustom = service.validateOptions({
      ...defaultOptions,
      pageSize: 'custom',
      customPageWidth: -5,
      customPageHeight: 6000,
      margin: 'custom',
      customMarginValue: -2,
      backgroundColor: 'not-a-color'
    });

    expect(invalidCustom.hasErrors).toBe(true);
    expect(invalidCustom.customPageWidthError).toBeTruthy();
    expect(invalidCustom.customPageHeightError).toBeTruthy();
    expect(invalidCustom.customMarginError).toBeTruthy();
    expect(invalidCustom.backgroundColorError).toBeTruthy();
    expect(service.normalizeHexColor('abc')).toBe('#aabbcc');
    expect(service.normalizeHexColor('invalid', '#ffffff')).toBe('#ffffff');
  });

  it('should render enlarged preview dimensions and double margin inset for big (20mm) vs small (10mm)', () => {
    const baseOpts: JpgToPdfOptions = {
      ...defaultOptions,
      pageSize: 'a4',
      orientation: 'landscape'
    };
    const smallLayout = service.computeLayout(sampleImageItem, { ...baseOpts, margin: 'small' });
    const bigLayout = service.computeLayout(sampleImageItem, { ...baseOpts, margin: 'big' });

    expect(bigLayout.marginLeftPt).toBeCloseTo(smallLayout.marginLeftPt * 2, 1);
    expect(bigLayout.drawWidthPt).toBeLessThan(smallLayout.drawWidthPt);

    const smallPreview = service.computeMiniPreviewStyle(smallLayout, { ...baseOpts, margin: 'small' });
    const bigPreview = service.computeMiniPreviewStyle(bigLayout, { ...baseOpts, margin: 'big' });

    expect(parseInt(smallPreview.pageContainer.width, 10)).toBeGreaterThanOrEqual(220);
    expect(parseFloat(bigPreview.marginBox.left)).toBeCloseTo(parseFloat(smallPreview.marginBox.left) * 2, 1);
  });

  it('should honor 1200 DPI scans, preserve same-as-image boxes on large margins, clamp fixed margins uniformly, and reject empty background colors', () => {
    const highDpiItem: JpgToPdfImageItem = {
      ...sampleImageItem,
      probe: { ...sampleImageItem.probe, widthPx: 1200, heightPx: 1200, dpiX: 1200, dpiY: 1200, hasDpi: true }
    };
    const highDpiLayout = service.computeLayout(highDpiItem, defaultOptions);
    // 1200 px at 1200 DPI = 1 inch = 72 pt (must not silently fall back to 96 DPI = 900 pt)
    expect(highDpiLayout.pageWidthPt).toBeCloseTo(72, 1);
    expect(highDpiLayout.drawWidthPt).toBeCloseTo(72, 1);

    // Same-as-image with big custom margin keeps exact natural image size (200mm = ~566.93pt per side)
    const smallImgHugeMargin = service.computeLayout(highDpiItem, {
      ...defaultOptions,
      pageSize: 'same-as-image',
      margin: 'custom',
      customMarginValue: 200,
      customMarginUnit: 'mm'
    });
    expect(smallImgHugeMargin.drawWidthPt).toBeCloseTo(72, 1);
    expect(smallImgHugeMargin.marginLeftPt).toBeCloseTo(200 * MM_TO_PT, 1);

    // Fixed page size (A4) clamps excessive margins uniformly across X and Y
    const fixedClamped = service.computeLayout(sampleImageItem, {
      ...defaultOptions,
      pageSize: 'a4',
      orientation: 'portrait',
      margin: 'custom',
      customMarginValue: 150,
      customMarginUnit: 'mm'
    });
    expect(fixedClamped.marginLeftPt).toBeCloseTo(fixedClamped.marginTopPt, 1);

    // Empty backgroundColor must fail validation
    const emptyBg = service.validateOptions({ ...defaultOptions, backgroundColor: '' });
    expect(emptyBg.hasErrors).toBe(true);
    expect(emptyBg.backgroundColorError).toBeTruthy();
  });
});

