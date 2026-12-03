import { describe, it, expect } from 'vitest';
import {
  formatLimitSizeMb,
  getToolUploadLimits,
  validateUploadBatch
} from './upload-limits';

function makeSizedFile(name: string, size: number, type = 'application/pdf'): File {
  const f = new File(['%PDF-1.7'], name, { type, lastModified: 1000 });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('upload-limits utility', () => {
  it('resolves canonical limits for every live tool', () => {
    const liveIds = [
      'merge-pdf',
      'split-pdf',
      'compress-pdf',
      'pdf-to-word',
      'pdf-to-powerpoint',
      'pdf-to-excel',
      'word-to-pdf',
      'powerpoint-to-pdf',
      'excel-to-pdf',
      'edit-pdf',
      'pdf-to-jpg',
      'jpg-to-pdf',
      'sign-pdf',
      'watermark-pdf'
    ];

    for (const id of liveIds) {
      const limits = getToolUploadLimits(id);
      expect(limits.maxFiles).toBeGreaterThanOrEqual(1);
      expect(limits.maxFileSizeBytes).toBeGreaterThanOrEqual(50 * 1024 * 1024);
      expect(limits.maxTotalSizeBytes).toBeGreaterThanOrEqual(limits.maxFileSizeBytes);
      expect(limits.limitInfo.length).toBeGreaterThan(0);
    }

    expect(getToolUploadLimits('merge-pdf').maxFiles).toBe(30);
    expect(getToolUploadLimits('split-pdf').maxFiles).toBe(1);
    expect(getToolUploadLimits('compress-pdf').maxFileSizeBytes).toBe(100 * 1024 * 1024);
    expect(getToolUploadLimits('pdf-to-word').maxFiles).toBe(5);
    expect(getToolUploadLimits('pdf-to-jpg').maxFileSizeBytes).toBe(200 * 1024 * 1024);
    expect(getToolUploadLimits('jpg-to-pdf').maxFiles).toBe(300);
    expect(formatLimitSizeMb(50 * 1024 * 1024)).toBe('50 MB');
  });

  it('rejects batches exceeding maxFiles cleanly with existing count context', () => {
    const limits = getToolUploadLimits('pdf-to-word'); // max 5
    const f1 = makeSizedFile('a.pdf', 1024);
    const f2 = makeSizedFile('b.pdf', 1024);

    const res = validateUploadBatch([f1, f2], {
      limits,
      acceptedTypes: '.pdf,application/pdf',
      existingCount: 4,
      existingBytes: 4096
    });

    expect(res.valid).toBe(false);
    expect(res.reason).toBe('count');
    expect(res.error).toContain('Maximum 5 PDF files allowed');
    expect(res.error).toContain('currently have 4 and selected 2');
  });

  it('allows single-file replacement when replaceExisting is true', () => {
    const limits = getToolUploadLimits('split-pdf');
    const replacement = makeSizedFile('new.pdf', 2048);

    const res = validateUploadBatch([replacement], {
      limits,
      acceptedTypes: '.pdf,application/pdf',
      existingCount: 1,
      existingBytes: 4096,
      replaceExisting: true
    });

    expect(res.valid).toBe(true);
    expect(res.accepted).toEqual([replacement]);
  });

  it('rejects oversized individual files, 0-byte files, and over-total-size batches', () => {
    const limits = getToolUploadLimits('merge-pdf'); // 50 MB file, 300 MB total

    const huge = makeSizedFile('huge.pdf', 55 * 1024 * 1024);
    const sizeRes = validateUploadBatch([huge], { limits, acceptedTypes: '.pdf,application/pdf' });
    expect(sizeRes.valid).toBe(false);
    expect(sizeRes.reason).toBe('file-size');
    expect(sizeRes.error).toContain('exceeds the maximum file size of 50 MB');

    const empty = makeSizedFile('empty.pdf', 0);
    const emptyRes = validateUploadBatch([empty], { limits, acceptedTypes: '.pdf,application/pdf' });
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.reason).toBe('empty');

    const chunk = Array.from({ length: 7 }, (_, i) => makeSizedFile(`part-${i}.pdf`, 45 * 1024 * 1024));
    const totalRes = validateUploadBatch(chunk, { limits, acceptedTypes: '.pdf,application/pdf' });
    expect(totalRes.valid).toBe(false);
    expect(totalRes.reason).toBe('total-size');
    expect(totalRes.error).toContain('Total upload size');
    expect(totalRes.error).toContain('300 MB');
  });
});
