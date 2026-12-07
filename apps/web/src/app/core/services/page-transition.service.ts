import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, NgZone, PLATFORM_ID, inject, signal } from '@angular/core';
import gsap from 'gsap';
import { AnimationService } from './animation.service';
import { ToolRegistryService } from './tool-registry.service';

export interface PageTransitionHosts {
  curtainCols: HTMLElement[];
  curtainCaption: HTMLElement | null;
  curtainRule: HTMLElement | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  organize: 'ORGANIZE PDF',
  convert: 'CONVERT PDF',
  optimize: 'OPTIMIZE PDF',
  edit: 'EDIT PDF',
  security: 'SECURITY & SIGN',
  intelligence: 'PDF INTELLIGENCE',
  workflows: 'WORKFLOW STUDIO'
};

/** Minimum full-screen editorial hold (ms) so the centered tool typography never flashes past. */
const MIN_CURTAIN_HOLD_MS = 320;
/** Safety fail-safe (ms) after filesSelected if validation opens a password modal or fails. */
const WORKSPACE_MOUNT_FAILSAFE_MS = 900;

/**
 * Coordinates the site-wide Awwwards-inspired 4-Column Warm Taupe Curtain Wipe for both:
 * 1. Route Entry: Clicking any tool -> Tool Upload Hero (`runToolRouteCurtain` / `completeToolRouteCurtain`).
 * 2. Workspace Entry: Scoring a file in Dropzone basketball net -> Opening the tool workspace
 *    (`runWorkspaceCurtainCover` / `completeWorkspaceCurtain`).
 */
@Injectable({
  providedIn: 'root'
})
export class PageTransitionService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private readonly doc = inject(DOCUMENT);
  private readonly ngZone = inject(NgZone);
  private readonly animationService = inject(AnimationService);
  private readonly toolRegistry = inject(ToolRegistryService);

  readonly isCurtainActive = signal<boolean>(false);
  readonly curtainEyebrow = signal<string>('PDF WORKSPACE');
  readonly curtainTitle = signal<string>('Opening Tool');

  private hosts: PageTransitionHosts | null = null;
  private hasCompletedInitialNavigation = false;
  private activeRoutePath = '/';
  private activeMode: 'route' | 'workspace' | null = null;

  private curtainEnterTl: gsap.core.Timeline | null = null;
  private curtainExitTl: gsap.core.Timeline | null = null;
  private curtainSafetyTimer: ReturnType<typeof setTimeout> | null = null;
  private curtainHoldTimer: ReturnType<typeof setTimeout> | null = null;
  private workspaceFailsafeTimer: ReturnType<typeof setTimeout> | null = null;
  private curtainResolveFn: (() => void) | null = null;
  private curtainLockedAt = 0;

  /** Registers persistent GPU-ready DOM handles from <app-page-transition>. */
  registerHosts(hosts: PageTransitionHosts): void {
    this.hosts = hosts;
    if (this.isBrowser && hosts.curtainCols.length > 0) {
      gsap.set(hosts.curtainCols, { y: 0, yPercent: 100 });
    }
  }

  /** Marks that first initial load completed so in-app navigations engage transitions. */
  markInitialNavigation(url: string): void {
    this.activeRoutePath = this.normalizePath(url);
    this.hasCompletedInitialNavigation = true;
  }

  /** True when the global overlay host is mounted and reduced-motion allows transitions. */
  canAnimateTransitions(): boolean {
    return (
      this.isBrowser &&
      !this.animationService.prefersReducedMotion &&
      this.hosts !== null &&
      this.hosts.curtainCols.length > 0
    );
  }

  /** True when navigating in-app from another route onto a tool upload route or Home ('/'). */
  shouldRunToolRouteCurtain(targetUrl: string): boolean {
    if (!this.hasCompletedInitialNavigation || !this.canAnimateTransitions()) {
      return false;
    }
    const targetPath = this.normalizePath(targetUrl);
    return targetPath !== '' && targetPath !== this.activeRoutePath;
  }

  /**
   * Transition 1 (Cover): Navigating between Home and tool pages cleanly under the 4-column curtain.
   */
  runToolRouteCurtain(targetUrl: string): Promise<void> {
    if (!this.shouldRunToolRouteCurtain(targetUrl)) {
      return Promise.resolve();
    }

    const cleanPath = this.normalizePath(targetUrl);
    const isHomeRoute = cleanPath === '/';
    const tool = isHomeRoute ? undefined : this.toolRegistry.getToolByRoute(cleanPath);
    const eyebrow = isHomeRoute
      ? 'PDFTAILOR STUDIO'
      : tool
        ? (CATEGORY_LABELS[tool.category] || 'PDF STUDIO')
        : 'PDF STUDIO';
    const title = isHomeRoute
      ? 'All PDF Tools'
      : tool?.name || this.formatRouteFallbackTitle(cleanPath);

    return this.playCurtainCover('route', eyebrow, title);
  }

  /**
   * Transition 1 (Reveal): Lifts the curtain once the newly navigated tool Hero or Home Hero mounts underneath.
   */
  completeToolRouteCurtain(mainContentEl: HTMLElement | null): void {
    if (!this.isCurtainActive() || this.activeMode !== 'route') {
      return;
    }

    this.scheduleCurtainReveal(
      mainContentEl,
      '.unified-hero-section .tool-h1, .unified-hero-section .hero-subtitle, .unified-hero-section .tool-lead, .unified-hero-section .hero-dropzone-wrap, .hero-section .hero-kicker-wrap, .hero-section .hero-headline, .hero-section .hero-cta-row, .hero-section .hero-subhead, .hero-section .hero-trust-row, .hero-section .hero-right-col',
      85
    );
  }

  /**
   * Transition 2 (Cover): Triggered right after Dropzone scores into the basketball hoop and shows
   * "Uploaded ✓". Covers the screen BEFORE filesSelected emits so the workspace never flashes.
   */
  async runWorkspaceCurtainCover(toolRoute: string, fileCount = 1): Promise<void> {
    if (!this.canAnimateTransitions()) {
      return;
    }

    const cleanPath = this.normalizePath(toolRoute);
    const tool = this.toolRegistry.getToolByRoute(cleanPath);
    const docTag = fileCount === 1 ? '1 DOCUMENT UPLOADED' : `${fileCount} DOCUMENTS UPLOADED`;
    const eyebrow = `${docTag} · OPENING WORKSPACE`;
    const title = tool?.name || this.formatRouteFallbackTitle(cleanPath);

    await this.playCurtainCover('workspace', eyebrow, title);

    // Failsafe: if tool validation throws an error or opens a password prompt instead of hideFooter(),
    // lift the curtain cleanly so the user immediately sees the dialog or error banner.
    this.clearWorkspaceFailsafeTimer();
    this.workspaceFailsafeTimer = setTimeout(() => {
      if (this.isCurtainActive() && this.activeMode === 'workspace') {
        this.completeWorkspaceCurtain();
      }
    }, WORKSPACE_MOUNT_FAILSAFE_MS);
  }

  /**
   * Transition 2 (Reveal): Invoked from LayoutService.hideFooter() as soon as the tool mounts
   * its active workspace canvas and sidebar underneath the locked 4-column curtain.
   */
  completeWorkspaceCurtain(): void {
    this.clearWorkspaceFailsafeTimer();
    if (!this.isCurtainActive() || this.activeMode !== 'workspace') {
      return;
    }

    const mainEl = this.isBrowser ? this.doc.getElementById('main-content') : null;
    this.scheduleCurtainReveal(
      mainEl,
      '.organize-workspace-screen .canvas-main-area, .organize-workspace-screen .right-sidebar, .editor-workspace .top-nav, .editor-workspace .canvas-viewport, .sign-editor-shell .top-toolbar-strip, .sign-editor-shell .editor-main-grid',
      95
    );
  }

  /** True when a workspace curtain cover is currently holding before reveal. */
  isWorkspaceCurtainPending(): boolean {
    return this.isCurtainActive() && this.activeMode === 'workspace';
  }

  /** Safely clears any open curtain on navigation start/cancel/error. */
  abortToolRouteCurtain(): void {
    this.resolvePendingCurtain();
    this.clearWorkspaceFailsafeTimer();
    this.clearHoldTimer();
    this.activeMode = null;

    if (!this.isCurtainActive()) {
      return;
    }

    const hosts = this.hosts;
    if (!hosts || hosts.curtainCols.length === 0) {
      this.isCurtainActive.set(false);
      return;
    }

    const finalizeAbort = () => {
      this.clearCurtainSafetyTimer();
      this.curtainExitTl = null;
      this.activeMode = null;
      gsap.set(hosts.curtainCols, { y: 0, yPercent: 100 });
      if (hosts.curtainCaption) {
        gsap.set(hosts.curtainCaption, { opacity: 0, y: 0 });
      }
      if (hosts.curtainRule) {
        gsap.set(hosts.curtainRule, { scaleX: 0 });
      }
      this.ngZone.run(() => this.isCurtainActive.set(false));
    };

    this.curtainSafetyTimer = setTimeout(finalizeAbort, 550);

    this.ngZone.runOutsideAngular(() => {
      this.curtainEnterTl?.kill();
      this.curtainEnterTl = null;
      this.curtainExitTl?.kill();

      this.curtainExitTl = gsap.timeline({
        onComplete: finalizeAbort
      });

      if (hosts.curtainCaption) {
        this.curtainExitTl.to(hosts.curtainCaption, { opacity: 0, duration: 0.18, ease: 'power2.in' }, 0);
      }

      this.curtainExitTl.to(
        hosts.curtainCols,
        {
          y: 0,
          yPercent: 100,
          duration: 0.36,
          stagger: { each: 0.04, from: 'end' },
          ease: 'power3.inOut',
          force3D: true
        },
        0.04
      );
    });
  }

  private playCurtainCover(mode: 'route' | 'workspace', eyebrow: string, title: string): Promise<void> {
    this.killCurtainTimersAndTimelines();
    this.resolvePendingCurtain();

    const hosts = this.hosts;
    if (!hosts || hosts.curtainCols.length === 0) {
      this.activeMode = null;
      return Promise.resolve();
    }

    this.activeMode = mode;
    this.curtainEyebrow.set(eyebrow);
    this.curtainTitle.set(title);
    this.curtainLockedAt = 0;
    this.isCurtainActive.set(true);

    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) {
          return;
        }
        settled = true;
        this.curtainLockedAt = performance.now();
        this.clearCurtainSafetyTimer();
        this.curtainResolveFn = null;
        resolve();
      };
      this.curtainResolveFn = done;

      // Safety unlock (~1.05s) guarantees route/upload flow never stalls in throttled tabs
      this.curtainSafetyTimer = setTimeout(done, 1050);

      this.ngZone.runOutsideAngular(() => {
        const tl = gsap.timeline({
          onComplete: done
        });

        tl.fromTo(
          hosts.curtainCols,
          { y: 0, yPercent: 100 },
          {
            y: 0,
            yPercent: 0,
            duration: 0.52,
            stagger: { each: 0.075, from: 'start' },
            ease: 'power4.inOut',
            force3D: true
          }
        );

        if (hosts.curtainCaption) {
          tl.fromTo(
            hosts.curtainCaption,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.34, ease: 'power3.out' },
            0.18
          );
        }

        if (hosts.curtainRule) {
          tl.fromTo(
            hosts.curtainRule,
            { scaleX: 0, transformOrigin: '0% 50%' },
            { scaleX: 1, duration: 0.4, ease: 'expo.out' },
            0.22
          );
        }

        this.curtainEnterTl = tl;
      });
    });
  }

  private scheduleCurtainReveal(
    mainContentEl: HTMLElement | null,
    targetSelector: string,
    minMountDelayMs: number
  ): void {
    const hosts = this.hosts;
    if (!hosts || hosts.curtainCols.length === 0) {
      this.activeMode = null;
      this.isCurtainActive.set(false);
      return;
    }

    this.clearHoldTimer();
    this.clearCurtainSafetyTimer();

    const elapsedSinceLock = this.curtainLockedAt > 0 ? performance.now() - this.curtainLockedAt : MIN_CURTAIN_HOLD_MS;
    const waitMs = Math.max(minMountDelayMs, MIN_CURTAIN_HOLD_MS - elapsedSinceLock);

    // Failsafe guarantee so curtain always clears even if timeline onComplete is skipped
    this.curtainSafetyTimer = setTimeout(() => {
      this.curtainExitTl?.kill();
      this.curtainExitTl = null;
      this.activeMode = null;
      gsap.set(hosts.curtainCols, { y: 0, yPercent: 100 });
      if (hosts.curtainCaption) {
        gsap.set(hosts.curtainCaption, { opacity: 0, y: 0 });
      }
      if (hosts.curtainRule) {
        gsap.set(hosts.curtainRule, { scaleX: 0 });
      }
      this.ngZone.run(() => this.isCurtainActive.set(false));
    }, waitMs + 1400);

    this.ngZone.runOutsideAngular(() => {
      this.curtainHoldTimer = setTimeout(() => {
        this.curtainHoldTimer = null;
        if (!this.isCurtainActive()) {
          return;
        }

        this.curtainEnterTl?.kill();
        this.curtainEnterTl = null;
        this.curtainExitTl?.kill();

        const revealTargets = mainContentEl
          ? Array.from(mainContentEl.querySelectorAll<HTMLElement>(targetSelector))
          : [];

        const tl = gsap.timeline({
          onComplete: () => {
            this.clearCurtainSafetyTimer();
            this.curtainExitTl = null;
            this.activeMode = null;
            gsap.set(hosts.curtainCols, { y: 0, yPercent: 100 });
            if (hosts.curtainCaption) {
              gsap.set(hosts.curtainCaption, { opacity: 0, y: 0 });
            }
            if (hosts.curtainRule) {
              gsap.set(hosts.curtainRule, { scaleX: 0 });
            }
            this.ngZone.run(() => this.isCurtainActive.set(false));
          }
        });

        if (hosts.curtainCaption) {
          tl.to(
            hosts.curtainCaption,
            { y: -16, opacity: 0, duration: 0.26, ease: 'power2.in' },
            0
          );
        }

        if (hosts.curtainRule) {
          tl.to(
            hosts.curtainRule,
            { scaleX: 0, transformOrigin: '100% 50%', duration: 0.26, ease: 'power2.in' },
            0
          );
        }

        tl.to(
          hosts.curtainCols,
          {
            y: 0,
            yPercent: -100,
            duration: 0.56,
            stagger: { each: 0.07, from: 'start' },
            ease: 'expo.inOut',
            force3D: true
          },
          0.08
        );

        if (revealTargets.length > 0 && !this.animationService.prefersReducedMotion) {
          tl.fromTo(
            revealTargets,
            { y: 20, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.52,
              stagger: 0.055,
              ease: 'power3.out',
              clearProps: 'transform,opacity'
            },
            0.28
          );
        }

        this.curtainExitTl = tl;
      }, waitMs);
    });
  }

  private killCurtainTimersAndTimelines(): void {
    this.curtainEnterTl?.kill();
    this.curtainEnterTl = null;
    this.curtainExitTl?.kill();
    this.curtainExitTl = null;
    this.clearCurtainSafetyTimer();
    this.clearHoldTimer();
    this.clearWorkspaceFailsafeTimer();
  }

  private clearCurtainSafetyTimer(): void {
    if (this.curtainSafetyTimer) {
      clearTimeout(this.curtainSafetyTimer);
      this.curtainSafetyTimer = null;
    }
  }

  private clearHoldTimer(): void {
    if (this.curtainHoldTimer) {
      clearTimeout(this.curtainHoldTimer);
      this.curtainHoldTimer = null;
    }
  }

  private clearWorkspaceFailsafeTimer(): void {
    if (this.workspaceFailsafeTimer) {
      clearTimeout(this.workspaceFailsafeTimer);
      this.workspaceFailsafeTimer = null;
    }
  }

  private resolvePendingCurtain(): void {
    if (this.curtainResolveFn) {
      const fn = this.curtainResolveFn;
      this.curtainResolveFn = null;
      fn();
    }
  }

  private normalizePath(url: string): string {
    const clean = (url || '/').split('?')[0].split('#')[0];
    return clean.startsWith('/') ? clean : `/${clean}`;
  }

  private formatRouteFallbackTitle(path: string): string {
    return path
      .replace(/^\//, '')
      .split('-')
      .map((part) => (part.toLowerCase() === 'pdf' || part.toLowerCase() === 'jpg'
        ? part.toUpperCase()
        : part.charAt(0).toUpperCase() + part.slice(1)))
      .join(' ');
  }
}
