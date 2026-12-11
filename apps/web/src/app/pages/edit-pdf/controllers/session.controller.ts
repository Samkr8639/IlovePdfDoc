import { EditSession } from '../services/edit-session-store.service';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Autosaved sessions: offering, restoring and discarding them. */
export class SessionController {
  constructor(private readonly editor: EditPdfComponent) {}

  async checkForResumableSession(): Promise<void> {
    const s = await this.editor.sessionStore.latest();
    if (s && this.editor.viewMode() !== 'editor') {
      this.editor.resumeOffer.set({ fileName: s.fileName, savedAt: s.savedAt, edits: s.elements.length });
    }
  }

  async resumeSession(): Promise<void> {
    const s = await this.editor.sessionStore.latest();
    this.editor.resumeOffer.set(null);
    if (!s) return;
    await this.editor.files.loadPdfBytes(s.pdfBytes, s.fileName, s);
    this.applySession(s);
  }

  restoreEditsForCurrentFile(): void {
    void this.editor.sessionStore.latest().then(s => {
      this.editor.restoreOffer.set(null);
      // The session's own bytes include any structural page changes (inserted/moved pages).
      if (s && s.fileHash === this.editor.currentFileHash) {
        this.editor.removedImages = new Map((s.removedImages ?? []).map(r => [r.id, r]));
        void this.editor.pageOps.swapDocument(s.pdfBytes, s.pages, s.elements).then(() => {
          this.editor.history.clear();
          this.editor.lastAutosaveAt.set(s.savedAt);
        });
      }
    });
  }

  async discardSavedSession(): Promise<void> {
    this.editor.resumeOffer.set(null);
    this.editor.restoreOffer.set(null);
    await this.editor.sessionStore.clear();
  }

  applySession(s: EditSession): void {
    this.editor.pages.set(s.pages);
    this.editor.elements.set(s.elements);
    this.editor.history.clear();
    this.editor.selectedElementId.set(null);
    this.editor.lastAutosaveAt.set(s.savedAt);
    void this.editor.files.generateThumbnails();
    setTimeout(() => void this.editor.painting.renderAllPages(), 0);
  }

  /** "2 min ago" style label for saved sessions. */
  timeAgo(ts: number | null): string {
    if (!ts) return '';
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    return `${Math.round(h / 24)} d ago`;
  }
}
