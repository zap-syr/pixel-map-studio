// Widgets that own their keys (arrows, Delete, Ctrl+A): form controls and the roles of popovers and menus
const OWN_KEYS_SELECTOR =
  '[role="radio"],[role="checkbox"],[role="switch"],[role="tab"],[role="slider"],[role="combobox"],[role="listbox"],[role="option"],[role="menu"],[role="dialog"],[role="tooltip"],[aria-modal="true"]';

// Widgets that take typed characters or open their own popup: plus and minus must reach them, not the viewport.
// Tabs, switches, checkboxes, radios and the buttons of the menu bar are not here: they keep focus after a click
// and do not use these keys. The items of a menu are inside its role.
const TYPING_OR_POPUP_SELECTOR = '[role="combobox"],[role="listbox"],[role="option"],[role="menu"],[role="dialog"]';

// Inputs that do not take typed text
const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

/** A field that takes typed text (or a select). */
export function isTextEntry(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(el.type);
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/** An input that takes typed text on one line. */
export function isSingleLineInput(target: EventTarget | null): target is HTMLInputElement {
  const el = target as Partial<HTMLInputElement> | null;
  return el?.tagName === 'INPUT' && !NON_TEXT_INPUT_TYPES.has(el.type ?? '');
}

/**
 * True when a key press belongs to the focused widget (a text field or a control with its own keyboard
 * handling), so arrows, Delete and Ctrl+A of the viewport must leave it alone.
 */
export function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable || target.closest(OWN_KEYS_SELECTOR) !== null;
}

/** Ctrl+A and Ctrl+D belong to what has the focus: a text field, an open list or menu, a popover or a dialog. */
export function ownsEditKeys(target: EventTarget | null): boolean {
  if (isModalOpen()) return true;
  if (!(target instanceof HTMLElement)) return false;
  // A closed Select keeps the focus after a choice and uses neither key
  const closed = target.getAttribute('role') === 'combobox' && target.getAttribute('aria-expanded') === 'false';
  const from = closed ? target.parentElement : target;
  return isTextEntry(target) || Boolean(from?.closest(TYPING_OR_POPUP_SELECTOR));
}

/**
 * Ctrl+A in a dialog or a popover, outside of a text field: the browser would highlight the whole app, the page
 * behind included, and that stays after the dialog is gone.
 */
export function selectsPageBehindDialog(target: EventTarget | null): boolean {
  const element = target instanceof HTMLElement ? target : null;
  if (element && isTextEntry(element)) return false;
  return isModalOpen() || Boolean(element?.closest('[role="dialog"]'));
}

/** A modal dialog is open: window-level keys of the page behind it must do nothing, wherever the focus is. */
export function isModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

const TAB_STOP_SELECTOR = 'button, input, textarea, a[href], iframe, [tabindex]';

/** The field whose editing left the focus on its dialog, so that Tab goes on from there. */
const leftFields = new WeakMap<HTMLElement, HTMLElement>();

/** `Node.DOCUMENT_POSITION_PRECEDING` and `_FOLLOWING`, written out so that the logic runs without a DOM. */
const PRECEDING = 2;
const FOLLOWING = 4;

/** The stop after `from` in the document, or before it going `back`; wraps at the ends. */
export function neighborStop<T extends Node>(stops: readonly T[], from: Node, back: boolean): T | undefined {
  const side = back ? PRECEDING : FOLLOWING;
  const beyond = stops.filter((stop) => from.compareDocumentPosition(stop) & side);
  return back ? (beyond[beyond.length - 1] ?? stops[stops.length - 1]) : (beyond[0] ?? stops[0]);
}

/**
 * Keeps Tab inside a modal dialog: wraps at both ends, and brings the focus back in when it is on the dialog
 * itself or has fallen outside (the browser drops it to the body when the focused button becomes disabled).
 * After a field was left, Tab goes on from its place.
 */
export function trapTabKey(e: KeyboardEvent, dialog: HTMLElement): void {
  if (e.key !== 'Tab') return;
  const stops = Array.from(dialog.querySelectorAll<HTMLElement>(TAB_STOP_SELECTOR)).filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0,
  );
  const first = stops[0];
  const last = stops[stops.length - 1];
  const active = document.activeElement;
  const outside = active === dialog || !dialog.contains(active);
  if (!outside && active !== (e.shiftKey ? first : last)) return;
  e.preventDefault();
  const from = active === dialog ? leftFields.get(dialog) : undefined;
  const next = from && dialog.contains(from) ? neighborStop(stops, from, e.shiftKey) : e.shiftKey ? last : first;
  (next ?? dialog).focus();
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
  if (!dialog) {
    field.blur();
    return;
  }
  dialog.focus({ preventScroll: true });
  leftFields.set(dialog, field);
  // Once the focus or the pointer has gone elsewhere, Tab starts from there
  const forget = () => {
    leftFields.delete(dialog);
    dialog.removeEventListener('blur', forget);
    dialog.removeEventListener('pointerdown', forget);
  };
  dialog.addEventListener('blur', forget);
  dialog.addEventListener('pointerdown', forget);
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
