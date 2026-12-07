import { normalizeDocx } from './normalize-docx';
import { sanitizeOdfArchive, sanitizeRtfBuffer } from '../../utils/ooxml-security';
import * as path from 'path';
import { AppError } from '../../middleware/errorHandler';
import {
  checkLibreOffice,
  getSofficeBinary,
  formatBytes,
  runSofficeConversion
} from '../office-to-pdf';

export { checkLibreOffice, formatBytes, getSofficeBinary };

// ──────────────────────────────────────────────────────────────
// Input Validation
// ──────────────────────────────────────────────────────────────

export interface ValidatedWordFile {
  buffer: Buffer;
  originalname: string;
  extension: string;
}

const SUPPORTED_EXTENSIONS = new Set(['.doc', '.docx', '.odt', '.rtf']);
const SUPPORTED_MIMES = new Set([
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'text/rtf'
]);

export function validateWordFile(
  buffer: Buffer,
  originalname: string,
  mimetype?: string
): void {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'ZERO_BYTE_FILE', `The file '${originalname}' is empty.`);
  }

  const ext = path.extname(originalname).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE_TYPE',
      `Unsupported file type '${ext}'. Please upload a .doc, .docx, .odt, or .rtf file.`
    );
  }

  // Mime type is advisory — do not block on it since browsers report inconsistently
  if (mimetype && !SUPPORTED_MIMES.has(mimetype) && mimetype !== 'application/octet-stream') {
    // warn but allow through — LibreOffice is the real validator
  }

  // ZIP signature check for .docx / .odt (OOXML/ODF are both ZIP archives)
  if (ext === '.docx' || ext === '.odt') {
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new AppError(
        415,
        'INVALID_FILE_CONTENT',
        `The file '${originalname}' does not appear to be a valid ${ext.toUpperCase()} document.`
      );
    }
  }

  // OLE2 magic for .doc
  if (ext === '.doc') {
    if (
      buffer[0] !== 0xd0 || buffer[1] !== 0xcf ||
      buffer[2] !== 0x11 || buffer[3] !== 0xe0
    ) {
      throw new AppError(
        415,
        'INVALID_FILE_CONTENT',
        `The file '${originalname}' does not appear to be a valid .doc file.`
      );
    }
  }

  // RTF magic
  if (ext === '.rtf') {
    const start = buffer.subarray(0, 5).toString('ascii');
    if (!start.startsWith('{\\rtf')) {
      throw new AppError(
        415,
        'INVALID_FILE_CONTENT',
        `The file '${originalname}' does not appear to be a valid RTF document.`
      );
    }
  }
}

// ──────────────────────────────────────────────────────────────
// Conversion
// ──────────────────────────────────────────────────────────────

export interface ConversionResult {
  pdfBuffer: Buffer;
  pageCount: number;
  fontsSubstituted: string[];
  warnings: string[];
}

export interface ConversionOptions {
  output?: 'pdf' | 'pdfa';
  imageQuality?: 'standard' | 'smaller';
  embedBookmarks?: boolean;
  useTaggedPdf?: boolean;
  exportHyperlinks?: boolean;
}

export async function convertWordToPdf(
  buffer: Buffer,
  originalname: string,
  options: ConversionOptions = {},
  abortSignal?: AbortSignal
): Promise<ConversionResult> {
  const warnings: string[] = [];
  let fileBuffer = buffer;
  const ext = path.extname(originalname).toLowerCase() || '.docx';

  // Apply DOCX security & table fidelity normalizer (never silently fall back on malformed/bomb archives)
  if (ext === '.docx') {
    const norm = await normalizeDocx(fileBuffer, originalname);
    fileBuffer = norm.buffer;
    warnings.push(...norm.fixes.securityWarnings);
    if (norm.fixes.exactToAtLeast > 0 || (norm.fixes.framesNormalized && norm.fixes.framesNormalized > 0)) {
      warnings.push('Fixed-height table rows were adjusted so borders and shading display correctly.');
    }
  } else if (ext === '.odt') {
    fileBuffer = await sanitizeOdfArchive(fileBuffer, originalname, warnings);
  } else if (ext === '.rtf') {
    fileBuffer = sanitizeRtfBuffer(fileBuffer, warnings);
  }

  const filterString = options.output === 'pdfa'
    ? 'pdf:writer_pdf_Export:SelectPdfVersion=1'
    : 'pdf:writer_pdf_Export';

  const res = await runSofficeConversion(fileBuffer, ext, 'wtp', {
    profile: 'writer',
    filterString,
    abortSignal
  });

  return {
    pdfBuffer: res.pdfBuffer,
    pageCount: res.pageCount,
    fontsSubstituted: [],
    warnings: [...warnings, ...res.warnings]
  };
}
