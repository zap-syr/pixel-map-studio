/** The tests have no DOM, so a small one stands in. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ownsEditKeys, selectsPageBehindDialog } from './domFocus';

class FakeElement {
  tagName = 'BUTTON';
  isContentEditable = false;
  attributes: Record<string, string>;
  /** Whether it, or something around it, is a popup. */
  inPopup: boolean;
  parentElement: FakeElement | null;
  constructor(attributes: Record<string, string> = {}, inPopup = false, parentElement: FakeElement | null = null) {
    this.attributes = attributes;
    this.inPopup = inPopup;
    this.parentElement = parentElement;
  }
  getAttribute = (name: string) => this.attributes[name] ?? null;
  closest = () => (this.inPopup || this.attributes.role === 'combobox' ? this : null);
}

const owns = (element: FakeElement) => ownsEditKeys(element as unknown as EventTarget);
const select = (expanded: boolean, around: FakeElement | null = null) =>
  new FakeElement({ role: 'combobox', 'aria-expanded': String(expanded) }, false, around);

beforeAll(() => {
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('HTMLInputElement', class {});
  vi.stubGlobal('document', { querySelector: () => null });
});
afterAll(() => vi.unstubAllGlobals());

describe('who has Ctrl+A and Ctrl+D', () => {
  it('is an open Select, not a closed one', () => {
    expect([owns(select(true)), owns(select(false))]).toEqual([true, false]);
  });

  it('is still the popover around a closed Select', () => {
    expect(owns(select(false, new FakeElement({ role: 'dialog' }, true)))).toBe(true);
    expect(owns(select(false, new FakeElement()))).toBe(false);
  });
});

describe('Ctrl+A with a dialog open', () => {
  const selects = (element: FakeElement) => selectsPageBehindDialog(element as unknown as EventTarget);
  const element = (tagName: string) => Object.assign(new FakeElement(), { tagName });

  it('is kept from the browser outside of text fields', () => {
    vi.stubGlobal('document', { querySelector: () => ({}) });
    expect([element('BUTTON'), element('DIV'), element('BODY')].map(selects)).toEqual([true, true, true]);
    expect(selects(element('TEXTAREA'))).toBe(false);
  });

  it('is left alone without a dialog', () => {
    vi.stubGlobal('document', { querySelector: () => null });
    expect(selects(element('DIV'))).toBe(false);
  });

  it('is kept from the browser in a popover, which is no modal dialog', () => {
    vi.stubGlobal('document', { querySelector: () => null });
    expect(selects(new FakeElement({ role: 'dialog' }, true))).toBe(true);
    expect(selects(Object.assign(new FakeElement({}, true), { tagName: 'TEXTAREA' }))).toBe(false);
  });
});
