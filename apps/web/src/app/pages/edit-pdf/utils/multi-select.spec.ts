import { alignElements, deleteElements, shiftElements } from './multi-select';
import { EditElement } from '../models/document-model';

const box = (id: string, xPt: number, yPt: number, widthPt = 10, heightPt = 10, pageIndex = 0): EditElement =>
  ({ id, pageIndex, type: 'whiteout', xPt, yPt, widthPt, heightPt, fillColor: '#fff' }) as EditElement;
const ids = new Set(['a', 'b']);

describe('multi-select helpers', () => {
  it('moves only selected elements, including draw points and text baseline', () => {
    const draw = { id: 'a', pageIndex: 0, type: 'draw', xPt: 0, yPt: 0, widthPt: 5, heightPt: 5, points: [{ xPt: 1, yPt: 1 }], strokeColor: '#000', strokeWidth: 1 } as EditElement;
    const text = { id: 'b', pageIndex: 0, type: 'text', isPageTextLine: true, xPt: 0, yPt: 10, widthPt: 5, heightPt: 5, baselineY: 11, text: 't', fontFamily: 'Arial', fontSizePt: 5, color: '#000' } as EditElement;
    const [d, t, c] = shiftElements([draw, text, box('c', 0, 0)], ids, 3, 4) as any[];
    expect(d.points[0]).toEqual({ xPt: 4, yPt: 5 });
    expect([t.yPt, t.baselineY, t.isEdited]).toEqual([14, 15, true]);
    expect(c.xPt).toBe(0);
  });

  it('aligns per page', () => {
    const list = [box('a', 10, 10, 20), box('b', 50, 40), box('c', 90, 90)];
    expect(alignElements(list, ids, 'left').map(e => e.xPt)).toEqual([10, 10, 90]);
    expect(alignElements(list, ids, 'right').map(e => e.xPt)).toEqual([40, 50, 90]);
    expect(alignElements(list, ids, 'top').map(e => e.yPt)).toEqual([40, 40, 90]);
    const otherPage = [box('a', 10, 10), box('b', 50, 40, 10, 10, 1)];
    expect(alignElements(otherPage, ids, 'left').map(e => e.xPt)).toEqual([10, 50]);
  });

  it('deletes selected elements and covers removed page text', () => {
    const line = { id: 'a', pageIndex: 0, type: 'text', isPageTextLine: true, xPt: 10, yPt: 10, widthPt: 20, heightPt: 8, text: 't', fontFamily: 'Arial', fontSizePt: 8, color: '#000' } as EditElement;
    const out = deleteElements([line, box('b', 0, 0), box('c', 0, 0)], ids);
    expect(out.map(e => e.id)).toEqual(['c', 'deleted-a']);
  });
});
