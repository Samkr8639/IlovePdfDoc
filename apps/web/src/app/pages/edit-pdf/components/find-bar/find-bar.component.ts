import { AfterViewInit, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';

/** Floating find & replace bar for the PDF editor. */
@Component({
  selector: 'app-find-bar',
  standalone: true,
  template: `
    <div class="find-bar" role="search" aria-label="Find and replace in document" (keydown.escape)="close.emit()">
      <div class="find-header">
        <span class="find-title">Find &amp; replace</span>
        <button type="button" class="find-icon-btn" (click)="close.emit()" aria-label="Close find" title="Close (Esc)">✕</button>
      </div>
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
      </div>
      <div class="find-row find-options">
        <button type="button" class="find-btn" [class.on]="matchCase()" [attr.aria-pressed]="matchCase()"
          (click)="matchCaseChange.emit(!matchCase())" title="Only match the same capital and small letters">Match case</button>
        <button type="button" class="find-btn" [class.on]="wholeWord()" [attr.aria-pressed]="wholeWord()"
          (click)="wholeWordChange.emit(!wholeWord())" title="Skip matches inside longer words">Whole word</button>
        <button type="button" class="find-btn" [class.on]="showReplace()" (click)="showReplace.set(!showReplace())"
          [attr.aria-expanded]="showReplace()">Replace…</button>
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
    :host { position: absolute; top: 12px; right: 16px; z-index: 30; width: min(380px, calc(100% - 32px)); }
    .find-bar { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px;
      background: var(--color-eggshell, #fdfcfc); border: 1px solid var(--color-stone, #ebe8e4); border-radius: 20px;
      box-shadow: var(--shadow-subtle); font-family: var(--font-inter, Inter, sans-serif); }
    .find-header, .find-row { display: flex; align-items: center; gap: 6px; }
    .find-header { justify-content: space-between; }
    .find-title { font-size: 14px; font-weight: 500; color: var(--color-ink, #000); }
    .find-options { flex-wrap: wrap; }
    .find-input { flex: 1; min-width: 0; padding: 7px 10px; border: 1px solid var(--color-btn-border, #e5e5e5);
      border-radius: 4px; background: var(--color-eggshell, #fdfcfc); font-size: 14px; }
    .find-input:focus-visible, .find-btn:focus-visible, .find-icon-btn:focus-visible {
      outline: 2px solid var(--color-ink, #000); outline-offset: 2px; }
    .find-count { font-family: var(--font-geist-mono, monospace); font-size: 12px; color: var(--color-smoke, #777169);
      white-space: nowrap; }
    .find-icon-btn { border: 1px solid transparent; background: transparent; border-radius: 9999px;
      min-width: 30px; height: 30px; cursor: pointer; color: var(--color-ink, #000); }
    .find-icon-btn:hover:not(:disabled) { background: var(--color-warm-taupe, #f5f3f1); }
    .find-icon-btn:disabled { opacity: .4; cursor: default; }
    .find-btn { border: 1px solid var(--color-btn-border, #e5e5e5); background: var(--color-eggshell, #fdfcfc);
      color: var(--color-ink, #000); border-radius: 9999px; padding: 6px 12px; font-size: 13px; font-weight: 500;
      white-space: nowrap; cursor: pointer; }
    .find-btn:hover:not(:disabled) { background: var(--color-warm-taupe, #f5f3f1); border-color: var(--color-ink, #000); }
    .find-btn.on, .find-btn.primary { background: var(--color-ink, #000); border-color: var(--color-ink, #000);
      color: var(--color-eggshell, #fdfcfc); }
    .find-btn.on:hover:not(:disabled), .find-btn.primary:hover:not(:disabled) { background: #24211e; }
    .find-btn:disabled { opacity: .45; cursor: default; }
    .find-hint { margin: 0; font-size: 12px; color: var(--color-smoke, #777169); }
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
