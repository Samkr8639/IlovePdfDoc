import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { FindReplaceController } from './find-replace.controller';
import { CommandHistoryService } from './command-history';
import { EditElement, PageDimensions, TextEditElement } from '../models/document-model';

describe('FindReplaceController', () => {
  const page: PageDimensions = { pageIndex: 0, widthPt: 600, heightPt: 800, rotation: 0 };
  const block = {
    id: 't1', type: 'text', pageIndex: 0, isPageTextLine: true, text: 'old value', originalText: 'old value',
    xPt: 10, yPt: 10, widthPt: 100, heightPt: 14, fontSizePt: 12
  } as TextEditElement;

  it('replaces text of a page that was not open in the editor, and undoes it', async () => {
    const history = TestBed.inject(CommandHistoryService);
    const elements = signal<EditElement[]>([]);
    const find = TestBed.runInInjectionContext(
      () =>
        new FindReplaceController({
          viewMode: signal('editor'),
          elements,
          pages: signal([page]),
          currentPageIndex: signal(0),
          history,
          documentKey: () => 'a',
          hasDocument: () => true,
          extractPage: async () => [block],
          viewport: () => undefined,
          screenRect: () => ({ x: 0, y: 0, width: 0, height: 0 }),
          rerender: () => undefined
        })
    );

    find.findQuery.set('old');
    await find.runFind();
    expect(find.findMatches().length).toBe(1);

    find.replaceText.set('new');
    await find.replaceAllMatches();
    expect((elements()[0] as TextEditElement).text).toBe('new value');

    history.undo();
    expect(elements()).toEqual([]);
  });
});
