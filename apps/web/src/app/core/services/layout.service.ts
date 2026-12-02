import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class LayoutService {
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
    this.isFooterVisible.set(false);
    this.isMobileSidebarOpen.set(false);
  }

  showFooter(): void {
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
