import { signal } from '@angular/core';

export type WorkspaceState = 'upload' | 'organize' | 'processing' | 'completed';

export interface WorkspaceLayoutPort {
  hideFooter(): void;
  showFooter(): void;
}

export interface WorkspaceRunContext {
  readonly runId: number;
  readonly signal: AbortSignal;
}

/**
 * Explicit workspace lifecycle state machine shared across PDF tool pages.
 *
 * Exposes writable `currentState`, `isProcessing`, and `isSidePanelOpen` signals
 * for template binding and test compatibility while centralizing guarded transitions,
 * AbortController run cancellation, stale-async generation checks, and ObjectURL cleanup.
 */
export class WorkspaceStateMachine {
  readonly currentState;
  readonly isProcessing = signal<boolean>(false);
  readonly isSidePanelOpen = signal<boolean>(false);

  private runCounter = 0;
  private generationCounter = 0;
  private activeAbortController: AbortController | null = null;
  private readonly trackedUrls = new Set<string>();

  constructor(
    private readonly layoutService?: WorkspaceLayoutPort | null,
    initialState: WorkspaceState = 'upload'
  ) {
    this.currentState = signal<WorkspaceState>(initialState);
  }

  get runId(): number {
    return this.runCounter;
  }

  get generation(): number {
    return this.generationCounter;
  }

  get signal(): AbortSignal | null {
    return this.activeAbortController?.signal ?? null;
  }

  bumpGeneration(): number {
    this.generationCounter++;
    return this.generationCounter;
  }

  isGeneration(gen: number): boolean {
    return gen === this.generationCounter;
  }

  enterOrganize(): void {
    this.abortActive();
    this.runCounter++;
    this.isProcessing.set(false);
    this.currentState.set('organize');
    this.layoutService?.hideFooter();
  }

  /**
   * Transitions from an idle/ready state into `processing`.
   * Returns `null` if a run is already active, preventing double submission.
   */
  beginRun(): WorkspaceRunContext | null {
    if (this.isProcessing() || this.currentState() === 'processing') {
      return null;
    }

    this.abortActive();
    this.runCounter++;
    const controller = new AbortController();
    this.activeAbortController = controller;

    this.isProcessing.set(true);
    this.isSidePanelOpen.set(false);
    this.currentState.set('processing');
    this.layoutService?.hideFooter();

    return {
      runId: this.runCounter,
      signal: controller.signal
    };
  }

  isCurrentRun(runId: number): boolean {
    if (runId !== this.runCounter) {
      return false;
    }
    return !(this.activeAbortController?.signal.aborted ?? false);
  }

  completeRun(runId: number): boolean {
    if (!this.isCurrentRun(runId) || this.currentState() !== 'processing') {
      return false;
    }
    this.activeAbortController = null;
    this.isProcessing.set(false);
    this.currentState.set('completed');
    this.layoutService?.showFooter();
    return true;
  }

  failRun(runId: number, fallbackState: 'upload' | 'organize' = 'organize'): boolean {
    if (!this.isCurrentRun(runId) || this.currentState() !== 'processing') {
      return false;
    }
    this.activeAbortController = null;
    this.isProcessing.set(false);
    this.currentState.set(fallbackState);
    if (fallbackState === 'organize') {
      this.layoutService?.hideFooter();
    } else {
      this.layoutService?.showFooter();
    }
    return true;
  }

  cancelRun(fallbackState: 'upload' | 'organize' = 'organize'): void {
    if (!this.isProcessing() && this.currentState() !== 'processing') {
      return;
    }
    this.abortActive();
    this.runCounter++;
    this.isProcessing.set(false);
    this.currentState.set(fallbackState);
    if (fallbackState === 'organize') {
      this.layoutService?.hideFooter();
    } else {
      this.layoutService?.showFooter();
    }
  }

  reset(onClear?: () => void): void {
    this.abortActive();
    this.runCounter++;
    this.generationCounter++;
    this.isProcessing.set(false);
    this.isSidePanelOpen.set(false);
    this.revokeUrls();
    if (onClear) {
      onClear();
    }
    this.currentState.set('upload');
    this.layoutService?.showFooter();
  }

  trackUrl(url: string | null | undefined): string | null {
    if (!url || !url.startsWith('blob:')) {
      return url ?? null;
    }
    this.trackedUrls.add(url);
    return url;
  }

  releaseUrl(url: string | null | undefined): void {
    if (!url) return;
    if (this.trackedUrls.has(url)) {
      this.trackedUrls.delete(url);
    }
    if (url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }

  revokeUrls(): void {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of this.trackedUrls) {
        URL.revokeObjectURL(url);
      }
    }
    this.trackedUrls.clear();
  }

  destroy(onClear?: () => void): void {
    this.abortActive();
    this.runCounter++;
    this.generationCounter++;
    this.isProcessing.set(false);
    this.isSidePanelOpen.set(false);
    this.revokeUrls();
    if (onClear) {
      onClear();
    }
    this.layoutService?.showFooter();
  }

  private abortActive(): void {
    if (this.activeAbortController) {
      if (!this.activeAbortController.signal.aborted) {
        this.activeAbortController.abort();
      }
      this.activeAbortController = null;
    }
  }
}
