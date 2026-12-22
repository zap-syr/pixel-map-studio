import { describe, expect, it } from 'vitest';
import { getListKeyAction } from './listKeys';

const press = (key: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}, code = '') => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('getListKeyAction', () => {
  it('maps the keys of a list row', () => {
    expect(getListKeyAction(press('ArrowDown'), false)).toBe('next');
    expect(getListKeyAction(press('ArrowUp'), false)).toBe('previous');
    expect(getListKeyAction(press('Delete'), false)).toBe('delete');
    expect(getListKeyAction(press('Backspace'), false)).toBe('delete');
    expect(getListKeyAction(press('d', { ctrlKey: true }), false)).toBe('duplicate');
    expect(getListKeyAction(press('a', { ctrlKey: true }), false)).toBe('selectAll');
    expect(getListKeyAction(press('Escape'), false)).toBe('collapse');
  });

  it('follows the physical key on a non-Latin layout and Cmd on macOS', () => {
    expect(getListKeyAction(press('\u0432', { ctrlKey: true }, 'KeyD'), false)).toBe('duplicate');
    expect(getListKeyAction(press('a', { metaKey: true }), true)).toBe('selectAll');
    expect(getListKeyAction(press('a', { ctrlKey: true }), true)).toBeNull();
  });

  it('leaves modified arrows and plain letters alone', () => {
    expect(getListKeyAction(press('ArrowDown', { altKey: true }), false)).toBeNull();
    expect(getListKeyAction(press('d'), false)).toBeNull();
    expect(getListKeyAction(press('F2'), false)).toBeNull();
  });
});
