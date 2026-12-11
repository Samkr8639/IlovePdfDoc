import { EditElement, TextEditElement } from '../models/document-model';
import { Command } from '../services/command-history';
import { unwrapHtml, unwrapText } from '../utils/reflow';
import type { EditPdfComponent } from '../edit-pdf.component';

/** Text editing and formatting. */
export class TextStyleController {
  constructor(private readonly editor: EditPdfComponent) {}

  onTextareaMouseDown(event: MouseEvent, el: EditElement): void {
    event.stopPropagation();
    if (this.editor.activeTool() === 'select' && this.editor.selection.isToggleClick(event)) {
      event.preventDefault();
      this.editor.selection.toggleSelection(el);
      return;
    }
    this.editor.selection.selectElement(el, event);
  }

  onTextareaSelectionChange(el: EditElement): void {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      this.editor.savedTextRange = sel.getRangeAt(0).cloneRange();
      this.editor.savedTextElementId = el.id;

      const range = sel.getRangeAt(0);
      let parent: Node | null = range.commonAncestorContainer;
      if (parent && parent.nodeType === Node.TEXT_NODE) parent = parent.parentElement;
      const anchor = (parent as HTMLElement)?.closest?.('a');
      if (anchor) {
        this.editor.isTextLinked.set(true);
        const href = anchor.getAttribute('href');
        if (href) this.editor.textLinkUrl.set(href);
      } else {
        this.editor.isTextLinked.set(false);
      }
    }
  }

  // Text Property Updaters
  updateTextProperty(field: keyof TextEditElement, value: any): void {
    const el = this.editor.selectedElement();
    if (!el || el.type !== 'text') return;

    const textEl = el as TextEditElement;
    const oldVal = textEl[field];

    const cmd: Command = {
      description: `Change text ${field}`,
      execute: () => {
        if (textEl.isPageTextLine) {
          textEl.isEdited = true;
          this.editor.painting.whiteoutOriginalTextOnCanvas(textEl);
        }
        this.editor.elements.update(list =>
          list.map(e => (e.id === textEl.id ? { ...e, [field]: value, ...(textEl.isPageTextLine ? { isEdited: true } : {}) } : e))
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e => (e.id === textEl.id ? { ...e, [field]: oldVal } : e))
        );
      }
    };

    this.editor.history.execute(cmd);
  }

  setTextFont(font: string): void {
    this.editor.textFont.set(font);
    this.updateTextProperty('fontFamily', font);
  }

  setTextSize(size: number): void {
    this.editor.textSize.set(size);
    this.updateTextProperty('fontSizePt', size);
  }

  setTextAlign(align: 'left' | 'center' | 'right'): void {
    this.editor.textAlign.set(align);
    this.updateTextProperty('align', align);
  }

  resolveColorToCss(colorStr?: string): string {
    if (!colorStr) return '#14213D';
    const colorMap: Record<string, string> = {
      'var(--pt-navy)': '#14213D',
      'var(--pt-navy-deep)': '#0D1629',
      'var(--pt-teal-700)': '#0F766E',
      'var(--pt-teal-800)': '#0B5D57',
      'var(--pt-teal-600)': '#14B8A6',
      'var(--pt-coral)': '#E05D44',
      'var(--pt-amber)': '#FACC15',
      'var(--pt-surface-white)': '#FFFFFF'
    };
    if (colorMap[colorStr]) return colorMap[colorStr];
    return colorStr;
  }

  private restoreTextSelection(el: TextEditElement): { hasSelection: boolean; activeEl: HTMLElement | null } {
    const res = this.editor.textFormatting.restoreTextSelection(el, this.editor.savedTextRange);
    return { hasSelection: res.hasSelection, activeEl: res.activeEl };
  }

  private commitInlineTextFormatting(
    description: string,
    el: TextEditElement,
    oldHtml: string | undefined,
    oldText: string,
    oldEdited: boolean | undefined
  ): void {
    const newHtml = el.html;
    const newText = el.text;
    const newEdited = el.isPageTextLine ? true : el.isEdited;
    this.editor.history.execute({
      description,
      execute: () => {
        if (el.isPageTextLine) {
          el.isEdited = true;
          this.editor.painting.whiteoutOriginalTextOnCanvas(el);
        }
        this.editor.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({ ...e, html: newHtml, text: newText, ...(newEdited !== undefined ? { isEdited: newEdited } : {}) } as TextEditElement)
              : e
          )
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({ ...e, html: oldHtml, text: oldText, ...(el.isPageTextLine ? { isEdited: oldEdited } : {}) } as TextEditElement)
              : e
          )
        );
      }
    });
  }

  toggleTextBold(): void {
    const el = this.editor.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const res = this.editor.textFormatting.applyInlineFormatting('bold', el, this.editor.savedTextRange);
    if (res.handled) {
      this.editor.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Toggle Inline Bold', el, oldHtml, oldText, oldEdited);
      return;
    }

    const next = !this.editor.isTextBold();
    this.editor.isTextBold.set(next);
    this.updateTextProperty('bold', next);
  }

  toggleTextItalic(): void {
    const el = this.editor.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const res = this.editor.textFormatting.applyInlineFormatting('italic', el, this.editor.savedTextRange);
    if (res.handled) {
      this.editor.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Toggle Inline Italic', el, oldHtml, oldText, oldEdited);
      return;
    }

    const next = !this.editor.isTextItalic();
    this.editor.isTextItalic.set(next);
    this.updateTextProperty('italic', next);
  }

  toggleTextUnderline(): void {
    const el = this.editor.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const res = this.editor.textFormatting.applyInlineFormatting('underline', el, this.editor.savedTextRange);
    if (res.handled) {
      this.editor.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Toggle Inline Underline', el, oldHtml, oldText, oldEdited);
      return;
    }

    const next = !this.editor.isTextUnderline();
    this.editor.isTextUnderline.set(next);
    this.updateTextProperty('underline', next);
  }

  toggleTextStrikeout(): void {
    const el = this.editor.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const res = this.editor.textFormatting.applyInlineFormatting('strikeThrough', el, this.editor.savedTextRange);
    if (res.handled) {
      this.editor.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Toggle Inline Strikeout', el, oldHtml, oldText, oldEdited);
      return;
    }

    const next = !this.editor.isTextStrikeout();
    this.editor.isTextStrikeout.set(next);
    this.updateTextProperty('strikeout', next);
  }

  toggleTextLinkInput(): void {
    const el = this.editor.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const existingUrl = this.editor.textFormatting.detectLinkUrl(el, this.editor.savedTextRange);
    if (existingUrl) {
      this.editor.textLinkUrl.set(existingUrl);
      this.editor.isTextLinked.set(true);
    } else {
      if (!this.editor.textLinkUrl() || !this.editor.textLinkUrl().startsWith('http')) {
        this.editor.textLinkUrl.set('https://');
      }
      this.editor.isTextLinked.set(false);
    }

    this.editor.showTextLinkInput.update(v => !v);
  }

  closeTextLinkInput(): void {
    this.editor.showTextLinkInput.set(false);
  }

  applyTextLink(inputUrl?: string): void {
    const el = this.editor.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const targetUrl = (inputUrl !== undefined ? inputUrl : this.editor.textLinkUrl()).trim();
    if (!targetUrl || targetUrl === 'https://' || targetUrl === 'http://') {
      this.removeTextLink();
      return;
    }

    const formattedUrl = this.editor.textFormatting.formatUrl(targetUrl);
    this.editor.textLinkUrl.set(formattedUrl);

    const oldHtml = el.html || el.text;
    const oldText = el.text;
    const oldLinkUrl = el.linkUrl;

    const res = this.editor.textFormatting.applyLink(el, formattedUrl, this.editor.savedTextRange);
    this.editor.savedTextRange = res.updatedRange;

    this.editor.isTextLinked.set(true);
    this.editor.showTextLinkInput.set(false);

    const newHtml = el.html;
    const newText = el.text;
    const newLinkUrl = el.linkUrl;

    const cmd: Command = {
      description: 'Embed Link in Text',
      execute: () => {
        this.editor.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({
                ...e,
                html: newHtml,
                text: newText,
                linkUrl: newLinkUrl,
                isEdited: el.isPageTextLine ? true : (e as TextEditElement).isEdited
              } as TextEditElement)
              : e
          )
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({
                ...e,
                html: oldHtml,
                text: oldText,
                linkUrl: oldLinkUrl
              } as TextEditElement)
              : e
          )
        );
      }
    };
    this.editor.history.execute(cmd);
    this.editor.elements.update(list => [...list]);
  }

  removeTextLink(): void {
    const el = this.editor.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html || el.text;
    const oldText = el.text;
    const oldLinkUrl = el.linkUrl;

    const res = this.editor.textFormatting.removeLink(el, this.editor.savedTextRange);
    this.editor.savedTextRange = res.updatedRange;

    this.editor.isTextLinked.set(false);
    this.editor.showTextLinkInput.set(false);

    const newHtml = el.html;
    const newText = el.text;

    const cmd: Command = {
      description: 'Remove Link from Text',
      execute: () => {
        this.editor.elements.update(list =>
          list.map(e => {
            if (e.id === el.id) {
              const updated = { ...e, html: newHtml, text: newText };
              delete (updated as TextEditElement).linkUrl;
              return updated as TextEditElement;
            }
            return e;
          })
        );
      },
      undo: () => {
        this.editor.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({
                ...e,
                html: oldHtml,
                text: oldText,
                linkUrl: oldLinkUrl
              } as TextEditElement)
              : e
          )
        );
      }
    };
    this.editor.history.execute(cmd);
    this.editor.elements.update(list => [...list]);
  }

  setTextColor(color: string): void {
    this.editor.textColor.set(color);
    if (color && !color.startsWith('var(')) {
      this.editor.textCustomColor.set(color);
    }
    const el = this.editor.selectedElement() as TextEditElement;
    if (!el || el.type !== 'text') return;

    const oldHtml = el.html;
    const oldText = el.text;
    const oldEdited = el.isEdited;
    const cssColor = this.resolveColorToCss(color);
    const res = this.editor.textFormatting.applyInlineColor(cssColor, el, this.editor.savedTextRange);
    if (res.handled) {
      this.editor.savedTextRange = res.updatedRange;
      this.commitInlineTextFormatting('Change Inline Text Color', el, oldHtml, oldText, oldEdited);
      return;
    }

    this.updateTextProperty('color', color);
  }

  /** Turns the selected paragraph's fixed lines into text that wraps to the box width. */
  reflowSelectedParagraph(): void {
    // A focused box is never rewritten, and not every browser moves focus to a clicked button.
    (document.activeElement as HTMLElement | null)?.blur();
    const el = this.editor.selectedElement() as TextEditElement | null | undefined;
    if (!el || !this.editor.canReflow()) return;
    const before = { text: el.text, html: el.html, isEdited: el.isEdited, reflow: el.reflow };
    const after = {
      text: unwrapText(el.text ?? ''),
      html: el.html ? unwrapHtml(el.html) : el.html,
      isEdited: true,
      reflow: true
    };
    const set = (values: typeof before) =>
      this.editor.elements.update(list => list.map(e => (e.id === el.id ? ({ ...e, ...values } as TextEditElement) : e)));
    this.editor.history.execute({ description: 'Reflow paragraph', execute: () => set(after), undo: () => set(before) });
  }

  onTextContentChange(el: TextEditElement, val: string | { html: string; text: string }): void {
    const oldText = el.text;
    const oldHtml = el.html;
    const oldEdited = el.isEdited;
    const nextText = typeof val === 'string' ? val : (val?.text ?? el.text);
    const nextHtml = typeof val === 'string' ? el.html : (val?.html ?? el.html);

    if (nextText === oldText && nextHtml === oldHtml) {
      return;
    }

    const nextEdited = el.isPageTextLine
      ? (el.originalText === undefined || nextText !== el.originalText ? true : oldEdited)
      : oldEdited;

    this.editor.history.execute({
      description: 'Edit Text Content',
      execute: () => {
        el.text = nextText;
        el.html = nextHtml;
        if (nextEdited !== undefined) el.isEdited = nextEdited;
        if (el.isPageTextLine && el.isEdited) {
          this.editor.painting.whiteoutOriginalTextOnCanvas(el);
        }
        this.editor.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({ ...e, text: nextText, html: nextHtml, ...(nextEdited !== undefined ? { isEdited: nextEdited } : {}) } as TextEditElement)
              : e
          )
        );
      },
      undo: () => {
        el.text = oldText;
        el.html = oldHtml;
        el.isEdited = oldEdited;
        this.editor.elements.update(list =>
          list.map(e =>
            e.id === el.id
              ? ({ ...e, text: oldText, html: oldHtml, ...(el.isPageTextLine ? { isEdited: oldEdited } : {}) } as TextEditElement)
              : e
          )
        );
      }
    });
  }
}
