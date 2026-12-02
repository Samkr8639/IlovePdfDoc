import { Component, input } from '@angular/core';

@Component({
  selector: 'app-pt-badge',
  standalone: true,
  template: `
    <span class="pt-badge" [class]="'badge-' + variant() + ' badge-' + size()">
      <ng-content></ng-content>
    </span>
  `,
  styles: [`
    .pt-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: var(--font-geist-mono, var(--pt-font-body));
      font-weight: 500;
      border-radius: 9999px;
      letter-spacing: 0.02em;
      line-height: 1;
      white-space: nowrap;
    }

    .badge-sm {
      font-size: 11px;
      padding: 4px 10px;
    }

    .badge-md {
      font-size: 12px;
      padding: 6px 14px;
    }

    .badge-teal {
      background: var(--color-warm-taupe, #f5f3f1);
      color: var(--color-ink, #000000);
      border: 1px solid var(--color-stone, #ebe8e4);
    }

    .badge-navy {
      background: var(--color-ink, #000000);
      color: var(--color-eggshell, #fdfcfc);
      border: 1px solid var(--color-ink, #000000);
    }

    .badge-amber {
      background: var(--color-warm-taupe, #f5f3f1);
      color: var(--color-graphite, #44403b);
      border: 1px solid var(--color-stone, #ebe8e4);
    }

    .badge-success {
      background: var(--color-warm-taupe, #f5f3f1);
      color: var(--color-ink, #000000);
      border: 1px solid var(--color-stone, #ebe8e4);
    }

    .badge-outline {
      background: var(--color-eggshell, #fdfcfc);
      color: var(--color-ink, #000000);
      border: 1px solid #e5e5e5;
    }
  `]
})
export class PtBadgeComponent {
  readonly variant = input<'teal' | 'navy' | 'amber' | 'success' | 'outline'>('teal');
  readonly size = input<'sm' | 'md'>('sm');
}
