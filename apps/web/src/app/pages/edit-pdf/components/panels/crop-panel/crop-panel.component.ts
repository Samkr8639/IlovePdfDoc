import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { PageCrop } from '../../../models/document-model';

@Component({
  selector: 'app-crop-panel',
  standalone: true,
  template: `
    <div class="section-badge-title">CROP</div>
    <div class="property-panel-card">
      <p class="property-tip">
        Trim the page edges. The dimmed area is cut off in the download but stays inside the file,
        so use Redact to remove private content.
      </p>
      <div class="crop-fields">
        @for (side of sides; track side.key) {
        <label class="crop-field">
          <span class="property-tip">{{ side.label }} (mm)</span>
          <input type="number" min="0" step="1" [class.invalid]="!valid()" [value]="draft()[side.key]"
            (input)="set(side.key, $any($event.target).value)" />
        </label>
        }
      </div>
      @if (!valid()) {
      <p class="property-tip crop-error" role="alert">Enter margins that leave part of the page visible.</p>
      }
      <button type="button" class="btn-action-primary" [disabled]="!canApply()"
        (click)="apply.emit({ margins: draft(), allPages: false })">Crop this page</button>
      <div class="element-action-buttons">
        <button type="button" class="btn-outline-sm" [disabled]="!canApply()"
          (click)="apply.emit({ margins: draft(), allPages: true })">Crop all pages</button>
        <button type="button" class="btn-outline-sm" [disabled]="!hasCrop()" (click)="remove.emit()">Remove crop</button>
      </div>
    </div>
  `,
  styles: `
    .crop-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .crop-field { display: flex; flex-direction: column; gap: 4px; }
    .crop-field input { width: 100%; box-sizing: border-box; padding: 7px 10px; font-size: 14px;
      border: 1px solid var(--color-btn-border, #e5e5e5); border-radius: var(--radius-inputs, 4px);
      background: var(--color-eggshell, #fdfcfc); color: var(--color-ink, #000); }
    .crop-field input:focus-visible { outline: 2px solid var(--color-ink, #000); outline-offset: 2px; }
    .crop-field input.invalid { border-color: var(--pt-coral, #c53030); }
    .crop-error { color: var(--pt-coral, #c53030); }
    button:disabled { opacity: .45; cursor: default; }
  `
})
export class CropPanelComponent {
  /** The current page's margins as seen on screen, in millimetres. */
  readonly margins = input.required<PageCrop>();
  /** The current page's on-screen size in millimetres. */
  readonly pageSize = input.required<{ width: number; height: number }>();
  readonly hasCrop = input(false);

  readonly apply = output<{ margins: PageCrop; allPages: boolean }>();
  readonly remove = output<void>();

  readonly sides = [
    { key: 'top', label: 'Top' }, { key: 'right', label: 'Right' },
    { key: 'bottom', label: 'Bottom' }, { key: 'left', label: 'Left' }
  ] as const;

  readonly draft = linkedSignal(() => ({ ...this.margins() }));

  readonly valid = computed(() => {
    const m = this.draft();
    const size = this.pageSize();
    return [m.top, m.right, m.bottom, m.left].every(v => v >= 0) &&
      m.left + m.right < size.width - 12.7 && m.top + m.bottom < size.height - 12.7;
  });
  readonly canApply = computed(() => this.valid() && Object.values(this.draft()).some(v => v > 0));

  set(side: keyof PageCrop, value: string): void {
    this.draft.update(m => ({ ...m, [side]: Number(value) || 0 }));
  }
}
