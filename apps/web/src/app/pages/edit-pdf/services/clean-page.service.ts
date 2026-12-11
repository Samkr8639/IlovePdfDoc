import { Injectable } from '@angular/core';
import { PDFDocument, PDFName, PDFRef } from 'pdf-lib';
import { PdfContentRedactor } from './pdf-content-redactor';
import { TextEditElement } from '../models/document-model';
import { originalTextFullyRemoved, textRemovalRegions } from '../utils/text-removal';

export interface CleanPage {
  /** One-page pdf.js document: the page without the original glyphs. */
  doc: any;
  /** Ids of the text blocks whose glyphs are all gone, so they need no cover box. */
  removed: Set<string>;
}

/**
 * Builds a one-page copy of `source` without the glyphs of the given text blocks.
 * Returns null when a copy could not show the page faithfully (optional content layers).
 */
export async function buildCleanPage(
  source: PDFDocument,
  pageIndex: number,
  texts: TextEditElement[],
  hiddenAnnotations: ReadonlySet<string>
): Promise<{ bytes: Uint8Array; removed: Set<string> } | null> {
  if (source.catalog.has(PDFName.of('OCProperties'))) return null;

  const target = await PDFDocument.create();
  const [page] = await target.copyPages(source, [pageIndex]);
  target.addPage(page);

  // The copy renumbers objects, so drop annotations the editor draws itself by position.
  const original = source.getPage(pageIndex).node.Annots();
  const copied = page.node.Annots();
  if (original && copied) {
    for (let i = original.size() - 1; i >= 0; i--) {
      const ref = original.get(i);
      if (!(ref instanceof PDFRef)) continue;
      if (hiddenAnnotations.has(`${ref.objectNumber}R${ref.generationNumber || ''}`)) copied.remove(i);
    }
  }

  const removal = await new PdfContentRedactor(target).applyToPage(page, texts.flatMap(textRemovalRegions));
  const removed = new Set(texts.filter(t => originalTextFullyRemoved(t, removal)).map(t => t.id));
  return { bytes: await target.save(), removed };
}

/** Caches one cleaned page per page index for the on-screen preview. */
@Injectable({ providedIn: 'root' })
export class CleanPageService {
  private sourceBytes: Uint8Array | null = null;
  private source: Promise<PDFDocument> | null = null;
  private readonly pages = new Map<number, { key: string; page: Promise<CleanPage | null> }>();

  get(
    bytes: Uint8Array,
    pageIndex: number,
    texts: TextEditElement[],
    hiddenAnnotations: ReadonlySet<string>,
    open: (bytes: Uint8Array) => Promise<any>
  ): Promise<CleanPage | null> {
    if (bytes !== this.sourceBytes) {
      this.clear();
      this.sourceBytes = bytes;
    }
    const key = texts.map(t => t.id).sort().join();
    const cached = this.pages.get(pageIndex);
    if (cached?.key === key) return cached.page;
    this.destroy(cached);

    this.source ??= PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
    const page = this.source
      .then(async source => {
        const built = await buildCleanPage(source, pageIndex, texts, hiddenAnnotations);
        return built && { doc: await open(built.bytes), removed: built.removed };
      })
      .catch(err => {
        console.warn(`Preview of page ${pageIndex + 1} keeps cover boxes:`, err);
        return null;
      });
    this.pages.set(pageIndex, { key, page });
    return page;
  }

  clear(): void {
    for (const entry of this.pages.values()) this.destroy(entry);
    this.pages.clear();
    this.sourceBytes = null;
    this.source = null;
  }

  private destroy(entry?: { page: Promise<CleanPage | null> }): void {
    void entry?.page.then(p => p?.doc?.destroy?.()).catch(() => undefined);
  }
}
