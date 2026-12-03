import { Injectable } from '@angular/core';
import {
  ComputedPageLayout,
  JpgToPdfImageItem,
  JpgToPdfOptions,
  MeasurementUnit,
  PageSizeOption
} from './jpg-to-pdf.models';

export const MM_TO_PT = 72 / 25.4; // 2.834645669291339 pt per mm
export const INCH_TO_PT = 72;
export const MAX_PDF_PAGE_DIM_PT = 14400; // PDF 1.7 specification limit (200 inches)

export interface MiniPreviewStyle {
  pageContainer: {
    width: string;
    height: string;
    aspectRatio: string;
    backgroundColor: string;
  };
  marginBox: {
    top: string;
    right: string;
    bottom: string;
    left: string;
  };
  imageWrapper: {
    position: 'absolute';
    left: string;
    top: string;
    width: string;
    height: string;
    overflow: 'hidden';
  };
  imageElement: {
    position?: 'static' | 'absolute';
    left?: string;
    top?: string;
    width: string;
    height: string;
    maxWidth?: string;
    objectFit: 'contain' | 'cover' | 'scale-down' | 'fill';
    objectPosition: string;
    transform: string;
  };
}

export interface OptionsValidationErrors {
  customPageWidthError?: string;
  customPageHeightError?: string;
  customMarginError?: string;
  backgroundColorError?: string;
  hasErrors: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class PageLayoutService {
  /**
   * Computes the exact geometric layout in PDF points for a single image item.
   */
  computeLayout(item: JpgToPdfImageItem, options: JpgToPdfOptions): ComputedPageLayout {
    // 1. Determine effective image rotation and dimensions
    const {
      effectiveRotationDeg,
      exifRotationDeg,
      manualRotationDeg,
      needsHorizontalFlip
    } = this.calculateEffectiveRotation(item, options);
    const isRotated90or270 = effectiveRotationDeg === 90 || effectiveRotationDeg === 270;

    const naturalWidthPx = isRotated90or270 ? item.probe.heightPx : item.probe.widthPx;
    const naturalHeightPx = isRotated90or270 ? item.probe.widthPx : item.probe.heightPx;

    // 2. Determine DPI (respect full practical scanner/print range and anisotropic Y DPI if present)
    const { dpiX, dpiY } = this.resolveDpiPair(item, options);

    // Natural dimensions in points at image DPI
    const imageNaturalWidthPt = (naturalWidthPx / dpiX) * 72;
    const imageNaturalHeightPt = (naturalHeightPx / dpiY) * 72;

    // 3. Compute Margin in Points
    const marginPt = this.resolveMarginPt(options);

    // 4. Calculate Base Page Dimensions
    let pageWidthPt: number;
    let pageHeightPt: number;
    let clampedDueToPdfLimit = false;
    let limitScaleFactor = 1;

    if (options.pageSize === 'same-as-image') {
      // Page size equals image natural size + margins on every side
      pageWidthPt = imageNaturalWidthPt + marginPt * 2;
      pageHeightPt = imageNaturalHeightPt + marginPt * 2;
    } else {
      const standard = this.getStandardPageDimensionsPt(options.pageSize, options);
      const baseW = standard.width;
      const baseH = standard.height;

      // Orientation adjustment
      let isTargetLandscape = false;
      if (options.orientation === 'auto') {
        isTargetLandscape = naturalWidthPx > naturalHeightPx;
      } else if (options.orientation === 'landscape') {
        isTargetLandscape = true;
      } else {
        isTargetLandscape = false;
      }

      if (isTargetLandscape) {
        pageWidthPt = Math.max(baseW, baseH);
        pageHeightPt = Math.min(baseW, baseH);
      } else {
        pageWidthPt = Math.min(baseW, baseH);
        pageHeightPt = Math.max(baseW, baseH);
      }
    }

    // 5. Clamp to 14,400 points PDF limit if exceeded
    if (pageWidthPt > MAX_PDF_PAGE_DIM_PT || pageHeightPt > MAX_PDF_PAGE_DIM_PT) {
      clampedDueToPdfLimit = true;
      const maxDim = Math.max(pageWidthPt, pageHeightPt);
      limitScaleFactor = MAX_PDF_PAGE_DIM_PT / maxDim;
      pageWidthPt *= limitScaleFactor;
      pageHeightPt *= limitScaleFactor;
    }

    // 6. Compute Safe Margins (preserve exact image box on 'same-as-image', and keep uniform margins on fixed sizes)
    let safeMargin: number;
    if (options.pageSize === 'same-as-image') {
      const scaledMargin = marginPt * limitScaleFactor;
      const maxForPage = Math.min((pageWidthPt - 1) / 2, (pageHeightPt - 1) / 2);
      safeMargin = Math.max(0, Math.min(scaledMargin, maxForPage));
    } else {
      const maxUniformMargin = Math.min(pageWidthPt * 0.4, pageHeightPt * 0.4);
      safeMargin = Math.max(0, Math.min(marginPt, maxUniformMargin));
    }

    const marginLeftPt = safeMargin;
    const marginRightPt = safeMargin;
    const marginTopPt = safeMargin;
    const marginBottomPt = safeMargin;

    const contentBoxWidthPt = Math.max(1, pageWidthPt - marginLeftPt - marginRightPt);
    const contentBoxHeightPt = Math.max(1, pageHeightPt - marginTopPt - marginBottomPt);

    // 7. Calculate Image Placement inside Content Box
    let drawWidthPt = contentBoxWidthPt;
    let drawHeightPt = contentBoxHeightPt;
    let isClipped = false;
    let clipXPt: number | undefined;
    let clipYPt: number | undefined;
    let clipWidthPt: number | undefined;
    let clipHeightPt: number | undefined;

    const imgAspect = naturalWidthPx / naturalHeightPx;
    const boxAspect = contentBoxWidthPt / contentBoxHeightPt;

    if (options.fit === 'fit') {
      if (imgAspect > boxAspect) {
        // Image is wider than box -> fit width
        drawWidthPt = contentBoxWidthPt;
        drawHeightPt = contentBoxWidthPt / imgAspect;
      } else {
        // Image is taller than box -> fit height
        drawHeightPt = contentBoxHeightPt;
        drawWidthPt = contentBoxHeightPt * imgAspect;
      }
    } else if (options.fit === 'fill') {
      // Cover the content box (or page if no margin)
      if (imgAspect > boxAspect) {
        // Fill height, crop sides
        drawHeightPt = contentBoxHeightPt;
        drawWidthPt = contentBoxHeightPt * imgAspect;
      } else {
        // Fill width, crop top/bottom
        drawWidthPt = contentBoxWidthPt;
        drawHeightPt = contentBoxWidthPt / imgAspect;
      }
      isClipped = true;
      clipXPt = marginLeftPt;
      clipYPt = marginBottomPt;
      clipWidthPt = contentBoxWidthPt;
      clipHeightPt = contentBoxHeightPt;
    } else if (options.fit === 'stretch') {
      // Fill entire content box independently on X and Y
      drawWidthPt = contentBoxWidthPt;
      drawHeightPt = contentBoxHeightPt;
    } else {
      // 'original': 1:1 at DPI, scaled down only if larger than content box
      let origW = imageNaturalWidthPt;
      let origH = imageNaturalHeightPt;
      if (origW > contentBoxWidthPt || origH > contentBoxHeightPt) {
        const scale = Math.min(contentBoxWidthPt / origW, contentBoxHeightPt / origH);
        origW *= scale;
        origH *= scale;
      }
      drawWidthPt = origW;
      drawHeightPt = origH;
    }

    // Alignment: Center horizontally
    const drawXPt = marginLeftPt + (contentBoxWidthPt - drawWidthPt) / 2;

    // Alignment: Vertical (Center or Top)
    // Note: PDF coordinate system has Y=0 at bottom!
    let drawYPt: number;
    if (options.alignment === 'top') {
      // Top of image coincides with top of content box
      drawYPt = pageHeightPt - marginTopPt - drawHeightPt;
    } else {
      // Center vertically in content box
      drawYPt = marginBottomPt + (contentBoxHeightPt - drawHeightPt) / 2;
    }

    return {
      pageWidthPt,
      pageHeightPt,
      isLandscape: pageWidthPt > pageHeightPt,
      marginLeftPt,
      marginRightPt,
      marginTopPt,
      marginBottomPt,
      contentBoxWidthPt,
      contentBoxHeightPt,
      drawXPt,
      drawYPt,
      drawWidthPt,
      drawHeightPt,
      isClipped,
      clipXPt,
      clipYPt,
      clipWidthPt,
      clipHeightPt,
      effectiveRotationDeg,
      exifRotationDeg,
      manualRotationDeg,
      needsHorizontalFlip,
      clampedDueToPdfLimit
    };
  }

  /**
   * Validates sidebar numeric & color inputs and returns user-facing field messages.
   */
  validateOptions(options: JpgToPdfOptions): OptionsValidationErrors {
    const errors: OptionsValidationErrors = { hasErrors: false };

    if (options.pageSize === 'custom') {
      const w = Number(options.customPageWidth);
      const h = Number(options.customPageHeight);
      const unit = options.customPageUnit;
      const minVal = unit === 'mm' ? 4 : unit === 'in' ? 0.2 : 10;
      const maxVal = unit === 'mm' ? 5080 : unit === 'in' ? 200 : MAX_PDF_PAGE_DIM_PT;

      if (
        options.customPageWidth === null ||
        options.customPageWidth === undefined ||
        String(options.customPageWidth).trim() === '' ||
        !Number.isFinite(w) ||
        w <= 0
      ) {
        errors.customPageWidthError = 'Width must be greater than 0.';
      } else if (w < minVal || w > maxVal) {
        errors.customPageWidthError = `Width must be ${minVal}–${maxVal} ${unit}.`;
      }

      if (
        options.customPageHeight === null ||
        options.customPageHeight === undefined ||
        String(options.customPageHeight).trim() === '' ||
        !Number.isFinite(h) ||
        h <= 0
      ) {
        errors.customPageHeightError = 'Height must be greater than 0.';
      } else if (h < minVal || h > maxVal) {
        errors.customPageHeightError = `Height must be ${minVal}–${maxVal} ${unit}.`;
      }
    }

    if (options.margin === 'custom') {
      const m = Number(options.customMarginValue);
      const unit = options.customMarginUnit;
      const maxMargin = unit === 'mm' ? 1270 : unit === 'in' ? 50 : 3600;
      if (
        options.customMarginValue === null ||
        options.customMarginValue === undefined ||
        String(options.customMarginValue).trim() === '' ||
        !Number.isFinite(m) ||
        m < 0
      ) {
        errors.customMarginError = 'Margin must be 0 or greater.';
      } else if (m > maxMargin) {
        errors.customMarginError = `Max margin is ${maxMargin} ${unit}.`;
      }
    }

    if (!options.backgroundColor || !options.backgroundColor.trim() || !this.isValidHexColor(options.backgroundColor)) {
      errors.backgroundColorError = 'Enter a hex colour like #ffffff.';
    }

    errors.hasErrors = Boolean(
      errors.customPageWidthError ||
        errors.customPageHeightError ||
        errors.customMarginError ||
        errors.backgroundColorError
    );
    return errors;
  }

  normalizeHexColor(raw: string | null | undefined, fallback = '#ffffff'): string {
    if (!raw) return fallback;
    let clean = raw.trim();
    if (!clean.startsWith('#')) {
      clean = `#${clean}`;
    }
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
      return clean.toLowerCase();
    }
    if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
      return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`.toLowerCase();
    }
    return fallback;
  }

  isValidHexColor(raw: string | null | undefined): boolean {
    if (!raw) return false;
    return /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw.trim());
  }

  /**
   * Generates CSS styles for the live card preview.
   * Matches the computed PDF layout 1:1 visually (including margin clipping & 90/270° rotation).
   */
  computeMiniPreviewStyle(layout: ComputedPageLayout, options: JpgToPdfOptions): MiniPreviewStyle {
    const {
      pageWidthPt,
      pageHeightPt,
      marginLeftPt,
      marginRightPt,
      marginTopPt,
      marginBottomPt,
      contentBoxWidthPt,
      contentBoxHeightPt
    } = layout;

    const leftPct = (marginLeftPt / pageWidthPt) * 100;
    const rightPct = (marginRightPt / pageWidthPt) * 100;
    const topPct = (marginTopPt / pageHeightPt) * 100;
    const bottomPct = (marginBottomPt / pageHeightPt) * 100;

    // Position image relative to the margin/content clip box so 'fill' mode clips cleanly at margins
    const safeContentW = Math.max(1, contentBoxWidthPt);
    const safeContentH = Math.max(1, contentBoxHeightPt);

    const imgLeftPct = ((layout.drawXPt - marginLeftPt) / safeContentW) * 100;
    const imgWidthPct = (layout.drawWidthPt / safeContentW) * 100;

    const contentTopOriginPt = pageHeightPt - marginTopPt;
    const imgTopPtInContent = contentTopOriginPt - (layout.drawYPt + layout.drawHeightPt);
    const imgTopPct = (imgTopPtInContent / safeContentH) * 100;
    const imgHeightPct = (layout.drawHeightPt / safeContentH) * 100;

    let objectFit: 'contain' | 'cover' | 'scale-down' | 'fill' = 'contain';
    if (options.fit === 'fill') {
      objectFit = 'cover';
    } else if (options.fit === 'stretch') {
      objectFit = 'fill';
    } else if (options.fit === 'original') {
      objectFit = 'scale-down';
    }

    const objectPosition = options.alignment === 'top' ? 'center top' : 'center center';

    const exifDeg = layout.exifRotationDeg ?? (layout.needsHorizontalFlip ? 0 : layout.effectiveRotationDeg);
    const manualDeg = layout.manualRotationDeg ?? 0;
    const rotTransform = layout.needsHorizontalFlip
      ? `rotate(${manualDeg}deg) scaleX(-1) rotate(${exifDeg}deg)`.trim()
      : layout.effectiveRotationDeg !== 0
        ? `rotate(${layout.effectiveRotationDeg}deg)`
        : 'none';

    const maxPreviewW = 236;
    const maxPreviewH = 268;
    const previewScale = Math.min(maxPreviewW / pageWidthPt, maxPreviewH / pageHeightPt);
    const previewWidthPx = Math.max(24, Math.round(pageWidthPt * previewScale));
    const previewHeightPx = Math.max(24, Math.round(pageHeightPt * previewScale));

    const isRot90or270 = layout.effectiveRotationDeg === 90 || layout.effectiveRotationDeg === 270;
    const wrapperPxW = Math.max(8, previewWidthPx * (layout.drawWidthPt / pageWidthPt));
    const wrapperPxH = Math.max(8, previewHeightPx * (layout.drawHeightPt / pageHeightPt));

    const imageElement: MiniPreviewStyle['imageElement'] = isRot90or270
      ? {
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: `${wrapperPxH.toFixed(1)}px`,
          height: `${wrapperPxW.toFixed(1)}px`,
          maxWidth: 'none',
          objectFit: 'fill',
          objectPosition: 'center center',
          transform: rotTransform === 'none' ? 'translate(-50%, -50%)' : `translate(-50%, -50%) ${rotTransform}`
        }
      : {
          position: 'static',
          width: '100%',
          height: '100%',
          maxWidth: '100%',
          objectFit,
          objectPosition,
          transform: rotTransform
        };

    return {
      pageContainer: {
        width: `${previewWidthPx}px`,
        height: `${previewHeightPx}px`,
        aspectRatio: `${pageWidthPt} / ${pageHeightPt}`,
        backgroundColor: this.normalizeHexColor(options.backgroundColor, '#ffffff')
      },
      marginBox: {
        top: `${topPct}%`,
        right: `${rightPct}%`,
        bottom: `${bottomPct}%`,
        left: `${leftPct}%`
      },
      imageWrapper: {
        position: 'absolute',
        left: `${imgLeftPct}%`,
        top: `${imgTopPct}%`,
        width: `${imgWidthPct}%`,
        height: `${imgHeightPct}%`,
        overflow: 'hidden'
      },
      imageElement
    };
  }

  /**
   * Estimates total output PDF size in bytes based on input items and quality setting.
   */
  estimateTotalSize(items: JpgToPdfImageItem[], options: JpgToPdfOptions): number {
    let totalBytes = 0;
    for (const item of items) {
      const srcSize = item.sizeBytes;
      if (options.quality === 'original') {
        if (item.probe.format === 'jpeg') {
          // Direct lossless DCT embed: ~file size + 2KB PDF object overhead
          totalBytes += srcSize + 2048;
        } else {
          // Non-JPEG is re-encoded as JPEG 0.92: ~60-80% of uncompressed raw
          const rawBytes = item.probe.widthPx * item.probe.heightPx * 3;
          totalBytes += Math.min(srcSize, rawBytes * 0.15) + 2048;
        }
      } else if (options.quality === 'optimised') {
        // Downsample to 200 DPI and JPEG 0.85
        totalBytes += Math.min(srcSize * 0.6, 600 * 1024) + 2048;
      } else {
        // 'small': Downsample to 150 DPI and JPEG 0.70
        totalBytes += Math.min(srcSize * 0.35, 300 * 1024) + 2048;
      }
    }
    // PDF document dictionary and xref overhead
    return Math.round(totalBytes + items.length * 512 + 4096);
  }

  /**
   * Formats estimated bytes into a human-readable string (e.g., "≈ 3.4 MB").
   */
  formatEstimatedSize(bytes: number): string {
    if (bytes < 1024) return `≈ ${bytes} B`;
    if (bytes < 1024 * 1024) return `≈ ${(bytes / 1024).toFixed(0)} KB`;
    return `≈ ${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private resolveDpiPair(item: JpgToPdfImageItem, options: JpgToPdfOptions): { dpiX: number; dpiY: number } {
    const fallback = options.dpiFallback || 96;
    if (!item.probe.hasDpi) {
      return { dpiX: fallback, dpiY: fallback };
    }
    const rawX = item.probe.dpiX;
    const rawY = item.probe.dpiY;
    const dpiX = rawX >= 24 && rawX <= 2400 ? rawX : fallback;
    const dpiY = rawY >= 24 && rawY <= 2400 ? rawY : dpiX;
    return { dpiX, dpiY };
  }

  private resolveMarginPt(options: JpgToPdfOptions): number {
    switch (options.margin) {
      case 'none':
        return 0;
      case 'small':
        return 10 * MM_TO_PT; // 10 mm ≈ 28.35 pt
      case 'big':
        return 20 * MM_TO_PT; // 20 mm ≈ 56.69 pt
      case 'custom':
        return this.toPt(options.customMarginValue, options.customMarginUnit);
      default:
        return 0;
    }
  }

  private getStandardPageDimensionsPt(
    pageSize: PageSizeOption,
    options: JpgToPdfOptions
  ): { width: number; height: number } {
    switch (pageSize) {
      case 'a4':
        return { width: 210 * MM_TO_PT, height: 297 * MM_TO_PT }; // 595.28 x 841.89
      case 'a3':
        return { width: 297 * MM_TO_PT, height: 420 * MM_TO_PT }; // 841.89 x 1190.55
      case 'a5':
        return { width: 148 * MM_TO_PT, height: 210 * MM_TO_PT }; // 419.53 x 595.28
      case 'letter':
        return { width: 8.5 * INCH_TO_PT, height: 11 * INCH_TO_PT }; // 612 x 792
      case 'legal':
        return { width: 8.5 * INCH_TO_PT, height: 14 * INCH_TO_PT }; // 612 x 1008
      case 'tabloid':
        return { width: 11 * INCH_TO_PT, height: 17 * INCH_TO_PT }; // 792 x 1224
      case 'custom': {
        const w = Math.max(10, this.toPt(options.customPageWidth, options.customPageUnit));
        const h = Math.max(10, this.toPt(options.customPageHeight, options.customPageUnit));
        return { width: w, height: h };
      }
      default:
        return { width: 210 * MM_TO_PT, height: 297 * MM_TO_PT };
    }
  }

  private toPt(value: number, unit: MeasurementUnit): number {
    const val = isNaN(value) ? 0 : Math.max(0, value);
    switch (unit) {
      case 'mm':
        return val * MM_TO_PT;
      case 'in':
        return val * INCH_TO_PT;
      case 'pt':
        return val;
      default:
        return val * MM_TO_PT;
    }
  }

  private calculateEffectiveRotation(
    item: JpgToPdfImageItem,
    options: JpgToPdfOptions
  ): {
    effectiveRotationDeg: number;
    exifRotationDeg: number;
    manualRotationDeg: number;
    needsHorizontalFlip: boolean;
  } {
    let exifDeg = 0;
    let needsHorizontalFlip = false;

    if (options.fixExifRotation && item.probe.exifOrientation > 1) {
      switch (item.probe.exifOrientation) {
        case 2:
          needsHorizontalFlip = true;
          break;
        case 3:
          exifDeg = 180;
          break;
        case 4:
          exifDeg = 180;
          needsHorizontalFlip = true;
          break;
        case 5:
          exifDeg = 90;
          needsHorizontalFlip = true;
          break;
        case 6:
          exifDeg = 90;
          break;
        case 7:
          exifDeg = 270;
          needsHorizontalFlip = true;
          break;
        case 8:
          exifDeg = 270;
          break;
      }
    }

    const manualDeg = (((item.manualRotationDeg || 0) % 360) + 360) % 360;
    const effectiveRotationDeg = (exifDeg + manualDeg) % 360;

    return {
      effectiveRotationDeg,
      exifRotationDeg: exifDeg,
      manualRotationDeg: manualDeg,
      needsHorizontalFlip
    };
  }
}

