import { Component, HostListener, inject, signal } from '@angular/core';
import { SmoothScrollService } from '../../../core/services/smooth-scroll.service';

@Component({
  selector: 'app-back-to-top',
  standalone: true,
  template: `
    @if (isVisible()) {
      <button
        type="button"
        class="global-back-to-top"
        (click)="scrollToTop()"
        aria-label="Scroll back to top of page"
        title="Back to top"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="18 15 12 9 6 15"></polyline>
        </svg>
      </button>
    }
  `,
  styles: [`
    .global-back-to-top {
      position: fixed;
      bottom: 28px;
      right: 28px;
      width: 44px;
      height: 44px;
      border-radius: 9999px;
      background-color: var(--color-eggshell, #fdfcfc);
      color: var(--color-ink, #000000);
      border: 1px solid var(--color-btn-border, #e5e5e5);
      box-shadow: var(--shadow-subtle, 0 0 1px rgba(0, 0, 0, 0.4), 0 2px 4px rgba(0, 0, 0, 0.04));
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 999;
      transition: all 0.18s ease;
      outline: none;
    }

    .global-back-to-top:hover {
      background-color: var(--color-ink, #000000);
      color: var(--color-eggshell, #fdfcfc);
      border-color: var(--color-ink, #000000);
      transform: translateY(-2px);
    }

    .global-back-to-top:active {
      transform: translateY(0);
    }

    .global-back-to-top:focus-visible {
      outline: 2px solid var(--color-ink, #000000);
      outline-offset: 2px;
    }

    @media (max-width: 640px) {
      .global-back-to-top {
        bottom: 20px;
        right: 20px;
        width: 42px;
        height: 42px;
      }
    }

    @media print {
      .global-back-to-top {
        display: none !important;
      }
    }
  `]
})
export class BackToTopComponent {
  private readonly smoothScroll = inject(SmoothScrollService);
  readonly isVisible = signal<boolean>(false);

  @HostListener('window:scroll', [])
  onWindowScroll(): void {
    const scrollY = window.scrollY || document.documentElement.scrollTop;
    this.isVisible.set(scrollY > 350);
  }

  scrollToTop(): void {
    this.smoothScroll.scrollToTop(false);
  }
}
