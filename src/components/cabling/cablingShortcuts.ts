import { getMenuPlatform } from '../../lib/platform';
import { isMacPlatform } from '../ui/textHelpers';
import type { ShortcutRow } from '../viewport/ShortcutsPopover';
import { viewRows } from '../viewport/shortcutRows';

/** Gestures and keys of the Cabling stage. */
export const CABLING_SHORTCUTS: ReadonlyArray<ShortcutRow> = [
  { keys: 'Drag', action: 'Draw the picked chain or a new one' },
  { keys: 'Shift+drag', action: 'Jump to a panel that does not touch' },
  { keys: 'Click', action: 'Pick a chain' },
  { keys: 'Arrows', action: 'Move the end of the chain (Shift: jump)' },
  { keys: 'Delete', action: 'Delete the chain' },
  { keys: 'Esc', action: 'Cancel a drawing, unpick' },
  { keys: 'Ctrl+Z', action: 'Undo' },
  { keys: isMacPlatform() ? 'Shift+Ctrl+Z' : 'Ctrl+Y', action: 'Redo' },
  { keys: 'Wheel', action: 'Zoom at the cursor' },
  { keys: 'Middle drag', action: 'Pan' },
  { keys: 'Two fingers', action: 'Pan' },
  { keys: 'Pinch', action: 'Zoom at the cursor' },
  ...viewRows(getMenuPlatform()),
];
