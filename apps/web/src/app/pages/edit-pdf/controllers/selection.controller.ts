import { EditElement, TextEditElement, ShapeEditElement, HighlightEditElement, WhiteoutEditElement, SignEditElement } from '../models/document-model';
import { isUntouchedPageImage } from '../services/pdf-page-images';
import { Command } from '../services/command-history';
import { AlignMode, alignElements, deleteElements, shiftElements } from '../utils/multi-select';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Selecting, aligning, duplicating, ordering and deleting elements. */
export class SelectionController {
  constructor(private readonly editor: EditPdfComponent) {}

  private setSelection(ids: string[]): void {
    const primary = ids[ids.length - 1] ?? null;
    this.editor.multiGroup.set(primary && ids.length > 1 ? { primary, ids } : null);
    this.editor.selectedElementId.set(primary);
  }

  isToggleClick(event?: Event): boolean {
    const e = event as MouseEvent | undefined;
    return !!e && (!!e.shiftKey || !!e.ctrlKey || !!e.metaKey);
  }

  toggleSelection(el: EditElement): void {
    const ids = [...this.editor.selectedIds()];
    this.setSelection(ids.includes(el.id) ? ids.filter(id => id !== el.id) : [...ids, el.id]);
    this.editor.currentPageIndex.set(el.pageIndex);
  }

  selectAllOnPage(): void {
    const page = this.editor.currentPageIndex();
    this.editor.pointer.selectTool('select');
    this.editor.activeTool.set('select');
    this.setSelection(
      this.editor.elements()
        .filter(e => e.pageIndex === page && (this.editor.editorMode() === 'edit' || !(e as TextEditElement).isPageTextLine))
        .filter(e => !(e.type === 'form-field' && e.existing))
        .filter(e => this.editor.editorMode() === 'edit' || !isUntouchedPageImage(e))
        .map(e => e.id)
    );
  }

  /** Applies a whole-document element change as one undo step. */
  private commitElements(description: string, before: EditElement[], after: EditElement[]): void {
    this.editor.history.execute({
      description,
      execute: () => {
        this.editor.elements.set(after);
        void this.editor.painting.renderAllPages();
      },
      undo: () => {
        this.editor.elements.set(before);
        void this.editor.painting.renderAllPages();
      }
    });
  }

  alignSelection(mode: AlignMode): void {
    const before = this.editor.elements();
    this.commitElements('Align Elements', before, alignElements(before, this.editor.selectedIds(), mode));
  }

  deleteSelection(): void {
    if (this.editor.selectedIds().size < 2) {
      this.deleteSelectedElement();
      return;
    }
    const before = this.editor.elements();
    before.filter(e => this.editor.selectedIds().has(e.id)).forEach(e => this.editor.images.rememberRemovedImage(e));
    this.commitElements('Delete Elements', before, deleteElements(before, this.editor.selectedIds()));
    this.setSelection([]);
  }

  nudgeSelection(dx: number, dy: number): void {
    const before = this.editor.elements();
    this.commitElements('Move Elements', before, shiftElements(before, this.editor.selectedIds(), dx, dy));
  }

  finishGroupDrag(): void {
    const drag = this.editor.groupDrag;
    if (!drag) return;
    this.editor.groupDrag = null;
    const after = this.editor.elements();
    if (after === drag.before) {
      // A plain click on a group member narrows the selection to it.
      this.setSelection([drag.id]);
    } else {
      this.commitElements('Move Elements', drag.before, after);
    }
  }

  selectElement(el: EditElement, event?: Event): void {
    // The Form tool also selects the fields it places, instead of adding another on top.
    if (this.editor.activeTool() !== 'select' && !(this.editor.activeTool() === 'form' && el.type === 'form-field')) return;
    if (this.editor.editorMode() === 'annotate' && (el as TextEditElement).isPageTextLine) return;
    event?.stopPropagation();
    // Shift/Ctrl clicks are handled on mousedown; members of a group keep the group.
    if (this.isToggleClick(event)) return;
    if (this.editor.selectedIds().size > 1 && this.editor.selectedIds().has(el.id)) return;
    this.editor.multiGroup.set(null);
    if (el.pageIndex !== undefined && el.pageIndex !== this.editor.currentPageIndex()) {
      this.editor.currentPageIndex.set(el.pageIndex);
    }
    this.editor.selectedElementId.set(el.id);

    if (el.type === 'text') {
      const textEl = el as TextEditElement;
      this.editor.textFont.set(textEl.fontFamily || 'Inter');
      this.editor.textSize.set(textEl.fontSizePt || 14);
      this.editor.textColor.set(textEl.color || 'var(--pt-navy)');
      this.editor.isTextBold.set(!!textEl.bold);
      this.editor.isTextItalic.set(!!textEl.italic);
      this.editor.isTextUnderline.set(!!textEl.underline);
      this.editor.isTextStrikeout.set(!!textEl.strikeout);
      this.editor.textAlign.set(textEl.align || 'left');
      const hasLink = !!(textEl.linkUrl || (textEl.html && textEl.html.includes('<a ')));
      this.editor.isTextLinked.set(hasLink);
      if (textEl.linkUrl) {
        this.editor.textLinkUrl.set(textEl.linkUrl);
      } else if (textEl.html && textEl.html.includes('href="')) {
        const match = textEl.html.match(/href="([^"]*)"/i);
        if (match) this.editor.textLinkUrl.set(match[1]);
      }
      this.editor.showTextLinkInput.set(false);
    } else if (el.type === 'sign') {
      const signEl = el as SignEditElement;
      if (signEl.signatureText) {
        this.editor.signatureText.set(signEl.signatureText);
      }
      if (signEl.fontFamily) {
        this.editor.signatureFont.set(signEl.fontFamily);
      }
      if (signEl.color) {
        this.editor.signatureColor.set(signEl.color);
        if (!signEl.color.startsWith('var(')) {
          this.editor.signatureCustomColor.set(signEl.color);
        }
      }
      if (signEl.fontSizePt) {
        this.editor.signatureSize.set(signEl.fontSizePt);
      }
    } else if (el.type === 'shape') {
      const shapeEl = el as ShapeEditElement;
      this.editor.shapeType.set(shapeEl.shapeType);
      this.editor.strokeColor.set(shapeEl.strokeColor || 'var(--pt-navy)');
      this.editor.fillColor.set(shapeEl.fillColor || 'transparent');
      this.editor.strokeWidth.set(shapeEl.strokeWidth || 2);
    } else if (el.type === 'highlight') {
      const hlEl = el as HighlightEditElement;
      if (hlEl.color) {
        this.editor.highlightColor.set(hlEl.color);
        if (!hlEl.color.startsWith('var(')) {
          this.editor.highlightCustomColor.set(hlEl.color);
        }
      }
      if (hlEl.opacity !== undefined) {
        this.editor.highlightOpacity.set(hlEl.opacity);
      }
    } else if (el.type === 'draw') {
      this.editor.drawStrokeWidth.set(el.strokeWidth || 2);
      if (el.strokeColor) this.editor.drawColor.set(el.strokeColor);
    } else if (el.type === 'whiteout' && !el.redact) {
      this.editor.whiteoutColor.set(el.fillColor || '#ffffff');
    } else if (el.type === 'link') {
      this.editor.linkUrl.set(el.url || 'https://');
    }
  }

  duplicateSelectedElement(): void {
    const el = this.editor.selectedElement();
    if (!el) return;

    const cloned = this.editor.elementOps.duplicateElement(el);

    const cmd: Command = {
      description: `Duplicate ${el.type}`,
      execute: () => {
        this.editor.elements.update(list => [...list, cloned]);
        this.editor.selectedElementId.set(cloned.id);
      },
      undo: () => {
        this.editor.elements.update(list => list.filter(e => e.id !== cloned.id));
        this.editor.selectedElementId.set(el.id);
      }
    };
    this.editor.history.execute(cmd);
  }

  bringToFront(): void {
    const el = this.editor.selectedElement();
    if (!el) return;

    const cmd: Command = {
      description: 'Bring to Front',
      execute: () => {
        this.editor.elements.update(list => this.editor.elementOps.bringToFront(list, el.id));
      },
      undo: () => {
        this.editor.elements.update(list => this.editor.elementOps.sendToBack(list, el.id));
      }
    };
    this.editor.history.execute(cmd);
  }

  sendToBack(): void {
    const el = this.editor.selectedElement();
    if (!el) return;

    const cmd: Command = {
      description: 'Send to Back',
      execute: () => {
        this.editor.elements.update(list => this.editor.elementOps.sendToBack(list, el.id));
      },
      undo: () => {
        this.editor.elements.update(list => this.editor.elementOps.bringToFront(list, el.id));
      }
    };
    this.editor.history.execute(cmd);
  }

  deleteSelectedElement(): void {
    const el = this.editor.selectedElement();
    if (!el) return;

    if (el.type === 'text' && (el as TextEditElement).isPageTextLine) {
      const textEl = el as TextEditElement;
      const origX = textEl.originalXPt !== undefined ? textEl.originalXPt : textEl.xPt;
      const origY = textEl.originalYPt !== undefined ? textEl.originalYPt : textEl.yPt;
      const origW = textEl.originalWidthPt !== undefined ? textEl.originalWidthPt : textEl.widthPt;
      const origH = textEl.originalHeightPt !== undefined ? textEl.originalHeightPt : textEl.heightPt;
      const coverEl: WhiteoutEditElement = {
        id: `deleted-page-text-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        pageIndex: el.pageIndex,
        type: 'whiteout',
        xPt: Math.max(0, origX - 3),
        yPt: Math.max(0, origY - 2),
        widthPt: origW + 6,
        heightPt: origH + 4,
        fillColor: 'var(--pt-surface-white)'
      };

      const cmd: Command = {
        description: 'Delete text',
        execute: () => {
          this.editor.painting.whiteoutOriginalTextOnCanvas(textEl);
          this.editor.elements.update(list => [...this.editor.elementOps.deleteElement(list, el.id), coverEl]);
          this.editor.selectedElementId.set(null);
        },
        undo: () => {
          this.editor.elements.update(list => [...this.editor.elementOps.deleteElement(list, coverEl.id), el]);
          this.editor.selectedElementId.set(el.id);
        }
      };
      this.editor.history.execute(cmd);
      return;
    }

    const cmd: Command = {
      description: `Delete ${el.type}`,
      execute: () => {
        this.editor.images.rememberRemovedImage(el);
        this.editor.elements.update(list => this.editor.elementOps.deleteElement(list, el.id));
        this.editor.selectedElementId.set(null);
      },
      undo: () => {
        this.editor.elements.update(list => [...list, el]);
        this.editor.selectedElementId.set(el.id);
      }
    };

    this.editor.history.execute(cmd);
  }

  onAreaSelectionMoved(event: { targetPageIndex: number; newXPt: number; newYPt: number }): void {
    const current = this.editor.areaSelectionService.selection();
    if (!current) return;
    const sourcePage = this.editor.pages().find(p => p.pageIndex === current.originalPageIndex) || this.editor.currentPage()!;
    const targetPage = this.editor.pages().find(p => p.pageIndex === event.targetPageIndex) || sourcePage;
    this.editor.areaSelectionService.commitMove(
      this.editor.elements,
      event.targetPageIndex,
      event.newXPt,
      event.newYPt,
      sourcePage,
      targetPage,
      newId => this.editor.selectedElementId.set(newId)
    );
  }

  deleteAreaSelection(): void {
    const p = this.editor.currentPage();
    if (p) this.editor.areaSelectionService.deleteArea(this.editor.elements, p);
  }

  cutAreaSelection(): void {
    const p = this.editor.currentPage();
    if (p) this.editor.areaSelectionService.cut(this.editor.elements, p);
  }

  copyAreaSelection(): void {
    this.editor.areaSelectionService.copy();
  }

  pasteAreaSelection(): void {
    const p = this.editor.currentPage();
    if (p) {
      this.editor.areaSelectionService.paste(this.editor.elements, p, newId => this.editor.selectedElementId.set(newId));
    }
  }

  duplicateAreaSelection(): void {
    const p = this.editor.currentPage();
    if (p) {
      this.editor.areaSelectionService.duplicate(this.editor.elements, p, newId => this.editor.selectedElementId.set(newId));
    }
  }

  nudgeSelectedElement(dx: number, dy: number): void {
    const id = this.editor.selectedElementId();
    if (!id) return;
    const existing = this.editor.elements().find(el => el.id === id);
    if (!existing) return;

    const prevX = existing.xPt;
    const prevY = existing.yPt;
    const nextX = Math.round(prevX + dx);
    const nextY = Math.round(prevY + dy);

    this.editor.history.execute({
      description: 'Nudge Element',
      execute: () => {
        this.editor.elements.update(list =>
          list.map(el => (el.id === id ? { ...el, xPt: nextX, yPt: nextY } : el))
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(el => (el.id === id ? { ...el, xPt: prevX, yPt: prevY } : el))
        );
      }
    });
  }
}
