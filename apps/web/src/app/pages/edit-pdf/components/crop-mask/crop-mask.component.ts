import { Component, input } from '@angular/core';
import { PageCrop } from '../../models/document-model';

/** Dims the part of a page that cropping will cut off. */
@Component({
  selector: 'app-crop-mask',
  standalone: true,
  template: `
    <div class="crop-kept" [style.top.px]="insets().top" [style.right.px]="insets().right"
      [style.bottom.px]="insets().bottom" [style.left.px]="insets().left"></div>
  `,
  styles: `
    :host { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 28; }
    .crop-kept { position: absolute; border: 1px dashed var(--color-ink, #000);
      box-shadow: 0 0 0 9999px rgba(28, 25, 23, 0.45); }
  `
})
export class CropMaskComponent {
  /** Margins in CSS pixels, as seen on screen. */
  readonly insets = input.required<PageCrop>();
}
