import { describe, expect, it, vi } from 'vitest';
import {
  beginGesture,
  currentStamp,
  endGesture,
  forgetTyping,
  initHistoryStamp,
  isGesturing,
  isTyped,
  markRevert,
  noteTyping,
  runDetached,
  runHeld,
  startField,
  startFieldPart,
} from './historyStamp';

const nextEvent = () => new Promise<void>((resolve) => queueMicrotask(resolve));

describe('which actions make one step', () => {
  it('counts events, so that the actions of one are one', async () => {
    const first = currentStamp('update', false);
    expect(currentStamp('update', false).tick).toBe(first.tick);
    await nextEvent();
    expect(currentStamp('update', false).tick).toBe(first.tick + 1);
  });

  it('groups a gesture and a held key', async () => {
    beginGesture();
    const drag = currentStamp('canvas/moveItems', false);
    await nextEvent();
    expect([isGesturing(), currentStamp('canvas/moveItems', false).group]).toEqual([true, drag.group]);
    endGesture();
    expect([isGesturing(), currentStamp('canvas/moveItems', false).group]).toEqual([false, null]);

    const held = (repeat: boolean) => {
      let group: string | null = null;
      runHeld(repeat, () => (group = currentStamp('canvas/moveItems', false).group));
      return group;
    };
    const press = held(false);
    expect(held(true)).toBe(press);
    expect(held(false)).not.toBe(press);
    expect(currentStamp('canvas/moveItems', false).group).toBeNull();
  });

  it('groups a field from its focus, and begins anew with each press in it', async () => {
    startField();
    const typed = currentStamp('update', true);
    expect(currentStamp('update', true).group).toBe(typed.group);
    startFieldPart();
    const stepped = currentStamp('update', true);
    expect([stepped.session, stepped.group === typed.group]).toEqual([typed.session, false]);
    startField();
    expect(currentStamp('update', true).session).not.toBe(typed.session);

    // A revert on leaving the field still belongs to it
    markRevert();
    expect(currentStamp('update', false)).toMatchObject({ revert: true, session: expect.stringMatching(/^field:/) });
    await nextEvent();
    expect(currentStamp('update', false)).toMatchObject({ revert: false, session: null });
  });

  it('keeps what arrives by itself apart from typing and dragging', async () => {
    startField();
    const typed = currentStamp('update', true);
    let read = typed;
    runDetached(() => (read = currentStamp('update', true)));
    expect([read.group, read.session, read.tick === typed.tick]).toEqual([null, null, false]);
    expect(currentStamp('update', true).tick).not.toBe(read.tick);
    await nextEvent();

    beginGesture();
    runDetached(() => expect(currentStamp('update', false).group).toBeNull());
    endGesture();

    // Several screens get one logo in one step
    runDetached(() => expect(currentStamp('update', false).tick).toBe(currentStamp('update', false).tick));
    // An import read while a field has the focus
    expect(currentStamp('project/append', true).group).toBeNull();
  });

  it('knows whether something was typed into the focused field', () => {
    startField();
    expect(isTyped()).toBe(false);
    noteTyping();
    expect(isTyped()).toBe(true);
    startFieldPart();
    expect(isTyped()).toBe(false);
    noteTyping();
    startField();
    expect(isTyped()).toBe(false);
  });

  it('forgets the typing a clamp wrote over, without beginning a new step', () => {
    startField();
    noteTyping();
    const { group } = currentStamp('update', true);
    forgetTyping();
    expect([isTyped(), currentStamp('update', true).group]).toEqual([false, group]);
  });

  it('keeps the undo of the browser to the focused field', () => {
    const listeners = new Map<string, (e: unknown) => void>();
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('document', { activeElement: 'focused' });
    initHistoryStamp({ addEventListener: (type: string, listener: unknown) => listeners.set(type, listener as never) });
    const prevented = (inputType: string, target: string) => {
      const preventDefault = vi.fn();
      listeners.get('beforeinput')!({ inputType, target, preventDefault });
      return preventDefault.mock.calls.length > 0;
    };
    expect([prevented('historyUndo', 'other'), prevented('historyRedo', 'other')]).toEqual([true, true]);
    expect([prevented('historyUndo', 'focused'), prevented('insertText', 'other')]).toEqual([false, false]);
    vi.unstubAllGlobals();
  });

  it('gives the project name and an import no view to go back to', () => {
    expect(currentStamp('project/rename', false).place).toBeNull();
    expect(currentStamp('project/append', false).place).toBeNull();
    expect(currentStamp('update', false).place).toMatchObject({ domain: 'led', pdf: false });
  });
});
