import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  inject,
  NgZone,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  signal,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToolCategory, ToolDefinition } from '@paperflow/contracts';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { AnimationService } from '../../core/services/animation.service';
import { PageTransitionService } from '../../core/services/page-transition.service';
import { SeoService } from '../../core/services/seo.service';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { TranslationService } from '../../core/services/translation.service';
import { HERO_PARTICLE_ICONS, HeroParticleIconMeta } from '../../shared/components/hero-particles/hero-particle-icons';
import {
  HeroParticlesComponent,
  HeroSlideTransitionPayload,
} from '../../shared/components/hero-particles/hero-particles.component';
import { PtSectionHeaderComponent } from '../../shared/components/pt-section-header/pt-section-header.component';

type ExtendedFilterCategory = ToolCategory | 'all' | 'workflows' | 'intelligence';

interface SwapSplitHandle {
  chars: HTMLElement[];
  revert: () => void;
}

@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, PtSectionHeaderComponent, HeroParticlesComponent, TranslatePipe],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class HomeComponent implements OnInit, AfterViewInit, OnDestroy {
  toolRegistry = inject(ToolRegistryService);
  private seo = inject(SeoService);
  private animationService = inject(AnimationService);
  private pageTransition = inject(PageTransitionService, { optional: true });
  private elementRef = inject(ElementRef);
  private translate = inject(TranslateService);
  private translationService = inject(TranslationService);
  private ngZone = inject(NgZone);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private animCtx: gsap.Context | null = null;
  private scrollCtx: gsap.Context | null = null;
  private swapCtx: gsap.Context | null = null;
  private activeSplit: SwapSplitHandle | null = null;
  private splitPluginRegistered = false;
  private destroyed = false;
  private initTimer: ReturnType<typeof setTimeout> | null = null;
  private filterRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private filterScrollTimer: ReturnType<typeof setTimeout> | null = null;

  readonly currentLang = this.translationService.currentLanguage;
  readonly activeSlideMeta = signal<HeroParticleIconMeta>(HERO_PARTICLE_ICONS[0]);
  readonly swapText = signal<string>(HERO_PARTICLE_ICONS[0].headlineWord);

  selectedTab = signal<ExtendedFilterCategory>('all');
  isWorkflowModalOpen = signal<boolean>(false);

  @ViewChild('filterScrollTrack') filterScrollTrack?: ElementRef<HTMLElement>;
  @ViewChild('heroGrid') heroGridRef?: ElementRef<HTMLElement>;
  @ViewChild('swapRoot') swapRootRef?: ElementRef<HTMLElement>;
  @ViewChild('swapBg') swapBgRef?: ElementRef<HTMLElement>;
  @ViewChild('swapWord') swapWordRef?: ElementRef<HTMLElement>;
  @ViewChild('swapUnderline') swapUnderlineRef?: ElementRef<HTMLElement>;
  @ViewChild('swapMeasure') swapMeasureRef?: ElementRef<HTMLElement>;

  canScrollLeft = signal<boolean>(false);
  canScrollRight = signal<boolean>(false);

  /**
   * Synchronized callback invoked by `<app-hero-particles>` on the exact master GSAP timeline
   * driving orb colors, particle explosion, and headline word swap together.
   */
  readonly onParticleSlideSync = (payload: HeroSlideTransitionPayload): void => {
    this.syncHeadlineSwapOnTimeline(payload);
  };

  @HostListener('window:resize')
  onResize(): void {
    this.checkFilterScroll();
  }

  ngOnInit(): void {
    this.seo.setSeoData({
      title: 'PDFTailor - Online PDF Converter & Document Tools Free',
      description:
        'The easiest & fastest free online PDF tools. Merge, split, compress, convert, edit, and tailor PDFs with 100% in-browser privacy.',
      keywords: [
        'pdf tools',
        'merge pdf',
        'split pdf',
        'compress pdf',
        'pdf converter',
        'free pdf tools',
        'pdftailor',
      ],
      canonical: 'https://pdftailor.in',
      faqs: [],
    });
  }

  ngAfterViewInit(): void {
    const el = this.elementRef.nativeElement as HTMLElement;
    // Defer entrance reveals to the active route curtain when navigating back Home from a tool page.
    if (!this.pageTransition?.isCurtainActive()) {
      this.animCtx = this.animationService.animateHero(el);
    }
    this.initSwapScope();

    this.initTimer = setTimeout(() => {
      this.initTimer = null;
      if (this.destroyed) {
        return;
      }
      this.scrollCtx?.revert?.();
      this.scrollCtx = this.animationService.animateScrollSections(el);
      this.checkFilterScroll();
    }, 60);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.initTimer) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
    if (this.filterRefreshTimer) {
      clearTimeout(this.filterRefreshTimer);
      this.filterRefreshTimer = null;
    }
    if (this.filterScrollTimer) {
      clearTimeout(this.filterScrollTimer);
      this.filterScrollTimer = null;
    }
    this.activeSplit?.revert();
    this.activeSplit = null;
    this.swapCtx?.revert();
    this.swapCtx = null;

    if (this.animCtx && typeof this.animCtx.revert === 'function') {
      this.animCtx.revert();
    }
    if (this.scrollCtx && typeof this.scrollCtx.revert === 'function') {
      this.scrollCtx.revert();
    }
  }

  private ensureSplitPlugin(): void {
    if (this.isBrowser && !this.splitPluginRegistered) {
      gsap.registerPlugin(SplitText);
      this.splitPluginRegistered = true;
    }
  }

  private initSwapScope(): void {
    if (!this.isBrowser) {
      return;
    }
    this.ensureSplitPlugin();
    const gridEl = this.heroGridRef?.nativeElement;
    if (!gridEl) {
      return;
    }

    this.swapCtx?.revert();
    this.swapCtx = gsap.context(() => {
      gsap.set(gridEl, { '--accent': this.activeSlideMeta().accentHex });
    }, gridEl);
  }

  private splitSwapWord(wordEl: HTMLElement): SwapSplitHandle {
    const rawText = wordEl.textContent ?? '';
    this.ensureSplitPlugin();

    try {
      const split = SplitText.create(wordEl, {
        type: 'chars',
        charsClass: 'swap__char',
        aria: 'auto',
      });
      if (split.chars && split.chars.length > 0) {
        return {
          chars: split.chars as HTMLElement[],
          revert: () => split.revert(),
        };
      }
      split.revert();
    } catch {
      // Fallback gracefully when minimal DOM lacks full layout metrics (e.g. unit specs)
    }

    wordEl.textContent = '';
    const chars: HTMLElement[] = [];
    for (const ch of Array.from(rawText)) {
      const span = document.createElement('span');
      span.className = 'swap__char';
      span.textContent = ch === ' ' ? '\u00A0' : ch;
      wordEl.appendChild(span);
      chars.push(span);
    }

    return {
      chars,
      revert: () => {
        wordEl.textContent = rawText;
      },
    };
  }

  private measureWordWidth(nextWord: string): number {
    const measureEl = this.swapMeasureRef?.nativeElement;
    if (!measureEl) {
      return 0;
    }
    measureEl.textContent = nextWord;
    return measureEl.getBoundingClientRect().width;
  }

  private syncHeadlineSwapOnTimeline(payload: HeroSlideTransitionPayload): void {
    const { timeline, nextMeta } = payload;
    const nextWord = nextMeta.headlineWord;
    const gridEl = this.heroGridRef?.nativeElement;
    const swapRoot = this.swapRootRef?.nativeElement;
    const swapBg = this.swapBgRef?.nativeElement;
    const swapWord = this.swapWordRef?.nativeElement;
    const swapUnderline = this.swapUnderlineRef?.nativeElement;

    this.activeSlideMeta.set(nextMeta);
    this.swapText.set(nextWord);

    if (!this.isBrowser || !gridEl || !swapRoot || !swapWord || this.currentLang().code !== 'en') {
      return;
    }

    if (this.animationService.prefersReducedMotion) {
      this.swapCtx?.add(() => {
        gsap.set(gridEl, { '--accent': nextMeta.accentHex });
        timeline.to(swapWord, { opacity: 0, duration: 0.12, ease: 'power1.out' }, 0);
        timeline.call(() => {
          this.activeSplit?.revert();
          this.activeSplit = null;
          swapWord.textContent = nextWord;
        });
        timeline.to(swapWord, { opacity: 1, duration: 0.16, ease: 'power1.in', clearProps: 'opacity' });
      });
      return;
    }

    if (!this.swapCtx) {
      this.initSwapScope();
    }

    this.ngZone.runOutsideAngular(() => {
      this.swapCtx?.add(() => {
        // Tween shared --accent across left hero & headline in exact lockstep with liquid-glass orbs (0.8s, power2.inOut)
        timeline.to(
          gridEl,
          {
            '--accent': nextMeta.accentHex,
            duration: 0.8,
            ease: 'power2.inOut',
          },
          0
        );

        // Prepare outgoing chars via SplitText
        this.activeSplit?.revert();
        const outSplit = this.splitSwapWord(swapWord);
        this.activeSplit = outSplit;

        if (outSplit.chars.length > 0) {
          timeline.to(
            outSplit.chars,
            {
              yPercent: -60,
              opacity: 0,
              filter: 'blur(6px)',
              stagger: 0.02,
              duration: 0.35,
              ease: 'power2.in',
            },
            0
          );
        }

        if (swapBg) {
          timeline.to(
            swapBg,
            {
              scaleX: 0,
              transformOrigin: 'right center',
              duration: 0.35,
              ease: 'power2.in',
            },
            0
          );
        }

        if (swapUnderline) {
          timeline.to(
            swapUnderline,
            {
              scaleX: 0,
              opacity: 0,
              transformOrigin: 'right center',
              duration: 0.3,
              ease: 'power2.in',
            },
            0
          );
        }

        // Smoothly morph .swap width using measured target width so adjacent text glides without wrapping
        const currentWidth = swapRoot.getBoundingClientRect().width;
        const nextWidth = this.measureWordWidth(nextWord);
        if (currentWidth > 0 && nextWidth > 0) {
          timeline.fromTo(
            swapRoot,
            { width: currentWidth },
            {
              width: nextWidth,
              duration: 0.5,
              ease: 'power3.inOut',
              clearProps: 'width',
            },
            0.22
          );
        }

        // Midpoint swap: replace word, split incoming chars, and launch synchronized entrance
        const swapPoint = 0.35;
        timeline.call(
          () => {
            if (this.destroyed) {
              return;
            }
            this.swapCtx?.add(() => {
              this.activeSplit?.revert();
              swapWord.textContent = nextWord;
              const inSplit = this.splitSwapWord(swapWord);
              this.activeSplit = inSplit;

              if (inSplit.chars.length > 0) {
                gsap.fromTo(
                  inSplit.chars,
                  { yPercent: 60, opacity: 0, filter: 'blur(6px)' },
                  {
                    yPercent: 0,
                    opacity: 1,
                    filter: 'blur(0px)',
                    stagger: 0.025,
                    duration: 0.5,
                    ease: 'power3.out',
                    clearProps: 'transform,opacity,filter',
                  }
                );
              }

              if (swapBg) {
                gsap.fromTo(
                  swapBg,
                  { scaleX: 0, transformOrigin: 'left center' },
                  {
                    scaleX: 1,
                    delay: 0.1,
                    duration: 0.5,
                    ease: 'expo.out',
                    clearProps: 'transform',
                  }
                );
              }

              if (swapUnderline) {
                gsap.fromTo(
                  swapUnderline,
                  { scaleX: 0, opacity: 0, transformOrigin: 'left center' },
                  {
                    scaleX: 1,
                    opacity: 1,
                    delay: 0.12,
                    duration: 0.5,
                    ease: 'expo.out',
                    clearProps: 'transform,opacity',
                  }
                );
              }
            });
          },
          [],
          swapPoint
        );
      });
    });
  }

  isLive(toolId: string): boolean {
    return this.toolRegistry.isLive(toolId);
  }

  getToolName(tool: ToolDefinition): string {
    this.currentLang();
    const key = 'TOOLS.' + tool.id.toUpperCase().replace(/-/g, '_') + '_NAME';
    const translated = this.translate.instant(key);
    return translated && translated !== key ? translated : tool.name;
  }

  getToolDesc(tool: ToolDefinition): string {
    this.currentLang();
    const key = 'TOOLS.' + tool.id.toUpperCase().replace(/-/g, '_') + '_DESC';
    const translated = this.translate.instant(key);
    return translated && translated !== key ? translated : tool.shortDescription;
  }

  onSelectCategory(tab: ExtendedFilterCategory, event?: MouseEvent): void {
    this.selectedTab.set(tab);

    if (tab !== 'workflows') {
      this.toolRegistry.setCategory(tab);
    }

    if (event?.currentTarget) {
      (event.currentTarget as HTMLElement).scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
    if (this.filterRefreshTimer) {
      clearTimeout(this.filterRefreshTimer);
    }
    this.filterRefreshTimer = setTimeout(() => {
      this.filterRefreshTimer = null;
      if (this.destroyed) return;
      this.checkFilterScroll();
      this.animationService.refreshScrollTriggers();
    }, 300);
  }

  onFilterWheel(event: WheelEvent): void {
    const el = this.filterScrollTrack?.nativeElement || (event.currentTarget as HTMLElement);
    if (el && el.scrollWidth > el.clientWidth) {
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        el.scrollLeft += event.deltaY;
        event.preventDefault();
        this.checkFilterScroll();
      }
    }
  }

  checkFilterScroll(): void {
    const el = this.filterScrollTrack?.nativeElement;
    if (!el) return;
    const canLeft = el.scrollLeft > 6;
    const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 6;
    this.canScrollLeft.set(canLeft);
    this.canScrollRight.set(canRight);
  }

  scrollFilter(direction: 'left' | 'right'): void {
    const el = this.filterScrollTrack?.nativeElement;
    if (!el) return;
    const scrollAmount = Math.max(220, Math.floor(el.clientWidth * 0.65));
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    });
    if (this.filterScrollTimer) {
      clearTimeout(this.filterScrollTimer);
    }
    this.filterScrollTimer = setTimeout(() => {
      this.filterScrollTimer = null;
      if (!this.destroyed) {
        this.checkFilterScroll();
      }
    }, 350);
  }

  openWorkflowModal(): void {
    this.isWorkflowModalOpen.set(true);
  }

  closeWorkflowModal(): void {
    this.isWorkflowModalOpen.set(false);
  }

  displayedTools() {
    const tab = this.selectedTab();
    if (tab === 'workflows') {
      return [];
    }
    return this.toolRegistry.filteredTools();
  }

  onHeroMouseMove(event: MouseEvent): void {
    const heroEl = this.elementRef.nativeElement.querySelector('.hero-section') as HTMLElement | null;
    if (!heroEl) return;

    const rect = heroEl.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const normX = (event.clientX - centerX) / (rect.width / 2);
    const normY = (event.clientY - centerY) / (rect.height / 2);

    this.animationService.updateHeroMouseParallax(heroEl, normX, normY);
  }

  onHeroMouseLeave(): void {
    const heroEl = this.elementRef.nativeElement.querySelector('.hero-section') as HTMLElement | null;
    if (!heroEl) return;

    this.animationService.resetHeroMouseParallax(heroEl);
  }
}
