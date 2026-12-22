/** Helpers for a set of checked ids (the canvases ticked for batch export). All of them return new sets. */

/** Keeps only the ids that still exist. Returns the same set when nothing was dropped. */
export function pruneIds(checked: ReadonlySet<string>, existing: readonly string[]): ReadonlySet<string> {
  const known = new Set(existing);
  const kept = [...checked].filter((id) => known.has(id));
  return kept.length === checked.size ? checked : new Set(kept);
}

/** Adds the id, or removes it when it is already checked. */
export function toggleId(checked: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(checked);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Checks every id, or clears the set when every id is already checked. */
export function toggleAllIds(checked: ReadonlySet<string>, all: readonly string[]): ReadonlySet<string> {
  return all.length > 0 && all.every((id) => checked.has(id)) ? new Set() : new Set(all);
}
