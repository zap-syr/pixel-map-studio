import { MAX_NAME_LENGTH } from './fileFields';

// Only 2 to 99 counts as a copy index: a larger number is part of the name ("Backup COPY 2019")
const COPY_SUFFIX = /(^| )COPY( ([2-9]|[1-9]\d))?$/;

/** A name that is just "COPY" has no base to keep, so only a suffix after a space is stripped. */
const baseName = (name: string): string =>
  name.replace(COPY_SUFFIX, (match, lead: string) => (lead === ' ' ? '' : match));

/** Whether `name` is `sourceName` or what `nextCopyName` could have made of it. */
export function isNameOrCopy(name: string, sourceName: string): boolean {
  if (name === sourceName) return true;
  const suffix = COPY_SUFFIX.exec(name);
  if (!suffix || suffix[1] !== ' ') return false;
  const head = name.slice(0, suffix.index);
  const base = baseName(sourceName);
  // The base of a long name gave way to the suffix
  return head === base || (name.length >= MAX_NAME_LENGTH - 2 && base.startsWith(head));
}

/**
 * Name for a duplicate of a screen or canvas: "NAME COPY", then "NAME COPY 2", "NAME COPY 3". A suffix the
 * source already has is replaced, not repeated, and the first name that is not taken wins.
 */
export function nextCopyName(sourceName: string, takenNames: readonly string[]): string {
  const base = baseName(sourceName);
  const taken = new Set(takenNames);
  // A longer name would be cut when the project is loaded, so the base gives way to the suffix
  const withSuffix = (suffix: string) => {
    if (!base) return suffix;
    let head = base.slice(0, MAX_NAME_LENGTH - suffix.length - 1);
    // Never half of a surrogate pair
    if (/[\uD800-\uDBFF]$/.test(head)) head = head.slice(0, -1);
    return `${head.trimEnd()} ${suffix}`;
  };
  let name = withSuffix('COPY');
  for (let n = 2; taken.has(name); n++) name = withSuffix(`COPY ${n}`);
  return name;
}
