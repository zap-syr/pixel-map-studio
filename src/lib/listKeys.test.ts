import { describe, expect, it } from 'vitest';
import { actsOnPress, getListKeyAction, matchPageEditKey } from './listKeys';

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

  it('deletes and duplicates once per press, however long the key is held', () => {
    expect([actsOnPress('delete', true), actsOnPress('duplicate', true)]).toEqual([false, false]);
    expect([actsOnPress('delete', false), actsOnPress('duplicate', false)]).toEqual([true, true]);
    expect([actsOnPress('next', true), actsOnPress('selectAll', true)]).toEqual([true, true]);
  });

  it('takes on the page only Duplicate and Select all, never Delete', () => {
    const ctrl = { ctrlKey: true };
    expect([matchPageEditKey(press('d', ctrl), false), matchPageEditKey(press('a', ctrl), false)]).toEqual([
      'duplicate',
      'selectAll',
    ]);
    expect([matchPageEditKey(press('Delete'), false), matchPageEditKey(press('Backspace'), false)]).toEqual([null, null]);
    expect([matchPageEditKey(press('ArrowDown'), false), matchPageEditKey(press('d'), false)]).toEqual([null, null]);
  });

  it('leaves modified arrows and plain letters alone', () => {
    expect(getListKeyAction(press('ArrowDown', { altKey: true }), false)).toBeNull();
    expect(getListKeyAction(press('d'), false)).toBeNull();
    expect(getListKeyAction(press('F2'), false)).toBeNull();
  });
});
