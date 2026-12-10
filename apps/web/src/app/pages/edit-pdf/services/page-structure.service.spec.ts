import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { PageStructureService } from './page-structure.service';
import { EditElement, PageDimensions } from '../models/document-model';

async function makeDoc(labels: string[], size: [number, number] = [300, 400]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const l of labels) doc.addPage(size).drawText(l, { x: 20, y: 200, size: 18, font });
  return doc.save({ useObjectStreams: false });
}

function identity(doc: PDFDocument): PageDimensions[] {
  return doc.getPages().map((p, i) => ({ pageIndex: i, sourcePageIndex: i, widthPt: p.getWidth(), heightPt: p.getHeight(), rotation: 0 }));
}

describe('PageStructureService', () => {
  const svc = new PageStructureService();
  const el = (id: string, pageIndex: number): EditElement =>
    ({ id, pageIndex, type: 'whiteout', xPt: 1, yPt: 1, widthPt: 5, heightPt: 5, fillColor: '#fff' }) as EditElement;

  it('inserts a blank page and shifts edits after it', async () => {
    const bytes = await makeDoc(['A', 'B']);
    const doc = await PDFDocument.load(bytes);
    const plan = PageStructureService.planWithInsert(2, 1, [{ kind: 'blank', widthPt: 200, heightPt: 100 }]);
    const res = await svc.apply(bytes, identity(doc), [el('a', 0), el('b', 1)], plan);
    expect(res.pages.map((p) => [p.widthPt, p.heightPt])).toEqual([[300, 400], [200, 100], [300, 400]]);
    expect(res.elements.map((e) => `${e.id}@${e.pageIndex}`)).toEqual(['a@0', 'b@2']);
    expect((await PDFDocument.load(res.bytes)).getPageCount()).toBe(3);
  });

  it('duplicates a page together with its edits', async () => {
    const bytes = await makeDoc(['A', 'B']);
    const doc = await PDFDocument.load(bytes);
    const plan = PageStructureService.planWithInsert(2, 1, [{ kind: 'existing', displayIndex: 0, copyEdits: true }]);
    const res = await svc.apply(bytes, identity(doc), [el('a', 0)], plan);
    expect(res.pages).toHaveLength(3);
    expect(res.elements.map((e) => e.pageIndex)).toEqual([0, 1]);
    expect(res.elements[1].id).not.toBe('a');
  });

  it('inserts pages from another PDF', async () => {
    const bytes = await makeDoc(['A']);
    const other = await PDFDocument.load(await makeDoc(['X', 'Y'], [500, 500]));
    const doc = await PDFDocument.load(bytes);
    const plan = PageStructureService.planWithInsert(1, 1, [
      { kind: 'external', doc: other, pageIndex: 0 },
      { kind: 'external', doc: other, pageIndex: 1 }
    ]);
    const res = await svc.apply(bytes, identity(doc), [], plan);
    expect(res.pages.map((p) => p.widthPt)).toEqual([300, 500, 500]);
  });

  it('bakes virtual rotation, order and deletion into an identity layout', async () => {
    const bytes = await makeDoc(['A', 'B', 'C']);
    const pages: PageDimensions[] = [
      { pageIndex: 0, sourcePageIndex: 2, widthPt: 300, heightPt: 400, rotation: 90 },
      { pageIndex: 1, sourcePageIndex: 0, widthPt: 300, heightPt: 400, rotation: 0 }
    ];
    const res = await svc.apply(bytes, pages, [el('x', 0)], [
      { kind: 'existing', displayIndex: 0 },
      { kind: 'existing', displayIndex: 1 }
    ]);
    expect(res.pages.map((p) => [p.sourcePageIndex, p.rotation])).toEqual([[0, 90], [1, 0]]);
    const out = await PDFDocument.load(res.bytes);
    expect(out.getPageCount()).toBe(2);
  });

  it('keeps object numbers of existing page resources (original fonts stay valid)', async () => {
    const bytes = await makeDoc(['A', 'B']);
    const before = await PDFDocument.load(bytes);
    const fontRefBefore = before.getPage(1).node.Resources()!.lookup(PDFName.of('Font'), (await import('pdf-lib')).PDFDict)!.values()[0].toString();
    const res = await svc.apply(bytes, identity(before), [], PageStructureService.planWithInsert(2, 0, [{ kind: 'blank', widthPt: 100, heightPt: 100 }]));
    const after = await PDFDocument.load(res.bytes);
    const fontRefAfter = after.getPage(2).node.Resources()!.lookup(PDFName.of('Font'), (await import('pdf-lib')).PDFDict)!.values()[0].toString();
    expect(fontRefAfter).toBe(fontRefBefore);
  });

  it('purges deleted pages from the file', async () => {
    const bytes = await makeDoc(['KEEP', 'SECRETPAGE']);
    const doc = await PDFDocument.load(bytes);
    const res = await svc.apply(bytes, identity(doc), [], [{ kind: 'existing', displayIndex: 0 }]);
    const hex = Array.from('SECRETPAGE', (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase();
    expect(new TextDecoder('latin1').decode(res.bytes).toUpperCase()).not.toContain(hex);
  });
});
