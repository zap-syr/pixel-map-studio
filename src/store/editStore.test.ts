/** What the Edit commands act on when a field has the focus. The tests have no DOM, so a small one stands in. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Step } from '../lib/history';
import { editFocus, getEditMenuState, getEditState, runEdit, setEditFocus, setEditHistory } from './editStore';
import { noteTyping, startField, startFieldPart } from './historyStamp';

class FakeElement {
  isConnected = true;
  isContentEditable = false;
  closest = () => null;
}

class FakeInput extends FakeElement {
  type = 'text';
  selectionStart = 0;
  selectionEnd = 0;
  blur = vi.fn(() => {
    page.activeElement = page.body;
  });
  focus = vi.fn(() => {
    page.activeElement = this;
  });
}

const body = new FakeElement();
const page = {
  body,
  activeElement: body as FakeElement,
  querySelector: () => null,
  execCommand: vi.fn<(command: string) => boolean>(() => true),
};

/** The capture listeners for `input` on the window. */
const listeners = new Set<(e: unknown) => void>();
/** What `getSelection` of the page tells. */
let selected = { isCollapsed: true, text: '' };
const view = {
  addEventListener: (_: string, listener: (e: unknown) => void) => listeners.add(listener),
  removeEventListener: (_: string, listener: (e: unknown) => void) => listeners.delete(listener),
  getSelection: () => ({ isCollapsed: selected.isCollapsed, toString: () => selected.text }),
};

const undo = vi.fn();
const redo = vi.fn();
const step = { place: null, deletion: null } as unknown as Step;
let field: FakeInput;

beforeAll(() => {
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('HTMLInputElement', FakeInput);
  vi.stubGlobal('HTMLTextAreaElement', class {});
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', view);
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.clearAllMocks();
  page.execCommand.mockImplementation(() => true);
  field = new FakeInput();
  field.focus();
  field.focus.mockClear();
  startField();
  setEditFocus(null);
  setEditHistory({ undoStep: step, redoStep: step, undo, redo });
});

const commands = () => page.execCommand.mock.calls.map(([command]) => command);

describe('undo and redo with a field focused', () => {
  it('acts on the project when nothing was typed, and enters the field again', () => {
    runEdit('undo');
    runEdit('redo');
    expect([undo.mock.calls.length, redo.mock.calls.length, commands()]).toEqual([1, 1, []]);
    expect([field.blur.mock.calls.length, field.focus.mock.calls.length]).toEqual([2, 2]);
    expect(page.activeElement).toBe(field);
  });

  it('belongs to the field once something was typed into it', () => {
    noteTyping();
    runEdit('undo');
    runEdit('redo');
    expect([commands(), undo.mock.calls.length, redo.mock.calls.length]).toEqual([['undo', 'redo'], 0, 0]);
    expect(field.blur).not.toHaveBeenCalled();
  });

  it('goes back to the project after a step by a button or a new focus', () => {
    noteTyping();
    startFieldPart();
    runEdit('undo');
    noteTyping();
    startField();
    runEdit('undo');
    expect([undo.mock.calls.length, commands()]).toEqual([2, []]);
  });

  it('leaves the field alone when the project has no step', () => {
    setEditHistory({ undoStep: null, redoStep: null, undo, redo });
    runEdit('undo');
    expect([undo.mock.calls.length, field.blur.mock.calls.length, commands()]).toEqual([0, 0, []]);
  });

  it('puts right an undo of the browser that reached another field, unheard by the app', () => {
    const other = new FakeInput();
    /** Targets whose input event got past the capture listeners of the window, as far as React. */
    const heard: unknown[] = [];
    const input = (target: FakeInput) => {
      let stopped = false;
      listeners.forEach((listener) => listener({ target, stopImmediatePropagation: () => (stopped = true) }));
      if (!stopped) heard.push(target);
    };
    page.execCommand.mockImplementation((command) => {
      if (command === 'undo') page.activeElement = other;
      input(other);
      return true;
    });
    noteTyping();
    runEdit('undo');
    expect(commands()).toEqual(['undo', 'redo']);
    expect(page.activeElement).toBe(field);
    expect([heard, listeners.size]).toEqual([[], 0]);

    // The field's own undo is heard
    page.execCommand.mockImplementation(() => {
      input(field);
      return true;
    });
    runEdit('undo');
    expect(heard).toEqual([field]);
  });

  it('is told to the system menu', () => {
    expect(getEditMenuState()).toMatchObject({ text: true, typed: false, undo: true });
    noteTyping();
    expect(getEditMenuState()).toMatchObject({ text: true, typed: true });
  });
});

describe('copy', () => {
  it('takes page text only while its selection shows', () => {
    field.blur();
    // A field that was left: its text is still told, of a collapsed selection
    selected = { isCollapsed: true, text: '22' };
    runEdit('copy');
    expect([getEditState().copy, commands()]).toEqual([false, []]);
    selected = { isCollapsed: false, text: '22' };
    runEdit('copy');
    expect([getEditState().copy, commands()]).toEqual([true, ['copy']]);
    selected = { isCollapsed: true, text: '' };
  });

  it('is left to the browser inside a field, whose selection the page does not tell', () => {
    runEdit('copy');
    expect([getEditState().copy, commands()]).toEqual([true, ['copy']]);
  });
});

describe('what the open menu works on', () => {
  it('is what was captured for it, and the focus of the page once it is closed', () => {
    const captured = new FakeInput() as unknown as Element;
    setEditFocus(captured);
    expect(editFocus()).toBe(captured);
    setEditFocus(null);
    expect(editFocus()).toBe(field);
  });
});
