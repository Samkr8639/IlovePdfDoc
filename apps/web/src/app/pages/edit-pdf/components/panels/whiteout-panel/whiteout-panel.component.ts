import { Component, input, output } from '@angular/core';
import {
  ColorPalettePickerComponent,
  ColorPreset
} from '../../../shared/color-palette-picker/color-palette-picker.component';

@Component({
  selector: 'app-whiteout-panel',
  standalone: true,
  imports: [ColorPalettePickerComponent],
  template: `
    <div class="section-badge-title">WHITEOUT</div>
    <div class="property-panel-card">
      <label class="property-sublabel">Cover Color</label>
      <app-color-palette-picker
        [currentColor]="fillColor()"
        [presets]="colorPresets"
        (colorChange)="fillColorChange.emit($event)" />

      <p class="property-tip">Click on the PDF or use the button below to cover content with an opaque block.
        Text under the block is removed from the downloaded file. To permanently remove images and
        drawings too, use <strong>Redact</strong>.</p>

      @if (isElementSelected()) {
        <div class="selected-element-actions-divider">
          <div class="element-action-buttons">
            <button type="button" class="el-action-btn" (click)="duplicate.emit()" title="Duplicate Whiteout">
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
            <button type="button" class="el-action-btn danger" (click)="delete.emit()" title="Delete Whiteout">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </svg>
              <span>Delete</span>
            </button>
          </div>
        </div>
      } @else {
        <button type="button" class="btn-action-primary" (click)="placeBlock.emit()">
          <span>+ Place Whiteout Block</span>
        </button>
      }
    </div>
  `
})
export class WhiteoutPanelComponent {
  readonly fillColor = input<string>('var(--pt-surface-white)');
  readonly isElementSelected = input<boolean>(false);

  readonly fillColorChange = output<string>();
  readonly placeBlock = output<void>();
  readonly duplicate = output<void>();
  readonly bringForward = output<void>();
  readonly delete = output<void>();

  readonly colorPresets: ColorPreset[] = [
    { value: '#ffffff', cssClass: 'white', title: 'White' },
    { value: '#14213D', cssClass: 'navy', title: 'Navy' },
    { value: '#f5f3f1', cssClass: 'teal-tint', title: 'Warm Taupe' },
    { value: '#000000', cssClass: 'black', title: 'Black' }
  ];
}

