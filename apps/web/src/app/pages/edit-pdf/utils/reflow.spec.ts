import { unwrapHtml, unwrapText } from './reflow';

describe('reflow', () => {
  it('joins the lines of a paragraph but keeps blank lines', () => {
    expect(unwrapText('one\ntwo\n\nthree')).toBe('one two\n\nthree');
    expect(unwrapText('well-\nknown')).toBe('well-known');
  });

  it('does the same for formatted text', () => {
    expect(unwrapHtml('<b>one</b><br>two<br><br>three')).toBe('<b>one</b> two<br><br>three');
    expect(unwrapHtml('<b>well-</b><br>known')).toBe('<b>well-</b>known');
  });
});
