import { AppError } from '../middleware/errorHandler';

/**
 * Ephemeral in-memory job store bounded by both entry count and cumulative payload bytes.
 * Automatically evicts expired entries first, then oldest entries when capacity is exceeded.
 */
export class BoundedJobStore<T extends { expiresAt: number }> {
  private readonly store = new Map<string, { job: T; bytes: number }>();
  private totalBytes = 0;
  private readonly sweepTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly maxEntries = 100,
    private readonly maxTotalBytes = 512 * 1024 * 1024, // 512 MB ceiling
    private readonly onEvictCallback?: (evicted: T) => void,
    sweepIntervalMs = 60_000
  ) {
    if (sweepIntervalMs > 0) {
      this.sweepTimer = setInterval(() => this.pruneExpired(this.onEvictCallback), sweepIntervalMs);
      this.sweepTimer.unref?.();
    }
  }

  stop(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
    }
  }

  get size(): number {
    return this.store.size;
  }

  get currentBytes(): number {
    return this.totalBytes;
  }

  get(id: string): T | undefined {
    return this.store.get(id)?.job;
  }

  has(id: string): boolean {
    return this.store.has(id);
  }

  delete(id: string): boolean {
    const entry = this.store.get(id);
    if (!entry) return false;
    this.totalBytes = Math.max(0, this.totalBytes - entry.bytes);
    return this.store.delete(id);
  }

  pruneExpired(onEvict?: (job: T) => void): void {
    const now = Date.now();
    for (const [id, entry] of this.store.entries()) {
      if (entry.job.expiresAt <= now) {
        this.totalBytes = Math.max(0, this.totalBytes - entry.bytes);
        this.store.delete(id);
        onEvict?.(entry.job);
      }
    }
  }

  set(id: string, job: T, estimatedBytes = 0, onEvict?: (evicted: T) => void): boolean {
    const evictCb = onEvict ?? this.onEvictCallback;
    const safeBytes = Math.max(0, Math.round(estimatedBytes));
    if (safeBytes > this.maxTotalBytes) {
      // Reject before evicting valid entries so one oversized payload never flushes the cache
      return false;
    }

    if (this.store.has(id)) {
      this.delete(id);
    }
    this.pruneExpired(evictCb);

    // Evict oldest entries if storing this job would exceed limits
    while (
      this.store.size > 0 &&
      (this.store.size >= this.maxEntries || this.totalBytes + safeBytes > this.maxTotalBytes)
    ) {
      const oldestKey = this.store.keys().next().value;
      if (!oldestKey) break;
      const old = this.store.get(oldestKey);
      this.delete(oldestKey);
      if (old) evictCb?.(old.job);
    }

    this.store.set(id, { job, bytes: safeBytes });
    this.totalBytes += safeBytes;
    return true;
  }

  /**
   * Stores a job or throws an explicit HTTP 413 AppError when the single payload
   * exceeds maxTotalBytes, preventing silent drops followed by 404 downloads.
   */
  setOrThrow(
    id: string,
    job: T,
    estimatedBytes = 0,
    overflowMessage = 'Generated output exceeds the server temporary storage limit.',
    onEvict?: (evicted: T) => void
  ): void {
    if (!this.set(id, job, estimatedBytes, onEvict)) {
      throw new AppError(413, 'OUTPUT_TOO_LARGE', overflowMessage);
    }
  }

  entries(): IterableIterator<[string, T]> {
    const storeRef = this.store;
    return (function* () {
      for (const [k, v] of storeRef.entries()) {
        yield [k, v.job];
      }
    })();
  }
}
