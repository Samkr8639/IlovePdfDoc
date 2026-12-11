import { Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { EditToolType } from '../../models/document-model';

@Component({
  selector: 'app-tools-grid',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="sidebar-section">
      <div class="section-badge-title">TOOLS</div>
      <div class="tools-grid" role="toolbar" aria-label="PDF editing tools">
        <!-- 1. Select -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'select'"
          [attr.aria-pressed]="activeTool() === 'select'"
          aria-label="Select tool"
          (click)="selectTool.emit('select')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="3 3 10 21 13 13 21 10 3 3" />
          </svg>
          <span class="tool-tile-name">Select</span>
        </button>

        <!-- 2. Text -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'text'"
          [attr.aria-pressed]="activeTool() === 'text'"
          aria-label="Text tool"
          (click)="selectTool.emit('text')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="4 7 4 4 20 4 20 7" />
            <line x1="9" y1="20" x2="15" y2="20" />
            <line x1="12" y1="4" x2="12" y2="20" />
          </svg>
          <span class="tool-tile-name">Text</span>
        </button>

        <!-- 3. Image -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'image'"
          [attr.aria-pressed]="activeTool() === 'image'"
          aria-label="Image tool"
          (click)="selectTool.emit('image')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
          <span class="tool-tile-name">Image</span>
        </button>

        <!-- 4. Draw -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'draw'"
          [attr.aria-pressed]="activeTool() === 'draw'"
          aria-label="Draw tool"
          (click)="selectTool.emit('draw')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 19l7-7 3 3-7 7-3-3z" />
            <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
            <path d="M2 2l7.586 7.586" />
            <circle cx="11" cy="11" r="2" />
          </svg>
          <span class="tool-tile-name">Draw</span>
        </button>

        <!-- 5. Shapes -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'shapes'"
          [attr.aria-pressed]="activeTool() === 'shapes'"
          aria-label="Shapes tool"
          (click)="selectTool.emit('shapes')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" />
          </svg>
          <span class="tool-tile-name">Shapes</span>
        </button>

        <!-- 6. Highlight -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'highlight'"
          [attr.aria-pressed]="activeTool() === 'highlight'"
          aria-label="Highlight tool"
          (click)="selectTool.emit('highlight')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m9 11-6 6v3h3l6-6" />
            <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
          </svg>
          <span class="tool-tile-name">Highlight</span>
        </button>

        <!-- 7. Whiteout -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'whiteout'"
          [attr.aria-pressed]="activeTool() === 'whiteout'"
          aria-label="Whiteout tool"
          (click)="selectTool.emit('whiteout')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
            <path d="M22 21H7" />
            <path d="m5 11 9 9" />
          </svg>
          <span class="tool-tile-name">Whiteout</span>
        </button>

        <!-- 7b. Redact -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'redact'"
          [attr.aria-pressed]="activeTool() === 'redact'"
          aria-label="Redact tool: permanently remove sensitive content"
          (click)="selectTool.emit('redact')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
            <rect x="8" y="10" width="8" height="4" fill="currentColor" />
          </svg>
          <span class="tool-tile-name">Redact</span>
        </button>

        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'crop'"
          [attr.aria-pressed]="activeTool() === 'crop'"
          aria-label="Crop tool: trim page edges"
          (click)="selectTool.emit('crop')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 2v14a2 2 0 0 0 2 2h14" />
            <path d="M18 22V8a2 2 0 0 0-2-2H2" />
          </svg>
          <span class="tool-tile-name">Crop</span>
        </button>

        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'header-footer'"
          [attr.aria-pressed]="activeTool() === 'header-footer'"
          aria-label="Header and footer tool"
          (click)="selectTool.emit('header-footer')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="2" width="16" height="20" rx="2" />
            <path d="M8 6h8" />
            <path d="M8 18h8" />
          </svg>
          <span class="tool-tile-name">Header</span>
        </button>

        <!-- 8. Sign -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'sign'"
          [attr.aria-pressed]="activeTool() === 'sign'"
          aria-label="Signature tool"
          (click)="selectTool.emit('sign')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
            <line x1="16" y1="8" x2="2" y2="22" />
            <line x1="17.5" y1="15" x2="9" y2="15" />
          </svg>
          <span class="tool-tile-name">Sign</span>
        </button>

        <!-- 9. Link -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'link'"
          [attr.aria-pressed]="activeTool() === 'link'"
          aria-label="Link tool"
          (click)="selectTool.emit('link')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
          <span class="tool-tile-name">Link</span>
        </button>

        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'note'"
          [attr.aria-pressed]="activeTool() === 'note'"
          aria-label="Sticky note tool"
          (click)="selectTool.emit('note')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span class="tool-tile-name">Note</span>
        </button>

        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'form'"
          [attr.aria-pressed]="activeTool() === 'form'"
          aria-label="Form field tool"
          (click)="selectTool.emit('form')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M7 9v6" />
          </svg>
          <span class="tool-tile-name">Form</span>
        </button>

        <!-- 10. OCR (Make text editable) -->
        <button
          type="button"
          class="tool-tile"
          [class.active]="activeTool() === 'ocr'"
          [attr.aria-pressed]="activeTool() === 'ocr'"
          aria-label="OCR text recognition tool"
          (click)="selectTool.emit('ocr')">
          <svg class="lucide-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 7V5a2 2 0 0 1 2-2h2" />
            <path d="M17 3h2a2 2 0 0 1 2 2v2" />
            <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
            <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
            <path d="M7 12h10" />
          </svg>
          <span class="tool-tile-name">OCR</span>
        </button>
      </div>
    </div>
  `
})
export class ToolsGridComponent {
  readonly activeTool = input<EditToolType | null>('select');
  readonly selectTool = output<EditToolType>();
}
