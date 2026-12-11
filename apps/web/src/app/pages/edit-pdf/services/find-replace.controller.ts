import { Signal, WritableSignal, computed, inject, signal } from '@angular/core';
import { EditElement, PageDimensions, TextEditElement } from '../models/document-model';
import { CommandHistoryService } from './command-history';
import { DocumentSearchService, SearchMatch, SearchOptions } from './document-search.service';

/** What find & replace needs from the editor. */
export interface FindReplaceHost {
  viewMode: Signal<string>;
  elements: WritableSignal<EditElement[]>;
  pages: Signal<PageDimensions[]>;
  currentPageIndex: Signal<number>;
  history: CommandHistoryService;
  /** Changes when the file or its page layout does. */
  documentKey(): string;
  hasDocument(): boolean;
  /** Text blocks of a page that is not in the editor yet. */
  extractPage(page: PageDimensions): Promise<TextEditElement[]>;
  viewport(): HTMLElement | undefined;
  screenRect(rect: SearchMatch['rect'], page: PageDimensions): { x: number; y: number; width: number; height: number };
  rerender(): void;
}

/** State and actions of the find & replace bar. Create it in an injection context. */
export class FindReplaceController {
  private readonly docSearch = inject(DocumentSearchService);

  constructor(private readonly host: FindReplaceHost) {}


  readonly findOpen = signal(false);
  readonly findQuery = signal('');
  readonly replaceText = signal('');
  readonly findOptions = signal<SearchOptions>({ matchCase: false, wholeWord: false });
  readonly findMatches = signal<SearchMatch[]>([]);
  readonly findIndex = signal(0);
  readonly isSearching = signal(false);
  /** Extracted text blocks for pages whose text isn't in the editor yet (search only). */
  private searchCache = new Map<number, TextEditElement[]>();
  private searchCacheKey = '';
  private findTimer: ReturnType<typeof setTimeout> | null = null;
  private findSeq = 0;

  readonly findMatchesByPage = computed(() => {
    const map = new Map<number, SearchMatch[]>();
    for (const m of this.findMatches()) {
      const list = map.get(m.pageIndex) ?? [];
      list.push(m);
      map.set(m.pageIndex, list);
    }
    return map;
  });

  /** Forgets extracted text, e.g. after the document was rebuilt. */
  clearCache(): void {
    this.searchCache.clear();
  }

  show(): void {
    if (this.host.viewMode() !== 'editor') return;
    this.findOpen.set(true);
    if (this.findQuery()) this.scheduleFind(0);
  }

  close(): void {
    this.findOpen.set(false);
    this.findMatches.set([]);
  }

  setQuery(q: string): void {
    this.findQuery.set(q);
    this.scheduleFind();
  }

  setOption(key: keyof SearchOptions, value: boolean): void {
    this.findOptions.update(o => ({ ...o, [key]: value }));
    this.scheduleFind(0);
  }

  private scheduleFind(delay = 200): void {
    if (this.findTimer) clearTimeout(this.findTimer);
    this.findTimer = setTimeout(() => void this.runFind(), delay);
  }

  /** All searchable text blocks: editor text elements plus extracted (cached) page text. */
  private async searchableBlocks(): Promise<TextEditElement[]> {
    const key = `${this.host.documentKey()}`;
    if (key !== this.searchCacheKey) {
      this.searchCache.clear();
      this.searchCacheKey = key;
    }
    const textEls = this.host.elements().filter(e => e.type === 'text') as TextEditElement[];
    const out: TextEditElement[] = textEls.filter(e => !e.isPageTextLine);
    for (const page of this.host.pages()) {
      const inEditor = textEls.filter(e => e.isPageTextLine && e.pageIndex === page.pageIndex);
      if (inEditor.length) {
        out.push(...inEditor);
        continue;
      }
      let cached = this.searchCache.get(page.pageIndex);
      if (!cached) {
        cached = await this.host.extractPage(page).catch(() => []);
        this.searchCache.set(page.pageIndex, cached);
        await new Promise<void>(r => setTimeout(r, 0)); // keep the UI responsive on long documents
      }
      out.push(...cached);
    }
    return out;
  }

  async runFind(keepIndex = false): Promise<void> {
    const seq = ++this.findSeq;
    const query = this.findQuery();
    if (!query || !this.host.hasDocument()) {
      this.findMatches.set([]);
      return;
    }
    this.isSearching.set(true);
    try {
      const blocks = await this.searchableBlocks();
      if (seq !== this.findSeq) return;
      const matches = this.docSearch.find(blocks, query, this.findOptions());
      this.findMatches.set(matches);
      const idx = keepIndex ? Math.min(this.findIndex(), Math.max(0, matches.length - 1)) : this.firstMatchFromCurrentPage(matches);
      if (matches.length) this.goToMatch(idx);
      else this.findIndex.set(0);
    } finally {
      if (seq === this.findSeq) this.isSearching.set(false);
    }
  }

  private firstMatchFromCurrentPage(matches: SearchMatch[]): number {
    const i = matches.findIndex(m => m.pageIndex >= this.host.currentPageIndex());
    return i >= 0 ? i : 0;
  }

  goToMatch(index: number): void {
    const matches = this.findMatches();
    if (!matches.length) return;
    const i = ((index % matches.length) + matches.length) % matches.length;
    this.findIndex.set(i);
    const m = matches[i];
    // Jump straight to the hit: a smooth page scroll followed by a smooth hit scroll cancel out.
    // Highlights render asynchronously after a new search, so retry briefly while still current.
    const reveal = (attempt: number) => {
      if (this.findIndex() !== i || this.findMatches()[i] !== m) return;
      const el = document.getElementById(`search-hit-${i}`);
      const vp = this.host.viewport();
      if (el && vp) {
        const r = el.getBoundingClientRect();
        const v = vp.getBoundingClientRect();
        if (r.top >= v.top && r.bottom <= v.bottom) return;
        el.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
      if (attempt < 5) setTimeout(() => reveal(attempt + 1), 80);
    };
    reveal(0);
  }

  isCurrentMatch(m: SearchMatch): boolean {
    return this.findMatches()[this.findIndex()] === m;
  }

  matchIndex(m: SearchMatch): number {
    return this.findMatches().indexOf(m);
  }

  searchHitRect(m: SearchMatch): { left: number; top: number; width: number; height: number } {
    const page = this.host.pages()[m.pageIndex];
    const r = this.host.screenRect(m.rect, page);
    return { left: r.x, top: r.y, width: r.width, height: r.height };
  }

  async replaceCurrentMatch(): Promise<void> {
    const m = this.findMatches()[this.findIndex()];
    if (m) await this.applyReplacement(m);
  }

  async replaceAllMatches(): Promise<void> {
    await this.applyReplacement();
  }

  private async applyReplacement(only?: SearchMatch): Promise<void> {
    const query = this.findQuery();
    if (!query) return;
    const blocks = await this.searchableBlocks();
    const updated = this.docSearch.replace(blocks, query, this.replaceText(), this.findOptions(), only);
    if (!updated.length) return;

    const updatedById = new Map(updated.map(u => [u.id, u]));
    const before = this.host.elements();
    const inEditor = new Set(before.map(e => e.id));
    // Pages whose text only lived in the search cache join the editor with this change.
    const touchedPages = new Set(updated.map(u => u.pageIndex));
    const added: EditElement[] = [];
    for (const p of touchedPages) {
      for (const b of this.searchCache.get(p) ?? []) {
        if (!inEditor.has(b.id)) added.push(updatedById.get(b.id) ?? b);
      }
    }
    const after = [...before.map(e => updatedById.get(e.id) ?? e), ...added];
    const count = only ? 1 : this.findMatches().length;

    this.host.history.execute({
      description: only ? 'Replace' : `Replace All (${count})`,
      execute: () => this.host.elements.set(after),
      undo: () => this.host.elements.set(before)
    });
    for (const p of touchedPages) this.searchCache.delete(p);
    this.host.rerender();
    await this.runFind(true);
  }
}
