import { PDFDocument } from 'pdf-lib';
import { FormFieldEditElement } from '../models/document-model';
import { PdfExportService } from './pdf-export.service';
import { readFormFields } from './pdf-form-fields';

async function formPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  const form = doc.getForm();
  form.createTextField('who').addToPage(page, { x: 20, y: 300, width: 150, height: 20 });
  form.createCheckBox('agree').addToPage(page, { x: 20, y: 260, width: 15, height: 15 });
  const radio = form.createRadioGroup('size');
  radio.addOptionToPage('S', page, { x: 20, y: 220, width: 15, height: 15 });
  radio.addOptionToPage('L', page, { x: 60, y: 220, width: 15, height: 15 });
  return doc.save();
}

const pages = [{ pageIndex: 0, sourcePageIndex: 0, widthPt: 400, heightPt: 400, rotation: 0 }];

describe('PDF form fields', () => {
  it('reads existing fields and writes changed values', async () => {
    const bytes = await formPdf();
    const fields = readFormFields(await PDFDocument.load(bytes));
    expect(fields.map((f) => f.fieldType)).toEqual(['text', 'checkbox', 'radio', 'radio']);

    const values: Record<string, string> = { who: 'Asha', agree: 'on', size: fields[3].exportValue! };
    const blob = await new PdfExportService().exportPdf(bytes, pages, fields.map((f) => ({ ...f, value: values[f.name] })));

    const form = (await PDFDocument.load(await blob.arrayBuffer())).getForm();
    expect(form.getTextField('who').getText()).toBe('Asha');
    expect(form.getCheckBox('agree').isChecked()).toBe(true);
    expect(form.getRadioGroup('size').getSelected()).toBe(fields[3].exportValue);
  });

  it('creates new fields with unique names', async () => {
    const field = (id: string, fieldType: FormFieldEditElement['fieldType'], value: string): FormFieldEditElement => ({
      id, type: 'form-field', fieldType, name: 'who', value, options: ['A', 'B'],
      pageIndex: 0, xPt: 20, yPt: 100, widthPt: 120, heightPt: 20
    });
    const blob = await new PdfExportService().exportPdf(await formPdf(), pages, [
      field('a', 'text', 'hi'),
      field('b', 'checkbox', 'on'),
      field('c', 'dropdown', 'B')
    ]);

    const form = (await PDFDocument.load(await blob.arrayBuffer())).getForm();
    expect(form.getTextField('who_2').getText()).toBe('hi');
    expect(form.getCheckBox('who_3').isChecked()).toBe(true);
    expect(form.getDropdown('who_4').getSelected()).toEqual(['B']);
  });

  it('drops a redacted field and its value', async () => {
    const doc = await PDFDocument.load(await formPdf());
    doc.getForm().getTextField('who').setText('secret');
    const blob = await new PdfExportService().exportPdf(await doc.save(), pages, [
      { id: 'r', type: 'whiteout', redact: true, fillColor: '#000000', pageIndex: 0, xPt: 10, yPt: 290, widthPt: 200, heightPt: 40 }
    ]);

    const out = await PDFDocument.load(await blob.arrayBuffer());
    expect(out.getForm().getFieldMaybe('who')).toBeUndefined();
    expect(out.getForm().getFieldMaybe('agree')).toBeDefined();
  });
});
