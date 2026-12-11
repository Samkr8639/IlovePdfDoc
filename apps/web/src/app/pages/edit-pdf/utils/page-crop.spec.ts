import { cropBox, cropFits, fromVisualCrop, toVisualCrop } from './page-crop';

describe('page crop', () => {
  const crop = { top: 10, right: 20, bottom: 30, left: 40 };

  it('turns margins with the page rotation and back', () => {
    // After a clockwise quarter turn the left edge is on top.
    expect(toVisualCrop(crop, 90)).toEqual({ top: 40, right: 10, bottom: 20, left: 30 });
    for (const rotation of [0, 90, 180, 270]) {
      expect(fromVisualCrop(toVisualCrop(crop, rotation), rotation)).toEqual(crop);
    }
  });

  it('computes the box inside the current one', () => {
    expect(cropBox({ x: 5, y: 5, width: 200, height: 100 }, crop)).toEqual({ x: 45, y: 35, width: 140, height: 60 });
  });

  it('rejects negative margins and margins that leave nothing', () => {
    const page = { pageIndex: 0, widthPt: 200, heightPt: 100, rotation: 0 };
    expect(cropFits(crop, page)).toBe(true);
    expect(cropFits({ ...crop, top: -1 }, page)).toBe(false);
    expect(cropFits({ ...crop, left: 150 }, page)).toBe(false);
  });
});
