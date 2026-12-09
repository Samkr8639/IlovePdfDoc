import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-link-panel',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="section-badge-title">LINK PROPERTIES</div>
    <div class="property-panel-card">
      <label class="property-sublabel" for="edit-pdf-link-url">Destination Web URL</label>
      <input id="edit-pdf-link-url" name="linkUrl" type="url" class="custom-range-input" placeholder="https://example.com"
        [ngModel]="linkUrl()" (ngModelChange)="linkUrlChange.emit($event)" />
      @if (isElementSelected()) {
        <div class="selected-element-actions-divider">
          <div class="element-action-buttons">
            <button type="button" class="el-action-btn" (click)="openLink.emit()" title="Open Link in New Tab">
              <span>Open</span>
            </button>
            <button type="button" class="el-action-btn" (click)="duplicate.emit()" title="Duplicate Link">
              <span>Duplicate</span>
            </button>
            <button type="button" class="el-action-btn" (click)="bringForward.emit()" title="Bring to Front">
              <span>Forward</span>
            </button>
            <button type="button" class="el-action-btn danger" (click)="delete.emit()" title="Delete Link">
              <span>Delete</span>
            </button>
          </div>
        </div>
      } @else {
        <button type="button" class="btn-action-primary" (click)="placeLink.emit()">
          <span>+ Place Link Box on Page</span>
        </button>
      }
    </div>
  `
})
export class LinkPanelComponent {
  readonly linkUrl = input.required<string>();
  readonly isElementSelected = input<boolean>(false);
  readonly linkUrlChange = output<string>();
  readonly placeLink = output<void>();
  readonly openLink = output<void>();
  readonly duplicate = output<void>();
  readonly bringForward = output<void>();
  readonly delete = output<void>();
}

