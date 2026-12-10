import { PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream, rgb } from 'pdf-lib';
import { PdfContentRedactor, parseContentStream, removeUnreachableObjects, __testing } from './pdf-content-redactor';

/** Collects all text bytes shown on a page (page content + form XObjects one level deep). */
function shownText(doc: PDFDocument, pageIndex = 0): string {
  const page = doc.getPage(pageIndex);
  const contents = page.node.Contents();
  const chunks: Uint8Array[] = [];
  const pushStream = (s: unknown) => {
    if (s instanceof PDFRawStream) chunks.push(s.dict.has(PDFName.of('Filter')) ? decodePDFRawStream(s).decode() : s.contents);
  };
  if (contents && 'size' in contents) {
    for (let i = 0; i < (contents as any).size(); i++) pushStream((contents as any).lookup(i));
  } else {
    pushStream(contents);
  }
  const xobjects = page.node.Resources()?.lookup(PDFName.of('XObject')) as any;
  if (xobjects) for (const key of xobjects.keys()) pushStream(xobjects.lookup(key));

  let out = '';
  for (const chunk of chunks) {
    for (const op of parseContentStream(chunk)) {
      const visit = (t: any) => {
        if (t.k === 'str') out += String.fromCharCode(...t.bytes);
        if (t.k === 'arr') t.items.forEach(visit);
      };
      if (op.op === 'Tj' || op.op === 'TJ' || op.op === "'" || op.op === '"') op.operands.forEach(visit);
    }
  }
  return out;
}

function hex(s: string): string {
  return Array.from(s, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
}

/** Every byte of every object in the file, with streams decompressed. */
function everyDecodedByte(doc: PDFDocument): string {
  let out = '';
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      let bytes: Uint8Array;
      try {
        bytes = obj.dict.has(PDFName.of('Filter')) ? decodePDFRawStream(obj).decode() : obj.contents;
      } catch {
        bytes = obj.contents;
      }
      for (const b of bytes) out += String.fromCharCode(b);
    } else {
      out += obj.toString();
    }
    out += '\n';
  }
  return out;
}

async function roundTrip(doc: PDFDocument): Promise<PDFDocument> {
  return PDFDocument.load(await doc.save());
}

describe('PdfContentRedactor', () => {
  let original: Uint8Array;
  let accountX: number;

  beforeAll(async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText('Name: John Smith', { x: 50, y: 700, size: 14, font });
    page.drawText('Account: 9876-5432-1000', { x: 50, y: 670, size: 14, font });
    page.drawText('Keep this line', { x: 50, y: 640, size: 14, font });
    page.drawRectangle({ x: 300, y: 600, width: 100, height: 100, color: rgb(0.9, 0.2, 0.2) });
    page.drawRectangle({ x: 450, y: 600, width: 50, height: 50, color: rgb(0.2, 0.2, 0.9) });
    // Sum per-glyph widths: widthOfTextAtSize applies kerning, which a viewer drawing `Tj` does not.
    accountX = 50 + Array.from('Account: ').reduce((w, ch) => w + font.widthOfTextAtSize(ch, 14), 0);
    original = await doc.save();
  });

  it('redact mode removes only the glyphs under the box and keeps the rest of the line', async () => {
    const doc = await PDFDocument.load(original);
    const result = await new PdfContentRedactor(doc).applyToPage(doc.getPage(0), [
      // Starts 0.5pt inside the "9" so the preceding space glyph is not touched.
      { id: 'acct', mode: 'redact', rect: { x: accountX + 0.5, y: 665, width: 200, height: 20 } }
    ]);
    const text = shownText(await roundTrip(doc));

    expect(text).not.toContain('9876');
    expect(text).not.toContain('1000');
    expect(text).toContain('Account:');
    expect(text).toContain('Name: John Smith');
    expect(text).toContain('Keep this line');
    expect(result.glyphsRemoved.get('acct')).toBe('9876-5432-1000'.length);
  });

  it('redact mode removes vector paths fully inside the box but keeps others', async () => {
    const doc = await PDFDocument.load(original);
    const result = await new PdfContentRedactor(doc).applyToPage(doc.getPage(0), [
      { id: 'blue', mode: 'redact', rect: { x: 440, y: 590, width: 70, height: 70 } }
    ]);
    expect(result.pathsRemoved).toBe(1);
  });

  it('erase-text mode removes only text whose centre is inside and never touches artwork', async () => {
    const doc = await PDFDocument.load(original);
    const result = await new PdfContentRedactor(doc).applyToPage(doc.getPage(0), [
      { id: 'line', mode: 'erase-text', rect: { x: 49, y: 697, width: 400, height: 16 } }
    ]);
    const text = shownText(await roundTrip(doc));

    expect(text).not.toContain('John');
    expect(text).toContain('9876-5432-1000');
    expect(result.pathsRemoved).toBe(0);
    expect(result.glyphsRemoved.get('line')).toBe('Name: John Smith'.length);
  });

  it('leaves the content stream untouched when no region hits anything', async () => {
    const doc = await PDFDocument.load(original);
    const before = doc.getPage(0).node.get(PDFName.of('Contents'));
    await new PdfContentRedactor(doc).applyToPage(doc.getPage(0), [
      { id: 'empty', mode: 'redact', rect: { x: 0, y: 0, width: 10, height: 10 } }
    ]);
    expect(doc.getPage(0).node.get(PDFName.of('Contents'))).toBe(before);
  });

  it('removes text drawn inside a Form XObject without altering the shared original', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const form = doc.context.flateStream('BT /F1 12 Tf 1 0 0 1 100 500 Tm (Secret form text) Tj ET', {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 600, 800],
      Resources: { Font: { F1: font.ref } }
    });
    const formRef = doc.context.register(form);
    page.node.setXObject(PDFName.of('Fx1'), formRef);
    page.drawText('Page level text', { x: 100, y: 300, size: 12, font });
    page.node.addContentStream(doc.context.register(doc.context.flateStream('q /Fx1 Do Q')));

    const loaded = await roundTrip(doc);
    await new PdfContentRedactor(loaded).applyToPage(loaded.getPage(0), [
      { id: 'f', mode: 'redact', rect: { x: 95, y: 495, width: 200, height: 20 } }
    ]);
    const saved = await roundTrip(loaded);
    const pageText = shownText(saved).replace(/Secret form text/, '');

    // The page now references a rewritten form; the redacted words are gone from it.
    const xobjects = saved.getPage(0).node.Resources()!.lookup(PDFName.of('XObject')) as any;
    const newName = xobjects.keys().map((k: PDFName) => k.decodeText()).find((n: string) => n.startsWith('Fx1_rd'));
    expect(newName).toBeTruthy();
    expect(xobjects.has(PDFName.of('Fx1'))).toBe(false); // original unlinked
    const rewritten = xobjects.lookup(PDFName.of(newName)) as PDFRawStream;
    const rewrittenText = new TextDecoder('latin1').decode(decodePDFRawStream(rewritten).decode());
    expect(rewrittenText).not.toMatch(/Secret|5365637265/i);
    expect(pageText).toContain('Page level text');
  });

  it('preserves positions of kept glyphs in kerned TJ arrays with char/word spacing', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    const font = await doc.embedFont(StandardFonts.Courier);
    page.drawText('x', { x: 0, y: 0, size: 1, font });
    const fontName = (page.node.Resources()!.lookup(PDFName.of('Font')) as any).keys()[0].decodeText();
    const content = `BT /${fontName} 10 Tf 2 Tc 3 Tw 1 0 0 1 50 400 Tm [(AB) -200 (C\\(D\\)) 50 (E F)] TJ ET`;
    page.node.addContentStream(doc.context.register(doc.context.flateStream(content)));
    const loaded = await roundTrip(doc);

    // Courier 10pt = 6pt/glyph + 2pt Tc. "AB" spans 50..66, kerning adds 2pt, "C" starts at 68.
    await new PdfContentRedactor(loaded).applyToPage(loaded.getPage(0), [
      { id: 'c', mode: 'redact', rect: { x: 68.5, y: 395, width: 5, height: 15 } }
    ]);
    const saved = await roundTrip(loaded);
    const text = shownText(saved);
    expect(text).toContain('AB');
    expect(text).not.toContain('C');
    expect(text).toContain('(D)');

    // The removed glyph becomes a TJ adjustment of exactly -(6+2)/10*1000 = -800 units.
    const ops = parseContentStream(
      decodePDFRawStream(saved.getPage(0).node.Contents() as PDFRawStream).decode()
    ).filter((o) => o.op === 'TJ');
    const tj = ops.find((o) => o.operands[0]?.k === 'arr' && (o.operands[0] as any).items.some((t: any) => t.k === 'num' && t.v === -1000));
    expect(tj).toBeTruthy(); // -200 kerning merged with -800 for the removed "C"
  });

  it('leaves no trace of redacted text anywhere in the saved file (including orphaned objects)', async () => {
    const doc = await PDFDocument.load(original);
    await new PdfContentRedactor(doc).applyToPage(doc.getPage(0), [
      { id: 'acct', mode: 'redact', rect: { x: accountX - 1, y: 665, width: 200, height: 20 } }
    ]);
    removeUnreachableObjects(doc);
    const saved = await PDFDocument.load(await doc.save());
    const haystack = everyDecodedByte(saved);
    // pdf-lib writes Helvetica text as hex; check both raw and hex encodings of the secret.
    expect(haystack).not.toContain('9876-5432');
    expect(haystack.toLowerCase()).not.toContain(hex('9876-5432'));
    expect(haystack.toLowerCase()).toContain(hex('Account:'));
  });

  it('reverses PNG predictors used by Flate images', () => {
    // 2x1 RGB, row filter "Sub" (1): second pixel stored as delta from first.
    const data = Uint8Array.from([1, 10, 20, 30, 5, 5, 5]);
    expect(Array.from(__testing.pngUnpredict(data, 3, 8, 2)!)).toEqual([10, 20, 30, 15, 25, 35]);
  });
});
