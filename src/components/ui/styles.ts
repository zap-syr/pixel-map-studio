/** Class strings shared by the form components (single source for field and popover looks). */

/** Text field and select trigger: soft border, accent border on focus. Add a height (h-control) at the call site. */
export const fieldClass =
  'w-full rounded-control border border-field-line bg-field px-2.5 text-body text-fg placeholder:text-fg-subtle ' +
  'hover:border-control-hover focus:border-accent disabled:cursor-not-allowed disabled:text-fg-disabled';

/** Popover shell (select list, menu): raised surface, popover border, 12 px radius, elevation. */
export const popoverClass = 'rounded-panel border border-popover bg-raised p-1 shadow-popover';

/**
 * A button that has nothing to do now. It takes `aria-disabled` instead of `disabled`: a disabled button drops the
 * keyboard focus it has just been used with.
 */
export const unavailableClass =
  'aria-disabled:cursor-not-allowed aria-disabled:text-fg-disabled aria-disabled:hover:bg-raised';

/** Label above a field. */
export const labelClass = 'text-caption font-medium text-fg-muted';
