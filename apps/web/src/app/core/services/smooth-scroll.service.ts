import { Injectable, NgZone, OnDestroy, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import Lenis, { ScrollToOptions } from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

@Injectable({
  providedIn: 'root'
})
export class SmoothScrollService implements OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly ngZone = inject(NgZone);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  private lenis: Lenis | null = null;
  private tickerFn: ((timeSec: number) => void) | null = null;
  private unsubscribeScroll: (() => void) | null = null;
  private initialized = false;

  get prefersReducedMotion(): boolean {
    if (!this.isBrowser || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  init(): void {
    if (!this.isBrowser || this.initialized) {
      return;
    }
    this.initialized = true;

    if (this.prefersReducedMotion || typeof requestAnimationFrame !== 'function') {
      return;
    }

    this.ngZone.runOutsideAngular(() => {
      try {
        gsap.registerPlugin(ScrollTrigger);
        this.lenis = new Lenis({
          lerp: 0.1,
          smoothWheel: true,
          wheelMultiplier: 1,
          touchMultiplier: 1.1,
          anchors: true,
          autoRaf: false,
          respectReducedMotion: true,
          prevent: (node: HTMLElement) => this.shouldPreventSmoothScroll(node)
        });

        this.unsubscribeScroll = this.lenis.on('scroll', () => {
          ScrollTrigger.update();
        });

        this.tickerFn = (timeSec: number) => {
          this.lenis?.raf(timeSec * 1000);
        };

        gsap.ticker.add(this.tickerFn);
        gsap.ticker.lagSmoothing(0);
      } catch {
        this.destroy();
      }
    });
  }

  private shouldPreventSmoothScroll(node: HTMLElement | null): boolean {
    if (!node || typeof node.closest !== 'function') {
      return false;
    }

    // Never hijack native inner scrolling in active PDF editor/organize workspaces
    if (document.querySelector('.app-layout.workspace-active, .tool-page.organize-mode')) {
      return true;
    }

    return Boolean(
      node.closest(
        [
          '[data-lenis-prevent]',
          '.mobile-nav-popover',
          '.canvas-viewport',
          '.canvas-viewport-wrapper',
          '.right-properties-sidebar',
          '.sidebar-scrollable-body',
          '.sidebar-action-panel',
          '.left-thumbnails-panel',
          '.thumbnails-scroll-list',
          '.search-dropdown-panel',
          '.dropdown-items-list',
          '.lang-dropup-menu',
          '.mega-menu-pane',
          '.wf-modal-dialog',
          '.modal-card'
        ].join(',')
      )
    );
  }

  scrollToTop(immediate = false): void {
    if (!this.isBrowser) {
      return;
    }

    if (this.lenis && !this.prefersReducedMotion) {
      this.lenis.scrollTo(0, {
        immediate,
        force: true
      });
      if (immediate) {
        ScrollTrigger.refresh();
      }
      return;
    }

    window.scrollTo({
      top: 0,
      left: 0,
      behavior: immediate || this.prefersReducedMotion ? 'instant' : 'smooth'
    });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }

  scrollTo(target: string | number | HTMLElement, options?: ScrollToOptions): void {
    if (!this.isBrowser) {
      return;
    }

    if (this.lenis && !this.prefersReducedMotion) {
      this.lenis.scrollTo(target, options);
      return;
    }

    if (typeof target === 'number') {
      window.scrollTo({ top: target, behavior: this.prefersReducedMotion ? 'auto' : 'smooth' });
    } else if (typeof target === 'string') {
      const el = document.querySelector(target);
      el?.scrollIntoView({ behavior: this.prefersReducedMotion ? 'auto' : 'smooth' });
    } else {
      target.scrollIntoView({ behavior: this.prefersReducedMotion ? 'auto' : 'smooth' });
    }
  }

  refresh(): void {
    if (!this.isBrowser || this.prefersReducedMotion) {
      return;
    }
    this.ngZone.runOutsideAngular(() => {
      this.lenis?.resize();
      if (this.lenis) {
        ScrollTrigger.refresh();
      }
    });
  }

  destroy(): void {
    if (this.tickerFn) {
      gsap.ticker.remove(this.tickerFn);
      this.tickerFn = null;
    }
    if (this.unsubscribeScroll) {
      this.unsubscribeScroll();
      this.unsubscribeScroll = null;
    }
    if (this.lenis) {
      this.lenis.destroy();
      this.lenis = null;
    }
    this.initialized = false;
  }

  ngOnDestroy(): void {
    this.destroy();
  }
}
