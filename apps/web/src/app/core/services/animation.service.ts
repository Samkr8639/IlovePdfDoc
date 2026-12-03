import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

@Injectable({
  providedIn: 'root'
})
export class AnimationService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private pluginRegistered = false;

  private ensurePlugin(): void {
    if (this.isBrowser && !this.pluginRegistered) {
      gsap.registerPlugin(ScrollTrigger);
      this.pluginRegistered = true;
    }
  }

  /**
   * Returns true if user has enabled reduced motion preferences.
   */
  get prefersReducedMotion(): boolean {
    if (!this.isBrowser || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Crisp Studio Hero entrance animation with GSAP Timeline and Stagger.
   * Uses fast zero-delay opacity transitions on above-the-fold controls so LCP/tabs render immediately.
   */
  animateHero(container: HTMLElement): gsap.Context | null {
    if (!this.isBrowser || this.prefersReducedMotion || !container) {
      return null;
    }

    this.ensurePlugin();

    const ctx = gsap.context(() => {
      const animateIfPresent = (selector: string, vars: gsap.TweenVars) => {
        if (container.querySelector(selector)) {
          gsap.from(selector, vars);
        }
      };

      animateIfPresent('.hero-kicker-badge', {
        opacity: 0,
        duration: 0.36,
        ease: 'power2.out',
        clearProps: 'opacity,transform'
      });

      animateIfPresent('.hero-headline', {
        opacity: 0,
        duration: 0.42,
        delay: 0.04,
        ease: 'power2.out',
        clearProps: 'opacity,transform'
      });

      animateIfPresent('.hero-cta-row', {
        opacity: 0,
        duration: 0.4,
        delay: 0.08,
        ease: 'power2.out',
        clearProps: 'opacity,transform'
      });

      animateIfPresent('.hero-subhead', {
        opacity: 0,
        duration: 0.4,
        delay: 0.1,
        ease: 'power2.out',
        clearProps: 'opacity,transform'
      });

      animateIfPresent('.trust-chip', {
        opacity: 0,
        duration: 0.35,
        stagger: 0.025,
        delay: 0.12,
        ease: 'power2.out',
        clearProps: 'opacity,transform'
      });

      animateIfPresent('.cat-pill', {
        opacity: 0,
        duration: 0.35,
        stagger: 0.02,
        delay: 0.06,
        ease: 'power2.out',
        clearProps: 'opacity,transform'
      });

      animateIfPresent('.hero-float-card', {
        opacity: 0,
        duration: 0.5,
        delay: 0.12,
        ease: 'power2.out',
        clearProps: 'opacity'
      });
    }, container);

    return ctx;
  }

  /**
   * Binds global ScrollTrigger effects shared across landing & tool pages:
   * - Navbar reading progress hairline (scrubbed 0 -> 1)
   * - Obsidian footer monumental wordmark glide reveal
   */
  bindGlobalScrollEffects(): gsap.Context | null {
    if (!this.isBrowser || this.prefersReducedMotion || typeof document === 'undefined') {
      return null;
    }

    this.ensurePlugin();

    const ctx = gsap.context(() => {
      const progressBar = document.querySelector('.nav-scroll-progress') as HTMLElement | null;
      if (progressBar) {
        gsap.fromTo(
          progressBar,
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: document.documentElement,
              start: 'top top',
              end: () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight),
              scrub: 0.15
            }
          }
        );
      }

      const footerWordmark = document.querySelector('footer.footer-statement .footer-giant-mark') as HTMLElement | null;
      if (footerWordmark) {
        gsap.fromTo(
          footerWordmark,
          { y: 42, opacity: 0.18 },
          {
            y: 0,
            opacity: 1,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: footerWordmark,
              start: 'top 96%',
              end: 'bottom bottom',
              scrub: 0.55
            }
          }
        );
      }
    });

    return ctx;
  }

  /**
   * Registers GSAP ScrollTrigger staggered entrance reveals, section header unmasks,
   * and continuous scrubbed parallax depth across visual showcase elements.
   * Respects prefers-reduced-motion and cleans up via the returned gsap.Context.
   */
  animateScrollSections(
    container: HTMLElement,
    selectors: readonly string[] = [
      '.pt-home-card',
      '.workflow-feature-card',
      '.preset-wf-card',
      '.ecosystem-card',
      '.premium-banner-card',
      '.media-suite-card',
      '.cert-badge',
      '.feature-item-card',
      '.feature-card',
      '.step-guide-card',
      '.step-item-card',
      '.step-card',
      '.faq-card-item',
      '.faq-card',
      '.explore-card',
      '.editorial-card',
      '.editorial-cta-box'
    ]
  ): gsap.Context | null {
    if (!this.isBrowser || this.prefersReducedMotion || !container) {
      return null;
    }

    this.ensurePlugin();

    const viewportCutoff = (window.innerHeight || 900) * 0.9;

    const ctx = gsap.context(() => {
      // 1. Section Header & Heading Unmask Reveals
      const headerTargets = (
        Array.from(
          container.querySelectorAll('app-pt-section-header, .section-header, .editorial-h2, .faq-section h2, .steps-section h2, .features-section h2')
        ) as HTMLElement[]
      ).filter((el) => el.getBoundingClientRect().top > viewportCutoff);

      if (headerTargets.length > 0) {
        gsap.set(headerTargets, { opacity: 0, y: 28 });
        ScrollTrigger.batch(headerTargets, {
          start: 'top 86%',
          once: true,
          onEnter: (batch) => {
            gsap.to(batch, {
              opacity: 1,
              y: 0,
              duration: 0.6,
              stagger: 0.05,
              ease: 'power3.out',
              overwrite: 'auto',
              clearProps: 'opacity,transform'
            });
          }
        });
      }

      // 2. Staggered Wave Card Reveals
      for (const selector of selectors) {
        const allTargets = Array.from(container.querySelectorAll(selector)) as HTMLElement[];
        if (allTargets.length === 0) {
          continue;
        }

        const targets = allTargets.filter((el) => el.getBoundingClientRect().top > viewportCutoff);
        if (targets.length === 0) {
          continue;
        }

        gsap.set(targets, { opacity: 0, y: 38, scale: 0.972 });

        ScrollTrigger.batch(targets, {
          start: 'top 84%',
          once: true,
          onEnter: (batch) => {
            gsap.to(batch, {
              opacity: 1,
              y: 0,
              scale: 1,
              duration: 0.65,
              stagger: 0.065,
              ease: 'power3.out',
              overwrite: 'auto',
              clearProps: 'opacity,transform'
            });
          }
        });
      }

      // 3. Tactile Scrubbed Depth Parallax on Showcase Visuals
      const parallaxTargets = Array.from(
        container.querySelectorAll('.window-mockup, .phone-mockup, .business-mockup, .signed-doc-mockup, .crop-frame-mockup')
      ) as HTMLElement[];

      for (const el of parallaxTargets) {
        gsap.fromTo(
          el,
          { y: 18 },
          {
            y: -18,
            ease: 'none',
            scrollTrigger: {
              trigger: el,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.6
            }
          }
        );
      }

      ScrollTrigger.refresh();
    }, container);

    return ctx;
  }

  /**
   * Refreshes ScrollTrigger layout calculations after dynamic tab/view changes.
   */
  refreshScrollTriggers(): void {
    if (!this.isBrowser) {
      return;
    }
    this.ensurePlugin();
    ScrollTrigger.refresh();
  }

  /**
   * Interactive mouse-parallax on floating hero elements.
   */
  updateHeroMouseParallax(
    container: HTMLElement,
    normX: number,
    normY: number
  ): void {
    if (!this.isBrowser || this.prefersReducedMotion || !container) {
      return;
    }

    const cardLeft = container.querySelector('.card-left') as HTMLElement | null;
    const cardRight = container.querySelector('.card-right') as HTMLElement | null;
    const glow1 = container.querySelector('.glow-1') as HTMLElement | null;

    if (cardLeft) {
      gsap.to(cardLeft, {
        x: -normX * 16,
        y: -normY * 16,
        rotationY: normX * 6,
        duration: 0.8,
        ease: 'power1.out',
        overwrite: 'auto'
      });
    }

    if (cardRight) {
      gsap.to(cardRight, {
        x: normX * 20,
        y: normY * 20,
        rotationY: -normX * 6,
        duration: 0.8,
        ease: 'power1.out',
        overwrite: 'auto'
      });
    }

    if (glow1) {
      gsap.to(glow1, {
        x: normX * 25,
        y: normY * 25,
        duration: 1.2,
        ease: 'power1.out',
        overwrite: 'auto'
      });
    }
  }

  /**
   * Reset floating cards to rest position on mouse leave.
   */
  resetHeroMouseParallax(container: HTMLElement): void {
    if (!this.isBrowser || !container) {
      return;
    }

    const targets = container.querySelectorAll('.card-left, .card-right, .glow-1');
    if (targets.length > 0) {
      gsap.to(targets, {
        x: 0,
        y: 0,
        rotationY: 0,
        duration: 1,
        ease: 'power2.out',
        overwrite: 'auto'
      });
    }
  }

  /**
   * Grid tool cards staggered entrance animation.
   */
  animateToolCards(container: HTMLElement, selector = '.tool-card-item'): gsap.Context | null {
    if (!this.isBrowser || this.prefersReducedMotion || !container) {
      return null;
    }
    if (!container.querySelector(selector)) {
      return null;
    }

    this.ensurePlugin();

    const ctx = gsap.context(() => {
      gsap.from(selector, {
        opacity: 0,
        y: 14,
        duration: 0.45,
        stagger: 0.04,
        ease: 'power2.out',
        clearProps: 'opacity,transform'
      });
    }, container);

    return ctx;
  }

  /**
   * Animates a kinetic headline phrase transition using one of four distinct GSAP motion styles.
   */
  animateKineticHeadline(
    textContainer: HTMLElement,
    underlineEl: HTMLElement | null,
    style: 'slot-rise' | 'char-wave' | 'clip-wipe' | 'tilt-focus'
  ): gsap.core.Timeline | null {
    if (!this.isBrowser || this.prefersReducedMotion || !textContainer) {
      return null;
    }

    const tl = gsap.timeline();
    const chars = Array.from(textContainer.querySelectorAll<HTMLElement>('.kinetic-char'));

    if (style === 'char-wave' && chars.length > 0) {
      tl.fromTo(
        chars,
        { y: -16, opacity: 0, scale: 0.88 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          duration: 0.46,
          stagger: 0.024,
          ease: 'back.out(1.6)',
          clearProps: 'transform,opacity',
        }
      );
    } else if (style === 'clip-wipe') {
      tl.fromTo(
        textContainer,
        { clipPath: 'inset(0 100% 0 0)', opacity: 0.35, letterSpacing: '0.03em' },
        {
          clipPath: 'inset(0 0% 0 0)',
          opacity: 1,
          letterSpacing: '-0.02em',
          duration: 0.62,
          ease: 'expo.out',
          clearProps: 'clipPath,opacity,letterSpacing',
        }
      );
    } else if (style === 'tilt-focus') {
      tl.fromTo(
        textContainer,
        { rotationX: 65, y: 10, opacity: 0, filter: 'blur(4px)' },
        {
          rotationX: 0,
          y: 0,
          opacity: 1,
          filter: 'blur(0px)',
          transformOrigin: '50% 78%',
          duration: 0.6,
          ease: 'power4.out',
          clearProps: 'transform,opacity,filter',
        }
      );
    } else {
      tl.fromTo(
        textContainer,
        { y: 20, opacity: 0, skewY: 2.5 },
        {
          y: 0,
          opacity: 1,
          skewY: 0,
          duration: 0.56,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        }
      );
    }

    if (underlineEl) {
      tl.fromTo(
        underlineEl,
        { scaleX: 0, transformOrigin: '0% 50%' },
        {
          scaleX: 1,
          duration: 0.52,
          ease: 'expo.out',
          clearProps: 'transform',
        },
        0.06
      );
    }

    return tl;
  }

  /**
   * Subtle fade in for sections when brought into viewport or initialized.
   */
  fadeSlideIn(element: HTMLElement, y = 16, duration = 0.5, delay = 0): gsap.core.Tween | null {
    if (!this.isBrowser || this.prefersReducedMotion || !element) {
      return null;
    }

    return gsap.from(element, {
      opacity: 0,
      y,
      duration,
      delay,
      ease: 'power2.out',
      clearProps: 'opacity,transform'
    });
  }
}
