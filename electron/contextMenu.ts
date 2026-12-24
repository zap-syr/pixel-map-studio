/**
 * The context menu of the desktop app (pure), as Electron has none of its own. The page lets through only a right
 * click on a text field or on selected text (see src/lib/contextTarget.ts).
 */
import type { ContextMenuParams, MenuItemConstructorOptions } from 'electron';

type Clicked = Pick<ContextMenuParams, 'isEditable' | 'selectionText' | 'editFlags'>;

/** Empty when there is nothing to offer. */
export function contextMenuTemplate(
  { isEditable, selectionText, editFlags }: Clicked,
  platform: string,
): MenuItemConstructorOptions[] {
  // Neither system shows shortcuts here, and a role would bring its own
  const item = (role: 'cut' | 'copy' | 'paste' | 'selectAll', label: string, enabled: boolean) =>
    ({ role, label, enabled, accelerator: '' }) satisfies MenuItemConstructorOptions;
  const copy = item('copy', 'Copy', editFlags.canCopy);
  if (!isEditable) return selectionText.trim() ? [copy] : [];
  return [
    item('cut', 'Cut', editFlags.canCut),
    copy,
    item('paste', 'Paste', editFlags.canPaste),
    { type: 'separator' },
    // Title-style capitals are the macOS way, sentence case that of Windows
    item('selectAll', platform === 'darwin' ? 'Select All' : 'Select all', editFlags.canSelectAll),
  ];
}
