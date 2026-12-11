import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormFieldEditElement, FormFieldType } from '../../../models/document-model';

@Component({
  selector: 'app-form-field-panel',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="section-badge-title">FORM FIELD</div>
    <div class="property-panel-card">
      @if (field(); as f) {
        <label class="property-sublabel" for="edit-pdf-field-name">Field Name</label>
        <input id="edit-pdf-field-name" name="fieldName" type="text" class="custom-range-input"
          [ngModel]="f.name" (ngModelChange)="fieldChange.emit({ name: $event })" (blur)="editEnd.emit()" />
        @if (f.fieldType === 'text') {
          <label class="property-sublabel" for="edit-pdf-field-value">Default Text</label>
          <textarea id="edit-pdf-field-value" name="fieldValue" rows="2" class="custom-range-input"
            [ngModel]="f.value" (ngModelChange)="fieldChange.emit({ value: $event })" (blur)="editEnd.emit()"></textarea>
          <label class="property-tip">
            <input type="checkbox" name="fieldMultiline" [ngModel]="!!f.multiline"
              (ngModelChange)="fieldChange.emit({ multiline: $event }); editEnd.emit()" />
            Allow multiple lines
          </label>
        } @else if (f.fieldType === 'dropdown') {
          <label class="property-sublabel" for="edit-pdf-field-options">Options (one per line)</label>
          <textarea id="edit-pdf-field-options" name="fieldOptions" rows="4" class="custom-range-input"
            [ngModel]="f.options?.join('\\n')" (ngModelChange)="fieldChange.emit({ options: $event.split('\\n') })"
            (blur)="editEnd.emit()"></textarea>
          <p class="property-tip">Choose the default option on the page.</p>
        } @else {
          <p class="property-tip">Click the box on the page to tick it by default.</p>
        }
        <div class="selected-element-actions-divider">
          <div class="element-action-buttons">
            <button type="button" class="el-action-btn" (click)="duplicate.emit()" title="Duplicate Field">
              <span>Duplicate</span>
            </button>
            <button type="button" class="el-action-btn danger" (click)="delete.emit()" title="Delete Field">
              <span>Delete</span>
            </button>
          </div>
        </div>
      } @else {
        <label class="property-sublabel" for="edit-pdf-field-type">Field Type</label>
        <select id="edit-pdf-field-type" name="fieldType" class="custom-range-input" [ngModel]="newType()"
          (ngModelChange)="newTypeChange.emit($event)">
          <option value="text">Text field</option>
          <option value="checkbox">Checkbox</option>
          <option value="dropdown">Dropdown</option>
        </select>
        <button type="button" class="btn-action-primary" (click)="addField.emit()">
          <span>+ Add Field to Page</span>
        </button>
        <p class="property-tip">Fields already in the PDF can be filled in directly on the page.</p>
      }
    </div>
  `
})
export class FormFieldPanelComponent {
  /** The selected new field; null when none is selected. */
  readonly field = input.required<FormFieldEditElement | null>();
  readonly newType = input.required<FormFieldType>();
  readonly newTypeChange = output<FormFieldType>();
  readonly addField = output<void>();
  readonly fieldChange = output<Partial<FormFieldEditElement>>();
  readonly editEnd = output<void>();
  readonly duplicate = output<void>();
  readonly delete = output<void>();
}
