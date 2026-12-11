import {
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFField,
  PDFFont,
  PDFName,
  PDFOptionList,
  PDFPage,
  PDFRadioGroup,
  PDFTextField,
  PDFWidgetAnnotation,
  rgb,
  StandardFonts
} from 'pdf-lib';
import { EditElement, FormFieldEditElement } from '../models/document-model';

/** Fillable fields already in the PDF, one element per visible widget. */
export function readFormFields(doc: PDFDocument): FormFieldEditElement[] {
  const result: FormFieldEditElement[] = [];
  try {
    if (!doc.catalog.getAcroForm()) return result;
    const widgets = new Map<PDFDict, { field: PDFField; widget: PDFWidgetAnnotation; index: number }>();
    for (const field of doc.getForm().getFields()) {
      field.acroField.getWidgets().forEach((widget, index) => widgets.set(widget.dict, { field, widget, index }));
    }
    doc.getPages().forEach((page, pageIndex) => {
      const annots = page.node.Annots();
      for (let a = 0; annots && a < annots.size(); a++) {
        const hit = widgets.get(annots.lookup(a) as PDFDict);
        if (!hit || hit.field.isReadOnly()) continue;
        const state = describeField(hit.field, hit.index);
        const { x, y, width, height } = hit.widget.getRectangle();
        if (!state || width <= 0 || height <= 0) continue;
        const name = hit.field.getName();
        result.push({
          ...state,
          id: `field-${pageIndex}-${a}-${name}`,
          type: 'form-field',
          name,
          pageIndex,
          xPt: x,
          yPt: y,
          widthPt: width,
          heightPt: height,
          existing: true,
          originalValue: state.value
        });
      }
    });
  } catch (err) {
    console.warn('Could not read form fields:', err);
  }
  return result;
}

type FieldState = Pick<FormFieldEditElement, 'fieldType' | 'value' | 'options' | 'multiline' | 'maxLength' | 'exportValue'>;

function describeField(field: PDFField, widgetIndex: number): FieldState | null {
  if (field instanceof PDFTextField) {
    return { fieldType: 'text', value: field.getText() ?? '', multiline: field.isMultiline(), maxLength: field.getMaxLength() };
  }
  if (field instanceof PDFCheckBox) {
    return { fieldType: 'checkbox', value: field.isChecked() ? 'on' : '' };
  }
  if (field instanceof PDFRadioGroup) {
    const option = field.getOptions()[widgetIndex];
    return option === undefined ? null : { fieldType: 'radio', value: field.getSelected() ?? '', exportValue: option };
  }
  if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    return { fieldType: 'dropdown', value: field.getSelected()[0] ?? '', options: field.getOptions() };
  }
  return null; // buttons and signature fields are left alone
}

/** Removes fields that have a widget under a redaction box, so their values don't stay in the file. */
export function removeRedactedFields(doc: PDFDocument, redactions: EditElement[]): Set<string> {
  const removed = new Set<string>();
  if (!redactions.length) return removed;
  for (const f of readFormFields(doc)) {
    const hit = redactions.some(
      (r) =>
        r.pageIndex === f.pageIndex &&
        f.xPt < r.xPt + r.widthPt &&
        f.xPt + f.widthPt > r.xPt &&
        f.yPt < r.yPt + r.heightPt &&
        f.yPt + f.heightPt > r.yPt
    );
    if (hit && !removed.has(f.name)) {
      const form = doc.getForm();
      form.removeField(form.getField(f.name));
      removed.add(f.name);
    }
  }
  return removed;
}

/** Writes changed values into the PDF's own fields. */
export async function fillFormFields(doc: PDFDocument, elements: EditElement[], skip: Set<string>): Promise<void> {
  const changed = elements.filter(
    (e): e is FormFieldEditElement => e.type === 'form-field' && !!e.existing && e.value !== e.originalValue && !skip.has(e.name)
  );
  if (!changed.length) return;
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // Widgets of one field share a value, so each field is written once.
  for (const el of new Map(changed.map((e) => [e.name, e])).values()) {
    try {
      const field = form.getField(el.name);
      setValue(field, el.value);
      refreshAppearance(doc, field, font);
    } catch (err) {
      console.warn(`Could not fill field "${el.name}":`, err);
    }
  }
}

function setValue(field: PDFField, value: string): void {
  if (field instanceof PDFTextField) {
    field.setText(value);
  } else if (field instanceof PDFCheckBox) {
    if (value) field.check();
    else field.uncheck();
  } else if (field instanceof PDFRadioGroup || field instanceof PDFDropdown || field instanceof PDFOptionList) {
    if (value) field.select(value);
    else field.clear();
  }
}

/** Characters the standard font can't draw are left to the PDF reader to render. */
function refreshAppearance(doc: PDFDocument, field: PDFField, font: PDFFont): void {
  const form = doc.getForm();
  try {
    if (field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList) {
      field.updateAppearances(font);
    } else if (field instanceof PDFCheckBox || field instanceof PDFRadioGroup) {
      field.updateAppearances();
    }
  } catch (err) {
    console.warn(`Field "${field.getName()}" will be drawn by the PDF reader:`, err);
    form.acroForm.dict.set(PDFName.of('NeedAppearances'), doc.context.obj(true));
  }
  form.markFieldAsClean(field.ref);
}

/** Adds a field the user created in the editor. */
export async function createFormField(doc: PDFDocument, page: PDFPage, el: FormFieldEditElement): Promise<void> {
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const base = el.name.replace(/\./g, '_').trim() || 'field';
  let name = base;
  for (let n = 2; form.getFieldMaybe(name); n++) name = `${base}_${n}`;

  const look = {
    x: el.xPt,
    y: el.yPt,
    width: el.widthPt,
    height: el.heightPt,
    borderWidth: 1,
    borderColor: rgb(0.45, 0.45, 0.45),
    backgroundColor: rgb(1, 1, 1)
  };
  let field: PDFField;
  if (el.fieldType === 'checkbox') {
    const box = form.createCheckBox(name);
    box.addToPage(page, look);
    if (el.value) box.check();
    field = box;
  } else if (el.fieldType === 'dropdown') {
    const list = form.createDropdown(name);
    list.addOptions(el.options?.filter((o) => o.trim()) ?? []);
    list.addToPage(page, { ...look, font });
    if (el.value && list.getOptions().includes(el.value)) list.select(el.value);
    field = list;
  } else {
    const text = form.createTextField(name);
    if (el.multiline) text.enableMultiline();
    text.addToPage(page, { ...look, font });
    try {
      text.setText(el.value);
    } catch (err) {
      console.warn(`Could not set the default text of "${name}":`, err);
    }
    field = text;
  }

  // Keep the field's content upright on rotated pages.
  const rotation = page.getRotation().angle;
  if (rotation % 360 !== 0) {
    for (const widget of field.acroField.getWidgets()) {
      widget.getOrCreateAppearanceCharacteristics().dict.set(PDFName.of('R'), doc.context.obj(rotation));
    }
  }
  refreshAppearance(doc, field, font);
}
