import { EditElement } from '../models/document-model';
import type { FormFieldEditElement } from '../models/document-model';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Form fields and sticky notes. */
export class FormController {
  constructor(private readonly editor: EditPdfComponent) {}

  fieldFontSize(field: FormFieldEditElement): number {
    return (field.multiline ? 11 : Math.min(field.heightPt * 0.6, 14)) * this.editor.zoom();
  }

  addFormField(xPt?: number, yPt?: number, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex ?? this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;
    const names = new Set(this.editor.elements().flatMap(e => (e.type === 'form-field' ? [e.name] : [])));
    let n = 1;
    while (names.has(`${this.editor.newFieldType()}_${n}`)) n++;
    const field = this.editor.elementOps.createFormFieldElement(page, {
      xPt: xPt ?? 100,
      yPt: yPt ?? page.heightPt - 100,
      fieldType: this.editor.newFieldType(),
      name: `${this.editor.newFieldType()}_${n}`
    });
    this.editor.history.execute({
      description: 'Add Form Field',
      execute: () => {
        this.editor.elements.update(list => [...list, field]);
        this.editor.selectedElementId.set(field.id);
      },
      undo: () => {
        this.editor.elements.update(list => list.filter(e => e.id !== field.id));
        this.editor.selectedElementId.set(null);
      }
    });
  }

  /** Changes a field's properties or value. Widgets of one existing field change together. */
  updateFormField(field: FormFieldEditElement, patch: Partial<FormFieldEditElement>): void {
    const current = this.editor.elements().find((e): e is FormFieldEditElement => e.id === field.id && e.type === 'form-field');
    if (!current) return;
    const keys = Object.keys(patch) as (keyof FormFieldEditElement)[];
    if (keys.every(k => current[k] === patch[k])) return;
    const matches = (e: EditElement): boolean =>
      e.id === current.id || (!!current.existing && e.type === 'form-field' && !!e.existing && e.name === current.name);
    const apply = (change: Partial<FormFieldEditElement>) =>
      this.editor.elements.update(list => list.map(e => (matches(e) ? ({ ...e, ...change } as FormFieldEditElement) : e)));
    const before = Object.fromEntries(keys.map(k => [k, current[k]])) as Partial<FormFieldEditElement>;
    const key = `${current.id}:${keys.join()}`;
    const pending = this.editor.fieldEdit;
    // Keep extending the current step unless the field changed some other way (e.g. undo).
    if (pending?.key === key && keys.every(k => pending.patch[k] === current[k])) {
      Object.assign(pending.patch, patch);
      apply(patch);
      return;
    }
    const edit = { key, patch: { ...patch } };
    this.editor.fieldEdit = edit;
    this.editor.history.execute({
      description: 'Edit Form Field',
      execute: () => apply(edit.patch),
      undo: () => apply(before)
    });
  }

  endFieldEdit(): void {
    this.editor.fieldEdit = null;
  }

  addNoteElement(xPt?: number, yPt?: number, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex ?? this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;
    const note = this.editor.elementOps.createNoteElement(page, {
      xPt: xPt ?? 100,
      yPt: yPt ?? page.heightPt - 100
    });
    this.editor.history.execute({
      description: 'Add Note',
      execute: () => {
        this.editor.elements.update(list => [...list, note]);
        this.editor.selectedElementId.set(note.id);
      },
      undo: () => {
        this.editor.elements.update(list => list.filter(e => e.id !== note.id));
        this.editor.selectedElementId.set(null);
      }
    });
  }

  setNoteText(text: string): void {
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'note' || el.text === text) return;
    const id = el.id;
    const apply = (value: string) =>
      this.editor.elements.update(list => list.map(e => (e.id === id ? { ...e, text: value } : e)));
    // Keep extending the current step unless the note changed some other way (e.g. undo).
    if (this.editor.noteEdit?.id === id && this.editor.noteEdit.text === el.text) {
      this.editor.noteEdit.text = text;
      apply(text);
      return;
    }
    const before = el.text;
    const edit = { id, text };
    this.editor.noteEdit = edit;
    this.editor.history.execute({
      description: 'Edit Note',
      execute: () => apply(edit.text),
      undo: () => apply(before)
    });
  }

  endNoteEdit(): void {
    this.editor.noteEdit = null;
  }
}
