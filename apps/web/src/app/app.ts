import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Subscription } from 'rxjs';
import { HeaderComponent } from './shared/components/header/header.component';
import { FooterComponent } from './shared/components/footer/footer.component';
import { BackToTopComponent } from './shared/components/back-to-top/back-to-top.component';
import { UploadConsentDialogComponent } from './shared/components/upload-consent-dialog/upload-consent-dialog.component';
import { LayoutService } from './core/services/layout.service';
import { WebMcpService } from './core/services/webmcp.service';
import { SmoothScrollService } from './core/services/smooth-scroll.service';
import { AnimationService } from './core/services/animation.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    HeaderComponent,
    FooterComponent,
    BackToTopComponent,
    UploadConsentDialogComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class App implements OnInit, OnDestroy {
  readonly layoutService = inject(LayoutService);
  private readonly webMcpService = inject(WebMcpService);
  private readonly router = inject(Router);
  private readonly smoothScroll = inject(SmoothScrollService);
  private readonly animationService = inject(AnimationService);

  private navSub: Subscription | null = null;
  private routeScrollCtx: { revert?: () => void } | null = null;
  private globalScrollCtx: { revert?: () => void } | null = null;
  private scrollInitTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.navSub = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        const currentUrl = event.urlAfterRedirects || event.url;
        this.layoutService.closeMobileSidebar();

        if (typeof window !== 'undefined') {
          this.smoothScroll.scrollToTop(true);
          const main = document.getElementById('main-content');
          if (main) main.scrollTop = 0;

          if (this.scrollInitTimer) {
            clearTimeout(this.scrollInitTimer);
          }

          this.routeScrollCtx?.revert?.();
          this.routeScrollCtx = null;
          this.globalScrollCtx?.revert?.();
          this.globalScrollCtx = null;

          // Schedule ScrollTrigger reveal registration for newly mounted route pages (Home manages its own)
          this.scrollInitTimer = setTimeout(() => {
            if (main && currentUrl !== '/' && !currentUrl.startsWith('/#')) {
              this.routeScrollCtx = this.animationService.animateScrollSections(main);
            }
            this.globalScrollCtx = this.animationService.bindGlobalScrollEffects();
            this.smoothScroll.refresh();
          }, 110);
        }
      });
  }

  ngOnInit(): void {
    this.smoothScroll.init();
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        this.globalScrollCtx?.revert?.();
        this.globalScrollCtx = this.animationService.bindGlobalScrollEffects();
        this.smoothScroll.refresh();
      }, 140);
    }
  }

  ngOnDestroy(): void {
    this.navSub?.unsubscribe();
    this.navSub = null;
    if (this.scrollInitTimer) {
      clearTimeout(this.scrollInitTimer);
      this.scrollInitTimer = null;
    }
    this.routeScrollCtx?.revert?.();
    this.routeScrollCtx = null;
    this.globalScrollCtx?.revert?.();
    this.globalScrollCtx = null;
  }
}
