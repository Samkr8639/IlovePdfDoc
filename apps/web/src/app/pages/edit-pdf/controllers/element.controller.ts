import { EditElement, SignEditElement } from '../models/document-model';
import { Command } from '../services/command-history';
import { normalizeSafeLinkUrl } from '../utils/rich-text-sanitizer';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Adding signatures, links, whiteouts and redactions, and changing their properties. */
export class ElementController {
  constructor(private readonly editor: EditPdfComponent) {}

  addTextElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const newElement = this.editor.elementOps.createTextElement(page, {
      xPt,
      yPt,
      fontFamily: this.editor.textFont(),
      fontSizePt: this.editor.textSize(),
      color: this.editor.textColor(),
      bold: this.editor.isTextBold(),
      italic: this.editor.isTextItalic()
    });

    const cmd: Command = {
      description: 'Add Text Box',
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
  }

  addWhiteoutElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const newElement = this.editor.elementOps.createWhiteoutElement(page, { xPt, yPt });
    newElement.fillColor = this.editor.whiteoutColor();

    const cmd: Command = {
      description: 'Add Whiteout',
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
  }

  setSignatureTab(tab: 'type' | 'draw' | 'upload'): void {
    this.editor.signatureTab.set(tab);
    if (tab === 'draw') {
      setTimeout(() => this.clearSigPad(), 50);
    }
  }

  setSignatureFont(font: string): void {
    this.editor.signatureFont.set(font);
    this.updateSelectedSignatureProperty('fontFamily', font);
  }

  setSignatureColor(color: string): void {
    this.editor.signatureColor.set(color);
    if (color && !color.startsWith('var(')) {
      this.editor.signatureCustomColor.set(color);
    }
    this.updateSelectedSignatureProperty('color', color);
  }

  isSignatureCustomActive(): boolean {
    const c = this.editor.signatureColor();
    return !!c && !c.startsWith('var(');
  }

  setSignatureText(text: string): void {
    this.editor.signatureText.set(text);
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'sign') return;

    const signEl = el as SignEditElement;
    const oldText = signEl.signatureText;
    const oldUrl = signEl.dataUrl;

    const cmd: Command = {
      description: 'Change signature text',
      execute: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === signEl.id ? ({ ...e, signatureText: text, dataUrl: text } as EditElement) : e))
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === signEl.id ? ({ ...e, signatureText: oldText, dataUrl: oldUrl } as EditElement) : e))
        );
      }
    };
    this.editor.history.execute(cmd);
  }

  setSignatureSize(size: number): void {
    this.editor.signatureSize.set(size);
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'sign') return;

    const signEl = el as SignEditElement;
    const oldSize = signEl.fontSizePt;
    const oldHeight = signEl.heightPt;
    const newHeight = Math.round(size * 1.6);

    const cmd: Command = {
      description: 'Change signature size',
      execute: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === signEl.id ? ({ ...e, fontSizePt: size, heightPt: newHeight } as EditElement) : e))
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === signEl.id ? ({ ...e, fontSizePt: oldSize, heightPt: oldHeight } as EditElement) : e))
        );
      }
    };
    this.editor.history.execute(cmd);
  }

  updateSelectedSignatureProperty(field: keyof SignEditElement, value: any): void {
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'sign') return;

    const signEl = el as SignEditElement;
    const oldVal = signEl[field];

    const cmd: Command = {
      description: `Change signature ${field}`,
      execute: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === signEl.id ? { ...e, [field]: value } : e))
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === signEl.id ? { ...e, [field]: oldVal } : e))
        );
      }
    };
    this.editor.history.execute(cmd);
  }

  clearSigPad(): void {
    if (this.editor.signPanel) {
      this.editor.signPanel.clearSigPad();
    }
    this.editor.signatureDrawnDataUrl.set(null);
  }

  onSignatureFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
      if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
        this.editor.errorMessage.set('Signature image must be smaller than 10 MB.');
        return;
      }
      if (file.type && !allowedTypes.includes(file.type.toLowerCase())) {
        this.editor.errorMessage.set('Signature image must be a PNG, JPEG, or WebP file.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(reader.result)) {
          this.editor.signatureDrawnDataUrl.set(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  }

  addSignatureElement(xPt?: number, yPt?: number, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const mode = this.editor.signatureTab();
    if (mode === 'draw' || mode === 'upload') {
      const dataUrl = this.editor.signatureDrawnDataUrl();
      if (!dataUrl) {
        if (mode === 'draw') {
          this.editor.errorMessage.set('Please draw your signature on the pad first.');
        } else {
          this.editor.errorMessage.set('Please upload a signature image first.');
        }
        return;
      }
    }

    const newElement = this.editor.elementOps.createSignElement(page, {
      tab: mode,
      text: this.editor.signatureText(),
      fontFamily: this.editor.signatureFont(),
      color: this.editor.signatureColor(),
      fontSizePt: this.editor.signatureSize(),
      drawnDataUrl: this.editor.signatureDrawnDataUrl(),
      xPt,
      yPt
    });

    const cmd: Command = {
      description: 'Add Signature',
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
  }

  setDrawStrokeWidth(width: number): void {
    this.editor.drawStrokeWidth.set(width);
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'draw') return;
    const oldWidth = el.strokeWidth;
    if (oldWidth === width) return;
    this.editor.history.execute({
      description: 'Change Draw Brush Size',
      execute: () => this.editor.elements.update(list => list.map(e => (e.id === el.id ? { ...e, strokeWidth: width } : e))),
      undo: () => this.editor.elements.update(list => list.map(e => (e.id === el.id ? { ...e, strokeWidth: oldWidth } : e)))
    });
  }

  setDrawColor(color: string): void {
    this.editor.drawColor.set(color);
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'draw') return;
    const oldColor = el.strokeColor;
    if (oldColor === color) return;
    this.editor.history.execute({
      description: 'Change Draw Color',
      execute: () => this.editor.elements.update(list => list.map(e => (e.id === el.id ? { ...e, strokeColor: color } : e))),
      undo: () => this.editor.elements.update(list => list.map(e => (e.id === el.id ? { ...e, strokeColor: oldColor } : e)))
    });
  }

  addRedactElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const newElement = this.editor.elementOps.createRedactElement(page, { xPt, yPt });

    this.editor.history.execute({
      description: 'Add Redaction',
      execute: () => {
        this.editor.elements.update(list => [...list, newElement]);
        this.editor.selectedElementId.set(newElement.id);
        this.editor.activeTool.set('select');
      },
      undo: () => {
        this.editor.elements.update(list => list.filter(e => e.id !== newElement.id));
        this.editor.selectedElementId.set(null);
      }
    });
  }

  /** True when the selected element is a redaction block (a whiteout with `redact: true`). */
  isRedactSelected(): boolean {
    const el = this.editor.selectedElement();
    return !!el && el.type === 'whiteout' && !!el.redact;
  }

  setWhiteoutColor(color: string): void {
    this.editor.whiteoutColor.set(color);
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'whiteout' || el.redact) return;
    const oldColor = el.fillColor;
    if (oldColor === color) return;
    this.editor.history.execute({
      description: 'Change Whiteout Color',
      execute: () => this.editor.elements.update(list => list.map(e => (e.id === el.id ? { ...e, fillColor: color } : e))),
      undo: () => this.editor.elements.update(list => list.map(e => (e.id === el.id ? { ...e, fillColor: oldColor } : e)))
    });
  }

  setLinkUrl(rawUrl: string): void {
    this.editor.linkUrl.set(rawUrl);
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'link') return;
    const normalized = normalizeSafeLinkUrl(rawUrl);
    if (!normalized) return;
    const oldUrl = el.url;
    if (oldUrl === normalized) return;
    this.editor.history.execute({
      description: 'Update Link URL',
      execute: () => this.editor.elements.update(list => list.map(e => (e.id === el.id ? { ...e, url: normalized } : e))),
      undo: () => this.editor.elements.update(list => list.map(e => (e.id === el.id ? { ...e, url: oldUrl } : e)))
    });
  }

  openSelectedLink(): void {
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'link') return;
    const safeUrl = normalizeSafeLinkUrl(el.url);
    if (safeUrl && typeof window !== 'undefined') {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
  }

  addLinkElement(xPt = 100, yPt = 100, targetPageIndex?: number): void {
    const pageIndex = targetPageIndex !== undefined ? targetPageIndex : this.editor.currentPageIndex();
    const page = this.editor.pages()[pageIndex] || this.editor.currentPage();
    if (!page) return;

    const normalizedUrl = normalizeSafeLinkUrl(this.editor.linkUrl());
    if (!normalizedUrl) {
      this.editor.errorMessage.set('Please enter a valid web URL (e.g. https://example.com).');
      return;
    }
    this.editor.errorMessage.set(null);
    this.editor.linkUrl.set(normalizedUrl);

    const newElement = this.editor.elementOps.createLinkElement(page, {
      xPt,
      yPt,
      url: normalizedUrl
    });

    const cmd: Command = {
      description: 'Add Link',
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
  }
}
