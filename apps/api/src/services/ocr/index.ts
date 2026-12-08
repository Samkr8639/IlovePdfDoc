import path from 'path';
import { createRequire } from 'module';
import { SUPPORTED_OCR_LANGUAGES } from '@paperflow/contracts';
import { AppError } from '../../middleware/errorHandler';
import { MAX_IMAGE_SIDE } from '../../utils/zlib-safe';

const nativeRequire = createRequire(__filename);
const ALLOWED_OCR_LANG_CODES = new Set(SUPPORTED_OCR_LANGUAGES.map((l) => l.code));
const MAX_OCR_CANVAS_SIDE = Math.min(MAX_IMAGE_SIDE, 8192);
const MAX_OCR_CANVAS_PIXELS = 33_554_432; // 32 MP

// Serialized worker pool + async mutex to prevent cross-request worker termination races
let activeWorker: any = null;
let activeWorkerLang = '';
let workerChain: Promise<void> = Promise.resolve();

function validateOcrLanguage(rawLang: string): string {
  const clean = (rawLang || 'eng').trim();
  const parts = clean.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 3 || !parts.every((p) => ALLOWED_OCR_LANG_CODES.has(p))) {
    throw new AppError(400, 'INVALID_OPTIONS', `Unsupported OCR language "${clean}".`);
  }
  return parts.join('+');
}

function withOcrMutex<T>(fn: () => Promise<T>): Promise<T> {
  const run = workerChain.then(fn, fn);
  workerChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function getPdfjs(): Promise<any> {
  const dynamicImport = new Function('specifier', 'return import(specifier)');
  return dynamicImport('pdfjs-dist/legacy/build/pdf.mjs');
}

export interface OcrTextLine {
  text: string;
  xPt: number;
  yPt: number;
  wPt: number;
  hPt: number;
  fontSizePt: number;
}

export interface OcrPageResult {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  pngBuffer: Buffer;
  lines: OcrTextLine[];
}

/**
 * Get or create a Tesseract OCR worker for the given allowlisted language.
 * Always called under `withOcrMutex` so concurrent requests never terminate an in-use worker.
 */
async function getOcrWorker(lang = 'eng'): Promise<any> {
  const safeLang = validateOcrLanguage(lang);
  if (activeWorker && activeWorkerLang === safeLang) {
    return activeWorker;
  }

  if (activeWorker) {
    try {
      await activeWorker.terminate();
    } catch {
      // Ignore termination errors during replacement
    }
    activeWorker = null;
    activeWorkerLang = '';
  }

  const Tesseract = require('tesseract.js');
  let workerError: Error | null = null;
  const worker = await Tesseract.createWorker(safeLang, 1, {
    cachePath: path.resolve(process.cwd(), '.tesseract-cache'),
    errorHandler: (err: unknown) => {
      workerError = err instanceof Error ? err : new Error(String(err));
    }
  });
  if (workerError) {
    try {
      await worker.terminate();
    } catch {
      // Ignore cleanup errors
    }
    throw workerError;
  }
  activeWorker = worker;
  activeWorkerLang = safeLang;
  return worker;
}

/**
 * Clean up active OCR worker pool on shutdown or test completion
 */
export async function terminateOcrPool(): Promise<void> {
  await withOcrMutex(async () => {
    if (activeWorker) {
      try {
        await activeWorker.terminate();
      } catch {
        // Ignore termination errors
      }
      activeWorker = null;
      activeWorkerLang = '';
    }
  });
}

/**
 * Render a single PDF page to a PNG Buffer at specified DPI (default 200),
 * clamping canvas pixel dimensions to prevent unbounded native allocations.
 */
export async function renderPdfPageToPng(
  pdfDoc: any,
  pageNumber: number,
  dpi = 200
): Promise<{ pngBuffer: Buffer; widthPt: number; heightPt: number; canvas?: any; ctx?: any }> {
  const page = await pdfDoc.getPage(pageNumber);
  const unscaledViewport = page.getViewport({ scale: 1 });
  const widthPt = unscaledViewport.width;
  const heightPt = unscaledViewport.height;

  let scale = Math.max(0.25, Math.min(8, dpi / 72));
  const rawWidth = Math.max(1, Math.round(widthPt * scale));
  const rawHeight = Math.max(1, Math.round(heightPt * scale));

  if (rawWidth > MAX_OCR_CANVAS_SIDE || rawHeight > MAX_OCR_CANVAS_SIDE) {
    scale *= Math.min(MAX_OCR_CANVAS_SIDE / rawWidth, MAX_OCR_CANVAS_SIDE / rawHeight);
  }
  const scaledWidth = Math.max(1, Math.round(widthPt * scale));
  const scaledHeight = Math.max(1, Math.round(heightPt * scale));
  if (scaledWidth * scaledHeight > MAX_OCR_CANVAS_PIXELS) {
    scale *= Math.sqrt(MAX_OCR_CANVAS_PIXELS / (scaledWidth * scaledHeight));
  }

  const viewport = page.getViewport({ scale });
  const canvasWidth = Math.max(1, Math.min(MAX_OCR_CANVAS_SIDE, Math.round(viewport.width)));
  const canvasHeight = Math.max(1, Math.min(MAX_OCR_CANVAS_SIDE, Math.round(viewport.height)));

  if (canvasWidth * canvasHeight > MAX_OCR_CANVAS_PIXELS) {
    throw new AppError(413, 'FILE_TOO_COMPLEX', 'Rendered OCR page exceeds maximum safe pixel ceiling.');
  }

  const { createCanvas } = require('@napi-rs/canvas');
  const canvas = createCanvas(canvasWidth, canvasHeight);
  const ctx = canvas.getContext('2d');

  // Fill canvas with white background before rendering
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  await page.render({ canvasContext: ctx, viewport }).promise;
  const pngBuffer = canvas.toBuffer('image/png');

  if (typeof page.cleanup === 'function') {
    page.cleanup();
  }

  return { pngBuffer, widthPt, heightPt, canvas, ctx };
}

/**
 * Execute OCR on an image buffer and extract line bounding boxes converted to PDF points.
 * Serialized behind a worker mutex to prevent concurrent language switches terminating in-flight jobs.
 */
export async function performOcrOnImage(
  pngBuffer: Buffer,
  lang = 'eng',
  dpi = 200,
  timeoutMs = 30000
): Promise<OcrTextLine[]> {
  const safeLang = validateOcrLanguage(lang);

  return withOcrMutex(async () => {
    const res = await recognizeInternal(pngBuffer, safeLang, {}, timeoutMs);
    const lines: OcrTextLine[] = [];
    const scaleToPoints = 72 / dpi;

    const blocks = res?.data?.blocks || [];
    for (const block of blocks) {
      const paragraphs = block.paragraphs || [];
      for (const p of paragraphs) {
        const pLines = p.lines || [];
        for (const l of pLines) {
          const text = (l.text || '').trim();
          if (!text) continue;

          const bbox = l.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 };
          const wPx = Math.max(1, bbox.x1 - bbox.x0);
          const hPx = Math.max(1, bbox.y1 - bbox.y0);

          const xPt = bbox.x0 * scaleToPoints;
          const yPt = bbox.y0 * scaleToPoints;
          const wPt = wPx * scaleToPoints;
          const hPt = hPx * scaleToPoints;
          const fontSizePt = Math.max(6, Math.min(72, Math.round(hPt * 0.85)));

          lines.push({
            text,
            xPt,
            yPt,
            wPt,
            hPt,
            fontSizePt
          });
        }
      }
    }
    return lines;
  });
}

async function recognizeInternal(
  imageBuffer: Buffer,
  safeLang: string,
  recognizeOptions: Record<string, unknown>,
  timeoutMs: number,
  abortSignal?: AbortSignal
): Promise<any> {
  if (abortSignal?.aborted) {
    throw new Error('OCR job was cancelled by user');
  }
  const worker = await getOcrWorker(safeLang);
  let timedOutOrAborted = false;

  const ocrPromise = worker.recognize(imageBuffer, recognizeOptions, { blocks: true });
  // Attach no-op rejection handler so timeout/abort winning Promise.race cannot cause an unhandled rejection later.
  const settledOcrPromise = ocrPromise.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOutOrAborted = true;
      reject(new Error(`OCR processing timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    onAbort = () => {
      timedOutOrAborted = true;
      if (timer) clearTimeout(timer);
      reject(new Error('OCR job was cancelled by user'));
    };
    if (abortSignal) {
      abortSignal.addEventListener('abort', onAbort, { once: true });
    }
  });

  try {
    return await Promise.race([ocrPromise, timeoutPromise]);
  } catch (err) {
    // Terminate & clear cached worker on timeout, abort, OR unexpected worker failure so a wedged worker is never reused.
    if ((timedOutOrAborted || activeWorker === worker) && activeWorker) {
      const wedgedWorker = activeWorker;
      activeWorker = null;
      activeWorkerLang = '';
      let termTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          Promise.resolve(wedgedWorker.terminate()),
          new Promise<void>((resolve) => {
            termTimer = setTimeout(resolve, 3000);
          })
        ]);
      } catch {
        // ignore cleanup errors
      } finally {
        if (termTimer) clearTimeout(termTimer);
      }
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    if (abortSignal && onAbort) {
      abortSignal.removeEventListener('abort', onAbort);
    }
    void settledOcrPromise;
  }
}

/**
 * Serialized raw Tesseract recognition helper behind the global OCR mutex.
 */
export async function recognizeWithOcrPool(
  imageBuffer: Buffer,
  lang = 'eng',
  recognizeOptions: Record<string, unknown> = {},
  timeoutMs = 45000,
  abortSignal?: AbortSignal
): Promise<any> {
  const safeLang = validateOcrLanguage(lang);
  return withOcrMutex(() => recognizeInternal(imageBuffer, safeLang, recognizeOptions, timeoutMs, abortSignal));
}

/**
 * End-to-end OCR helper: extracts all pages of a PDF document up to maxPages
 */
export async function extractPdfWithOcr(
  pdfBuffer: Buffer,
  options: {
    lang?: string;
    dpi?: number;
    maxPages?: number;
    timeoutPerMs?: number;
  } = {}
): Promise<OcrPageResult[]> {
  const lang = options.lang || 'eng';
  const dpi = options.dpi || 200;
  const maxPages = options.maxPages || parseInt(process.env.MAX_OCR_PAGES || '10', 10);
  const timeoutMs = options.timeoutPerMs || 30000;

  const pdfjsLib = await getPdfjs();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBuffer),
    verbosity: 0,
    isEvalSupported: false
  });

  const pdfDoc = await loadingTask.promise;
  const totalPages = Math.min(pdfDoc.numPages, maxPages);
  const results: OcrPageResult[] = [];

  try {
    for (let p = 1; p <= totalPages; p++) {
      const { pngBuffer, widthPt, heightPt, canvas, ctx } = await renderPdfPageToPng(pdfDoc, p, dpi);
      let lines: OcrTextLine[] = [];
      try {
        lines = await performOcrOnImage(pngBuffer, lang, dpi, timeoutMs);
      } catch {
        // Fall back gracefully if OCR times out or fails on this page
        lines = [];
      }

      // Erase recognized text regions on the background canvas so the raster image
      // does not contain duplicate/ghosted text under the editable text boxes
      if (lines.length > 0 && ctx) {
        ctx.fillStyle = '#FFFFFF';
        const scaleToPx = dpi / 72;
        for (const line of lines) {
          const xPx = line.xPt * scaleToPx;
          const yPx = line.yPt * scaleToPx;
          const wPx = line.wPt * scaleToPx;
          const hPx = line.hPt * scaleToPx;
          // Whiten out the text area with a 2px margin
          ctx.fillRect(Math.max(0, xPx - 2), Math.max(0, yPx - 2), wPx + 4, hPx + 4);
        }
      }

      const cleanPngBuffer = canvas ? canvas.toBuffer('image/png') : pngBuffer;

      results.push({
        pageNumber: p,
        widthPt,
        heightPt,
        pngBuffer: cleanPngBuffer,
        lines
      });

      // Cooperative yield to keep event loop responsive
      await new Promise(resolve => setImmediate(resolve));
    }
  } finally {
    if (typeof pdfDoc.cleanup === 'function') {
      pdfDoc.cleanup();
    }
    if (typeof loadingTask.destroy === 'function') {
      loadingTask.destroy();
    }
  }

  return results;
}
