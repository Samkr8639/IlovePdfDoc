import { PageDimensions, TextEditElement } from '../models/document-model';
import { CoordinateTransformService } from '../services/coordinate-transform';
import { toVisualCrop } from './page-crop';

export interface HeaderFooterSettings {
  header: string;
  footer: string;
  align: 'left' | 'center' | 'right';
}

/** Distance from the page edge and from the sides, in points. */
const EDGE_PT = 18;
const SIDE_PT = 36;
const LINE_PT = 16;
const ID_PREFIX = 'hf-';
const transform = new CoordinateTransformService();

export const isHeaderFooter = (el: { id: string }): boolean => el.id.startsWith(ID_PREFIX);

/** One text element per page and filled-in line; `{page}` and `{total}` are replaced. */
export function buildHeaderFooter(pages: PageDimensions[], settings: HeaderFooterSettings): TextEditElement[] {
  const stamp = Date.now().toString(36);
  return pages.flatMap((page, i) => {
    const display = transform.getPageDisplaySize(page, 1);
    const turned = page.rotation % 180 !== 0;
    const width = turned ? page.heightPt : page.widthPt;
    const height = turned ? page.widthPt : page.heightPt;
    const scale = display.width / width;
    const crop = toVisualCrop(page.crop ?? { top: 0, right: 0, bottom: 0, left: 0 }, page.rotation);

    return (['header', 'footer'] as const)
      .filter(place => settings[place].trim())
      .map(place => {
        const top = place === 'header' ? crop.top + EDGE_PT : height - crop.bottom - EDGE_PT - LINE_PT;
        const box = transform.screenRectToPdfRect(
          {
            x: (crop.left + SIDE_PT) * scale,
            y: top * scale,
            width: Math.max(LINE_PT, width - crop.left - crop.right - 2 * SIDE_PT) * scale,
            height: LINE_PT * scale
          },
          page,
          1
        );
        return {
          id: `${ID_PREFIX}${place}-${i}-${stamp}`,
          pageIndex: page.pageIndex,
          type: 'text',
          ...box,
          text: settings[place].replaceAll('{page}', `${i + 1}`).replaceAll('{total}', `${pages.length}`),
          fontFamily: 'Arial',
          fontSizePt: 10,
          color: '#4B5563',
          align: settings.align
        } as TextEditElement;
      });
  });
}
