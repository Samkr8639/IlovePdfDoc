import { Component, input } from '@angular/core';

export interface StepItem {
  number: number | string;
  title: string;
  description: string;
}

@Component({
  selector: 'app-pt-step-list',
  standalone: true,
  template: `
    <div class="pt-step-list">
      @for (step of steps(); track step.number; let last = $last) {
        <div class="step-card">
          <div class="step-badge">{{ step.number }}</div>
          <div class="step-body">
            <h4 class="step-title">{{ step.title }}</h4>
            <p class="step-desc">{{ step.description }}</p>
          </div>
          @if (!last) {
            <div class="step-connector" aria-hidden="true"></div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .pt-step-list {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 24px;
      position: relative;
    }

    .step-card {
      position: relative;
      background: var(--color-warm-taupe, #f5f3f1);
      border: 1px solid transparent;
      border-radius: 20px;
      padding: 32px;
      box-shadow: none;
      transition: border-color 0.2s ease;
    }

    .step-card:hover {
      border-color: var(--color-stone, #ebe8e4);
    }

    .step-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 9999px;
      background: var(--color-ink, #000000);
      color: var(--color-eggshell, #fdfcfc);
      font-family: var(--font-geist-mono, monospace);
      font-weight: 400;
      font-size: 13px;
      margin-bottom: 18px;
    }

    .step-title {
      font-family: var(--font-inter, var(--pt-font-body));
      font-size: 18px;
      font-weight: 500;
      color: var(--color-ink, #000000);
      margin: 0 0 8px;
    }

    .step-desc {
      font-family: var(--font-inter, var(--pt-font-body));
      font-size: 15px;
      line-height: 1.55;
      letter-spacing: 0.01em;
      color: var(--color-smoke, #777169);
      margin: 0;
    }

    @media (max-width: 768px) {
      .pt-step-list {
        grid-template-columns: 1fr;
        gap: 16px;
      }
      .step-card {
        padding: 24px;
      }
    }
  `]
})
export class PtStepListComponent {
  readonly steps = input<StepItem[]>([
    {
      number: 1,
      title: 'Select PDF Documents',
      description: 'Upload your file directly from your computer, Google Drive, or Dropbox.'
    },
    {
      number: 2,
      title: 'Tailor Options',
      description: 'Configure pages, compression level, or conversion layout to fit your exact needs.'
    },
    {
      number: 3,
      title: 'Download & Save',
      description: 'Get your tailored PDF instantly with ephemeral zero-retention guarantee.'
    }
  ]);
}
