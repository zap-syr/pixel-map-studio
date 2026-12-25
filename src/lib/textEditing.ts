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
  if (id === 'undo' || id === 'redo') runFieldHistory(id, field);
  else document.execCommand(id);
}

/**
 * The undo of the browser is one for the whole page: with nothing left of this field it takes back the typing in
 * another one, and goes there. That is put right at once, and the app never hears of it: applying the old value and
 * then the new one again would not give back what the first had changed besides (removed panels of a smaller grid).
 */
function runFieldHistory(id: 'undo' | 'redo', field: HTMLElement): void {
  const mute = (e: Event) => {
    // Captured on the window, before React can take it at its root
    if (e.target !== field) e.stopImmediatePropagation();
  };
  window.addEventListener('input', mute, true);
  try {
    document.execCommand(id);
    if (document.activeElement !== field) {
      document.execCommand(id === 'undo' ? 'redo' : 'undo');
      field.focus({ preventScroll: true });
    }
  } finally {
    window.removeEventListener('input', mute, true);
  }
}
