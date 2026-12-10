import { PageVisibilityTracker, VisibilityChange } from './page-visibility-tracker';

/** Minimal controllable IntersectionObserver stand-in. */
class FakeObserver {
  static instances: FakeObserver[] = [];
  readonly targets = new Set<Element>();
  constructor(
    readonly callback: (entries: Array<{ target: Element; isIntersecting: boolean }>) => void,
    readonly options: { rootMargin?: string }
  ) {
    FakeObserver.instances.push(this);
  }
  observe(el: Element) {
    this.targets.add(el);
  }
  disconnect() {
    this.targets.clear();
  }
  fire(entries: Array<[Element, boolean]>) {
    this.callback(entries.map(([target, isIntersecting]) => ({ target, isIntersecting })));
  }
}

describe('PageVisibilityTracker', () => {
  const original = (globalThis as any).IntersectionObserver;
  let root: HTMLElement;
  let pages: HTMLElement[];
  let changes: VisibilityChange[];
  let tracker: PageVisibilityTracker;

  beforeEach(() => {
    FakeObserver.instances = [];
    (globalThis as any).IntersectionObserver = FakeObserver;
    root = document.createElement('div');
    pages = Array.from({ length: 10 }, (_, i) => {
      const el = document.createElement('div');
      el.id = `pdf-page-${i}`;
      root.appendChild(el);
      return el;
    });
    changes = [];
    tracker = new PageVisibilityTracker((c) => changes.push(c));
    tracker.attach(root);
    tracker.observePages(root);
  });

  afterEach(() => {
    (globalThis as any).IntersectionObserver = original;
  });

  const [near, keep] = [() => FakeObserver.instances[0], () => FakeObserver.instances[1]];

  it('observes every page container once with near and keep margins', () => {
    expect(near().targets.size).toBe(10);
    expect(keep().targets.size).toBe(10);
    expect(near().options.rootMargin).toBe('100% 0px 100% 0px');
    expect(keep().options.rootMargin).toBe('300% 0px 300% 0px');
    tracker.observePages(root); // idempotent
    expect(near().targets.size).toBe(10);
  });

  it('renders everything until visibility is known, then only near pages nearest-first', () => {
    expect(tracker.pagesToRender(10, 0)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    near().fire([[pages[4], true], [pages[5], true], [pages[6], true]]);
    expect(changes.at(-1)).toEqual({ entered: [4, 5, 6], released: [] });
    expect(tracker.pagesToRender(10, 6)).toEqual([6, 5, 4]);
  });

  it('reports pages that move beyond the keep margin as released', () => {
    keep().fire([[pages[0], true], [pages[1], true]]);
    expect(changes).toEqual([]);
    keep().fire([[pages[0], false]]);
    expect(changes.at(-1)).toEqual({ entered: [], released: [0] });
  });

  it('releases pages that are far away from the start (never inside the keep zone)', () => {
    keep().fire([[pages[0], true], [pages[9], false]]);
    expect(changes.at(-1)).toEqual({ entered: [], released: [9] });
  });

  it('whenReady resolves on the first report, and an empty near set renders only the focus page', async () => {
    let ready = false;
    void tracker.whenReady(10_000).then(() => (ready = true));
    await Promise.resolve();
    expect(ready).toBe(false);
    near().fire([[pages[3], false]]);
    await new Promise((r) => setTimeout(r, 0));
    expect(ready).toBe(true);
    expect(tracker.pagesToRender(10, 3)).toEqual([3]);
  });

  it('re-observes pages after reset', () => {
    tracker.reset();
    tracker.observePages(root);
    expect(FakeObserver.instances.at(-2)!.targets.size).toBe(10);
  });

  it('falls back to all pages when IntersectionObserver is unavailable', () => {
    (globalThis as any).IntersectionObserver = undefined;
    const t = new PageVisibilityTracker(() => undefined);
    t.attach(root);
    expect(t.supported).toBe(false);
    expect(t.pagesToRender(3, 2)).toEqual([2, 1, 0]);
  });
});
