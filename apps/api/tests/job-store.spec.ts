import { BoundedJobStore } from '../src/utils/job-store';
import { AppError } from '../src/middleware/errorHandler';

interface DummyJob {
  id: string;
  expiresAt: number;
}

describe('BoundedJobStore', () => {
  it('rejects oversized single jobs before evicting existing entries and throws via setOrThrow', () => {
    const evicted: string[] = [];
    const store = new BoundedJobStore<DummyJob>(
      10,
      1024,
      (job) => evicted.push(job.id),
      0
    );

    const smallJob: DummyJob = { id: 'small-1', expiresAt: Date.now() + 60_000 };
    expect(store.set(smallJob.id, smallJob, 256)).toBe(true);
    expect(store.size).toBe(1);

    const hugeJob: DummyJob = { id: 'huge-1', expiresAt: Date.now() + 60_000 };
    expect(store.set(hugeJob.id, hugeJob, 2048)).toBe(false);

    // Existing valid job was NOT evicted and oversized job was NOT stored
    expect(evicted).toEqual([]);
    expect(store.has('small-1')).toBe(true);
    expect(store.has('huge-1')).toBe(false);
    expect(store.currentBytes).toBe(256);

    expect(() => store.setOrThrow('huge-2', hugeJob, 2048)).toThrow(AppError);
    try {
      store.setOrThrow('huge-2', hugeJob, 2048);
    } catch (err: any) {
      expect(err.statusCode).toBe(413);
      expect(err.code).toBe('OUTPUT_TOO_LARGE');
    }

    store.stop();
  });
});
