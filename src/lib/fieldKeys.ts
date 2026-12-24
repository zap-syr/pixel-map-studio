/**
 * Enter in a single-line field, for all of them at once: it confirms the entry and leaves the field, so that the
 * keys act on the canvas or list again and Escape has nothing left to cancel.
 *
 * A field that cannot use its text calls `preventDefault` on Enter and stays open with its reason. So does a field
 * that leaves by itself (a name, a list row). Text areas keep Enter as a new line.
 */
import { isSingleLineInput, leaveField } from './domFocus';

type FieldKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'repeat' | 'isComposing' | 'keyCode' | 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented' | 'target'
> & { preventDefault: () => void; stopPropagation: () => void };

/** The key code of a key press that an IME takes; Safari ends a composition with it, `isComposing` already false. */
const IME_KEY_CODE = 229;

/** Whether this Enter is one that ends the editing of a field. */
export function confirmsField(e: Omit<FieldKeyEvent, 'target' | 'preventDefault' | 'stopPropagation'>): boolean {
  if (e.key !== 'Enter' || e.repeat || e.defaultPrevented) return false;
  if (e.isComposing || e.keyCode === IME_KEY_CODE) return false;
  return !e.ctrlKey && !e.metaKey && !e.altKey;
}

/** Called once at startup. */
export function initFieldKeys(target: Pick<Window, 'addEventListener'> = window): void {
  let fromField = false;

  // Before anything else: a held Enter presses nothing, neither in the field nor where the focus has gone from it
  target.addEventListener(
    'keydown',
    (e: FieldKeyEvent) => {
      if (e.key !== 'Enter') return;
      const inField = isSingleLineInput(e.target);
      if (!e.repeat) fromField = inField;
      else if (fromField || inField) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );

  // After the field's own handler, which has had its say by `preventDefault`
  target.addEventListener('keydown', (e: FieldKeyEvent) => {
    if (!confirmsField(e) || !isSingleLineInput(e.target)) return;
    e.preventDefault();
    leaveField(e.target);
  });
}
