import { describe, expect, it, vi } from 'vitest';
import { neighborStop } from './domFocus';
import { confirmsField, initFieldKeys } from './fieldKeys';

const enter = {
  key: 'Enter',
  repeat: false,
  isComposing: false,
  keyCode: 13,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  defaultPrevented: false,
};

/** An input outside any dialog, as far as the logic looks at it. */
const input = (type = 'text') => ({ tagName: 'INPUT', type, closest: () => null, blur: vi.fn() });

/** Listeners in the order of a real key press: capture first, then bubble unless the capture one stopped it. */
function install() {
  const listeners: { capture: boolean; run: (e: object) => void }[] = [];
  initFieldKeys({
    addEventListener: (_type: string, run: unknown, capture?: unknown) => {
      listeners.push({ capture: capture === true, run: run as (e: object) => void });
    },
  });
  return (target: object, patch: Partial<typeof enter> = {}) => {
    let stopped = false;
    const event = {
      ...enter,
      ...patch,
      target,
      preventDefault() {
        event.defaultPrevented = true;
      },
      stopPropagation() {
        stopped = true;
      },
    };
    for (const { capture, run } of listeners) if (capture || !stopped) run(event);
    return { prevented: event.defaultPrevented, stopped };
  };
}

describe('confirmsField', () => {
  it('takes a plain Enter', () => {
    expect(confirmsField(enter)).toBe(true);
  });

  it.each([
    ['another key', { key: 'Escape' }],
    ['a held key', { repeat: true }],
    ['the end of a composition', { isComposing: true }],
    ['a key press of an IME', { keyCode: 229 }],
    ['Ctrl+Enter', { ctrlKey: true }],
    ['Cmd+Enter', { metaKey: true }],
    ['Alt+Enter', { altKey: true }],
    ['an Enter the field has used itself', { defaultPrevented: true }],
  ])('leaves %s alone', (_name, patch) => {
    expect(confirmsField({ ...enter, ...patch })).toBe(false);
  });
});

describe('initFieldKeys', () => {
  it('leaves a single-line field on Enter', () => {
    const press = install();
    for (const type of ['text', 'date']) {
      const field = input(type);
      expect(press(field).prevented).toBe(true);
      expect(field.blur).toHaveBeenCalledOnce();
    }
  });

  it('leaves text areas, check boxes and buttons alone', () => {
    const press = install();
    for (const target of [{ ...input(), tagName: 'TEXTAREA' }, input('checkbox'), { ...input(), tagName: 'BUTTON' }]) {
      expect(press(target).prevented).toBe(false);
      expect(target.blur).not.toHaveBeenCalled();
    }
  });

  it('keeps a field open that has refused its text', () => {
    const press = install();
    const field = input();
    press(field, { defaultPrevented: true });
    expect(field.blur).not.toHaveBeenCalled();
  });

  it('lets a held Enter do nothing further, wherever the focus has gone', () => {
    const press = install();
    press(input());
    expect(press({ tagName: 'BUTTON' }, { repeat: true })).toEqual({ prevented: true, stopped: true });
    // A new press is a key of its own again, and held on a button it repeats as before
    press({ tagName: 'BUTTON' });
    expect(press({ tagName: 'BUTTON' }, { repeat: true }).stopped).toBe(false);
  });
});

describe('neighborStop', () => {
  // Positions in the document; compareDocumentPosition answers 2 for "before", 4 for "after"
  const node = (at: number) => ({
    at,
    compareDocumentPosition: (other: Node) => ((other as unknown as { at: number }).at < at ? 2 : 4),
  });
  const stops = [1, 3, 5].map(node) as unknown as Node[];
  const at = (stop: Node | undefined) => (stop as unknown as { at: number }).at;

  it('goes on from the place of the field, both ways', () => {
    const field = node(3.5) as unknown as Node;
    expect(at(neighborStop(stops, field, false))).toBe(5);
    expect(at(neighborStop(stops, field, true))).toBe(3);
  });

  it('wraps at the ends', () => {
    expect(at(neighborStop(stops, node(6) as unknown as Node, false))).toBe(1);
    expect(at(neighborStop(stops, node(0) as unknown as Node, true))).toBe(5);
  });
});
