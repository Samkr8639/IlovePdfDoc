import { TestBed } from '@angular/core/testing';
import * as fontkitModule from '@pdf-lib/fontkit';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { PdfExportService } from './pdf-export.service';
import { PdfSourceStyleService } from './pdf-source-style.service';
import { FONT_URLS, FontLoader } from './pdf-export-fonts';
import { TextEditElement } from '../models/document-model';

const fontkit = (fontkitModule as any).default || fontkitModule;

/** Reads bundled fonts straight from the app's public folder (tests run under Node). */
const diskFontLoader: FontLoader = async (url) => {
  try {
    const fs: any = await import(/* @vite-ignore */ 'node:' + 'fs');
    const cwd: string = (globalThis as any).process.cwd();
    return new Uint8Array(fs.readFileSync(`${cwd}/public${url}`));
  } catch {
    return null;
  }
};

/** BaseFont names of every font used on page 0. */
function pageFontNames(doc: PDFDocument): string[] {
  const fonts = doc.getPage(0).node.Resources()?.lookup(PDFName.of('Font'));
  if (!(fonts instanceof PDFDict)) return [];
  return fonts.keys().map((k) => {
    const f = fonts.lookup(k) as PDFDict;
    return (f.lookup(PDFName.of('BaseFont')) as PDFName).decodeText();
  });
}

function pageHasImages(doc: PDFDocument): boolean {
  const xo = doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'));
  return xo instanceof PDFDict && xo.keys().length > 0;
}

/** Decoded content of the last content stream on page 0 (where pdf-lib draws). */
function drawnContent(doc: PDFDocument): string {
  const contents = doc.getPage(0).node.Contents() as any;
  const streams = 'asArray' in contents ? contents.asArray().map((r: any) => doc.context.lookup(r)) : [contents];
  return streams
    .map((s: PDFRawStream) => new TextDecoder('latin1').decode(s.dict.has(PDFName.of('Filter')) ? decodePDFRawStream(s).decode() : s.contents))
    .join('\n');
}

function textEl(partial: Partial<TextEditElement>): TextEditElement {
  return {
    id: 'txt-1',
    pageIndex: 0,
    type: 'text',
    xPt: 50,
    yPt: 600,
    widthPt: 300,
    heightPt: 40,
    text: '',
    fontFamily: 'Arial',
    fontSizePt: 14,
    color: '#000000',
    ...partial
  } as TextEditElement;
}

async function blankPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([600, 800]);
  return doc.save();
}

describe('PdfExportService text engine', () => {
  let service: PdfExportService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [PdfExportService] });
    service = TestBed.inject(PdfExportService);
    service.fontLoader = diskFontLoader;
  });

  it('writes Hindi + English as real text with a Devanagari font (no image fallback)', async () => {
    const blob = await service.exportPdf(await blankPdf(), [], [textEl({ text: 'नमस्ते दुनिया — Hello' })]);
    const out = await PDFDocument.load(await blob.arrayBuffer());
    const names = pageFontNames(out);
    expect(names.some((n) => /NotoSansDevanagari/i.test(n))).toBe(true);
    expect(names.some((n) => /LiberationSans/i.test(n))).toBe(true);
    expect(pageHasImages(out)).toBe(false);
    // Both runs must actually be drawn (shaping failures used to be swallowed silently).
    expect([...drawnContent(out).matchAll(/\bTj\b/g)].length).toBeGreaterThanOrEqual(2);
  });

  it('uses Liberation Sans (Arial-metric) for accented Latin instead of rasterising', async () => {
    const blob = await service.exportPdf(await blankPdf(), [], [textEl({ text: 'Zażółć gęślą jaźń — Ελληνικά' })]);
    const out = await PDFDocument.load(await blob.arrayBuffer());
    expect(pageFontNames(out).some((n) => /LiberationSans/.test(n))).toBe(true);
    expect(pageHasImages(out)).toBe(false);
  });

  it('wraps text boxes at the box width like the editor does', async () => {
    const el = textEl({ text: 'one two three four five six seven eight nine ten', widthPt: 80, isPageTextLine: false });
    const blob = await service.exportPdf(await blankPdf(), [], [el]);
    const content = drawnContent(await PDFDocument.load(await blob.arrayBuffer()));
    const ys = [...content.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm/g)].map((m) => Number(m[2]));
    expect(new Set(ys).size).toBeGreaterThan(2);
  });

  it('never wraps existing page lines (they grow like on screen)', async () => {
    const el = textEl({
      text: 'one two three four five six seven eight nine ten',
      widthPt: 80,
      isPageTextLine: true,
      isEdited: true,
      originalLines: [{ text: 'x', xPt: 50, yPt: 600, widthPt: 80, heightPt: 14 }]
    });
    const blob = await service.exportPdf(await blankPdf(), [], [el]);
    const content = drawnContent(await PDFDocument.load(await blob.arrayBuffer()));
    const ys = [...content.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm/g)].map((m) => Number(m[2]));
    expect(new Set(ys).size).toBe(1);
  });

  it('applies right alignment and letter spacing', async () => {
    const el = textEl({ text: 'Total', widthPt: 300, align: 'right', letterSpacingPt: 1.5 });
    const blob = await service.exportPdf(await blankPdf(), [], [el]);
    const content = drawnContent(await PDFDocument.load(await blob.arrayBuffer()));
    expect(content).toMatch(/1\.5 Tc/);
    const x = Number(/1 0 0 1 ([\d.]+) [\d.]+ Tm/.exec(content)![1]);
    expect(x).toBeGreaterThan(50 + 200); // pushed towards the right edge (box ends at 350)
  });

  it('reuses the original embedded font when it has every glyph, and falls back otherwise', async () => {
    // Source PDF whose text is drawn with an embedded Noto Sans subset.
    const src = await PDFDocument.create();
    src.registerFontkit(fontkit);
    const notoBytes = (await diskFontLoader(FONT_URLS.notoLatin))!;
    const noto = await src.embedFont(notoBytes, { subset: true });
    const p = src.addPage([600, 800]);
    p.drawText('Invoice 4250', { x: 50, y: 700, size: 14, font: noto });
    const srcBytes = await src.save();

    // Recover the source font like the editor does after text extraction.
    const el = textEl({
      isPageTextLine: true,
      isEdited: true,
      text: 'Invoice 5420',
      originalText: 'Invoice 4250',
      originalLines: [{ text: 'Invoice 4250', xPt: 50, yPt: 696, widthPt: 85, heightPt: 15 }],
      xPt: 50,
      yPt: 696,
      baselineY: 700,
      widthPt: 85,
      heightPt: 15,
      bold: false,
      italic: false
    });
    await TestBed.inject(PdfSourceStyleService).applySourceStyles(srcBytes, 0, [el]);
    expect(el.sourceFont?.baseFont).toMatch(/NotoSans/);
    expect(el.color).toBe('#000000');

    const same = await PDFDocument.load(await (await service.exportPdf(srcBytes, [], [el])).arrayBuffer());
    const sameFonts = pageFontNames(same);
    expect(sameFonts.filter((n) => /NotoSans/.test(n)).length).toBeGreaterThanOrEqual(1);
    expect(sameFonts.some((n) => /LiberationSans/.test(n))).toBe(false);
    // Drawn with the original font object itself (no re-embedding).
    expect(drawnContent(same)).toMatch(/\/OrigFont-?\d* 14 Tf/);

    // "Z" was never in the subset → whole line falls back to the matching family font.
    const changed = { ...el, text: 'Zebra 5420' };
    const other = await PDFDocument.load(await (await service.exportPdf(srcBytes, [], [changed])).arrayBuffer());
    expect(pageFontNames(other).some((n) => /LiberationSans/.test(n))).toBe(true);
  });
});
