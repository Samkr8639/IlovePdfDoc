import { Signal, WritableSignal, computed } from '@angular/core';
import { EditElement, PageCrop, PageDimensions, TextEditElement } from '../models/document-model';
import { CommandHistoryService } from './command-history';
import { HeaderFooterSettings, buildHeaderFooter, isHeaderFooter } from '../utils/header-footer';
import { POINTS_PER_MM, cropFits, fromVisualCrop, toVisualCrop } from '../utils/page-crop';

/** What cropping and header/footer need from the editor. */
export interface PageLayoutHost {
  elements: WritableSignal<EditElement[]>;
  pages: WritableSignal<PageDimensions[]>;
  currentPageIndex: Signal<number>;
  selectedElementId: WritableSignal<string | null>;
  errorMessage: WritableSignal<string | null>;
  history: CommandHistoryService;
  displaySize(page: PageDimensions): { width: number; height: number };
}

/** Crop and header/footer actions. */
export class PageLayoutController {
  constructor(private readonly host: PageLayoutHost) {}

  // --- Header & footer -----------------------------------------------------------

  readonly hasHeaderFooter = computed(() => this.host.elements().some(isHeaderFooter));

  /** Replaces any earlier header and footer lines with the new ones. */
  applyHeaderFooter(settings: HeaderFooterSettings): void {
    this.setHeaderFooter(buildHeaderFooter(this.host.pages(), settings));
  }

  setHeaderFooter(added: TextEditElement[]): void {
    const removed = this.host.elements().filter(isHeaderFooter);
    const ids = new Set(added.map(e => e.id));
    this.host.selectedElementId.set(null);
    this.host.history.execute({
      description: 'Header and footer',
      execute: () => this.host.elements.update(list => [...list.filter(e => !isHeaderFooter(e)), ...added]),
      undo: () => this.host.elements.update(list => [...list.filter(e => !ids.has(e.id)), ...removed])
    });
  }

  // --- Crop ----------------------------------------------------------------------

  /** The current page's crop as seen on screen, in millimetres. */
  readonly currentCropMm = computed<PageCrop>(
    () => {
      const page = this.host.pages()[this.host.currentPageIndex()];
      const crop = toVisualCrop(page?.crop ?? { top: 0, right: 0, bottom: 0, left: 0 }, page?.rotation ?? 0);
      const mm = (pt: number) => Math.round((pt / POINTS_PER_MM) * 10) / 10;
      return { top: mm(crop.top), right: mm(crop.right), bottom: mm(crop.bottom), left: mm(crop.left) };
    },
    // Equal margins on another page must not reset what is being typed.
    { equal: (a, b) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left }
  );

  readonly currentPageSizeMm = computed(() => {
    const page = this.host.pages()[this.host.currentPageIndex()];
    if (!page) return { width: 0, height: 0 };
    const turned = page.rotation % 180 !== 0;
    return {
      width: (turned ? page.heightPt : page.widthPt) / POINTS_PER_MM,
      height: (turned ? page.widthPt : page.heightPt) / POINTS_PER_MM
    };
  });

  /** Crop margins of `page` in CSS pixels, as seen on screen. */
  cropInsets(page: PageDimensions): PageCrop {
    const visual = toVisualCrop(page.crop!, page.rotation);
    const scale = this.host.displaySize(page).width / (page.rotation % 180 ? page.heightPt : page.widthPt);
    return { top: visual.top * scale, right: visual.right * scale, bottom: visual.bottom * scale, left: visual.left * scale };
  }

  applyCrop({ margins, allPages }: { margins: PageCrop; allPages: boolean }): void {
    const visual = {
      top: margins.top * POINTS_PER_MM, right: margins.right * POINTS_PER_MM,
      bottom: margins.bottom * POINTS_PER_MM, left: margins.left * POINTS_PER_MM
    };
    let skipped = 0;
    this.setCrops(allPages, page => {
      const crop = fromVisualCrop(visual, page.rotation);
      if (cropFits(crop, page)) return crop;
      skipped++;
      return page.crop;
    });
    if (skipped) this.host.errorMessage.set(`${skipped} page(s) are too small for these margins and were not cropped.`);
  }

  removeCrop(): void {
    this.setCrops(false, () => undefined);
  }

  private setCrops(allPages: boolean, next: (page: PageDimensions) => PageCrop | undefined): void {
    const current = this.host.currentPageIndex();
    const changes = new Map(
      this.host.pages()
        .filter(p => allPages || p.pageIndex === current)
        .map(p => [p.pageIndex, { before: p.crop, after: next(p) }])
    );
    const set = (key: 'before' | 'after') =>
      this.host.pages.update(list => list.map(p => (changes.has(p.pageIndex) ? { ...p, crop: changes.get(p.pageIndex)![key] } : p)));
    this.host.history.execute({ description: 'Crop pages', execute: () => set('after'), undo: () => set('before') });
  }
}
