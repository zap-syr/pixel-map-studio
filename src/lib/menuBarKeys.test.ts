import { describe, expect, it } from 'vitest';
import { createPressedFocus, menuBarTarget, type MenuBarKey } from './menuBarKeys';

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

describe('the focus taken by a press on a button of the bar', () => {
  const after = (button: number, detail: number) => {
    const pressed = createPressedFocus<string>();
    pressed.press(button, 'field');
    return pressed.take(detail);
  };

  it('goes to the click of that press, of the main button only', () => {
    expect([after(0, 1), after(1, 1), after(2, 1)]).toEqual(['field', null, null]);
  });

  it('is never given to a menu opened by a key, nor twice', () => {
    // A press that was dragged off has no click: a later key must not get it
    const pressed = createPressedFocus<string>();
    pressed.press(0, 'field');
    expect([pressed.take(0), pressed.take(1)]).toEqual([null, null]);
  });
});
