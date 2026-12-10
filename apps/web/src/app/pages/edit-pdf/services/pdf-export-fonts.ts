// fontkit's complex-script shapers (Indic, Arabic…) need a global regeneratorRuntime.
import 'regenerator-runtime/runtime';
import * as fontkitModule from '@pdf-lib/fontkit';
import {
  Color,
  PDFDict,
  PDFDocument,
  PDFFont,
  PDFHexString,
  PDFName,
  PDFObjectCopier,
  PDFOperator,
  PDFOperatorNames,
  PDFPage,
  PDFRawStream,
  PDFRef,
  StandardFonts,
  beginText,
  decodePDFRawStream,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setCharacterSpacing,
  setFillingColor,
  setFontAndSize,
  setTextMatrix,
  showText
} from 'pdf-lib';
import { SourceFontInfo } from '../models/document-model';
import { FontMetrics, WIN_ANSI_HIGH, buildFontMetrics } from './pdf-content-redactor';

const fontkit = (fontkitModule as any).default || fontkitModule;

/**
 * Chooses fonts for exported text.
 *
 * Priority for every run of text:
 *   1. The ORIGINAL font object of the edited line, reused directly (exact visual match, any font
 *      format, zero extra file size) when its ToUnicode map covers every character.
 *   2. A bundled font matching the family & style (Liberation Sans is metric-compatible with
 *      Arial/Helvetica, so edited lines keep the original widths).
 *   3. A script-specific Noto font (Devanagari, Arabic, Cyrillic, Latin Extended).
 *   4. The PDF standard 14 fonts (WinAnsi only).
 *
 * Text is split into runs so a line mixing e.g. English and Hindi uses the right font for each
 * part and is written as real, searchable text instead of an image.
 */

export type FontLoader = (url: string) => Promise<Uint8Array | null>;

export interface DrawTextOptions {
  x: number;
  y: number;
  size: number;
  color: Color;
  charSpacing: number;
  /**
   * Logical (Unicode) text for complex scripts whose glyph order differs from reading order
   * (e.g. Devanagari pre-base vowel signs). Written as /ActualText so search & copy work.
   */
  actualText?: string;
}

/** Scripts whose shaped glyph order can differ from logical order. */
export const COMPLEX_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u0900-\u0DFF\u0E00-\u0EFF\u1000-\u109F]/;

function beginActualText(page: PDFPage, text: string | undefined): boolean {
  if (!text) return false;
  const props = page.doc.context.obj({ ActualText: PDFHexString.fromText(text) });
  // pdf-lib's PDFOperatorArg type omits PDFDict, but inline property dicts serialise correctly.
  const args = [PDFName.of('Span'), props] as unknown as Parameters<typeof PDFOperator.of>[1];
  page.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, args));
  return true;
}

function endActualText(page: PDFPage, opened: boolean): void {
  if (opened) page.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent));
}

/** Something that can measure and draw text on a page. */
export interface TextFace {
  readonly id: string;
  has(codePoint: number): boolean;
  /** Advance width of the text in points, excluding character spacing. */
  widthOfTextAtSize(text: string, size: number): number;
  draw(page: PDFPage, text: string, opts: DrawTextOptions): void;
}

export interface StyledRunRequest {
  text: string;
  family?: string;
  bold: boolean;
  italic: boolean;
  sourceFont?: SourceFontInfo;
}

export interface FontRun {
  text: string;
  face: TextFace;
  /** True when no available font has these glyphs (e.g. emoji); `face` is only a fallback. */
  unsupported?: boolean;
}

type FamilyClass = 'sans' | 'serif' | 'mono';

export const FONT_URLS = {
  sansRegular: '/standard_fonts/LiberationSans-Regular.ttf',
  sansBold: '/standard_fonts/LiberationSans-Bold.ttf',
  sansItalic: '/standard_fonts/LiberationSans-Italic.ttf',
  sansBoldItalic: '/standard_fonts/LiberationSans-BoldItalic.ttf',
  notoLatin: '/fonts/sign/noto-sans-latin-400-normal.woff',
  notoLatinExt: '/fonts/sign/noto-sans-latin-ext-400-normal.woff',
  notoCyrillic: '/fonts/sign/noto-sans-cyrillic-400-normal.woff',
  notoDevanagari: '/fonts/sign/noto-sans-devanagari-devanagari-400-normal.woff',
  notoArabic: '/fonts/sign/noto-sans-arabic-arabic-400-normal.woff'
} as const;

export const defaultFontLoader: FontLoader = async (url) => {
  try {
    if (typeof fetch !== 'function') return null;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    return new Uint8Array(await resp.arrayBuffer());
  } catch {
    return null;
  }
};

export function classifyFamily(family?: string): FamilyClass {
  const f = (family || '').toLowerCase();
  if (/courier|mono|consolas|menlo|inconsolata/.test(f)) return 'mono';
  if (/times|georgia|garamond|palatino|cambria|book antiqua/.test(f) || (/\bserif\b/.test(f) && !/sans/.test(f))) {
    return 'serif';
  }
  return 'sans';
}

const DEVANAGARI = /[ऀ-ॿ꣠-ꣿ]/;
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const CYRILLIC = /[Ѐ-ӿԀ-ԯ]/;
/** Characters that should stay with the surrounding run (spaces, punctuation, combining marks). */
const NEUTRAL = /[\s\p{P}\p{M}‌‍]/u;

// ---------------------------------------------------------------------------
// Faces
// ---------------------------------------------------------------------------

let faceCounter = 0;

/** A pdf-lib font (standard 14 or embedded via fontkit). */
class PdfLibFace implements TextFace {
  readonly id = `pdflib-${++faceCounter}`;
  constructor(
    private readonly font: PDFFont,
    private readonly hasFn: (cp: number) => boolean
  ) {}
  has(cp: number): boolean {
    return this.hasFn(cp);
  }
  widthOfTextAtSize(text: string, size: number): number {
    return this.font.widthOfTextAtSize(text, size);
  }
  draw(page: PDFPage, text: string, o: DrawTextOptions): void {
    const tagged = beginActualText(page, o.actualText);
    if (o.charSpacing) page.pushOperators(setCharacterSpacing(o.charSpacing));
    try {
      page.drawText(text, { x: o.x, y: o.y, size: o.size, font: this.font, color: o.color });
    } finally {
      if (o.charSpacing) page.pushOperators(setCharacterSpacing(0));
      endActualText(page, tagged);
    }
  }
}

/** Parses a ToUnicode CMap into code → Unicode string, remembering the code byte length. */
export function parseToUnicode(bytes: Uint8Array): { map: Map<number, string>; codeBytes: number } {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  const map = new Map<number, string>();
  let codeBytes = 1;
  const utf16 = (hex: string): string => {
    const units: number[] = [];
    for (let i = 0; i + 3 < hex.length; i += 4) units.push(parseInt(hex.slice(i, i + 4), 16));
    if (hex.length === 2) units.push(parseInt(hex, 16));
    return String.fromCharCode(...units);
  };
  const noteLen = (hex: string) => {
    codeBytes = Math.max(codeBytes, Math.ceil(hex.length / 2));
  };

  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) {
      noteLen(m[1]);
      map.set(parseInt(m[1], 16), utf16(m[2]));
    }
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]*)>|\[([^\]]*)\])/g)) {
      noteLen(m[1]);
      const lo = parseInt(m[1], 16);
      const hi = parseInt(m[2], 16);
      if (hi < lo || hi - lo > 0xffff) continue;
      if (m[3] !== undefined) {
        const base = utf16(m[3]);
        if (!base) continue;
        const head = base.slice(0, -1);
        const last = base.charCodeAt(base.length - 1);
        for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCharCode(last + (c - lo)));
      } else if (m[4] !== undefined) {
        const items = [...m[4].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => utf16(x[1]));
        for (let c = lo; c <= hi && c - lo < items.length; c++) map.set(c, items[c - lo]);
      }
    }
  }
  return { map, codeBytes };
}

/**
 * Re-uses the original font object of the source document. Characters are encoded with the
 * reverse of the font's ToUnicode map (or WinAnsi for simple, non-subset fonts).
 */
class OriginalFace implements TextFace {
  readonly id: string;
  private readonly pageNames = new WeakMap<PDFPage, PDFName>();

  private constructor(
    private readonly destRef: PDFRef,
    private readonly metrics: FontMetrics,
    private readonly charToCode: Map<string, number>,
    private readonly codeBytes: number,
    key: string
  ) {
    this.id = `orig-${key}`;
  }

  static create(srcDoc: PDFDocument, destDoc: PDFDocument, info: SourceFontInfo): OriginalFace | null {
    try {
      const m = /^(\d+) (\d+) R$/.exec(info.ref);
      if (!m) return null;
      const srcRef = PDFRef.of(Number(m[1]), Number(m[2]));
      const fontDict = srcDoc.context.lookup(srcRef);
      if (!(fontDict instanceof PDFDict)) return null;
      const baseFont = fontDict.lookup(PDFName.of('BaseFont'));
      if (!(baseFont instanceof PDFName) || baseFont.decodeText() !== info.baseFont) return null;

      const subtype = (fontDict.lookup(PDFName.of('Subtype')) as PDFName | undefined)?.decodeText?.() ?? '';
      const encoding = fontDict.lookup(PDFName.of('Encoding'));
      const isType0 = subtype === 'Type0';
      if (isType0 && encoding instanceof PDFName && /-V$/.test(encoding.decodeText())) return null; // vertical

      const metrics = buildFontMetrics(srcDoc.context, fontDict);
      const charToCode = new Map<string, number>();
      let codeBytes = isType0 ? 2 : 1;

      const toUnicode = fontDict.lookup(PDFName.of('ToUnicode'));
      if (toUnicode instanceof PDFRawStream) {
        const parsed = parseToUnicode(decodePDFRawStream(toUnicode).decode());
        codeBytes = isType0 ? 2 : Math.min(2, parsed.codeBytes);
        // Prefer the lowest code for each character.
        const entries = [...parsed.map.entries()].sort((a, b) => a[0] - b[0]);
        for (const [code, uni] of entries) {
          if (Array.from(uni).length === 1 && !charToCode.has(uni)) charToCode.set(uni, code);
        }
      } else if (!isType0) {
        // Simple fonts without ToUnicode: trust WinAnsi only for non-subset fonts without Differences.
        const isSubset = /^[A-Z]{6}\+/.test(info.baseFont);
        const encName = encoding instanceof PDFName ? encoding.decodeText() : undefined;
        if (isSubset || encoding instanceof PDFDict || (encName && encName !== 'WinAnsiEncoding')) return null;
        for (let code = 32; code < 256; code++) {
          if (code === 127 || (code >= 128 && code < 160 && !WIN_ANSI_HIGH[code])) continue;
          const cp = WIN_ANSI_HIGH[code] ?? code;
          charToCode.set(String.fromCharCode(cp), code);
        }
      } else {
        return null;
      }
      if (charToCode.size === 0) return null;

      const destRef =
        srcDoc === destDoc ? srcRef : (PDFObjectCopier.for(srcDoc.context, destDoc.context).copy(srcRef) as PDFRef);
      return new OriginalFace(destRef, metrics, charToCode, codeBytes, info.ref.replace(/\s+/g, '_'));
    } catch {
      return null;
    }
  }

  private codeOf(ch: string): number | undefined {
    return this.charToCode.get(ch);
  }

  has(cp: number): boolean {
    const ch = String.fromCodePoint(cp);
    const code = this.codeOf(ch);
    if (code === undefined) return false;
    // A zero-width non-space glyph in a subset usually means the outline was not included.
    return /\s/.test(ch) || this.metrics.width(code) > 0;
  }

  widthOfTextAtSize(text: string, size: number): number {
    let w = 0;
    for (const ch of Array.from(text)) {
      const code = this.codeOf(ch);
      w += code === undefined ? 0.5 : this.metrics.width(code);
    }
    return w * size;
  }

  private encode(text: string): string {
    let hex = '';
    for (const ch of Array.from(text)) {
      const code = this.codeOf(ch) ?? 0;
      hex += code.toString(16).padStart(this.codeBytes * 2, '0');
    }
    return hex;
  }

  draw(page: PDFPage, text: string, o: DrawTextOptions): void {
    let name = this.pageNames.get(page);
    if (!name) {
      name = page.node.newFontDictionary('OrigFont', this.destRef);
      this.pageNames.set(page, name);
    }
    const tagged = beginActualText(page, o.actualText);
    page.pushOperators(
      pushGraphicsState(),
      beginText(),
      setFillingColor(o.color),
      setFontAndSize(name, o.size),
      setCharacterSpacing(o.charSpacing || 0),
      setTextMatrix(1, 0, 0, 1, o.x, o.y),
      showText(PDFHexString.of(this.encode(text))),
      endText(),
      popGraphicsState()
    );
    endActualText(page, tagged);
  }
}

// ---------------------------------------------------------------------------
// Resolver
// ---------------------------------------------------------------------------

export class ExportFontResolver {
  private readonly urlCache = new Map<string, Promise<TextFace | null>>();
  private readonly sourceCache = new Map<string, TextFace | null>();
  private readonly standardCache = new Map<string, Promise<TextFace>>();
  private fontkitRegistered = false;
  /** Characters no available font could render (for user-facing warnings). */
  readonly missingChars = new Set<string>();

  constructor(
    private readonly pdfDoc: PDFDocument,
    /** Document the source font references point into (the originally loaded file). */
    private readonly sourceDoc: PDFDocument,
    private readonly loader: FontLoader = defaultFontLoader
  ) {}

  private standard(name: StandardFonts): Promise<TextFace> {
    let p = this.standardCache.get(name);
    if (!p) {
      p = this.pdfDoc.embedFont(name).then(
        (font) =>
          new PdfLibFace(font, (cp) => {
            try {
              font.encodeText(String.fromCodePoint(cp));
              return true;
            } catch {
              return false;
            }
          })
      );
      this.standardCache.set(name, p);
    }
    return p;
  }

  private fromUrl(url: string): Promise<TextFace | null> {
    let p = this.urlCache.get(url);
    if (!p) {
      p = (async () => {
        const bytes = await this.loader(url);
        if (!bytes || !bytes.length) return null;
        try {
          if (!this.fontkitRegistered) {
            this.pdfDoc.registerFontkit(fontkit);
            this.fontkitRegistered = true;
          }
          const parsed = fontkit.create(bytes);
          const font = await this.pdfDoc.embedFont(bytes, { subset: true });
          return new PdfLibFace(font, (cp) => {
            try {
              return !!parsed.hasGlyphForCodePoint(cp);
            } catch {
              return false;
            }
          });
        } catch {
          return null;
        }
      })();
      this.urlCache.set(url, p);
    }
    return p;
  }

  private fromSource(info: SourceFontInfo): TextFace | null {
    if (!this.sourceCache.has(info.ref)) {
      this.sourceCache.set(info.ref, OriginalFace.create(this.sourceDoc, this.pdfDoc, info));
    }
    return this.sourceCache.get(info.ref) ?? null;
  }

  private async familyCandidates(family: FamilyClass, bold: boolean, italic: boolean): Promise<TextFace[]> {
    const out: TextFace[] = [];
    const push = (h: TextFace | null) => {
      if (h) out.push(h);
    };
    if (family === 'sans') {
      const url = bold && italic ? FONT_URLS.sansBoldItalic : bold ? FONT_URLS.sansBold : italic ? FONT_URLS.sansItalic : FONT_URLS.sansRegular;
      push(await this.fromUrl(url));
      const std = bold && italic
        ? StandardFonts.HelveticaBoldOblique
        : bold ? StandardFonts.HelveticaBold : italic ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica;
      push(await this.standard(std));
    } else if (family === 'serif') {
      const std = bold && italic
        ? StandardFonts.TimesRomanBoldItalic
        : bold ? StandardFonts.TimesRomanBold : italic ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman;
      push(await this.standard(std));
    } else {
      const std = bold && italic
        ? StandardFonts.CourierBoldOblique
        : bold ? StandardFonts.CourierBold : italic ? StandardFonts.CourierOblique : StandardFonts.Courier;
      push(await this.standard(std));
    }
    return out;
  }

  private async scriptCandidates(text: string): Promise<TextFace[]> {
    const urls: string[] = [];
    if (DEVANAGARI.test(text)) urls.push(FONT_URLS.notoDevanagari);
    if (ARABIC.test(text)) urls.push(FONT_URLS.notoArabic);
    if (CYRILLIC.test(text)) urls.push(FONT_URLS.notoCyrillic);
    urls.push(FONT_URLS.sansRegular, FONT_URLS.notoLatin, FONT_URLS.notoLatinExt);
    const out: TextFace[] = [];
    for (const url of urls) {
      const h = await this.fromUrl(url);
      if (h) out.push(h);
    }
    return out;
  }

  /** Splits text into runs, each with a face that can render it. Never throws. */
  async resolveRuns(req: StyledRunRequest): Promise<FontRun[]> {
    const text = req.text;
    if (!text) return [];
    const codePoints = Array.from(text);
    const coversAll = (face: TextFace) => codePoints.every((ch) => face.has(ch.codePointAt(0)!));

    // 1. Exact original font, if the style matches and it covers every character.
    if (req.sourceFont && req.sourceFont.bold === req.bold && req.sourceFont.italic === req.italic) {
      const src = this.fromSource(req.sourceFont);
      if (src && coversAll(src)) return [{ text, face: src }];
    }

    // 2. A single family face that covers everything (keeps the line visually consistent).
    const family = await this.familyCandidates(classifyFamily(req.family), req.bold, req.italic);
    for (const face of family) {
      if (coversAll(face)) return [{ text, face }];
    }

    // 3. Mixed scripts: pick per character, keeping neutral characters with the current run.
    const candidates = [...family, ...(await this.scriptCandidates(text))];
    const runs: Array<{ text: string; face: TextFace | null }> = [];
    let current: { text: string; face: TextFace | null } | null = null;

    for (const ch of codePoints) {
      const cp = ch.codePointAt(0)!;
      if (current && current.face && NEUTRAL.test(ch) && current.face.has(cp)) {
        current.text += ch;
        continue;
      }
      const face = candidates.find((h) => h.has(cp)) ?? null;
      if (!face) this.missingChars.add(ch);
      if (current && current.face === face) {
        current.text += ch;
      } else {
        current = { text: ch, face };
        runs.push(current);
      }
    }

    const fallback = family[0] ?? (await this.standard(StandardFonts.Helvetica));
    return runs.map((r) => (r.face ? { text: r.text, face: r.face } : { text: r.text, face: fallback, unsupported: true }));
  }
}

/** Reads the BaseFont name of an indirect font reference (helper for the editor). */
export function baseFontNameOf(doc: PDFDocument, ref: string): string | null {
  const m = /^(\d+) (\d+) R$/.exec(ref);
  if (!m) return null;
  const dict = doc.context.lookup(PDFRef.of(Number(m[1]), Number(m[2])));
  if (!(dict instanceof PDFDict)) return null;
  const bf = dict.lookup(PDFName.of('BaseFont'));
  return bf instanceof PDFName ? bf.decodeText() : null;
}

