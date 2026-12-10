import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-redact-panel',
  standalone: true,
  template: `
    <div class="section-badge-title">REDACT</div>
    <div class="property-panel-card">
      <p class="property-tip">
        Draw black boxes over sensitive content. When you download, everything under a box —
        text, images, drawings, links and form fields — is <strong>permanently deleted</strong> from the file,
        not just hidden.
      </p>
      <p class="property-tip">
        Tip: Whiteout removes only the text under it and keeps the background. Use Redact for
        personal or confidential information.
      </p>

      @if (isElementSelected()) {
        <div class="selected-element-actions-divider">
          <div class="element-action-buttons">
            <button type="button" class="el-action-btn" (click)="duplicate.emit()" title="Duplicate Redaction">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>Duplicate</span>
            </button>
            <button type="button" class="el-action-btn danger" (click)="delete.emit()" title="Remove Redaction">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </svg>
              <span>Remove</span>
            </button>
          </div>
        </div>
      } @else {
        <button type="button" class="btn-action-primary" (click)="placeBlock.emit()">
          <span>+ Place Redaction Box</span>
        </button>
      }
    </div>
  `
})
export class RedactPanelComponent {
  readonly isElementSelected = input<boolean>(false);

  readonly placeBlock = output<void>();
  readonly duplicate = output<void>();
  readonly delete = output<void>();
}
