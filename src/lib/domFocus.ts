// Widgets that own their keys (arrows, Delete, Ctrl+A, plus and minus): form controls and the roles of popovers and menus
const OWN_KEYS_SELECTOR =
  '[role="radio"],[role="checkbox"],[role="switch"],[role="tab"],[role="slider"],[role="combobox"],[role="listbox"],[role="option"],[role="menu"],[role="menuitem"],[role="dialog"],[role="tooltip"],[aria-modal="true"]';

/**
 * True when a key press belongs to the focused widget (a text field or a control with its own keyboard
 * handling), so global viewport shortcuts must leave it alone.
 */
export function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable || target.closest(OWN_KEYS_SELECTOR) !== null;
}
