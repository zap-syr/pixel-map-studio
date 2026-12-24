/**
 * Which of the open dialogs has the keyboard (pure): the one opened last, but one that opened on top of
 * everything stays in front of those that open after it.
 */
export function createDialogStack() {
  const open: { id: object; onTop: boolean }[] = [];
  const listeners = new Set<() => void>();
  return {
    /** Returns what takes the dialog out again. */
    add(id: object, onTop: boolean): () => void {
      const entry = { id, onTop };
      open.push(entry);
      listeners.forEach((listener) => listener());
      return () => void open.splice(open.indexOf(entry), 1);
    },
    /** Calls `listener` as each dialog opens, before it takes the focus. Returns what ends that. */
    onOpen(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    isFront: (id: object): boolean => (open.findLast((entry) => entry.onTop) ?? open.at(-1))?.id === id,
  };
}

/** The dialogs of the app (components/ui/Dialog.tsx). */
export const openDialogs = createDialogStack();
