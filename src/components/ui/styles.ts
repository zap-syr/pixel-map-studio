/** Class strings shared by the form components (single source for field and popover looks). */

/** Text field and select trigger: soft border, accent border on focus. Add a height (h-control) at the call site. */
export const fieldClass =
  'w-full rounded-control border border-field-line bg-field px-2.5 text-body text-fg placeholder:text-fg-subtle ' +
  'hover:border-control-hover focus:border-accent disabled:cursor-not-allowed disabled:text-fg-disabled';

/** Hides the native spin buttons of a number input (NumberStepper replaces them). */
export const noSpinnerClass =
  '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

/** Popover shell (select list, menu): raised surface, popover border, 12 px radius, elevation. */
export const popoverClass = 'rounded-panel border border-popover bg-raised p-1 shadow-popover';

/** Label above a field. */
export const labelClass = 'text-caption font-medium text-fg-muted';
