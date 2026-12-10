import { EditSession, EditSessionStoreService, MemorySessionBackend } from './edit-session-store.service';

function session(partial: Partial<EditSession> = {}): EditSession {
  return {
    fileName: 'a.pdf',
    fileHash: 'h1',
    pdfBytes: new Uint8Array([37, 80, 68, 70]),
    pages: [{ pageIndex: 0, widthPt: 100, heightPt: 100, rotation: 0 }],
    elements: [],
    savedAt: Date.now(),
    ...partial
  };
}

describe('EditSessionStoreService', () => {
  let store: EditSessionStoreService;
  let backend: MemorySessionBackend;

  beforeEach(() => {
    vi.useFakeTimers();
    store = new EditSessionStoreService();
    backend = new MemorySessionBackend();
    store.backend = backend;
  });

  afterEach(() => vi.useRealTimers());

  it('debounces saves and keeps only the latest snapshot', async () => {
    store.scheduleSave(() => session({ fileName: 'first.pdf' }));
    store.scheduleSave(() => session({ fileName: 'second.pdf' }));
    expect(backend.session).toBeUndefined();
    await vi.advanceTimersByTimeAsync(EditSessionStoreService.DEBOUNCE_MS + 10);
    expect(backend.session?.fileName).toBe('second.pdf');
  });

  it('flush writes immediately', async () => {
    store.scheduleSave(() => session({ fileName: 'now.pdf' }));
    await store.flush();
    expect(backend.session?.fileName).toBe('now.pdf');
  });

  it('expires sessions older than 7 days', async () => {
    backend.session = session({ savedAt: Date.now() - EditSessionStoreService.MAX_AGE_MS - 1000 });
    expect(await store.latest()).toBeUndefined();
    expect(backend.session).toBeUndefined();
  });

  it('returns recent sessions and clears on request', async () => {
    backend.session = session();
    expect((await store.latest())?.fileHash).toBe('h1');
    await store.clear();
    expect(await store.latest()).toBeUndefined();
  });

  it('hashes bytes deterministically', async () => {
    vi.useRealTimers();
    const a = await EditSessionStoreService.hash(new Uint8Array([1, 2, 3]));
    const b = await EditSessionStoreService.hash(new Uint8Array([1, 2, 3]));
    const c = await EditSessionStoreService.hash(new Uint8Array([1, 2, 4]));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
