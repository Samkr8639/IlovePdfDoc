import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-pt-tool-card',
  standalone: true,
  imports: [RouterLink],
  template: `
    <a [routerLink]="route()" class="pt-tool-card" [class.is-live]="isLive()">
      <div class="card-top-row">
        <div class="icon-tile" [class.tile-live]="isLive()">
          <ng-content select="[card-icon]"></ng-content>
        </div>
        @if (badge()) {
          <span class="tool-badge" [class.badge-live]="isLive()" [class.badge-soon]="!isLive()">
            {{ badge() }}
          </span>
        }
      </div>

      <h3 class="tool-title">{{ title() }}</h3>
      <p class="tool-desc">{{ description() }}</p>

      <div class="card-action-cue" aria-hidden="true">
        <span>{{ isLive() ? 'Open Tool' : 'Coming Soon' }}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="5" y1="12" x2="19" y2="12"></line>
          <polyline points="12 5 19 12 12 19"></polyline>
        </svg>
      </div>
    </a>
  `,
  styles: [`
    .pt-tool-card {
      display: flex;
      flex-direction: column;
      background: var(--color-warm-taupe, #f5f3f1);
      border: 1px solid transparent;
      border-radius: 20px;
      padding: 28px;
      text-decoration: none;
      box-shadow: none;
      transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
      position: relative;
      height: 100%;
    }

    .pt-tool-card:hover {
      border-color: var(--color-stone, #ebe8e4);
      transform: translateY(-2px);
      box-shadow: var(--shadow-subtle);
    }

    .card-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 18px;
    }

    .icon-tile {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      border-radius: 10px;
      background: var(--color-stone, #ebe8e4);
      color: var(--color-ink, #000000);
      transition: background-color 0.2s ease;
    }

    .pt-tool-card:hover .icon-tile {
      background: var(--color-eggshell, #fdfcfc);
    }

    .icon-tile.tile-live {
      background: var(--color-stone, #ebe8e4);
      color: var(--color-ink, #000000);
    }

    .tool-badge {
      font-family: var(--font-geist-mono, monospace);
      font-size: 11px;
      font-weight: 400;
      padding: 4px 10px;
      border-radius: 9999px;
      letter-spacing: 0.02em;
    }

    .badge-live {
      background: var(--color-eggshell, #fdfcfc);
      color: var(--color-ink, #000000);
      border: 1px solid #e5e5e5;
    }

    .badge-soon {
      background: var(--color-stone, #ebe8e4);
      color: var(--color-smoke, #777169);
      border: 1px solid transparent;
    }

    .tool-title {
      font-family: var(--font-inter, var(--pt-font-body));
      font-size: 17px;
      font-weight: 500;
      color: var(--color-ink, #000000);
      margin: 0 0 8px;
      line-height: 1.35;
      letter-spacing: -0.01em;
    }

    .tool-desc {
      font-family: var(--font-inter, var(--pt-font-body));
      font-size: 14px;
      line-height: 1.55;
      letter-spacing: 0.01em;
      color: var(--color-smoke, #777169);
      margin: 0 0 18px;
      flex: 1;
    }

    .card-action-cue {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13.5px;
      font-weight: 500;
      color: var(--color-ink, #000000);
      transition: gap 0.2s ease;
      margin-top: auto;
    }

    .pt-tool-card:hover .card-action-cue {
      gap: 9px;
    }

    .pt-tool-card:not(.is-live) .card-action-cue {
      color: var(--color-smoke, #777169);
    }
  `]
})
export class PtToolCardComponent {
  readonly title = input.required<string>();
  readonly description = input.required<string>();
  readonly route = input.required<string>();
  readonly badge = input<string>('');
  readonly isLive = input<boolean>(false);
}
