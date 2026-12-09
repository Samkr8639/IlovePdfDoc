import { Component, input, output } from '@angular/core';
import {
  ColorPalettePickerComponent,
  ColorPreset
} from '../../../shared/color-palette-picker/color-palette-picker.component';

@Component({
  selector: 'app-draw-panel',
  standalone: true,
  imports: [ColorPalettePickerComponent],
  template: `
    <div class="section-badge-title">FREEHAND DRAW</div>
    <div class="property-panel-card">
      <label class="property-sublabel">Brush Size</label>
      <div class="thickness-btn-group">
        @for (size of strokeWidths; track size) {
          <button
            type="button"
            class="thickness-btn"
            [class.active]="strokeWidth() === size"
            (click)="strokeWidthChange.emit(size)">
            {{ size }}px
          </button>
        }
      </div>

      <label class="property-sublabel">Brush Color</label>
      <app-color-palette-picker
        [currentColor]="color()"
        [presets]="colorPresets"
        (colorChange)="colorChange.emit($event)" />

      <p class="property-tip">Click and drag directly on the canvas to draw freely.</p>

      @if (isElementSelected()) {
        <div class="selected-element-actions-divider">
          <div class="element-action-buttons">
            <button type="button" class="el-action-btn" (click)="duplicate.emit()" title="Duplicate Drawing">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>Duplicate</span>
            </button>
            <button type="button" class="el-action-btn" (click)="bringForward.emit()" title="Bring to Front">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="18 15 12 9 6 15" />
              </svg>
              <span>Forward</span>
            </button>
            <button type="button" class="el-action-btn danger" (click)="delete.emit()" title="Delete Drawing">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </svg>
              <span>Delete</span>
            </button>
          </div>
        </div>
      }
    </div>
  `
})
export class DrawPanelComponent {
  readonly strokeWidth = input.required<number>();
  readonly color = input.required<string>();
  readonly isElementSelected = input<boolean>(false);

  readonly strokeWidthChange = output<number>();
  readonly colorChange = output<string>();
  readonly duplicate = output<void>();
  readonly bringForward = output<void>();
  readonly delete = output<void>();

  readonly strokeWidths = [2, 4, 6, 8];

  readonly colorPresets: ColorPreset[] = [
    { value: 'var(--pt-teal-700)', cssClass: 'teal', title: 'Teal' },
    { value: 'var(--pt-navy)', cssClass: 'navy', title: 'Navy' },
    { value: 'var(--pt-coral)', cssClass: 'coral', title: 'Coral' },
    { value: 'var(--pt-navy-deep)', cssClass: 'black', title: 'Deep Navy' }
  ];
}

