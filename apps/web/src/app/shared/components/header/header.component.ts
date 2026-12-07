import { isPlatformBrowser } from '@angular/common';
import { Component, ElementRef, HostListener, inject, NgZone, OnDestroy, OnInit, PLATFORM_ID, signal, computed } from '@angular/core';
import { NavigationStart, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { TranslatePipe } from '@ngx-translate/core';
import gsap from 'gsap';
import { ToolRegistryService } from '../../../core/services/tool-registry.service';
import { LayoutService } from '../../../core/services/layout.service';
import { AnimationService } from '../../../core/services/animation.service';
import { ToolDefinition } from '@paperflow/contracts';

const SEARCH_PLACEHOLDERS = [
  'Search tools...',
  'Merge PDF...',
  'PDF to Word...',
  'Edit or Sign...',
] as const;

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  templateUrl: './header.component.html',
  styleUrl: './header.component.css'
})
export class HeaderComponent implements OnInit, OnDestroy {
  private readonly elementRef = inject(ElementRef);
  private readonly router = inject(Router);
  private readonly ngZone = inject(NgZone);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly animationService = inject(AnimationService);
  readonly toolRegistry = inject(ToolRegistryService);
  readonly layoutService = inject(LayoutService);

  activeMenu = signal<'all' | null>(null);
  mobileConvertOpen = signal<boolean>(false);
  readonly mobileMenuOpen = computed(() => this.layoutService.isMobileSidebarOpen());
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private placeholderTimer: ReturnType<typeof setInterval> | null = null;
  private searchScrollTimer: ReturnType<typeof setTimeout> | null = null;
  private searchRafId: number | null = null;
  private popoverTl: gsap.core.Timeline | null = null;
  private navSub: Subscription | null = null;

  // In-place Header Search State
  isSearchOpen = signal<boolean>(false);
  searchQuery = signal<string>('');
  selectedIndex = signal<number>(0);
  placeholderIdx = signal<number>(0);

  readonly searchPlaceholder = computed(() => {
    if (this.isSearchOpen()) {
      return 'Filter tools or actions...';
    }
    return SEARCH_PLACEHOLDERS[this.placeholderIdx()];
  });

  readonly filteredTools = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const all = this.toolRegistry.allTools();
    if (!q) {
      // Show top 6 live tools cleanly so popover fits without an awkward scrollbar
      return all.filter((t) => this.toolRegistry.isLive(t.id)).slice(0, 6);
    }
    const matches = all.filter(tool =>
      tool.name.toLowerCase().includes(q) ||
      tool.shortDescription.toLowerCase().includes(q) ||
      tool.category.toLowerCase().includes(q)
    );
    return matches.sort((a, b) => Number(this.isLive(b.id)) - Number(this.isLive(a.id)));
  });

  ngOnInit(): void {
    this.navSub = this.router.events
      .pipe(filter((event): event is NavigationStart => event instanceof NavigationStart))
      .subscribe(() => {
        this.closeSearch();
        this.closeMenu();
        this.closeMobileMenu();
      });

    if (!this.isBrowser || this.animationService.prefersReducedMotion) {
      return;
    }
    this.ngZone.runOutsideAngular(() => {
      this.placeholderTimer = setInterval(() => {
        if (this.isSearchOpen() || this.searchQuery().length > 0) {
          return;
        }
        this.ngZone.run(() => {
          this.placeholderIdx.set((this.placeholderIdx() + 1) % SEARCH_PLACEHOLDERS.length);
        });
      }, 3200);
    });
  }

  ngOnDestroy(): void {
    this.navSub?.unsubscribe();
    this.navSub = null;
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    if (this.searchScrollTimer) {
      clearTimeout(this.searchScrollTimer);
      this.searchScrollTimer = null;
    }
    if (this.searchRafId !== null && this.isBrowser) {
      cancelAnimationFrame(this.searchRafId);
      this.searchRafId = null;
    }
    if (this.placeholderTimer) {
      clearInterval(this.placeholderTimer);
      this.placeholderTimer = null;
    }
    this.popoverTl?.kill();
    this.popoverTl = null;
  }

  onSearchFocus(): void {
    const wasOpen = this.isSearchOpen();
    this.closeMenu();
    this.closeMobileMenu();
    this.isSearchOpen.set(true);
    if (!wasOpen) {
      this.animateSearchPopover();
    }
  }

  onSearchBlur(): void {
    this.closeSearch();
  }

  focusSearchInput(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('.search-clear-btn')) {
      return;
    }
    const input = this.elementRef.nativeElement.querySelector('.header-search-input') as HTMLInputElement | null;
    input?.focus();
    this.openSearch();
  }

  onSearchInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.searchQuery.set(val);
    this.selectedIndex.set(0);
    if (!this.isSearchOpen()) {
      this.isSearchOpen.set(true);
      this.animateSearchPopover();
    }
  }

  clearSearch(event?: Event): void {
    event?.stopPropagation();
    this.searchQuery.set('');
    this.selectedIndex.set(0);
    const input = this.elementRef.nativeElement.querySelector('.header-search-input') as HTMLInputElement | null;
    input?.focus();
  }

  closeSearch(): void {
    if (this.searchScrollTimer) {
      clearTimeout(this.searchScrollTimer);
      this.searchScrollTimer = null;
    }
    if (this.searchRafId !== null && this.isBrowser) {
      cancelAnimationFrame(this.searchRafId);
      this.searchRafId = null;
    }
    this.popoverTl?.kill();
    this.popoverTl = null;
    this.isSearchOpen.set(false);
    this.selectedIndex.set(0);
  }

  openSearch(): void {
    const wasOpen = this.isSearchOpen();
    this.closeMenu();
    this.closeMobileMenu();
    this.isSearchOpen.set(true);
    if (!wasOpen) {
      this.animateSearchPopover();
    }
  }

  private animateSearchPopover(): void {
    if (!this.isBrowser || this.animationService.prefersReducedMotion) {
      return;
    }
    if (this.searchRafId !== null) {
      cancelAnimationFrame(this.searchRafId);
      this.searchRafId = null;
    }
    this.ngZone.runOutsideAngular(() => {
      this.searchRafId = requestAnimationFrame(() => {
        this.searchRafId = null;
        if (!this.isSearchOpen()) {
          return;
        }
        const panel = this.elementRef.nativeElement.querySelector('.search-dropdown-panel') as HTMLElement | null;
        if (!panel) {
          return;
        }
        const items = Array.from(panel.querySelectorAll<HTMLElement>('.dropdown-item'));
        this.popoverTl?.kill();
        const tl = gsap.timeline();
        tl.fromTo(
          panel,
          { opacity: 0, y: -6, scale: 0.985 },
          { opacity: 1, y: 0, scale: 1, duration: 0.2, ease: 'power3.out', clearProps: 'transform,opacity' }
        );
        if (items.length > 0) {
          tl.fromTo(
            items,
            { opacity: 0, y: 5 },
            { opacity: 1, y: 0, duration: 0.18, stagger: 0.02, ease: 'power2.out', clearProps: 'transform,opacity' },
            0.03
          );
        }
        this.popoverTl = tl;
      });
    });
  }

  onKeydown(event: KeyboardEvent): void {
    if (!this.isSearchOpen()) {
      if (event.key === 'ArrowDown' || event.key === 'Enter') {
        this.openSearch();
        return;
      }
    }

    const list = this.filteredTools();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (list.length > 0) {
        this.selectedIndex.set((this.selectedIndex() + 1) % list.length);
        this.scrollToSelectedItem();
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.length > 0) {
        this.selectedIndex.set((this.selectedIndex() - 1 + list.length) % list.length);
        this.scrollToSelectedItem();
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (list.length > 0 && list[this.selectedIndex()]) {
        this.selectTool(list[this.selectedIndex()]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeSearch();
      const input = this.elementRef.nativeElement.querySelector('.header-search-input') as HTMLInputElement | null;
      input?.blur();
    }
  }

  private scrollToSelectedItem(): void {
    if (this.searchScrollTimer) {
      clearTimeout(this.searchScrollTimer);
    }
    this.searchScrollTimer = setTimeout(() => {
      this.searchScrollTimer = null;
      const selectedEl = this.elementRef.nativeElement.querySelector('.dropdown-item.selected') as HTMLElement | null;
      selectedEl?.scrollIntoView({ block: 'nearest' });
    }, 0);
  }

  selectTool(tool: ToolDefinition): void {
    if (tool && tool.route) {
      if (!this.toolRegistry.isLive(tool.id)) {
        return;
      }
      this.closeSearch();
      this.closeMenu();
      this.closeMobileMenu();
      this.router.navigateByUrl(tool.route);
    }
  }

  isLive(toolId: string): boolean {
    return this.toolRegistry.isLive(toolId);
  }

  @HostListener('document:keydown', ['$event'])
  handleGlobalShortcuts(event: KeyboardEvent): void {
    if (
      (event.key === 'k' && (event.metaKey || event.ctrlKey)) ||
      (event.key === '/' && !['INPUT', 'TEXTAREA'].includes((event.target as HTMLElement).tagName))
    ) {
      event.preventDefault();
      this.openSearch();
      const input = this.elementRef.nativeElement.querySelector('.header-search-input') as HTMLInputElement | null;
      input?.focus();
      input?.select();
    } else if (event.key === 'Escape') {
      this.closeMenu();
      this.closeMobileMenu();
      this.closeSearch();
    }
  }

  openMenu(menu: 'all' = 'all'): void {
    this.cancelCloseMenu();
    this.closeSearch();
    this.closeMobileMenu();
    this.activeMenu.set(menu);
  }

  toggleMenu(menu: 'all' = 'all'): void {
    if (this.activeMenu() === menu) {
      this.closeMenu();
    } else {
      this.openMenu(menu);
    }
  }

  scheduleCloseMenu(): void {
    this.closeTimer = setTimeout(() => {
      this.activeMenu.set(null);
    }, 220);
  }

  cancelCloseMenu(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }

  closeMenu(): void {
    this.cancelCloseMenu();
    this.activeMenu.set(null);
  }

  toggleMobileMenu(): void {
    this.closeMenu();
    this.closeSearch();
    this.layoutService.toggleMobileSidebar();
  }

  toggleMobileConvert(): void {
    this.mobileConvertOpen.update((open) => !open);
  }

  closeMobileMenu(): void {
    this.layoutService.closeMobileSidebar();
    this.mobileConvertOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    const searchWrap = this.elementRef.nativeElement.querySelector('.header-search-wrap');
    if (searchWrap && !searchWrap.contains(target)) {
      this.closeSearch();
    }
    if (!this.elementRef.nativeElement.contains(target)) {
      this.closeMenu();
    }
  }
}
