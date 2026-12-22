import { resolveRename } from './ui/textHelpers';

/** Marks the project name input so other code can find it. */
export const PROJECT_NAME_FIELD_ATTRIBUTE = 'data-project-name-field';

/**
 * The name the user is typing into the project name field right now (trimmed), or null when the field is not
 * being edited or the draft is blank or unchanged. Lets Save use the visible name before the edit is committed.
 */
export function readPendingProjectName(current: string): string | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLInputElement) || !active.hasAttribute(PROJECT_NAME_FIELD_ATTRIBUTE)) return null;
  return resolveRename(current, active.value);
}
