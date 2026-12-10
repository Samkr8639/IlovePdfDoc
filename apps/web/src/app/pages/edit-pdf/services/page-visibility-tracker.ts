/**
 * Tracks which page containers are on (or near) screen so the editor only renders, keeps in
 * memory, and text-extracts the pages the user can actually see.
 *
 * Two zones are tracked:
 *  - "near": within `nearMargin` viewports of the visible area → render these.
 *  - "far":  beyond `keepMargin` viewports → their canvases can be released to save memory.
 *
 * When IntersectionObserver is unavailable (SSR, old browsers, unit tests) every page is
 * reported as near, which preserves the previous render-everything behaviour.
 */
export interface VisibilityChange {
  /** Pages that just came near the viewport. */
  entered: number[];
  /** Pages that just moved far away (safe to release). */
  released: number[];
}

const PAGE_ID = /^pdf-page-(\d+)$/;

export class PageVisibilityTracker {
  readonly near = new Set<number>();
  private nearObserver?: IntersectionObserver;
  private keepObserver?: IntersectionObserver;
  private readonly kept = new Set<number>();
  private observed = new WeakSet<Element>();
  private root: HTMLElement | null = null;
  /** True once the observer has reported at least once (initial intersection snapshot). */
  private reported = false;
  private firstReport: Promise<void> = Promise.resolve();
  private resolveFirstReport: () => void = () => undefined;

  constructor(
    private readonly onChange: (change: VisibilityChange) => void,
    private readonly nearMargin = 1,
    private readonly keepMargin = 3
  ) {}

  get supported(): boolean {
    return typeof IntersectionObserver !== 'undefined';
  }

  /** (Re)binds to the scroll container. Safe to call repeatedly. */
  attach(root: HTMLElement | null | undefined): void {
    if (!root || root === this.root || !this.supported) return;
    this.disconnect();
    this.root = root;
    this.reported = false;
    this.firstReport = new Promise<void>((resolve) => (this.resolveFirstReport = resolve));
    const margin = (n: number) => `${n * 100}% 0px ${n * 100}% 0px`;

    this.nearObserver = new IntersectionObserver((entries) => {
      const entered: number[] = [];
      for (const e of entries) {
        const idx = pageIndexOf(e.target);
        if (idx === null) continue;
        if (e.isIntersecting) {
          if (!this.near.has(idx)) entered.push(idx);
          this.near.add(idx);
        } else {
          this.near.delete(idx);
        }
      }
      if (!this.reported) {
        this.reported = true;
        this.resolveFirstReport();
      }
      if (entered.length) this.onChange({ entered, released: [] });
    }, { root, rootMargin: margin(this.nearMargin) });

    this.keepObserver = new IntersectionObserver((entries) => {
      const released: number[] = [];
      for (const e of entries) {
        const idx = pageIndexOf(e.target);
        if (idx === null) continue;
        // Observers only report changes, so every non-intersecting report means the page is
        // (or just became) far away — including pages that started far away on load.
        if (e.isIntersecting) {
          this.kept.add(idx);
        } else {
          this.kept.delete(idx);
          released.push(idx);
        }
      }
      if (released.length) this.onChange({ entered: [], released });
    }, { root, rootMargin: margin(this.keepMargin) });
  }

  /** Starts observing any page containers rendered since the last call. */
  observePages(container: ParentNode | null | undefined): void {
    if (!container || !this.nearObserver || !this.keepObserver) return;
    container.querySelectorAll('[id^="pdf-page-"]').forEach((el) => {
      if (this.observed.has(el) || pageIndexOf(el) === null) return;
      this.observed.add(el);
      this.nearObserver!.observe(el);
      this.keepObserver!.observe(el);
    });
  }

  /**
   * Resolves once the browser has reported the initial visibility of observed pages (or after
   * `timeoutMs`), so the first render pass doesn't fall back to rendering every page.
   */
  whenReady(timeoutMs = 500): Promise<void> {
    if (!this.nearObserver || this.reported) return Promise.resolve();
    return Promise.race([this.firstReport, new Promise<void>((r) => setTimeout(r, timeoutMs))]);
  }

  /**
   * Pages to render, nearest to `focusIndex` first. Before visibility is known (no observer
   * support, or no report yet) every page is returned; once known, only near pages (or the
   * focused page if nothing is near, e.g. a hidden viewport).
   */
  pagesToRender(pageCount: number, focusIndex: number): number[] {
    const all = Array.from({ length: pageCount }, (_, i) => i);
    let candidates = all;
    if (this.nearObserver && this.reported) {
      candidates = all.filter((i) => this.near.has(i));
      if (candidates.length === 0 && focusIndex >= 0 && focusIndex < pageCount) candidates = [focusIndex];
    }
    return candidates.sort((a, b) => Math.abs(a - focusIndex) - Math.abs(b - focusIndex));
  }

  /** Whether a page is still worth rendering right now (it may have scrolled away mid-pass). */
  isStillNear(pageIndex: number, focusIndex: number): boolean {
    if (!this.nearObserver || !this.reported) return true;
    return this.near.has(pageIndex) || (this.near.size === 0 && pageIndex === focusIndex);
  }

  /** Forget all pages (e.g. after a new document loads or pages are re-numbered). */
  reset(): void {
    const root = this.root;
    this.disconnect();
    this.attach(root);
  }

  disconnect(): void {
    this.nearObserver?.disconnect();
    this.keepObserver?.disconnect();
    this.nearObserver = undefined;
    this.keepObserver = undefined;
    this.near.clear();
    this.kept.clear();
    this.observed = new WeakSet<Element>();
    this.root = null;
  }
}

function pageIndexOf(el: Element): number | null {
  const m = PAGE_ID.exec(el.id);
  return m ? Number(m[1]) : null;
}
