import { EditElement, TextEditElement, WhiteoutEditElement } from '../models/document-model';

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

const isPageText = (e: EditElement): e is TextEditElement => e.type === 'text' && !!e.isPageTextLine;

/** Moves one element by (dx, dy) PDF points, keeping freehand points and text baseline with it. */
export function shiftElement(e: EditElement, dx: number, dy: number): EditElement {
  if (!dx && !dy) return e;
  const moved = { ...e, xPt: e.xPt + dx, yPt: e.yPt + dy } as EditElement;
  if (moved.type === 'draw') moved.points = moved.points.map(p => ({ xPt: p.xPt + dx, yPt: p.yPt + dy }));
  if (moved.type === 'text') {
    if (moved.baselineY !== undefined) moved.baselineY += dy;
    // A moved page line must be exported as an edit, so its original glyphs are removed.
    if (moved.isPageTextLine) moved.isEdited = true;
  }
  return moved;
}

export function shiftElements(list: EditElement[], ids: ReadonlySet<string>, dx: number, dy: number): EditElement[] {
  return list.map(e => (ids.has(e.id) ? shiftElement(e, dx, dy) : e));
}

/** Aligns the selected elements with each other, separately on each page (PDF y grows upwards). */
export function alignElements(list: EditElement[], ids: ReadonlySet<string>, mode: AlignMode): EditElement[] {
  const pages = new Map<number, EditElement[]>();
  for (const e of list) {
    if (ids.has(e.id)) pages.set(e.pageIndex, [...(pages.get(e.pageIndex) ?? []), e]);
  }
  return list.map(e => {
    const group = ids.has(e.id) ? pages.get(e.pageIndex)! : null;
    if (!group || group.length < 2) return e;
    const left = Math.min(...group.map(g => g.xPt));
    const right = Math.max(...group.map(g => g.xPt + g.widthPt));
    const bottom = Math.min(...group.map(g => g.yPt));
    const top = Math.max(...group.map(g => g.yPt + g.heightPt));
    let dx = 0;
    let dy = 0;
    if (mode === 'left') dx = left - e.xPt;
    else if (mode === 'right') dx = right - e.widthPt - e.xPt;
    else if (mode === 'center') dx = (left + right - e.widthPt) / 2 - e.xPt;
    else if (mode === 'top') dy = top - e.heightPt - e.yPt;
    else if (mode === 'bottom') dy = bottom - e.yPt;
    else dy = (bottom + top - e.heightPt) / 2 - e.yPt;
    return shiftElement(e, dx, dy);
  });
}

/** Removes the selected elements; existing page text is also covered so it is erased on export. */
export function deleteElements(list: EditElement[], ids: ReadonlySet<string>): EditElement[] {
  const covers: WhiteoutEditElement[] = list.filter(e => ids.has(e.id)).filter(isPageText).map(t => ({
    id: `deleted-${t.id}`,
    pageIndex: t.pageIndex,
    type: 'whiteout',
    xPt: Math.max(0, (t.originalXPt ?? t.xPt) - 3),
    yPt: Math.max(0, (t.originalYPt ?? t.yPt) - 2),
    widthPt: (t.originalWidthPt ?? t.widthPt) + 6,
    heightPt: (t.originalHeightPt ?? t.heightPt) + 4,
    fillColor: 'var(--pt-surface-white)'
  }));
  return [...list.filter(e => !ids.has(e.id)), ...covers];
}
