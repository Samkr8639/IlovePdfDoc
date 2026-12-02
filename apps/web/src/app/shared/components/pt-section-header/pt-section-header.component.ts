import { Component, input } from '@angular/core';

@Component({
  selector: 'app-pt-section-header',
  standalone: true,
  template: `
    <div class="pt-section-header" [class.align-left]="align() === 'left'">
      @if (eyebrow()) {
        <span class="eyebrow-text">{{ eyebrow() }}</span>
      }
      <h2 class="section-headline">{{ headline() }}</h2>
      @if (subtext()) {
        <p class="section-subtext">{{ subtext() }}</p>
      }
    </div>
  `,
  styles: [`
    .pt-section-header {
      text-align: center;
      max-width: 760px;
      margin: 0 auto 44px;
    }

    .pt-section-header.align-left {
      text-align: left;
      margin-left: 0;
      margin-right: 0;
    }

    .eyebrow-text {
      display: inline-block;
      font-family: var(--font-geist-mono, monospace);
      font-size: 12px;
      font-weight: 400;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--color-smoke, #777169);
      margin-bottom: 12px;
    }

    .section-headline {
      font-family: var(--font-waldenburg, var(--pt-font-heading));
      font-size: clamp(32px, 4vw, 44px);
      font-weight: 300;
      line-height: 1.13;
      letter-spacing: -0.02em;
      font-feature-settings: "ss01" on;
      color: var(--color-ink, #000000);
      margin: 0 0 14px;
    }

    .section-subtext {
      font-family: var(--font-inter, var(--pt-font-body));
      font-size: 16px;
      line-height: 1.6;
      letter-spacing: 0.01em;
      color: var(--color-smoke, #777169);
      margin: 0;
    }

    @media (max-width: 640px) {
      .pt-section-header {
        margin-bottom: 28px;
      }
      .section-subtext {
        font-size: 15px;
      }
    }
  `]
})
export class PtSectionHeaderComponent {
  readonly eyebrow = input<string>('');
  readonly headline = input.required<string>();
  readonly subtext = input<string>('');
  readonly align = input<'center' | 'left'>('center');
}
