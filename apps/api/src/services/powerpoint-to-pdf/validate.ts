import * as path from 'path';
import JSZip from 'jszip';
import { AppError } from '../../middleware/errorHandler';
import { loadAndValidateSafeZip } from '../../utils/ooxml-security';

export interface ValidatedPowerPointFile {
  buffer: Buffer;
  originalname: string;
  extension: '.pptx' | '.ppt' | '.ppsx' | '.pps' | '.pptm' | '.odp';
  isZipBased: boolean;
  slideCountEstimate?: number;
}

const SUPPORTED_EXTENSIONS = new Set(['.pptx', '.ppt', '.ppsx', '.pps', '.pptm', '.odp']);

const MAX_ZIP_ENTRIES = 10000;
const MAX_UNCOMPRESSED_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB
const MAX_COMPRESSION_RATIO = 100;
const MAX_SLIDES_DEFAULT = 300;

export function getMaxSlidesLimit(): number {
  const envVal = process.env['PPT_MAX_SLIDES'];
  if (envVal) {
    const parsed = parseInt(envVal, 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }
  return MAX_SLIDES_DEFAULT;
}

export async function validatePowerPointFile(
  buffer: Buffer,
  originalname: string
): Promise<ValidatedPowerPointFile> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'ZERO_BYTE_FILE', `The file '${originalname}' is empty.`);
  }

  const ext = path.extname(originalname).toLowerCase() as any;
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE',
      `Unsupported file type '${ext}'. Please upload a PowerPoint (.pptx, .ppt, .ppsx, .pps, .pptm) or OpenDocument Presentation (.odp) file.`
    );
  }

  // 1. OLE2 check for legacy .ppt / .pps
  if (ext === '.ppt' || ext === '.pps') {
    if (
      buffer.length < 8 ||
      buffer[0] !== 0xd0 ||
      buffer[1] !== 0xcf ||
      buffer[2] !== 0x11 ||
      buffer[3] !== 0xe0 ||
      buffer[4] !== 0xa1 ||
      buffer[5] !== 0xb1 ||
      buffer[6] !== 0x1a ||
      buffer[7] !== 0xe1
    ) {
      throw new AppError(
        415,
        'UNSUPPORTED_FILE',
        `The file '${originalname}' is not a valid legacy PowerPoint 97-2003 presentation.`
      );
    }

    // Check for OLE encryption
    const headerString = buffer.subarray(0, Math.min(buffer.length, 65536)).toString('binary');
    if (headerString.includes('EncryptedPackage') || headerString.includes('EncryptionInfo')) {
      throw new AppError(
        422,
        'ENCRYPTED_DOCUMENT',
        `The file '${originalname}' is password-protected and cannot be converted.`
      );
    }

    return {
      buffer,
      originalname,
      extension: ext,
      isZipBased: false
    };
  }

  // 2. ZIP-based formats (.pptx, .pptm, .ppsx, .odp)
  // Check ZIP magic bytes (PK..)
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE',
      `The file '${originalname}' is not a valid presentation document archive.`
    );
  }

  let zip: JSZip;
  try {
    zip = await loadAndValidateSafeZip(buffer, originalname, {
      maxUncompressedBytes: MAX_UNCOMPRESSED_SIZE_BYTES,
      maxCompressionRatio: MAX_COMPRESSION_RATIO,
      maxEntries: MAX_ZIP_ENTRIES,
      rejectEncrypted: true
    });
  } catch (err) {
    if (err instanceof AppError && err.code === 'CORRUPTED_FILE') {
      throw new AppError(415, 'UNSUPPORTED_FILE', err.message);
    }
    throw err;
  }

  // Check OpenDocument (.odp)
  if (ext === '.odp') {
    const mimeFile = zip.file('mimetype');
    if (mimeFile) {
      const mime = (await mimeFile.async('text')).trim();
      if (!mime.startsWith('application/vnd.oasis.opendocument.presentation')) {
        throw new AppError(
          415,
          'UNSUPPORTED_FILE',
          `The file '${originalname}' has an invalid OpenDocument presentation MIME type: ${mime}`
        );
      }
    } else {
      throw new AppError(
        415,
        'UNSUPPORTED_FILE',
        `The OpenDocument file '${originalname}' is missing its mimetype header.`
      );
    }

    // Check ODF encryption manifest
    const manifestFile = zip.file('META-INF/manifest.xml');
    if (manifestFile) {
      const manifestXml = await manifestFile.async('text');
      if (manifestXml.includes('manifest:encryption-data')) {
        throw new AppError(
          422,
          'ENCRYPTED_DOCUMENT',
          `The OpenDocument file '${originalname}' is password-encrypted and cannot be converted.`
        );
      }
    }

    return {
      buffer,
      originalname,
      extension: '.odp',
      isZipBased: true
    };
  }

  // 5. OOXML formats (.pptx, .pptm, .ppsx)
  const contentTypesFile = zip.file('[Content_Types].xml');
  const presentationFile = zip.file('ppt/presentation.xml');

  if (!contentTypesFile || !presentationFile) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE',
      `The file '${originalname}' is missing required PowerPoint OOXML structure ([Content_Types].xml or ppt/presentation.xml).`
    );
  }

  // Validate Content_Types XML
  const contentTypesXml = await contentTypesFile.async('text');
  if (
    !contentTypesXml.includes('presentationml') &&
    !contentTypesXml.includes('presentation.main')
  ) {
    throw new AppError(
      415,
      'UNSUPPORTED_FILE',
      `The file '${originalname}' does not appear to be a valid PowerPoint presentation package.`
    );
  }

  // 6. Slide count estimate & limit enforcement
  const presentationXml = await presentationFile.async('text');
  const sldIdMatches = presentationXml.match(/<p:sldId\b/gi);
  const slideCount = sldIdMatches ? sldIdMatches.length : 0;

  const maxSlides = getMaxSlidesLimit();
  if (slideCount > maxSlides) {
    throw new AppError(
      413,
      'FILE_TOO_COMPLEX',
      `The presentation '${originalname}' contains ${slideCount} slides, which exceeds the limit of ${maxSlides} slides.`
    );
  }

  return {
    buffer,
    originalname,
    extension: ext,
    isZipBased: true,
    slideCountEstimate: slideCount
  };
}

