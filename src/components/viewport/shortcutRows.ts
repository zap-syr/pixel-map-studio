import type { ScrollMode } from '../../lib/appSettings';
import type { FilePlatform } from '../../lib/fileCommands';
import { getMenuPlatform } from '../../lib/platform';
import { isMacPlatform } from '../ui/textHelpers';
import type { ShortcutRow } from './ShortcutsPopover';

/** The keys of View: the desktop app has those with Ctrl (Cmd) and full screen besides the plain ones. */
export function viewRows(platform: FilePlatform): ShortcutRow[] {
  const desktop = platform !== 'web';
  return [
    // Short, so that the list is no wider for the second pair of keys
    { keys: desktop ? '+ / -, Ctrl +/-' : '+ / -', action: 'Zoom in / out' },
    { keys: desktop ? 'Shift+1 / Ctrl+1' : 'Shift+1', action: 'Fit' },
    { keys: desktop ? 'Shift+0 / Ctrl+0' : 'Shift+0', action: 'Actual size (100%)' },
    // "Control" stays as it is where "Ctrl" is shown as Cmd
    ...(desktop ? [{ keys: platform === 'mac' ? 'Control+Cmd+F' : 'F11', action: 'Full screen' }] : []),
  ];
}

/**
 * The rows of a list with what the wheel and two fingers do under the Scroll setting. The keys stay, and no text
 * gets long enough to widen the list.
 */
export function scrollRows(rows: ReadonlyArray<ShortcutRow>, scroll: ScrollMode, mac: boolean): ShortcutRow[] {
  const actions: Record<string, string> = {
    Wheel: scroll === 'pan' ? `Pan (${mac ? 'Cmd' : 'Ctrl'}: zoom)` : 'Zoom at the cursor',
    'Two fingers': scroll === 'zoom' ? 'Zoom at the cursor' : 'Pan',
  };
  return rows.map((row) => ({ keys: row.keys, action: actions[row.keys] ?? row.action }));
}

/** Zoom shortcuts shared by both viewports. */
const ZOOM_ROWS: ReadonlyArray<ShortcutRow> = [
  { keys: 'Wheel', action: 'Zoom at the cursor' },
  { keys: 'Middle drag', action: 'Pan' },
  { keys: 'Two fingers', action: 'Pan' },
  { keys: 'Pinch', action: 'Zoom at the cursor' },
  ...viewRows(getMenuPlatform()),
  { keys: 'Up / Down', action: 'Step a number field (Shift: 10)' },
  { keys: 'Enter / Esc', action: 'Confirm / cancel a field' },
];

/** Undo and redo of the project, in every view. */
const HISTORY_ROWS: ReadonlyArray<ShortcutRow> = [
  { keys: 'Ctrl+Z', action: 'Undo' },
  { keys: isMacPlatform() ? 'Shift+Ctrl+Z' : 'Ctrl+Y', action: 'Redo' },
];

/** Gestures of the Screens preview. */
export const SCREENS_SHORTCUTS: ReadonlyArray<ShortcutRow> = [
  { keys: 'Ctrl+click', action: 'Remove or restore a panel' },
  { keys: 'Ctrl+drag', action: 'Remove or restore several panels' },
  ...HISTORY_ROWS,
  ...ZOOM_ROWS,
];

/** Keys of the surfaces list and the Surfaces stage. */
export const SURFACES_SHORTCUTS: ReadonlyArray<ShortcutRow> = [
  { keys: 'F2', action: 'Rename the surface' },
  { keys: 'Ctrl+D', action: 'Duplicate the surface' },
  { keys: 'Delete', action: 'Delete the surface' },
  ...HISTORY_ROWS,
  ...ZOOM_ROWS,
];

/** Gestures and keys of the Projectors view. */
export const PROJECTORS_SHORTCUTS: ReadonlyArray<ShortcutRow> = [
  { keys: 'Click', action: 'Select a projector' },
  { keys: 'F2', action: 'Rename the projector' },
  { keys: 'Ctrl+A', action: 'Select all in the list' },
  ...HISTORY_ROWS,
  ...ZOOM_ROWS,
];

/** Gestures and keys of the Outputs stage. */
export const OUTPUTS_SHORTCUTS: ReadonlyArray<ShortcutRow> = [
  { keys: 'Drag', action: 'Move a slice, also into another output' },
  { keys: 'Shift+click', action: 'Add or remove from the selection' },
  { keys: 'Ctrl+A', action: 'Select all slices' },
  { keys: 'Esc', action: 'Clear the selection' },
  { keys: 'Arrows', action: 'Nudge by 1 px (Shift: 10 px)' },
  { keys: 'R', action: 'Rotate by 90 degrees' },
  { keys: 'Delete', action: 'Remove from the output' },
  ...HISTORY_ROWS,
  { keys: 'Alt+drag', action: 'Move with snapping off or on' },
  ...ZOOM_ROWS,
];

/** Gestures and keys of the Cabling stage. */
export const CABLING_SHORTCUTS: ReadonlyArray<ShortcutRow> = [
  { keys: 'Drag', action: 'Draw a new chain, or extend the picked one from its end' },
  { keys: 'Shift+drag', action: 'Jump to a panel that does not touch' },
  { keys: 'Click', action: 'Pick a chain' },
  { keys: 'Arrows', action: 'Move the end of the chain (Shift: jump)' },
  { keys: 'Delete', action: 'Delete the chain' },
  { keys: 'Esc', action: 'Cancel a drawing, unpick' },
  { keys: 'Ctrl+A', action: 'Select all screens' },
  ...HISTORY_ROWS,
  ...ZOOM_ROWS,
];

/** Gestures and keys of the Canvas. */
export const CANVAS_SHORTCUTS: ReadonlyArray<ShortcutRow> = [
  { keys: 'Drag empty space', action: 'Select with a marquee' },
  { keys: 'Shift+click', action: 'Add or remove from the selection' },
  { keys: 'Ctrl+A', action: 'Select all screens' },
  { keys: 'Esc', action: 'Clear the selection' },
  { keys: 'Arrows', action: 'Nudge by 1 px (Shift: 10 px)' },
  { keys: 'Delete', action: 'Remove from the canvas' },
  ...HISTORY_ROWS,
  { keys: 'Alt+drag', action: 'Move with snapping off or on' },
  ...ZOOM_ROWS,
];
