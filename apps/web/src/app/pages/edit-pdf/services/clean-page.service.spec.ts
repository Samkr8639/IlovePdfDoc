import { PDFDocument, StandardFonts } from 'pdf-lib';
import { buildCleanPage } from './clean-page.service';
import { PdfContentRedactor } from './pdf-content-redactor';
import { TextEditElement } from '../models/document-model';

describe('buildCleanPage', () => {
  async function source() {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([300, 200]);
    page.drawText('Edited line', { x: 20, y: 150, size: 12, font });
    page.drawText('Kept line', { x: 20, y: 100, size: 12, font });
    return PDFDocument.load(await doc.save());
  }

  const edited = {
    id: 't1', type: 'text', pageIndex: 0, isPageTextLine: true, originalText: 'Edited line',
    originalLines: [{ text: 'Edited line', xPt: 20, yPt: 148, widthPt: 70, heightPt: 14 }]
  } as unknown as TextEditElement;

  const glyphCount = async (doc: PDFDocument) => (await new PdfContentRedactor(doc).probePage(doc.getPage(0))).length;

  it('removes only the edited line, leaving the source untouched', async () => {
    const doc = await source();
    const before = await glyphCount(doc);

    const result = await buildCleanPage(doc, 0, [edited], new Set());

    expect(result!.removed.has('t1')).toBe(true);
    expect(await glyphCount(await PDFDocument.load(result!.bytes))).toBe(before - 'Edited line'.length);
    expect(await glyphCount(doc)).toBe(before);
  });

  it('does not report a line whose glyphs it could not find', async () => {
    const missed = { ...edited, originalLines: [{ ...edited.originalLines![0], yPt: 20 }] } as TextEditElement;
    const result = await buildCleanPage(await source(), 0, [missed], new Set());
    expect(result!.removed.has('t1')).toBe(false);
  });
});
