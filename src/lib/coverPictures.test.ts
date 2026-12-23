import { describe, expect, it } from 'vitest';
import { addPicture, getCoverPictureSize, movePicture, removePicture, replacePicture } from './coverPictures';

const picture = (id: string) => ({ id, dataUrl: '', width: 1, height: 1 });
const ids = (list: Array<{ id: string }>) => list.map((p) => p.id).join('');
const list = ['a', 'b', 'c'].map(picture);

describe('cover picture list', () => {
  it('holds at most four pictures', () => {
    expect(ids(addPicture(list, picture('d')))).toBe('abcd');
    expect(ids(addPicture(addPicture(list, picture('d')), picture('e')))).toBe('abcd');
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

describe('getCoverPictureSize', () => {
  it('never enlarges and keeps the aspect ratio', () => {
    expect(getCoverPictureSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(getCoverPictureSize(7000, 4950)).toEqual({ width: 3500, height: 2475 });
  });

  it('leaves enough for a cropped full page, up to a longest side', () => {
    // Wide: the height still fills an A3 page
    expect(getCoverPictureSize(8000, 4000)).toEqual({ width: 4950, height: 2475 });
    expect(getCoverPictureSize(20000, 2000)).toEqual({ width: 5000, height: 500 });
    expect(getCoverPictureSize(2000, 20000)).toEqual({ width: 500, height: 5000 });
  });
});
