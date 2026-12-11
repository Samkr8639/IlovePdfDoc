import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFPage,
  PDFRef,
  PDFString,
  degrees,
  drawEllipse,
  fill,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  setFillingRgbColor,
  setGraphicsState,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  closePath,
  stroke,
  fillAndStroke,
  rgb,
  LineCapStyle,
  LineJoinStyle
} from 'pdf-lib';
import {
  DrawEditElement,
  EditElement,
  HighlightEditElement,
  LinkEditElement,
  NoteEditElement,
  ShapeEditElement
} from '../models/document-model';
import { normalizeSafeLinkUrl } from '../utils/rich-text-sanitizer';
import { removeUnreachableObjects } from './pdf-content-redactor';

// Hidden, NoView, ReadOnly or Locked annotations are left as they are.
const UNTOUCHABLE_FLAGS = 2 | 32 | 64 | 128;

type Importable = HighlightEditElement | ShapeEditElement | DrawEditElement | NoteEditElement | LinkEditElement;
type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
type Part = DistributiveOmit<Importable, 'id' | 'pageIndex' | 'annot'>;

/** pdf.js names an annotation after its object reference: "12R", or "12R1" for later generations. */
export const annotationId = (ref: PDFRef): string =>
  `${ref.objectNumber}R${ref.generationNumber || ''}`;

const elementId = (ref: string, part: number): string => `annot-${ref}-${part}`;

/** True for the element that stands for an annotation of the PDF (copies of it are new objects). */
export function isImportedElement(el: EditElement): boolean {
  return !!el.annot && el.id === elementId(el.annot.ref, el.annot.part);
}

/** Everything the user can change; page order is not part of it. */
function fingerprint(el: EditElement): string {
  const e = el as unknown as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
  const keys = ['xPt', 'yPt', 'widthPt', 'heightPt', 'rotation', 'color', 'opacity', 'strokeColor', 'fillColor', 'strokeWidth', 'url', 'text'];
  const points = (e['points'] as Array<{ xPt: number; yPt: number }> | undefined)?.map((p) => [n(p.xPt), n(p.yPt)]);
  return JSON.stringify([...keys.map((k) => n(e[k]) ?? 0), points ?? 0]);
}

export function isImportedUnchanged(el: EditElement): boolean {
  return isImportedElement(el) && fingerprint(el) === el.annot!.key;
}

/**
 * Highlights, rectangles, ellipses, freehand ink, sticky notes and web links already in the
 * PDF, as editor elements. Other annotation types stay part of the page.
 */
export function readAnnotations(doc: PDFDocument): EditElement[] {
  const result: EditElement[] = [];
  doc.getPages().forEach((page, pageIndex) => {
    const annots = page.node.Annots();
    for (let i = 0; annots && i < annots.size(); i++) {
      try {
        const raw = annots.get(i);
        const dict = annots.lookup(i);
        if (!(raw instanceof PDFRef) || !(dict instanceof PDFDict)) continue;
        if (((dict.lookup(PDFName.of('F')) as PDFNumber | undefined)?.asNumber() ?? 0) & UNTOUCHABLE_FLAGS) continue;
        if (dict.has(PDFName.of('IRT'))) continue; // replies belong to their parent note
        const ref = annotationId(raw);
        const parts = describe(dict);
        parts.forEach((part, index) => {
          const el = {
            ...part,
            id: elementId(ref, index),
            pageIndex,
            ...(parts.length > 1 ? { groupId: `annot-${ref}` } : {})
          } as Importable;
          el.annot = { ref, part: index, parts: parts.length, key: fingerprint(el) };
          result.push(el);
        });
      } catch (err) {
        console.warn(`Could not read an annotation on page ${pageIndex + 1}:`, err);
      }
    }
  });
  return result;
}

function describe(dict: PDFDict): Part[] {
  const subtype = (dict.lookup(PDFName.of('Subtype')) as PDFName | undefined)?.decodeText();
  const rect = numbers(dict.lookup(PDFName.of('Rect')));
  if (rect.length !== 4) return [];
  const box = bounds([[rect[0], rect[1]], [rect[2], rect[3]]]);
  if (box.widthPt <= 0 || box.heightPt <= 0) return [];
  const color = hex(numbers(dict.lookup(PDFName.of('C'))));

  switch (subtype) {
    case 'Highlight': {
      const quads = numbers(dict.lookup(PDFName.of('QuadPoints')));
      const boxes: Array<ReturnType<typeof bounds>> = [];
      for (let q = 0; q + 8 <= quads.length; q += 8) {
        boxes.push(bounds(pairs(quads.slice(q, q + 8))));
      }
      const opacity = (dict.lookup(PDFName.of('CA')) as PDFNumber | undefined)?.asNumber() ?? 0.4;
      return (boxes.length ? boxes : [box]).map((b) => ({ type: 'highlight', ...b, color: color ?? '#FFFF00', opacity }));
    }
    case 'Square':
    case 'Circle':
      return [{
        type: 'shape',
        shapeType: subtype === 'Square' ? 'rectangle' : 'circle',
        ...box,
        strokeColor: color ?? 'transparent',
        fillColor: hex(numbers(dict.lookup(PDFName.of('IC')))) ?? 'transparent',
        strokeWidth: borderWidth(dict)
      }];
    case 'Ink': {
      const list = dict.lookup(PDFName.of('InkList'));
      if (!(list instanceof PDFArray)) return [];
      const strokes: Part[] = [];
      for (let s = 0; s < list.size(); s++) {
        const points = pairs(numbers(list.lookup(s)));
        if (points.length < 2) continue;
        strokes.push({
          type: 'draw',
          ...bounds(points),
          points: points.map(([xPt, yPt]) => ({ xPt, yPt })),
          strokeColor: color ?? '#000000',
          strokeWidth: borderWidth(dict)
        });
      }
      return strokes;
    }
    case 'Text': {
      const contents = dict.lookup(PDFName.of('Contents'));
      const text = contents instanceof PDFString || contents instanceof PDFHexString ? contents.decodeText() : '';
      return [{ type: 'note', ...box, text }];
    }
    case 'Link': {
      const action = dict.lookup(PDFName.of('A'));
      const uri = action instanceof PDFDict ? action.lookup(PDFName.of('URI')) : undefined;
      if (!(uri instanceof PDFString || uri instanceof PDFHexString)) return []; // internal links stay
      const url = normalizeSafeLinkUrl(uri.decodeText());
      return url ? [{ type: 'link', ...box, url }] : [];
    }
    default:
      return [];
  }
}

/**
 * Applies edits and deletions to the PDF's own annotations. Unchanged ones are not touched.
 * `pageIndex` of each element must refer to a page of `doc`.
 * @param importedRefs every annotation that was imported, so that deleted ones can be told apart.
 */
export function writeAnnotations(
  doc: PDFDocument,
  elements: EditElement[],
  importedRefs: ReadonlySet<string>,
  toRgb: (color: string) => [number, number, number] | null
): void {
  if (!importedRefs.size) return;
  const groups = new Map<string, Importable[]>();
  for (const el of elements) {
    if (!isImportedElement(el)) continue;
    const list = groups.get(el.annot!.ref) ?? [];
    list.push(el as Importable);
    groups.set(el.annot!.ref, list);
  }

  let removedAny = false;
  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const removed = new Set<string>();
    for (let i = 0; i < annots.size(); i++) {
      const raw = annots.get(i);
      const dict = annots.lookup(i);
      if (!(raw instanceof PDFRef) || !(dict instanceof PDFDict)) continue;
      const ref = annotationId(raw);
      if (!importedRefs.has(ref)) continue;
      const parts = groups.get(ref);
      if (!parts) {
        removed.add(ref);
      } else if (parts.length !== parts[0].annot!.parts || !parts.every(isImportedUnchanged)) {
        rewrite(doc, dict, parts, toRgb);
      }
    }
    if (removed.size) {
      removeAnnotations(page, removed);
      removedAny = true;
    }
  }
  // A deleted comment's text must not linger in the file.
  if (removedAny) removeUnreachableObjects(doc);
}

/** Removes annotations along with their popups and replies. */
function removeAnnotations(page: PDFPage, removed: Set<string>): void {
  const annots = page.node.Annots()!;
  const kept = page.doc.context.obj([]);
  for (let i = 0; i < annots.size(); i++) {
    const raw = annots.get(i);
    const dict = annots.lookup(i);
    if (raw instanceof PDFRef && removed.has(annotationId(raw))) continue;
    if (dict instanceof PDFDict) {
      const owner = dict.get(PDFName.of('IRT')) ?? dict.get(PDFName.of('Parent'));
      if (owner instanceof PDFRef && removed.has(annotationId(owner))) continue;
    }
    kept.push(raw);
  }
  page.node.set(PDFName.of('Annots'), kept);
}

function rewrite(
  doc: PDFDocument,
  dict: PDFDict,
  parts: Importable[],
  toRgb: (color: string) => [number, number, number] | null
): void {
  const context = doc.context;
  const set = (key: string, value: unknown) => dict.set(PDFName.of(key), context.obj(value as any));
  const drop = (...keys: string[]) => keys.forEach((k) => dict.delete(PDFName.of(k)));
  const first = parts[0];

  if (first.type === 'note') {
    set('Rect', rectOf([corners(first)]));
    dict.set(PDFName.of('Contents'), PDFHexString.fromText(first.text));
    drop('RC');
    return;
  }
  if (first.type === 'link') {
    set('Rect', rectOf([corners(first)]));
    const url = normalizeSafeLinkUrl(first.url);
    if (url) dict.set(PDFName.of('A'), context.obj({ Type: 'Action', S: 'URI', URI: PDFString.of(url) }));
    drop('QuadPoints', 'Dest', 'PA');
    return;
  }

  // Drawn annotations need a fresh appearance, or viewers keep showing the old one.
  const operators: PDFOperator[] = [pushGraphicsState()];
  let resources = {};
  let rect: number[];
  if (first.type === 'highlight') {
    const highlights = parts as HighlightEditElement[];
    const quads = highlights.map(corners);
    const color = toRgb(first.color) ?? [1, 1, 0];
    rect = rectOf(quads);
    set('C', color);
    set('CA', first.opacity);
    // QuadPoints order: top-left, top-right, bottom-left, bottom-right.
    set('QuadPoints', quads.flatMap(([bl, br, tr, tl]) => [...tl, ...tr, ...bl, ...br]));
    resources = { ExtGState: { GS0: { Type: 'ExtGState', ca: first.opacity, BM: 'Multiply' } } };
    operators.push(setGraphicsState('GS0'), setFillingRgbColor(...color));
    for (const quad of quads) operators.push(...path(quad), closePath(), fill());
  } else if (first.type === 'shape') {
    const line = toRgb(first.strokeColor);
    const area = toRgb(first.fillColor);
    const width = line ? first.strokeWidth : 0;
    // The border lies inside the annotation rectangle.
    const inner = {
      ...first,
      xPt: first.xPt + width / 2,
      yPt: first.yPt + width / 2,
      widthPt: Math.max(0, first.widthPt - width),
      heightPt: Math.max(0, first.heightPt - width)
    };
    rect = rectOf([corners(first)]);
    set('C', line ?? []);
    set('IC', area ?? []);
    set('BS', { W: width });
    if (line) operators.push(setStrokingRgbColor(...line), setLineWidth(width));
    if (area) operators.push(setFillingRgbColor(...area));
    if (first.shapeType === 'circle') {
      operators.push(
        ...drawEllipse({
          x: inner.xPt + inner.widthPt / 2,
          y: inner.yPt + inner.heightPt / 2,
          xScale: inner.widthPt / 2,
          yScale: inner.heightPt / 2,
          rotate: degrees(-(first.rotation || 0)),
          color: area ? rgb(...area) : undefined,
          borderColor: line ? rgb(...line) : undefined,
          borderWidth: width
        })
      );
    } else if (line || area) {
      operators.push(...path(corners(inner)), closePath(), line && area ? fillAndStroke() : line ? stroke() : fill());
    }
  } else {
    const strokes = (parts as DrawEditElement[]).map((p) => {
      const turn = rotator(p);
      return p.points.map((pt) => turn(pt.xPt, pt.yPt));
    });
    const color = toRgb(first.strokeColor) ?? [0, 0, 0];
    const pad = first.strokeWidth;
    const [x0, y0, x1, y1] = rectOf(strokes);
    rect = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    set('C', color);
    set('BS', { W: first.strokeWidth });
    set('InkList', strokes.map((s) => s.flat()));
    operators.push(
      setStrokingRgbColor(...color),
      setLineWidth(first.strokeWidth),
      setLineCap(LineCapStyle.Round),
      setLineJoin(LineJoinStyle.Round)
    );
    for (const points of strokes) operators.push(...path(points), stroke());
  }
  operators.push(popGraphicsState());

  set('Rect', rect);
  drop('Border', 'BE', 'RD', 'AS', 'RC');
  // The box is in page coordinates and equal to Rect, so it maps onto the page unchanged.
  const appearance = context.formXObject(operators, { BBox: context.obj(rect), Resources: context.obj(resources) });
  set('AP', { N: context.register(appearance) });
}

type Point = [number, number];

/** Same rotation (clockwise degrees about the centre) as the page export uses. */
function rotator(el: EditElement): (x: number, y: number) => Point {
  const rad = (-(el.rotation || 0) * Math.PI) / 180;
  const cx = el.xPt + el.widthPt / 2;
  const cy = el.yPt + el.heightPt / 2;
  return (x, y) => [
    cx + (x - cx) * Math.cos(rad) - (y - cy) * Math.sin(rad),
    cy + (x - cx) * Math.sin(rad) + (y - cy) * Math.cos(rad)
  ];
}

/** Bottom-left, bottom-right, top-right, top-left. */
function corners(el: EditElement): Point[] {
  const turn = rotator(el);
  const { xPt: x, yPt: y, widthPt: w, heightPt: h } = el;
  return [turn(x, y), turn(x + w, y), turn(x + w, y + h), turn(x, y + h)];
}

function path(points: Point[]): PDFOperator[] {
  return points.map(([x, y], i) => (i ? lineTo(x, y) : moveTo(x, y)));
}

function rectOf(shapes: Point[][]): number[] {
  const b = bounds(shapes.flat());
  return [b.xPt, b.yPt, b.xPt + b.widthPt, b.yPt + b.heightPt];
}

function bounds(points: number[][]): { xPt: number; yPt: number; widthPt: number; heightPt: number } {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const xPt = Math.min(...xs);
  const yPt = Math.min(...ys);
  return { xPt, yPt, widthPt: Math.max(...xs) - xPt, heightPt: Math.max(...ys) - yPt };
}

function pairs(values: number[]): Point[] {
  const result: Point[] = [];
  for (let i = 0; i + 1 < values.length; i += 2) result.push([values[i], values[i + 1]]);
  return result;
}

function numbers(value: unknown): number[] {
  if (!(value instanceof PDFArray)) return [];
  const result: number[] = [];
  for (let i = 0; i < value.size(); i++) {
    const item = value.lookup(i);
    if (item instanceof PDFNumber) result.push(item.asNumber());
  }
  return result;
}

/** A PDF colour array (gray, RGB or CMYK) as #RRGGBB; null when there is none. */
function hex(c: number[]): string | null {
  const channels =
    c.length === 1 ? [c[0], c[0], c[0]]
    : c.length === 3 ? c
    : c.length === 4 ? [0, 1, 2].map((i) => (1 - c[i]) * (1 - c[3]))
    : null;
  return channels
    ? '#' + channels.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
    : null;
}

function borderWidth(dict: PDFDict): number {
  const style = dict.lookup(PDFName.of('BS'));
  const w = style instanceof PDFDict ? style.lookup(PDFName.of('W')) : undefined;
  if (w instanceof PDFNumber) return w.asNumber();
  return numbers(dict.lookup(PDFName.of('Border')))[2] ?? 1;
}
