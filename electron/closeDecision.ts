/** What closing the window does (pure). The question itself is the page's. */
import type { CloseAnswer } from '../src/types/desktop.ts';

/** The reply of the page to the question; anything but Save and Don't save changes nothing. */
export function closeAnswer(value: unknown): CloseAnswer {
  return value === 'save' || value === 'discard' ? value : 'cancel';
}

/** Asked when the page takes longer than usual; Esc and the default wait. */
export const BUSY_BUTTONS = ['Wait', 'Close anyway'];
export const BUSY_QUESTION = {
  message: 'ScreenMap Studio is still busy.',
  detail: 'A large project can take a while. If you close anyway, unsaved changes can be lost.',
};

/**
 * Whether the reply of the page to the first step says that there are unsaved changes; null for anything else, as
 * from a page without a project.
 */
export function parseUnsaved(value: unknown): boolean | null {
  if (typeof value !== 'object' || value === null) return null;
  const { unsaved } = value as { unsaved?: unknown };
  return typeof unsaved === 'boolean' ? unsaved : null;
}
