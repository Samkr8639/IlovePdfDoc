export type EditToolType =
  | 'select'
  | 'text'
  | 'image'
  | 'draw'
  | 'shapes'
  | 'highlight'
  | 'whiteout'
  | 'redact'
  | 'crop'
  | 'header-footer'
  | 'sign'
  | 'link'
  | 'note'
  | 'form'
  | 'ocr';

export type AreaDragMode = 'copy' | 'cut';

/** Margins to cut off a page, in points of unrotated page space. */
export interface PageCrop {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PageDimensions {
  /** Applied as the page's crop box on download; editing coordinates are unaffected. */
  crop?: PageCrop;
  pageIndex: number;
  sourcePageIndex?: number;
  widthPt: number;
  heightPt: number;
  rotation: number; // 0, 90, 180, 270
  cropBoxXPt?: number;
  cropBoxYPt?: number;
  userUnit?: number;
}

export type ElementType =
  | 'text'
  | 'image'
  | 'draw'
  | 'shape'
  | 'highlight'
  | 'whiteout'
  | 'sign'
  | 'link'
  | 'note'
  | 'form-field'
  | 'ocr-layer';

export interface BaseEditElement {
  id: string;
  pageIndex: number;
  type: ElementType;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
  rotation?: number;
  groupId?: string;
  /** Set when the element was read from an annotation already in the PDF. */
  annot?: ImportedAnnotation;
}

export interface ImportedAnnotation {
  /** pdf.js id of the annotation, e.g. "12R". */
  ref: string;
  /** Which highlighted line or ink stroke of the annotation this element is, and how many there are. */
  part: number;
  parts: number;
  /** Fingerprint of the element as imported, used to detect changes. */
  key: string;
}

export interface LowConfidenceWord {
  text: string;
  pageIndex: number;
  bbox: [number, number, number, number];
  confidence: number;
}

export interface TextLineBounds {
  text: string;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
}

export interface TextEditElement extends BaseEditElement {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSizePt: number;
  color: string;
  backgroundColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikeout?: boolean;
  align?: 'left' | 'center' | 'right';
  letterSpacingPt?: number;
  baselineY?: number;
  isOcrLine?: boolean;
  isPageTextLine?: boolean;
  isEdited?: boolean;
  /** Page paragraph whose line breaks were removed: it wraps at the box width. */
  reflow?: boolean;
  originalText?: string;
  originalXPt?: number;
  originalYPt?: number;
  originalWidthPt?: number;
  originalHeightPt?: number;
  originalLines?: TextLineBounds[];
  ocrConfidence?: number;
  lowConfidenceWords?: LowConfidenceWord[];
  html?: string;
  linkUrl?: string;
  /**
   * The embedded font the original page text was drawn with. On export the edited
   * text reuses this exact font when it contains every character needed.
   */
  sourceFont?: SourceFontInfo;
}

export interface SourceFontInfo {
  /** Indirect reference in the source PDF, e.g. "12 0 R". */
  ref: string;
  /** BaseFont name, used to verify the reference still points at the same font. */
  baseFont: string;
  /** Style of the original text (the font is only reused for spans in the same style). */
  bold: boolean;
  italic: boolean;
}

export interface ImageEditElement extends BaseEditElement {
  type: 'image';
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  /** Set when the element stands for an image already on the page. */
  pageImage?: PageImageSource;
}

export interface DrawPoint {
  xPt: number;
  yPt: number;
}

/** Where an image already on a page is painted, to find it again in the PDF. */
export interface PageImageSource {
  id: string;
  /** Object reference of its page, e.g. "5R". */
  pageRef: string;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
}

export interface DrawEditElement extends BaseEditElement {
  type: 'draw';
  points: DrawPoint[];
  strokeColor: string;
  strokeWidth: number;
}

export interface ShapeEditElement extends BaseEditElement {
  type: 'shape';
  shapeType: 'rectangle' | 'circle' | 'line' | 'arrow' | 'star' | 'polygon';
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  points?: Array<{ x: number; y: number }>;
}

export interface HighlightEditElement extends BaseEditElement {
  type: 'highlight';
  color: string;
  opacity: number;
}

export interface WhiteoutEditElement extends BaseEditElement {
  type: 'whiteout';
  fillColor: string;
  /**
   * When true this block is a secure redaction: on export every glyph, image pixel,
   * vector path and annotation under it is permanently removed from the file.
   * Plain whiteout blocks remove only the text underneath (backgrounds stay intact).
   */
  redact?: boolean;
}

export interface SignEditElement extends BaseEditElement {
  type: 'sign';
  dataUrl: string;
  signMode?: 'type' | 'draw' | 'upload';
  signatureText?: string;
  fontFamily?: string;
  color?: string;
  fontSizePt?: number;
}

export interface LinkEditElement extends BaseEditElement {
  type: 'link';
  url: string;
}

/** Sticky note; exported as a standard PDF text annotation. */
export interface NoteEditElement extends BaseEditElement {
  type: 'note';
  text: string;
}

export type FormFieldType = 'text' | 'checkbox' | 'radio' | 'dropdown';

/** A fillable (AcroForm) field: one already in the PDF, or one created in the editor. */
export interface FormFieldEditElement extends BaseEditElement {
  type: 'form-field';
  fieldType: FormFieldType;
  name: string;
  /** Text or selected option; 'on' or '' for a checkbox. */
  value: string;
  options?: string[];
  multiline?: boolean;
  maxLength?: number;
  /** The value this radio button stands for. */
  exportValue?: string;
  /** Already in the source PDF: it can be filled but not moved or deleted. */
  existing?: boolean;
  originalValue?: string;
}

export interface OcrWordItem {
  text: string;
  bbox: [number, number, number, number];
  confidence: number;
}

export interface OcrLineItem {
  text: string;
  bbox: [number, number, number, number];
  baselineY: number;
  fontSizePt: number;
  confidence: number;
  words: OcrWordItem[];
}

export interface OcrTextLayerElement extends BaseEditElement {
  type: 'ocr-layer';
  lines: OcrLineItem[];
  language?: string;
  averageConfidence?: number;
}

export type EditElement =
  | TextEditElement
  | ImageEditElement
  | DrawEditElement
  | ShapeEditElement
  | HighlightEditElement
  | WhiteoutEditElement
  | SignEditElement
  | LinkEditElement
  | NoteEditElement
  | FormFieldEditElement
  | OcrTextLayerElement;

export interface AreaSelectionState {
  pageIndex: number;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
  rotation: number;
  snapshotDataUrl: string | null;
  naturalWidth?: number;
  naturalHeight?: number;
  isDragging?: boolean;
  dragTargetPageIndex?: number;
  dragCurrentXPt?: number;
  dragCurrentYPt?: number;
  originalXPt: number;
  originalYPt: number;
  originalPageIndex: number;
  originalWidthPt: number;
  originalHeightPt: number;
  capturedElementIds?: string[];
}

