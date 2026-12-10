import { DocumentSearchService, buildSearchRegex } from './document-search.service';
import { TextEditElement } from '../models/document-model';

const block = (id: string, pageIndex: number, text: string, extra: Partial<TextEditElement> = {}): TextEditElement => ({
  id,
  pageIndex,
  type: 'text',
  xPt: 50,
  yPt: 700,
  widthPt: 200,
  heightPt: 14,
  text,
  originalText: text,
  originalLines: text.split('\n').map((t, i) => ({ text: t, xPt: 50, yPt: 700 - i * 16, widthPt: 200, heightPt: 14 })),
  isPageTextLine: true,
  fontFamily: 'Arial',
  fontSizePt: 12,
  color: '#000',
  ...extra
});

describe('DocumentSearchService', () => {
  const svc = new DocumentSearchService();
  const blocks = [
    block('a', 0, 'Invoice total: 4250\nInvoice date: today'),
    block('b', 1, 'invoices are due; INVOICE number'),
    block('c', 1, 'Résumé of the résumé')
  ];

  it('finds case-insensitive matches across pages in reading order', () => {
    const m = svc.find(blocks, 'invoice', { matchCase: false, wholeWord: false });
    expect(m.map((x) => `${x.pageIndex}:${x.elementId}:${x.line}:${x.start}`)).toEqual(['0:a:0:0', '0:a:1:0', '1:b:0:0', '1:b:0:18']);
  });

  it('honours match case and whole word (Unicode-aware)', () => {
    expect(svc.find(blocks, 'Invoice', { matchCase: true, wholeWord: false })).toHaveLength(2);
    expect(svc.find(blocks, 'invoice', { matchCase: false, wholeWord: true })).toHaveLength(3); // not "invoices"
    expect(svc.find(blocks, 'résumé', { matchCase: false, wholeWord: true })).toHaveLength(2);
  });

  it('estimates a highlight rectangle on the right line', () => {
    const [m] = svc.find(blocks, 'total', { matchCase: false, wholeWord: false });
    expect(m.rect.yPt).toBe(700);
    expect(m.rect.xPt).toBeGreaterThan(50);
    expect(m.rect.widthPt).toBeGreaterThan(0);
    expect(m.excerpt).toContain('total');
  });

  it('replaces all matches and marks blocks as edited', () => {
    const out = svc.replace(blocks, 'invoice', 'Bill', { matchCase: false, wholeWord: true });
    expect(out.map((b) => b.id)).toEqual(['a', 'b']);
    expect(out[0].text).toBe('Bill total: 4250\nBill date: today');
    expect(out[1].text).toBe('invoices are due; Bill number');
    expect(out.every((b) => b.isEdited)).toBe(true);
  });

  it('replaces a single match only', () => {
    const matches = svc.find(blocks, 'invoice', { matchCase: false, wholeWord: false });
    const out = svc.replace(blocks, 'invoice', 'X', { matchCase: false, wholeWord: false }, matches[1]);
    expect(out).toHaveLength(1);
    expect(out[0].text).toBe('Invoice total: 4250\nX date: today');
  });

  it('keeps formatting when replacing inside rich text', () => {
    const rich = block('r', 0, 'Pay now', { html: '<b>Pay</b> now' });
    const [out] = svc.replace([rich], 'pay', 'Settle', { matchCase: false, wholeWord: false });
    expect(out.html).toBe('<b>Settle</b> now');
  });

  it('escapes regex characters in the query', () => {
    expect(buildSearchRegex('a.b(c)', { matchCase: true, wholeWord: false })!.test('xa.b(c)y')).toBe(true);
    expect(buildSearchRegex('a.b', { matchCase: true, wholeWord: false })!.test('axb')).toBe(false);
  });
});
