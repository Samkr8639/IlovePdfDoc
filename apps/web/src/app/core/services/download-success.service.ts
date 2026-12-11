import { Injectable, signal } from '@angular/core';

export interface DownloadCelebration {
  id: number;
  /** File type shown on the thrown file, e.g. PDF or ZIP. */
  badge: string;
  /** False when the browser only reports that a download started. */
  confirmed: boolean;
}

/** Tells the app-wide overlay that a file has just been downloaded. */
@Injectable({ providedIn: 'root' })
export class DownloadSuccessService {
  private count = 0;
  readonly current = signal<DownloadCelebration | null>(null);

  celebrate(filename: string, confirmed: boolean): void {
    const extension = filename.includes('.') ? filename.split('.').pop()! : 'file';
    this.current.set({ id: ++this.count, badge: extension.slice(0, 4).toUpperCase(), confirmed });
  }

  dismiss(id: number): void {
    if (this.current()?.id === id) this.current.set(null);
  }
}
