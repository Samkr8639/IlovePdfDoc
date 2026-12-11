import { TourStep } from '../../../core/services/guided-tour/guided-tour.service';

/** Steps of the first-visit walkthrough of the editor. */
/** The parts of the editor the walkthrough opens before pointing at them. */
export interface TourHost {
  isLeftSidebarCollapsed(): boolean;
  toggleLeftSidebar(): void;
  isSidePanelOpenMobile: { set(open: boolean): void };
}

export function editPdfTourSteps(editor: TourHost): TourStep[] {
  return [
  {
    id: 'step-doc-info',
    title: 'Document & Page Overview',
    content: 'View your document filename and page count at a glance, or easily switch to a different file using the "Change file" button.',
    targetSelector: '.toolbar-doc-pill',
    placement: 'bottom'
  },
  {
    id: 'step-history',
    title: 'Undo & Redo History',
    content: 'Made a mistake? Step backward and forward through any changes with full multi-level history, or use Ctrl+Z and Ctrl+Y.',
    targetSelector: '.history-capsule',
    placement: 'bottom'
  },
  {
    id: 'step-mode-toggle',
    title: 'Annotate & Direct Text Editing',
    content: 'Switch between Annotate mode (drawing, shapes, stamps, highlights) and Edit Text mode to modify existing PDF text directly with inline typography controls.',
    targetSelector: '.workspace-mode-capsule',
    placement: 'bottom'
  },
  {
    id: 'step-zoom-controls',
    title: 'Zoom In, Out & Fit View',
    content: 'Scale your view from 50% to 300% using (-) and (+), check the exact zoom level, or click Fit to snap the page to your viewport width.',
    targetSelector: '.toolbar-zoom-group',
    placement: 'bottom'
  },
  {
    id: 'step-thumbnails',
    title: 'Page Thumbnails & Reordering',
    content: 'Quickly preview all document pages, jump between pages, rotate pages in 90° increments, or delete pages directly from the left sidebar.',
    targetSelector: '.left-thumbnails-panel',
    placement: 'right',
    actionBeforeStep: () => {
      if (editor.isLeftSidebarCollapsed()) {
        editor.toggleLeftSidebar();
      }
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        editor.isSidePanelOpenMobile.set(false);
      }
    }
  },
  {
    id: 'step-canvas-viewport',
    title: 'Interactive Document Canvas',
    content: 'Your document renders continuously with high fidelity. Click to place text, draw freehand, draw shapes, or click any element to move, scale, and rotate with corner handles.',
    targetSelector: '.canvas-viewport-wrapper',
    placement: 'bottom',
    actionBeforeStep: () => {
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        editor.isSidePanelOpenMobile.set(false);
      }
    }
  },
  {
    id: 'step-tools-grid',
    title: 'Toolbox Grid',
    content: 'Select your active tool: Text, Freehand Pen, Shapes (rectangle, circle, line, polygon), Highlighter, Images, Signatures, Whiteout blocks, Links, or OCR.',
    targetSelector: 'app-tools-grid',
    placement: 'left',
    actionBeforeStep: () => {
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        editor.isSidePanelOpenMobile.set(true);
      }
    }
  },
  {
    id: 'step-properties-panel',
    title: 'Contextual Tool Properties',
    content: 'Adjust color palettes, font family, font size, stroke width, opacity, alignment, and layer order (bring forward / send backward) for your selected element.',
    targetSelector: '.properties-section',
    placement: 'left',
    actionBeforeStep: () => {
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        editor.isSidePanelOpenMobile.set(true);
      }
    }
  },
  {
    id: 'step-save-download',
    title: 'Save & Download Your PDF',
    content: 'When finished, click "Save & Download" to compile your edited PDF privately in your browser with zero server uploads, then choose where to save it.',
    targetSelector: '.btn-save-download',
    placement: 'top',
    actionBeforeStep: () => {
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        editor.isSidePanelOpenMobile.set(true);
      }
    }
  }
  ];
}
