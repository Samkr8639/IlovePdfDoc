import path from 'path';
import JSZip from 'jszip';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { AppError } from '../middleware/errorHandler';

const XML_PARSER_OPTIONS = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  processEntities: false,
  allowBooleanAttributes: true,
  parseTagValue: false,
  trimValues: false
};

const XML_BUILDER_OPTIONS = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  format: false,
  suppressEmptyNode: false
};

const SAFE_EXTERNAL_URL_RE = /^(?:https?:\/\/|mailto:)/i;
const UNSAFE_URI_SCHEME_RE = /(?:file:|smb:|javascript:|vbscript:|data:text\/html|ms-msdt:|\\\\|&#)/i;

/**
 * Loads a ZIP archive and streams every entry to verify actual uncompressed byte totals
 * (never trusting spoofable central-directory uncompressedSize headers) and reject path traversal.
 */
export async function loadAndValidateSafeZip(
  buffer: Buffer,
  originalname: string,
  limits: {
    maxUncompressedBytes: number;
    maxCompressionRatio?: number;
    maxEntries?: number;
    rejectEncrypted?: boolean;
  }
): Promise<JSZip> {
  const maxRatio = limits.maxCompressionRatio ?? 100;
  const maxEntries = limits.maxEntries ?? 10000;

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new AppError(
      422,
      'CORRUPTED_FILE',
      `The document '${originalname}' is corrupted or cannot be opened as an archive.`
    );
  }

  const entries = Object.keys(zip.files);
  if (entries.length > maxEntries) {
    throw new AppError(
      413,
      'FILE_TOO_COMPLEX',
      `The document '${originalname}' contains too many internal components (>${maxEntries}).`
    );
  }

  let totalActualUncompressed = 0;

  for (const entryName of entries) {
    if (
      entryName.includes('\0') ||
      entryName.includes('../') ||
      entryName.includes('..\\') ||
      entryName === '..' ||
      path.posix.isAbsolute(entryName) ||
      entryName.startsWith('/') ||
      entryName.startsWith('\\')
    ) {
      throw new AppError(
        413,
        'FILE_TOO_COMPLEX',
        `The document '${originalname}' contains forbidden path traversal entries.`
      );
    }

    const zipObj = zip.files[entryName];
    if (!zipObj || zipObj.dir) continue;

    // Pre-check header hint quickly before decompressing
    const declaredUncomp = Number((zipObj as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize || 0);
    if (declaredUncomp > limits.maxUncompressedBytes) {
      throw new AppError(
        413,
        'FILE_TOO_COMPLEX',
        `The uncompressed size of '${originalname}' exceeds the safety limit.`
      );
    }

    // Stream-decompress and count exact bytes to defeat header spoofing
    const actualEntryBytes = await new Promise<number>((resolve, reject) => {
      let entryBytes = 0;
      let aborted = false;
      const stream = zipObj.nodeStream() as NodeJS.ReadableStream & { destroy?: (err?: Error) => void };
      stream.on('data', (chunk: Buffer) => {
        if (aborted) return;
        entryBytes += chunk.length;
        if (totalActualUncompressed + entryBytes > limits.maxUncompressedBytes) {
          aborted = true;
          stream.pause();
          stream.destroy?.(new Error('UNCOMPRESSED_LIMIT_EXCEEDED'));
          reject(new Error('UNCOMPRESSED_LIMIT_EXCEEDED'));
        }
      });
      stream.on('end', () => {
        if (!aborted) resolve(entryBytes);
      });
      stream.on('error', (err) => {
        if (!aborted) reject(err);
      });
    }).catch((err: Error) => {
      if (err.message === 'UNCOMPRESSED_LIMIT_EXCEEDED') {
        throw new AppError(
          413,
          'FILE_TOO_COMPLEX',
          `The uncompressed size of '${originalname}' exceeds the safety limit.`
        );
      }
      throw new AppError(
        422,
        'CORRUPTED_FILE',
        `Failed to inspect archive component '${entryName}' in '${originalname}'.`
      );
    });

    totalActualUncompressed += actualEntryBytes;
    const compSize = Number((zipObj as unknown as { _data?: { compressedSize?: number } })._data?.compressedSize || 0);
    if (compSize > 0 && actualEntryBytes > 1024 * 1024 && actualEntryBytes / compSize > maxRatio) {
      throw new AppError(
        413,
        'FILE_TOO_COMPLEX',
        `The document '${originalname}' contains an excessively compressed component (potential decompression bomb).`
      );
    }
  }

  if (limits.rejectEncrypted && (zip.file('EncryptionInfo') || zip.file('EncryptedPackage'))) {
    throw new AppError(
      422,
      'ENCRYPTED_DOCUMENT',
      `The file '${originalname}' is encrypted and cannot be converted without a password.`
    );
  }

  return zip;
}

/**
 * Parses an OOXML `.rels` XML document and strips unsafe external relationships
 * regardless of quote style (`'External'` or `"External"`) or URI scheme tricks.
 */
export function sanitizeRelationshipsXml(
  relsXml: string,
  warnings: string[]
): { xml: string; changed: boolean } {
  if (!/<Relationship\b/i.test(relsXml)) {
    return { xml: relsXml, changed: false };
  }

  const parser = new XMLParser(XML_PARSER_OPTIONS);
  const builder = new XMLBuilder(XML_BUILDER_OPTIONS);
  const parsed = parser.parse(relsXml);

  if (!parsed?.Relationships?.Relationship) {
    return { xml: relsXml, changed: false };
  }

  const relList = Array.isArray(parsed.Relationships.Relationship)
    ? parsed.Relationships.Relationship
    : [parsed.Relationships.Relationship];

  let changed = false;
  const filteredRelList = relList.filter((rel: Record<string, unknown>) => {
    const mode = String(rel['@_TargetMode'] || '').trim().toLowerCase();
    const target = String(rel['@_Target'] || '').trim();
    const type = String(rel['@_Type'] || '').toLowerCase();

    if (mode === 'external') {
      if (SAFE_EXTERNAL_URL_RE.test(target) && !UNSAFE_URI_SCHEME_RE.test(target)) {
        return true;
      }
      changed = true;
      warnings.push(`Neutralized unsafe external relationship target: ${target || '<empty>'}`);
      return false;
    }

    if (
      UNSAFE_URI_SCHEME_RE.test(target) ||
      type.includes('externaldata') ||
      type.includes('oleobject') ||
      type.includes('attachedtemplate') ||
      type.includes('subdocument') ||
      type.includes('frameset')
    ) {
      changed = true;
      warnings.push(`Removed unsafe document relationship (${type || 'unknown'}): ${target}`);
      return false;
    }

    return true;
  });

  if (!changed) {
    return { xml: relsXml, changed: false };
  }

  parsed.Relationships.Relationship = filteredRelList;
  return { xml: builder.build(parsed), changed: true };
}

/**
 * Strips dangerous active/macro/OLE/external connection parts inside an OOXML ZIP archive.
 */
export function stripActiveOoxmlParts(
  zip: JSZip,
  rootFolder: 'word' | 'xl' | 'ppt',
  warnings: string[]
): void {
  const vbaCandidates = [
    `${rootFolder}/vbaProject.bin`,
    `${rootFolder}/vbaProjectSignature.bin`,
    `${rootFolder}/vbaData.xml`
  ];
  let removedVba = 0;
  for (const vba of vbaCandidates) {
    if (zip.file(vba)) {
      zip.remove(vba);
      removedVba++;
    }
  }
  if (removedVba > 0) {
    warnings.push('Embedded VBA macros were removed for security.');
  }

  const dangerousPrefixes = [
    `${rootFolder}/activeX/`,
    `${rootFolder}/ctrlProps/`,
    `${rootFolder}/embeddings/`,
    `${rootFolder}/webextensions/`,
    `${rootFolder}/taskpanes/`,
    `${rootFolder}/externalLinks/`,
    `${rootFolder}/connections.xml`,
    `${rootFolder}/queryTables/`
  ];

  let removedCount = 0;
  for (const name of Object.keys(zip.files)) {
    if (dangerousPrefixes.some((p) => name.startsWith(p))) {
      zip.remove(name);
      if (!name.endsWith('/')) removedCount++;
    }
  }
  if (removedCount > 0) {
    warnings.push(`External connection/active embedded resources (${removedCount}) were removed for security.`);
  }
}

/**
 * Strips known external-file / SSRF / DDE patterns in ODF archives (.odt / .ods / .odp)
 * and RTF documents before LibreOffice opens them.
 */
export async function sanitizeOdfArchive(buffer: Buffer, originalname: string, warnings: string[]): Promise<Buffer> {
  const zip = await loadAndValidateSafeZip(buffer, originalname, {
    maxUncompressedBytes: 300 * 1024 * 1024,
    maxCompressionRatio: 100
  });

  for (const name of Object.keys(zip.files)) {
    if (/^(?:Scripts|Basic|Dialogs)\//i.test(name)) {
      zip.remove(name);
      warnings.push('Embedded ODF macro/script container was removed for security.');
      continue;
    }
    if (name.endsWith('.xml')) {
      const file = zip.file(name);
      if (!file || file.dir) continue;
      let xml = await file.async('text');
      let modified = false;

      const cleanedDde = xml.replace(/<office:dde-source\b[^>]*\/?>|<table:dde-link\b[\s\S]*?<\/table:dde-link>/gi, () => {
        modified = true;
        return '';
      });
      const cleanedLinks = cleanedDde.replace(
        /\bxlink:href=(?:"([^"]*)"|'([^']*)')/gi,
        (full, dq: string | undefined, sq: string | undefined) => {
          const val = (dq ?? sq ?? '').trim();
          // Keep internal zip paths and safe http/https/mailto; block file:, smb:, UNC, vnd.sun.star.cmd
          if (!val || (!/^(?:file:|smb:|ftp:|javascript:|vnd\.sun\.star\.|\\\\)/i.test(val))) {
            return full;
          }
          modified = true;
          warnings.push(`Neutralized unsafe ODF external reference: ${val}`);
          return 'xlink:href=""';
        }
      );

      if (modified) {
        zip.file(name, cleanedLinks);
      }
    }
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export function sanitizeRtfBuffer(buffer: Buffer, warnings: string[]): Buffer {
  const rtf = buffer.toString('latin1');
  let modified = false;

  // Strip dangerous RTF field instructions and embedded OLE objects
  let cleaned = rtf.replace(
    /\{\\(?:\*\\)?(?:object|objdata|objclass)\b[^}]*\}/gi,
    () => {
      modified = true;
      return '';
    }
  );
  cleaned = cleaned.replace(
    /\b(?:INCLUDETEXT|INCLUDEPICTURE|DDEAUTO|DDE|LINK|IMPORT|INCLUDE)\b[^\r\n\\}]*/gi,
    () => {
      modified = true;
      return '';
    }
  );

  if (modified) {
    warnings.push('Potentially unsafe RTF objects or external file fields were stripped for security.');
    return Buffer.from(cleaned, 'latin1');
  }
  return buffer;
}
