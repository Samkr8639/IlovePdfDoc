import { buildHeaderFooter, isHeaderFooter } from './header-footer';

describe('header and footer', () => {
  const page = { pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 };

  it('adds a line per filled field on every page and fills the numbers', () => {
    const added = buildHeaderFooter([page, { ...page, pageIndex: 1 }], { header: 'Draft', footer: '{page}/{total}', align: 'right' });
    expect(added.map(e => e.text)).toEqual(['Draft', '1/2', 'Draft', '2/2']);
    expect(added.every(isHeaderFooter)).toBe(true);
    expect(added[0].yPt).toBeCloseTo(766);
    expect(added[1].yPt).toBeCloseTo(18);
  });

  it('places lines along the visible edges of a rotated page', () => {
    const [footer] = buildHeaderFooter([{ ...page, rotation: 90 }], { header: '', footer: 'x', align: 'center' });
    // The visible bottom of a page turned clockwise is its right-hand edge.
    expect(footer.xPt).toBeCloseTo(600 - 18 - 16);
    expect(footer.widthPt).toBeCloseTo(16);
    expect(footer.heightPt).toBeCloseTo(800 - 72);
  });
});
