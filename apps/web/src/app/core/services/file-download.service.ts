import { Injectable, inject } from '@angular/core';
import { DownloadSuccessService } from './download-success.service';

/** Minimal File System Access API typings (Chromium). */
interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
  excludeAcceptAllOption?: boolean;
}

interface FileSystemWritableFileStream extends WritableStream {
  write(data: BufferSource | Blob | string): Promise<void>;
  close(): Promise<void>;
}

interface FileSystemFileHandle {
  createWritable(): Promise<FileSystemWritableFileStream>;
}

declare global {
  interface Window {
    showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
  }
}

/**
 * Saves generated documents with a native "Save As" dialog when supported,
 * so the user can choose the destination folder. Falls back to a classic
 * browser download when the File System Access API is unavailable.
 */
@Injectable({ providedIn: 'root' })
export class FileDownloadService {
  private readonly success = inject(DownloadSuccessService);

  async saveFile(
    source: Blob | string,
    filename: string,
    mimeType?: string
  ): Promise<'saved' | 'cancelled' | 'fallback'> {
    const safeName = this.sanitizeFilename(filename) || 'download';
    const blob = await this.resolveBlob(source);
    const type = mimeType || blob.type || this.mimeFromFilename(safeName);

    if (this.canUseSavePicker()) {
      try {
        const handle = await window.showSaveFilePicker!({
          suggestedName: safeName,
          types: [
            {
              description: this.descriptionFromFilename(safeName),
              accept: {
                [type || 'application/octet-stream']: [this.extensionFromFilename(safeName)]
              }
            }
          ]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        this.success.celebrate(safeName, true);
        return 'saved';
      } catch (err: unknown) {
        if (this.isAbortError(err)) {
          return 'cancelled';
        }
        // Unsupported options / permission edge cases → legacy download
      }
    }

    this.legacyDownload(blob, safeName);
    this.success.celebrate(safeName, false);
    return 'fallback';
  }

  canUseSavePicker(): boolean {
    return typeof window !== 'undefined'
      && typeof window.showSaveFilePicker === 'function'
      && window.isSecureContext !== false;
  }

  private async resolveBlob(source: Blob | string): Promise<Blob> {
    if (typeof source !== 'string') {
      return source;
    }
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`Failed to read file for download (${response.status})`);
    }
    return response.blob();
  }

  private legacyDownload(blob: Blob, filename: string): void {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
  }

  private sanitizeFilename(name: string): string {
    return (name || '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private extensionFromFilename(filename: string): string {
    const match = /\.[^.]+$/.exec(filename);
    return (match?.[0] || '.bin').toLowerCase();
  }

  private mimeFromFilename(filename: string): string {
    const ext = this.extensionFromFilename(filename);
    switch (ext) {
      case '.pdf':
        return 'application/pdf';
      case '.zip':
        return 'application/zip';
      case '.docx':
        return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      case '.xlsx':
        return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      case '.pptx':
        return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      case '.jpg':
      case '.jpeg':
        return 'image/jpeg';
      case '.png':
        return 'image/png';
      case '.webp':
        return 'image/webp';
      default:
        return 'application/octet-stream';
    }
  }

  private descriptionFromFilename(filename: string): string {
    const ext = this.extensionFromFilename(filename);
    switch (ext) {
      case '.pdf':
        return 'PDF Document';
      case '.zip':
        return 'ZIP Archive';
      case '.docx':
        return 'Word Document';
      case '.xlsx':
        return 'Excel Workbook';
      case '.pptx':
        return 'PowerPoint Presentation';
      case '.jpg':
      case '.jpeg':
        return 'JPEG Image';
      case '.png':
        return 'PNG Image';
      default:
        return 'Document';
    }
  }

  private isAbortError(err: unknown): boolean {
    return !!err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'AbortError';
  }
}
