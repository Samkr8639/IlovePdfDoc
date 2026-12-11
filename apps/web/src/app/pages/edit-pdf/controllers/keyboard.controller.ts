
import type { EditPdfComponent } from '../edit-pdf.component';

/** Keyboard shortcuts. */
export class KeyboardController {
  constructor(private readonly editor: EditPdfComponent) {}

  onKeydown(event: KeyboardEvent): void {
    if (this.editor.exportResult()) return;
    const target = event.target as HTMLElement | null;
    const isEditingText =
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable ||
        Boolean(target.closest?.('[contenteditable="true"]')) ||
        Boolean(target.closest?.('.canvas-text-area')));

    const keyLower = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && keyLower === 'a' && !isEditingText && this.editor.viewMode() === 'editor') {
      event.preventDefault();
      this.editor.selection.selectAllOnPage();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && keyLower === 'f' && this.editor.viewMode() === 'editor') {
      event.preventDefault();
      this.editor.find.show();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && (keyLower === 'z' || keyLower === 'y')) {
      if (isEditingText) {
        return; // Allow native undo/redo in text fields
      }
      const isRedo = (keyLower === 'z' && event.shiftKey) || keyLower === 'y';
      if (isRedo) {
        if (this.editor.history.canRedo()) {
          event.preventDefault();
          this.editor.history.redo();
        }
      } else {
        if (this.editor.history.canUndo()) {
          event.preventDefault();
          this.editor.history.undo();
        }
      }
      return;
    } else if (event.key === 'PageDown' || (event.altKey && event.key === 'ArrowDown')) {
      const target = event.target as HTMLElement;
      if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && !target.isContentEditable) {
        event.preventDefault();
        this.editor.viewport.nextPage();
      }
    } else if (event.key === 'PageUp' || (event.altKey && event.key === 'ArrowUp')) {
      const target = event.target as HTMLElement;
      if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && !target.isContentEditable) {
        event.preventDefault();
        this.editor.viewport.prevPage();
      }
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText) {
        if (this.editor.areaSelectionService.hasSelection()) {
          event.preventDefault();
          this.editor.selection.deleteAreaSelection();
        } else if (this.editor.selectedElementId()) {
          event.preventDefault();
          this.editor.selection.deleteSelection();
        }
      }
    } else if (event.key === 'Escape') {
      if (this.editor.areaSelectionService.hasSelection()) {
        this.editor.areaSelectionService.clearSelection();
      } else if (this.editor.draftPolygonPoints().length > 0) {
        this.editor.shapes.cancelPolygonShape();
      } else if (this.editor.activeTool() !== null) {
        this.editor.pointer.selectTool(this.editor.activeTool()!);
      } else if (this.editor.selectedElementId()) {
        this.editor.selectedElementId.set(null);
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.editor.areaSelectionService.hasSelection()) {
        event.preventDefault();
        this.editor.selection.copyAreaSelection();
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.editor.areaSelectionService.canPaste()) {
        event.preventDefault();
        this.editor.selection.pasteAreaSelection();
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'x') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.editor.areaSelectionService.hasSelection()) {
        event.preventDefault();
        this.editor.selection.cutAreaSelection();
      }
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.editor.areaSelectionService.hasSelection()) {
        event.preventDefault();
        this.editor.selection.duplicateAreaSelection();
      }
    } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      const target = event.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest?.('[contenteditable="true"]')) ||
          Boolean(target.closest?.('.canvas-text-area')));

      if (!isEditingText && this.editor.currentPage()) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        let dx = 0;
        let dy = 0;
        if (event.key === 'ArrowUp') dy = step;
        if (event.key === 'ArrowDown') dy = -step;
        if (event.key === 'ArrowLeft') dx = -step;
        if (event.key === 'ArrowRight') dx = step;

        if (this.editor.areaSelectionService.hasSelection()) {
          this.editor.areaSelectionService.nudge(dx, dy, this.editor.currentPage()!);
        } else if (this.editor.selectedIds().size > 1) {
          this.editor.selection.nudgeSelection(dx, dy);
        } else if (this.editor.selectedElementId()) {
          this.editor.selection.nudgeSelectedElement(dx, dy);
        }
      }
    }
  }
}
