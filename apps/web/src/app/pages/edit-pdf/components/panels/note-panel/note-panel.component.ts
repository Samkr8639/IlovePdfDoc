import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-note-panel',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="section-badge-title">NOTE PROPERTIES</div>
    <div class="property-panel-card">
      @if (text() !== null) {
        <label class="property-sublabel" for="edit-pdf-note-text">Note Text</label>
        <textarea id="edit-pdf-note-text" name="noteText" rows="5" class="custom-range-input" placeholder="Type your comment"
          [ngModel]="text()" (ngModelChange)="textChange.emit($event)" (blur)="editEnd.emit()"></textarea>
        <div class="selected-element-actions-divider">
          <div class="element-action-buttons">
            <button type="button" class="el-action-btn" (click)="duplicate.emit()" title="Duplicate Note">
              <span>Duplicate</span>
            </button>
            <button type="button" class="el-action-btn" (click)="bringForward.emit()" title="Bring to Front">
              <span>Forward</span>
            </button>
            <button type="button" class="el-action-btn danger" (click)="delete.emit()" title="Delete Note">
              <span>Delete</span>
            </button>
          </div>
        </div>
      } @else {
        <button type="button" class="btn-action-primary" (click)="addNote.emit()">
          <span>+ Add Note to Page</span>
        </button>
      }
    </div>
  `
})
export class NotePanelComponent {
  /** Selected note's text; null when no note is selected. */
  readonly text = input.required<string | null>();
  readonly textChange = output<string>();
  readonly editEnd = output<void>();
  readonly addNote = output<void>();
  readonly duplicate = output<void>();
  readonly bringForward = output<void>();
  readonly delete = output<void>();
}
