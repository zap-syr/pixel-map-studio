import { describe, expect, it } from 'vitest';
import {
  addPictures,
  getCoverPictureSize,
  getPagePictureSize,
  movePicture,
  removePicture,
  replacePicture,
} from './coverPictures';

const picture = (id: string) => ({ id });
const ids = (list: Array<{ id: string }>) => list.map((p) => p.id).join('');
const list = ['a', 'b', 'c'].map(picture);

describe('picture list', () => {
  it('takes pictures up to the limit', () => {
    expect(ids(addPictures(list, [picture('d')], 4))).toBe('abcd');
    expect(ids(addPictures(list, [picture('d'), picture('e')], 4))).toBe('abcd');
    expect(ids(addPictures(list, [picture('d')], 2))).toBe('abc');
  });

  it('moves, removes and replaces by id', () => {
    expect(ids(movePicture(list, 'b', -1))).toBe('bac');
    expect(ids(movePicture(list, 'b', 1))).toBe('acb');
    expect(ids(movePicture(list, 'a', -1))).toBe('abc');
    expect(ids(movePicture(list, 'c', 1))).toBe('abc');
    expect(ids(removePicture(list, 'b'))).toBe('ac');
    expect(ids(replacePicture(list, 'b', picture('x')))).toBe('axc');
  });
});

describe('stored sizes', () => {
  it('never enlarges and keeps the aspect ratio', () => {
    expect(getCoverPictureSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(getCoverPictureSize(7000, 4950)).toEqual({ width: 3500, height: 2475 });
    expect(getPagePictureSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('leaves enough for a cropped full cover page, up to a longest side', () => {
    // Wide: the height still fills an A3 page
    expect(getCoverPictureSize(8000, 4000)).toEqual({ width: 4950, height: 2475 });
    expect(getCoverPictureSize(20000, 2000)).toEqual({ width: 5000, height: 500 });
    expect(getCoverPictureSize(2000, 20000)).toEqual({ width: 500, height: 5000 });
  });

  it('limits the long side of a page picture to what A3 takes', () => {
    expect(getPagePictureSize(9744, 2016)).toEqual({ width: 3500, height: 724 });
    expect(getPagePictureSize(1000, 8000)).toEqual({ width: 438, height: 3500 });
  });
});
