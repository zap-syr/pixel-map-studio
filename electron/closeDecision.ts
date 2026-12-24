/** What closing the window does (pure). */

export interface CloseState {
  unsaved: boolean;
  /** Name of the project, for the question. */
  name: string;
  /** The file of the project cannot be read, so "Don't save" loses all of it. */
  lost: boolean;
}

export type CloseAnswer = 'save' | 'discard' | 'cancel';

/** In the order of the buttons; the first is the default, the last belongs to Esc. */
export const CLOSE_BUTTONS = ['Save', "Don't save", 'Cancel'];

export function closeAnswer(button: number): CloseAnswer {
  return button === 0 ? 'save' : button === 1 ? 'discard' : 'cancel';
}

export function closeQuestion(name: string, lost = false) {
  return {
    message: `Do you want to save the changes to "${name}"?`,
    detail: lost
      ? "The file of this project cannot be read: it was moved, deleted or damaged. If you don't save, the whole project is lost, not only the last changes."
      : "Your changes will be lost if you don't save them.",
  };
}

/** Asked when the page takes longer than usual; Esc and the default wait. */
export const BUSY_BUTTONS = ['Wait', 'Close anyway'];
export const BUSY_QUESTION = {
  message: 'PixelMap Studio is still busy.',
  detail: 'A large project can take a while. If you close anyway, unsaved changes can be lost.',
};

/** The reply of the page to the first step; anything else means there is nothing to ask about. */
export function parseCloseState(value: unknown): CloseState | null {
  if (typeof value !== 'object' || value === null) return null;
  const { unsaved, name, lost } = value as Partial<Record<keyof CloseState, unknown>>;
  if (typeof unsaved !== 'boolean' || typeof name !== 'string') return null;
  return { unsaved, name: name.slice(0, 200), lost: lost === true };
}
