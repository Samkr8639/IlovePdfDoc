import {
  PDFArray,
  PDFContext,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFPage,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  StandardFontEmbedder,
  StandardFonts,
  decodePDFRawStream
} from 'pdf-lib';

/**
 * PDF content redactor.
 *
 * Removes page content (text glyphs, images, vector paths, annotations) that lies
 * under a set of rectangular regions by rewriting the page content streams. This is
 * what makes "Redact", "Whiteout" and "Edit existing text" truly remove the original
 * content from the exported file instead of merely painting over it.
 *
 * Coordinates are PDF default user space (points, bottom-left origin) — the same
 * space pdf-lib's drawing APIs use.
 */

export interface RedactRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * - `erase-text`: remove only text glyphs whose centre lies in the rect (edited lines, whiteout).
 *   Backgrounds, images and vector art stay intact.
 * - `redact`: remove every glyph touching the rect, images (pixels blacked out or image dropped),
 *   vector paths fully inside, inline images and annotations touching the rect.
 */
export type RemovalMode = 'erase-text' | 'redact';

export interface RemovalRegion {
  id: string;
  rect: RedactRect;
  mode: RemovalMode;
}

export interface RemovalResult {
  /** Number of glyphs removed per region id. */
  glyphsRemoved: Map<string, number>;
  imagesRedacted: number;
  imagesRemoved: number;
  pathsRemoved: number;
  annotationsRemoved: number;
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Matrix helpers (PDF row-vector convention: p' = p × M)
// ---------------------------------------------------------------------------

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function mul(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5]
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function invert(m: Matrix): Matrix | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return null;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det
  ];
}

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function bboxOfPoints(points: Array<[number, number]>): BBox {
  const b: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    if (x < b.minX) b.minX = x;
    if (y < b.minY) b.minY = y;
    if (x > b.maxX) b.maxX = x;
    if (y > b.maxY) b.maxY = y;
  }
  return b;
}

function rectToBBox(r: RedactRect): BBox {
  return {
    minX: Math.min(r.x, r.x + r.width),
    minY: Math.min(r.y, r.y + r.height),
    maxX: Math.max(r.x, r.x + r.width),
    maxY: Math.max(r.y, r.y + r.height)
  };
}

function intersects(a: BBox, b: BBox, minOverlap = 0.01): boolean {
  return (
    Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > minOverlap &&
    Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) > minOverlap
  );
}

function contains(outer: BBox, inner: BBox, tolerance = 0.5): boolean {
  return (
    inner.minX >= outer.minX - tolerance &&
    inner.maxX <= outer.maxX + tolerance &&
    inner.minY >= outer.minY - tolerance &&
    inner.maxY <= outer.maxY + tolerance
  );
}

function pointInside(b: BBox, x: number, y: number, tolerance = 0.5): boolean {
  return x >= b.minX - tolerance && x <= b.maxX + tolerance && y >= b.minY - tolerance && y <= b.maxY + tolerance;
}

// ---------------------------------------------------------------------------
// Content stream tokenizer
// ---------------------------------------------------------------------------

type Tok =
  | { k: 'num'; v: number }
  | { k: 'name'; v: string }
  | { k: 'str'; bytes: Uint8Array }
  | { k: 'arr'; items: Tok[] }
  | { k: 'dict'; items: Tok[] }
  | { k: 'kw'; v: string };

export interface ContentOp {
  op: string;
  operands: Tok[];
  start: number;
  end: number;
  /** For inline images: parsed dictionary tokens. */
  inlineDict?: Tok[];
}

const WS = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);

function isRegular(c: number): boolean {
  return !WS.has(c) && !DELIM.has(c);
}

class ContentParser {
  i = 0;
  constructor(private readonly d: Uint8Array) {}

  private skipWs(): void {
    const d = this.d;
    while (this.i < d.length) {
      const c = d[this.i];
      if (WS.has(c)) {
        this.i++;
      } else if (c === 0x25) {
        while (this.i < d.length && d[this.i] !== 0x0a && d[this.i] !== 0x0d) this.i++;
      } else {
        break;
      }
    }
  }

  parse(): ContentOp[] {
    const ops: ContentOp[] = [];
    let operands: Tok[] = [];
    let opStart = -1;
    const d = this.d;

    while (true) {
      this.skipWs();
      if (this.i >= d.length) break;
      if (opStart < 0) opStart = this.i;
      const c = d[this.i];

      if (c === 0x2f || c === 0x28 || c === 0x3c || c === 0x5b || this.isNumberStart(c)) {
        operands.push(this.parseObject());
        continue;
      }
      if (c === 0x29 || c === 0x3e || c === 0x5d || c === 0x7b || c === 0x7d) {
        // Stray delimiter – skip it defensively.
        this.i++;
        continue;
      }

      const word = this.readWord();
      if (word === 'true' || word === 'false' || word === 'null') {
        operands.push({ k: 'kw', v: word });
        continue;
      }
      if (word === 'BI') {
        const inlineDict = this.parseInlineImageDict();
        const end = this.skipInlineImageData();
        ops.push({ op: 'BI', operands: [], start: opStart, end, inlineDict });
      } else {
        ops.push({ op: word, operands, start: opStart, end: this.i });
      }
      operands = [];
      opStart = -1;
    }
    return ops;
  }

  private isNumberStart(c: number): boolean {
    return (c >= 0x30 && c <= 0x39) || c === 0x2b || c === 0x2d || c === 0x2e;
  }

  private readWord(): string {
    const d = this.d;
    const s = this.i;
    while (this.i < d.length && isRegular(d[this.i])) this.i++;
    if (this.i === s) this.i++; // guarantee progress
    return latin1(d, s, this.i);
  }

  parseObject(): Tok {
    this.skipWs();
    const d = this.d;
    const c = d[this.i];
    if (c === 0x2f) {
      this.i++;
      const s = this.i;
      while (this.i < d.length && isRegular(d[this.i])) this.i++;
      return { k: 'name', v: decodeName(latin1(d, s, this.i)) };
    }
    if (c === 0x28) return { k: 'str', bytes: this.parseLiteralString() };
    if (c === 0x3c) {
      if (d[this.i + 1] === 0x3c) {
        this.i += 2;
        const items: Tok[] = [];
        while (true) {
          this.skipWs();
          if (this.i >= d.length) break;
          if (d[this.i] === 0x3e && d[this.i + 1] === 0x3e) {
            this.i += 2;
            break;
          }
          items.push(this.parseObject());
        }
        return { k: 'dict', items };
      }
      return { k: 'str', bytes: this.parseHexString() };
    }
    if (c === 0x5b) {
      this.i++;
      const items: Tok[] = [];
      while (true) {
        this.skipWs();
        if (this.i >= d.length) break;
        if (d[this.i] === 0x5d) {
          this.i++;
          break;
        }
        items.push(this.parseObject());
      }
      return { k: 'arr', items };
    }
    if (this.isNumberStart(c)) {
      const s = this.i;
      this.i++;
      while (this.i < d.length && ((d[this.i] >= 0x30 && d[this.i] <= 0x39) || d[this.i] === 0x2e)) this.i++;
      const v = parseFloat(latin1(d, s, this.i));
      return { k: 'num', v: Number.isFinite(v) ? v : 0 };
    }
    const word = this.readWord();
    return { k: 'kw', v: word };
  }

  private parseLiteralString(): Uint8Array {
    const d = this.d;
    const out: number[] = [];
    let depth = 1;
    this.i++; // skip '('
    while (this.i < d.length) {
      let c = d[this.i++];
      if (c === 0x5c) {
        c = d[this.i++];
        switch (c) {
          case 0x6e: out.push(0x0a); break;
          case 0x72: out.push(0x0d); break;
          case 0x74: out.push(0x09); break;
          case 0x62: out.push(0x08); break;
          case 0x66: out.push(0x0c); break;
          case 0x0d:
            if (d[this.i] === 0x0a) this.i++;
            break;
          case 0x0a:
            break;
          default:
            if (c >= 0x30 && c <= 0x37) {
              let v = c - 0x30;
              for (let n = 0; n < 2 && d[this.i] >= 0x30 && d[this.i] <= 0x37; n++) {
                v = v * 8 + (d[this.i++] - 0x30);
              }
              out.push(v & 0xff);
            } else if (c !== undefined) {
              out.push(c);
            }
        }
        continue;
      }
      if (c === 0x28) depth++;
      if (c === 0x29) {
        depth--;
        if (depth === 0) break;
      }
      out.push(c);
    }
    return Uint8Array.from(out);
  }

  private parseHexString(): Uint8Array {
    const d = this.d;
    this.i++; // skip '<'
    const nibbles: number[] = [];
    while (this.i < d.length && d[this.i] !== 0x3e) {
      const v = hexVal(d[this.i++]);
      if (v >= 0) nibbles.push(v);
    }
    this.i++; // skip '>'
    if (nibbles.length % 2) nibbles.push(0);
    const out = new Uint8Array(nibbles.length / 2);
    for (let n = 0; n < out.length; n++) out[n] = (nibbles[2 * n] << 4) | nibbles[2 * n + 1];
    return out;
  }

  private parseInlineImageDict(): Tok[] {
    const items: Tok[] = [];
    const d = this.d;
    while (true) {
      this.skipWs();
      if (this.i >= d.length) break;
      if (d[this.i] === 0x49 && d[this.i + 1] === 0x44 && (this.i + 2 >= d.length || !isRegular(d[this.i + 2]))) {
        this.i += 2;
        break;
      }
      items.push(this.parseObject());
    }
    return items;
  }

  private skipInlineImageData(): number {
    const d = this.d;
    this.i++; // single whitespace after ID
    while (this.i < d.length) {
      if (
        WS.has(d[this.i]) &&
        d[this.i + 1] === 0x45 &&
        d[this.i + 2] === 0x49 &&
        (this.i + 3 >= d.length || !isRegular(d[this.i + 3]))
      ) {
        this.i += 3;
        return this.i;
      }
      this.i++;
    }
    return this.i;
  }
}

function hexVal(c: number): number {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x37;
  if (c >= 0x61 && c <= 0x66) return c - 0x57;
  return -1;
}

function latin1(d: Uint8Array, s: number, e: number): string {
  let out = '';
  for (let n = s; n < e; n++) out += String.fromCharCode(d[n]);
  return out;
}

function decodeName(raw: string): string {
  return raw.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

export function parseContentStream(data: Uint8Array): ContentOp[] {
  return new ContentParser(data).parse();
}

// ---------------------------------------------------------------------------
// Serialisation
// ---------------------------------------------------------------------------

function fmtNum(v: number): string {
  if (Number.isInteger(v)) return String(v);
  const s = v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}

function encodeName(v: string): string {
  let out = '/';
  for (const ch of v) {
    const c = ch.charCodeAt(0);
    if (c < 0x21 || c > 0x7e || c === 0x23 || DELIM.has(c)) {
      out += '#' + c.toString(16).padStart(2, '0');
    } else {
      out += ch;
    }
  }
  return out;
}

function toHex(bytes: Uint8Array): string {
  let s = '<';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s + '>';
}

function serializeTok(t: Tok): string {
  switch (t.k) {
    case 'num': return fmtNum(t.v);
    case 'name': return encodeName(t.v);
    case 'str': return toHex(t.bytes);
    case 'arr': return '[' + t.items.map(serializeTok).join(' ') + ']';
    case 'dict': return '<<' + t.items.map(serializeTok).join(' ') + '>>';
    case 'kw': return t.v;
  }
}

function serializeOp(operands: Tok[], op: string): string {
  return (operands.length ? operands.map(serializeTok).join(' ') + ' ' : '') + op;
}

function encodeLatin1(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let n = 0; n < s.length; n++) out[n] = s.charCodeAt(n) & 0xff;
  return out;
}

// ---------------------------------------------------------------------------
// Font metrics
// ---------------------------------------------------------------------------

export interface FontMetrics {
  bytesPerCode: 1 | 2;
  /** Glyph advance width in text-space units (already scaled, i.e. width/1000). */
  width(code: number): number;
  ascent: number;
  descent: number;
}

const STANDARD_FONT_NAMES = new Set<string>(Object.values(StandardFonts));

/** WinAnsi codes 0x80-0x9F mapped to Unicode. */
export const WIN_ANSI_HIGH: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021,
  0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018,
  0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc,
  0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178
};

const standardEmbedderCache = new Map<string, StandardFontEmbedder>();

function standardWidth(fontName: string, code: number): number | undefined {
  try {
    let embedder = standardEmbedderCache.get(fontName);
    if (!embedder) {
      embedder = StandardFontEmbedder.for(fontName as any);
      standardEmbedderCache.set(fontName, embedder);
    }
    const cp = WIN_ANSI_HIGH[code] ?? code;
    if (cp < 0x20) return 0;
    return embedder.widthOfTextAtSize(String.fromCharCode(cp), 1);
  } catch {
    return undefined;
  }
}

function num(obj: PDFObject | undefined): number | undefined {
  return obj instanceof PDFNumber ? obj.asNumber() : undefined;
}

export function buildFontMetrics(context: PDFContext, fontDict: PDFDict | undefined): FontMetrics {
  const fallback: FontMetrics = { bytesPerCode: 1, width: () => 0.5, ascent: 0.8, descent: -0.2 };
  if (!fontDict) return fallback;

  const subtype = fontDict.lookup(PDFName.of('Subtype'));
  const subtypeName = subtype instanceof PDFName ? subtype.decodeText() : '';

  const descriptorMetrics = (descDict: PDFDict | undefined): { ascent: number; descent: number; missing?: number } => {
    let ascent = 0.8;
    let descent = -0.2;
    let missing: number | undefined;
    if (descDict) {
      const a = num(descDict.lookup(PDFName.of('Ascent')));
      const d = num(descDict.lookup(PDFName.of('Descent')));
      const m = num(descDict.lookup(PDFName.of('MissingWidth')));
      if (a !== undefined && a > 0) ascent = Math.min(1.2, Math.max(0.5, a / 1000));
      if (d !== undefined && d < 0) descent = Math.max(-0.5, Math.min(0, d / 1000));
      if (m !== undefined) missing = m / 1000;
    }
    return { ascent, descent, missing };
  };

  if (subtypeName === 'Type0') {
    const descendants = fontDict.lookup(PDFName.of('DescendantFonts'));
    const cid = descendants instanceof PDFArray ? descendants.lookup(0) : undefined;
    const cidDict = cid instanceof PDFDict ? cid : undefined;
    const dw = num(cidDict?.lookup(PDFName.of('DW'))) ?? 1000;
    const widths = new Map<number, number>();
    const w = cidDict?.lookup(PDFName.of('W'));
    if (w instanceof PDFArray) {
      let n = 0;
      while (n < w.size()) {
        const first = num(w.lookup(n));
        const next = w.lookup(n + 1);
        if (first === undefined) break;
        if (next instanceof PDFArray) {
          for (let j = 0; j < next.size(); j++) {
            const v = num(next.lookup(j));
            if (v !== undefined) widths.set(first + j, v);
          }
          n += 2;
        } else {
          const last = num(next);
          const v = num(w.lookup(n + 2));
          if (last === undefined || v === undefined) break;
          for (let c = first; c <= last && c - first < 65536; c++) widths.set(c, v);
          n += 3;
        }
      }
    }
    const desc = cidDict?.lookup(PDFName.of('FontDescriptor'));
    const { ascent, descent } = descriptorMetrics(desc instanceof PDFDict ? desc : undefined);
    // Identity-H/V and most predefined CJK CMaps use 2-byte codes; CID == code for Identity.
    return { bytesPerCode: 2, width: (code) => (widths.get(code) ?? dw) / 1000, ascent, descent };
  }

  let scale = 0.001;
  if (subtypeName === 'Type3') {
    const fm = fontDict.lookup(PDFName.of('FontMatrix'));
    const a = fm instanceof PDFArray ? num(fm.lookup(0)) : undefined;
    if (a !== undefined) scale = a;
  }

  const firstChar = num(fontDict.lookup(PDFName.of('FirstChar'))) ?? 0;
  const widthsArr = fontDict.lookup(PDFName.of('Widths'));
  const widths: number[] = [];
  if (widthsArr instanceof PDFArray) {
    for (let j = 0; j < widthsArr.size(); j++) widths.push(num(widthsArr.lookup(j)) ?? 0);
  }
  const desc = fontDict.lookup(PDFName.of('FontDescriptor'));
  const { ascent, descent, missing } = descriptorMetrics(desc instanceof PDFDict ? desc : undefined);

  const baseFontObj = fontDict.lookup(PDFName.of('BaseFont'));
  const baseFont = baseFontObj instanceof PDFName ? baseFontObj.decodeText().replace(/^[A-Z]{6}\+/, '') : '';
  const isStandard = STANDARD_FONT_NAMES.has(baseFont);

  void context;
  return {
    bytesPerCode: 1,
    width: (code) => {
      const idx = code - firstChar;
      if (idx >= 0 && idx < widths.length) return widths[idx] * scale;
      if (isStandard) {
        const sw = standardWidth(baseFont, code);
        if (sw !== undefined) return sw;
      }
      return missing ?? 0.5;
    },
    ascent: subtypeName === 'Type3' ? 0.8 : ascent,
    descent: subtypeName === 'Type3' ? -0.2 : descent
  };
}

// ---------------------------------------------------------------------------
// Resource handling (copy-on-write so shared resources are never mutated)
// ---------------------------------------------------------------------------

class ResourceScope {
  private xobjectClone: PDFDict | undefined;
  private counter = 0;

  constructor(
    private readonly context: PDFContext,
    public resources: PDFDict | undefined,
    /** Called when this scope's resources dict had to be cloned. */
    private readonly onResourcesCloned: (dict: PDFDict) => void
  ) {}

  lookupXObject(name: string): { obj: PDFObject | undefined; ref: PDFRef | undefined } {
    const xo = this.resources?.lookup(PDFName.of('XObject'));
    if (!(xo instanceof PDFDict)) return { obj: undefined, ref: undefined };
    const raw = xo.get(PDFName.of(name));
    const ref = raw instanceof PDFRef ? raw : undefined;
    return { obj: xo.lookup(PDFName.of(name)), ref };
  }

  lookupFont(name: string): { dict: PDFDict | undefined; key: PDFObject | undefined } {
    const fonts = this.resources?.lookup(PDFName.of('Font'));
    if (!(fonts instanceof PDFDict)) return { dict: undefined, key: undefined };
    const raw = fonts.get(PDFName.of(name));
    const dict = fonts.lookup(PDFName.of(name));
    return { dict: dict instanceof PDFDict ? dict : undefined, key: raw };
  }

  private ensureXObjectClone(): PDFDict {
    if (!this.xobjectClone) {
      const resClone = this.resources ? (this.resources.clone(this.context) as PDFDict) : this.context.obj({});
      const xo = resClone.lookup(PDFName.of('XObject'));
      const xoClone = xo instanceof PDFDict ? (xo.clone(this.context) as PDFDict) : this.context.obj({});
      resClone.set(PDFName.of('XObject'), xoClone);
      this.resources = resClone;
      this.xobjectClone = xoClone;
      this.onResourcesCloned(resClone);
    }
    return this.xobjectClone;
  }

  /** Registers a replacement XObject under a fresh name and returns that name. */
  addXObject(base: string, ref: PDFRef): string {
    const xo = this.ensureXObjectClone();
    let name = '';
    do {
      name = `${base}_rd${++this.counter}`;
    } while (xo.has(PDFName.of(name)));
    xo.set(PDFName.of(name), ref);
    return name;
  }

  /** Drops an XObject name from this scope (so the original object becomes unreachable). */
  removeXObject(name: string): void {
    this.ensureXObjectClone().delete(PDFName.of(name));
  }
}

// ---------------------------------------------------------------------------
// Stream helpers
// ---------------------------------------------------------------------------

export function streamBytes(stream: PDFObject | undefined): Uint8Array | null {
  try {
    if (stream instanceof PDFRawStream) {
      const filter = stream.dict.lookup(PDFName.of('Filter'));
      if (!filter) return stream.contents;
      return decodePDFRawStream(stream).decode();
    }
    const s = stream as { getUnencodedContents?: () => Uint8Array; getContents?: () => Uint8Array };
    if (s && typeof s.getUnencodedContents === 'function') return s.getUnencodedContents();
    if (s && typeof s.getContents === 'function') return s.getContents();
  } catch {
    return null;
  }
  return null;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function filterNames(dict: PDFDict): string[] {
  const f = dict.lookup(PDFName.of('Filter'));
  if (f instanceof PDFName) return [f.decodeText()];
  if (f instanceof PDFArray) {
    const out: string[] = [];
    for (let n = 0; n < f.size(); n++) {
      const v = f.lookup(n);
      if (v instanceof PDFName) out.push(v.decodeText());
    }
    return out;
  }
  return [];
}

function decodeParms(dict: PDFDict): PDFDict | undefined {
  const p = dict.lookup(PDFName.of('DecodeParms'));
  if (p instanceof PDFDict) return p;
  if (p instanceof PDFArray) {
    const first = p.lookup(0);
    return first instanceof PDFDict ? first : undefined;
  }
  return undefined;
}

/** Reverses PNG row predictors (Predictor >= 10). */
function pngUnpredict(data: Uint8Array, colors: number, bpc: number, columns: number): Uint8Array | null {
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  const rowLen = Math.ceil((colors * bpc * columns) / 8);
  const rows = Math.floor(data.length / (rowLen + 1));
  const out = new Uint8Array(rows * rowLen);
  for (let r = 0; r < rows; r++) {
    const type = data[r * (rowLen + 1)];
    const src = r * (rowLen + 1) + 1;
    const dst = r * rowLen;
    for (let x = 0; x < rowLen; x++) {
      const raw = data[src + x];
      const left = x >= bpp ? out[dst + x - bpp] : 0;
      const up = r > 0 ? out[dst - rowLen + x] : 0;
      const upLeft = r > 0 && x >= bpp ? out[dst - rowLen + x - bpp] : 0;
      let v: number;
      switch (type) {
        case 0: v = raw; break;
        case 1: v = raw + left; break;
        case 2: v = raw + up; break;
        case 3: v = raw + ((left + up) >> 1); break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          v = raw + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft);
          break;
        }
        default:
          return null;
      }
      out[dst + x] = v & 0xff;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The redactor
// ---------------------------------------------------------------------------

interface TextState {
  font: FontMetrics | null;
  /** Identity of the font in the source file, e.g. "12 0 R" (indirect fonts only). */
  fontRef?: string;
  fontSize: number;
  charSpace: number;
  wordSpace: number;
  hScale: number;
  leading: number;
  rise: number;
}

interface GState {
  ctm: Matrix;
  text: TextState;
  /** Current non-stroking colour as RGB 0..1, or null when unknown (patterns, separations…). */
  fill: [number, number, number] | null;
}

/** A glyph observed while walking a page, used to recover original font and colour. */
export interface GlyphProbe {
  /** Glyph centre in default user space. */
  cx: number;
  cy: number;
  fontRef?: string;
  /** Rendered font size in points (accounts for Tm/CTM scaling). */
  fontSize: number;
  fill: [number, number, number] | null;
}

function cmykToRgb(c: number, m: number, y: number, k: number): [number, number, number] {
  return [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)];
}

function colourFromComponents(n: number[]): [number, number, number] | null {
  if (n.length === 1) return [n[0], n[0], n[0]];
  if (n.length === 3) return [n[0], n[1], n[2]];
  if (n.length === 4) return cmykToRgb(n[0], n[1], n[2], n[3]);
  return null;
}

interface Replacement {
  /** Text to emit instead of the op; empty string deletes the op. */
  text: string;
}

const PATH_CONSTRUCT = new Set(['m', 'l', 'c', 'v', 'y', 'h', 're']);
const PATH_PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n']);

export class PdfContentRedactor {
  private readonly fontCache = new Map<PDFObject, FontMetrics>();
  private result!: RemovalResult;
  private regions: Array<RemovalRegion & { box: BBox }> = [];
  private probe: GlyphProbe[] | null = null;

  constructor(private readonly pdfDoc: PDFDocument) {}

  private emptyResult(regions: RemovalRegion[]): RemovalResult {
    return {
      glyphsRemoved: new Map(regions.map((r) => [r.id, 0])),
      imagesRedacted: 0,
      imagesRemoved: 0,
      pathsRemoved: 0,
      annotationsRemoved: 0,
      warnings: []
    };
  }

  /** Concatenated, decoded page content; null if any stream could not be decoded. */
  private pageContentBytes(page: PDFPage): Uint8Array | null {
    const contentsObj = page.node.Contents();
    const chunks: Uint8Array[] = [];
    if (contentsObj instanceof PDFArray) {
      for (let n = 0; n < contentsObj.size(); n++) {
        const bytes = streamBytes(contentsObj.lookup(n));
        if (bytes === null) return null;
        chunks.push(bytes, encodeLatin1('\n'));
      }
    } else if (contentsObj instanceof PDFStream) {
      const bytes = streamBytes(contentsObj);
      if (bytes === null) return null;
      chunks.push(bytes);
    }
    return concatBytes(chunks);
  }

  /**
   * Walks a page without modifying it and reports every glyph's position, font and fill colour.
   */
  async probePage(page: PDFPage): Promise<GlyphProbe[]> {
    this.result = this.emptyResult([]);
    this.regions = [];
    this.probe = [];
    try {
      const data = this.pageContentBytes(page);
      if (data && data.length) {
        const scope = new ResourceScope(this.pdfDoc.context, page.node.Resources(), () => undefined);
        await this.processContent(data, scope, IDENTITY, 0);
      }
      return this.probe;
    } finally {
      this.probe = null;
    }
  }

  async applyToPage(page: PDFPage, regions: RemovalRegion[]): Promise<RemovalResult> {
    this.result = this.emptyResult(regions);
    this.probe = null;
    this.regions = regions
      .filter((r) => Number.isFinite(r.rect.x) && Number.isFinite(r.rect.y) && r.rect.width !== 0 && r.rect.height !== 0)
      .map((r) => ({ ...r, box: rectToBBox(r.rect) }));
    if (this.regions.length === 0) return this.result;

    const context = this.pdfDoc.context;
    const data = this.pageContentBytes(page);
    if (data === null) {
      this.result.warnings.push('Could not decode the page content stream; content left unchanged.');
      if (this.regions.some((r) => r.mode === 'redact')) {
        throw new Error('Page content could not be decoded, so redaction cannot be guaranteed.');
      }
      return this.result;
    }

    if (data.length > 0) {
      const pageResources = page.node.Resources();
      const scope = new ResourceScope(context, pageResources, (dict) => {
        page.node.set(PDFName.of('Resources'), dict);
      });
      const rewritten = await this.processContent(data, scope, IDENTITY, 0);
      if (rewritten) {
        const stream = context.flateStream(rewritten);
        page.node.set(PDFName.of('Contents'), context.register(stream));
      }
    }

    this.processAnnotations(page);
    return this.result;
  }

  /** Returns rewritten content bytes, or null when nothing changed. */
  private async processContent(data: Uint8Array, scope: ResourceScope, baseCtm: Matrix, depth: number): Promise<Uint8Array | null> {
    let ops: ContentOp[];
    try {
      ops = parseContentStream(data);
    } catch {
      this.result.warnings.push('Failed to parse a content stream; content left unchanged.');
      return null;
    }

    const replacements = new Map<number, Replacement>();
    const freshText = (): TextState => ({ font: null, fontSize: 0, charSpace: 0, wordSpace: 0, hScale: 1, leading: 0, rise: 0 });
    let gs: GState = { ctm: baseCtm, text: freshText(), fill: [0, 0, 0] };
    const stack: GState[] = [];
    let tm: Matrix = IDENTITY;
    let tlm: Matrix = IDENTITY;

    // Path tracking
    let pathStart = -1;
    let pathPoints: Array<[number, number]> = [];
    let pathHasClip = false;

    // Marked-content tracking (for stripping /ActualText of redacted spans)
    const markedStack: number[] = [];

    const hasRedactRegions = this.regions.some((r) => r.mode === 'redact');
    const xobjectUse = new Map<string, { kept: number; replaced: number }>();

    const nums = (op: ContentOp): number[] => op.operands.map((t) => (t.k === 'num' ? t.v : 0));

    for (let idx = 0; idx < ops.length; idx++) {
      const op = ops[idx];
      switch (op.op) {
        case 'q':
          stack.push({ ctm: gs.ctm, text: { ...gs.text }, fill: gs.fill });
          break;
        case 'Q':
          if (stack.length) gs = stack.pop()!;
          break;
        case 'cm': {
          const n = nums(op);
          if (n.length === 6) gs = { ...gs, ctm: mul(n as Matrix, gs.ctm) };
          break;
        }
        case 'BT':
          tm = IDENTITY;
          tlm = IDENTITY;
          break;
        case 'Tc': gs.text.charSpace = nums(op)[0] ?? 0; break;
        case 'Tw': gs.text.wordSpace = nums(op)[0] ?? 0; break;
        case 'Tz': gs.text.hScale = (nums(op)[0] ?? 100) / 100; break;
        case 'TL': gs.text.leading = nums(op)[0] ?? 0; break;
        case 'Ts': gs.text.rise = nums(op)[0] ?? 0; break;
        case 'Tf': {
          const nameTok = op.operands[0];
          const sizeTok = op.operands[1];
          gs.text.fontSize = sizeTok?.k === 'num' ? sizeTok.v : 0;
          gs.text.font = nameTok?.k === 'name' ? this.fontFor(scope, nameTok.v) : null;
          gs.text.fontRef = nameTok?.k === 'name' ? this.fontRefFor(scope, nameTok.v) : undefined;
          break;
        }
        case 'g':
        case 'rg':
        case 'k':
          gs = { ...gs, fill: colourFromComponents(nums(op)) };
          break;
        case 'cs':
          // A new colour space resets the colour to its initial value (black for device spaces).
          gs = { ...gs, fill: [0, 0, 0] };
          break;
        case 'sc':
        case 'scn': {
          // Pattern colour spaces end with a name operand – colour unknown.
          const last = op.operands[op.operands.length - 1];
          gs = { ...gs, fill: last?.k === 'name' ? null : colourFromComponents(nums(op)) };
          break;
        }
        case 'Td': {
          const [tx = 0, ty = 0] = nums(op);
          tlm = mul([1, 0, 0, 1, tx, ty], tlm);
          tm = tlm;
          break;
        }
        case 'TD': {
          const [tx = 0, ty = 0] = nums(op);
          gs.text.leading = -ty;
          tlm = mul([1, 0, 0, 1, tx, ty], tlm);
          tm = tlm;
          break;
        }
        case 'Tm': {
          const n = nums(op);
          if (n.length === 6) {
            tlm = n as Matrix;
            tm = tlm;
          }
          break;
        }
        case 'T*':
          tlm = mul([1, 0, 0, 1, 0, -gs.text.leading], tlm);
          tm = tlm;
          break;
        case 'Tj':
        case 'TJ':
        case "'":
        case '"': {
          let prefix = '';
          let showOperand: Tok | undefined;
          if (op.op === "'") {
            tlm = mul([1, 0, 0, 1, 0, -gs.text.leading], tlm);
            tm = tlm;
            prefix = 'T*\n';
            showOperand = op.operands[0];
          } else if (op.op === '"') {
            const [aw = 0, ac = 0] = nums(op);
            gs.text.wordSpace = aw;
            gs.text.charSpace = ac;
            tlm = mul([1, 0, 0, 1, 0, -gs.text.leading], tlm);
            tm = tlm;
            prefix = `${fmtNum(aw)} Tw ${fmtNum(ac)} Tc T*\n`;
            showOperand = op.operands[2];
          } else {
            showOperand = op.operands[0];
          }
          const items: Tok[] = op.op === 'TJ' && showOperand?.k === 'arr' ? showOperand.items : showOperand ? [showOperand] : [];
          const { newItems, changed, endTm } = this.processShow(items, tm, gs);
          tm = endTm;
          if (changed) {
            replacements.set(idx, { text: prefix + serializeOp([{ k: 'arr', items: newItems }], 'TJ') });
            if (hasRedactRegions) {
              for (const mIdx of markedStack) {
                if (mIdx >= 0 && !replacements.has(mIdx)) {
                  const stripped = this.stripMarkedContentText(ops[mIdx]);
                  if (stripped) replacements.set(mIdx, { text: stripped });
                }
              }
            }
          }
          break;
        }
        case 'BDC':
          markedStack.push(op.operands[1]?.k === 'dict' ? idx : -1);
          break;
        case 'BMC':
          markedStack.push(-1);
          break;
        case 'EMC':
          markedStack.pop();
          break;
        case 'Do': {
          const nameTok = op.operands[0];
          if (nameTok?.k === 'name') {
            const replacement = await this.processXObject(nameTok.v, scope, gs.ctm, depth);
            const use = xobjectUse.get(nameTok.v) ?? { kept: 0, replaced: 0 };
            if (replacement !== undefined) {
              replacements.set(idx, { text: replacement });
              use.replaced++;
            } else {
              use.kept++;
            }
            xobjectUse.set(nameTok.v, use);
          }
          break;
        }
        case 'BI': {
          if (hasRedactRegions) {
            const box = bboxOfPoints([apply(gs.ctm, 0, 0), apply(gs.ctm, 1, 0), apply(gs.ctm, 0, 1), apply(gs.ctm, 1, 1)]);
            if (this.regions.some((r) => r.mode === 'redact' && intersects(r.box, box))) {
              replacements.set(idx, { text: '' });
              this.result.imagesRemoved++;
            }
          }
          break;
        }
        default:
          if (PATH_CONSTRUCT.has(op.op)) {
            if (pathStart < 0) {
              pathStart = idx;
              pathPoints = [];
              pathHasClip = false;
            }
            const n = nums(op);
            if (op.op === 're' && n.length === 4) {
              const [x, y, w, h] = n;
              pathPoints.push(apply(gs.ctm, x, y), apply(gs.ctm, x + w, y), apply(gs.ctm, x, y + h), apply(gs.ctm, x + w, y + h));
            } else {
              for (let p = 0; p + 1 < n.length; p += 2) pathPoints.push(apply(gs.ctm, n[p], n[p + 1]));
            }
          } else if (op.op === 'W' || op.op === 'W*') {
            pathHasClip = true;
          } else if (PATH_PAINT.has(op.op)) {
            if (pathStart >= 0 && hasRedactRegions && !pathHasClip && op.op !== 'n' && pathPoints.length > 0) {
              const box = bboxOfPoints(pathPoints);
              if (this.regions.some((r) => r.mode === 'redact' && contains(r.box, box))) {
                for (let k = pathStart; k <= idx; k++) replacements.set(k, { text: '' });
                this.result.pathsRemoved++;
              }
            }
            pathStart = -1;
            pathPoints = [];
          }
      }
    }

    if (replacements.size === 0) return null;

    // Unlink originals that are no longer drawn so they can be garbage-collected from the file.
    for (const [name, use] of xobjectUse) {
      if (use.replaced > 0 && use.kept === 0) scope.removeXObject(name);
    }

    const parts: string[] = [];
    const out: Uint8Array[] = [];
    const flush = () => {
      if (parts.length) {
        out.push(encodeLatin1(parts.join('')));
        parts.length = 0;
      }
    };
    for (let idx = 0; idx < ops.length; idx++) {
      const rep = replacements.get(idx);
      if (rep) {
        if (rep.text) parts.push(rep.text, '\n');
      } else {
        flush();
        out.push(data.subarray(ops[idx].start, ops[idx].end));
        parts.push('\n');
      }
    }
    flush();
    return concatBytes(out);
  }

  private fontRefFor(scope: ResourceScope, name: string): string | undefined {
    const { key } = scope.lookupFont(name);
    return key instanceof PDFRef ? key.toString() : undefined;
  }

  private fontFor(scope: ResourceScope, name: string): FontMetrics | null {
    const { dict, key } = scope.lookupFont(name);
    if (!dict) return null;
    const cacheKey = key ?? dict;
    let metrics = this.fontCache.get(cacheKey);
    if (!metrics) {
      metrics = buildFontMetrics(this.pdfDoc.context, dict);
      this.fontCache.set(cacheKey, metrics);
    }
    return metrics;
  }

  /**
   * Walks the glyphs of a text-showing operation, decides which ones to remove and
   * rebuilds the TJ array so remaining glyphs keep their exact positions.
   */
  private processShow(items: Tok[], startTm: Matrix, gs: GState): { newItems: Tok[]; changed: boolean; endTm: Matrix } {
    const t = gs.text;
    const font = t.font ?? { bytesPerCode: 1 as const, width: () => 0.5, ascent: 0.8, descent: -0.2 };
    const fs = t.fontSize;
    const th = t.hScale;
    let tm = startTm;
    let changed = false;
    const newItems: Tok[] = [];

    const pushNum = (v: number) => {
      if (Math.abs(v) < 1e-6) return;
      const last = newItems[newItems.length - 1];
      if (last && last.k === 'num') last.v += v;
      else newItems.push({ k: 'num', v });
    };

    for (const item of items) {
      if (item.k === 'num') {
        const tx = (-item.v / 1000) * fs * th;
        tm = mul([1, 0, 0, 1, tx, 0], tm);
        pushNum(item.v);
        continue;
      }
      if (item.k !== 'str') continue;

      const bytes = item.bytes;
      const step = font.bytesPerCode;
      let kept: number[] = [];
      const flushKept = () => {
        if (kept.length) {
          newItems.push({ k: 'str', bytes: Uint8Array.from(kept) });
          kept = [];
        }
      };

      for (let b = 0; b + step - 1 < bytes.length; b += step) {
        const code = step === 2 ? (bytes[b] << 8) | bytes[b + 1] : bytes[b];
        const w0 = font.width(code);
        const isSpace = step === 1 && code === 32;
        const tx = (w0 * fs + t.charSpace + (isSpace ? t.wordSpace : 0)) * th;

        const trm = mul(mul([fs * th, 0, 0, fs, 0, t.rise], tm), gs.ctm);
        const glyphBox = bboxOfPoints([
          apply(trm, 0, font.descent),
          apply(trm, w0, font.descent),
          apply(trm, 0, font.ascent),
          apply(trm, w0, font.ascent)
        ]);
        const [cx, cy] = apply(trm, w0 / 2, (font.ascent + font.descent) / 2);

        if (this.probe) {
          this.probe.push({
            cx,
            cy,
            fontRef: t.fontRef,
            fontSize: Math.hypot(trm[2], trm[3]),
            fill: gs.fill
          });
        }

        let removeFor: (RemovalRegion & { box: BBox }) | undefined;
        for (const r of this.regions) {
          const hit =
            r.mode === 'redact'
              ? intersects(r.box, glyphBox)
              : pointInside(r.box, cx, cy);
          if (hit) {
            removeFor = r;
            break;
          }
        }

        if (removeFor) {
          changed = true;
          this.result.glyphsRemoved.set(removeFor.id, (this.result.glyphsRemoved.get(removeFor.id) ?? 0) + 1);
          flushKept();
          const denom = fs * th;
          if (Math.abs(denom) > 1e-9) pushNum((-tx * 1000) / denom);
        } else {
          for (let k = 0; k < step; k++) kept.push(bytes[b + k]);
        }
        tm = mul([1, 0, 0, 1, tx, 0], tm);
      }
      flushKept();
    }

    return { newItems, changed, endTm: tm };
  }

  /** Removes ActualText/Alt/E entries from a BDC property dict so replaced text isn't leaked. */
  private stripMarkedContentText(op: ContentOp): string | null {
    const dict = op.operands[1];
    if (!dict || dict.k !== 'dict') return null;
    const items: Tok[] = [];
    let stripped = false;
    for (let n = 0; n + 1 < dict.items.length; n += 2) {
      const key = dict.items[n];
      if (key.k === 'name' && (key.v === 'ActualText' || key.v === 'Alt' || key.v === 'E')) {
        stripped = true;
        continue;
      }
      items.push(key, dict.items[n + 1]);
    }
    if (!stripped) return null;
    return serializeOp([op.operands[0], { k: 'dict', items }], 'BDC');
  }

  /**
   * Handles a `Do` operator. Returns replacement op text ('' = delete), or undefined to keep.
   */
  private async processXObject(name: string, scope: ResourceScope, ctm: Matrix, depth: number): Promise<string | undefined> {
    const { obj } = scope.lookupXObject(name);
    if (!(obj instanceof PDFStream)) return undefined;
    const dict = obj.dict;
    const subtype = dict.lookup(PDFName.of('Subtype'));
    const subtypeName = subtype instanceof PDFName ? subtype.decodeText() : '';
    const context = this.pdfDoc.context;

    if (subtypeName === 'Form') {
      if (depth >= 8) return undefined;
      const matrixObj = dict.lookup(PDFName.of('Matrix'));
      let formMatrix: Matrix = IDENTITY;
      if (matrixObj instanceof PDFArray && matrixObj.size() === 6) {
        formMatrix = [0, 1, 2, 3, 4, 5].map((n) => num(matrixObj.lookup(n)) ?? 0) as Matrix;
      }
      const formCtm = mul(formMatrix, ctm);

      // Quick reject: if the form's bbox doesn't touch any region, skip it entirely.
      const bboxObj = dict.lookup(PDFName.of('BBox'));
      if (bboxObj instanceof PDFArray && bboxObj.size() === 4) {
        const [x0, y0, x1, y1] = [0, 1, 2, 3].map((n) => num(bboxObj.lookup(n)) ?? 0);
        const box = bboxOfPoints([apply(formCtm, x0, y0), apply(formCtm, x1, y0), apply(formCtm, x0, y1), apply(formCtm, x1, y1)]);
        if (!this.probe && !this.regions.some((r) => intersects(r.box, box, 0))) return undefined;
      }

      const bytes = streamBytes(obj);
      if (bytes === null) {
        if (this.regions.some((r) => r.mode === 'redact')) {
          this.result.warnings.push(`Form XObject ${name} could not be decoded and was removed for safety.`);
          return '';
        }
        return undefined;
      }

      const formRes = dict.lookup(PDFName.of('Resources'));
      const newDict = dict.clone(context) as PDFDict;
      newDict.delete(PDFName.of('Filter'));
      newDict.delete(PDFName.of('DecodeParms'));
      newDict.delete(PDFName.of('Length'));
      const formScope = new ResourceScope(context, formRes instanceof PDFDict ? formRes : scope.resources, (cloned) => {
        newDict.set(PDFName.of('Resources'), cloned);
      });
      const rewritten = await this.processContent(bytes, formScope, formCtm, depth + 1);
      if (!rewritten) return undefined;

      const newStream = context.flateStream(rewritten, {});
      for (const [k, v] of newDict.entries()) newStream.dict.set(k, v);
      newStream.dict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
      const ref = context.register(newStream);
      const newName = scope.addXObject(name, ref);
      return serializeOp([{ k: 'name', v: newName }], 'Do');
    }

    if (subtypeName === 'Image') {
      const redactRegions = this.regions.filter((r) => r.mode === 'redact');
      if (!redactRegions.length) return undefined;
      const corners: Array<[number, number]> = [apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 0, 1), apply(ctm, 1, 1)];
      const box = bboxOfPoints(corners);
      const hits = redactRegions.filter((r) => intersects(r.box, box));
      if (!hits.length) return undefined;

      if (hits.some((r) => contains(r.box, box))) {
        this.result.imagesRemoved++;
        return '';
      }

      const ref = await this.blackoutImage(obj, ctm, hits.map((h) => h.box));
      if (!ref) {
        this.result.imagesRemoved++;
        this.result.warnings.push(`Image ${name} uses an unsupported encoding and was removed entirely to guarantee redaction.`);
        return '';
      }
      this.result.imagesRedacted++;
      const newName = scope.addXObject(name, ref);
      return serializeOp([{ k: 'name', v: newName }], 'Do');
    }

    return undefined;
  }

  /** Returns pixel rectangles (x0,y0,x1,y1; top-left origin) of the image covered by the boxes. */
  private pixelRects(ctm: Matrix, width: number, height: number, boxes: BBox[]): Array<[number, number, number, number]> {
    const inv = invert(ctm);
    if (!inv) return [];
    const out: Array<[number, number, number, number]> = [];
    for (const b of boxes) {
      const pts = [apply(inv, b.minX, b.minY), apply(inv, b.maxX, b.minY), apply(inv, b.minX, b.maxY), apply(inv, b.maxX, b.maxY)];
      const ub = bboxOfPoints(pts);
      const x0 = Math.max(0, Math.floor(ub.minX * width));
      const x1 = Math.min(width, Math.ceil(ub.maxX * width));
      const y0 = Math.max(0, Math.floor((1 - ub.maxY) * height));
      const y1 = Math.min(height, Math.ceil((1 - ub.minY) * height));
      if (x1 > x0 && y1 > y0) out.push([x0, y0, x1, y1]);
    }
    return out;
  }

  /** Produces a new image XObject with the covered pixels destroyed. Returns null if unsupported. */
  private async blackoutImage(stream: PDFStream, ctm: Matrix, boxes: BBox[]): Promise<PDFRef | null> {
    const context = this.pdfDoc.context;
    const dict = stream.dict;
    const width = num(dict.lookup(PDFName.of('Width'))) ?? 0;
    const height = num(dict.lookup(PDFName.of('Height'))) ?? 0;
    const bpc = num(dict.lookup(PDFName.of('BitsPerComponent'))) ?? 8;
    if (!width || !height) return null;
    const isMask = dict.lookup(PDFName.of('ImageMask'));
    if (isMask && isMask.toString() === 'true') return null;

    const rects = this.pixelRects(ctm, width, height, boxes);
    if (!rects.length) return null;
    const filters = filterNames(dict);

    // JPEG: decode with the browser, paint black, re-encode.
    if (filters.length === 1 && filters[0] === 'DCTDecode' && stream instanceof PDFRawStream) {
      if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return null;
      try {
        const bitmap = await createImageBitmap(new Blob([stream.contents as BlobPart], { type: 'image/jpeg' }));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0, width, height);
        ctx.fillStyle = '#000';
        for (const [x0, y0, x1, y1] of rects) ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
        if (!blob) return null;
        const jpeg = new Uint8Array(await blob.arrayBuffer());
        const newDict = context.obj({
          Type: 'XObject',
          Subtype: 'Image',
          Width: width,
          Height: height,
          ColorSpace: 'DeviceRGB',
          BitsPerComponent: 8,
          Filter: 'DCTDecode'
        });
        const smask = dict.get(PDFName.of('SMask'));
        if (smask) newDict.set(PDFName.of('SMask'), smask);
        return context.register(PDFRawStream.of(newDict, jpeg));
      } catch {
        return null;
      }
    }

    // Raw / Flate with 8-bit samples: zero the bytes directly.
    const flateOnly = filters.length === 0 || (filters.length === 1 && filters[0] === 'FlateDecode');
    if (!flateOnly || bpc !== 8) return null;
    let pixels = streamBytes(stream);
    if (!pixels) return null;
    const parms = decodeParms(dict);
    const predictor = num(parms?.lookup(PDFName.of('Predictor'))) ?? 1;
    if (predictor >= 10) {
      const colors = num(parms?.lookup(PDFName.of('Colors'))) ?? 1;
      const columns = num(parms?.lookup(PDFName.of('Columns'))) ?? width;
      const un = pngUnpredict(pixels, colors, bpc, columns);
      if (!un) return null;
      pixels = un;
    } else if (predictor !== 1) {
      return null;
    }
    const rowLen = Math.floor(pixels.length / height);
    const comps = Math.floor(rowLen / width);
    if (comps < 1) return null;
    const out = new Uint8Array(pixels);
    for (const [x0, y0, x1, y1] of rects) {
      for (let y = y0; y < y1; y++) out.fill(0, y * rowLen + x0 * comps, y * rowLen + x1 * comps);
    }
    const newStream = context.flateStream(out, {});
    for (const [k, v] of dict.entries()) {
      const key = k.decodeText();
      if (key === 'Filter' || key === 'DecodeParms' || key === 'Length') continue;
      newStream.dict.set(k, v);
    }
    newStream.dict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
    return context.register(newStream);
  }

  /** Removes annotations (including form widgets) touching redact regions. */
  private processAnnotations(page: PDFPage): void {
    const redactRegions = this.regions.filter((r) => r.mode === 'redact');
    if (!redactRegions.length) return;
    const annots = page.node.Annots();
    if (!annots) return;
    const context = this.pdfDoc.context;
    const kept = context.obj([]) as PDFArray;
    let removed = 0;
    for (let n = 0; n < annots.size(); n++) {
      const raw = annots.get(n);
      const annot = annots.lookup(n);
      if (annot instanceof PDFDict) {
        const rect = annot.lookup(PDFName.of('Rect'));
        if (rect instanceof PDFArray && rect.size() === 4) {
          const [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => num(rect.lookup(k)) ?? 0);
          const box = bboxOfPoints([[x0, y0], [x1, y1]]);
          if (redactRegions.some((r) => intersects(r.box, box))) {
            // Blank any field value carried by a widget so it can't be recovered.
            if (annot.has(PDFName.of('V'))) annot.set(PDFName.of('V'), PDFString.of(''));
            const parent = annot.lookup(PDFName.of('Parent'));
            if (parent instanceof PDFDict && parent.has(PDFName.of('V'))) parent.set(PDFName.of('V'), PDFString.of(''));
            annot.delete(PDFName.of('AP'));
            removed++;
            continue;
          }
        }
      }
      kept.push(raw);
    }
    if (removed) {
      page.node.set(PDFName.of('Annots'), kept);
      this.result.annotationsRemoved += removed;
    }
  }
}

/**
 * Deletes every indirect object that is not reachable from the trailer (Root/Info/Encrypt).
 *
 * pdf-lib writes every object in its context on save, including ones we have unlinked.
 * Without this pass, the original (unredacted) content streams, forms and images would
 * still be present in the file and recoverable with a PDF inspector.
 *
 * Returns the number of objects removed.
 */
export function removeUnreachableObjects(doc: PDFDocument): number {
  const context = doc.context;
  const reachable = new Set<string>();
  const stack: PDFObject[] = [];
  const trailer = context.trailerInfo;
  for (const v of [trailer.Root, trailer.Info, trailer.Encrypt]) {
    if (v) stack.push(v);
  }
  while (stack.length) {
    const obj = stack.pop()!;
    if (obj instanceof PDFRef) {
      const key = obj.toString();
      if (reachable.has(key)) continue;
      reachable.add(key);
      const target = context.lookup(obj);
      if (target) stack.push(target);
    } else if (obj instanceof PDFDict) {
      for (const [, v] of obj.entries()) stack.push(v);
    } else if (obj instanceof PDFArray) {
      for (const v of obj.asArray()) stack.push(v);
    } else if (obj instanceof PDFStream) {
      stack.push(obj.dict);
    }
  }
  let removed = 0;
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!reachable.has(ref.toString())) {
      context.delete(ref);
      removed++;
    }
  }
  return removed;
}

/**
 * Drops everything outside the page content that can repeat redacted words: document properties,
 * XMP metadata, bookmarks, the accessibility tag tree, page thumbnails and private application data.
 * All of it goes, because there is no reliable way to tell which entries mention the redacted text.
 * Run `removeUnreachableObjects` afterwards to purge the unlinked objects.
 */
export function stripDocumentMetadata(doc: PDFDocument): void {
  const { context, catalog } = doc;
  context.trailerInfo.Info = undefined;
  for (const key of ['Outlines', 'StructTreeRoot', 'MarkInfo']) catalog.delete(PDFName.of(key));
  if (catalog.get(PDFName.of('PageMode')) === PDFName.of('UseOutlines')) catalog.delete(PDFName.of('PageMode'));
  for (const [, obj] of context.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : obj instanceof PDFStream ? obj.dict : null;
    for (const key of ['Metadata', 'PieceInfo', 'Thumb']) dict?.delete(PDFName.of(key));
  }
}

export const __testing = { pngUnpredict };
