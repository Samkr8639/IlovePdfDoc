import { PDFDocument, PDFName, PDFDict, degrees } from 'pdf-lib';
import { ImageEditElement, PageImageSource } from '../models/document-model';
import { findPageImages, ImageOps, isPageImage, isUntouchedPageImage, writePageImages } from './pdf-page-images';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWlnyQAAAABJRU5ErkJggg==';
const ops: ImageOps = {
  save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5,
  paintImageXObject: 6, paintInlineImageXObject: 7, paintImageMaskXObject: 8
};

async function sample() {
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0)));
  doc.addPage([600, 800]).drawImage(image, { x: 50, y: 500, width: 200, height: 100, rotate: degrees(0) });
  doc.addPage([600, 800]);
  const loaded = await PDFDocument.load(await doc.save());
  const ref = loaded.getPage(0).ref;
  const source: PageImageSource = { id: 'pimg-a-0', pageRef: `${ref.objectNumber}R`, xPt: 50, yPt: 500, widthPt: 200, heightPt: 100 };
  const element: ImageEditElement = {
    id: source.id, type: 'image', pageIndex: 0, xPt: 50, yPt: 500, widthPt: 200, heightPt: 100,
    dataUrl: '', naturalWidth: 1, naturalHeight: 1, pageImage: source
  };
  return { doc: loaded, source, element };
}

const imageCount = (doc: PDFDocument, page: number) =>
  doc.getPage(page).node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict)?.keys().length ?? 0;

describe('page images', () => {
  it('finds upright images painted by the page', () => {
    const list = {
      fnArray: [1, 3, 6, 2, 4, 3, 6, 5, 1, 3, 6, 2],
      argsArray: [null, [200, 0, 0, 100, 50, 500], ['a'], null, [null], [50, 0, 0, 50, 0, 0], ['b'], null, null, [0, 100, -100, 0, 300, 300], ['c'], null]
    };

    expect(findPageImages(list, ops, 600 * 800)).toEqual([{ xPt: 50, yPt: 500, widthPt: 200, heightPt: 100, opIndex: 2, objId: 'a' }]);
  });

  it('skips pages whose operations pdf.js would merge', () => {
    const list = { fnArray: [3, 6, 6, 6], argsArray: [[20, 0, 0, 20, 0, 0], ['a'], ['a'], ['a']] };

    expect(findPageImages(list, ops, 600 * 800)).toEqual([]);
  });

  it('leaves an untouched image alone', async () => {
    const { doc, element } = await sample();
    const before = doc.getPage(0).node.get(PDFName.of('Contents'));

    writePageImages(doc, [element], []);

    expect(isPageImage(element) && isUntouchedPageImage(element)).toBe(true);
    expect(doc.getPage(0).node.get(PDFName.of('Contents'))).toBe(before);
  });

  it('removes a deleted image from the file', async () => {
    const { doc, source } = await sample();

    writePageImages(doc, [], [source]);

    expect(imageCount(doc, 0)).toBe(0);
  });

  it('moves an image, also to another page, reusing the embedded one', async () => {
    const { doc, element } = await sample();
    const ref = doc.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).values()[0];

    writePageImages(doc, [{ ...element, pageIndex: 1, xPt: 10 }], []);

    const moved = doc.getPage(1).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).values();
    expect(moved).toEqual([ref]);
  });
});
