import { AfterViewInit, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';

/** Floating find & replace bar for the PDF editor. */
@Component({
  selector: 'app-find-bar',
  standalone: true,
  template: `
    <div class="find-bar" role="search" aria-label="Find and replace in document" (keydown.escape)="close.emit()">
      <div class="find-row">
        <input #findInput class="find-input" type="search" placeholder="Find in document"
          aria-label="Find text" [value]="query()"
          (input)="queryChange.emit(findInput.value)"
          (keydown.enter)="onFindEnter($event)" />
        <span class="find-count" aria-live="polite">
          @if (searching()) { Searching… }
          @else if (query()) { {{ total() ? current() + 1 : 0 }} of {{ total() }} }
        </span>
        <button type="button" class="find-icon-btn" (click)="prev.emit()" [disabled]="!total()" aria-label="Previous match" title="Previous (Shift+Enter)">↑</button>
        <button type="button" class="find-icon-btn" (click)="next.emit()" [disabled]="!total()" aria-label="Next match" title="Next (Enter)">↓</button>
        <button type="button" class="find-toggle" [class.on]="matchCase()" [attr.aria-pressed]="matchCase()"
          (click)="matchCaseChange.emit(!matchCase())" title="Match case">Aa</button>
        <button type="button" class="find-toggle" [class.on]="wholeWord()" [attr.aria-pressed]="wholeWord()"
          (click)="wholeWordChange.emit(!wholeWord())" title="Whole word"><u>ab</u></button>
        <button type="button" class="find-icon-btn" (click)="showReplace.set(!showReplace())"
          [attr.aria-expanded]="showReplace()" aria-label="Toggle replace" title="Replace">⇄</button>
        <button type="button" class="find-icon-btn" (click)="close.emit()" aria-label="Close find" title="Close (Esc)">✕</button>
      </div>
      @if (showReplace()) {
        <div class="find-row">
          <input #replaceInput class="find-input" type="text" placeholder="Replace with" aria-label="Replacement text"
            [value]="replacement()" (input)="replacementChange.emit(replaceInput.value)"
            (keydown.enter)="$event.preventDefault(); replaceOne.emit()" />
          <button type="button" class="find-btn" (click)="replaceOne.emit()" [disabled]="!total()">Replace</button>
          <button type="button" class="find-btn primary" (click)="replaceAll.emit()" [disabled]="!total()">Replace all</button>
        </div>
        <p class="find-hint">Replacing edits the real text in the PDF (original font and colour are kept where possible). Undo with Ctrl+Z.</p>
      }
    </div>
  `,
  styles: [`
    :host { display: block; position: sticky; top: 8px; z-index: 30; height: 0; overflow: visible; }
    .find-bar { margin: 0 auto; width: min(620px, calc(100% - 24px));
      background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; box-shadow: 0 10px 25px -8px rgba(13,22,41,.25);
      padding: 8px; display: flex; flex-direction: column; gap: 6px; }
    .find-row { display: flex; align-items: center; gap: 6px; }
    .find-input { flex: 1; min-width: 0; padding: 7px 10px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 14px; }
    .find-input:focus { outline: 2px solid var(--pt-teal-700, #0f766e); outline-offset: 1px; }
    .find-count { font-size: 12px; color: var(--pt-muted, #4b5563); min-width: 64px; text-align: center; white-space: nowrap; }
    .find-icon-btn, .find-toggle { border: 1px solid transparent; background: transparent; border-radius: 6px;
      min-width: 30px; height: 30px; cursor: pointer; color: var(--pt-navy, #14213d); font-weight: 600; }
    .find-icon-btn:hover, .find-toggle:hover { background: #f3f4f6; }
    .find-icon-btn:disabled { opacity: .4; cursor: default; }
    .find-toggle.on { background: var(--pt-teal-50, #e6f5f3); border-color: var(--pt-teal-700, #0f766e); }
    .find-btn { border: 1px solid #d1d5db; background: #fff; border-radius: 8px; padding: 6px 12px; font-weight: 600; cursor: pointer; }
    .find-btn.primary { background: var(--pt-navy, #14213d); border-color: var(--pt-navy, #14213d); color: #fff; }
    .find-btn:disabled { opacity: .45; cursor: default; }
    .find-hint { margin: 0; font-size: 12px; color: var(--pt-muted, #4b5563); }
  `]
})
export class FindBarComponent implements AfterViewInit {
  readonly query = input('');
  readonly replacement = input('');
  readonly total = input(0);
  readonly current = input(0);
  readonly searching = input(false);
  readonly matchCase = input(false);
  readonly wholeWord = input(false);

  readonly queryChange = output<string>();
  readonly replacementChange = output<string>();
  readonly matchCaseChange = output<boolean>();
  readonly wholeWordChange = output<boolean>();
  readonly next = output<void>();
  readonly prev = output<void>();
  readonly replaceOne = output<void>();
  readonly replaceAll = output<void>();
  readonly close = output<void>();

  readonly showReplace = signal(false);
  private readonly findInput = viewChild<ElementRef<HTMLInputElement>>('findInput');

  ngAfterViewInit(): void {
    this.focus();
  }

  onFindEnter(event: Event): void {
    event.preventDefault();
    if ((event as KeyboardEvent).shiftKey) this.prev.emit();
    else this.next.emit();
  }

  focus(): void {
    setTimeout(() => {
      const el = this.findInput()?.nativeElement;
      el?.focus();
      el?.select();
    }, 0);
  }
}
