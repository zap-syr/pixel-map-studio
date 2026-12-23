// What the export button of a sidebar saves and how it says so (pure).
import { formatCount } from './names';

/** The checked items, or the active one when none is checked; always in list order. */
export function getExportTargets<T>(
  items: readonly T[],
  isChecked: (item: T) => boolean,
  isActive: (item: T) => boolean,
): T[] {
  const checked = items.filter(isChecked);
  return checked.length > 0 ? checked : items.filter(isActive);
}

/** "Export PJ 2" for one item, "Export 2 projectors" for several, "Export PNG" when there is nothing to export. */
export function getExportLabel(names: readonly string[], singular: string, plural?: string): string {
  const [first] = names;
  if (first === undefined) return 'Export PNG';
  if (names.length === 1) return `Export ${first || 'Untitled'}`;
  return `Export ${formatCount(names.length, singular, plural)}`;
}
