import {
  loadAndValidateSafeZip,
  sanitizeRelationshipsXml,
  stripActiveOoxmlParts
} from '../../utils/ooxml-security';

const TR_HEIGHT = /<w:trHeight\b[^>]*\/?>/g;
const DANGEROUS_WORD_FIELD_RE = /\b(?:INCLUDETEXT|INCLUDEPICTURE|IMPORT|LINK|DDE|DDEAUTO|RD|DATABASE)\b/i;

export interface NormalizeResult {
  buffer: Buffer;
  fixes: {
    exactToAtLeast: number;
    framesNormalized: number;
    partsChanged: string[];
    securityWarnings: string[];
  };
}

/**
 * Normalizes and sanitizes DOCX XML for LibreOffice conversion fidelity & security:
 * 1. Validates safe uncompressed size & archive entries against ZIP bombs.
 * 2. Strips VBA macros, OLE/ActiveX/external relationships (file://, UNC, etc.), and dangerous fields
 *    (INCLUDETEXT, INCLUDEPICTURE, DDE, LINK, subDoc, attachedTemplate).
 * 3. Resolves exact table row heights and collapsed frames for LibreOffice rendering fidelity.
 */
export async function normalizeDocx(input: Buffer, originalname = 'document.docx'): Promise<NormalizeResult> {
  const zip = await loadAndValidateSafeZip(input, originalname, {
    maxUncompressedBytes: 300 * 1024 * 1024,
    maxCompressionRatio: 100,
    rejectEncrypted: true
  });
  const securityWarnings: string[] = [];
  const fixes = {
    exactToAtLeast: 0,
    framesNormalized: 0,
    partsChanged: [] as string[],
    securityWarnings
  };

  stripActiveOoxmlParts(zip, 'word', securityWarnings);

  // Strip customXml bindings & sanitize all .rels files
  for (const name of Object.keys(zip.files)) {
    if (name.startsWith('customXml/')) {
      zip.remove(name);
      continue;
    }
    if (name.endsWith('.rels')) {
      const relFile = zip.file(name);
      if (!relFile || relFile.dir) continue;
      const rawRels = await relFile.async('text');
      const cleaned = sanitizeRelationshipsXml(rawRels, securityWarnings);
      if (cleaned.changed) {
        zip.file(name, cleaned.xml);
        fixes.partsChanged.push(name);
      }
    }
  }

  const parts = Object.keys(zip.files).filter((n) =>
    /^word\/(document|header\d*|footer\d*|footnotes|endnotes|styles|settings)\.xml$/.test(n)
  );

  for (const name of parts) {
    const file = zip.file(name);
    if (!file) continue;
    let xml = await file.async('string');
    let changed = 0;

    // Neutralize external template / subdocument / file links and dangerous field instructions
    xml = xml.replace(/<(w:attachedTemplate|w:subDoc)\b[^>]*\/?>/gi, () => {
      changed++;
      securityWarnings.push('Removed external Word template or subdocument link for security.');
      return '';
    });
    xml = xml.replace(/<w:instrText\b[^>]*>([\s\S]*?)<\/w:instrText>/gi, (full, inner: string) => {
      if (DANGEROUS_WORD_FIELD_RE.test(inner) || /(?:file:|smb:|\\\\)/i.test(inner)) {
        changed++;
        securityWarnings.push('Neutralized unsafe Word field instruction.');
        return '<w:instrText></w:instrText>';
      }
      return full;
    });
    xml = xml.replace(/\bw:instr="([^"]*)"/gi, (full, inner: string) => {
      if (DANGEROUS_WORD_FIELD_RE.test(inner) || /(?:file:|smb:|\\\\)/i.test(inner)) {
        changed++;
        securityWarnings.push('Neutralized unsafe simple Word field instruction.');
        return 'w:instr=""';
      }
      return full;
    });

    // 1. Table rows: switch exact heights to atLeast
    xml = xml.replace(TR_HEIGHT, (tag) => {
      if (!/w:hRule="exact"/.test(tag)) return tag;
      fixes.exactToAtLeast++;
      changed++;
      return tag.replace('w:hRule="exact"', 'w:hRule="atLeast"');
    });

    // 2. Absolute frames: fix collapsed empty frames (header shading boxes and vertical borders)
    // When a paragraph has <w:framePr w:h="X"> and collapsed spacing (e.g. w:line="20"),
    // expand w:line and font size to match w:h so LibreOffice renders the full height.
    xml = xml.replace(
      /<w:p\b([\s\S]*?)<\/w:p>/g,
      (fullParagraph) => {
        // Only process paragraphs with framePr and height
        const frameMatch = /<w:framePr\b[^>]*\bw:h="(\d+)"[^>]*\/?>/.exec(fullParagraph);
        if (!frameMatch) return fullParagraph;

        const hVal = frameMatch[1];
        const hNum = parseInt(hVal, 10);
        if (isNaN(hNum) || hNum <= 0) return fullParagraph;

        // Check if paragraph is an empty decoration (borders, lines, shading fills)
        const texts = [...fullParagraph.matchAll(/<w:t[^>]*>(.*?)<\/w:t>/g)].map(m => m[1]);
        const hasVisibleText = texts.join('').trim().length > 0;
        if (hasVisibleText) return fullParagraph;

        // Has collapsed line spacing (e.g. w:line="20" or lineRule="exactly")
        if (fullParagraph.includes('w:line="20"') || (fullParagraph.includes('w:shd') && fullParagraph.includes('w:lineRule='))) {
          fixes.framesNormalized++;
          changed++;

          let updated = fullParagraph;
          // Update framePr hRule if exact
          updated = updated.replace(/(<w:framePr\b[^>]*)\bw:hRule="exact"/, '$1w:hRule="atLeast"');

          // Update spacing line height to match frame height
          if (/<w:spacing\b[^>]*\/?>/.test(updated)) {
            updated = updated.replace(/<w:spacing\b[^>]*\/?>/, `<w:spacing w:after="0" w:before="0" w:line="${hVal}" w:lineRule="exact"/>`);
          }

          return updated;
        }

        return fullParagraph;
      }
    );

    if (changed > 0) {
      zip.file(name, xml);
      fixes.partsChanged.push(name);
    }
  }

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { buffer, fixes };
}
