import { PageCrop, PageDimensions } from '../models/document-model';

export const POINTS_PER_MM = 72 / 25.4;
/** Smallest width or height a cropped page may keep, in points. */
const MIN_KEPT_PT = 36;

type Side = keyof PageCrop;
/** Clockwise order: a 90° page rotation moves each side to the next position. */
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

function turn(crop: PageCrop, steps: number): PageCrop {
  const out = { top: 0, right: 0, bottom: 0, left: 0 };
  SIDES.forEach((side, i) => (out[SIDES[(((i + steps) % 4) + 4) % 4]] = crop[side]));
  return out;
}

/** Margins as seen on screen, from margins stored in unrotated page space. */
export const toVisualCrop = (crop: PageCrop, rotation: number): PageCrop => turn(crop, Math.round(rotation / 90));

/** Margins in unrotated page space, from margins as seen on screen. */
export const fromVisualCrop = (crop: PageCrop, rotation: number): PageCrop => turn(crop, -Math.round(rotation / 90));

/** True when `crop` (unrotated) is non-negative and leaves a usable part of the page. */
export function cropFits(crop: PageCrop, page: PageDimensions): boolean {
  return (
    SIDES.every(s => Number.isFinite(crop[s]) && crop[s] >= 0) &&
    page.widthPt - crop.left - crop.right >= MIN_KEPT_PT &&
    page.heightPt - crop.top - crop.bottom >= MIN_KEPT_PT
  );
}

/** The new crop box of a page whose current visible box is `box`. */
export function cropBox(box: { x: number; y: number; width: number; height: number }, crop: PageCrop) {
  return {
    x: box.x + crop.left,
    y: box.y + crop.bottom,
    width: box.width - crop.left - crop.right,
    height: box.height - crop.top - crop.bottom
  };
}
