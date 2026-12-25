import { describe, expect, it, vi } from 'vitest';
import { createCommandQueue, worksWithoutWindow } from './commandQueue.ts';
import { appMenus } from '../src/lib/appCommands.ts';

describe('commands of the macOS menu', () => {
  it('keeps New, Open and Settings without a window, and nothing that needs a project', () => {
    const ids = appMenus('mac').flatMap((menu) => menu.entries.flatMap((e) => (e.type === 'command' ? [e.id] : [])));
    expect(ids.filter(worksWithoutWindow)).toEqual(['new', 'open']);
    // In the app menu, not in one of the lists above
    expect(worksWithoutWindow('settings')).toBe(true);
  });

  it('keeps held Settings when a file from the system arrives', () => {
    const send = vi.fn();
    const queue = createCommandQueue(send);
    queue.run('settings');
    queue.fileFromSystem();
    queue.pageListens();
    queue.windowShown();
    expect(send.mock.calls).toEqual([['settings']]);
  });

  it('waits for a page that listens in a window that is shown, in either order', () => {
    for (const order of [['pageListens', 'windowShown'], ['windowShown', 'pageListens']] as const) {
      const send = vi.fn();
      const queue = createCommandQueue(send);
      queue.run('open');
      queue[order[0]]();
      expect(send).not.toHaveBeenCalled();
      queue[order[1]]();
      expect(send.mock.calls).toEqual([['open']]);
    }
  });

  it('sends a command once, and at once where nothing is waited for', () => {
    const send = vi.fn();
    const queue = createCommandQueue(send);
    queue.windowShown();
    queue.run('new');
    queue.run('open');
    queue.pageListens();
    queue.pageListens();
    expect(send.mock.calls).toEqual([['open']]);
    queue.run('save');
    expect(send.mock.calls).toEqual([['open'], ['save']]);
  });

  it('drops a held New or Open for a file from the system, and no other command', () => {
    for (const id of ['new', 'open'] as const) {
      const send = vi.fn();
      const queue = createCommandQueue(send);
      queue.pageListens();
      queue.run(id);
      queue.fileFromSystem();
      queue.windowShown();
      expect(send).not.toHaveBeenCalled();
    }
    const send = vi.fn();
    const queue = createCommandQueue(send);
    queue.run('save');
    queue.fileFromSystem();
    queue.pageListens();
    queue.windowShown();
    expect(send.mock.calls).toEqual([['save']]);
  });

  it('holds a command while the page is loaded anew, and forgets it with the window', () => {
    const send = vi.fn();
    const queue = createCommandQueue(send);
    queue.windowShown();
    queue.pageListens();
    queue.pageGone();
    queue.run('save');
    expect(send).not.toHaveBeenCalled();
    queue.windowClosed();
    queue.windowShown();
    queue.pageListens();
    expect(send).not.toHaveBeenCalled();
  });
});
