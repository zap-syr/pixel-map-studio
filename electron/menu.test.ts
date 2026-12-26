import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { accelerator, macMenu, menuItemId, parseMenuState, type MacMenuState } from './menu.ts';
import type { CommandId } from '../src/lib/appCommands.ts';
import type { RecentFile } from '../src/types/desktop.ts';

const EDIT = {
  text: false,
  typed: false,
  undo: true,
  redo: false,
  duplicate: true,
  delete: true,
  selectAll: true,
  canvas: false,
  output: false,
  chain: false,
  circuit: false,
} as const;
const PAGE = { density: 'comfortable', zoomable: true, zoomIn: true, zoomOut: true, shortcuts: true, edit: EDIT } as const;

function menu(state: Partial<MacMenuState> = {}) {
  const handlers = {
    run: vi.fn(),
    toggleFullScreen: vi.fn(),
    openLink: vi.fn(),
    openRecent: vi.fn(),
    clearRecent: vi.fn(),
  };
  const shown = { hasWindow: true, fullScreen: false, systemDialog: false, page: PAGE, recent: [], ...state };
  const template = macMenu(shown, handlers);
  const submenu = (index: number) => template[index]?.submenu as MenuItemConstructorOptions[];
  const all = template.flatMap((top) => (Array.isArray(top.submenu) ? top.submenu : []));
  const item = (id: CommandId) => all.find((entry) => entry.id === menuItemId(id));
  const click = (id: CommandId) => (item(id)!.click as () => void)();
  const enabled = () => all.filter((entry) => entry.id && entry.enabled).map((entry) => entry.id?.slice(5));
  return { template, submenu, item, click, enabled, handlers };
}

const listed = (items: MenuItemConstructorOptions[]) =>
  items.map((item) => (item.type === 'separator' ? '|' : [item.label, item.accelerator].filter(Boolean).join(' ')));

describe('macOS menu', () => {
  it('stands as App, File, Edit, View, Window, Help', () => {
    const { template } = menu();
    expect(template.map((top) => top.label ?? top.role)).toEqual([
      'ScreenMap Studio',
      'File',
      'Edit',
      'View',
      'windowMenu',
      'Help',
    ]);
    expect(template[5]?.role).toBe('help');
  });

  it('has the standard items of the app menu, and Settings', () => {
    const { submenu, item, click, handlers } = menu();
    expect(submenu(0).map((entry) => (entry.type === 'separator' ? '|' : (entry.role ?? entry.label)))).toEqual([
      'about',
      '|',
      'Settings...',
      '|',
      'services',
      '|',
      'hide',
      'hideOthers',
      'unhide',
      '|',
      'quit',
    ]);
    expect(item('settings')?.accelerator).toBe('CmdOrCtrl+,');
    click('settings');
    expect(handlers.run.mock.calls).toEqual([['settings']]);
  });

  it('has the items of File, View and Help in title case', () => {
    const { submenu } = menu();
    expect(listed(submenu(1))).toEqual([
      'New Project CmdOrCtrl+N',
      'Open... CmdOrCtrl+O',
      'Open Recent',
      'Add from File...',
      '|',
      'Close Window CmdOrCtrl+W',
      'Save CmdOrCtrl+S',
      'Save As... CmdOrCtrl+Shift+S',
      '|',
      'Export PDF...',
    ]);
    expect(listed(submenu(3))).toEqual([
      'Zoom In CmdOrCtrl+Plus',
      'Zoom Out CmdOrCtrl+-',
      'Fit CmdOrCtrl+1',
      '100% CmdOrCtrl+0',
      '|',
      'Comfortable Density',
      'Compact Density',
      '|',
      'Enter Full Screen Control+Command+F',
    ]);
    expect(listed(submenu(5))).toEqual(['Keyboard Shortcuts', '|', 'Release Notes', 'Report a Problem']);
  });

  const recentFile = (id: string, name: string, over: Partial<RecentFile> = {}): RecentFile => ({
    id,
    name,
    path: `/shows/${name}.smstudio`,
    missing: false,
    current: false,
    ...over,
  });
  const recentOf = (shown: ReturnType<typeof menu>) => shown.item('openRecent')!.submenu as MenuItemConstructorOptions[];

  it('lists the recent files, checks the open one and opens the others by their id', () => {
    const shown = menu({
      recent: [
        recentFile('1', 'Arena tour', { current: true }),
        recentFile('2', 'Show', { folder: 'Berlin' }),
        recentFile('3', 'Stadium North Stand - Ribbon, Main Wall and Side Screens 2027'),
        recentFile('4', 'Festival main stage', { missing: true }),
      ],
    });
    const items = recentOf(shown);
    expect(listed(items)).toEqual([
      'Arena tour',
      'Show - Berlin',
      'Stadium North Stand - Ribbon...',
      'Festival main stage',
      '|',
      'Clear Menu',
    ]);
    expect(items[0]).toMatchObject({ type: 'checkbox', checked: true, enabled: false });
    // A system menu cannot mark a missing file: choosing it says that it is gone
    for (const index of [1, 2, 3]) (items[index]!.click as () => void)();
    expect(shown.handlers.openRecent.mock.calls).toEqual([['2'], ['3'], ['4']]);
    (items[5]!.click as () => void)();
    expect(shown.handlers.clearRecent).toHaveBeenCalledOnce();
  });

  it('says that there are no recent files, also with no window', () => {
    for (const state of [{}, { hasWindow: false, page: null }]) {
      const items = recentOf(menu(state));
      expect(listed(items)).toEqual(['No recent files', '|', 'Clear Menu']);
      expect([items[0]?.enabled, items[2]?.enabled]).toEqual([false, false]);
    }
  });

  it('has Edit with its own commands outside a text field', () => {
    const { submenu, item, enabled, click, handlers } = menu();
    expect(listed(submenu(2))).toEqual([
      'Undo CmdOrCtrl+Z',
      'Redo Shift+CmdOrCtrl+Z',
      '|',
      'Cut CmdOrCtrl+X',
      // The role brings the key of macOS
      'Copy',
      'Paste CmdOrCtrl+V',
      'Duplicate CmdOrCtrl+D',
      'Delete',
      '|',
      'Select All CmdOrCtrl+A',
    ]);
    // Copy alone is the system's, so that selected text of the page can be copied
    expect(submenu(2).map((entry) => entry.role).filter(Boolean)).toEqual(['copy']);
    expect(enabled().filter((id) => submenu(2).some((entry) => entry.id === `menu-${id}`))).toEqual([
      'undo',
      'duplicate',
      'delete',
      'selectAll',
    ]);
    expect(item('paste')?.enabled).toBe(false);
    click('undo');
    expect(handlers.run.mock.calls).toEqual([['undo']]);
  });

  it('gives Edit to the system in a text field and in a dialog of the system', () => {
    const roles = ['undo', 'redo', undefined, 'cut', 'copy', 'paste', undefined, 'delete', undefined, 'selectAll'];
    const inText = menu({ page: { ...PAGE, edit: { ...EDIT, text: true, typed: true, duplicate: false } } });
    expect(inText.submenu(2).map((entry) => entry.role)).toEqual(roles);
    expect(inText.item('duplicate')?.enabled).toBe(false);
    const inDialog = menu({ systemDialog: true });
    expect(inDialog.submenu(2).map((entry) => entry.role)).toEqual(roles);
    expect(inDialog.item('duplicate')?.enabled).toBe(false);
  });

  it('keeps Undo and Redo on the project in a field nothing was typed into', () => {
    const { submenu, item, click, handlers } = menu({ page: { ...PAGE, edit: { ...EDIT, text: true } } });
    expect(submenu(2).map((entry) => entry.role).slice(0, 4)).toEqual([undefined, undefined, undefined, 'cut']);
    expect([item('undo')?.enabled, item('redo')?.enabled]).toEqual([true, false]);
    click('undo');
    expect(handlers.run.mock.calls).toEqual([['undo']]);
  });

  it('names Delete after the canvas', () => {
    const { item } = menu({ page: { ...PAGE, edit: { ...EDIT, canvas: true, duplicate: false } } });
    expect([item('delete')?.label, item('duplicate')?.enabled]).toEqual(['Remove from Canvas', false]);
  });

  it('has no reload and no developer tools', () => {
    const roles = JSON.stringify(menu().template);
    for (const role of ['viewMenu', 'reload', 'forceReload', 'toggleDevTools', 'zoomIn"', 'resetZoom']) {
      expect(roles).not.toContain(`"role":"${role}`);
    }
  });

  it('closes the window by the role, as the red button does', () => {
    expect(menu().item('closeWindow')?.role).toBe('close');
  });

  it('hands every command where it belongs', () => {
    const { click, handlers } = menu();
    for (const id of ['saveAs', 'zoomIn', 'densityCompact', 'shortcuts'] as const) click(id);
    expect(handlers.run.mock.calls).toEqual([['saveAs'], ['zoomIn'], ['densityCompact'], ['shortcuts']]);
    click('fullScreen');
    expect(handlers.toggleFullScreen).toHaveBeenCalledOnce();
    click('releaseNotes');
    click('reportProblem');
    expect(handlers.openLink.mock.calls).toEqual([
      ['https://github.com/zap-syr/screenmap-studio/releases'],
      ['https://github.com/zap-syr/screenmap-studio/issues/new'],
    ]);
  });

  it('checks the density of the page and names full screen by the state', () => {
    const { item } = menu({ page: { ...PAGE, density: 'compact' }, fullScreen: true });
    expect([item('densityComfortable')?.checked, item('densityCompact')?.checked]).toEqual([false, true]);
    expect(item('densityCompact')?.type).toBe('radio');
    expect(item('fullScreen')?.label).toBe('Exit Full Screen');
  });

  it('enables the zoom as the page says', () => {
    const { item } = menu({ page: { ...PAGE, zoomIn: false } });
    expect([item('zoomIn')?.enabled, item('zoomOut')?.enabled, item('fit')?.enabled]).toEqual([false, true, true]);
    const nothing = menu({ page: { ...PAGE, zoomable: false, zoomIn: false, zoomOut: false } });
    expect(nothing.enabled()).not.toContain('fit');
    expect(nothing.enabled()).not.toContain('actualSize');
  });

  it('leaves Settings, New, Open and the links enabled with no window', () => {
    expect(menu({ hasWindow: false, page: null }).enabled()).toEqual([
      'settings',
      'new',
      'open',
      'releaseNotes',
      'reportProblem',
    ]);
  });

  it('writes the accelerators of Electron', () => {
    expect(accelerator('Ctrl++')).toBe('CmdOrCtrl+Plus');
    expect(accelerator('Ctrl+Shift+S')).toBe('CmdOrCtrl+Shift+S');
    expect(accelerator('Ctrl+Cmd+F')).toBe('Control+Command+F');
  });

  it('takes only a state from the page', () => {
    expect(parseMenuState(PAGE)).toEqual(PAGE);
    expect(parseMenuState({ density: 'compact', zoomIn: 'yes' })).toMatchObject({ zoomIn: false });
    for (const other of [null, 'x', {}, { density: 'huge' }]) expect(parseMenuState(other)).toBeNull();
  });
});
