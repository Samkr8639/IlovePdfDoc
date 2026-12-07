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
const UNSAFE_EXTERNAL_SCHEME_RE = /(?:file:|smb:|ftp:|javascript:|vbscript:|data:text\/html|ms-msdt:|vnd\.sun\.star\.|\\\\|^\/\/|^[a-zA-Z]:[/\\])/i;
const UNSAFE_INTERNAL_TARGET_RE = /(?:https?:|ftp:|file:|smb:|javascript:|vbscript:|data:|ms-msdt:|vnd\.sun\.star\.|\\\\|^\/\/|^[a-zA-Z]:[/\\])/i;
const DANGEROUS_REL_TYPES = [
  'externaldata',
  'oleobject',
  'attachedtemplate',
  'subdocument',
  'frameset',
  'package',
  'movie',
  'audio',
  'video'
];

/**
 * Decodes standard numeric and named XML entities for security inspection (never expands custom DTD entities).
 */
export function decodeBasicXmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function stripXmlComments(xml: string): string {
  return xml.replace(/<!--[\s\S]*?-->/g, '');
}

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

    const declaredUncomp = Number((zipObj as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize || 0);
    if (declaredUncomp > limits.maxUncompressedBytes) {
      throw new AppError(
        413,
        'FILE_TOO_COMPLEX',
        `The uncompressed size of '${originalname}' exceeds the safety limit.`
      );
    }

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

  if (limits.rejectEncrypted) {
    const hasEnc = Object.keys(zip.files).some((n) => {
      const lower = n.toLowerCase();
      return lower === 'encryptioninfo' || lower === 'encryptedpackage';
    });
    if (hasEnc) {
      throw new AppError(
        422,
        'ENCRYPTED_DOCUMENT',
        `The file '${originalname}' is encrypted and cannot be converted without a password.`
      );
    }
  }

  return zip;
}

/**
 * Parses an OOXML `.rels` XML document and strips unsafe external or active relationships
 * regardless of quote style, XML numeric entities, or relationship Type vs TargetMode order.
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
    const rawTarget = String(rel['@_Target'] || '').trim();
    const normalizedTarget = decodeBasicXmlEntities(rawTarget).replace(/[\x00-\x20]+/g, '');
    const type = String(rel['@_Type'] || '').toLowerCase();

    // Always block active/template/external-fetch relationship types first regardless of Target/TargetMode
    // Match trailing relationship segment or '/<type>' suffix so '.../package/2006/relationships/metadata/core-properties' is not false-positived.
    const relSuffix = type.split('/').pop() || type;
    if (DANGEROUS_REL_TYPES.includes(relSuffix)) {
      changed = true;
      warnings.push(`Removed unsafe document relationship (${type || 'unknown'}): ${rawTarget}`);
      return false;
    }

    if (mode === 'external') {
      const isSafeHyperlinkType = type === '' || type.endsWith('/hyperlink') || type.includes('hyperlink');
      if (
        isSafeHyperlinkType &&
        SAFE_EXTERNAL_URL_RE.test(normalizedTarget) &&
        !UNSAFE_EXTERNAL_SCHEME_RE.test(normalizedTarget) &&
        !/&#/.test(rawTarget)
      ) {
        return true;
      }
      changed = true;
      warnings.push(`Neutralized unsafe external relationship target: ${rawTarget || '<empty>'}`);
      return false;
    }

    if (UNSAFE_INTERNAL_TARGET_RE.test(normalizedTarget)) {
      changed = true;
      warnings.push(`Removed unsafe internal relationship target: ${rawTarget}`);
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
 * Strips dangerous active/macro/OLE/external connection parts inside an OOXML ZIP archive (case-insensitively).
 */
export function stripActiveOoxmlParts(
  zip: JSZip,
  rootFolder: 'word' | 'xl' | 'ppt',
  warnings: string[]
): void {
  const vbaTargets = new Set([
    `${rootFolder}/vbaproject.bin`,
    `${rootFolder}/vbaprojectsignature.bin`,
    `${rootFolder}/vbadata.xml`
  ]);
  const oleActivePrefixes = [
    `${rootFolder}/activex/`,
    `${rootFolder}/ctrlprops/`,
    `${rootFolder}/embeddings/`,
    `${rootFolder}/webextensions/`,
    `${rootFolder}/taskpanes/`
  ];
  const externalConnPrefixes = [
    `${rootFolder}/externallinks/`,
    `${rootFolder}/querytables/`,
    'customxml/'
  ];

  let removedVbaCount = 0;
  let removedOleCount = 0;
  let removedExternalCount = 0;

  for (const name of Object.keys(zip.files)) {
    const lower = name.toLowerCase();
    const isDir = name.endsWith('/');
    if (vbaTargets.has(lower)) {
      zip.remove(name);
      if (!isDir) removedVbaCount++;
    } else if (oleActivePrefixes.some((p) => lower.startsWith(p))) {
      zip.remove(name);
      if (!isDir) removedOleCount++;
    } else if (lower === `${rootFolder}/connections.xml` || externalConnPrefixes.some((p) => lower.startsWith(p))) {
      zip.remove(name);
      if (!isDir) removedExternalCount++;
    }
  }

  if (removedVbaCount > 0) {
    warnings.push('Embedded VBA macros were removed for security.');
  }
  if (removedOleCount > 0) {
    warnings.push(`Embedded active/OLE resources (${removedOleCount}) were removed for security.`);
  }
  if (removedExternalCount > 0) {
    warnings.push(`External data connections (${removedExternalCount}) were removed for security.`);
  }
}

/**
 * Strips `<c:externalData>` links from OOXML chart XML files while preserving cached series data.
 */
export async function stripExternalChartData(
  zip: JSZip,
  rootFolder: 'word' | 'xl' | 'ppt',
  warnings: string[]
): Promise<void> {
  const prefix = `${rootFolder}/charts/`;
  for (const name of Object.keys(zip.files)) {
    const lower = name.toLowerCase();
    if (lower.startsWith(prefix) && lower.endsWith('.xml')) {
      const f = zip.file(name);
      if (!f || f.dir) continue;
      let xml = await f.async('text');
      if (/<(?:[a-zA-Z0-9_-]+:)?externalData\b/i.test(xml)) {
        xml = xml.replace(/<(?:[a-zA-Z0-9_-]+:)?externalData\b[^>]*(?:\/>|>[^<]*<\/(?:[a-zA-Z0-9_-]+:)?externalData>)/gi, '');
        zip.file(name, xml);
        warnings.push('External chart data link was unlinked; cached chart values were preserved.');
      }
    }
  }
}

/**
 * Strips DTD/entity declarations, scripts, and unsafe external references in embedded `.svg` images
 * across OOXML and ODF archives.
 */
export async function sanitizeEmbeddedSvgParts(zip: JSZip, warnings: string[]): Promise<void> {
  for (const name of Object.keys(zip.files)) {
    if (!name.toLowerCase().endsWith('.svg')) continue;
    const f = zip.file(name);
    if (!f || f.dir) continue;
    let svg = await f.async('text');
    let modified = false;

    const noDtd = svg.replace(/<!(?:DOCTYPE|ENTITY)\b[^>]*>/gi, () => {
      modified = true;
      return '';
    });
    const noScript = noDtd.replace(/<script\b[^>]*>[^<]*<\/script>|<script\b[^>]*\/>/gi, () => {
      modified = true;
      return '';
    });
    const safeRefs = noScript.replace(
      /\b(?:[a-zA-Z0-9_-]+:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
      (full, dq: string | undefined, sq: string | undefined) => {
        const rawVal = dq ?? sq ?? '';
        const val = decodeBasicXmlEntities(rawVal).replace(/[\x00-\x20]+/g, '');
        if (!val || val.startsWith('#') || /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(val)) {
          return full;
        }
        modified = true;
        warnings.push(`Neutralized external reference in embedded SVG '${name}'.`);
        return 'href=""';
      }
    );

    if (modified) {
      zip.file(name, safeRefs);
    }
  }
}

/**
 * Strips known external-file / SSRF / DDE / XXE patterns in ODF archives (.odt / .ods / .odp)
 * and embedded SVGs before LibreOffice opens them.
 */
export async function sanitizeOdfArchive(buffer: Buffer, originalname: string, warnings: string[]): Promise<Buffer> {
  const zip = await loadAndValidateSafeZip(buffer, originalname, {
    maxUncompressedBytes: 300 * 1024 * 1024,
    maxCompressionRatio: 100
  });

  await sanitizeEmbeddedSvgParts(zip, warnings);

  for (const name of Object.keys(zip.files)) {
    const lower = name.toLowerCase();
    if (/^(?:scripts|basic|dialogs)\//i.test(lower)) {
      zip.remove(name);
      warnings.push('Embedded ODF macro/script container was removed for security.');
      continue;
    }
    if (lower.endsWith('.xml')) {
      const file = zip.file(name);
      if (!file || file.dir) continue;
      let xml = await file.async('text');
      let modified = false;

      xml = xml.replace(/<!(?:DOCTYPE|ENTITY)\b[^>]*>/gi, () => {
        modified = true;
        return '';
      });
      xml = xml.replace(
        /<(?:office:dde-source|text:dde-connection-decl|text:dde-connection|table:dde-link)\b[^>]*\/?>/gi,
        () => {
          modified = true;
          warnings.push('Removed ODF DDE link declaration for security.');
          return '';
        }
      );
      xml = xml.replace(
        /\b([a-zA-Z0-9_-]+:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
        (full, prefix: string | undefined, dq: string | undefined, sq: string | undefined) => {
          const rawVal = dq ?? sq ?? '';
          const norm = decodeBasicXmlEntities(rawVal).replace(/[\x00-\x20]+/g, '');
          if (
            !norm ||
            norm.startsWith('#') ||
            (!UNSAFE_INTERNAL_TARGET_RE.test(norm) && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(norm))
          ) {
            return full;
          }
          modified = true;
          warnings.push(`Neutralized unsafe ODF external reference: ${rawVal}`);
          return `${prefix || ''}href=""`;
        }
      );

      if (modified) {
        zip.file(name, xml);
      }
    }
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function stripBalancedRtfGroups(rtf: string, targetRe: RegExp): { output: string; removed: number } {
  let out = '';
  let i = 0;
  let removed = 0;

  while (i < rtf.length) {
    if (rtf[i] === '{') {
      const lookahead = rtf.slice(i, i + 40);
      if (targetRe.test(lookahead)) {
        let depth = 1;
        let j = i + 1;
        while (j < rtf.length && depth > 0) {
          if (rtf[j] === '\\' && j + 1 < rtf.length) {
            j += 2;
            continue;
          }
          if (rtf[j] === '{') depth++;
          else if (rtf[j] === '}') depth--;
          j++;
        }
        removed++;
        i = j;
        continue;
      }
    }
    out += rtf[i];
    i++;
  }
  return { output: out, removed };
}

export function sanitizeRtfBuffer(buffer: Buffer, warnings: string[]): Buffer {
  const rtf = buffer.toString('latin1');
  let modified = false;

  const { output: withoutObjects, removed } = stripBalancedRtfGroups(
    rtf,
    /^\{\\(?:object|objdata|objclass|fldinst|\*\\(?:object|objdata|objclass|template|datafield|fldinst))\b/i
  );
  if (removed > 0) {
    modified = true;
  }

  const decodedPreview = withoutObjects.replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
  let cleaned = withoutObjects;
  if (
    /\b(?:INCLUDETEXT|INCLUDEPICTURE|DDEAUTO|DDE|LINK|IMPORT|INCLUDE)\b/i.test(decodedPreview) ||
    /(?:file:|smb:|\\\\\\\\)/i.test(decodedPreview)
  ) {
    cleaned = cleaned.replace(
      /(?:\\[a-zA-Z]+|\\'[0-9a-fA-F]{2}|[a-zA-Z])+/g,
      (token) => {
        const plain = token.replace(/\\'([0-9a-fA-F]{2})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
        if (/\b(?:INCLUDETEXT|INCLUDEPICTURE|DDEAUTO|DDE|LINK|IMPORT|INCLUDE)\b/i.test(plain)) {
          modified = true;
          return '';
        }
        return token;
      }
    );
    cleaned = cleaned.replace(/(?:file:|smb:|\\\\)[^\r\n}\\"]*/gi, () => {
      modified = true;
      return '';
    });
  }

  if (modified) {
    warnings.push('Potentially unsafe RTF objects or external file fields were stripped for security.');
    return Buffer.from(cleaned, 'latin1');
  }
  return buffer;
}
