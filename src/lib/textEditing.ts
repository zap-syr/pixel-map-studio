/** The commands of the Edit menu on the text of the focused field. */
import type { EditCommandId } from './appCommands';
import { getDesktop } from './platform';

function hasSelection(field: HTMLElement): boolean {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    return field.selectionStart !== field.selectionEnd;
  }
  return window.getSelection()?.isCollapsed === false;
}

async function pasteText(field: HTMLElement, refused: () => void): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    if (!field.isConnected || !text) return;
    field.focus({ preventScroll: true });
    // As typed, so the field hears of it and its own undo can take it back
    document.execCommand('insertText', false, text);
  } catch {
    refused();
  }
}

/** `refused`: the browser did not give the clipboard to the page. */
export function runTextCommand(id: EditCommandId, field: HTMLElement, refused: () => void): void {
  if (id === 'duplicate') return;
  if (id === 'paste') {
    // A page may not paste by itself; the desktop app has the main process do it
    const desktop = getDesktop();
    if (desktop) desktop.paste();
    else void pasteText(field, refused);
    return;
  }
  // Without a selection "delete" would take the character before the caret
  if (id === 'delete' && !hasSelection(field)) return;
  document.execCommand(id);
}
