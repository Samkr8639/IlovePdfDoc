import { z } from 'zod';
import { SUPPORTED_OCR_LANGUAGES } from './edit-pdf-ocr';

const SUPPORTED_PPTX_OCR_CODES = new Set(SUPPORTED_OCR_LANGUAGES.map((l) => l.code));

export type PdfToPowerPointMode = 'no_ocr' | 'ocr';
export type PdfToPowerPointSlideSize = 'match_pdf' | 'widescreen_16_9';

export interface PdfToPowerPointOptions {
  mode: PdfToPowerPointMode;
  slideSize?: PdfToPowerPointSlideSize;
  ocrLanguage?: string;
}

export const PdfToPowerPointOptionsSchema = z.object({
  mode: z.enum(['no_ocr', 'ocr']).default('no_ocr'),
  slideSize: z.enum(['match_pdf', 'widescreen_16_9']).default('match_pdf'),
  ocrLanguage: z
    .string()
    .trim()
    .refine((val) => SUPPORTED_PPTX_OCR_CODES.has(val), {
      message: 'Unsupported OCR language code.'
    })
    .optional()
    .default('eng')
});

export interface ConvertedPowerPointFileItem {
  id: string;
  originalFilename: string;
  powerpointFilename: string;
  pptxFilename?: string;
  originalSizeBytes: number;
  powerpointSizeBytes: number;
  pptxSizeBytes?: number;
  formattedOriginalSize: string;
  formattedPowerpointSize: string;
  formattedPptxSize?: string;
  slideCount: number;
  modeUsed: PdfToPowerPointMode;
  slideSizeUsed: PdfToPowerPointSlideSize;
  downloadUrl: string;
  warnings: string[];
}

export interface PdfToPowerPointJobResponse {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  createdAt: number;
  expiresAt: number;
  mode: PdfToPowerPointMode;
  slideSize: PdfToPowerPointSlideSize;
  totalFiles: number;
  files: ConvertedPowerPointFileItem[];
  isZip: boolean;
  zipDownloadUrl?: string;
  warnings: string[];
}
