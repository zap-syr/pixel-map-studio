import { describe, expect, it } from 'vitest';
import { addPictures, movePicture, removePicture, replacePicture } from './pictureList';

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
