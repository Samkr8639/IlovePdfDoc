import { Component, input, signal } from '@angular/core';

export interface FaqItem {
  question: string;
  answer: string;
}

@Component({
  selector: 'app-pt-faq-accordion',
  standalone: true,
  template: `
    <div class="pt-faq-accordion" role="region" aria-label="Frequently Asked Questions">
      @for (item of items(); track item.question; let idx = $index) {
        <div class="faq-item" [class.is-expanded]="expandedIndex() === idx">
          <button
            type="button"
            class="faq-trigger"
            (click)="toggle(idx)"
            [attr.aria-expanded]="expandedIndex() === idx"
            [attr.aria-controls]="'faq-panel-' + idx"
            [id]="'faq-header-' + idx"
          >
            <span class="faq-question">{{ item.question }}</span>
            <span class="faq-icon-wrap" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="faq-chevron" [class.rotated]="expandedIndex() === idx">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </span>
          </button>
          @if (expandedIndex() === idx) {
            <div
              class="faq-panel"
              [id]="'faq-panel-' + idx"
              [attr.aria-labelledby]="'faq-header-' + idx"
              role="region"
            >
              <p class="faq-answer">{{ item.answer }}</p>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .pt-faq-accordion {
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-width: 860px;
      margin: 0 auto;
    }

    .faq-item {
      background: var(--color-eggshell, #fdfcfc);
      border: 1px solid var(--color-stone, #ebe8e4);
      border-radius: 20px;
      overflow: hidden;
      transition: background-color 0.2s ease, border-color 0.2s ease;
    }

    .faq-item.is-expanded {
      background: var(--color-warm-taupe, #f5f3f1);
      border-color: var(--color-stone, #ebe8e4);
      box-shadow: none;
    }

    .faq-trigger {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 20px 24px;
      background: transparent;
      border: none;
      text-align: left;
      cursor: pointer;
    }

    .faq-question {
      font-family: var(--font-inter, var(--pt-font-body));
      font-size: 16px;
      font-weight: 500;
      color: var(--color-ink, #000000);
      line-height: 1.45;
    }

    .faq-icon-wrap {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: 9999px;
      background: var(--color-stone, #ebe8e4);
      color: var(--color-ink, #000000);
      flex-shrink: 0;
    }

    .faq-chevron {
      transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .faq-chevron.rotated {
      transform: rotate(180deg);
    }

    .faq-panel {
      padding: 0 24px 22px;
      animation: faqSlideDown 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .faq-answer {
      font-family: var(--font-inter, var(--pt-font-body));
      font-size: 15px;
      line-height: 1.6;
      letter-spacing: 0.01em;
      color: var(--color-smoke, #777169);
      margin: 0;
    }

    @keyframes faqSlideDown {
      from {
        opacity: 0;
        transform: translateY(-4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  `]
})
export class PtFaqAccordionComponent {
  readonly items = input.required<FaqItem[]>();
  readonly expandedIndex = signal<number | null>(0);

  toggle(index: number): void {
    if (this.expandedIndex() === index) {
      this.expandedIndex.set(null);
    } else {
      this.expandedIndex.set(index);
    }
  }
}
