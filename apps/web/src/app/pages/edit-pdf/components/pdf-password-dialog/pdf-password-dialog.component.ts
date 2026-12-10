import { AfterViewInit, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';

/**
 * Asks for the password of a protected PDF. The password is only used in the browser to
 * decrypt the file; it is never sent anywhere.
 */
@Component({
  selector: 'app-pdf-password-dialog',
  standalone: true,
  template: `
    <div class="pw-backdrop" (click)="cancel.emit()">
      <form
        class="pw-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pw-title"
        aria-describedby="pw-desc"
        (click)="$event.stopPropagation()"
        (keydown.escape)="cancel.emit()"
        (submit)="onSubmit($event)">
        <div class="pw-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <h2 id="pw-title" class="pw-title">This PDF is password-protected</h2>
        <p id="pw-desc" class="pw-desc">
          Enter the password to open <strong>{{ fileName() }}</strong>. It is used only in your browser
          to unlock the file and is never uploaded.
        </p>

        <label class="pw-label" for="pdf-password-input">Password</label>
        <div class="pw-field">
          <input
            #pwInput
            id="pdf-password-input"
            [type]="reveal() ? 'text' : 'password'"
            autocomplete="current-password"
            [attr.aria-invalid]="!!error()"
            [attr.aria-describedby]="error() ? 'pw-error' : null"
            [disabled]="busy()"
            (input)="value.set(pwInput.value)" />
          <button type="button" class="pw-reveal" (click)="reveal.set(!reveal())"
            [attr.aria-label]="reveal() ? 'Hide password' : 'Show password'">{{ reveal() ? 'Hide' : 'Show' }}</button>
        </div>
        @if (error()) {
          <p id="pw-error" class="pw-error" role="alert">{{ error() }}</p>
        }

        <div class="pw-actions">
          <button type="button" class="pw-btn secondary" (click)="cancel.emit()" [disabled]="busy()">Cancel</button>
          <button type="submit" class="pw-btn primary" [disabled]="busy() || !value()">
            {{ busy() ? 'Unlocking…' : 'Unlock PDF' }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .pw-backdrop { position: fixed; inset: 0; background: rgba(13, 22, 41, 0.45); display: flex;
      align-items: center; justify-content: center; z-index: 1000; padding: 16px; }
    .pw-dialog { background: var(--pt-surface-white, #fff); border-radius: 14px; padding: 24px;
      width: min(420px, 100%); box-shadow: 0 20px 50px rgba(13, 22, 41, 0.25); font-family: var(--font-body, Inter, sans-serif); }
    .pw-icon { width: 40px; height: 40px; border-radius: 10px; display: grid; place-items: center;
      background: var(--pt-teal-50, #e6f5f3); color: var(--pt-teal-700, #0f766e); margin-bottom: 12px; }
    .pw-title { font-size: 18px; margin: 0 0 6px; color: var(--pt-navy, #14213d); }
    .pw-desc { font-size: 14px; color: var(--pt-text-body, #374151); margin: 0 0 16px; line-height: 1.45; }
    .pw-label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: var(--pt-navy, #14213d); }
    .pw-field { display: flex; gap: 8px; }
    .pw-field input { flex: 1; padding: 10px 12px; border-radius: 8px; border: 1px solid #d1d5db; font-size: 15px; }
    .pw-field input:focus { outline: 2px solid var(--pt-teal-700, #0f766e); outline-offset: 1px; }
    .pw-field input[aria-invalid='true'] { border-color: var(--pt-coral, #e05d44); }
    .pw-reveal { border: 1px solid #d1d5db; background: transparent; border-radius: 8px; padding: 0 12px; cursor: pointer; }
    .pw-error { color: var(--pt-coral, #e05d44); font-size: 13px; margin: 8px 0 0; }
    .pw-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
    .pw-btn { border-radius: 8px; padding: 10px 16px; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
    .pw-btn.primary { background: var(--pt-navy, #14213d); color: #fff; }
    .pw-btn.primary:disabled { opacity: 0.5; cursor: not-allowed; }
    .pw-btn.secondary { background: transparent; border-color: #d1d5db; color: var(--pt-navy, #14213d); }
  `]
})
export class PdfPasswordDialogComponent implements AfterViewInit {
  readonly fileName = input<string>('');
  readonly error = input<string | null>(null);
  readonly busy = input<boolean>(false);

  readonly submitPassword = output<string>();
  readonly cancel = output<void>();

  readonly value = signal('');
  readonly reveal = signal(false);
  private readonly pwInput = viewChild<ElementRef<HTMLInputElement>>('pwInput');

  ngAfterViewInit(): void {
    setTimeout(() => this.pwInput()?.nativeElement.focus(), 0);
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    if (this.value() && !this.busy()) this.submitPassword.emit(this.value());
  }
}
