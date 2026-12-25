/**
 * The menus of the app: File (lib/fileCommands.ts), Edit, View and Help. One list for the menu bar in the window,
 * the keyboard and the system menu of the desktop app on macOS.
 */
import { APP_INFO, RELEASE_NOTES_URL, REPORT_PROBLEM_URL } from './appInfo.ts';
import { fileMenu, type FileCommandId, type FilePlatform, type MenuListEntry } from './fileCommands.ts';
import { matchesModShortcut } from './shortcuts.ts';
import { getModZoomShortcut, getZoomShortcut, type ZoomKeyEvent } from './zoomShortcuts.ts';

export type EditCommandId = 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'duplicate' | 'delete' | 'selectAll';

export type ViewCommandId =
  | 'zoomIn'
  | 'zoomOut'
  | 'fit'
  | 'actualSize'
  | 'densityComfortable'
  | 'densityCompact'
  | 'fullScreen';
export type HelpCommandId = 'shortcuts' | 'releaseNotes' | 'reportProblem' | 'about';
export type CommandId = FileCommandId | EditCommandId | ViewCommandId | HelpCommandId;

export type MenuName = 'file' | 'edit' | 'view' | 'help';

export interface AppMenu {
  id: MenuName;
  label: string;
  entries: MenuListEntry<CommandId>[];
}

/**
 * `canvas`: "Delete" takes screens off a canvas; `output`: it takes slices out of an output. `mac`: the keys of
 * macOS, also for the menu bar of a browser there.
 */
export function editMenu(
  platform: FilePlatform,
  {
    canvas = false,
    output = false,
    chain = false,
    circuit = false,
    mac = platform === 'mac',
  }: { canvas?: boolean; output?: boolean; chain?: boolean; circuit?: boolean; mac?: boolean } = {},
): MenuListEntry<EditCommandId>[] {
  const system = platform === 'mac';
  // Title-style capitals are the macOS way, sentence case that of Windows
  const label = (windows: string, macos: string) => (system ? macos : windows);
  const remove = canvas
    ? label('Remove from canvas', 'Remove from Canvas')
    : output
      ? label('Remove from output', 'Remove from Output')
      : chain
        ? label('Delete chain', 'Delete Chain')
        : circuit
          ? label('Delete circuit', 'Delete Circuit')
          : 'Delete';
  return [
    { type: 'command', id: 'undo', label: 'Undo', shortcut: 'Ctrl+Z' },
    { type: 'command', id: 'redo', label: 'Redo', shortcut: mac ? 'Shift+Ctrl+Z' : 'Ctrl+Y' },
    { type: 'separator', id: 'before-clipboard' },
    { type: 'command', id: 'cut', label: 'Cut', shortcut: 'Ctrl+X' },
    { type: 'command', id: 'copy', label: 'Copy', shortcut: 'Ctrl+C' },
    { type: 'command', id: 'paste', label: 'Paste', shortcut: 'Ctrl+V' },
    { type: 'command', id: 'duplicate', label: 'Duplicate', shortcut: 'Ctrl+D' },
    {
      type: 'command',
      id: 'delete',
      label: remove,
      // The Delete key of macOS is not written beside its item
      ...(!system && { shortcut: 'Del' }),
    },
    { type: 'separator', id: 'before-select-all' },
    { type: 'command', id: 'selectAll', label: label('Select all', 'Select All'), shortcut: 'Ctrl+A' },
  ];
}

/** Undo or redo of a key press; Ctrl+Shift+Z redoes too, and macOS has no Ctrl+Y. */
export function matchHistoryShortcut(
  e: Parameters<typeof matchesModShortcut>[0],
  mac: boolean,
): 'undo' | 'redo' | null {
  if (matchesModShortcut(e, 'z', mac)) return 'undo';
  if (matchesModShortcut(e, 'z', mac, true)) return 'redo';
  return !mac && matchesModShortcut(e, 'y', mac) ? 'redo' : null;
}

export function viewMenu(platform: FilePlatform): MenuListEntry<ViewCommandId>[] {
  const desktop = platform !== 'web';
  const mac = platform === 'mac';
  // Title-style capitals are the macOS way, sentence case that of Windows
  const label = (windows: string, macos: string) => (mac ? macos : windows);
  // A browser keeps Ctrl with these keys for the zoom of its page
  const keys = (inDesktop: string, inBrowser: string) => (desktop ? inDesktop : inBrowser);
  return [
    { type: 'command', id: 'zoomIn', label: label('Zoom in', 'Zoom In'), shortcut: keys('Ctrl++', '+') },
    { type: 'command', id: 'zoomOut', label: label('Zoom out', 'Zoom Out'), shortcut: keys('Ctrl+-', '-') },
    { type: 'command', id: 'fit', label: 'Fit', shortcut: keys('Ctrl+1', 'Shift+1') },
    { type: 'command', id: 'actualSize', label: '100%', shortcut: keys('Ctrl+0', 'Shift+0') },
    { type: 'separator', id: 'before-density' },
    {
      type: 'command',
      id: 'densityComfortable',
      label: label('Comfortable density', 'Comfortable Density'),
      kind: 'radio',
    },
    { type: 'command', id: 'densityCompact', label: label('Compact density', 'Compact Density'), kind: 'radio' },
    // A browser has its own full screen
    ...(desktop
      ? ([
          { type: 'separator', id: 'before-full-screen' },
          {
            type: 'command',
            id: 'fullScreen',
            label: label('Full screen', 'Enter Full Screen'),
            shortcut: mac ? 'Ctrl+Cmd+F' : 'F11',
            kind: 'checkbox',
          },
        ] as const)
      : []),
  ];
}

export function helpMenu(platform: FilePlatform): MenuListEntry<HelpCommandId>[] {
  const mac = platform === 'mac';
  return [
    { type: 'command', id: 'shortcuts', label: mac ? 'Keyboard Shortcuts' : 'Keyboard shortcuts' },
    { type: 'separator', id: 'before-links' },
    { type: 'command', id: 'releaseNotes', label: mac ? 'Release Notes' : 'Release notes', url: RELEASE_NOTES_URL },
    { type: 'command', id: 'reportProblem', label: mac ? 'Report a Problem' : 'Report a problem', url: REPORT_PROBLEM_URL },
    // macOS has About in the menu of the app
    ...(mac
      ? []
      : ([
          { type: 'separator', id: 'before-about' },
          { type: 'command', id: 'about', label: `About ${APP_INFO.name}` },
        ] as const)),
  ];
}

/** `saveAs`: see `fileMenu`. */
export function appMenus(platform: FilePlatform, saveAs?: boolean): AppMenu[] {
  return [
    { id: 'file', label: 'File', entries: fileMenu(platform, saveAs) },
    { id: 'edit', label: 'Edit', entries: editMenu(platform) },
    { id: 'view', label: 'View', entries: viewMenu(platform) },
    { id: 'help', label: 'Help', entries: helpMenu(platform) },
  ];
}

const ZOOM_COMMANDS = { in: 'zoomIn', out: 'zoomOut', fit: 'fit', actual: 'actualSize' } as const;

/**
 * The View command of a key press, null for every other key. `modified` is a key of the desktop app with Ctrl or
 * Cmd, or F11: those also work while a text field has the focus, as they change neither its text nor the focus.
 * The plain keys are typed there. macOS has Ctrl+Cmd+F in its system menu only.
 */
export function matchViewShortcut(
  e: ZoomKeyEvent,
  platform: FilePlatform,
): { id: ViewCommandId; modified: boolean } | null {
  const plain = getZoomShortcut(e);
  if (plain) return { id: ZOOM_COMMANDS[plain], modified: false };
  if (platform === 'web') return null;
  const withMod = getModZoomShortcut(e, platform === 'mac');
  if (withMod) return { id: ZOOM_COMMANDS[withMod], modified: true };
  const f11 = e.key === 'F11' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  return platform === 'windows' && f11 ? { id: 'fullScreen', modified: true } : null;
}

const VIEW_IDS: ReadonlySet<string> = new Set(viewMenu('windows').flatMap((e) => (e.type === 'command' ? [e.id] : [])));
const HELP_IDS: ReadonlySet<string> = new Set(helpMenu('windows').flatMap((e) => (e.type === 'command' ? [e.id] : [])));

const EDIT_IDS: ReadonlySet<string> = new Set(editMenu('windows').flatMap((e) => (e.type === 'command' ? [e.id] : [])));

export const isEdit = (id: CommandId): id is EditCommandId => EDIT_IDS.has(id);

export const isHistoryCommand = (id: CommandId): id is 'undo' | 'redo' => id === 'undo' || id === 'redo';

/** Whether the command is one of View or Help, which need no project file. */
export const isViewOrHelp = (id: CommandId): id is ViewCommandId | HelpCommandId => VIEW_IDS.has(id) || HELP_IDS.has(id);
