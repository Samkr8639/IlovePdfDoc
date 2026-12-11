import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFString } from 'pdf-lib';
import { EditElement } from '../models/document-model';
import { isImportedElement, isImportedUnchanged, readAnnotations, writeAnnotations } from './pdf-annotations';

const toRgb = (): [number, number, number] => [1, 0, 0];

async function sample(): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  const add = (data: Record<string, unknown>) => page.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', ...data } as any)));
  add({ Subtype: 'Highlight', Rect: [50, 680, 250, 712], C: [1, 1, 0], QuadPoints: [50, 712, 250, 712, 50, 700, 250, 700, 50, 692, 150, 692, 50, 680, 150, 680] });
  add({ Subtype: 'Square', Rect: [100, 500, 200, 560], C: [0, 0, 1], BS: { W: 2 } });
  add({ Subtype: 'Ink', Rect: [10, 10, 40, 30], C: [0], InkList: [[10, 10, 20, 30, 40, 20]] });
  add({ Subtype: 'Text', Rect: [300, 300, 320, 320], Contents: PDFString.of('old note') });
  add({ Subtype: 'Link', Rect: [0, 0, 50, 10], A: { S: 'URI', URI: PDFString.of('https://example.com') } });
  add({ Subtype: 'Stamp', Rect: [0, 100, 50, 150] });
  return PDFDocument.load(await doc.save());
}

const dicts = (doc: PDFDocument): PDFDict[] => {
  const annots = doc.getPage(0).node.Annots()!;
  return Array.from({ length: annots.size() }, (_, i) => annots.lookup(i, PDFDict));
};
const find = (doc: PDFDocument, subtype: string) => dicts(doc).find((d) => String(d.get(PDFName.of('Subtype'))) === `/${subtype}`);
const refsOf = (elements: EditElement[]) => new Set(elements.map((e) => e.annot!.ref));

describe('pdf annotations', () => {
  it('reads supported annotations, one element per highlighted line', async () => {
    const elements = readAnnotations(await sample());

    expect(elements.map((e) => e.type)).toEqual(['highlight', 'highlight', 'shape', 'draw', 'note', 'link']);
    expect(elements[0]).toMatchObject({ xPt: 50, yPt: 700, widthPt: 200, heightPt: 12, color: '#FFFF00' });
    expect(elements[0].groupId).toBe(elements[1].groupId);
    expect(elements[2]).toMatchObject({ shapeType: 'rectangle', strokeColor: '#0000FF', fillColor: 'transparent', strokeWidth: 2 });
    expect(elements.every(isImportedUnchanged)).toBe(true);
  });

  it('leaves unchanged annotations alone', async () => {
    const doc = await sample();
    const elements = readAnnotations(doc);

    writeAnnotations(doc, elements, refsOf(elements), toRgb);

    expect(dicts(doc).some((d) => d.has(PDFName.of('AP')))).toBe(false);
    expect(dicts(doc)).toHaveLength(6);
  });

  it('rewrites changed annotations and removes deleted ones', async () => {
    const doc = await sample();
    const elements = readAnnotations(doc);
    const refs = refsOf(elements);
    const edited = elements
      .filter((e) => e.type !== 'link')
      .map((e) => (e.type === 'note' ? { ...e, text: 'new note' } : { ...e, xPt: e.xPt + 5 }));

    writeAnnotations(doc, edited, refs, toRgb);
    const reread = readAnnotations(await PDFDocument.load(await doc.save()));

    expect(find(doc, 'Link')).toBeUndefined();
    expect(find(doc, 'Stamp')).toBeDefined();
    expect(reread.find((e) => e.type === 'note')).toMatchObject({ text: 'new note' });
    expect(reread.filter((e) => e.type === 'highlight').map((e) => e.xPt)).toEqual([55, 55]);
    expect(reread.find((e) => e.type === 'shape')).toMatchObject({ xPt: 105, yPt: 500, widthPt: 100 });
    for (const subtype of ['Highlight', 'Square']) {
      expect(find(doc, subtype)!.has(PDFName.of('AP'))).toBe(true);
    }
  });

  it('treats a copy of an imported element as a new object', async () => {
    const [first] = readAnnotations(await sample());
    expect(isImportedElement(first)).toBe(true);
    expect(isImportedElement({ ...first, id: 'highlight-copy' })).toBe(false);
  });
});
