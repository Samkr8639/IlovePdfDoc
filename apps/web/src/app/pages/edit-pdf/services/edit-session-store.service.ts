import { Injectable } from '@angular/core';
import { EditElement, PageDimensions, PageImageSource } from '../models/document-model';

/**
 * Autosave for the PDF editor.
 *
 * The working document (decrypted PDF bytes, page layout and every edit) is kept in this
 * browser's IndexedDB so work survives a crash, an accidental tab close or a reload. Nothing is
 * uploaded. Only the most recent session is kept and it expires after `MAX_AGE_MS`.
 */

export interface EditSession {
  fileName: string;
  /** SHA-256 of the original file, used to recognise the same document when re-opened. */
  fileHash: string;
  pdfBytes: Uint8Array;
  pages: PageDimensions[];
  elements: EditElement[];
  /** Annotations of the PDF that were opened for editing. */
  annotationRefs?: string[];
  /** Page images deleted in the editor. */
  removedImages?: PageImageSource[];
  savedAt: number;
}

export interface SessionBackend {
  get(): Promise<EditSession | undefined>;
  put(session: EditSession): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'paperflow-edit-pdf';
const STORE = 'sessions';
const KEY = 'latest';

/** IndexedDB-backed storage; resolves to a no-op when IndexedDB is unavailable (SSR, tests, private modes). */
class IndexedDbBackend implements SessionBackend {
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  private db(): Promise<IDBDatabase | null> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve) => {
        try {
          if (typeof indexedDB === 'undefined') return resolve(null);
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = () => req.result.createObjectStore(STORE);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  private async run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    const db = await this.db();
    if (!db) return undefined;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  async get(): Promise<EditSession | undefined> {
    return this.run('readonly', (s) => s.get(KEY) as IDBRequest<EditSession>);
  }
  async put(session: EditSession): Promise<void> {
    await this.run('readwrite', (s) => s.put(session, KEY));
  }
  async clear(): Promise<void> {
    await this.run('readwrite', (s) => s.delete(KEY));
  }
}

export class MemorySessionBackend implements SessionBackend {
  session: EditSession | undefined;
  async get() {
    return this.session;
  }
  async put(s: EditSession) {
    this.session = s;
  }
  async clear() {
    this.session = undefined;
  }
}

@Injectable({ providedIn: 'root' })
export class EditSessionStoreService {
  static readonly MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
  static readonly DEBOUNCE_MS = 1200;

  backend: SessionBackend = new IndexedDbBackend();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: (() => EditSession | null) | null = null;

  /** Most recent non-expired session, if any. Expired sessions are deleted. */
  async latest(now = Date.now()): Promise<EditSession | undefined> {
    const s = await this.backend.get();
    if (!s) return undefined;
    if (now - s.savedAt > EditSessionStoreService.MAX_AGE_MS || !s.pdfBytes?.length) {
      await this.backend.clear();
      return undefined;
    }
    return s;
  }

  /** Debounced save. The snapshot function is called when the timer fires (latest state wins). */
  scheduleSave(snapshot: () => EditSession | null): void {
    this.pending = snapshot;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), EditSessionStoreService.DEBOUNCE_MS);
  }

  /** Writes any pending snapshot immediately (e.g. before the page unloads). */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const snap = this.pending?.();
    this.pending = null;
    if (snap) await this.backend.put(snap);
  }

  async clear(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
    await this.backend.clear();
  }

  static async hash(bytes: Uint8Array): Promise<string> {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback: cheap fingerprint (length + sampled bytes) if Web Crypto is unavailable.
      let h = bytes.length;
      for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 4096))) h = (h * 31 + bytes[i]) | 0;
      return `fp-${bytes.length}-${h >>> 0}`;
    }
  }
}
