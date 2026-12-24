// Widgets that own their keys (arrows, Delete, Ctrl+A): form controls and the roles of popovers and menus
const OWN_KEYS_SELECTOR =
  '[role="radio"],[role="checkbox"],[role="switch"],[role="tab"],[role="slider"],[role="combobox"],[role="listbox"],[role="option"],[role="menu"],[role="menuitem"],[role="dialog"],[role="tooltip"],[aria-modal="true"]';

// Widgets that take typed characters or open their own popup: plus and minus must reach them, not the viewport.
// Tabs, switches, checkboxes and radios are not here: they keep focus after a click and do not use these keys.
const TYPING_OR_POPUP_SELECTOR = '[role="combobox"],[role="listbox"],[role="option"],[role="menu"],[role="menuitem"],[role="dialog"]';

// Inputs that do not take typed text
const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

/** A field that takes typed text (or a select). */
export function isTextEntry(el: HTMLElement): boolean {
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

/** A modal dialog is open: window-level keys of the page behind it must do nothing, wherever the focus is. */
export function isModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

const TAB_STOP_SELECTOR = 'button:not([disabled]), input:not([disabled]), textarea, a[href], iframe, [tabindex]';

/**
 * Keeps Tab inside a modal dialog: wraps at both ends, and brings the focus back in when it is on the dialog
 * itself or has fallen outside (the browser drops it to the body when the focused button becomes disabled).
 */
export function trapTabKey(e: KeyboardEvent, dialog: HTMLElement): void {
  if (e.key !== 'Tab') return;
  const stops = Array.from(dialog.querySelectorAll<HTMLElement>(TAB_STOP_SELECTOR)).filter(
    (el) => el.tabIndex >= 0 && el.getClientRects().length > 0,
  );
  const first = stops[0];
  const last = stops[stops.length - 1];
  const active = document.activeElement;
  const outside = active === dialog || !dialog.contains(active);
  if (!outside && active !== (e.shiftKey ? first : last)) return;
  e.preventDefault();
  ((e.shiftKey ? last : first) ?? dialog).focus();
}

/**
 * Focuses `el`, a disabled one once it is enabled again, unless the focus has gone somewhere else by then.
 */
export function focusWhenEnabled(el: HTMLElement): void {
  if (!el.matches(':disabled')) {
    el.focus();
    return;
  }
  const observer = new MutationObserver(() => {
    if (el.matches(':disabled')) return;
    observer.disconnect();
    if (document.activeElement === document.body) el.focus();
  });
  observer.observe(el, { attributeFilter: ['disabled'] });
}

/** Ends the editing of a field. Inside a dialog the focus stays in the dialog instead of falling to the body. */
export function leaveField(field: HTMLElement): void {
  const dialog = field.closest<HTMLElement>('[role="dialog"]');
  if (dialog) dialog.focus({ preventScroll: true });
  else field.blur();
}

/**
 * True when the zoom keys (+, -, Shift+1, Shift+0) must not reach the viewport: typing in a text field, an open
 * menu, listbox or popover, or any modal dialog being open (also when the focus has fallen back to the body
 * behind it). A focused tab, switch or checkbox does not block them.
 */
export function blocksZoomKeys(target: EventTarget | null): boolean {
  if (isModalOpen()) return true;
  if (!(target instanceof HTMLElement)) return false;
  return isTextEntry(target) || target.closest(TYPING_OR_POPUP_SELECTOR) !== null;
}
