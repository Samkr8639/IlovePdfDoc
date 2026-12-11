import { PDFArray, PDFDict, PDFDocument, PDFName, PDFPage, PDFRef, PDFStream } from 'pdf-lib';
import { EditElement, ImageEditElement, PageImageSource } from '../models/document-model';
import { ContentOp, parseContentStream, removeUnreachableObjects, streamBytes } from './pdf-content-redactor';

type Matrix = [number, number, number, number, number, number];
type Box = { xPt: number; yPt: number; widthPt: number; heightPt: number };

/** The pdf.js operator codes needed to find images (values of pdfjsLib.OPS). */
export interface ImageOps {
  save: number;
  restore: number;
  transform: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  paintImageXObject: number;
  paintInlineImageXObject: number;
  paintImageMaskXObject: number;
}

export interface FoundImage extends Box {
  /** Position of the paint operation in the operator list. */
  opIndex: number;
  /** pdf.js object id of the decoded pixels. */
  objId: string;
}

const multiply = (a: Matrix, b: number[]): Matrix => [
  b[0] * a[0] + b[1] * a[2],
  b[0] * a[1] + b[1] * a[3],
  b[2] * a[0] + b[3] * a[2],
  b[2] * a[1] + b[3] * a[3],
  b[4] * a[0] + b[5] * a[2] + a[4],
  b[4] * a[1] + b[5] * a[3] + a[5]
];

/** Upright images only: rotated, flipped, tiny and page-sized (scan) images are left alone. */
function editableBox(m: Matrix, pageArea: number): Box | null {
  const [a, b, c, d, e, f] = m;
  if (Math.abs(b) > 0.001 || Math.abs(c) > 0.001 || a < 8 || d < 8 || a * d > pageArea * 0.9) return null;
  return { xPt: e, yPt: f, widthPt: a, heightPt: d };
}

/** Images painted directly by the page (not from inside a form), from a pdf.js operator list. */
export function findPageImages(
  list: { fnArray: ArrayLike<number>; argsArray: any[] },
  ops: ImageOps,
  pageArea: number
): FoundImage[] {
  const found: FoundImage[] = [];
  const stack: Matrix[] = [];
  const uses = new Map<string, number>();
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  let forms = 0;
  let masks = 0;
  let inline = 0;
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i];
    const args = list.argsArray[i];
    if (fn === ops.save) stack.push(ctm);
    else if (fn === ops.restore) ctm = stack.pop() ?? ctm;
    else if (fn === ops.transform) ctm = multiply(ctm, args);
    else if (fn === ops.paintFormXObjectBegin) {
      stack.push(ctm);
      forms++;
      if (args?.[0]) ctm = multiply(ctm, args[0]);
    } else if (fn === ops.paintFormXObjectEnd) {
      ctm = stack.pop() ?? ctm;
      forms--;
    } else if (fn === ops.paintImageMaskXObject) masks++;
    else if (fn === ops.paintInlineImageXObject) inline++;
    else if (fn === ops.paintImageXObject) {
      uses.set(args[0], (uses.get(args[0]) ?? 0) + 1);
      const box = forms === 0 ? editableBox(ctm, pageArea) : null;
      if (box) found.push({ ...box, opIndex: i, objId: args[0] });
    }
  }
  // When rendering, pdf.js merges runs of repeated images, which would shift the operation
  // positions used to hide one of them. Such pages are not offered for image editing.
  const merged = masks >= 3 || inline >= 10 || [...uses.values()].some((n) => n >= 3);
  return merged ? [] : found;
}

export const sameBox = (a: Box, b: Box): boolean =>
  Math.abs(a.xPt - b.xPt) < 0.5 &&
  Math.abs(a.yPt - b.yPt) < 0.5 &&
  Math.abs(a.widthPt - b.widthPt) < 0.5 &&
  Math.abs(a.heightPt - b.heightPt) < 0.5;

/** True for the element that stands for an image of the page (copies of it are new images). */
export function isPageImage(el: EditElement): el is ImageEditElement {
  return el.type === 'image' && !!el.pageImage && el.id === el.pageImage.id;
}

export function isUntouchedPageImage(el: EditElement): boolean {
  return isPageImage(el) && !el.rotation && sameBox(el, el.pageImage!);
}

const refName = (ref: PDFRef): string => `${ref.objectNumber}R${ref.generationNumber || ''}`;

/**
 * Takes moved and deleted images out of their page, and paints moved ones at their new place
 * (reusing the embedded image, so there is no quality loss).
 * `pageIndex` of each element must refer to a page of `doc`.
 */
export function writePageImages(doc: PDFDocument, elements: EditElement[], removed: PageImageSource[]): void {
  const pages = doc.getPages();
  const present = elements.filter(isPageImage);
  const kept = new Set(present.map((e) => e.id));
  const changes = new Map<PDFPage, Array<{ source: PageImageSource; moved?: ImageEditElement }>>();
  const add = (source: PageImageSource, moved?: ImageEditElement) => {
    const page = pages.find((p) => refName(p.ref) === source.pageRef);
    if (!page) return; // the page itself was deleted
    changes.set(page, [...(changes.get(page) ?? []), { source, moved }]);
  };
  for (const el of present) {
    const onOwnPage = pages[el.pageIndex] && refName(pages[el.pageIndex].ref) === el.pageImage!.pageRef;
    if (!isUntouchedPageImage(el) || !onOwnPage) add(el.pageImage!, el);
  }
  for (const source of removed) {
    if (!kept.has(source.id)) add(source);
  }

  let deleted = false;
  // Every image is taken out before any is painted again, as one may move onto another changed page.
  const repaint: Array<{ ref: PDFRef; el: ImageEditElement }> = [];
  for (const [page, list] of changes) {
    const content = pageContent(page);
    if (!content) {
      console.warn('Could not read a page to move or delete its images.');
      continue;
    }
    const xObjects = page.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    const cuts: ContentOp[] = [];
    const gone: string[] = [];
    for (const { source, moved } of list) {
      const hit = imageDraws(content, xObjects).find((d) => sameBox(d.box, source) && !cuts.includes(d.op));
      if (!hit) {
        console.warn('An edited image was not found in the page content; it is left as it was.');
        continue;
      }
      cuts.push(hit.op);
      if (moved) repaint.push({ ref: hit.ref, el: moved });
      else gone.push(hit.name);
    }
    if (!cuts.length) continue;
    const rest = splice(content, cuts);
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(wrap(rest))));
    // A deleted image must not stay in the file.
    const stillUsed = new Set(imageDraws(rest, xObjects).map((d) => d.name));
    const unused = gone.filter((name) => !stillUsed.has(name));
    if (unused.length) {
      dropXObjects(page, unused);
      deleted = true;
    }
  }

  for (const { ref, el } of repaint) {
    const page = pages[el.pageIndex];
    if (!page) continue;
    const name = page.node.newXObject('PtImage', ref);
    const content = pageContent(page);
    if (!content) continue;
    const draw = `\nq ${placement(el).map((v) => +v.toFixed(4)).join(' ')} cm ${name.asString()} Do Q\n`;
    const out = new Uint8Array([...wrap(content), ...new TextEncoder().encode(draw)]);
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(out)));
  }
  if (deleted) removeUnreachableObjects(doc);
}

/** Matrix that paints the unit square onto the element, rotated clockwise about its centre. */
function placement(el: ImageEditElement): Matrix {
  const rad = (-(el.rotation || 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
  const { widthPt: w, heightPt: h } = el;
  const cx = el.xPt + w / 2;
  const cy = el.yPt + h / 2;
  return [w * cos, w * sin, -h * sin, h * cos, cx - (w * cos - h * sin) / 2, cy - (w * sin + h * cos) / 2];
}

/** Every image XObject the content paints, with where it paints it. */
function imageDraws(content: Uint8Array, xObjects: PDFDict | undefined) {
  const draws: Array<{ op: ContentOp; name: string; ref: PDFRef; box: Box }> = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  for (const op of parseContentStream(content)) {
    if (op.op === 'q') stack.push(ctm);
    else if (op.op === 'Q') ctm = stack.pop() ?? ctm;
    else if (op.op === 'cm') ctm = multiply(ctm, op.operands.map((t: any) => Number(t.v)));
    else if (op.op === 'Do') {
      const operand = op.operands[0] as { v?: unknown } | undefined;
      const name = String(operand?.v ?? '');
      const ref = xObjects?.get(PDFName.of(name));
      const stream = ref instanceof PDFRef ? xObjects!.context.lookup(ref) : undefined;
      if (!(ref instanceof PDFRef) || !(stream instanceof PDFStream)) continue;
      if (stream.dict.lookup(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;
      const [a, , , d, e, f] = ctm;
      draws.push({ op, name, ref, box: { xPt: e, yPt: f, widthPt: a, heightPt: d } });
    }
  }
  return draws;
}

function pageContent(page: PDFPage): Uint8Array | null {
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((c) => page.doc.context.lookup(c)) : [contents];
  const bytes: number[] = [];
  for (const stream of streams) {
    if (!stream) continue;
    const part = streamBytes(stream);
    if (!part) return null;
    for (const b of part) bytes.push(b);
    bytes.push(0x0a);
  }
  return new Uint8Array(bytes);
}

function splice(content: Uint8Array, cuts: ContentOp[]): Uint8Array {
  const out = content.slice();
  for (const op of cuts) out.fill(0x20, op.start, op.end);
  return out;
}

/** Keeps whatever the existing content leaves behind from affecting what is added after it. */
function wrap(content: Uint8Array): Uint8Array {
  const text = new TextEncoder();
  return new Uint8Array([...text.encode('q\n'), ...content, ...text.encode('\nQ\n')]);
}

/** Resources may be shared between pages, so this page gets its own copy before entries go. */
function dropXObjects(page: PDFPage, names: string[]): void {
  const context = page.doc.context;
  const resources = page.node.Resources()!.clone(context);
  const xObjects = resources.lookup(PDFName.of('XObject'), PDFDict).clone(context);
  for (const name of names) xObjects.delete(PDFName.of(name));
  resources.set(PDFName.of('XObject'), xObjects);
  page.node.set(PDFName.of('Resources'), resources);
}
