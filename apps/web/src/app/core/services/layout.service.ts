import { Injectable, inject, signal } from '@angular/core';
import { PageTransitionService } from './page-transition.service';

@Injectable({
  providedIn: 'root'
})
export class LayoutService {
  private readonly pageTransition = inject(PageTransitionService, { optional: true });

  /**
   * Global flag controlling visibility of the app footer, back-to-top button,
   * and docked navbar transition.
   * Defaults to true (visible on landing pages, home, upload heroes, policies).
   * Automatically set to false in active tool workspace/organize modes.
   */
  readonly isFooterVisible = signal<boolean>(true);

  /**
   * Mobile / tablet dropdown navigation menu state (<= 1024px).
   */
  readonly isMobileSidebarOpen = signal<boolean>(false);

  hideFooter(): void {
    const wasVisible = this.isFooterVisible();
    this.isFooterVisible.set(false);
    this.isMobileSidebarOpen.set(false);
    if (wasVisible) {
      this.pageTransition?.completeWorkspaceCurtain();
    }
  }

  showFooter(): void {
    if (this.pageTransition?.isWorkspaceCurtainPending()) {
      this.pageTransition.abortToolRouteCurtain();
    }
    this.isFooterVisible.set(true);
  }

  toggleMobileSidebar(): void {
    this.isMobileSidebarOpen.update((open) => !open);
  }

  openMobileSidebar(): void {
    this.isMobileSidebarOpen.set(true);
  }

  closeMobileSidebar(): void {
    this.isMobileSidebarOpen.set(false);
  }
}
