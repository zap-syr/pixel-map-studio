// Widgets that own their keys (arrows, Delete, Ctrl+A): form controls and the roles of popovers and menus
const OWN_KEYS_SELECTOR =
  '[role="radio"],[role="checkbox"],[role="switch"],[role="tab"],[role="slider"],[role="combobox"],[role="listbox"],[role="option"],[role="menu"],[role="menuitem"],[role="dialog"],[role="tooltip"],[aria-modal="true"]';

// Widgets that take typed characters or open their own popup: plus and minus must reach them, not the viewport.
// Tabs, switches, checkboxes and radios are not here: they keep focus after a click and do not use these keys.
const TYPING_OR_POPUP_SELECTOR = '[role="combobox"],[role="listbox"],[role="option"],[role="menu"],[role="menuitem"],[role="dialog"]';

// Inputs that do not take typed text
const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

function isTextEntry(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(el.type);
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/**
 * True when a key press belongs to the focused widget (a text field or a control with its own keyboard
 * handling), so arrows, Delete and Ctrl+A of the viewport must leave it alone.
 */
export function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable || target.closest(OWN_KEYS_SELECTOR) !== null;
}

/**
 * True when the zoom keys (+, -, Shift+1, Shift+0) must not reach the viewport: typing in a text field, an open
 * menu, listbox or popover, or any modal dialog being open (also when the focus has fallen back to the body
 * behind it). A focused tab, switch or checkbox does not block them.
 */
export function blocksZoomKeys(target: EventTarget | null): boolean {
  if (document.querySelector('[aria-modal="true"]')) return true;
  if (!(target instanceof HTMLElement)) return false;
  return isTextEntry(target) || target.closest(TYPING_OR_POPUP_SELECTOR) !== null;
}
