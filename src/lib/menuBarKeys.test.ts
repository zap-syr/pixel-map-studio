import { describe, expect, it } from 'vitest';
import { menuBarTarget, type MenuBarKey } from './menuBarKeys';

const press = (key: string, mods: Partial<MenuBarKey> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods });
const LABELS = ['File', 'View', 'Help'];
const to = (key: string, from: number) => menuBarTarget(press(key), LABELS, from);

describe('menu bar keys', () => {
  it('goes to the neighbor and wraps', () => {
    expect([to('ArrowRight', 0), to('ArrowRight', 2), to('ArrowLeft', 0), to('ArrowLeft', 2)]).toEqual([1, 0, 2, 1]);
  });

  it('goes to the ends', () => {
    expect([to('Home', 2), to('End', 0)]).toEqual([0, 2]);
  });

  it('goes to the button of a letter', () => {
    expect([to('h', 0), to('V', 2), to('f', 0), to('x', 0)]).toEqual([2, 1, 0, null]);
  });

  it('leaves every other key alone', () => {
    for (const key of ['Enter', ' ', 'Tab', 'Escape', 'ArrowDown', '+', '!']) expect(to(key, 0)).toBeNull();
    expect(menuBarTarget(press('v', { ctrlKey: true }), LABELS, 0)).toBeNull();
    expect(menuBarTarget(press('ArrowRight', { altKey: true }), LABELS, 0)).toBeNull();
  });
});
