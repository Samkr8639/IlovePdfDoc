import { Injectable } from '@angular/core';
import { PDFDocument, PDFPage, degrees } from 'pdf-lib';
import { EditElement, PageDimensions } from '../models/document-model';
import { removeUnreachableObjects } from './pdf-content-redactor';
import { isImportedElement } from './pdf-annotations';
import { isPageImage } from './pdf-page-images';

/** One page of the new layout. */
export type PagePlanItem =
  | { kind: 'existing'; displayIndex: number; /** Clone the page's edits too (duplicate). */ copyEdits?: boolean }
  | { kind: 'blank'; widthPt: number; heightPt: number }
  | { kind: 'external'; doc: PDFDocument; pageIndex: number };

export interface StructureResult {
  bytes: Uint8Array;
  pages: PageDimensions[];
  elements: EditElement[];
}

/**
 * Structural page operations (insert blank, duplicate, insert from another PDF, reorder,
 * delete) applied by rebuilding the working PDF *in place*:
 *  - existing pages keep their objects (and object numbers), so references such as the
 *    original fonts recorded for edited text stay valid;
 *  - the editor's virtual rotation/order/deletions are baked in, producing an identity layout;
 *  - pages that are no longer used are purged from the file (deleted pages don't linger).
 */
@Injectable({ providedIn: 'root' })
export class PageStructureService {
  async apply(
    bytes: Uint8Array,
    pages: PageDimensions[],
    elements: EditElement[],
    plan: PagePlanItem[]
  ): Promise<StructureResult> {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const originals = doc.getPages();
    const used = new Set<number>();
    const newPages: PDFPage[] = [];
    const newElements: EditElement[] = [];
    const crops: PageDimensions['crop'][] = [];

    for (let target = 0; target < plan.length; target++) {
      const item = plan[target];
      let page: PDFPage;
      crops.push(item.kind === 'existing' ? pages[item.displayIndex]?.crop : undefined);
      if (item.kind === 'existing') {
        const dim = pages[item.displayIndex];
        if (!dim) throw new Error(`No page at position ${item.displayIndex + 1}`);
        const src = dim.sourcePageIndex ?? dim.pageIndex;
        if (!used.has(src)) {
          page = originals[src];
          used.add(src);
        } else {
          [page] = await doc.copyPages(doc, [src]);
        }
        page.setRotation(degrees(((dim.rotation % 360) + 360) % 360));
        for (const el of elements) {
          if (el.pageIndex !== item.displayIndex) continue;
          const isCopy = item.copyEdits === true;
          // A duplicated page already carries copies of its original fields and annotations.
          if (isCopy && ((el.type === 'form-field' && el.existing) || isImportedElement(el) || isPageImage(el))) continue;
          newElements.push(
            isCopy
              ? { ...structuredClone(el), id: `${el.id}-dup-${target}-${Math.random().toString(36).slice(2, 6)}`, pageIndex: target }
              : { ...el, pageIndex: target }
          );
        }
      } else if (item.kind === 'blank') {
        page = PDFPage.create(doc);
        page.setSize(item.widthPt, item.heightPt);
      } else {
        [page] = await doc.copyPages(item.doc, [item.pageIndex]);
      }
      newPages.push(page);
    }

    while (doc.getPageCount() > 0) doc.removePage(0);
    for (const p of newPages) doc.addPage(p);
    removeUnreachableObjects(doc);

    const out = await doc.save({ useObjectStreams: false });
    const layout: PageDimensions[] = newPages.map((p, i) => {
      const { width, height } = p.getSize();
      return { pageIndex: i, sourcePageIndex: i, widthPt: Math.round(width), heightPt: Math.round(height), rotation: p.getRotation().angle || 0, ...(crops[i] ? { crop: crops[i] } : {}) };
    });
    return { bytes: out, pages: layout, elements: newElements };
  }

  /** Plan that keeps the current layout, with `insert` items spliced in at `at`. */
  static planWithInsert(pageCount: number, at: number, insert: PagePlanItem[]): PagePlanItem[] {
    const plan: PagePlanItem[] = Array.from({ length: pageCount }, (_, i) => ({ kind: 'existing', displayIndex: i }));
    plan.splice(Math.max(0, Math.min(at, pageCount)), 0, ...insert);
    return plan;
  }
}
