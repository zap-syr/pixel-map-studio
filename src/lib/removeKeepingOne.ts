/**
 * Removes entries of a list one by one; the last remaining one stays. When the active entry goes, the one
 * that took its place becomes active. Returns the same list when nothing was removed.
 */
export function removeKeepingOne<T extends { id: string }>(
  list: T[],
  activeId: string,
  ids: readonly string[],
): { list: T[]; activeId: string } {
  return ids.reduce(
    (state, id) => {
      if (state.list.length <= 1) return state;
      const index = state.list.findIndex((e) => e.id === id);
      if (index === -1) return state;
      const rest = state.list.filter((e) => e.id !== id);
      if (state.activeId !== id) return { list: rest, activeId: state.activeId };
      return { list: rest, activeId: rest[Math.min(index, rest.length - 1)]?.id ?? state.activeId };
    },
    { list, activeId },
  );
}
