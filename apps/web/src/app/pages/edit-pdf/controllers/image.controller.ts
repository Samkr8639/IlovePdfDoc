import { EDIT_PDF_IMAGE_MAX_BYTES, matchesAcceptedTypes } from '../../../core/utils/upload-limits';
import { PageDimensions, EditElement, ImageEditElement, PageImageSource } from '../models/document-model';
import { isPageImage } from '../services/pdf-page-images';
import { Command } from '../services/command-history';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Images: the page's own pictures and ones the user adds. */
export class ImageController {
  constructor(private readonly editor: EditPdfComponent) {}

  deletedImages(elements = this.editor.elements()): PageImageSource[] {
    const present = new Set(elements.map(e => e.id));
    return [...this.editor.removedImages.values()].filter(source => !present.has(source.id));
  }

  rememberRemovedImage(el: EditElement): void {
    if (isPageImage(el)) this.editor.removedImages.set(el.id, el.pageImage!);
  }

  /** The page's own images as editable elements, skipping ones already added or deleted. */
  async extractPageImages(page: PageDimensions): Promise<ImageEditElement[]> {
    try {
      const pdfPage = await this.editor.cachedPdfDoc.getPage(page.pageIndex + 1);
      if (!pdfPage.ref) return [];
      const pageRef = `${pdfPage.ref.num}R${pdfPage.ref.gen || ''}`;
      const known = new Set([...this.editor.elements().map(e => e.id), ...this.editor.removedImages.keys()]);
      const result: ImageEditElement[] = [];
      for (const [n, found] of (await this.editor.pdfRendering.pageImages(pdfPage)).entries()) {
        const id = `pimg-${pageRef}-${n}`;
        const preview = known.has(id) ? null : await this.imagePreview(pdfPage, found.objId);
        if (!preview) continue;
        const { xPt, yPt, widthPt, heightPt } = found;
        const box = { xPt, yPt, widthPt, heightPt };
        result.push({ id, type: 'image', pageIndex: page.pageIndex, ...box, ...preview, pageImage: { id, pageRef, ...box } });
      }
      return result;
    } catch (err) {
      console.warn(`Could not read the images of page ${page.pageIndex + 1}:`, err);
      return [];
    }
  }

  /** A picture of the decoded image, shown while it is being moved. */
  async imagePreview(pdfPage: any, objId: string) {
    const store = objId.startsWith('g_') ? pdfPage.commonObjs : pdfPage.objs;
    // The timeout keeps a picture pdf.js never delivers from stalling the editor.
    const image: any = await new Promise(resolve => {
      setTimeout(resolve, 5000, null);
      store.get(objId, resolve);
    });
    if (!image?.width || !image.height) return null;
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    let source: CanvasImageSource | undefined = image.bitmap;
    if (!source && image.data) {
      const full = document.createElement('canvas');
      full.width = image.width;
      full.height = image.height;
      const pixels = new ImageData(image.width, image.height);
      const channels = image.data.length / (image.width * image.height);
      if (channels !== 3 && channels !== 4) return null;
      for (let p = 0, q = 0; q < image.data.length; p += 4, q += channels) {
        pixels.data.set(image.data.subarray(q, q + 3), p);
        pixels.data[p + 3] = channels === 4 ? image.data[q + 3] : 255;
      }
      full.getContext('2d')!.putImageData(pixels, 0, 0);
      source = full;
    }
    if (!source) return null;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), naturalWidth: image.width as number, naturalHeight: image.height as number };
  }

  /** Swaps a page image for the chosen picture: the original goes, a normal image takes its place. */
  replacePageImage(targetId: string, picture: ImageEditElement): void {
    const old = this.editor.elements().find(e => e.id === targetId);
    if (!old) return;
    const { xPt, yPt, widthPt, heightPt, rotation, pageIndex } = old;
    const next: ImageEditElement = { ...picture, xPt, yPt, widthPt, heightPt, rotation, pageIndex };
    this.editor.history.execute({
      description: 'Replace Image',
      execute: () => {
        this.rememberRemovedImage(old);
        this.editor.elements.update(list => list.map(e => (e.id === old.id ? next : e)));
        this.editor.selectedElementId.set(next.id);
      },
      undo: () => {
        this.editor.elements.update(list => list.map(e => (e.id === next.id ? old : e)));
        this.editor.selectedElementId.set(old.id);
      }
    });
  }

  onImageFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      input.value = '';
      this.editor.errorMessage.set(null);

      if (!matchesAcceptedTypes(file, 'image/png,image/jpeg,image/webp,image/gif,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.bmp')) {
        this.editor.errorMessage.set('Unsupported image file. Please choose a PNG, JPG, WebP, GIF, or BMP image.');
        return;
      }
      if (file.size === 0) {
        this.editor.errorMessage.set(`Image file "${file.name}" is empty (0 bytes).`);
        return;
      }
      if (file.size > EDIT_PDF_IMAGE_MAX_BYTES) {
        this.editor.errorMessage.set(`Image "${file.name}" exceeds the 10 MB maximum size limit.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        const page = this.editor.currentPage();
        if (!page) return;

        const img = new Image();
        img.onload = () => {
          const maxW = Math.min(250, page.widthPt * 0.6);
          const maxH = Math.min(320, page.heightPt * 0.5);
          const naturalW = img.naturalWidth || img.width || 200;
          const naturalH = img.naturalHeight || img.height || 200;
          const ratio = naturalH / (naturalW || 1);
          let w = maxW;
          let h = w * ratio;
          if (h > maxH) {
            h = maxH;
            w = h / ratio;
          }

          const xPt = Math.max(20, Math.round((page.widthPt - w) / 2));
          const yPt = Math.max(20, Math.round((page.heightPt - h) / 2));

          const newElement: ImageEditElement = {
            id: `img-${Date.now()}`,
            pageIndex: page.pageIndex,
            type: 'image',
            xPt,
            yPt,
            widthPt: Math.round(w),
            heightPt: Math.round(h),
            naturalWidth: naturalW,
            naturalHeight: naturalH,
            dataUrl
          };

          const replaceId = this.editor.replaceImageId;
          this.editor.replaceImageId = null;
          if (replaceId) {
            this.replacePageImage(replaceId, newElement);
            return;
          }

          const cmd: Command = {
            description: 'Add Image',
            execute: () => {
              this.editor.elements.update(list => [...list, newElement]);
              this.editor.selectedElementId.set(newElement.id);
              this.editor.activeTool.set('select');
            },
            undo: () => {
              this.editor.elements.update(list => list.filter(e => e.id !== newElement.id));
              this.editor.selectedElementId.set(null);
            }
          };
          this.editor.history.execute(cmd);
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    }
  }
}
