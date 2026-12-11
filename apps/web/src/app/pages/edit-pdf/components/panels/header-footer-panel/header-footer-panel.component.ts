import { Component, input, output, signal } from '@angular/core';
import { HeaderFooterSettings } from '../../../utils/header-footer';

@Component({
  selector: 'app-header-footer-panel',
  standalone: true,
  template: `
    <div class="section-badge-title">HEADER &amp; FOOTER</div>
    <div class="property-panel-card">
      <p class="property-tip">
        Add a line to the top or bottom of every page. Write {{ '{page}' }} for the page number and
        {{ '{total}' }} for the page count.
      </p>
      <label class="hf-field">
        <span class="property-tip">Header</span>
        <input type="text" [value]="header()" (input)="header.set($any($event.target).value)" />
      </label>
      <label class="hf-field">
        <span class="property-tip">Footer</span>
        <input type="text" [value]="footer()" (input)="footer.set($any($event.target).value)" />
      </label>
      <label class="hf-field">
        <span class="property-tip">Alignment</span>
        <select (change)="align.set($any($event.target).value)">
          <option value="left">Left</option>
          <option value="center" selected>Centre</option>
          <option value="right">Right</option>
        </select>
      </label>
      <button type="button" class="btn-action-primary" [disabled]="!header().trim() && !footer().trim()"
        (click)="apply.emit({ header: header(), footer: footer(), align: align() })">Add to all pages</button>
      <div class="element-action-buttons">
        <button type="button" class="btn-outline-sm" [disabled]="!hasLines()" (click)="remove.emit()">Remove</button>
      </div>
    </div>
  `,
  styles: `
    .hf-field { display: flex; flex-direction: column; gap: 4px; }
    .hf-field input, .hf-field select { width: 100%; box-sizing: border-box; padding: 7px 10px; font-size: 14px;
      border: 1px solid var(--color-btn-border, #e5e5e5); border-radius: var(--radius-inputs, 4px);
      background: var(--color-eggshell, #fdfcfc); color: var(--color-ink, #000); }
    .hf-field input:focus-visible, .hf-field select:focus-visible { outline: 2px solid var(--color-ink, #000);
      outline-offset: 2px; }
    button:disabled { opacity: .45; cursor: default; }
  `
})
export class HeaderFooterPanelComponent {
  readonly hasLines = input(false);

  readonly apply = output<HeaderFooterSettings>();
  readonly remove = output<void>();

  readonly header = signal('');
  readonly footer = signal('');
  readonly align = signal<HeaderFooterSettings['align']>('center');
}
