import { describe, expect, it, vi } from 'vitest';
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

  it('tells of each dialog that opens, until told to stop', () => {
    const stack = createDialogStack();
    const listener = vi.fn();
    const stop = stack.onOpen(listener);
    const remove = stack.add(first, false);
    stack.add(top, true);
    remove();
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    stack.add(second, false);
    expect(listener).toHaveBeenCalledTimes(2);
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
