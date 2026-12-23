import { describe, expect, it } from 'vitest';
import { describeFilledSlots, fillSlots } from './fillSlots';

const load = async (file: string) => {
  if (file.endsWith('.gif')) throw new Error('Only PNG and JPEG images are supported.');
  return file;
};

describe('fillSlots', () => {
  it('gives a broken file no slot and keeps loading until the slots are full', async () => {
    const result = await fillSlots(['a', 'b', 'c.gif', 'd', 'e', 'f'], 4, load);
    expect(result.loaded).toEqual(['a', 'b', 'd', 'e']);
    expect(result.left).toBe(1);
    expect(describeFilledSlots(result, 'cover', 4)).toBe(
      'Only PNG and JPEG images are supported. 1 picture was not added: the cover holds 4.',
    );
  });

  it('reports only what happened', async () => {
    expect(describeFilledSlots(await fillSlots(['a', 'b'], 4, load), 'cover', 4)).toBeNull();
    expect(describeFilledSlots(await fillSlots(['a.gif', 'b'], 4, load), 'page', 4)).toBe(
      'Only PNG and JPEG images are supported.',
    );
    expect(describeFilledSlots(await fillSlots(['a', 'b', 'c'], 1, load), 'page', 4)).toBe(
      '2 pictures were not added: the page holds 4.',
    );
  });
});
