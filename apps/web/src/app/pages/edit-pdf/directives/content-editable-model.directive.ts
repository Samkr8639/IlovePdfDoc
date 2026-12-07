import {
  Directive,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges
} from '@angular/core';
import { escapeHtmlText, sanitizeRichTextHtml } from '../utils/rich-text-sanitizer';

@Directive({
  selector: '[appContentEditableModel]',
  standalone: true
})
export class ContentEditableModelDirective implements OnChanges {
  @Input('appContentEditableModel') model: { html?: string; text: string } | null = null;
  @Output() contentChange = new EventEmitter<{ html: string; text: string }>();

  constructor(private el: ElementRef<HTMLElement>) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (
      typeof document !== 'undefined' &&
      (document.activeElement === this.el.nativeElement ||
        this.el.nativeElement.contains(document.activeElement))
    ) {
      return; // Do not overwrite DOM while user is actively typing inside
    }
    const targetHtml = this.model?.html
      ? sanitizeRichTextHtml(this.model.html)
      : (this.model?.text ? escapeHtmlText(this.model.text).replace(/\n/g, '<br>') : '');
    if (this.el.nativeElement.innerHTML !== targetHtml) {
      this.el.nativeElement.innerHTML = targetHtml;
    }
  }

  @HostListener('paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    const clipboardData = event.clipboardData;
    if (!clipboardData) return;
    event.preventDefault();
    const rawHtml = clipboardData.getData('text/html');
    const cleanText = clipboardData.getData('text/plain');
    if (rawHtml && typeof document.execCommand === 'function') {
      const sanitized = sanitizeRichTextHtml(rawHtml);
      document.execCommand('insertHTML', false, sanitized);
    } else if (cleanText && typeof document.execCommand === 'function') {
      document.execCommand('insertText', false, cleanText);
    }
    this.onInput();
  }

  @HostListener('input')
  onInput(): void {
    const cleanHtml = sanitizeRichTextHtml(this.el.nativeElement.innerHTML);
    if (cleanHtml !== this.el.nativeElement.innerHTML) {
      this.el.nativeElement.innerHTML = cleanHtml;
    }
    this.contentChange.emit({
      html: cleanHtml,
      text: this.el.nativeElement.innerText
    });
  }

  @HostListener('blur')
  onBlur(): void {
    const cleanHtml = sanitizeRichTextHtml(this.el.nativeElement.innerHTML);
    if (cleanHtml !== this.el.nativeElement.innerHTML) {
      this.el.nativeElement.innerHTML = cleanHtml;
    }
    this.contentChange.emit({
      html: cleanHtml,
      text: this.el.nativeElement.innerText
    });
  }
}

