import { describe, expect, it } from 'vitest';
import { createDialogStack } from './dialogStack';

describe('dialog stack', () => {
  const [first, second, top] = [{}, {}, {}];

  it('gives the keyboard to the dialog opened last', () => {
    const stack = createDialogStack();
    stack.add(first, false);
    const remove = stack.add(second, false);
    expect(stack.isFront(second)).toBe(true);
    expect(stack.isFront(first)).toBe(false);
    remove();
    expect(stack.isFront(first)).toBe(true);
  });

  it('keeps a dialog on top in front of later ones', () => {
    const stack = createDialogStack();
    const remove = stack.add(top, true);
    stack.add(second, false);
    expect(stack.isFront(top)).toBe(true);
    remove();
    expect(stack.isFront(second)).toBe(true);
  });
});
