/**
 * Which of the open dialogs has the keyboard (pure): the one opened last, but one that opened on top of
 * everything stays in front of those that open after it.
 */
export function createDialogStack() {
  const open: { id: object; onTop: boolean }[] = [];
  return {
    /** Returns what takes the dialog out again. */
    add(id: object, onTop: boolean): () => void {
      const entry = { id, onTop };
      open.push(entry);
      return () => void open.splice(open.indexOf(entry), 1);
    },
    isFront: (id: object): boolean => (open.findLast((entry) => entry.onTop) ?? open.at(-1))?.id === id,
  };
}
