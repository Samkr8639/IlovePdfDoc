import { Component, inject, OnInit, AfterViewInit, OnDestroy, signal, ElementRef, ViewChild, HostListener } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ToolRegistryService } from '../../core/services/tool-registry.service';
import { SeoService } from '../../core/services/seo.service';
import { AnimationService } from '../../core/services/animation.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { TranslationService } from '../../core/services/translation.service';
import { ToolDefinition, ToolCategory } from '@paperflow/contracts';
import { PtSectionHeaderComponent } from '../../shared/components/pt-section-header/pt-section-header.component';
import { PtAdSlotComponent } from '../../shared/components/pt-ad-slot/pt-ad-slot.component';
import { HeroParticlesComponent } from '../../shared/components/hero-particles/hero-particles.component';

type ExtendedFilterCategory = ToolCategory | 'all' | 'workflows' | 'intelligence';

@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, PtSectionHeaderComponent, HeroParticlesComponent, TranslatePipe],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css'
})
export class HomeComponent implements OnInit, AfterViewInit, OnDestroy {
  toolRegistry = inject(ToolRegistryService);
  private seo = inject(SeoService);
  private animationService = inject(AnimationService);
  private elementRef = inject(ElementRef);
  private translate = inject(TranslateService);
  private translationService = inject(TranslationService);
  private animCtx: any = null;
  private scrollCtx: any = null;

  readonly currentLang = this.translationService.currentLanguage;

  selectedTab = signal<ExtendedFilterCategory>('all');
  isWorkflowModalOpen = signal<boolean>(false);

  @ViewChild('filterScrollTrack') filterScrollTrack?: ElementRef<HTMLElement>;
  canScrollLeft = signal<boolean>(false);
  canScrollRight = signal<boolean>(false);

  @HostListener('window:resize')
  onResize(): void {
    this.checkFilterScroll();
  }

  ngOnInit(): void {
    this.seo.setSeoData({
      title: 'PDFTailor - Online PDF Converter & Document Tools Free',
      description: 'The easiest & fastest free online PDF tools. Merge, split, compress, convert, edit, and tailor PDFs with 100% in-browser privacy.',
      keywords: ['pdf tools', 'merge pdf', 'split pdf', 'compress pdf', 'pdf converter', 'free pdf tools', 'pdftailor'],
      canonical: 'https://pdftailor.in',
      faqs: []
    });
  }

  ngAfterViewInit(): void {
    const el = this.elementRef.nativeElement;
    this.animCtx = this.animationService.animateHero(el);
    setTimeout(() => {
      this.scrollCtx?.revert?.();
      this.scrollCtx = this.animationService.animateScrollSections(el);
      this.checkFilterScroll();
    }, 60);
  }

  ngOnDestroy(): void {
    if (this.animCtx && typeof this.animCtx.revert === 'function') {
      this.animCtx.revert();
    }
    if (this.scrollCtx && typeof this.scrollCtx.revert === 'function') {
      this.scrollCtx.revert();
    }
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

    if (tab === 'workflows') {
      // Dedicated workflows view
    } else {
      this.toolRegistry.setCategory(tab);
    }

    if (event?.currentTarget) {
      (event.currentTarget as HTMLElement).scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center'
      });
    }
    setTimeout(() => {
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
      behavior: 'smooth'
    });
    setTimeout(() => this.checkFilterScroll(), 350);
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
